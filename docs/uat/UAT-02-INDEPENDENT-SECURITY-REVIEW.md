# UAT-02-INDEPENDENT-SECURITY-REVIEW — Pre-Implementation Threat Model & Review Gate

**Task:** `UAT-02` — Independent Security Review Gate  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Review Status:** **PENDING IMPLEMENTATION & INDEPENDENT REVIEWER SIGN-OFF** *(do not treat preparation as approval)*

---

## 1. Threat Model — Attack Vectors Every Phase C Repair Must Defeat

| # | Threat / Abuse Case | Controls Required | Verification Probe |
|---|---|---|---|
| **T-1** | **Split-transaction limit evasion:** Coordinator/Accounts/Manager splits a Rs 40,000 refund or deposit release into multiple sub-limit requests (e.g. 4 × Rs 10,000) | Lock parent `payments` / `security_deposits` row `FOR UPDATE`; aggregate prior + pending requests linked to the same parent transaction so the effective total determines required rank; **do not** invent unapproved daily/monthly limits | `REG-UAT-05` |
| **T-2** | **Self-approval bypass (incl. Owner):** User creates request and calls approve RPC with same account or secondary alias | DB `CHECK (requester_id <> approver_id)` + `auth_user_id()` resolution; **zero** Owner override on reversals/deposits | `REG-UAT-04` |
| **T-3** | **Race-condition over-release:** Two concurrent `approve_financial_action()` calls release full deposit twice | Row-level `SELECT ... FOR UPDATE` + remaining balance check + unique `client_uuid` + atomic movement insert | `REG-UAT-11` |
| **T-4** | **Sole-active-Owner purchase race:** Two concurrent calls create/promote a second Owner while sole-Owner self-approves a purchase | Transaction-scoped check counting active `Owner` rows under lock before granting sole-Owner exception | `REG-UAT-06` |
| **T-5** | **Admin privilege escalation via `set_setting()`:** Admin calls `rpc/set_setting` directly to flip `managerApprovalsToOwner`, `paymentHoldEnabled`, or `approvalLimit.*` | Per-key allow-list (`settings_admin_writable_key`); unknown/unclassified/sensitive keys fail closed to `Owner`-only | `REG-UAT-07` |
| **T-6** | **Audit tampering via `audit_settings`:** Admin or Manager disables/reduces logging via direct `PATCH /rest/v1/audit_settings` | `audit_settings_update` narrowed strictly to `Owner`-only (`using` + `with check`); `audit_events` append-only | `REG-UAT-08` |
| **T-7** | **Approver identity spoofing:** Authorized user sets `approved_by` to another user's UUID | `BEFORE UPDATE` trigger enforces `NEW.approved_by = public.auth_user_id()` and overwrites `approved_at = now()` | `REG-UAT-09` |
| **T-8** | **Direct deposit manipulation:** Coordinator/Accounts runs `PATCH /rest/v1/security_deposits` lowering `held_amount` directly | `BEFORE UPDATE` trigger rejects direct balance edits outside authorized movement RPC / `trg_sync_deposit_movements` | `REG-UAT-10` |
| **T-9** | **Client-supplied price tampering (`O-88`):** Caller injects low `unit_price` / `discount` / `total` into `create_booking` / `change_booking` | Server ignores/rejects client totals and recomputes strictly via Postgres pricing engine | `REG-UAT-16` |
| **T-10** | **Money leak via errors/responses/logs (`O-88`):** Pricing RPC returns rupee figure inside exception text or JSON payload to Warehouse/Tech/Driver/Client | Return money-free DTO & strip amounts from error strings whenever `not auth_can_view_money()` | `REG-UAT-17` |
| **T-11** | **Account enumeration & lockout DoS (`DEC-UAT2-8`):** Attacker probes emails via distinct lockout errors or locks out Owner permanently | Identical error message across invalid/unknown/locked; IP + email rate limit; 30-min auto-expiry; Owner recovery safe path; **zero** credential/OTP logging | `REG-UAT-12` |
| **T-12** | **Issued invoice silent mutation (`O-87`):** Cancel RPC modifies an already-issued VAT invoice instead of preserving immutability | Hard-refuse Draft-only path if invoice is `Issued`/`Void`; escalate to approved credit-note workflow | `REG-UAT-14` |
| **T-13** | **Interim downgrade window:** Disabling `0330` Owner-only rules before `WP-P0-1`/`WP-P0-2` pass verification | Deploy/switch from `0330` **only** in the verified atomic migration that enables full DB-enforced limits + separation of duties | Migration gate |
| **T-14** | **Unreachable Owner-actor fallback (`0330:70-73`):** `select id into v_user_id from users where role='Owner' limit 1` when `auth.uid()` is null | Remove fallback in replacement RPC so audit actor is always explicit and authenticated | Code review |

---

## 2. Independent Reviewer Sign-Off Checklist (Complete After Phase C)

- [ ] No RLS policy widened accidentally (`PERMISSIVE` OR-bypass checked on every touched table).
- [ ] All new `SECURITY DEFINER` functions pin `set search_path = public, pg_temp` and revoke `EXECUTE` from `public, anon`.
- [ ] No `TRUNCATE`, `DELETE`, or direct DML left open on RPC-only/immutable tables.
- [ ] All money comparisons use integer paisa (or exact `numeric(14,2)` boundary verified — zero floating-point).
- [ ] Zero secrets, tokens, passwords, OTPs, or real client PII in code, migrations, tests, logs, or docs.
- [ ] All `*_revert.sql` scripts verified via `scripts/verify-migration-reverts.mjs`.
- [ ] All 18 `REG-UAT-*` groups linked to exact-SHA evidence.

- **Independent Reviewer:** `______________________` · Date (NPT): `____________` · Verdict: `PENDING`
