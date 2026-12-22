# RC-16: isolated staging requirements

Status: **requirements only. Nothing here has been applied, deployed or run against a hosted project.**
Written 21 Dec 2026 for the 31 Dec internal parallel trial. Booqable remains authoritative during the trial.

## 1. Which project

- Use an isolated staging Supabase project. The migration ledger's staging project is `klhmsrunqrdxjudyhnkm`.
- **Never** use the live project `sxguwvgoserhdolewibb`. Live holds 246 bookings and the Booqable bridge (N-5).
- Confirm the project ref with Babin before any connection. Nothing in this repository names a credential.

## 2. Access

- A staging-only access token and database password, supplied by Babin (BL-01). They are not committed, printed or logged (N-8).
- The browser acceptance pass uses test accounts for the nine roles (section 5). Passwords are generated for the trial and held by Babin, not in the repository.

## 3. Schema

- Apply migrations `0001` to `0330` in numeric order, from the candidate SHA, to an empty staging project. Use `npm run check:pglite` on the same SHA first.
- Apply only on Babin's explicit approval for staging. The migrations are not applied to live by this release step.
- `0319_client_message_events_hardening` and `0330_client_identity_suspended_and_role_gate` each have a revert script in `supabase/rollbacks/`. Take a project backup before applying either.
- The two migrations that carry approved-policy decisions are `0319` (O-69, allow amounts) and `0330` (R-1221.9). Record the staging result for each.

## 4. Configuration

| Setting | Value on the candidate | Source |
|---|---|---|
| Minimum password length | 8 | R-1221.2 (owner answer, 21 Dec) |
| Password character classes | not set | open, Babin |
| Email confirmations | on | `supabase/config.toml` (candidate, stricter than release) |
| TOTP enrol and verify | on | RULING 2026-12-20 (fix 5); arming `twoStepAuthRequired` is Babin's decision |
| `ALLOWED_ORIGINS` (Edge secret) | the staging origins only | RULING 2026-12-20 (fix 4) |
| `SUPABASE_SERVICE_ROLE_KEY` (Edge secret) | staging project only | N-8 |

## 5. Edge functions

Deploy from the candidate SHA. `verify_jwt` is set per function in `supabase/config.toml`:

- `pay-init`: body token only (R-1221.4). Only `link_details` answers; everything else returns 503 by design.
- `rider-link`: body token only (O-81, R-1220.16).
- `client-unsubscribe`: public, token-gated, separate from `send-email` (RULING 2026-12-20, fix 3).
- `calendar-feed`: fixed error text (RULING 2026-12-20, fix 4).
- `push-send`: returns 503 "pending transport verification" by design (T5-09). Push must not send on staging.

## 6. Data

- Synthetic data only. No live client, booking or payment rows are copied.
- Client identities are test accounts on the `.test` domain, with one client that has a Client-role portal user, one client with no portal user, and one Deactivated portal identity.
- A staff account with the same email as a client is seeded as a negative case (R-1221.9).

## 7. Exit criteria

1. `npm run check:pglite` and `npm run check:lifecycle` green in one run, on the candidate SHA.
2. The nine-role acceptance checklist (`RC-16-NINE-ROLE-ACCEPTANCE.md`) passed on staging, with evidence.
3. The Supabase security and performance advisors reviewed, with each finding recorded.
4. No open P0 item in `docs/release/RC-STEP3-DECISION-REGISTER.md` that touches the trial's flows.
5. Each owner decision in section 4 marked answered, or accepted as open for the trial in writing by Babin.

## 8. Not covered here

- Hosted JWT and Storage verification (the phase-3 suite says it is separately required before production).
- Concurrency on a live Postgres. CI covers it on PGlite and a Windows PG17 run only.
- SEC-0322-04: storage policies for documents, evidence, request-ids and problem-reports are defined in earlier migrations and not narrowed by this release.
