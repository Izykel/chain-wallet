-- Reject NaN and infinite amounts. Postgres treats 'NaN' as greater than every number, so a request
-- with amount NaN passed "amount > 0" and an approval would have set the balance to NaN; a NaN USD
-- value also slipped past the minimum-withdrawal check. Also: suspended accounts can no longer change
-- card settings, and the send-by-email check ignores spaces around the address like the lookup does.

create or replace function private.finite(n numeric)
returns boolean language sql immutable set search_path = '' as $$
  select n is not null and n <> 'NaN'::numeric and abs(n) < 1e15
$$;
revoke all on function private.finite(numeric) from public, anon, authenticated;

do $$
declare
  -- function name, text to find (must occur exactly once), replacement
  edits text[][] := array[
    ['request_deposit',
     $a$if not (p_amount > 0) then$a$,
     $a$if not private.finite(p_amount) or not private.finite(coalesce(p_usd_value, 0)) then perform private.fail('Enter a valid amount.'); end if;
  if not (p_amount > 0) then$a$],
    ['request_withdrawal',
     $a$if not (v_amount > 0) then$a$,
     $a$if not private.finite(v_amount) or not private.finite(coalesce(p_usd_value, 0)) then perform private.fail('Enter a valid amount.'); end if;
  if not (v_amount > 0) then$a$],
    ['transfer_to_user',
     $a$if not (v_amount > 0) then$a$,
     $a$if not private.finite(v_amount) or not private.finite(coalesce(p_usd_value, 0)) then perform private.fail('Enter a valid amount.'); end if;
  if not (v_amount > 0) then$a$],
    ['transfer_to_user',
     $a$if coalesce(p_email, '') !~$a$,
     $a$if btrim(coalesce(p_email, '')) !~$a$],
    ['invest',
     $a$if not (v_principal > 0) then$a$,
     $a$if not private.finite(v_principal) then perform private.fail('Enter a valid amount.'); end if;
  if not (v_principal > 0) then$a$],
    ['redeem',
     $a$v_value := private.position_value(i);$a$,
     $a$if p_amount is not null and not private.finite(p_amount) then perform private.fail('Enter a valid amount.'); end if;
  v_value := private.position_value(i);$a$],
    ['credit_user',
     $a$if not (v_amount > 0) then$a$,
     $a$if not private.finite(v_amount) or not private.finite(coalesce(p_usd_value, 0)) then perform private.fail('Enter a valid amount.'); end if;
  if not (v_amount > 0) then$a$],
    ['update_card_settings',
     $a$if auth.uid() is null then perform private.fail('Please sign in again.'); end if;$a$,
     $a$perform private.active_me(); -- signed in and not suspended$a$]
  ];
  e text[];
  def text;
  n int;
begin
  foreach e slice 1 in array edits loop
    select pg_get_functiondef(p.oid) into def
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.proname = e[1];
    n := (char_length(def) - char_length(replace(def, e[2], ''))) / char_length(e[2]);
    if n <> 1 then raise exception '% has % matches for %', e[1], n, e[2]; end if;
    execute replace(def, e[2], e[3]);
  end loop;
end $$;
