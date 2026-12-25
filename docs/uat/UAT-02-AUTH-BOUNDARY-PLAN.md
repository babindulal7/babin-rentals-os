# UAT-02 Supported Authentication-Boundary Enforcement Plan (`DEC-UAT2-8`)

**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Scope:** Closing the direct GoTrue `/auth/v1/token` bypass gap while preserving `DEC-UAT2-8` (min 8 chars, 4 classes, no periodic expiry, 5 failed attempts → 30-minute lockout, zero account enumeration, no secret logging).

---

## 1. Why the Edge Function Alone Is Not a Complete Boundary

1. `supabase/functions/auth-login-gate/index.ts` enforces `check_login_lockout()` and `record_login_attempt()` (`0383`/`0384`) before and after calling GoTrue `/auth/v1/token?grant_type=password`.
2. However, Supabase's public `anon` key is embedded in the client bundle (`VITE_SUPABASE_ANON_KEY`). Any attacker who extracts the project URL and `anon` key can still send `POST https://<project>.supabase.co/auth/v1/token?grant_type=password` directly to GoTrue, bypassing `auth-login-gate`.

---

## 2. Supported Enforcement Architecture (Zero Unsupported Hacks)

To close direct GoTrue password-grant bypasses without breaking OAuth/recovery/session refresh:

1. **Turnstile CAPTCHA + `auth-login-gate` Token Forwarding (Supported Hosted Defense):**
   - Enable **Cloudflare Turnstile CAPTCHA** in Supabase Auth (`supabase/config.toml` + hosted Dashboard) to block automated/scripted direct `POST /auth/v1/token?grant_type=password` requests to `https://<project>.supabase.co`.
   - **Required code alignment before enabling Turnstile:** `supabase/functions/auth-login-gate/index.ts` currently forwards only `{ email, password }` to GoTrue; before Turnstile is enabled in Supabase Auth, update `auth-login-gate` (and `src/lib/auth.tsx`) to accept and forward `gotrue_meta_security: { captcha_token }` so legitimate logins are not rejected.
2. **Hosted Supabase Auth Rate Limits & Password Policy (Dashboard / Terraform, Owner-authorized):**
   - Enable **Supabase Auth Rate Limits** on `token` / `sign_in` endpoints (`DEC-UAT2-8` defense-in-depth).
   - Enforce minimum password length `8` + 4 character classes (`upper`, `lower`, `digit`, `symbol`) in Supabase Auth configuration (`supabase/config.toml` already aligned for local stack).
3. **Full Network-Level `/auth/v1/token` Blocking (Only If Self-Hosted / Gateway-Proxied):**
   - Because `https://<project>.supabase.co` is a Supabase-managed origin, a Cloudflare WAF rule on a custom domain alone cannot block callers who target `*.supabase.co` directly. Complete network-level blocking of `POST /auth/v1/token?grant_type=password` requires running GoTrue behind a private reverse proxy / API gateway that rejects external password-grant requests and permits only `auth-login-gate` (while leaving `grant_type=refresh_token`, `/auth/v1/verify`, and `/auth/v1/recover` reachable).
3. **Database Concurrency & Fail-Closed Properties (Already Implemented in `0383` + `0384`):**
   - `auth_login_attempts` has deny-all RLS; stores SHA-256 `email_hash` only.
   - `record_login_attempt()` uses a single atomic `INSERT ... ON CONFLICT (email_hash) DO UPDATE` so concurrent login attempts cannot lose failure counts.
   - `check_login_lockout()` and `record_login_attempt()` are `service_role`-only (`anon` and `authenticated` revoked).
   - `auth-login-gate` fails closed (`503`) if `check_login_lockout` or `record_login_attempt` errors.

---

## 3. Rollout Gate Before Cutover

- [ ] Update `auth-login-gate` + `src/lib/auth.tsx` to forward `captcha_token` before enabling Turnstile in Supabase Auth.
- [ ] Deploy `auth-login-gate` Edge Function to staging (`klhmsrunqrdxjudyhnkm`).
- [ ] Enable Supabase Auth Rate Limits + Turnstile CAPTCHA (or private GoTrue gateway if self-hosted).
- [ ] Verify with direct `curl` probe against staging `/auth/v1/token?grant_type=password` that unauthenticated/scripted direct bypass is rejected (`400`/`429`) while `auth-login-gate` enforces 5-fail / 30-min lockout.
