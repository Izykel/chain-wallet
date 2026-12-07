-- Admin console. Two locks: the account must be flagged is_admin (only settable from SQL), and
-- the console must be unlocked with the passcode, whose bcrypt hash lives in private.admin_config.
-- The passcode itself is never in the app's code or this repository: set it with
--   insert into private.admin_config (id, passcode_hash) values (1, extensions.crypt('<passcode>', extensions.gen_salt('bf')))
--   on conflict (id) do update set passcode_hash = excluded.passcode_hash;
-- Make an account an admin with:
--   update public.profiles set is_admin = true where email = '<email>';

create or replace function private.require_admin()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then perform private.fail('The admin console is locked. Unlock it with your passcode.'); end if;
end $$;

-- Returns {ok, message} or {ok:false, error} instead of raising, so failed attempts are recorded.
create or replace function public.admin_unlock(p_passcode text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  me public.profiles;
  v_hash text;
  v_recent int;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'error', 'Sign in with your admin account first.'); end if;
  select count(*) into v_recent from private.admin_attempts
  where user_id = v_uid and not ok and at > now() - interval '15 minutes';
  if v_recent >= 5 then
    return jsonb_build_object('ok', false, 'error', 'Too many wrong attempts. Try again in 15 minutes.');
  end if;
  select * into me from public.profiles where id = v_uid;
  select passcode_hash into v_hash from private.admin_config where id = 1;
  if me.id is null or not me.is_admin or me.status <> 'active' or v_hash is null
     or extensions.crypt(coalesce(p_passcode, ''), v_hash) <> v_hash then
    insert into private.admin_attempts (user_id, ok) values (v_uid, false);
    if me.is_admin then
      insert into public.audit_log (actor, action, target) values (v_uid, 'Admin unlock failed', coalesce(me.email, ''));
    end if;
    return jsonb_build_object('ok', false, 'error',
      case when me.id is not null and not me.is_admin then 'This account isn’t an admin.' else 'Incorrect admin passcode.' end);
  end if;
  insert into private.admin_attempts (user_id, ok) values (v_uid, true);
  insert into private.admin_sessions (user_id, expires_at) values (v_uid, now() + interval '12 hours')
  on conflict (user_id) do update set expires_at = excluded.expires_at;
  insert into public.audit_log (actor, action, target) values (v_uid, 'Admin console unlocked', me.email);
  return jsonb_build_object('ok', true, 'message', 'Admin console unlocked');
end $$;

create or replace function public.admin_lock()
returns void language sql security definer set search_path = '' as $$
  delete from private.admin_sessions where user_id = auth.uid()
$$;

-- ------------------------------------------------------------------ referral reward

create or replace function private.pay_referral_reward(p_friend uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  f public.profiles;
  r public.profiles;
  v_reward numeric;
begin
  select * into f from public.profiles where id = p_friend for update;
  if f.id is null or f.referred_by is null or f.referral_rewarded_at is not null then return; end if;
  select * into r from public.profiles where id = f.referred_by for update;
  select referral_reward_usd into v_reward from public.settings where id = 1;
  if r.id is null or r.status <> 'active' or not (v_reward > 0) then return; end if;
  update public.profiles set referral_rewarded_at = now() where id = f.id;
  perform private.adjust(r.id, 'usd', v_reward);
  perform private.tx(r.id, 'referral', 'Referral reward', f.name || ' verified their identity', v_reward, 'completed', f.id);
  perform private.notify(r.id, 'You earned a referral reward',
    split_part(f.name, ' ', 1) || ' verified their identity, so ' || private.fmt_usd(v_reward) || ' was added to your wallet.', 'success');
  perform private.audit('Referral reward paid', private.fmt_usd(v_reward) || ' → ' || r.email || ' for ' || f.email);
end $$;

-- ------------------------------------------------------------------ review queues

create or replace function public.review_kyc(p_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.kyc_requests; v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
begin
  perform private.require_admin();
  select * into k from public.kyc_requests where id = p_id for update;
  if k.id is null or k.status <> 'pending' then perform private.fail('Request is no longer pending.'); end if;
  update public.kyc_requests
  set status = case when p_approve then 'approved' else 'rejected' end, reviewed_at = now(), note = v_note
  where id = k.id;
  update public.profiles set kyc = case when p_approve then 'verified' else 'rejected' end where id = k.user_id;
  if p_approve then
    perform private.notify(k.user_id, 'Identity verified', 'You can now withdraw funds and send crypto.', 'success');
  else
    perform private.notify(k.user_id, 'Verification rejected', coalesce(v_note, 'Please resubmit clearer documents.'), 'error');
  end if;
  perform private.audit(case when p_approve then 'KYC approved' else 'KYC rejected' end, k.full_name);
  if p_approve then perform private.pay_referral_reward(k.user_id); end if;
  return jsonb_build_object('message', case when p_approve then 'User verified' else 'Verification rejected' end);
end $$;

create or replace function public.review_deposit(p_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.deposits; v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
begin
  perform private.require_admin();
  select * into d from public.deposits where id = p_id for update;
  if d.id is null or d.status <> 'pending' then perform private.fail('Deposit is no longer pending.'); end if;
  perform 1 from public.profiles where id = d.user_id for update;
  update public.deposits
  set status = case when p_approve then 'approved' else 'rejected' end, reviewed_at = now(), note = v_note
  where id = d.id;
  update public.transactions
  set status = case when p_approve then 'completed' else 'failed' end,
      detail = case when p_approve then 'Credited to your wallet' else coalesce(v_note, 'Deposit rejected') end
  where ref_id = d.id;
  if p_approve then
    perform private.adjust(d.user_id, d.asset, d.amount);
    perform private.notify(d.user_id, 'Deposit credited',
      private.fmt_num(d.amount) || ' ' || private.label(d.asset) || ' has been added to your balance.', 'success');
  else
    perform private.notify(d.user_id, 'Deposit rejected', coalesce(v_note, 'We could not confirm this deposit.'), 'error');
  end if;
  perform private.audit(case when p_approve then 'Deposit approved' else 'Deposit rejected' end,
    private.fmt_num(d.amount) || ' ' || private.label(d.asset) || ' · ' || d.id);
  return jsonb_build_object('message', case when p_approve then 'Deposit approved and balance credited' else 'Deposit rejected' end);
end $$;

create or replace function public.review_withdrawal(p_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  w public.withdrawals;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
  v_ref text;
begin
  perform private.require_admin();
  select * into w from public.withdrawals where id = p_id for update;
  if w.id is null or w.status <> 'pending' then perform private.fail('Withdrawal is no longer pending.'); end if;
  perform 1 from public.profiles where id = w.user_id for update;
  if p_approve then
    -- Placeholder payout reference until a real payout provider is connected.
    v_ref := case when w.kind = 'bank' then 'PAYOUT-' || upper(encode(extensions.gen_random_bytes(5), 'hex'))
                  else '0x' || encode(extensions.gen_random_bytes(32), 'hex') end;
  else
    perform private.adjust(w.user_id, w.asset, w.amount); -- release the hold
  end if;
  update public.withdrawals
  set status = case when p_approve then 'approved' else 'rejected' end, reviewed_at = now(), payout_ref = v_ref, note = v_note
  where id = w.id;
  update public.transactions
  set status = case when p_approve then 'completed' else 'failed' end,
      detail = case when p_approve then 'Paid out' else 'Refunded · ' || coalesce(v_note, 'Rejected') end
  where ref_id = w.id;
  if p_approve then
    perform private.notify(w.user_id, 'Withdrawal paid', private.fmt_num(w.amount) || ' ' || private.label(w.asset) || ' is on its way.', 'success');
  else
    perform private.notify(w.user_id, 'Withdrawal rejected', btrim('Funds were returned to your balance. ' || coalesce(v_note, '')), 'error');
  end if;
  perform private.audit(case when p_approve then 'Withdrawal approved' else 'Withdrawal rejected' end,
    private.fmt_num(w.amount) || ' ' || private.label(w.asset) || ' · ' || w.id);
  return jsonb_build_object('message', case when p_approve then 'Withdrawal approved — payout sent' else 'Withdrawal rejected and funds refunded' end);
end $$;

-- ------------------------------------------------------------------ users

create or replace function public.set_user_suspended(p_user uuid, p_suspended boolean, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u public.profiles; v_reason text := nullif(left(btrim(coalesce(p_reason, '')), 200), '');
begin
  perform private.require_admin();
  select * into u from public.profiles where id = p_user for update;
  if u.id is null then perform private.fail('User not found.'); end if;
  if p_suspended and u.id = auth.uid() then perform private.fail('You can’t suspend your own admin account.'); end if;
  if p_suspended and v_reason is null then perform private.fail('Add a reason for the suspension.'); end if;
  update public.profiles
  set status = case when p_suspended then 'suspended' else 'active' end,
      suspend_reason = case when p_suspended then v_reason else null end
  where id = u.id;
  if p_suspended then
    perform private.notify(u.id, 'Account suspended', v_reason, 'error');
  else
    perform private.notify(u.id, 'Account restored', 'Your account is active again.', 'success');
  end if;
  perform private.audit(case when p_suspended then 'User suspended' else 'User reinstated' end, u.email);
  return jsonb_build_object('message', u.name || case when p_suspended then ' suspended' else ' reinstated' end);
end $$;

-- Manual credit, e.g. for an off-platform bank transfer the admin has confirmed.
create or replace function public.credit_user(p_user uuid, p_asset text, p_amount numeric, p_usd_value numeric, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u public.profiles;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 200), '');
  v_amount numeric := round(coalesce(p_amount, 0), case when p_asset = 'usd' then 2 else 8 end);
  v_id uuid;
begin
  perform private.require_admin();
  select * into u from public.profiles where id = p_user for update;
  if u.id is null then perform private.fail('User not found.'); end if;
  if not private.valid_asset(p_asset) then perform private.fail('Choose an asset.'); end if;
  if not (v_amount > 0) then perform private.fail('Enter an amount greater than zero.'); end if;
  if v_note is null then perform private.fail('Add a reference note for the audit log.'); end if;
  insert into public.deposits (user_id, method, asset, amount, usd_value, reference, status, reviewed_at)
  values (u.id, 'admin', p_asset, v_amount, round(greatest(coalesce(p_usd_value, 0), 0), 2), v_note, 'approved', now())
  returning id into v_id;
  perform private.adjust(u.id, p_asset, v_amount);
  perform private.tx(u.id, 'admin_credit', 'Balance added', v_note, greatest(coalesce(p_usd_value, 0), 0), 'completed', v_id);
  perform private.notify(u.id, 'Balance added', private.fmt_num(v_amount) || ' ' || private.label(p_asset) || ' was credited to your account.', 'success');
  perform private.audit('Manual credit', private.fmt_num(v_amount) || ' ' || private.label(p_asset) || ' → ' || u.email);
  return jsonb_build_object('message', 'Credited ' || private.fmt_num(v_amount) || ' ' || private.label(p_asset) || ' to ' || u.name);
end $$;

-- ------------------------------------------------------------------ settings & notifications

create or replace function public.update_settings(p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.settings;
begin
  perform private.require_admin();
  select * into s from public.settings where id = 1 for update;
  if p_patch ? 'cardFee' then s.card_fee := (p_patch ->> 'cardFee')::numeric; end if;
  if p_patch ? 'cardPromoFree' then s.card_promo_free := (p_patch ->> 'cardPromoFree')::boolean; end if;
  if p_patch ? 'earnRatePct' then s.earn_rate_pct := (p_patch ->> 'earnRatePct')::numeric; end if;
  if p_patch ? 'earnPeriodDays' then s.earn_period_days := round((p_patch ->> 'earnPeriodDays')::numeric)::int; end if;
  if p_patch ? 'seasonLabel' then s.season_label := btrim(p_patch ->> 'seasonLabel'); end if;
  if p_patch ? 'minWithdrawalUsd' then s.min_withdrawal_usd := (p_patch ->> 'minWithdrawalUsd')::numeric; end if;
  if p_patch ? 'swapFeePct' then s.swap_fee_pct := (p_patch ->> 'swapFeePct')::numeric; end if;
  if p_patch ? 'signupBonusUsd' then s.signup_bonus_usd := (p_patch ->> 'signupBonusUsd')::numeric; end if;
  if p_patch ? 'referralRewardUsd' then s.referral_reward_usd := (p_patch ->> 'referralRewardUsd')::numeric; end if;
  if not (s.card_fee >= 0) then perform private.fail('Card fee cannot be negative.'); end if;
  if not (s.earn_rate_pct between 0 and 100) then perform private.fail('Interest must be between 0% and 100%.'); end if;
  if not (s.earn_period_days between 1 and 3650) then perform private.fail('Duration must be between 1 and 3650 days.'); end if;
  if coalesce(s.season_label, '') = '' then perform private.fail('Give the season a name.'); end if;
  if char_length(s.season_label) > 60 then perform private.fail('Keep the season name under 60 characters.'); end if;
  if not (s.min_withdrawal_usd >= 0) then perform private.fail('Minimum withdrawal cannot be negative.'); end if;
  if not (s.swap_fee_pct between 0 and 10) then perform private.fail('Swap fee must be between 0% and 10%.'); end if;
  if not (s.signup_bonus_usd between 0 and 1000) then perform private.fail('Sign-up bonus must be between $0 and $1,000.'); end if;
  if not (s.referral_reward_usd between 0 and 1000) then perform private.fail('Referral reward must be between $0 and $1,000.'); end if;
  update public.settings set
    card_fee = s.card_fee, card_promo_free = s.card_promo_free, earn_rate_pct = s.earn_rate_pct,
    earn_period_days = s.earn_period_days, season_label = s.season_label, min_withdrawal_usd = s.min_withdrawal_usd,
    swap_fee_pct = s.swap_fee_pct, signup_bonus_usd = s.signup_bonus_usd, referral_reward_usd = s.referral_reward_usd,
    updated_at = now()
  where id = 1;
  perform private.audit('Settings updated', (select string_agg(k, ', ') from jsonb_object_keys(p_patch) k));
  return jsonb_build_object('message', 'Settings saved');
exception when invalid_text_representation or numeric_value_out_of_range then
  perform private.fail('One of the values isn’t a valid number.');
end $$;

create or replace function public.send_broadcast(p_audience text, p_user_ids uuid[], p_title text, p_body text, p_tone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_ids uuid[];
  v_who text;
begin
  perform private.require_admin();
  if v_title = '' then perform private.fail('Add a title.'); end if;
  if char_length(v_title) > 80 then perform private.fail('Keep the title under 80 characters.'); end if;
  if v_body = '' then perform private.fail('Write a message.'); end if;
  if char_length(v_body) > 500 then perform private.fail('Keep the message under 500 characters.'); end if;
  if coalesce(p_tone, '') not in ('info', 'success', 'warning', 'error') then perform private.fail('Choose a style.'); end if;
  if coalesce(p_audience, '') not in ('all', 'selected', 'individual') then perform private.fail('Choose who gets it.'); end if;
  if p_audience = 'all' then
    select array_agg(id) into v_ids from public.profiles;
  else
    select array_agg(distinct p.id) into v_ids from public.profiles p where p.id = any (coalesce(p_user_ids, '{}'));
  end if;
  if p_audience = 'individual' and coalesce(array_length(v_ids, 1), 0) <> 1 then perform private.fail('Choose a user.'); end if;
  if coalesce(array_length(v_ids, 1), 0) = 0 then perform private.fail('Choose at least one user.'); end if;
  insert into public.notifications (user_id, title, body, tone) select unnest(v_ids), v_title, v_body, p_tone;
  insert into public.broadcasts (audience, user_ids, title, body, tone) values (p_audience, v_ids, v_title, v_body, p_tone);
  v_who := case when array_length(v_ids, 1) = 1 then (select name from public.profiles where id = v_ids[1])
                else array_length(v_ids, 1) || ' users' end;
  perform private.audit('Notification sent', '"' || v_title || '" → '
    || case when p_audience = 'all' then 'all users' else array_length(v_ids, 1) || ' user' || case when array_length(v_ids, 1) = 1 then '' else 's' end end);
  return jsonb_build_object('message', 'Notification sent to ' || v_who);
end $$;

-- Deposit addresses are build-time constants; the console only records that someone tried to change them.
create or replace function public.log_deposit_address_attempt(p_detail text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform private.audit('Deposit address change blocked', left(coalesce(p_detail, 'no changes'), 500));
end $$;

-- ------------------------------------------------------------------ who may call what

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin() to anon, authenticated;

revoke execute on all functions in schema public from public, anon;

grant execute on function
  public.get_state(), public.lookup_recipient(text), public.update_profile(text, text),
  public.update_avatar(text, boolean, text), public.update_prefs(jsonb, text), public.mark_notifications_read(),
  public.connect_wallet(text), public.submit_kyc(text, text, text, text, text, text, text, text),
  public.request_deposit(text, text, numeric, numeric, text, text),
  public.request_withdrawal(text, numeric, numeric, text, text, text),
  public.transfer_to_user(text, text, numeric, numeric, text), public.invest(numeric), public.redeem(uuid, numeric),
  public.pay_card_activation(), public.finalize_card_activation(), public.set_card_frozen(boolean),
  public.update_card_settings(numeric, boolean), public.admin_unlock(text), public.admin_lock(),
  public.review_kyc(uuid, boolean, text), public.review_deposit(uuid, boolean, text),
  public.review_withdrawal(uuid, boolean, text), public.set_user_suspended(uuid, boolean, text),
  public.credit_user(uuid, text, numeric, numeric, text), public.update_settings(jsonb),
  public.send_broadcast(text, uuid[], text, text, text), public.log_deposit_address_attempt(text)
to authenticated;

grant execute on function public.referrer_name(text) to anon, authenticated;

-- Trades are priced server-side by the `trade` Edge Function, which calls this with the service role.
revoke execute on function public.swap_assets_service(uuid, text, text, numeric, numeric, numeric) from authenticated;
grant execute on function public.swap_assets_service(uuid, text, text, numeric, numeric, numeric) to service_role;
