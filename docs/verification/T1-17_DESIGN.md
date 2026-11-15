# T1-17 — Two-step sign-in security design

## Scope

T1-17 protects the five money-visible roles (`Owner`, `Admin`, `Manager`,
`Coordinator`, `Accounts`) with Supabase Auth TOTP MFA. Floor roles remain
password + device PIN only and remain money-blind.

## Trust boundaries

| Source → validator → side effect | Authorization and failure mode |
| --- | --- |
| Password form → Supabase `signInWithPassword` → session | Supabase Auth owns password verification. A successful AAL1 session is not treated as complete for a money role when the database setting is armed. |
| TOTP code → Supabase `mfa.challenge` + `mfa.verify` → AAL2 session | The factor id and challenge id come only from the authenticated Supabase response; malformed or unavailable responses leave the app unauthenticated. Codes are never logged or persisted. |
| JWT `aal` + timestamped `amr` TOTP entry + role + `settings.twoStepSignInRequired` → `auth_can_view_money()` and money-write policies | Postgres is the security boundary. A money role needs `aal2` and a TOTP verification no more than 30 days old. Missing, string-only, future or expired AMR evidence fails closed. Floor roles remain excluded regardless of AAL. |
| Owner/Admin reset request → Edge Function → Supabase Auth Admin API | The function verifies the caller and AAL2, reads current roles, refuses self-reset, and records the request before deleting the named factor. The service key stays on the server. |
| Authenticated settings read → RLS → Access status UI | Only Owner/Admin can read other staff enrollment state. The UI renders server facts and never infers enrollment from a local flag. |

## Data and audit

The database stores only the armed setting and non-secret MFA state (`user_id`,
`factor_id`, enrollment time, reset time). TOTP secrets, recovery codes, access
tokens, and submitted codes remain inside Supabase Auth or in memory for the
single verification request. MFA state changes are written through a
security-definer function with a client UUID and append-only `audit_events` row.

## Rollout and recovery

The setting defaults to false. Staff may enroll before arming. Babin arms it
only after every money user has enrolled on staging/live. If the setting is
armed and the Auth assurance claim is absent or its TOTP evidence is older than
30 days, money queries and writes return no rows or a gate error; the app asks
for a fresh authenticator code. A new device has no restored AAL2 session and
therefore follows the same challenge path.
Owner can reset another account's factor; Admin can reset only Manager and
below. The target must sign in again and enroll a new factor. No live Supabase
migration or credential operation is performed by this card.

## Required proof

Local PGlite/lifecycle coverage proves: armed AAL1 money role sees zero money;
AAL2 money role sees money; floor roles are unchanged; unauthorized reset is
refused; and audit rows contain no code or secret. Staging proves the real
Supabase Auth QR/TOTP flow, new-device challenge, and trusted-device PIN
rollout.

## Isolated staging acceptance

Use the T1-05 fixture accounts on the isolated staging project. Apply the
reviewed migration and deploy `reset-staff-mfa` there first.

1. Enroll the Owner, Admin and Coordinator fixtures in TOTP. Verify the
   Coordinator's password-only session sees zero payment rows with the policy
   armed, then verify that a TOTP challenge restores permitted reads and writes.
   Check that Warehouse stays money-blind and sees no challenge.
2. Call `POST /functions/v1/reset-staff-mfa` with the staging API key, a staff
   Bearer token and JSON fields `userId`, `factorId`, and `clientUuid`. Obtain
   the target factor UUID from the staging Auth admin console. Use only fixture
   accounts and generate a different request UUID for each distinct operation.
3. Expect refusal for Owner at AAL1, Admin targeting Owner, Coordinator targeting
   another account, and self-reset. Verify the target factor still exists.
4. As Owner at AAL2, reset the Coordinator's factor. Expect
   `{ "factorAbsent": true }`, verify the factor is absent in Auth, and confirm
   that the Coordinator signs in and enrolls again. Replay the same request ID
   and confirm that the new factor survives and the audit request is unique.
5. Exercise shared-device PIN return within 30 days and a fresh challenge after
   expiry or on a new device. Record observed behavior separately from the reset.
