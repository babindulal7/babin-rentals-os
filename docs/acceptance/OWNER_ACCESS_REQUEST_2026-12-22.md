# Owner access request: staging recovery for the 31 December trial (22 Dec 2026)

One request, for the owner to act on. Nothing below is done by the agent, and nothing bypasses Cloudflare Access, authentication or the audit trail.

## 1. Cloudflare Access and the owner session
- Sign in to the review host through Cloudflare Access in the built-in browser pane, as the owner.
- Confirm the review backend is staging `klhmsrunqrdxjudyhnkm`, not live `sxguwvgoserhdolewibb`.
- Read the commit of the deployed build from the Cloudflare Pages record. The UI shows only the constant `v3.0.0`.

## 2. Role seats to sign in (owner signs each seat in the pane; the tester types no password)
- **Warehouse** (EMP-RC17-WH): active; not yet signed in in the browser.
- **Accounts** (EMP-RC17-ACC): active; not yet signed in in the browser.
- **Manager** (EMP-E2E-002): active; not yet signed in in the browser.
- **Coordinator** (EMP-RC17-COORD): active; signed in on 22 Dec.

## 3. Four inactive seats: Admin, Technician, Driver, Client
- Deactivated by the owner on 19 Dec 2026. The agent did not reactivate any of them.
- Reactivate **through the app** (Settings, People, owner-only `set_staff_active`), so that each change writes an audit row. Do not use direct table writes.
- Verify on the same screen that the audit trail shows the reactivation with the owner's name.
- The audit gap in RC17-16 (three seats reactivated on 19 Dec with no reactivation audit row) needs its own investigation before those seats are trusted.

## 4. Secure password rotation
- Seat passwords for the RC-17 synthetic staff were typed into chat during the acceptance work. They must be **rotated** before any sign-in. This document does not repeat them.
- Rotate through the app or the auth console as the owner, and store the new credentials in the owner's password manager.

## 5. Real-device phone testing
- T2-01 (camera evidence upload): run `docs/acceptance/T2-01_DEVICE_PROCEDURE.md` on a real iPhone (HEIC) and a real Android phone. Needs the Warehouse seat and, for the "not readable by Client B" item, a Client seat.
- T1-14 (phone and iPad on 4G): needs the same devices on 4G.
- T9-09: a human usability round, scheduled for 20 January 2027 (device day 10 January 2027 per PLAN).

## 6. Decisions the owner must make alongside
- The authoritative trial branch (section 9 of `RC-19_CONSOLIDATION_2026-12-22.md`).
- Whether a Void invoice shows to a Client, and whether client invoice download is built now or at the portal opening.
