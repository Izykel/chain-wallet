-- Identity verification is only required for sends and withdrawals worth more than $4,999.
-- Smaller amounts go through without it. Must match KYC_THRESHOLD_USD in src/lib/config.ts.
create or replace function private.kyc_threshold_usd() returns numeric
language sql immutable set search_path = '' as $$ select 4999::numeric $$;

do $$
declare
  f record;
  v_def text;
  v_kyc text;
  v_usd_line text := E'  v_usd := case when p_asset = ''usd'' then v_amount else round(greatest(coalesce(p_usd_value, 0), 0), 2) end;\n';
begin
  for f in
    select 'public.request_withdrawal(text, numeric, numeric, text, text, text)'::regprocedure as oid,
           'Verify your identity before withdrawing.' as old_msg,
           'Verify your identity to withdraw more than $4,999.' as new_msg
    union all
    select 'public.transfer_to_user(text, text, numeric, numeric, text)'::regprocedure,
           'Verify your identity before sending money.',
           'Verify your identity to send more than $4,999.'
  loop
    v_def := pg_get_functiondef(f.oid);
    v_kyc := format(E'  if me.kyc <> ''verified'' then perform private.fail(%L); end if;\n', f.old_msg);
    if (length(v_def) - length(replace(v_def, v_kyc, ''))) / length(v_kyc) <> 1 then
      raise exception 'kyc check not found exactly once in %', f.oid;
    end if;
    if (length(v_def) - length(replace(v_def, v_usd_line, ''))) / length(v_usd_line) <> 1 then
      raise exception 'usd line not found exactly once in %', f.oid;
    end if;
    v_def := replace(v_def, v_kyc, '');
    v_def := replace(v_def, v_usd_line, v_usd_line || format(
      E'  if me.kyc <> ''verified'' and v_usd > private.kyc_threshold_usd() then perform private.fail(%L); end if;\n', f.new_msg));
    execute v_def;
  end loop;
end $$;

-- Display currency: USD (default), GBP or EUR only. Anyone on another currency goes back to USD.
do $$
declare
  v_def text := pg_get_functiondef('public.update_prefs(jsonb, text)'::regprocedure);
  v_old text := $q$not in ('USD', 'EUR', 'GBP', 'NGN')$q$;
begin
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'currency list not found exactly once in update_prefs';
  end if;
  execute replace(v_def, v_old, $q$not in ('USD', 'GBP', 'EUR')$q$);
end $$;
update public.profiles set prefs = jsonb_set(prefs, '{currency}', '"USD"')
  where coalesce(prefs->>'currency', '') not in ('USD', 'GBP', 'EUR');
