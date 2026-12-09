-- Unverified users can send up to $4,999 (migration 11), so the Send sheet's recipient lookup
-- must answer them too. Before this it returned nothing, shown as "No Chain Wallet account uses that email."
do $$
declare
  v_def text := pg_get_functiondef('public.lookup_recipient(text)'::regprocedure);
  v_old text := $q$if me.id is null or me.kyc <> 'verified' or me.status <> 'active' then return null; end if;$q$;
begin
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'kyc check not found exactly once in lookup_recipient';
  end if;
  execute replace(v_def, v_old, $q$if me.id is null or me.status <> 'active' then return null; end if;$q$);
end $$;
