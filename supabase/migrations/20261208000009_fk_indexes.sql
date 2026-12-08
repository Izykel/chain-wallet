-- Cover the two foreign keys the Supabase performance advisor flagged.
create index if not exists holdings_asset_idx on public.holdings (asset);
create index if not exists profiles_referred_by_idx on public.profiles (referred_by);
