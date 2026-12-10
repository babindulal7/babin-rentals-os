# Babin Rentals OS — Real Staff Accounts Provisioning Runbook & Roster Template
**Card:** [T1-13 · Real staff accounts on live](../plans/T1_RELEASE.md#t1-13--real-staff-accounts-on-live)  
**Date:** 23 November 2026 (Asia/Kathmandu)  
**Author:** Windows Antigravity  
**Target Environment:** Production (`sxguwvgoserhdolewibb`, strictly operator-managed)  
**Safety Status:** PREPARATION & RUNBOOK ONLY — ZERO PASSWORDS OR CREDENTIALS IN CODE (Rule N-8)  

---

## 1. Executive Summary & Policy Rules

Per card specification T1-13 and rulings W56, Law 3, Law 6, and Rule N-8:
- **More than 10 staff** use the app daily across warehouse, bookings, tech, delivery, and management.
- **Law 3 (Nothing is deleted):** Old or obsolete test accounts must be **deactivated** (`is_active = false`), never dropped from the database.
- **Law 6 (Money Blindness):** Floor roles (`Warehouse`, `Technician`, `Driver`) must be assigned strictly money-blind roles, with DOM/payload money masking enforced in Postgres RLS.
- **MFA Enforcement (T1-17 / 0267):** Money-viewing roles (`Owner`, `Admin`, `Manager`, `Coordinator`, `Accounts`) must enroll in two-step verification; when the owner arms enforcement, AAL2 is required for money operations. Verify the armed state and step-up behavior; never disable enforcement to provision accounts.
- **4-Digit Quick PIN (T1-15):** Every staff member configures a personal 4-digit PIN for rapid user switching on shared warehouse and front-desk devices.

---

## 2. Staff Roster & Role Mapping Specification

The production roster must map every operational seat to one of the canonical system roles:

| Staff Role | System Role Name | Money Visibility | Storage / KYC Review | Multi-Factor Authentication | Typical Responsibility |
|---|---|---|---|---|---|
| **Executive** | `Owner` | **Full Access** | Full View | **Required (AAL2)** | Final authority, financial approvals, settings |
| **System Admin** | `Admin` | **Full Access** | Full View | **Required (AAL2)** | Account provisioning, role assignments, audit |
| **Ops Manager** | `Manager` | **Full Access** | Full View | **Required (AAL2)** | Extensions, cash decisions, rate overrides |
| **Finance Operator** | `Accounts` | **Full Access** | Denied | **Required (AAL2)** | Invoices, payment reconciliation, VAT ledgers |
| **Booking Desk** | `Coordinator` | Booking money + client balance/deposit only; no purchase cost, ROI, P&L or payout rates | Per authorized KYC scope | **AAL2 when enforcement is armed** | Customer intake, schedule holds, bookings |
| **Warehouse Lead** | `Warehouse` | **Money-Blind** | Denied | Optional (AAL1) | Prep, pack equipment, scan barcodes |
| **Bench Tech** | `Technician` | **Money-Blind** | Denied | Optional (AAL1) | Maintenance, check-in tests, repair jobs |
| **Delivery Driver** | `Driver` | **Money-Blind** | Denied | Optional (AAL1) | Transport runs, delivery handovers |

---

## 3. Account Provisioning Procedure (Operator Steps)

Use the owner-authorized **Settings ▸ People & Access** workflow. If the deployed application cannot complete a step, stop and obtain a separately reviewed, exact-account operator procedure; do not improvise direct SQL or bypass permission checks.

### Step 1: Confirm roster and invite
1. Owner approves the actual staff roster, unique identity, exact branch and least-privilege role for each account. Do not guess a branch or promote a role to work around a failed login.
2. Use the authorized account invitation path. Staff set their own credentials. Never put passwords, PINs, tokens or customer/staff PII in GitHub evidence.
3. Verify the account identity and the intended role/branch before activation.

### Step 2: Verify role binding
Compare the displayed account ID, role, branch and status to the approved roster. Confirm Coordinator booking-level money scope and restricted reports; confirm floor roles cannot receive amounts in API responses or UI. Use audited application actions rather than ad hoc SQL upserts.

### Step 3: Deactivate individually approved obsolete accounts
Never delete rows (Law 3). Match each proposed deactivation against the approved roster and exact immutable account ID, verify that it is not the active owner or an active staff seat, and use the authorized audited application action. Never use wildcard email matching, bulk deactivation, or a guessed identity. Stop if the UI cannot safely perform the action.

### Step 4: First Sign-In & 4-Digit PIN Configuration (On Staff Device)
1. Staff member logs into `app.babinrentals.com` on their dedicated device.
2. Money-role staff (including Coordinator) enroll in TOTP and complete the AAL2 step-up when enforcement is armed; do not share MFA secrets or disable enforcement.
3. The staff member opens their user profile and sets their personal 4-digit PIN for floor switching.

---

## 4. Verification & Acceptance Checklist
- [ ] Every staff member on the roster has completed at least one successful sign-in.
- [ ] Role list in `public.users` exactly matches Babin's official staffing roster.
- [ ] Money-blind roles verified to see zero financial figures on live screens.
- [ ] Coordinator has only authorized booking money and client balances; excluded financial fields remain inaccessible.
- [ ] All five money roles enrolled in MFA; owner-armed AAL2 enforcement tested without weakening it.
- [ ] Individually reviewed obsolete test accounts deactivated through audited actions (`is_active = false`); active staff and owner unaffected.
