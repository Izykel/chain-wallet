-- Cleanup pass.
-- 1. Card deposits: enforce the $10,000 maximum the app already shows (src/lib/config.ts LIMITS).
-- 2. Drop log_deposit_address_attempt: the app no longer has any way to edit deposit addresses,
--    so nothing calls it. Addresses still come only from the build's .env.
-- 3. The API roles only ever read tables (all writes go through the functions), so take away the
--    TRIGGER and REFERENCES privileges Supabase grants by default.

do $$
declare
  def text;
  find text := $a$if p_method = 'card' and p_amount < 5 then perform private.fail('Minimum card deposit is $5.'); end if;$a$;
begin
  select pg_get_functiondef('public.request_deposit(text, text, numeric, numeric, text, text)'::regprocedure) into def;
  if position(find in def) = 0 then raise exception 'request_deposit: card minimum check not found'; end if;
  execute replace(def, find, find || $a$
  if p_method = 'card' and p_amount > 10000 then perform private.fail('Maximum per card deposit is $10,000.'); end if;$a$);
end $$;

drop function if exists public.log_deposit_address_attempt(text);

revoke trigger, references on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke trigger, references on tables from anon, authenticated;
