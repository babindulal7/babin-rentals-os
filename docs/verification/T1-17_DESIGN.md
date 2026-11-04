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
| `auth.jwt() →> 'aal'` + role + `settings.twoStepSignInRequired` → `auth_can_view_money()` and money-write policies | Postgres is the security boundary. Any missing setting, missing role, or AAL other than `aal2` fails closed for money. Floor roles remain excluded regardless of AAL. |
| Owner/Admin reset request → server RPC → `auth.mfa.unenroll` through the authenticated operator's client | The RPC checks the target role and operator authority, never accepts a factor secret, and writes an append-only audit event. A person cannot remove their own factor. |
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
armed and the Auth assurance claim is absent, money queries and writes return
no rows or a gate error; the app explains that two-step sign-in is required.
Owner can reset another account's factor; Admin can reset only Manager and
below. The target must sign in again and enroll a new factor. No live Supabase
migration or credential operation is performed by this card.

## Required proof

Local PGlite/lifecycle coverage proves: armed AAL1 money role sees zero money;
AAL2 money role sees money; floor roles are unchanged; unauthorized reset is
refused; and audit rows contain no code or secret. Staging proves the real
Supabase Auth QR/TOTP flow, new-device challenge, and trusted-device PIN
rollout.
