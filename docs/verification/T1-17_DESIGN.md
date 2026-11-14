# T1-17 Design Note — Two-Step Sign-In for Money Roles

**Document Status:** Architecture & Threat Model for Claude & Babin Review  
**Author:** Lane A / Mac OS Foundation  
**Card:** [T1-17 · Two-step sign-in for every money role](file:///docs/plans/T1_RELEASE.md#L250)  
**Governance:** [PERMISSIONS.md §5](file:///docs/PERMISSIONS.md), [RULINGS-2026-10-27-booqable.md (B21, B40, K2)](file:///docs/booqable/RULINGS-2026-10-27-booqable.md)

---

## 1. Threat Model & Security Objectives

| Threat ID | Threat Scenario | Mitigation / Defense in Depth |
|---|---|---|
| **T-17.1** | **Password Compromise / Phishing:** Attacker obtains staff credentials (email + password) for a money role (`Owner`, `Admin`, `Manager`, `Coordinator`, `Accounts`). | Attacker session is restricted to Authenticator Assurance Level 1 (`aal1`). While two-step verification is armed, Postgres `auth_can_view_money()` evaluates to `false`. Attacker cannot view a single payment, invoice amount, or deposit figure, nor execute financial mutations. |
| **T-17.2** | **Device Theft / Stored Token Extraction:** Device is stolen or an unauthorized actor dumps localStorage / IndexedDB tokens. | The stored refresh token is encrypted under a non-extractable WebCrypto key. Furthermore, the 4-digit PIN (T1-15) lockout triggers after 5 failed attempts, locking only that user. |
| **T-17.3** | **Unauthorized Factor Removal:** Compromised lower-level account attempts to unbind or disable MFA. | Supabase MFA factors cannot be un-enrolled without presenting a valid TOTP code. Administrative factor reset (lost phone) is gated in Postgres to `Owner` (all accounts) and `Admin` (up to Manager, AD2). Every reset writes an immutable audit row. |
| **T-17.4** | **Replay / Session Hijacking Across Devices:** A session established on Device 1 is replayed on Device 2. | Device fingerprint and `aal2` verification are tied to the verified Supabase session. Switching to a new device always requires the full password + 6-digit TOTP code. |

---

## 2. Who Can Read / Write What (Authorization Matrix)

| Action / Capability | `Owner` | `Admin` | `Manager` | `Coordinator` | `Accounts` | `Warehouse` / `Tech` / `Driver` | `Client` |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Enrol Own TOTP Factor** | Yes | Yes | Yes | Yes | Yes | Optional | No |
| **Verify TOTP Challenge** | Yes | Yes | Yes | Yes | Yes | N/A | N/A |
| **Arm "Two-Step Required" Setting** | **Yes (Only)** | No | No | No | No | No | No |
| **View Money when `aal2` Verified** | Yes | Yes | Yes | Yes | Yes | **Never (Law 6)** | Own rows |
| **View Money when `aal1` (Armed)** | **No** | **No** | **No** | **No** | **No** | **Never (Law 6)** | Own rows |
| **Reset Lost Phone Factor** | All | ≤ Manager | No | No | No | No | No |
| **View Enrolment Status Roster** | Yes | Yes | No | No | No | No | No |

---

## 3. Database Enforcement Architecture (Postgres Rules First)

### 3.1 Arming Gate: `settings` Table
The requirement is controlled by an Owner-only boolean setting stored in the settings KV store:
```sql
-- Key: 'auth.mfa_enforced_for_money_roles'
-- Allowed writer: auth_user_role() = 'Owner'
```

### 3.2 Dynamic Postgres Evaluation: `auth_can_view_money()`
When the setting is armed, `auth_can_view_money()` tests the JWT claim `aal`:

```sql
create or replace function public.auth_can_view_money()
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text := auth_user_role();
  v_aal text := coalesce(auth.jwt() ->> 'aal', 'aal1');
  v_enforced boolean := false;
begin
  -- Money-blind roles never see money regardless of MFA (Law 6)
  if v_role in ('Warehouse', 'Technician', 'Driver', 'Client') or v_role is null then
    return false;
  end if;

  -- Executive money roles
  if v_role in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts') then
    select coalesce(value_json::boolean, false) into v_enforced
    from public.settings
    where key = 'auth.mfa_enforced_for_money_roles';

    if v_enforced and v_aal <> 'aal2' then
      return false; -- Fails closed: figures nulled, financial writes refused
    end if;

    return true;
  end if;

  return false;
end;
$$;
```

---

## 4. User Experience & Screen States

1. **Enrolment Screen (`Settings ▸ People & Access ▸ Two-Step Verification`):**
   - Displays clear Devanagari/English instructions.
   - Renders QR code generated from Supabase `mfa.enroll({ factorType: 'totp' })`.
   - Requires typing a valid 6-digit code before confirming enrollment.
2. **Grace Period / Rollout Banner:**
   - Before arming the database gate, a top banner alerts money roles: *"Please set up two-step verification before [Deadline] to maintain access to financial features."*
3. **Armed State with `aal1` (Unverified Session):**
   - If an enrolled user logs in with password only, all money surfaces display the standard restricted banner:
     > **Two-Step Verification Required**  
     > To view amounts or record payments, please complete authenticator verification.  
     > `[ Enter 6-Digit Code ]`
4. **Trusted Device 30-Day Expiry (Ruling B40):**
   - The device stores the last full TOTP verification timestamp in encrypted secure storage.
   - Rapid switching via 4-digit PIN (`T1-15`) retains `aal2` session validity for 30 calendar days.
   - On day 31, the PIN prompt is followed immediately by the 6-digit authenticator code prompt.

---

## 5. Review & Approval Checkpoint
This design note must be reviewed by Claude and Babin before committing migration DDL or UI modifications.
