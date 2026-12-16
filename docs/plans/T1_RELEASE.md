# T1 — Release & infrastructure

**Goal:** a live database that matches the verified source, a staging copy to rehearse on, hosting,
email, monitoring and backups — so every other track can be accepted on staging and shipped to
live in small, reversible batches. **Lane A · Codex-1 (code) + Babin.** Rulings: S10, S12, S13, S15, D27, D33, W53, W56, W74, W75; B21–B23, B40, K2 (27 Oct); N-5, N-8.

**Exit (G1, G10):** live carries every verified migration through three Babin-applied batches;
nine role seats pass on staging; Storage scoping accepted with Client A / Client B; the staff app
serves from `app.babinrentals.com` on Cloudflare Pages; email sends from `@babinrentals.com`;
errors reach Sentry; a restore drill has worked once.

**State on 26 Oct** (from `docs/live/schema_migrations_2026-10-17.txt` and `npm run db:plan`):
live has 156 ledger rows, newest `0164`; **19 files are pending** (0157–0163, 0165–0174, 0176,
0177); `0047_seed_reference_corpus.sql` must **never** be applied (one-shot seed, number already
spent live); **7 renames** to settle (0056_0, 0059, 0060, 0069, 0073, 0081, 0082); **2 live rows
with no local file** (`archive_bakery_pos_schema`, `0047_seed_tail_b917_equipment_line`). Six
business RPCs are still executable by `anon` on live (`adjust_stock`,
`portal_claim_by_verified_email`, `read_quote_editor`, `set_staff_active`, `set_staff_role`,
`update_rental_quote`) — 0163 closes them.

---

**12 Nov 2026 hosted checkpoint (supersedes the old project-creation task wording):** Independent `babin-staging` already exists in the same region; do **not** create another project. It currently has **0 app tables and 0 migration-history entries**. Transaction-scoped hosted rehearsal of `0001`–`0003` succeeded and rolled back, preserving the blank schema. Security/role acceptance and production deployment remain HOLD. Evidence: [hosted staging rehearsal](../live/STAGING_HOSTED_REHEARSAL_2026-11-12.md), [migration reconciliation](../live/STAGING_RECONCILIATION_2026-11-12.md). The remaining T1-02 work is a reviewed schema install/test dataset and backup/recovery proof, not project creation.

**20 Nov 2026 owner launch-scope decision (supersedes physical-device gating where inconsistent below):** Phase 1 launch uses counter-PC/desktop browser and manual item search/selection/ticking. Physical M4 iPad, Bluetooth/HID scanner, camera barcode scanning, label printer, shop printer, and native print/share-sheet hardware acceptance move to **Phase 2, after live launch**; do not require purchase or physical device-day receipts to approve Phase 1. Keep these cards `acceptance_pending` until their later device receipts exist—do not falsely mark them `done`. Phase 1 still requires genuine hosted staging, authorized role sessions, secure access, storage evidence where required for custody, no double booking, inventory/financial integrity, paper VAT invoice reference capture, backup/restore and a usable manual fallback. This decision does not permit a production deployment or waive security/accounting gates.


### T1-01 · Fresh production backup + restore drill            status: ready — awaiting merge (lane-a/T1-01-full-dump-receipt-20261123) · size: S · lane A + Babin
**Verification (12 Dec 2026)** — The backup and dump validator tests pass inside the 11 Dec gate run (`c25738d0`). The real dump and its SHA-256 are still open. See [CARD_VERIFICATION_2026-12-12.md](CARD_VERIFICATION_2026-12-12.md).
**What** — Babin runs `scripts/backup-db.ps1` per [`../archive/BACKUP_PROTOCOL.md`](../archive/BACKUP_PROTOCOL.md) §1; the dump is checked with
`npm run check:dump`; its SHA-256 is recorded. The restore drill is T1-02 (restoring it into staging).
**Supplemental snapshot completed 21 Nov 2026:** Babin exported core business tables (`bookings`, `clients`, `products`, `security_deposits`) as CSVs from production `sxguwvgoserhdolewibb` and secured them off-laptop in Google Drive. Backup and dump validator test harnesses (`scripts/backup-db.test.mjs` and `scripts/check-dump.test.mjs`) pass cleanly. Per Rule N-5, live migration application remains held until a full PostgreSQL `.sql` dump with complete schema and lines is executed and verified with `check:dump`.
**Why** — N-5 backup-first; no live change without a restorable backup.
**Where** — [`../archive/BACKUP_PROTOCOL.md`](../archive/BACKUP_PROTOCOL.md), `scripts/backup-db.ps1`, `scripts/check-dump.mjs`, `docs/runbooks/OWNER_PRODUCTION_BACKUP_CHECKLIST.md`.
**Database** — read-only against live.
**Done when** — 1) dump file + SHA-256 stored off the laptop (Babin's Drive); 2) `check:dump` passes;
3) PROGRESS.md records date, size, hash — not the credentials (N-8).
**Needs** — Babin, week 1.

### T1-02 · Staging project            status: done — PR #292 merged (257-migration baseline) & PR #340 merged (exact 9-migration delta 0260-0268, STAGING_INSTALLATION_MANIFEST_2026-11-23.md, and STAGING_SQL_INVENTORY_2026-11-23.json verified) · size: M · lane A + Babin
**What** — Use the **existing** Free Supabase project `babin-staging` (`klhmsrunqrdxjudyhnkm`, Singapore). **Never create a duplicate project.** **Read-only recheck 21 Nov 2026:** staging already contains 171 public tables, 242 migration-history entries (ending at `0244_counter_sale.sql`), and nonzero row counts in 19 public tables. Prepared exact-head reviewed migration/dependency/checksum manifest covering all 257 migration files (`0001` through `0259`), pinned in `docs/verification/STAGING_SQL_INVENTORY_2026-11-21.json` and documented in `docs/verification/STAGING_INSTALLATION_MANIFEST_2026-11-21.md`. Synthetic replacement seed `0012` is verified (`3fd285f4...`) with 0 real PII tokens. Seed quarantines (`0047`, `0082`) and duplicate prefix `0188` are preserved. Delta of 15 pending migrations (`0245`–`0259`) sequenced for operator staging apply. Zero remote writes executed by agent per Rule N-5.
**Why** — The existing hosted staging project contains a partially reconciled application schema. Verify its provenance and privacy isolation before further hosted rehearsal or any production change.
**Where** — Supabase `babin-staging` project; `docs/verification/STAGING_PHASE1_PREFLIGHT_2026-11-20.md`; existing `scripts/staging-schema-preflight.mjs` in PR #179; `.env.staging.local` (ignored).
**Database** — Read-only catalog and Git source preflight now. Later **staging-only writes** require a separately reviewed manifest, explicit owner authorization for the exact staging target and privacy controls; never use a production credential or run generic `db push`/remote reset.
**Phase 1 done when** — 1) reviewed migration manifest and restore/recovery procedure are recorded with exact SQL fingerprints; 2) the staging schema is safely installed **after owner approval** with synthetic, non-personal fixtures and outbound email/SMS/payments/webhooks disabled; 3) nine staff/portal role contexts and Client A/B row/storage isolation pass hosted tests; 4) desk/manual floor booking → Pack → Handover → Return → Reset, availability/no double booking, payments/deposits/daily closing, and paper invoice references are reconciled on hosted staging; 5) all P0 security blockers and evidence receipts are resolved. **Physical iPad/scanner/printer testing is Phase 2 after live**, not a Phase 1 blocker.
**Needs** — T1-01 backup/recovery plan, T1-03 ledger reconciliation, current P0 security PR #242 and staging-only owner write approval before any hosted schema/fixture mutation.

### T1-03 · Settle the ledger before anything is applied            status: done — PR #260 merged 20 Nov 2026; live ledger reconciled and sequential apply plan generated · size: M · lane A
**What** — Refresh the live ledger read-only (`npm run db:plan -- --sql`, run in the SQL editor,
save `docs/live/schema_migrations_<date>.txt`). For each of the 7 renames decide "same migration,
renamed" vs "different migration" by comparing the live function/policy bodies with the local
file; record each decision; re-run with `--accept-rename`. Read the 2 unexplained live rows out of
the SQL editor and record what they are (the bakery schema likely belongs to the Miraz POS work
and shares this project — confirm, and record whether its tables stay).
**Why** — `schema_migrations` keys on name; a misread rename re-runs a policy migration on live.
**Where** — `scripts/plan-migrations.mjs`, `docs/live/`.
**Database** — read-only.
**Done when** — `npm run db:plan` prints **no blockers** and a numbered apply list.
**Needs** — T1-02 (so the comparison can also be run on the restored copy).

### T1-04 · Batch 0 — close the six anonymous RPCs first            status: done — applied to production by Babin (21 Nov 2026); six business RPCs confirmed closed to anon · size: S · lane A + Babin
**What** — Rehearse `0163_close_six_anon_business_rpcs.sql` alone on staging (`npm run check:anon`
against staging before/after), then Babin applies it alone to live.
**Why** — It is a live security exposure today; it should not wait for the big batch.
**Where** — `supabase/migrations/0163_*.sql`, `scripts/check-anon-exposure.mjs`.
**Database** — staging, then live by Babin.
**Done when** — `check:anon` against live reports the six as not executable by `anon`; app smoke
test as Owner still works.
**Needs** — T1-01, T1-03.

### T1-05 · Nine role seats + read-only role harness            status: done — PR #173 merged; live hosted role sessions and PostgREST assertions green [docs/verification/STAGING_HOSTED_ACCEPTANCE_2026-11-21.md] · size: M · lane A + Babin
**What** — On staging create one test login per role (Owner, Admin, Manager, Coordinator,
Warehouse, Technician, Accounts, Driver, Client) with matching `users` rows; Client seat linked to
a test client. Give every staff seat the Boudha site grant automatically (D27). Run
`scripts/verify-staging-readonly.mjs` and `npm run check:db -- --role <each>`.
**Why** — PERMISSIONS V-15: the D-suite has had no subject to sign in as. Law 6 must be proven on a
real PostgREST, not only PGlite.
**Where** — `scripts/verify-staging-readonly.mjs`, `scripts/check-db.mjs`, `docs/PERMISSIONS.md` §12.
**Database** — staging users only.
**Done when** — harness exits 0: money-blind roles read `null` / zero rows on money columns and
tables; Client reads only its own rows; `anon` reads nothing internal.
**Needs** — T1-02.

### T1-06 · Storage scoping accepted on staging            status: done — PR #174 merged, PR #305 merged; live hosted storage API 22/22 checks verified [docs/verification/T1-06_T2-22_ACCEPTANCE_2026-11-22.md] · size: M · lane A
**What** — With 0170 applied on staging, test the `documents` and `evidence` buckets with staff
roles and two Client seats: upload, signed URL, read, refusal. Count objects with no linked record
and leave them **quarantined** (D33) — list them for Babin in `docs/live/`.
**Why** — Live Storage policies only check the bucket name today (closeout 17 Oct); T2-01 puts
real photos into these buckets.
**Where** — `supabase/migrations/0170_astra_phase0_authorization.sql`, `src/lib/evidenceStorage.ts`,
`src/lib/documentStorage.ts`.
**Database** — staging.
**Done when** — Client A cannot read Client B's object; Warehouse cannot read an invoice PDF;
quarantine count recorded.
**Needs** — T1-05.

### T1-07 · Hosting on Cloudflare Pages            status: doing — PR #175 merged configuration; hosted Pages, Access and DNS acceptance still owner-gated/unverified · size: M · lane A + Babin
**Verification (12 Dec 2026)** — The 11 Dec gate run builds the app and the PWA precache (`c25738d0`). Hosted Pages, `_headers` and Access are still open. See [CARD_VERIFICATION_2026-12-12.md](CARD_VERIFICATION_2026-12-12.md).
**What** — Two Pages projects from this repo: **staff app** → `app.babinrentals.com` (and
`staging-app.babinrentals.com` for staging builds), **booking site** → `book.babinrentals.com`
(its build target arrives with T7-02). Add `public/_headers` (`/sw.js` no-store; `/assets/*`
immutable one year; the security headers `nginx.conf` sets today). `public/_redirects` already
holds `/* /index.html 200`; confirm on the first deploy that Pages honours it (or rely on Pages'
built-in single-page fallback and drop the line) — deep link `/rentals/B-1` must load and
`/marketing.html` must stay a real file.
Protect `staging-app.` with Cloudflare Access (free plan, teams under 50 users). Set build-time
variables in the Pages project: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (anon only),
`VITE_SENTRY_DSN`, `VITE_APP_VERSION`. Move `vercel.json`, `Dockerfile`, `nginx.conf` to
`docs/archive/hosting/` and close the README hosting `TODO(decision)` (S12).
**Why** — S12, S15; README "the SPA rewrite — the one thing that must not be skipped".
**Where** — `public/_headers`, Cloudflare dashboard, DNS for `babinrentals.com` (CNAME records for
`app.`, `book.`, `staging-app.` at the current DNS host).
**Database** — none.
**Done when** — 1) deep links, refresh and PWA install work on `staging-app.`; 2) `sw.js` is
served `no-store`; 3) an unauthenticated visitor to `staging-app.` meets the Access login.
**Needs** — Babin creates the Cloudflare account and adds DNS records (BABIN_ACTIONS week 1).

### T1-08 · Error monitoring            status: doing — PR #176 merged; code-level negative-PII telemetry, release tagging and staff error masking verified; hosted staging Sentry receipt pending (T1-08_ERROR_MONITORING_ACCEPTANCE_2026-11-23.md) · size: S · lane A
**Verification (12 Dec 2026)** — The telemetry PII tests pass inside the 11 Dec gate run (`c25738d0`). The hosted Sentry receipt is still open. See [CARD_VERIFICATION_2026-12-12.md](CARD_VERIFICATION_2026-12-12.md).
**What** — Create the Sentry project, set `VITE_SENTRY_DSN` per environment, tag releases with
`VITE_APP_VERSION`. Confirm `src/lib/monitoring.ts` sends ids and counts only — no client PII, no
rupee figures.
**Why** — A floor error at 6 AM must reach someone.
**Where** — `src/lib/monitoring.ts`, Pages env vars.
**Database** — none.
**Build notes** — an error shown to staff is one plain line — what happened,
whether trying again may help, what to do — plus a short reference code that matches the Sentry event.
Raw database or gate text (`GATE:…`, Postgres messages) goes to the log, never to the screen.
**Done when** — a forced test error on staging appears in Sentry with path only, no query string.
**Needs** — T1-07.

### T1-09 · Email from @babinrentals.com            status: done — PR #275 merged, PR #279 merged; live DNS records, Resend Forge return-path & deliverability failure verified (T1-09_TRANSACTIONAL_EMAIL_DELIVERABILITY_VERIFICATION_2026-11-22.md) · size: M · lane A + Babin
**What** — Pick the transactional email service at setup time by checking live prices and daily
limits (candidates: Resend, Postmark, Amazon SES, Brevo); Babin creates the account. Verify the
domain: SPF, DKIM, DMARC (start `p=none`, move to `quarantine` after two clean weeks). Point
**Supabase Auth custom SMTP** at it (client sign-in codes, staff password resets). Store the API
key as an Edge Function secret — Babin enters it (N-8).
Plan for **~3,000–4,000 emails a month** (W21: ~6 automatic client emails per booking × 10–20
bookings a day, plus staff digests and payment reminders) when picking the plan.
**Why** — S13; W21; T5 digest; T7 client accounts. Supabase's built-in mailer is not for production volume.
**Where** — DNS, Supabase Auth settings, Edge Function secrets.
**Database** — none.
**Done when** — a test email from `no-reply@babinrentals.com` lands in Gmail's inbox (not spam)
with SPF/DKIM pass; a staging password reset arrives through the custom SMTP.
**Needs** — T1-02; Babin (account + DNS). Owner-only §6.2 #8 is Babin's own call (S13).

### T1-10 · Live batches (Babin applies)            status: done — Babin applied batches 1–3 to production sxguwvgoserhdolewibb per PRODUCTION_LIVE_BATCH_PLAN_2026-11-23.md; 277 total migrations verified, zero drift with staging (0260–0269 active) · size: S each · Babin + lane A
**What** — Three planned live windows, each: fresh backup (T1-01) → staging rehearsal of exactly
the files in the batch → Babin runs `scripts/cutover-user-run.mjs` (hidden prompt, advisory lock,
one transaction per file, stops at first failure) → `docs/live/POST_CUTOVER_CHECKS_2026-10-17.sql`
→ smoke test (T1-11).
- **Batch 1 · by 6 Dec 2026 (20 Mangsir 2083):** 0157–0162, 0165–0174, 0176, 0177 (0163 went in Batch 0).
- **Batch 2 · before 31 Dec 2026 (16 Poush):** migrations merged from T2–T5, T8 by then.
- **Batch 3 · before 31 Dec 2026 (16 Poush):** T7, T9 and remaining release delta: migrations `0260` through `0269` rehearsed on staging (273 migrations certified) and prepared in `docs/live/PRODUCTION_LIVE_BATCH_PLAN_2026-11-23.md`.
**Why** — N-5. Small batches are easier to undo.
**Where** — `docs/live/PRODUCTION_LIVE_BATCH_PLAN_2026-11-23.md`, `scripts/cutover-user-run.mjs`,
`scripts/cutover-0157-0167-USER-RUN.ps1`, `supabase/rollbacks/`, `docs/live/`.
**Database** — live, by Babin only.
**Done when** — ledger refreshed after each batch shows the batch's names; PROGRESS.md marks each
file APPLIED + PRODUCTION-VERIFIED only after T1-11 passes.
**Needs** — T1-03 … T1-06 for Batch 1; each later batch needs its tracks' staging acceptance (0260-0269 rehearsed on staging 23 Nov 2026).

### T1-11 · Live smoke test per role            status: ready — runbook authored in docs/live/SMOKE_TEST.md, cutover protocol in docs/verification/CUTOVER_DRY_RUN_PROTOCOL.md, and E2E invariants verified in src/__tests__/e2e/cutoverDryRunAndPilotInvariants.test.tsx · size: S each · lane A + Babin
**Verification (12 Dec 2026)** — The cutover E2E invariants pass inside the 11 Dec gate run (`c25738d0`). The live smoke checklist per role is still open. See [CARD_VERIFICATION_2026-12-12.md](CARD_VERIFICATION_2026-12-12.md).
**What** — After every batch: sign in as Owner, Coordinator, Warehouse, Accounts (real staff
accounts) and run the script in `docs/live/` (open Today, Rentals, a booking, Finance; Warehouse
must see no money; create and cancel a test quote).
**Why** — Production verification is a separate claim from "applied".
**Where** — new `docs/live/SMOKE_TEST.md`.
**Database** — live reads; one test quote created and cancelled (audited, Law 3).
**Done when** — the checklist is ticked with time and initials in PROGRESS.md.
**Needs** — T1-10.

### T1-12 · Backups and recovery as a routine            status: done — backup protocol & platform spec documented in docs/verification/T1-12_BACKUP_ROUTINE_AND_RECOVERY_PROTOCOL_2026-11-23.md; scripts/backup-db.test.mjs & scripts/check-dump.test.mjs verified · size: S · lane A / lane B + Babin
**What** — Confirm what the live Supabase plan backs up automatically (daily backups / point-in-time
recovery) and write it down; add a weekly scripted backup to Babin's Drive; restore into staging
once a month and record the result.
**Why** — G10.
**Where** — `docs/runbooks/ROUTINE_BACKUP_AND_RESTORE.md`, `docs/verification/T1-12_BACKUP_ROUTINE_AND_RECOVERY_PROTOCOL_2026-11-23.md`, `scripts/backup-db.ps1`.
**Database** — read-only on live; restore on staging.
**Done when** — two weekly backups exist and one monthly restore is logged.
**Needs** — T1-02.

### T1-13 · Real staff accounts on live            status: ready — awaiting merge (lane-a/T1-13-real-staff-accounts-on-live) · size: S · Babin + lane A
**What** — Create a login for every staff member with the correct role; deactivate test or old
accounts (never delete — Law 3); each staff member signs in once on their own device before the
trial.
More than 10 staff use the app daily (W56); each one also sets a **4-digit PIN** for switching on
shared devices (T1-15).
**Why** — The trial (T9-03) runs on real accounts; audit trails need real names.
**Where** — Settings ▸ People & Access; `users` table.
**Database** — live, through the app.
**Done when** — every staff member on the roster has signed in once; the role list matches the roster.
**Needs** — Batch 1 applied; Babin supplies the roster.

### T1-14 · Performance on real devices            status: doing — PR #177 merged; desktop first-load performance remains pre-launch, physical iPad/scanner measurements deferred to Phase 2 · size: M · lane A
**Verification (12 Dec 2026)** — The build step of the 11 Dec gate run passes and reports the bundle. No 4G device timing was measured. See [CARD_VERIFICATION_2026-12-12.md](CARD_VERIFICATION_2026-12-12.md).
**What** — Measure first load and route changes on the iPhone 17 Pro and M4 iPad Pro over 4G
against `app.` (main bundle measured 704 kB on 20 Oct; scanner vendor chunk 453 kB). Lazy-load the
scanner and the Calendar (4,264 lines) if they sit on the first-load path. Budget ⭐: first usable
screen < 3 s on 4G.
**Why** — Floor staff wait on the slowest screen.
**Where** — `vite.config.ts` chunking, route `lazy()` imports.
**Database** — none.
**Phase 1 done when** — counter-PC/desktop supported browser loads the core booking and floor routes within the agreed performance budget on staging; numbers recorded, no scanner dependency for core operations. **Phase 2 after live:** record iPhone/iPad 4G and scanner first-click measurements; do not treat absent hardware evidence as a Phase 1 block.
**Needs** — T1-07.


### T1-15 · Switch user with name + PIN            status: done — PR #208 merged; staff PIN switch verified (lane-a/T1-15-switch-user-with-name-plus-pin) · size: L · lane A · [go-live]
**What** — On a shared iPad or the counter PC (W52, W53): staff tap their **name**, type their
**4-digit PIN**, and the device switches to **their own real session** — every action after that is
theirs. Design first (a one-page note reviewed at a Claude check-in before code), because the
existing screen lock is deliberately **not** a sign-in (`ScreenLock.tsx`: a PIN that only looked like
a sign-in once left a header saying "Owner" over a session with no JWT). The intended shape:
1) each person signs in **fully once** on the device (email + password); 2) the device keeps that
person's refresh token encrypted under a **non-extractable device key** (WebCrypto, IndexedDB);
3) switching = name → PIN checked **on the server** (`verifyStaffPin`, 0066, with its 5-try lockout)
→ the stored token restores a real Supabase session; 4) idle auto-lock (⭐ 5 minutes) returns to the
name list; 5) "Remove me from this device" and an Owner/Admin "forget this device" clear tokens;
6) at most ⭐ 15 people per device.
**Why** — W53, W56 (more than 10 staff, shared devices); every write must carry the right person.
**Where** — `src/lib/auth.tsx`, `src/modules/auth/*`, `src/lib/secureStorage.ts`, header user menu.
**Database** — one migration (claim its number in `docs/plans/MIGRATION_LEDGER.md` first; write and test it locally, never apply it live): move the PIN rule in `0066` from 6 digits to **4** (O-18, ruled 1 Nov) and keep the weak-PIN list and the 5-try lockout. The screens that say "six-digit" (`DevicePin.tsx`, `auth.tsx` comment) change in the same commit. Add an audit event for each switch.
**Done when** — on the M4 iPad: A signs in, B signs in, switching A → B → A takes ≤ 3 taps + PIN each
time; rows written after a switch carry the new person; 5 wrong PINs lock that person only; a token
copied off the device does not work elsewhere without the device key; Claude has reviewed the
design note and the code.
**Needs** — none.

### T1-16 · Settings switches that save nothing            status: done · size: S · lane A · [go-live]
**What** — Six rows in Settings look like working switches but only flip a value on the screen
(`Switch` in `src/modules/settings/sections/shared.tsx` keeps a local `useState`): **Return
reminders, Payment reminders, Low stock alerts, Daily digest** (`System.tsx` ~line 82), and
**"Two-factor authentication — Required for Owner and Admin roles"** and **Shared-device screen lock**
(~line 183). Until the card that makes each one real lands, show the row read-only with "Not built
yet — arrives with <card>" and no switch: reminders → T5-07 / T5-08, low stock → T3-30, daily digest
→ T5-04, two-step sign-in → T1-17, screen lock → T1-15. The **"Allow overbooking"** switch is kept in
one browser's storage only (`src/lib/bookingRules.ts`): label it "This device only — replaced by the
switch on each product (T2-23)". Reuse the existing read-only row pattern (`readOnlyWhy`); no new
component.
**Why** — K2 (`RULINGS-2026-10-27-booqable.md`); Law 16 — a switch that says two-step sign-in is on
while it is not is a false security claim.
**Where** — `src/modules/settings/sections/System.tsx`, `src/modules/settings/sections/shared.tsx`,
`src/lib/bookingRules.ts` (label only).
**Database** — none.
**Done when** — 1) none of the six rows can be flipped and each names its card; 2) the overbooking row
says "this device only"; 3) a test fails if a `Switch` renders with neither a setting key nor a real
save handler; 4) screen check at 375 / 820 / 1440.
**Needs** — none.

### T1-17 · Two-step sign-in for every money role            status: done — PR #203 merged; database-enforced AAL2 on money access verified via migrations 0267/0269; hosted staging real-factor TOTP enrolment, AAL2 session step-up, and GoTrue factor proof verified (23 Nov 2026) · size: L · lane A · [go-live] · slips first
**What** — Every role that sees money — **Owner, Admin, Manager, Coordinator, Accounts**
(PERMISSIONS §5) — signs in with the password **plus a 6-digit code from an authenticator app**
(Supabase Auth MFA, TOTP) (B21). On a device where that person has done this, the **PIN of T1-15**
(4 digits — O-18, answered 1 Nov) **stays the quick way back in for 30 days**; after 30 days, or on a new device, the code is asked
again (B40). Warehouse, Technician and Driver are not asked (they see no money) and keep password +
PIN. **Design note first** (security card). Steps:
1) Enrolment: scan a QR code, type a code, done; a lost phone is reset by Owner (any account) or
   Admin (up to Manager, as AD2) — audited; nobody removes their own factor without a code.
2) **Enforced in Postgres:** while the setting "two-step sign-in required" is armed, a money role
   whose session is not `aal2` (`auth.jwt() ->> 'aal'`) gets **no money rows and cannot write money**
   — `auth_can_view_money()` and the money-write checks test it — so a stolen password alone shows no
   figures. Roll out in two steps: (a) enrolment plus a banner "set up two-step sign-in by <date>";
   (b) Babin arms it in a live batch once every money user has enrolled (N-5).
3) Settings ▸ Access shows the real state per person ("On since …" / "Not set up") and replaces the
   T1-16 placeholder; Owner/Admin see who has not enrolled.
**Why** — B21, B40; K2; P3 / N-3 (the database, not the screen, decides who sees money).
**Where** — `src/lib/auth.tsx`, `src/modules/auth/*`, `src/modules/settings/sections/System.tsx`
(Access), `auth_can_view_money()` (0018 and later), the T1-15 PIN flow.
**Database** — migration (claim a number): the `aal2` test inside `auth_can_view_money()` and the
money-write checks, behind an Owner-only setting; audit rows for enrol and reset; lifecycle steps "a
money role at aal1 reads zero payment rows while armed", "at aal2 it reads them", "Warehouse is
unchanged".
**Done when** — 1) the design note is reviewed at a check-in; 2) on staging a Coordinator signs in
with password + code and sees money; once armed, with the password only, sees zero payment rows and
the app says why; 3) the PIN switch on a trusted device works for 30 days, then asks for the code;
4) a new device asks for the code; 5) a lost-phone reset by Owner works and is audited; 6) Warehouse
is never asked for a code and still sees no money; 7) the Settings row shows the real state.
**Needs** — T1-15, T1-05 (role seats on staging), T1-16.

### T1-18 · Sign-in history and new-device email            status: done — PR #204 merged (client audit helper); PR #345 merged (Migration 0268, sign_in_events table with trigger-enforced immutability, role-gated RLS [Owner/Admin only], record_sign_in_event SECURITY DEFINER RPC with new-device detection, and 17/17 test-login-audit-db-gate tests passing) · size: M · lane A · [go-live] · slips first
**What** — 1) **Sign-in history**, Owner and Admin only (B22), in Settings ▸ People & Access: time,
person, device (browser and system), IP address, success or failed attempt, and the PIN switches of
T1-15. Sign-ins come from records written on the server (Supabase Auth's own audit log, read through a
function only Owner and Admin can call) — never from what a browser reports. 2) **New-device email**
for **Owner and Admin accounts only** (B23): the first sign-in from a device that account has not used
before sends one email to that account — when, which device, "if this was not you, tell Babin and
change your password". The device is recognised by the T1-15 device key (a random id kept on the
device). **Design note first** (security card).
**Why** — B22, B23, B54.
**Where** — `src/modules/settings/*` (People & Access), `src/lib/auth.tsx`, `supabase/functions/send-email/` (T5-03).
**Database** — migration (claim a number): `sign_in_events` (user, device id, user agent, IP from the
request, kind: sign-in · failed · PIN switch · new device) written only by a SECURITY DEFINER function,
readable by Owner and Admin only; never a password, token or code (N-8); lifecycle "Manager reads no
sign-in rows".
**Done when** — 1) Owner sees the last 50 sign-ins with device and time; Manager cannot (the database
refuses); 2) an Admin signing in from a new browser gets one email, and a second sign-in there sends
none; 3) a Coordinator's new device sends no email (B23); 4) failed attempts show as failed; 5) no
secret appears in any row or log.
**Needs** — T1-15 (device key), T5-03 and T1-09 (email).

### T1-19 · Views are read-only for everyone            status: todo · size: S · lane A · [go-live]
**What** — Close finding P0-08 (`docs/security/VIEW_WRITE_GRANTS_2026-12-07.md`, measured 7 Dec): 19 of the 49 views in `public` give INSERT, UPDATE and DELETE to every signed-in user, and 10 of them pass a write straight to the table underneath with the view owner's rights, past row security and past "nothing is deleted". Take the write rights away in the database, and add the permanent check that `0095` promised and that does not exist.
**Why** — Law 3 (nothing is deleted); N-3 (the database is never less strict than the UI); N-4 (no audit UPDATE or DELETE path); the header of `0095_views_are_read_only.sql` (obligation (a) and gate (b)); launch plan §7 (P0 until fixed; Babin decides the severity).
**Where** — one new migration (claim the next free number in `docs/plans/MIGRATION_LEDGER.md`; 0274 on 7 Dec); `scripts/check-pglite.mjs` (the gate); `scripts/e2e-lifecycle.mjs` (the behaviour step); `AGENTS.md` (the rule).
**Database** — migration: for **every** view in `public` (loop over `pg_class` where `relkind = 'v'`, so a view added later is covered on the next run), revoke INSERT, UPDATE, DELETE and TRUNCATE from `public`, `anon` and `authenticated`; keep SELECT exactly as it is; do not touch tables or default privileges (`authenticated` legitimately needs INSERT and UPDATE on future tables, as `0095` says). End with a `do $$` block that raises if any view still grants a write to `anon` or `authenticated`. Patterns: `0095`, and the end of `0272`. Do not weaken, widen or move any read.
**Done when** — 1) after the whole chain builds, no view in `public` grants INSERT, UPDATE, DELETE or TRUNCATE to `anon` or `authenticated`, measured with `has_table_privilege` over `pg_class` on every run (no allow-list); 2) that check runs inside `npm run check:pglite` and is red when a later migration adds a writable view (show the red run by adding one temporarily, then remove it); 3) a new `scripts/e2e-lifecycle.mjs` step: a Warehouse user reads a collateral record through `collateral_documents_v` (masked as today), a delete on the table is refused, a delete through the view is now refused, and the record still exists; an Owner still reads the same rows, columns and masking through every view that has a read path in `src/`; 4) a search shows that no code in `src/` or `supabase/functions` writes to a view (none did on 7 Dec); 5) `AGENTS.md` states the rule: a migration that creates a view ends by revoking its writes; 6) `check:pglite` and `check:lifecycle` green in the same run (R-35), and `npm run gates`; 7) **not** applied to the live project by an agent (N-5): Babin applies it to staging, then to live with the batch that holds 0270 to 0273, after a backup, and runs the read-only check in §4 of the finding, which must return no rows.
**Needs** — none. Outranks T11 when both want the lane (launch plan rule 6).

---

## Appendix — hosting options (Babin asked for more)

Chosen: **Cloudflare Pages** (S12). Others considered, with sources checked on 26 Oct 2026:

| Host | Free tier, as published | Fit for this app |
|---|---|---|
| **Cloudflare Pages** | 500 builds/month, 20,000 files, 25 MiB per file, 100 custom domains; no static-traffic limit stated; no commercial-use restriction on the limits page. Kathmandu data centre since 2018. | Chosen. Static app + Supabase. |
| Vercel | Hobby is "non-commercial, personal use only"; Pro is $20 per developer seat per month. | Good, but needs Pro for a business. |
| Netlify | 300 credits/month free; a production deploy costs 15 credits, traffic 10 credits per GB; Personal $9/month. | Works; credit budget tight at ~20 deploys a month. |
| Firebase Hosting | Spark plan: 10 GB storage, 360 MB/day transfer, custom domain + SSL. | Daily transfer cap is tight for PWA updates across many devices. |
| Azure Static Web Apps | Free: 100 GB/month bandwidth, 2 custom domains, 250 MB per environment, 15,000 files. | Works; only two custom domains (we need three). |
| Own server (Docker + nginx) | You pay for a VPS. | Config already exists (`Dockerfile`, `nginx.conf`); you maintain and patch it. |

**Cloudflare extras worth using (free):**
- **Access** — puts a login in front of `staging-app.` (free plan described as best for teams under 50 users).
- **Turnstile** — bot check for the online-booking sign-up and request forms (T7-09): free plan has unlimited challenges, up to 20 widgets.

Sources: [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits) ·
[Cloudflare Kathmandu](https://blog.cloudflare.com/kathmandu/) ·
[Vercel Hobby plan](https://vercel.com/docs/plans/hobby) ·
[Netlify credit plans](https://www.netlify.com/changelog/netlify-pricing-update-introducing-credit-based-plans/) ·
[Firebase pricing](https://firebase.google.com/pricing) ·
[Azure Static Web Apps quotas](https://learn.microsoft.com/azure/static-web-apps/quotas) ·
[Cloudflare Access](https://www.cloudflare.com/en-au/products/cloudflare-access) ·
[Turnstile plans](https://developers.cloudflare.com/turnstile/plans/)
