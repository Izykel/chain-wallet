-- Chain Wallet schema.
-- Clients can READ their own rows (admins with an unlocked console can read everything).
-- Clients can never write tables directly: every change goes through the security-definer
-- functions in the next migrations, which validate input and lock rows so concurrent
-- requests can't double-spend.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;

-- ------------------------------------------------------------------ reference data

create table public.coins (
  id text primary key,            -- CoinGecko id
  symbol text not null unique,
  name text not null,
  coinbase_product text,          -- e.g. BTC-USD, for server-side price checks
  can_deposit boolean not null default false,
  sort int not null default 0
);

insert into public.coins (id, symbol, name, coinbase_product, can_deposit, sort) values
  ('bitcoin', 'BTC', 'Bitcoin', 'BTC-USD', true, 1),
  ('ethereum', 'ETH', 'Ethereum', 'ETH-USD', true, 2),
  ('solana', 'SOL', 'Solana', 'SOL-USD', true, 3),
  ('binancecoin', 'BNB', 'BNB', null, true, 4),
  ('tether', 'USDT', 'Tether', 'USDT-USD', true, 5),
  ('usd-coin', 'USDC', 'USD Coin', 'USDC-USD', true, 6),
  ('ripple', 'XRP', 'XRP', 'XRP-USD', false, 7),
  ('cardano', 'ADA', 'Cardano', 'ADA-USD', false, 8),
  ('dogecoin', 'DOGE', 'Dogecoin', 'DOGE-USD', false, 9),
  ('tron', 'TRX', 'TRON', null, false, 10),
  ('avalanche-2', 'AVAX', 'Avalanche', 'AVAX-USD', false, 11);

create table public.settings (
  id int primary key default 1 check (id = 1),
  card_fee numeric(12, 2) not null default 1 check (card_fee >= 0),
  card_promo_free boolean not null default false,
  earn_rate_pct numeric(6, 3) not null default 1 check (earn_rate_pct between 0 and 100),
  earn_period_days int not null default 90 check (earn_period_days between 1 and 3650),
  season_label text not null default 'Bitcoin season' check (char_length(btrim(season_label)) between 1 and 60),
  min_withdrawal_usd numeric(12, 2) not null default 10 check (min_withdrawal_usd >= 0),
  swap_fee_pct numeric(6, 3) not null default 0.3 check (swap_fee_pct between 0 and 10),
  signup_bonus_usd numeric(12, 2) not null default 10 check (signup_bonus_usd between 0 and 1000),
  referral_reward_usd numeric(12, 2) not null default 5 check (referral_reward_usd between 0 and 1000),
  updated_at timestamptz not null default now()
);
insert into public.settings default values;

-- ------------------------------------------------------------------ accounts

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  email text not null unique,
  phone text check (phone is null or char_length(phone) <= 32),
  avatar text check (avatar is null or char_length(avatar) <= 400000),
  gender text check (gender in ('male', 'female')),
  joined_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'suspended')),
  suspend_reason text,
  kyc text not null default 'unverified' check (kyc in ('unverified', 'pending', 'verified', 'rejected')),
  usd numeric(20, 2) not null default 0 check (usd >= 0),
  stocks jsonb not null default '{}'::jsonb,
  card jsonb not null,
  prefs jsonb not null default '{"currency":"USD","twoFactor":false,"notifications":{"deposits":true,"withdrawals":true,"earn":true,"marketing":false}}'::jsonb,
  connected_wallet text check (connected_wallet is null or char_length(connected_wallet) <= 128),
  referral_code text not null unique,
  referred_by uuid references public.profiles (id) on delete set null,
  referral_rewarded_at timestamptz,
  is_admin boolean not null default false
);

create table public.holdings (
  user_id uuid not null references public.profiles (id) on delete cascade,
  asset text not null references public.coins (id),
  amount numeric(30, 8) not null check (amount >= 0),
  primary key (user_id, asset)
);

-- ------------------------------------------------------------------ money movement

create table public.deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  method text not null check (method in ('card', 'crypto', 'wallet', 'admin')),
  asset text not null check (asset ~ '^[a-z0-9-]{2,40}$'), -- 'usd' or a coins.id; checked by the functions
  amount numeric(30, 8) not null check (amount > 0),
  usd_value numeric(20, 2) not null default 0 check (usd_value >= 0),
  reference text check (reference is null or char_length(reference) <= 200),
  network text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  note text
);
create index on public.deposits (user_id, created_at desc);
create index on public.deposits (status) where status = 'pending';

create table public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  asset text not null check (asset ~ '^[a-z0-9-]{2,40}$'),
  amount numeric(30, 8) not null check (amount > 0),
  usd_value numeric(20, 2) not null default 0 check (usd_value >= 0),
  destination text not null check (char_length(destination) between 1 and 200),
  network text,
  kind text not null check (kind in ('bank', 'crypto')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  payout_ref text,
  note text
);
create index on public.withdrawals (user_id, created_at desc);
create index on public.withdrawals (status) where status = 'pending';

create table public.kyc_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 120),
  dob text not null,
  country text not null,
  address text not null check (char_length(address) <= 300),
  doc_type text not null check (doc_type in ('passport', 'national_id', 'drivers_license')),
  doc_number text not null check (char_length(doc_number) <= 60),
  doc_file_name text not null,
  selfie_file_name text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  note text
);
create index on public.kyc_requests (user_id, created_at desc);

create table public.investments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  principal numeric(20, 2) not null check (principal >= 0),
  rate_pct numeric(6, 3) not null,
  period_days int not null,
  season text not null,
  started_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'closed')),
  closed_at timestamptz,
  payout numeric(20, 2)
);
create index on public.investments (user_id, started_at desc);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('deposit', 'withdrawal', 'send', 'transfer_out', 'transfer_in', 'swap', 'invest', 'redeem', 'card_fee', 'admin_credit', 'bonus', 'referral')),
  title text not null,
  detail text not null default '',
  usd numeric(20, 2) not null default 0,
  status text not null default 'completed' check (status in ('pending', 'completed', 'failed')),
  created_at timestamptz not null default now(),
  ref_id uuid
);
create index on public.transactions (user_id, created_at desc);
create index on public.transactions (ref_id) where ref_id is not null;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text not null,
  tone text not null default 'info' check (tone in ('info', 'success', 'warning', 'error')),
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);

-- ------------------------------------------------------------------ admin

create table public.broadcasts (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('all', 'selected', 'individual')),
  user_ids uuid[] not null,
  title text not null,
  body text not null,
  tone text not null,
  sent_at timestamptz not null default now()
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  target text not null default ''
);
create index on public.audit_log (at desc);

-- Never exposed through the API (the private schema isn't served by PostgREST).
create table private.admin_config (
  id int primary key default 1 check (id = 1),
  passcode_hash text not null
);
create table private.admin_sessions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  expires_at timestamptz not null
);
create table private.admin_attempts (
  id bigserial primary key,
  user_id uuid not null,
  at timestamptz not null default now(),
  ok boolean not null
);
create index on private.admin_attempts (user_id, at desc);
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all sequences in schema private from public, anon, authenticated;

-- ------------------------------------------------------------------ access checks

-- Signed-in, active admin account AND the console was unlocked with the passcode recently.
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join private.admin_sessions s on s.user_id = p.id
    where p.id = auth.uid() and p.is_admin and p.status = 'active' and s.expires_at > now()
  );
$$;

-- RLS policies call private.is_admin(), so API roles need to reach it (but nothing else there).
grant usage on schema private to anon, authenticated;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to anon, authenticated;

-- ------------------------------------------------------------------ row level security

alter table public.coins enable row level security;
alter table public.settings enable row level security;
alter table public.profiles enable row level security;
alter table public.holdings enable row level security;
alter table public.deposits enable row level security;
alter table public.withdrawals enable row level security;
alter table public.kyc_requests enable row level security;
alter table public.investments enable row level security;
alter table public.transactions enable row level security;
alter table public.notifications enable row level security;
alter table public.broadcasts enable row level security;
alter table public.audit_log enable row level security;

create policy "coins are public" on public.coins for select to anon, authenticated using (true);
create policy "settings are public" on public.settings for select to anon, authenticated using (true);

create policy "own profile or admin" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy "own holdings or admin" on public.holdings for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy "own deposits or admin" on public.deposits for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy "own withdrawals or admin" on public.withdrawals for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy "own kyc or admin" on public.kyc_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy "own investments or admin" on public.investments for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy "own transactions or admin" on public.transactions for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy "own notifications or admin" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy "admin reads broadcasts" on public.broadcasts for select to authenticated
  using ((select private.is_admin()));
create policy "admin reads audit log" on public.audit_log for select to authenticated
  using ((select private.is_admin()));

-- No insert/update/delete policies: direct writes from the API are refused.
-- Belt and braces: take the write privileges away too.
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;

-- Live updates in the app.
alter publication supabase_realtime add table
  public.profiles, public.holdings, public.deposits, public.withdrawals, public.kyc_requests,
  public.investments, public.transactions, public.notifications, public.settings;
