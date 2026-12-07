-- Copy pass: replace em dashes in user-facing messages with short sentences, commas or no
-- punctuation, matching the app (see src/lib/actions.ts). Rewrites only the affected strings
-- in each function's current definition; grants and behaviour are unchanged.
do $$
declare
  r record;
  def text;
  fixed text;
  pairs text[][] := array[
    ['Deposit submitted — it will be credited after approval', 'Deposit submitted. We’ll credit it once it’s approved.'],
    ['Request submitted — funds are on hold pending approval', 'Withdrawal requested. Funds are on hold until it’s approved.'],
    ['Live price unavailable — try again in a moment.', 'Live price unavailable. Try again in a moment.'],
    [' — earning ', ' at '],
    ['Free — promo', 'Free (promo)'],
    ['Promo applied — activating your card', 'Promo applied. Activating your card…'],
    [' — confirming payment', '. Confirming payment…'],
    ['Withdrawal approved — payout sent', 'Withdrawal approved and payout sent']
  ];
  i int;
begin
  for r in
    select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('request_deposit', 'request_withdrawal', 'swap_assets_service', 'invest', 'pay_card_activation', 'review_withdrawal')
  loop
    def := pg_get_functiondef(r.oid);
    fixed := def;
    for i in 1 .. array_length(pairs, 1) loop
      fixed := replace(fixed, pairs[i][1], pairs[i][2]);
    end loop;
    if fixed = def then raise exception 'No message changed in %', r.proname; end if;
    if position('—' in fixed) > 0 then raise exception 'Em dash left in %', r.proname; end if;
    execute fixed;
  end loop;
end $$;
