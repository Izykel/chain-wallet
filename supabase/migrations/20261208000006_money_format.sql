-- Amounts in notifications, activity and the audit log read like the app: "$100,000.00", not "100000 USD".

-- Always two decimals, like money() in src/lib/format.ts.
create or replace function private.fmt_usd(n numeric)
returns text language sql immutable set search_path = '' as $$
  select case when n < 0 then '-$' else '$' end || to_char(abs(n), 'FM999,999,999,999,990.00')
$$;

-- Thousands separators, up to 8 decimals, no trailing zeros: 1250.50000000 -> 1,250.5
create or replace function private.fmt_num(n numeric)
returns text language sql immutable set search_path = '' as $$
  select case when n < 0 then '-' else '' end
      || to_char(trunc(abs(n)), 'FM999,999,999,999,990')
      || coalesce(nullif(rtrim(substr(round(abs(n) - trunc(abs(n)), 8)::text, 2), '0'), '.'), '')
$$;

-- "$50.00" for cash, "0.05 BTC" for coins.
create or replace function private.fmt_amount(p_amount numeric, p_asset text)
returns text language sql stable set search_path = '' as $$
  select case when p_asset = 'usd' then private.fmt_usd(p_amount)
              else private.fmt_num(p_amount) || ' ' || private.label(p_asset) end
$$;
revoke all on function private.fmt_amount(numeric, text) from public, anon, authenticated;

-- Point every message that printed "<number> <symbol>" at fmt_amount.
do $$
declare
  r record;
  fixed text;
begin
  for r in
    select p.oid, p.proname, pg_get_functiondef(p.oid) as def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and pg_get_functiondef(p.oid) like '%private.fmt_num(%) || '' '' || private.label(%'
  loop
    fixed := regexp_replace(r.def,
      'private\.fmt_num\(([^()]*)\) \|\| '' '' \|\| private\.label\(([^()]*)\)',
      'private.fmt_amount(\1, \2)', 'g');
    if fixed ~ 'private\.fmt_num\([^()]*\) \|\| '' '' \|\| private\.label\(' then raise exception 'Unconverted amount left in %', r.proname; end if;
    execute fixed;
  end loop;
end $$;
