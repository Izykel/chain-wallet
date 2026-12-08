-- 1. Receipts for in-app transfers. Every send-by-email now writes a row to public.transfers with a
--    reference number and a snapshot of both parties, so sender and recipient can open a receipt
--    later even if a name changes. The sender's email is masked on the recipient's copy.
-- 2. Crypto deposits can be approved for the amount that actually arrived. The admin checks the
--    transaction on the block explorer and enters what was received; the user's figure is kept in
--    the deposit note.

-- ------------------------------------------------------------------ transfers

create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  sender_id uuid references public.profiles (id) on delete set null,
  recipient_id uuid references public.profiles (id) on delete set null,
  sender_name text not null,
  sender_email text not null,
  recipient_name text not null,
  recipient_email text not null,
  asset text not null,
  amount numeric(30, 8) not null check (amount > 0),
  usd_value numeric(20, 2) not null default 0,
  note text,
  created_at timestamptz not null default now()
);
create index on public.transfers (sender_id, created_at desc);
create index on public.transfers (recipient_id, created_at desc);

alter table public.transfers enable row level security;
create policy "own transfers or admin" on public.transfers for select to authenticated
  using (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()) or (select private.is_admin()));
revoke insert, update, delete, truncate, trigger, references on public.transfers from anon, authenticated;

-- "jane.doe@gmail.com" -> "j•••@gmail.com"
create or replace function private.mask_email(e text)
returns text language sql immutable set search_path = '' as $$
  select left(e, 1) || '•••@' || split_part(e, '@', 2)
$$;
revoke all on function private.mask_email(text) from public, anon, authenticated;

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
  v_id uuid;
  v_ref text := 'CW-' || upper(encode(extensions.gen_random_bytes(5), 'hex'));
begin
  if v_uid is null then perform private.fail('Please sign in again.'); end if;
  if btrim(coalesce(p_email, '')) !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then perform private.fail('Enter the recipient’s email address.'); end if;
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
  if not private.finite(v_amount) or not private.finite(coalesce(p_usd_value, 0)) then perform private.fail('Enter a valid amount.'); end if;
  if not (v_amount > 0) then perform private.fail('Enter an amount greater than zero.'); end if;
  v_bal := private.balance(me.id, p_asset);
  if v_amount > v_bal then
    if v_amount - v_bal <= 0.00000001 then v_amount := v_bal; else perform private.fail('Insufficient ' || private.label(p_asset) || ' balance.'); end if;
  end if;
  v_usd := case when p_asset = 'usd' then v_amount else round(greatest(coalesce(p_usd_value, 0), 0), 2) end;
  v_what := private.fmt_amount(v_amount, p_asset);
  perform private.adjust(me.id, p_asset, -v_amount);
  perform private.adjust(r.id, p_asset, v_amount);
  insert into public.transfers (reference, sender_id, recipient_id, sender_name, sender_email, recipient_name, recipient_email,
                                asset, amount, usd_value, note)
  values (v_ref, me.id, r.id, me.name, me.email, r.name, r.email, p_asset, v_amount, v_usd, v_note)
  returning id into v_id;
  perform private.tx(me.id, 'transfer_out', 'Sent to ' || r.name, coalesce(v_note, case when p_asset = 'usd' then 'In-app transfer' else v_what end), -v_usd, 'completed', v_id);
  perform private.tx(r.id, 'transfer_in', 'Received from ' || me.name, coalesce(v_note, case when p_asset = 'usd' then 'In-app transfer' else v_what end), v_usd, 'completed', v_id);
  perform private.notify(r.id, 'Money received', me.name || ' sent you ' || v_what || coalesce(': “' || v_note || '”', '.'), 'success');
  perform private.audit('In-app transfer', v_what || ' · ' || me.email || ' → ' || r.email || ' · ' || v_ref);
  return jsonb_build_object('message', 'Sent ' || v_what || ' to ' || split_part(r.name, ' ', 1), 'id', v_id, 'reference', v_ref);
end $$;

-- Add the caller's receipts to get_state().
do $$
declare
  anchor text := $a$    'notifications', coalesce((select jsonb_agg(jsonb_build_object($a$;
  def text := pg_get_functiondef('public.get_state()'::regprocedure);
  n int := (char_length(def) - char_length(replace(def, anchor, ''))) / char_length(anchor);
begin
  if n <> 1 then raise exception 'get_state has % matches for the notifications anchor', n; end if;
  execute replace(def, anchor, $a$    'transfers', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', t.id, 'reference', t.reference, 'senderId', t.sender_id, 'recipientId', t.recipient_id,
        'senderName', t.sender_name,
        'senderEmail', case when v_admin or t.sender_id = v_uid then t.sender_email else private.mask_email(t.sender_email) end,
        'recipientName', t.recipient_name, 'recipientEmail', t.recipient_email,
        'asset', t.asset, 'amount', t.amount, 'usdValue', t.usd_value, 'note', t.note,
        'createdAt', private.ms(t.created_at))) order by t.created_at desc)
      from (select * from public.transfers where v_admin or sender_id = v_uid or recipient_id = v_uid
            order by created_at desc limit 500) t), '[]'::jsonb),
$a$ || anchor);
end $$;

-- ------------------------------------------------------------------ deposits: credit what arrived

drop function public.review_deposit(uuid, boolean, text);

create function public.review_deposit(p_id uuid, p_approve boolean, p_note text default null, p_amount numeric default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.deposits;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
  v_amount numeric;
  v_usd numeric;
  v_changed boolean := false;
begin
  perform private.require_admin();
  select * into d from public.deposits where id = p_id for update;
  if d.id is null or d.status <> 'pending' then perform private.fail('Deposit is no longer pending.'); end if;
  perform 1 from public.profiles where id = d.user_id for update;
  v_amount := d.amount;
  v_usd := d.usd_value;
  if p_approve and p_amount is not null then
    if not private.finite(p_amount) then perform private.fail('Enter a valid amount.'); end if;
    v_amount := round(p_amount, case when d.asset = 'usd' then 2 else 8 end);
    if not (v_amount > 0) then perform private.fail('Enter an amount greater than zero.'); end if;
    if v_amount <> d.amount then
      v_changed := true;
      v_usd := round(d.usd_value * v_amount / d.amount, 2); -- same price the user's estimate used
      v_note := coalesce(v_note, 'User reported ' || private.fmt_amount(d.amount, d.asset) || '; '
                                  || private.fmt_amount(v_amount, d.asset) || ' received.');
    end if;
  end if;
  update public.deposits
  set status = case when p_approve then 'approved' else 'rejected' end, reviewed_at = now(), note = v_note,
      amount = v_amount, usd_value = v_usd
  where id = d.id;
  update public.transactions
  set status = case when p_approve then 'completed' else 'failed' end,
      usd = case when p_approve then v_usd else usd end,
      detail = case when not p_approve then coalesce(v_note, 'Deposit rejected')
                    when v_changed then private.fmt_amount(v_amount, d.asset) || ' received and credited'
                    else 'Credited to your wallet' end
  where ref_id = d.id;
  if p_approve then
    perform private.adjust(d.user_id, d.asset, v_amount);
    perform private.notify(d.user_id, 'Deposit credited',
      private.fmt_amount(v_amount, d.asset) || ' has been added to your balance.'
      || case when v_changed then ' This is the amount that arrived, which differs from the ' || private.fmt_amount(d.amount, d.asset) || ' you entered.' else '' end,
      'success');
  else
    perform private.notify(d.user_id, 'Deposit rejected', coalesce(v_note, 'We could not confirm this deposit.'), 'error');
  end if;
  perform private.audit(case when p_approve then 'Deposit approved' else 'Deposit rejected' end,
    private.fmt_amount(v_amount, d.asset)
    || case when v_changed then ' (user reported ' || private.fmt_amount(d.amount, d.asset) || ')' else '' end
    || ' · ' || d.id);
  return jsonb_build_object('message', case when p_approve then 'Deposit approved and ' || private.fmt_amount(v_amount, d.asset) || ' credited' else 'Deposit rejected' end);
end $$;

revoke execute on function public.review_deposit(uuid, boolean, text, numeric) from public, anon;
grant execute on function public.review_deposit(uuid, boolean, text, numeric) to authenticated;
