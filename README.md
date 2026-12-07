# Chain Wallet

A responsive Web3 wallet web app built from the **chain-wallet** Figma file (Home, Card, Wallet, Profile) plus Invest/Earn, Add Balance, Withdraw, identity verification and an Admin console.

- **Stack:** React 18 + TypeScript + Vite + React Router. Plain CSS with design tokens taken from the Figma design system (no UI framework).
- **Data:** a **Supabase backend** (Postgres + Auth + Realtime + an Edge Function) when `VITE_SUPABASE_*` is set; otherwise an in-browser demo backend (persisted to `localStorage`). Every money flow goes through admin approval, as required for an unfunded startup.
- **Market data:** CoinGecko (prices, 24h change, live coin icons, FX) + Coinbase Exchange WebSocket (tick-by-tick prices). Both work without keys.

## Quick start

```bash
npm install
cp .env.example .env      # optional — everything has sensible defaults
npm run dev               # http://localhost:5173
npm run build             # type-check + production build to dist/
```

Demo flow:

1. **Sign in** → "Continue as Ezekiel" (demo user, starts **unverified** with $23,000 cash + some crypto).
   Or try **Create an account** from the sign-in screen, or open `/register?ref=EZEKIEL10` to sign up as Ezekiel's friend. Approving Amaka's pending verification in Admin pays Ezekiel the $5 referral reward.
2. Type **/admin** into the address bar (e.g. `http://localhost:5190/admin`) and unlock with the passcode from `VITE_ADMIN_PASSCODE` (default `admin`).
   There is deliberately no link to it in the user app. This only hides it: real protection needs server-side admin accounts (see *Going to production*).
   Tip: keep the admin console in a second tab — approvals show up in the user tab instantly.
3. Try: activate the card → verify identity → admin approves → withdraw → admin approves/rejects; deposit crypto → admin confirms & credits; invest and withdraw from Earn; swap; change the Earn season rate or card promo in Admin → Settings.

Reset at any time: Profile → Security & privacy → *Reset demo data* (or Admin → Settings).

## Features

| Area | What it does |
| --- | --- |
| **Home** | Figma layout: greeting, layered balance card (live total), a row of three round actions (**Deposit**, **Withdraw**, **Stake & earn**), **Assets** with Crypto and Stocks tabs showing live price per coin/share and 24h change (crypto via CoinGecko, stocks via Finnhub, logos via CoinGecko / FMP), notifications sheet. Bottom nav order: Home › Card › Wallet › Profile. |
| **Wallet** | Figma layout **+ Send, Receive, Swap** (correction). **Send** two ways: **by email** to another Chain Wallet user (cash or crypto, instant, no admin approval; shows the recipient's name first) or **by wallet address** to an external wallet (crypto, held for admin approval). Both need a verified sender, so sign-up bonuses can't be moved out of throwaway accounts. Receive = per-network hot-wallet address. Swap = instant at live price with a configurable fee. Cash / crypto / stocks summary and recent activity. (Withdraw, Deposit and Invest/Earn live on Home.) |
| **Card** | Figma layout with three states: **unactivated → payment pending → activated** (plus frozen). One-time activation fee set by admin (default $1) or **free when the admin enables the promo**. View details (auto-hides after 20s), freeze/unfreeze, spending limit & online-payments settings. |
| **Profile** | Figma layout. **Profile picture:** a male or female character (original SVG illustrations, chosen at sign-up) by default; users can upload a photo (cropped and shrunk in the browser), switch character, or go back to the character. Personal info, security (verification status, 2FA toggle), notification preferences, display currency (USD/EUR/GBP/NGN at live FX), help/FAQ, sign out. |
| **Sign up & Refer** | **Create account** at `/register` (name, email, **male/female profile character**, optional referral code; invite links `/register?ref=CODE` prefill it). Every new account gets a **free sign-up bonus** (default $10). **Refer & earn** (`/refer`, also in Profile and the sidebar): personal code and link, share sheet, friends list. The referrer is paid (default $5) **once per friend, after that friend's identity is verified**, which stops people farming rewards with throwaway emails. Both amounts are set in Admin → Settings → Rewards (0 turns either off). Demo sign-in is by email with no password until a real backend exists. |
| **Stake & earn** | Stake any amount or all of the wallet balance. Earns **X% every N days** (default 1% / 90 days), accrued continuously; admin sets rate, duration and season name. Terms lock per position. Withdraw part or all back to the wallet any time. |
| **Add Balance** | **Bank card** (hosted-checkout hand-off — the app never collects card numbers), **Deposit crypto** (BTC, ETH, SOL, BNB, USDT, USDC: address + tx hash), **Connect wallet** (EIP-1193: MetaMask, Coinbase Wallet, Rabby…, sends ETH/BNB to the hot wallet). All deposits are **pending until an admin approves**. |
| **Withdraw** | Requires a **verified identity** (KYC flow at `/verify`). Bank (USD) or crypto. Funds are held, then the request goes to **admin approval → payout**; rejection refunds automatically. |
| **Admin** | Overview + audit log; approve/reject **verifications**; **confirm & credit deposits**; **approve withdrawals**; **suspend / reinstate** accounts (blocks all money movement); manual **Add balance** to any user; **send notifications** to all users, selected users or one user (with sent history); settings for card fee/promo, Earn rate/duration/season, min withdrawal, swap fee. **Deposit address monitor** for the six depositable coins (BTC, ETH, SOL, BNB, USDT, USDC): read-only, editing is locked, so a hijacked admin session can't redirect deposits. It flags addresses saved behind the app's back (they are ignored), placeholder addresses, and blocked change attempts from the audit log. |

**Light & dark mode:** follows the device by default; choose System / Light / Dark in Profile → Appearance, or use the toggle in the desktop sidebar. Saved per device and applied before first paint (no flash).

UX: toasts for every action, loading spinners on every async action and lazy-loaded route, hover/press states, 300ms pill-nav transition from the design, accessible dialogs (focus trap, Esc, focus return), skip link, semantic landmarks, `prefers-reduced-motion` support. Responsive: pill navigation on phones/tablets, sidebar on desktop (≥1024px), two-column layouts from 768px.

## Backend (Supabase)

With `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` set, the app uses the Supabase project instead of the browser demo:

- **Accounts:** Supabase Auth (email + password). A database trigger creates the profile, credits the sign-up bonus and links the referrer.
- **Balances can't be edited from the browser.** Tables are read-only to the app (row-level security: each user reads only their own rows). Every change is a Postgres function in [`supabase/migrations`](supabase/migrations) that validates the request and locks the account row, so two requests at once can't spend the same money twice.
- **Trades are priced on the server.** Buy/sell/swap calls the [`trade`](supabase/functions/trade/index.ts) Edge Function, which fetches the live price (Coinbase, then CoinGecko) and refuses the trade if it moved more than 2% from the quote the user saw.
- **Live updates:** Realtime pushes changes, so an admin approval shows up in the user's app straight away.
- **Admin console:** needs both an account flagged as admin **and** the admin passcode. The passcode is stored only as a bcrypt hash in the database (never in the app or this repo); five wrong tries lock it for 15 minutes, and every unlock is in the audit log. Sessions last 12 hours.

One-time setup in the Supabase dashboard / SQL editor:

```sql
-- Make your account an admin (after signing up in the app):
update public.profiles set is_admin = true where email = 'you@example.com';

-- Set or change the admin passcode:
insert into private.admin_config (id, passcode_hash)
values (1, extensions.crypt('your-passcode', extensions.gen_salt('bf')))
on conflict (id) do update set passcode_hash = excluded.passcode_hash;
```

**Email:** Supabase's built-in mailer only sends to members of your Supabase team, so sign-ups from anyone else fail while *Confirm email* is on. Either add custom SMTP (Authentication → Emails → SMTP settings, e.g. Resend, Postmark, SendGrid) — recommended — or turn off *Confirm email* (Authentication → Sign In / Providers → Email) for testing.

## API keys & environment

All variables are optional (see `.env.example`).

| Variable | Purpose |
| --- | --- |
| `VITE_COINGECKO_API_KEY` | CoinGecko key. Free "Demo" keys raise the public rate limit — **recommended**, because the keyless tier returns HTTP 429 (shown by browsers as a CORS error) if you reload a lot. The app caches prices for 60s and backs off on failures. |
| `VITE_COINGECKO_PRO` | `true` if the key is a paid Pro key. |
| `VITE_FINNHUB_API_KEY` | Free [Finnhub](https://finnhub.io) key for **live stock prices** (and Finnhub logos) on Home → Assets → Stocks, refreshed every 60s. Without it, stocks show fixed reference prices, labelled as such. Company logos load without a key from Financial Modeling Prep's public image endpoint. |
| `VITE_ENABLE_COINBASE_WS` | `false` to disable the Coinbase live-tick WebSocket. |
| `VITE_HOT_WALLET_BTC` / `_EVM` / `_SOL` | Starting deposit addresses (EVM is used for ETH, BNB, USDT and USDC). These are the only addresses users are shown; they can't be changed from the app (Admin → Settings only monitors them). Change them here and redeploy. **These are demo placeholders: replace them before accepting real funds.** |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase project. Set both to use the backend; leave empty for the browser demo. |
| `VITE_ADMIN_PASSCODE` | Demo mode only: gate for `/admin`. Ignored with Supabase (the passcode is checked on the server). |

## Folder structure

```
src/
  components/        Reusable UI (from the Figma component set + primitives)
    admin/           Admin queues, users table, settings, overview
    BalanceCard.tsx  "Wallet / Layered balance"
    ActionTiles.tsx  "Actions / Money movement"
    AssetRow.tsx     "Asset / Holding row"
    VirtualCard.tsx  "Card / Virtual payment"
    SettingRow.tsx   "List / Account setting"
    BottomNav.tsx    "Navigation / Pill"  (+ Sidebar.tsx for desktop)
    Modal, Button, Field, Toast, Spinner, StatusBadge, CoinIcon, …
    Send/Receive/Swap modals, VerifyPrompt, NotificationsModal
  pages/             Home, Wallet, Card, Profile, Earn, AddBalance, Withdraw,
                     Verify, Markets, Activity, Admin, SignIn, NotFound
  lib/
    actions.ts       All state mutations (the "service layer") — swap for API calls
    store.ts         Persisted store + cross-tab sync
    seed.ts          Demo users, requests and settings
    prices.ts        CoinGecko REST + Coinbase WebSocket clients
    coins.ts         Supported assets, networks, fallback prices
    earn.ts          Interest accrual maths
    hotWallet.ts     Deposit addresses, address validation, payout simulation
    web3.ts          EIP-1193 wallet helpers
    format.ts        Money / crypto / date formatting
  hooks/             useAppState, usePrices, useToast, useAction, useMoney, usePortfolio, useNow
  types/             Domain types
  assets/            Icons and portrait exported from Figma
```

## Going to production

The Supabase backend handles accounts, balances, approvals and admin access on the server. Before handling real money:

- **Email:** set up custom SMTP so confirmation and password emails reach every user.
- **Custody:** generate per-user deposit addresses and watch chains (e.g. Alchemy, Tatum, BlockCypher webhooks) instead of a shared hot wallet + manual tx hashes; keep signing keys server-side (HSM/MPC).
- **Card payments:** plug a PCI-compliant hosted checkout (Stripe, Paystack, Flutterwave) into the Bank card step; confirm via webhook before admins approve.
- **KYC:** upload documents to a provider (Smile ID, Sumsub, Persona) — the demo stores only file names.
- **Card issuing:** connect a card-issuing partner for the virtual card; the activation fee and promo logic are already in place.
