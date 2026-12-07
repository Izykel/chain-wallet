// Buy / sell / swap at a price fetched here on the server, never one sent by the app.
// Flow: verify the caller's session -> look up live prices -> refuse if the price moved more than
// MAX_SLIPPAGE from the quote the user saw -> fill via swap_assets_service (service role only).
import { createClient } from 'npm:@supabase/supabase-js@2';

const MAX_SLIPPAGE = 0.02; // 2%
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const url = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

async function fetchJson(u: string): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(u, { signal: ctrl.signal, headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function livePrice(asset: string): Promise<number> {
  if (asset === 'usd') return 1;
  const { data: coin } = await admin.from('coins').select('id, coinbase_product').eq('id', asset).maybeSingle();
  if (!coin) throw new Error('Choose a supported asset.');
  if (coin.coinbase_product) {
    try {
      const r = await fetchJson(`https://api.coinbase.com/v2/prices/${coin.coinbase_product}/spot`);
      const p = Number(r?.data?.amount);
      if (p > 0) return p;
    } catch { /* fall through to CoinGecko */ }
  }
  const r = await fetchJson(`https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(coin.id)}&vs_currencies=usd`);
  const p = Number(r?.[coin.id]?.usd);
  if (!(p > 0)) throw new Error('Live price unavailable. Try again in a moment.');
  return p;
}

function moved(server: number, expected: unknown): boolean {
  const e = Number(expected);
  return e > 0 && Math.abs(server - e) / e > MAX_SLIPPAGE;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Please sign in again.' }, 401);
  const userClient = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data: auth, error: authError } = await userClient.auth.getUser(token);
  if (authError || !auth?.user) return json({ error: 'Please sign in again.' }, 401);

  let body: { from?: string; to?: string; amount?: number; expectedPriceFrom?: number; expectedPriceTo?: number };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Bad request.' }, 400);
  }
  const from = String(body.from ?? '');
  const to = String(body.to ?? '');
  const amount = Number(body.amount);
  if (!/^[a-z0-9-]{2,40}$/.test(from) || !/^[a-z0-9-]{2,40}$/.test(to)) return json({ error: 'Choose a supported asset.' }, 400);
  if (!(amount > 0) || !Number.isFinite(amount)) return json({ error: 'Enter an amount greater than zero.' }, 400);

  let pFrom: number, pTo: number;
  try {
    [pFrom, pTo] = await Promise.all([livePrice(from), livePrice(to)]);
  } catch (e) {
    return json({ error: e instanceof Error && e.message.length < 80 ? e.message : 'Live price unavailable. Try again in a moment.' }, 503);
  }
  if (moved(pFrom, body.expectedPriceFrom) || moved(pTo, body.expectedPriceTo)) {
    return json({ error: 'The price moved since your quote. Check the new price and try again.', priceFrom: pFrom, priceTo: pTo }, 409);
  }

  const { data, error } = await admin.rpc('swap_assets_service', {
    p_user: auth.user.id,
    p_from: from,
    p_to: to,
    p_amount: amount,
    p_price_from: pFrom,
    p_price_to: pTo,
  });
  if (error) return json({ error: error.message }, 400);
  return json({ message: data?.message ?? 'Done', priceFrom: pFrom, priceTo: pTo });
});
