# Changelog

## Unreleased

### Added
- **Verification documents are uploaded and viewable by the admin.** The ID photo and selfie now upload to a private storage bucket (`kyc-documents`, one folder per user, max 8 MB, JPG/PNG/WebP/HEIC/PDF). Users can only add files to their own folder while unverified (max 10) and can't read anyone's. In Admin → Verification, "View document" / "View selfie" open the file through a link that expires after 5 minutes; only an admin unlocked with the passcode gets one. The server checks both files exist in the user's folder before accepting a submission (migration `…13_kyc_documents`).
- **Documents are deleted 5 days after review.** The `kyc-cleanup` Edge Function, run hourly by pg_cron, removes files of requests approved or rejected more than 5 days ago, and uploads never attached to a request after 5 days. The admin card then shows when they were deleted.
- **Hide balance.** Eye button on the balance card (or tap the amount) masks the total, the cash/crypto/stocks breakdown, holdings and activity amounts. Remembered per device.
- **Deposit progress.** Tapping a deposit (Activity or Add Balance → Recent deposits) opens its details with a Submitted → Being reviewed → Credited/Rejected timeline, network and transaction hash. Pending deposits show "Track" in Activity.
- **Transfer receipts.** Every send-by-email creates a receipt with a reference number (`CW-…`), date, both parties, asset, amount, USD value at the time, fee and note. It opens straight after sending, and from Activity for both sender and recipient (rows marked "Receipt"). "Download" saves the receipt as a PDF file. The recipient's copy masks the sender's email. Receipts live in the new `transfers` table (read-only to users, migration `…10_receipts_and_received_amounts`). Transfers made before this have no receipt.
- **Admin: credit crypto, not just cash.** Users → Add balance now starts on "Crypto": pick the coin received and enter the coin amount (shows the live USD value). "Cash (USD)" is the other option.
- **Admin: credit the amount that actually arrived.** Confirming a crypto or wallet deposit opens a dialog with the user's figure, the network and a block-explorer link for the transaction hash (Bitcoin, Ethereum, BNB Smart Chain, Solana). The admin can change the amount; the user is credited that, told about the difference, and the original figure is kept in the deposit note and audit log.
- Sign-in: "Remember me" (session kept after closing the browser, or only for the tab) and "Forgotten password?" (sends the user to support).

- **GitHub Pages hosting.** `.github/workflows/pages.yml` builds the app and publishes it to https://izykel.github.io/chain-wallet/ on every push to main (Pages source: GitHub Actions; VITE_* values as repository secrets). The app now works under a sub-path: the router, email redirect links, referral links and the error screen use the build's base path (`BASE_PATH`, default `/`).
- `public/.htaccess` for Apache/LiteSpeed hosts such as Hostinger: page routing, HTTPS redirect, caching and security headers.

### Changed

- **Faster start-up.** Signed-in users see their last-known account at once while fresh data loads (cached in the same storage as the sign-in; never for the admin view). The browser connects to Supabase while the app is still downloading, and Inter is self-hosted instead of loaded from Google Fonts.
- **Verification only for large amounts.** Sending or withdrawing more than $4,999 in one go needs a verified identity; smaller sends and withdrawals no longer do. Unverified users see the form, and the "Verify your identity" prompt appears once the amount goes over $4,999. Enforced on the server too (migration `…11_kyc_threshold`, `private.kyc_threshold_usd()`).
- **Display currency:** USD (default), GBP or EUR. Naira was removed; anyone who had it is shown USD.
- **Receipts: "Download" instead of print.** The receipt button now downloads a PDF (`chain-wallet-receipt-CW-….pdf`) built in the browser; the print option is gone.
- Add Balance: Bank card moved to the bottom and disabled with "Actively being developed".

## 2026-12-08: production-readiness pass

No new features and no design changes. Fixes, cleanup, verification and docs.

### Fixed
- **Server rejected nothing for `NaN` amounts.** Postgres sorts `NaN` above every number, so a deposit request for `NaN` passed the "greater than zero" check, and approving it would have set the user's balance to `NaN`. A `NaN` USD value on a crypto send also skipped the minimum-withdrawal check. Every money function now rejects `NaN` and infinite values (migration `…07_validate_amounts`).
- **Suspended accounts could still change card settings.** `update_card_settings` now refuses them like every other action.
- **Send by email** now accepts an address with spaces around it on the server too (the app already trimmed it).
- **Card deposits over $10,000** were blocked in the app but not on the server; the server now enforces the same maximum (migration `…08_cleanup`).
- **Contrast:** light-theme secondary text on tinted controls was 4.39:1; nudged `--muted` from `#637086` to `#5f6c82` (4.66:1) to meet WCAG AA.
- **Connected-wallet deposits:** if the on-chain transfer succeeds but recording it fails, the error now shows the transaction hash so the user can contact support. Previously the hash was lost.

### Added (error handling and tooling)
- Global **error boundary** with a reload / back-to-home screen, and a specific message when a deploy replaced the code a tab was running.
- **Toasts for resolved requests:** when an admin approves or rejects something (or money arrives) while the user has the app open, a toast appears as well as the bell notification. The user's own actions don't toast twice.
- **ESLint** (`npm run lint`) with typescript-eslint and react-hooks rules, plus `npm run typecheck`.
- Two indexes on foreign keys flagged by the Supabase performance advisor (migration `…09_fk_indexes`).

### Changed / cleaned up
- Fixed limits (card deposit min/max and processing fee, card spending limit range) and third-party endpoints now live in `src/lib/config.ts` instead of being repeated across pages. Admin-editable values (fees, interest, bonuses) stay in the `settings` table.
- One shared email check and one short-dollar formatter in `src/lib/format.ts` instead of three copies.
- Removed `updateDepositAddresses` (no screen called it) and its database function `log_deposit_address_attempt`. Deposit addresses still come only from `.env`.
- Revoked the unused `TRIGGER`/`REFERENCES` table privileges from the API roles; they keep read-only access.
- Removed a stale `eslint-disable` comment.

### Verified (no change needed)
- Build, type-check (strict, no unused locals/params) and lint all pass.
- Row-level security is on for every table; policies are read-only (own rows, or everything for an unlocked admin). No table accepts writes from the API.
- Every admin function refuses callers who aren't both admin-flagged and unlocked with the passcode. The server-only trade function can't be called by users.
- Money flows tested against the live database as a normal user and as the admin, inside transactions that were rolled back: sign-up bonus, KYC submit/approve, send by email and by address, card/crypto/wallet deposits with approve/reject, bank and crypto withdrawals (hold, payout, refund on reject), stake / partial and full unstake, card activation fee, suspension, manual credit, admin lock.
- No secrets in git history or in the built bundle; `.env` is ignored.
- Pages render without layout overflow at 378, 768 and 1280px wide; all controls have accessible names; empty states exist for activity, assets, stakes, withdrawals and admin queues; routes are lazy-loaded.
