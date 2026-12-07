-- Helpers, the new-account trigger, the app's read endpoint and every user action.
-- Each action runs as one transaction and locks the caller's profile row first, so
-- concurrent requests are processed one after another and can't spend the same money twice.
-- Errors are raised with a plain-English message the app shows as-is.

-- ------------------------------------------------------------------ helpers

create or replace function private.fail(msg text)
returns void language plpgsql as $$
begin
  raise exception using message = msg, errcode = 'P0001';
end $$;

create or replace function private.ms(t timestamptz)
returns bigint language sql immutable as $$
  select (extract(epoch from t) * 1000)::bigint
$$;

create or replace function private.fmt_usd(n numeric)
returns text language sql immutable as $$
  select '$' || case when n = trunc(n) then to_char(n, 'FM999,999,999,990') else to_char(n, 'FM999,999,999,990.00') end
$$;

-- 0.05000000 -> 0.05 (no trailing zeros)
create or replace function private.fmt_num(n numeric)
returns text language sql immutable as $$
  select case when n = trunc(n) then trunc(n)::text else rtrim(rtrim(round(n, 8)::text, '0'), '.') end
$$;

create or replace function private.label(p_asset text)
returns text language sql stable set search_path = '' as $$
  select case when p_asset = 'usd' then 'USD'
              else coalesce((select symbol from public.coins where id = p_asset), upper(p_asset)) end
$$;

create or replace function private.notify(p_user uuid, p_title text, p_body text, p_tone text default 'info')
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, title, body, tone) values (p_user, p_title, p_body, p_tone)
$$;

create or replace function private.audit(p_action text, p_target text)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor, action, target) values (auth.uid(), p_action, coalesce(p_target, ''))
$$;

create or replace function private.tx(p_user uuid, p_type text, p_title text, p_detail text, p_usd numeric,
                                      p_status text default 'completed', p_ref uuid default null)
returns uuid language sql security definer set search_path = '' as $$
  insert into public.transactions (user_id, type, title, detail, usd, status, ref_id)
  values (p_user, p_type, p_title, coalesce(p_detail, ''), round(coalesce(p_usd, 0), 2), p_status, p_ref)
  returning id
$$;

create or replace function private.balance(p_user uuid, p_asset text)
returns numeric language sql stable security definer set search_path = '' as $$
  select case when p_asset = 'usd' then (select usd from public.profiles where id = p_user)
              else coalesce((select amount from public.holdings where user_id = p_user and asset = p_asset), 0) end
$$;

-- Add (or with a negative delta, remove) an asset. Callers check the balance first.
create or replace function private.adjust(p_user uuid, p_asset text, p_delta numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_asset = 'usd' then
    update public.profiles set usd = round(usd + p_delta, 2) where id = p_user;
  elsif p_delta >= 0 then
    insert into public.holdings (user_id, asset, amount) values (p_user, p_asset, round(p_delta, 8))
    on conflict (user_id, asset) do update set amount = round(public.holdings.amount + excluded.amount, 8);
  else
    update public.holdings set amount = round(amount + p_delta, 8) where user_id = p_user and asset = p_asset;
    delete from public.holdings where user_id = p_user and asset = p_asset and amount <= 0;
  end if;
end $$;

create or replace function private.valid_asset(p_asset text, p_allow_usd boolean default true)
returns boolean language sql stable set search_path = '' as $$
  select (p_allow_usd and p_asset = 'usd') or exists (select 1 from public.coins where id = p_asset)
$$;

-- The caller's (or a given user's) profile, locked for this transaction. Refuses suspended accounts.
create or replace function private.active_user(p_id uuid)
returns public.profiles language plpgsql security definer set search_path = '' as $$
declare r public.profiles;
begin
  if p_id is null then perform private.fail('Please sign in again.'); end if;
  select * into r from public.profiles where id = p_id for update;
  if not found then perform private.fail('Account not found. Please sign in again.'); end if;
  if r.status = 'suspended' then perform private.fail('This account is suspended. Contact support to resolve it.'); end if;
  return r;
end $$;

create or replace function private.active_me()
returns public.profiles language sql security definer set search_path = '' as $$
  select private.active_user(auth.uid())
$$;

create or replace function private.issue_card()
returns jsonb language sql volatile as $$
  select jsonb_build_object(
    'status', 'inactive',
    'frozen', false,
    'number', '41' || lpad(floor(random() * 1e10)::bigint::text, 10, '0') || '5878',
    'expiry', to_char(now(), 'MM') || '/' || to_char(now() + interval '3 years', 'YY'),
    'cvv', (100 + floor(random() * 900))::int::text,
    'spendLimit', 2000,
    'onlinePayments', true)
$$;

create or replace function private.make_referral_code(p_name text)
returns text language plpgsql volatile set search_path = '' as $$
declare
  v_base text := coalesce(nullif(left(upper(regexp_replace(p_name, '[^a-zA-Z]', '', 'g')), 6), ''), 'CHAIN');
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    v_code := v_base
      || substr(v_chars, 1 + floor(random() * 32)::int, 1)
      || substr(v_chars, 1 + floor(random() * 32)::int, 1)
      || substr(v_chars, 1 + floor(random() * 32)::int, 1);
    exit when not exists (select 1 from public.profiles where referral_code = v_code);
  end loop;
  return v_code;
end $$;

create or replace function private.position_value(i public.investments)
returns numeric language sql stable as $$
  select case when i.status <> 'active' then 0
    else i.principal + i.principal * (i.rate_pct / 100)
         * (greatest(0, extract(epoch from now() - i.started_at)) / 86400.0 / i.period_days) end
$$;

-- ------------------------------------------------------------------ JSON shapes (match src/types)

create or replace function private.user_json(p public.profiles)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p.id, 'name', p.name, 'email', p.email, 'phone', p.phone, 'avatar', p.avatar, 'gender', p.gender,
    'joinedAt', private.ms(p.joined_at), 'status', p.status, 'suspendReason', p.suspend_reason, 'kyc', p.kyc,
    'usd', p.usd,
    'holdings', coalesce((select jsonb_object_agg(h.asset, h.amount) from public.holdings h where h.user_id = p.id), '{}'::jsonb),
    'stocks', p.stocks, 'card', p.card, 'prefs', p.prefs, 'connectedWallet', p.connected_wallet,
    'referralCode', p.referral_code, 'referredBy', p.referred_by,
    'referralRewardedAt', private.ms(p.referral_rewarded_at)))
$$;

create or replace function private.settings_json(s public.settings)
returns jsonb language sql stable as $$
  select jsonb_build_object(
    'cardFee', s.card_fee, 'cardPromoFree', s.card_promo_free, 'earnRatePct', s.earn_rate_pct,
    'earnPeriodDays', s.earn_period_days, 'seasonLabel', s.season_label, 'minWithdrawalUsd', s.min_withdrawal_usd,
    'swapFeePct', s.swap_fee_pct, 'signupBonusUsd', s.signup_bonus_usd, 'referralRewardUsd', s.referral_reward_usd)
$$;

-- ------------------------------------------------------------------ new accounts

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text := left(regexp_replace(btrim(coalesce(v_meta ->> 'name', '')), '\s+', ' ', 'g'), 80);
  v_gender text := v_meta ->> 'gender';
  v_code text := upper(btrim(coalesce(v_meta ->> 'referral_code', '')));
  v_set public.settings;
  v_ref public.profiles;
  v_first text;
begin
  if char_length(v_name) < 2 then v_name := left(split_part(coalesce(new.email, ''), '@', 1), 80); end if;
  if char_length(v_name) < 2 then v_name := 'Chain user'; end if;
  if v_gender is null or v_gender not in ('male', 'female') then v_gender := null; end if;
  v_first := split_part(v_name, ' ', 1);

  select * into v_set from public.settings where id = 1;
  if v_code <> '' then
    select * into v_ref from public.profiles where referral_code = v_code;
  end if;

  insert into public.profiles (id, name, email, gender, usd, card, referral_code, referred_by)
  values (new.id, v_name, lower(coalesce(new.email, new.id::text || '@unknown')), v_gender,
          v_set.signup_bonus_usd, private.issue_card(), private.make_referral_code(v_name), v_ref.id);

  if v_set.signup_bonus_usd > 0 then
    perform private.tx(new.id, 'bonus', 'Welcome bonus', 'Free credit for joining Chain Wallet', v_set.signup_bonus_usd);
  end if;
  perform private.notify(new.id, 'Welcome, ' || v_first,
    case when v_set.signup_bonus_usd > 0
      then private.fmt_usd(v_set.signup_bonus_usd) || ' has been added to your wallet. Verify your identity to unlock withdrawals.'
      else 'Verify your identity to unlock withdrawals.' end, 'success');
  if v_ref.id is not null then
    perform private.notify(v_ref.id, v_first || ' joined with your code',
      case when v_set.referral_reward_usd > 0
        then 'You’ll get ' || private.fmt_usd(v_set.referral_reward_usd) || ' when they verify their identity.'
        else 'Thanks for spreading the word.' end);
  end if;
  insert into public.audit_log (actor, action, target)
  values (new.id, 'User registered', lower(coalesce(new.email, '')) || coalesce(' · referred by ' || v_ref.email, '')
          || case when v_set.signup_bonus_usd > 0 then ' · bonus ' || private.fmt_usd(v_set.signup_bonus_usd) else '' end);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Keep the profile email in step when a user confirms an email change.
create or replace function private.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = lower(new.email) where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (new.email is distinct from old.email and new.email is not null)
  execute function private.handle_user_email_change();

-- ------------------------------------------------------------------ read: everything the app shows

create or replace function public.get_state()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean := private.is_admin();
begin
  if v_uid is null then return null; end if;
  return jsonb_build_object(
    'adminUnlocked', v_admin,
    'isAdmin', coalesce((select is_admin from public.profiles where id = v_uid), false),
    'settings', (select private.settings_json(s) from public.settings s where id = 1),
    'users', coalesce((select jsonb_agg(private.user_json(p) order by p.joined_at)
                       from public.profiles p where v_admin or p.id = v_uid), '[]'::jsonb),
    'deposits', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', d.id, 'userId', d.user_id, 'method', d.method, 'asset', d.asset, 'amount', d.amount, 'usdValue', d.usd_value,
        'reference', d.reference, 'network', d.network, 'status', d.status, 'createdAt', private.ms(d.created_at),
        'reviewedAt', private.ms(d.reviewed_at), 'note', d.note)) order by d.created_at desc)
      from (select * from public.deposits where v_admin or user_id = v_uid order by created_at desc limit 500) d), '[]'::jsonb),
    'withdrawals', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', w.id, 'userId', w.user_id, 'asset', w.asset, 'amount', w.amount, 'usdValue', w.usd_value,
        'destination', w.destination, 'network', w.network, 'kind', w.kind, 'status', w.status,
        'createdAt', private.ms(w.created_at), 'reviewedAt', private.ms(w.reviewed_at), 'payoutRef', w.payout_ref,
        'note', w.note)) order by w.created_at desc)
      from (select * from public.withdrawals where v_admin or user_id = v_uid order by created_at desc limit 500) w), '[]'::jsonb),
    'kyc', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', k.id, 'userId', k.user_id, 'fullName', k.full_name, 'dob', k.dob, 'country', k.country, 'address', k.address,
        'docType', k.doc_type, 'docNumber', k.doc_number, 'docFileName', k.doc_file_name, 'selfieFileName', k.selfie_file_name,
        'status', k.status, 'createdAt', private.ms(k.created_at), 'reviewedAt', private.ms(k.reviewed_at), 'note', k.note))
        order by k.created_at desc)
      from (select * from public.kyc_requests where v_admin or user_id = v_uid order by created_at desc limit 500) k), '[]'::jsonb),
    'investments', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', i.id, 'userId', i.user_id, 'principal', i.principal, 'ratePct', i.rate_pct, 'periodDays', i.period_days,
        'season', i.season, 'startedAt', private.ms(i.started_at), 'status', i.status, 'closedAt', private.ms(i.closed_at),
        'payout', i.payout)) order by i.started_at desc)
      from public.investments i where v_admin or i.user_id = v_uid), '[]'::jsonb),
    'transactions', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', t.id, 'userId', t.user_id, 'type', t.type, 'title', t.title, 'detail', t.detail, 'usd', t.usd,
        'status', t.status, 'createdAt', private.ms(t.created_at), 'refId', t.ref_id)) order by t.created_at desc)
      from (select * from public.transactions where v_admin or user_id = v_uid order by created_at desc limit 1000) t), '[]'::jsonb),
    'notifications', coalesce((select jsonb_agg(jsonb_build_object(
        'id', n.id, 'userId', n.user_id, 'title', n.title, 'body', n.body, 'createdAt', private.ms(n.created_at),
        'read', n.read, 'tone', n.tone) order by n.created_at desc)
      from (select * from public.notifications where user_id = v_uid order by created_at desc limit 200) n), '[]'::jsonb),
    'audit', case when v_admin then coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'at', private.ms(a.at), 'action', a.action, 'target', a.target) order by a.at desc)
      from (select * from public.audit_log order by at desc limit 200) a), '[]'::jsonb) else '[]'::jsonb end,
    'broadcasts', case when v_admin then coalesce((select jsonb_agg(jsonb_build_object(
        'id', b.id, 'audience', b.audience, 'userIds', to_jsonb(b.user_ids), 'title', b.title, 'body', b.body,
        'tone', b.tone, 'sentAt', private.ms(b.sent_at)) order by b.sent_at desc)
      from (select * from public.broadcasts order by sent_at desc limit 100) b), '[]'::jsonb) else '[]'::jsonb end
  );
end $$;

-- Recipient preview in the Send sheet. Only verified users can look people up (they're the only
-- ones who can send), and only a name and picture come back.
create or replace function public.lookup_recipient(p_email text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; r public.profiles;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null or me.kyc <> 'verified' or me.status <> 'active' then return null; end if;
  select * into r from public.profiles where email = lower(btrim(p_email));
  if r.id is null then return null; end if;
  return jsonb_strip_nulls(jsonb_build_object('name', r.name, 'gender', r.gender, 'avatar', r.avatar,
    'active', r.status = 'active', 'self', r.id = me.id));
end $$;

-- First name behind a referral code (shown on the sign-up form). Callable before signing in.
create or replace function public.referrer_name(p_code text)
returns text language sql stable security definer set search_path = '' as $$
  select split_part(name, ' ', 1) from public.profiles
  where referral_code = upper(btrim(p_code)) and status = 'active'
$$;

-- ------------------------------------------------------------------ profile

create or replace function public.update_profile(p_name text, p_phone text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if auth.uid() is null then perform private.fail('Please sign in again.'); end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then perform private.fail('Please enter your name.'); end if;
  if char_length(btrim(coalesce(p_phone, ''))) > 32 then perform private.fail('That phone number is too long.'); end if;
  update public.profiles set name = v_name, phone = nullif(btrim(coalesce(p_phone, '')), '') where id = auth.uid();
  return jsonb_build_object('message', 'Personal information saved');
end $$;

create or replace function public.update_avatar(p_avatar text default null, p_clear boolean default false, p_gender text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.fail('Please sign in again.'); end if;
  if p_avatar is not null and p_avatar !~ '^data:image/(png|jpeg|webp);base64,' then perform private.fail('That file isn’t a supported image.'); end if;
  if p_avatar is not null and char_length(p_avatar) > 400000 then perform private.fail('That image is too large. Try a smaller one.'); end if;
  if p_gender is not null and p_gender not in ('male', 'female') then perform private.fail('Choose male or female.'); end if;
  update public.profiles set
    avatar = case when p_clear then null when p_avatar is not null then p_avatar else avatar end,
    gender = coalesce(p_gender, gender)
  where id = auth.uid();
  return jsonb_build_object('message', case when p_avatar is not null then 'Profile photo updated'
                                            when p_clear then 'Photo removed' else 'Profile character updated' end);
end $$;

create or replace function public.update_prefs(p_patch jsonb, p_message text default 'Preferences saved')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_prefs jsonb; v_n jsonb;
begin
  if auth.uid() is null then perform private.fail('Please sign in again.'); end if;
  select prefs into v_prefs from public.profiles where id = auth.uid() for update;
  if p_patch ? 'currency' then
    if p_patch ->> 'currency' not in ('USD', 'EUR', 'GBP', 'NGN') then perform private.fail('Unsupported currency.'); end if;
    v_prefs := jsonb_set(v_prefs, '{currency}', p_patch -> 'currency');
  end if;
  if p_patch ? 'twoFactor' and jsonb_typeof(p_patch -> 'twoFactor') = 'boolean' then
    v_prefs := jsonb_set(v_prefs, '{twoFactor}', p_patch -> 'twoFactor');
  end if;
  if jsonb_typeof(p_patch -> 'notifications') = 'object' then
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into v_n
    from jsonb_each(p_patch -> 'notifications')
    where key in ('deposits', 'withdrawals', 'earn', 'marketing') and jsonb_typeof(value) = 'boolean';
    v_prefs := jsonb_set(v_prefs, '{notifications}', coalesce(v_prefs -> 'notifications', '{}'::jsonb) || v_n);
  end if;
  update public.profiles set prefs = v_prefs where id = auth.uid();
  return jsonb_build_object('message', left(coalesce(p_message, 'Preferences saved'), 80));
end $$;

create or replace function public.mark_notifications_read()
returns void language sql security definer set search_path = '' as $$
  update public.notifications set read = true where user_id = auth.uid() and not read
$$;

create or replace function public.connect_wallet(p_address text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.fail('Please sign in again.'); end if;
  if p_address is not null and p_address !~ '^[A-Za-z0-9:._-]{8,128}$' then perform private.fail('That wallet address doesn’t look right.'); end if;
  update public.profiles set connected_wallet = p_address where id = auth.uid();
  return jsonb_build_object('message', case when p_address is null then 'Wallet disconnected' else 'Wallet connected' end);
end $$;

-- ------------------------------------------------------------------ verification

create or replace function public.submit_kyc(p_full_name text, p_dob text, p_country text, p_address text, p_doc_type text,
                                             p_doc_number text, p_doc_file_name text, p_selfie_file_name text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.active_me();
begin
  if me.kyc = 'verified' then perform private.fail('Your identity is already verified.'); end if;
  if me.kyc = 'pending' then perform private.fail('Your verification is already under review.'); end if;
  if char_length(btrim(coalesce(p_full_name, ''))) < 2 then perform private.fail('Enter your full legal name.'); end if;
  if coalesce(p_doc_type, '') not in ('passport', 'national_id', 'drivers_license') then perform private.fail('Choose a document type.'); end if;
  if char_length(btrim(coalesce(p_doc_number, ''))) < 4 then perform private.fail('Enter your document number.'); end if;
  if char_length(btrim(coalesce(p_doc_file_name, ''))) = 0 then perform private.fail('Upload a photo of your document.'); end if;
  insert into public.kyc_requests (user_id, full_name, dob, country, address, doc_type, doc_number, doc_file_name, selfie_file_name)
  values (me.id, btrim(p_full_name), coalesce(p_dob, ''), coalesce(p_country, ''), left(coalesce(p_address, ''), 300), p_doc_type,
          left(btrim(p_doc_number), 60), left(p_doc_file_name, 200), left(p_selfie_file_name, 200));
  update public.profiles set kyc = 'pending' where id = me.id;
  perform private.notify(me.id, 'Verification submitted', 'We’re reviewing your documents. This usually takes under 24 hours.');
  return jsonb_build_object('message', 'Verification submitted for review');
end $$;

-- ------------------------------------------------------------------ deposits

create or replace function public.request_deposit(p_method text, p_asset text, p_amount numeric, p_usd_value numeric,
                                                  p_reference text default null, p_network text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.active_me();
  v_id uuid;
  v_label text;
begin
  if coalesce(p_method, '') not in ('card', 'crypto', 'wallet') then perform private.fail('Choose a deposit method.'); end if;
  if not private.valid_asset(p_asset) then perform private.fail('Choose an asset to deposit.'); end if;
  if p_method = 'crypto' and not exists (select 1 from public.coins where id = p_asset and can_deposit) then
    perform private.fail('Deposits aren’t available for that coin.');
  end if;
  if not (p_amount > 0) then perform private.fail('Enter an amount greater than zero.'); end if;
  if p_method = 'card' and p_amount < 5 then perform private.fail('Minimum card deposit is $5.'); end if;
  if (select count(*) from public.deposits where user_id = me.id and status = 'pending') >= 10 then
    perform private.fail('You have 10 deposits waiting for review. Please wait for those first.');
  end if;
  insert into public.deposits (user_id, method, asset, amount, usd_value, reference, network)
  values (me.id, p_method, p_asset, round(p_amount, 8), round(greatest(coalesce(p_usd_value, 0), 0), 2),
          left(nullif(btrim(coalesce(p_reference, '')), ''), 200), left(p_network, 60))
  returning id into v_id;
  v_label := case p_method when 'card' then 'Bank card' when 'wallet' then 'Connected wallet' else 'Crypto transfer' end;
  perform private.tx(me.id, 'deposit', 'Deposit · ' || v_label,
    case when p_asset = 'usd' then '' else private.fmt_num(p_amount) || ' ' || private.label(p_asset) || ' · ' end || 'Awaiting admin approval',
    greatest(coalesce(p_usd_value, 0), 0), 'pending', v_id);
  return jsonb_build_object('message', 'Deposit submitted — it will be credited after approval', 'id', v_id);
end $$;

-- ------------------------------------------------------------------ withdrawals & sends

create or replace function public.request_withdrawal(p_asset text, p_amount numeric, p_usd_value numeric, p_destination text,
                                                     p_kind text, p_network text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.active_me();
  v_set public.settings;
  v_amount numeric := round(coalesce(p_amount, 0), 8);
  v_usd numeric;
  v_bal numeric;
  v_id uuid;
begin
  if me.kyc <> 'verified' then perform private.fail('Verify your identity before withdrawing.'); end if;
  if coalesce(p_kind, '') not in ('bank', 'crypto') then perform private.fail('Choose where to send the money.'); end if;
  if p_kind = 'bank' and p_asset <> 'usd' then perform private.fail('Bank withdrawals are paid from your USD balance.'); end if;
  if p_kind = 'crypto' and not private.valid_asset(p_asset, false) then perform private.fail('Choose a coin to send.'); end if;
  if not (v_amount > 0) then perform private.fail('Enter an amount greater than zero.'); end if;
  if char_length(btrim(coalesce(p_destination, ''))) = 0 then perform private.fail('Add a destination.'); end if;
  v_usd := case when p_asset = 'usd' then v_amount else round(greatest(coalesce(p_usd_value, 0), 0), 2) end;
  select * into v_set from public.settings where id = 1;
  if v_usd < v_set.min_withdrawal_usd then perform private.fail('Minimum withdrawal is ' || private.fmt_usd(v_set.min_withdrawal_usd) || '.'); end if;
  v_bal := private.balance(me.id, p_asset);
  if v_amount > v_bal then
    if v_amount - v_bal <= 0.00000001 then v_amount := v_bal; else perform private.fail('Insufficient balance.'); end if;
  end if;
  -- Funds are held (debited) while the request is reviewed; a rejection refunds them.
  perform private.adjust(me.id, p_asset, -v_amount);
  insert into public.withdrawals (user_id, asset, amount, usd_value, destination, network, kind)
  values (me.id, p_asset, v_amount, v_usd, left(btrim(p_destination), 200), left(p_network, 60), p_kind)
  returning id into v_id;
  perform private.tx(me.id, case when p_kind = 'crypto' then 'send' else 'withdrawal' end,
    case when p_kind = 'crypto' then 'Send ' || private.label(p_asset) else 'Withdrawal to bank' end,
    'Pending admin approval', -v_usd, 'pending', v_id);
  return jsonb_build_object('message', 'Request submitted — funds are on hold pending approval', 'id', v_id);
end $$;

-- Instant in-app transfer by email. Never leaves the platform, so no admin approval.
-- The sender must be verified, which stops sign-up bonuses being farmed out of throwaway accounts.
create or replace function public.transfer_to_user(p_email text, p_asset text, p_amount numeric, p_usd_value numeric default 0,
                                                   p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_rid uuid;
  me public.profiles;
  r public.profiles;
  v_amount numeric;
  v_bal numeric;
  v_usd numeric;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 80), '');
  v_what text;
begin
  if v_uid is null then perform private.fail('Please sign in again.'); end if;
  if coalesce(p_email, '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then perform private.fail('Enter the recipient’s email address.'); end if;
  select id into v_rid from public.profiles where email = lower(btrim(p_email));
  if v_rid is null then perform private.fail('No Chain Wallet account uses that email.'); end if;
  if v_rid = v_uid then perform private.fail('You can’t send money to yourself.'); end if;
  -- Lock both accounts in a fixed order so two people sending to each other can't deadlock.
  perform 1 from public.profiles where id in (v_uid, v_rid) order by id for update;
  me := private.active_user(v_uid);
  select * into r from public.profiles where id = v_rid;
  if me.kyc <> 'verified' then perform private.fail('Verify your identity before sending money.'); end if;
  if r.status <> 'active' then perform private.fail('That account can’t receive money right now.'); end if;
  if not private.valid_asset(p_asset) then perform private.fail('Choose an asset to send.'); end if;
  v_amount := case when p_asset = 'usd' then round(coalesce(p_amount, 0), 2) else round(coalesce(p_amount, 0), 8) end;
  if not (v_amount > 0) then perform private.fail('Enter an amount greater than zero.'); end if;
  v_bal := private.balance(me.id, p_asset);
  if v_amount > v_bal then
    if v_amount - v_bal <= 0.00000001 then v_amount := v_bal; else perform private.fail('Insufficient ' || private.label(p_asset) || ' balance.'); end if;
  end if;
  v_usd := case when p_asset = 'usd' then v_amount else round(greatest(coalesce(p_usd_value, 0), 0), 2) end;
  v_what := case when p_asset = 'usd' then private.fmt_usd(v_amount) else private.fmt_num(v_amount) || ' ' || private.label(p_asset) end;
  perform private.adjust(me.id, p_asset, -v_amount);
  perform private.adjust(r.id, p_asset, v_amount);
  perform private.tx(me.id, 'transfer_out', 'Sent to ' || r.name, coalesce(v_note, case when p_asset = 'usd' then 'In-app transfer' else v_what end), -v_usd);
  perform private.tx(r.id, 'transfer_in', 'Received from ' || me.name, coalesce(v_note, case when p_asset = 'usd' then 'In-app transfer' else v_what end), v_usd);
  perform private.notify(r.id, 'Money received', me.name || ' sent you ' || v_what || coalesce(': “' || v_note || '”', '.'), 'success');
  perform private.audit('In-app transfer', v_what || ' · ' || me.email || ' → ' || r.email);
  return jsonb_build_object('message', 'Sent ' || v_what || ' to ' || split_part(r.name, ' ', 1));
end $$;

-- ------------------------------------------------------------------ buy / sell / swap
-- Only the `trade` Edge Function calls this (service role), after fetching live prices
-- server-side, so a client can't choose its own price.

create or replace function public.swap_assets_service(p_user uuid, p_from text, p_to text, p_amount numeric,
                                                      p_price_from numeric, p_price_to numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.active_user(p_user);
  v_fee numeric;
  v_amount numeric := round(coalesce(p_amount, 0), case when p_from = 'usd' then 2 else 8 end);
  v_bal numeric;
  v_usd numeric;
  v_out numeric;
  v_title text;
  v_msg text;
begin
  if p_from = p_to then perform private.fail('Choose two different assets.'); end if;
  if not private.valid_asset(p_from) or not private.valid_asset(p_to) then perform private.fail('Choose a supported asset.'); end if;
  if not (v_amount > 0) then perform private.fail('Enter an amount greater than zero.'); end if;
  if not (p_price_from > 0 and p_price_to > 0) then perform private.fail('Live price unavailable — try again in a moment.'); end if;
  v_bal := private.balance(me.id, p_from);
  if v_amount > v_bal then
    if v_amount - v_bal <= 0.00000001 then v_amount := v_bal; else perform private.fail('Insufficient ' || private.label(p_from) || ' balance.'); end if;
  end if;
  select swap_fee_pct / 100 into v_fee from public.settings where id = 1;
  v_usd := v_amount * p_price_from;
  v_out := round(v_usd * (1 - v_fee) / p_price_to, case when p_to = 'usd' then 2 else 8 end);
  if not (v_out > 0) then perform private.fail('That amount is too small to trade.'); end if;
  perform private.adjust(me.id, p_from, -v_amount);
  perform private.adjust(me.id, p_to, v_out);
  v_title := case when p_from = 'usd' then 'Bought ' || private.label(p_to)
                  when p_to = 'usd' then 'Sold ' || private.label(p_from)
                  else 'Swap ' || private.label(p_from) || ' → ' || private.label(p_to) end;
  perform private.tx(me.id, 'swap', v_title, private.fmt_num(v_out) || ' ' || private.label(p_to) || ' received', -(v_usd * v_fee));
  v_msg := case when p_from = 'usd' then 'Bought ' || private.fmt_num(v_out) || ' ' || private.label(p_to)
                when p_to = 'usd' then 'Sold ' || private.fmt_num(v_amount) || ' ' || private.label(p_from) || ' for ' || private.fmt_usd(v_out)
                else 'Swapped to ' || private.fmt_num(v_out) || ' ' || private.label(p_to) end;
  return jsonb_build_object('message', v_msg);
end $$;

-- ------------------------------------------------------------------ stake & earn

create or replace function public.invest(p_amount numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.active_me();
  s public.settings;
  v_principal numeric := round(coalesce(p_amount, 0), 2);
begin
  if not (v_principal > 0) then perform private.fail('Enter an amount greater than zero.'); end if;
  if v_principal > me.usd then perform private.fail('Amount is more than your wallet balance.'); end if;
  select * into s from public.settings where id = 1;
  perform private.adjust(me.id, 'usd', -v_principal);
  insert into public.investments (user_id, principal, rate_pct, period_days, season)
  values (me.id, v_principal, s.earn_rate_pct, s.earn_period_days, s.season_label);
  perform private.tx(me.id, 'invest', 'Staked', private.fmt_num(s.earn_rate_pct) || '% every ' || s.earn_period_days || ' days', 0);
  return jsonb_build_object('message', 'Staked ' || private.fmt_usd(v_principal) || ' — earning ' || private.fmt_num(s.earn_rate_pct)
                                       || '% every ' || s.earn_period_days || ' days');
end $$;

-- Take `p_amount` (or everything when null) out of a stake, back to the cash balance.
create or replace function public.redeem(p_investment uuid, p_amount numeric default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.active_me();
  i public.investments;
  v_value numeric;
  v_take numeric;
  v_full boolean;
  v_paid numeric;
begin
  select * into i from public.investments where id = p_investment and user_id = me.id and status = 'active' for update;
  if i.id is null then perform private.fail('Investment not found.'); end if;
  v_value := private.position_value(i);
  v_take := case when p_amount is null then v_value else least(p_amount, v_value) end;
  if not (v_take > 0) then perform private.fail('Enter an amount greater than zero.'); end if;
  v_full := v_value - v_take < 0.01;
  v_paid := round(case when v_full then v_value else v_take end, 2);
  perform private.adjust(me.id, 'usd', v_paid);
  if v_full then
    update public.investments set status = 'closed', closed_at = now(), payout = v_paid where id = i.id;
  else
    -- Crystallise accrued interest into the remaining principal and keep the locked terms.
    update public.investments set principal = round(v_value - v_take, 2), started_at = now() where id = i.id;
  end if;
  perform private.tx(me.id, 'redeem', 'Unstaked', case when v_full then 'Stake closed' else 'Partial unstake' end, 0);
  return jsonb_build_object('message', private.fmt_usd(v_paid) || ' returned to your wallet');
end $$;

-- ------------------------------------------------------------------ card

create or replace function public.pay_card_activation()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.active_me();
  s public.settings;
  v_fee numeric;
begin
  if me.card ->> 'status' <> 'inactive' then perform private.fail('Card activation is already in progress.'); end if;
  select * into s from public.settings where id = 1;
  v_fee := case when s.card_promo_free then 0 else s.card_fee end;
  if v_fee > me.usd then perform private.fail('You need at least ' || private.fmt_usd(v_fee) || ' in your wallet. Add balance first.'); end if;
  perform private.adjust(me.id, 'usd', -v_fee);
  update public.profiles
  set card = card || jsonb_build_object('status', 'pending', 'pendingSince', private.ms(now()), 'feePaid', v_fee)
  where id = me.id;
  perform private.tx(me.id, 'card_fee', 'Card activation', case when v_fee = 0 then 'Free — promo' else 'One-time fee' end, -v_fee, 'pending');
  return jsonb_build_object('message', case when v_fee = 0 then 'Promo applied — activating your card'
                                            else 'Paid ' || private.fmt_usd(v_fee) || ' — confirming payment' end);
end $$;

-- Called by the app once the (simulated) payment processor has had time to settle.
create or replace function public.finalize_card_activation()
returns boolean language plpgsql security definer set search_path = '' as $$
declare me public.profiles;
begin
  select * into me from public.profiles where id = auth.uid() for update;
  if me.id is null or me.card ->> 'status' <> 'pending'
     or coalesce((me.card ->> 'pendingSince')::bigint, 0) + 4000 > private.ms(now()) then
    return false;
  end if;
  update public.profiles
  set card = (card - 'pendingSince') || jsonb_build_object('status', 'active', 'activatedAt', private.ms(now()))
  where id = me.id;
  update public.transactions set status = 'completed' where user_id = me.id and type = 'card_fee' and status = 'pending';
  perform private.notify(me.id, 'Your card is active', 'Your Chain Wallet virtual card is ready to use.', 'success');
  return true;
end $$;

create or replace function public.set_card_frozen(p_frozen boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.active_me();
begin
  if me.card ->> 'status' <> 'active' then perform private.fail('Activate your card first.'); end if;
  update public.profiles set card = jsonb_set(card, '{frozen}', to_jsonb(coalesce(p_frozen, false))) where id = me.id;
  return jsonb_build_object('message', case when p_frozen then 'Card frozen' else 'Card unfrozen' end);
end $$;

create or replace function public.update_card_settings(p_spend_limit numeric, p_online_payments boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.fail('Please sign in again.'); end if;
  if not (p_spend_limit >= 50 and p_spend_limit <= 50000) then perform private.fail('Spending limit must be between $50 and $50,000.'); end if;
  update public.profiles
  set card = card || jsonb_build_object('spendLimit', round(p_spend_limit, 2), 'onlinePayments', coalesce(p_online_payments, true))
  where id = auth.uid();
  return jsonb_build_object('message', 'Card settings saved');
end $$;
