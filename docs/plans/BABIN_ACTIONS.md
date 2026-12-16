# Babin's checklist — what only the owner can do

Everything here waits on you: accounts, money, approvals, merging, the live database and the
people. Agents build the rest; Claude reviews and sends files. Dates are AD · BS. Tick a box by
editing this file or telling Claude at a check-in.

> **2 Nov owner update — Booqable renewal is 18 February 2027, NOT 20 March.** The March run-off/cancellation bullets in the earlier schedule are obsolete and need a fresh, safe cutover timeline. The owner approved a staged rollout but did not approve automatic cancellation or bypass release checks. See [2 Nov owner rulings](../../RULINGS-2026-11-02-OWNER.md). Confirm contract notice terms and reconcile open rentals before choosing the cancellation day.

## Week 1 — by Sun 1 Nov 2026 (16 Kartik 2083)

- [x] Review and merge the plan pull request (T0-01) — merged 26 Oct.
- [x] Apply the 26 Oct workflow package — on `main` since `6f01439`.
- [x] The 26 Oct v3 package — on `main` since 31 Oct (`a8611ca`, merged in `02191a5`).
- [ ] Apply the **31 Oct package** (the zip from Claude: the Booqable round of 27 Oct on `main` `9e219db`)
      and commit it.
- [x] **CI stays on as a merge gate** — Babin ruled 9 Nov 2026 (R-9.9). Do not disable the workflow. Local checks still run before every push.
- [x] Set up the three agent worktrees: **Codex-1 (lane A), Gemini (lane B), Codex-2 (lane C)**
      (PLAN.md §6) — the lanes are building (26–31 Oct). Next prompts: the 31 Oct APPLY note and
      `docs/plans/prompts/README.md`.
- [ ] Apply Claude's `fix-red-checks.patch` (31 Oct) **first**: on `main` `9e219db` the typecheck (20
      errors — so `npm run build` fails), lint (3) and UI-copy (4) checks are red, and one error can crash
      Booking Detail. The patch turns them green.
- [x] Answer **O-18** — answered 1 Nov: **4 digits** (T1-15 changes the 0066
      database rule from 6 to 4).
- [x] Answer **O-19** — answered 1 Nov: **every staff member** may write team notes (the
      red test is fixed).
- [ ] Run the **full check list** (`docs/plans/README.md`) before every push, as well as CI (T0-11 makes it one command).
- [x] Take a production backup — `scripts/backup-db.ps1`, ~30 min (T1-01). *Reported done by Babin 1 Nov 2026; T1-01 is `done` only once `npm run check:dump` passes and the SHA-256 is recorded.*
- [ ] Approve the cost of a second Supabase project for staging (T1-02).
- [ ] Create a Cloudflare account; later add three DNS records when asked: `app.`, `book.`, `staging-app.` (T1-07).
- [x] **Apply for eSewa and Khalti merchant accounts** — onboarding time is unknown, so start now (T7-06). *Reported done by Babin 1 Nov 2026.*
- [x] Ask your bank for the **Fonepay merchant API / dynamic QR credentials** for online payments (T7-05). *Reported done by Babin 1 Nov 2026. Enter them only as Edge Function secrets when T7-05 asks (N-8) — never in chat or the repo.*
- [ ] **Do not switch on email sign-up in Supabase Auth** until T7-10 says go; then, in the dashboard, turn
      on **CAPTCHA (Cloudflare Turnstile)** *first*, set the email code expiry to 10 minutes, and only then
      allow sign-ups (`docs/ONLINE_BOOKING_SPEC.md` §4 step 7 and §11 — an Owner action, N-7).
- [ ] Create the email-service account Claude recommends — plan for **~3,000–4,000 emails a month**
      (automatic client emails) — and add its DNS records to `babinrentals.com` (T1-09).
- [ ] Send the **membership plan table** (template below) (T8-01).
- [ ] Send the **staff roster**: name, role, shift (06–15 · 14–23 · 22–07), phone model (T1-13, T2-11).
- [ ] Ask the accountant seven questions (answers by 30 Nov / 14 Mangsir):
  1. TDS rate on crew payouts (O-5).
  2. Is IRD-certified electronic billing required for us? (O-6)
  3. How should non-VAT bills appear in the VAT register and return? (O-7)
  4. Is VAT charged on a cancellation fee? (T3-03)
  5. Please check our invoice layout (sample PDF from Claude) (T3-06).
  6. **An invoice is numbered when it is fully paid. If the booking then changes (extension, late fee,
     damage), do we issue a second invoice or a credit note?** (O-14)
  7. **May the VAT invoice wait until the client pays in full — even credit clients who pay weeks
     later — or must it be issued when the advance is paid or at handover, whichever comes first?**
     VAT Act §6 says a supply happens at the earliest of invoice, service or payment, with a rule for
     part payments. (O-17)
- [ ] Close the open GitHub PRs and old branches from Claude's triage list (T0-03, T0-04) — you or
      Codex-1; Claude never pushes.
- [ ] Send the list of **sub-rent partners** — name, phone, what they usually lend (T3-13, T2-24).

## By Sun 22 Nov (6 Mangsir)

- [ ] **Live batch 0** — apply `0163` alone (closes six business functions anyone can call without
      signing in today); ~15 minutes after a backup (T1-04).
- [ ] Check the **delivery zones** (Inside Ring Road · Outside Ring Road in the valley · Far valley ·
      Outside the valley) and send the **fee for each** (O-15, T4-07).
- [ ] Enter the **cancellation fee tiers** in Settings once the screen is on staging (O-10, T3-03).
- [ ] Send the **rental agreement terms** text — it must allow signing by the client or on the
      client's behalf (O-11, T3-06, L3).
- [ ] Pick the **label printer** and **Bluetooth scanner** from Claude's shortlist and buy them (O-16). Not needed before go-live: your 20 Nov ruling puts the hardware after go-live (T2-11).
- [x] O-1 answered 27 Oct (B5): the root redirects to `book.babinrentals.com` from day X; a full website
      after go-live. **Superseded 12 Dec (R-1212.6):** the company website stays; only booking links redirect.

## By Sun 6 Dec (20 Mangsir)

- [x] Approve the **Nepali glossary** (265 terms, 7 flagged choices first, one sitting) — sheet:
      `docs/plans/T6-01-GLOSSARY-REVIEW.md` (T6-01). *Approved as drafted, 1 Nov 2026.*
- [ ] Read and approve the **online booking spec**, esp. §0 and the 13 ⭐ defaults in §13.2 —
      `docs/ONLINE_BOOKING_SPEC.md` (T7-01).
- [ ] **Live batch 1** — about an hour: fresh backup, then run the prepared apply script (T1-10).
- [ ] Turn on `pg_cron` in the Supabase dashboard when asked (T5-04, T5-07).
- [ ] Copy the **Google review link** from your Google Business Profile ("Ask for reviews") and send it
      (B9, T5-07).
- [ ] Create **Google Analytics 4** and a **Meta Pixel** for the booking site and send the two IDs —
      they are public IDs, not passwords (B37, T7-16).

## December

- [ ] **Security hole (O-35 A):** run the read-only check in `docs/security/VIEW_WRITE_GRANTS_2026-12-07.md` section 4 on the live project, or approve it being run, and send the rows. The launch stays on HOLD until card T1-19 is built, applied after a backup, and the check is clean (R-7.10).
- [x] **Lost-unit flow (O-41):** answered 8 Dec: not before launch (R-8.2). A lost unit stays a damage finding (R-3.8).
- [x] **Device-day timing (O-42):** answered 8 Dec: after go-live, as your 20 Nov ruling says (R-8.3, T2-11).
- [ ] **Booqable cancellation day (O-43):** answered 8 Dec: decide after the terms (R-8.4). Read Booqable's notice and billing terms by 1 Feb. The renewal is 18 Feb 2027 (your 2 Nov update). Then choose the day the terms allow. Nothing is cancelled until then (T9-08).

- [ ] Staff enter a **deposit for every product** — the screen shows progress (T3-02).
- [ ] Staff turn on **Show online** / **Only inside bundles** for the products you want online (T7-02).
- [ ] Label items with **QR + asset code** as you go — no deadline; unlabelled items are ticked by hand (W72).
- [ ] **Nepali reviews** — about 2 hours a day as each wave's sheet arrives (T6-04 … T6-07).
- [ ] Enter the Fonepay credentials as Edge Function secrets (Claude shows where; never paste them in chat) (T7-05).
- [ ] Staff enter the **consumables**: unit price, stock count and reorder level for each (B14, T3-30).
- [ ] When two-step sign-in reaches staging: everyone who sees money (Owner, Admin, Manager, Coordinator,
      Accounts) installs an authenticator app and sets it up (B21, T1-17).

## Before the run starts: before 31 Dec 2026 (16 Poush), on days you set (O-37 A)

The run starts on launch day. These were due 3 and 10 January; the rulings move them before 31 December. Pick the days and put them in the calendar (PLAN §5, M3 and M4).

- [ ] **Live batch 2** (T1-10).
- [ ] Nepali wave 1 (floor screens) approved.

## Also before the run starts (same rule)

- [ ] **Usability round 1** on the desktop, no hardware needed: watch three staff (floor, desk, someone new) do the task cards
      in `docs/USABILITY_TESTS.md`; rank the ten worst problems before you go home (T9-09). Claude sends
      the task cards with real staging booking numbers the day before.

**Not before the run:** the **device day** (iPhone 17 Pro, M4 iPad Pro, the counter PC, a laptop, the scanner; one night-shift return) comes after go-live under your 20 Nov ruling (T2-11). Whether it must come earlier is O-42.
- [ ] Every staff member signs in once on each shared device and sets a **4-digit PIN** (T1-15, T1-13;
      O-18 answered 1 Nov).
- [ ] By **Fri 15 Jan (1 Magh)** ⭐ (for the online booking, which opens in January under R-24.6; not part of the run): pick **official product photos** online for every product shown online —
      the maker's press images, or your own photos; note where each came from. No photos from other
      rental shops (B45, B49, T7-02).
- [ ] If you have Google Search Console for `babinrentals.com`, export its page list for the old-link
      check (T7-17).
- [ ] **Live batch 3** (T1-10).
- [ ] Three short **staff training** sessions, including the night shift (T9-07).

## Internal launch and test month — 31 Dec–31 Jan (16 Poush–17 Magh) (R-1212.1)

- [ ] **Thu 31 Dec 2026 (16 Poush) — staff start using the OS** (R-1212.1).

- [ ] Every real job goes into Booqable **and** the OS (T9-03). Booqable's record wins until Day X (R-1212.5).
- [ ] 10 minutes each evening on the reconcile sheet (20:00).
- [ ] **Freeze sign-off:** after 14 consecutive days of zero difference, you and the accountant sign the freeze in the trial sheet before Booqable is made read-only (R-25.7).
- [ ] **Usability round 2 — Wed 20 Jan (6 Magh)** ⭐ (T9-09).

## Decide and switch

- [ ] By **Fri 15 Jan 2027 (1 Magh)**: read Booqable's notice terms for not renewing (Account & billing) (T9-08, R-1212.3). Until then, plan as if access ends 18 Feb (R-1212.4).
- [ ] **Fri 29 Jan (15 Magh) — go / no-go** against PLAN.md §1 (T9-04).
- [ ] **Sun 31 Jan (17 Magh) — day X** (R-08.4; one slip allowed, to Sun 14 Feb at the latest, R-1212.2): new rentals only in the OS; staff stop creating Booqable orders; turn off Booqable online booking (R-08.8; it stays off until 18 Feb).
- [ ] **Day X date, Babin to decide (O-45a):** on 8 Dec the session branch recorded Monday 1 February (R-8.1, O-40); R-08.4 says Sunday 31 January. The date above stays 31 January until you answer.
- [ ] **Thu 18 Feb 2027 (6 Falgun) — public launch** (R-08.7): `book.babinrentals.com` and the client portal live; the company website stays on `babinrentals.com`, only booking links redirect (R-1212.6; runbook Phase 2).
- [ ] At go-live: write the **first offer email**, or ask Claude for a draft — every email carries an
      unsubscribe link (B31, T5-12).
- [ ] **By Wed 17 Feb 2027 (5 Falgun):** every open Booqable rental closed or moved into the OS; export the archive (T9-06, T9-08, R-1212.4).
- [ ] **Before 18 February 2027:** Booqable is not renewed (R-08.5). Complete a verified cutover and archive, and record the non-renewal in Account & billing (T9-08, R-1212.3, R-1212.4). The March 10 cancellation plan is no longer valid.
- [ ] **Every month from February:** usability round on the first Sunday, 11:00–13:00 ⭐ — 7 Feb
      (24 Magh), 7 Mar (23 Falgun), 4 Apr (21 Chaitra) (T9-09).

---

## Template — membership plans (send one row per plan)

Plan names must be one of the five levels below unless you want new ones (that needs a small
database change — fine, just say so).

| Level | Label | Annual fee (Rs) | Item discount % | Bundle discount % | Bookings / month | Rentals at once | Authorised users | Credit limit (Rs) | Term (months) | Perks |
|---|---|---|---|---|---|---|---|---|---|---|
| Academy | Access Member / Partner / Elite Member | | | | | | | | 12 | |
| Creator | | | | | | | | | | |
| Cinematographer | | | | | | | | | | |
| Production Alliance | | | | | | | | | | |
| Elite | | | | | | | | | | |

Perks to choose from: Priority Booking · Dedicated Manager · Company Billing · Credit Terms ·
VIP Support · Custom Solutions.

## Template — delivery zone fees (O-15)

| Zone | Fee (Rs) |
|---|---|
| Inside Ring Road | |
| Outside Ring Road, inside the valley | |
| Far valley (Bhaktapur town, Godawari, valley edges) | |
| Outside the valley | quoted per trip |
