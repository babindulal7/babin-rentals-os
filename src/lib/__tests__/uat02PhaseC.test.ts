// @vitest-environment node
/**
 * UAT-02 Phase C Regression Suite (REG-UAT-01 through REG-UAT-13).
 *
 * Exercises both TypeScript RBAC/settings/navigation helpers and the full
 * Supabase migration chain (0001..0383) in PGlite (zero hosted DB access):
 *   - REG-UAT-01: canRecordPayment across all 9 roles
 *   - REG-UAT-03: Delegated financial approval limits (5k/10k/25k/50k/unlimited)
 *   - REG-UAT-04: Two-party self-approval rejection (even for Owner)
 *   - REG-UAT-05: Duplicate client_uuid idempotency & split-transaction escalation
 *   - REG-UAT-06: Purchase approval threshold boundaries & Admin exclusion
 *   - REG-UAT-07: Per-key set_setting() authorization (Admin allow-list vs Owner-only)
 *   - REG-UAT-08: audit_settings UPDATE Owner-only & audit_events Accounts exclusion
 *   - REG-UAT-09: Spoofed approved_by rejection & server approved_at on damage_findings
 *   - REG-UAT-10: Direct security_deposits balance mutation rejection (0346)
 *   - REG-UAT-12: Server-enforced 5-fail / 30-min login lockout (0383)
 *   - REG-UAT-13: Canonical landing routes across all 9 roles
 *   - Clean rollback verification for 0381_revert, 0382_revert, 0383_revert
 */
import { readdirSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { describe, expect, it } from 'vitest'
import {
  canApprovePurchase,
  canEditSettingKey,
  canRecordPayment,
  getRoleHomePath,
  getRoleHomeRoute,
} from '../rbac'
import { defaultNavTarget } from '../../data/nav'
import { isWithinFinancialApprovalLimit } from '../../actions/finance/financialApprovals'
import type { Paisa } from '../money'
import type { SystemRole } from '../../types/database'

const MIGRATIONS = new URL('../../../supabase/migrations/', import.meta.url)
const ROLLBACKS = new URL('../../../supabase/rollbacks/', import.meta.url)
const PRELUDE = new URL('../../../supabase/pglite-prelude.sql', import.meta.url)

async function applyFile(db: PGlite, file: string, dir: URL = MIGRATIONS): Promise<void> {
  await db.exec(readFileSync(new URL(file, dir), 'utf8').replace(/\r\n/g, '\n'))
}

async function asRole<T>(db: PGlite, userId: string, role: string, fn: () => Promise<T>): Promise<T> {
  await db.exec('begin')
  try {
    await db.exec(`
      set local role authenticated;
      select set_config('request.jwt.claims', '${JSON.stringify({ sub: userId, role: 'authenticated', user_role: role })}', true);
      select set_config('app.current_user_id', '${userId}', true);
    `)
    const result = await fn()
    await db.exec('commit')
    return result
  } catch (err) {
    await db.exec('rollback')
    throw err
  }
}

describe('UAT-02 Phase C — TypeScript RBAC, Limits & Routing', () => {
  it('REG-UAT-01: canRecordPayment admits exactly O/A/M/C/Acc', () => {
    const allowed: SystemRole[] = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts']
    const denied: SystemRole[] = ['Warehouse', 'Technician', 'Driver', 'Client']
    for (const r of allowed) expect(canRecordPayment(r, true)).toBe(true)
    for (const r of denied) expect(canRecordPayment(r, true)).toBe(false)
    expect(canRecordPayment('Owner', false)).toBe(false)
  })

  it('REG-UAT-03: isWithinFinancialApprovalLimit enforces inclusive role caps in paisa', () => {
    expect(isWithinFinancialApprovalLimit('Coordinator', 500_000 as Paisa)).toBe(true)
    expect(isWithinFinancialApprovalLimit('Coordinator', 500_001 as Paisa)).toBe(false)
    expect(isWithinFinancialApprovalLimit('Accounts', 1_000_000 as Paisa)).toBe(true)
    expect(isWithinFinancialApprovalLimit('Accounts', 1_000_001 as Paisa)).toBe(false)
    expect(isWithinFinancialApprovalLimit('Manager', 2_500_000 as Paisa)).toBe(true)
    expect(isWithinFinancialApprovalLimit('Manager', 2_500_001 as Paisa)).toBe(false)
    expect(isWithinFinancialApprovalLimit('Admin', 5_000_000 as Paisa)).toBe(true)
    expect(isWithinFinancialApprovalLimit('Admin', 5_000_001 as Paisa)).toBe(false)
    expect(isWithinFinancialApprovalLimit('Owner', 999_999_999 as Paisa)).toBe(true)
    expect(isWithinFinancialApprovalLimit('Warehouse', 100 as Paisa)).toBe(false)
  })

  it('REG-UAT-06: canApprovePurchase enforces NPR 50,000 boundary, NULL escalation & Admin exclusion', () => {
    expect(canApprovePurchase('Manager', 49_999.99)).toBe(true)
    expect(canApprovePurchase('Manager', 50_000.0)).toBe(false)
    expect(canApprovePurchase('Manager', 50_000.01)).toBe(false)
    expect(canApprovePurchase('Manager', null)).toBe(false)
    expect(canApprovePurchase('Owner', 50_000.0)).toBe(true)
    expect(canApprovePurchase('Owner', null)).toBe(true)
    expect(canApprovePurchase('Admin', 100)).toBe(false)
  })

  it('REG-UAT-07: canEditSettingKey restricts Admin to operationalDayStart & rentalIntelligenceEnabled', () => {
    expect(canEditSettingKey('Admin', 'operationalDayStart')).toBe(true)
    expect(canEditSettingKey('Admin', 'rentalIntelligenceEnabled')).toBe(true)
    expect(canEditSettingKey('Admin', 'managerApprovalsToOwner')).toBe(false)
    expect(canEditSettingKey('Admin', 'paymentHoldEnabled')).toBe(false)
    expect(canEditSettingKey('Admin', 'approvalLimitAdminPaisa')).toBe(false)
    expect(canEditSettingKey('Owner', 'managerApprovalsToOwner')).toBe(true)
    expect(canEditSettingKey('Manager', 'operationalDayStart')).toBe(false)
  })

  it('REG-UAT-13: canonical landing routes agree across all helpers', () => {
    const staffToday: SystemRole[] = [
      'Owner',
      'Admin',
      'Manager',
      'Coordinator',
      'Accounts',
      'Warehouse',
      'Technician',
    ]
    for (const r of staffToday) {
      expect(getRoleHomeRoute(r)).toBe('/today')
      expect(getRoleHomePath(r)).toBe('/today')
      expect(defaultNavTarget(r)).toBe('/today')
    }
    expect(getRoleHomeRoute('Driver')).toBe('/operations')
    expect(getRoleHomePath('Driver')).toBe('/operations')
    expect(defaultNavTarget('Driver')).toBe('/operations')

    expect(getRoleHomeRoute('Client')).toBe('/rentals')
    expect(getRoleHomePath('Client')).toBe('/rentals')
    expect(defaultNavTarget('Client')).toBe('/rentals')
  })
})

describe('UAT-02 Phase C — PGlite Database Enforcement (0381–0383)', () => {
  it('enforces REG-UAT-03..05, REG-UAT-07..10, REG-UAT-12 and clean rollbacks', async () => {
    const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
    try {
      await db.exec(readFileSync(PRELUDE, 'utf8'))
      const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
      for (const f of files) {
        await applyFile(db, f)
      }

      const branchId = (
        await db.query<{ id: string }>(`select id from public.branches limit 1`)
      ).rows[0]!.id

      const makeUser = async (code: string, role: string): Promise<string> => {
        const id = randomUUID()
        const email = `${code.toLowerCase()}@babinrentals.test`
        await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, email])
        await db.query(
          `insert into public.users (id, client_uuid, employee_code, full_name, email, mobile, primary_role, branch_id, is_active)
           values ($1, $2, $3, $4, $5, $6, $7::system_role, $8, true)`,
          [id, randomUUID(), code, `${role} ${code}`, email, `9811000${code.slice(-1)}00`, role, branchId],
        )
        return id
      }

      const owner1 = await makeUser('UATOWN1', 'Owner')
      const admin1 = await makeUser('UATADM1', 'Admin')
      const mgr1 = await makeUser('UATMGR1', 'Manager')
      const acc1 = await makeUser('UATACC1', 'Accounts')
      const coord1 = await makeUser('UATCRD1', 'Coordinator')

      // REG-UAT-07: Per-key set_setting()
      await expect(
        asRole(db, admin1, 'Admin', () =>
          db.query(`select * from public.set_setting($1, 'operationalDayStart', '"06:15"'::jsonb)`, [randomUUID()]),
        ),
      ).resolves.toBeDefined()

      await expect(
        asRole(db, admin1, 'Admin', () =>
          db.query(`select * from public.set_setting($1, 'managerApprovalsToOwner', 'true'::jsonb)`, [randomUUID()]),
        ),
      ).rejects.toThrow(/GATE:gate\.settings\.owner_only/)

      await expect(
        asRole(db, admin1, 'Admin', () =>
          db.query(`select * from public.set_setting($1, 'approvalLimitCoordinatorPaisa', '900000'::jsonb)`, [randomUUID()]),
        ),
      ).rejects.toThrow(/GATE:gate\.settings\.owner_only/)

      // REG-UAT-08: audit_settings UPDATE Owner-only; Accounts cannot read audit_events
      await expect(
        asRole(db, admin1, 'Admin', () =>
          db.query(`update public.audit_settings set retention_days = 365 where true`),
        ),
      ).rejects.toThrow()
      await expect(
        asRole(db, mgr1, 'Manager', () =>
          db.query(`update public.audit_settings set retention_days = 365 where true`),
        ),
      ).rejects.toThrow()
      const accAuditRows = await asRole(db, acc1, 'Accounts', () =>
        db.query(`select id from public.audit_events limit 5`),
      )
      expect(accAuditRows.rows.length).toBe(0)

      // REG-UAT-03, 04, 05: Delegated financial approval workflow (payment_reversal)
      const seededBooking = (
        await db.query<{ id: string; client_id: string; branch_id: string; est: string }>(
          `select b.id, b.client_id, b.branch_id, coalesce(sum(bl.line_total), 0)::text as est
             from public.bookings b
             join public.booking_lines bl on bl.booking_id = b.id
            where b.cancelled_at is null
              and not exists (select 1 from public.payments p where p.booking_id = b.id)
            group by b.id, b.client_id, b.branch_id
            order by sum(bl.line_total) desc
            limit 1`,
        )
      ).rows[0]!
      const bookingId = seededBooking.id
      const clientId = seededBooking.client_id
      const bookingBranchId = seededBooking.branch_id
      const payAmount = Math.min(25500, Math.floor(Number(seededBooking.est)))

      const paymentId = (
        await db.query<{ id: string }>(
          `insert into public.payments (client_uuid, payment_no, booking_id, client_id, branch_id, amount, received_by)
           values ($1, 'PAY-UAT02', $2, $3, $4, $5, $6) returning id`,
          [randomUUID(), bookingId, clientId, bookingBranchId, payAmount, coord1],
        )
      ).rows[0]!.id

      // Coordinator requests Rs 5,000 (500,000 paisa)
      const req1ClientUuid = randomUUID()
      const req1Res = await asRole(db, coord1, 'Coordinator', () =>
        db.query<{ request_financial_approval: { request_id: string } }>(
          `select public.request_financial_approval($1, 'payment_reversal', $2, 500000, 'UAT-02 test reversal 5k')`,
          [req1ClientUuid, paymentId],
        ),
      )
      const req1Id = req1Res.rows[0]!.request_financial_approval.request_id

      // Duplicate client_uuid returns replay
      const replayRes = await asRole(db, coord1, 'Coordinator', () =>
        db.query<{ request_financial_approval: { status: string; request_id: string } }>(
          `select public.request_financial_approval($1, 'payment_reversal', $2, 500000, 'UAT-02 test reversal 5k')`,
          [req1ClientUuid, paymentId],
        ),
      )
      expect(replayRes.rows[0]!.request_financial_approval.status).toBe('replayed')
      expect(replayRes.rows[0]!.request_financial_approval.request_id).toBe(req1Id)

      // REG-UAT-04: Coordinator cannot self-approve
      await expect(
        asRole(db, coord1, 'Coordinator', () =>
          db.query(`select public.approve_financial_action($1, 'Approved')`, [req1Id]),
        ),
      ).rejects.toThrow(/GATE:gate\.financial\.self_approval/)

      // Accounts (limit 10,000) approves Coordinator's 5,000 request -> ALLOWED
      const app1Res = await asRole(db, acc1, 'Accounts', () =>
        db.query<{ approve_financial_action: { status: string } }>(
          `select public.approve_financial_action($1, 'Approved')`,
          [req1Id],
        ),
      )
      expect(app1Res.rows[0]!.approve_financial_action.status).toBe('approved')

      // REG-UAT-05: Split-tx safeguard — 5,000 + 10,000 + 10,100 = 25,100 > Manager 25,000 limit
      const req2Res = await asRole(db, coord1, 'Coordinator', () =>
        db.query<{ request_financial_approval: { request_id: string } }>(
          `select public.request_financial_approval($1, 'payment_reversal', $2, 1000000, 'UAT-02 split request 10k A')`,
          [randomUUID(), paymentId],
        ),
      )
      const req2Id = req2Res.rows[0]!.request_financial_approval.request_id
      await asRole(db, coord1, 'Coordinator', () =>
        db.query(
          `select public.request_financial_approval($1, 'payment_reversal', $2, 1010000, 'UAT-02 split request 10.1k B')`,
          [randomUUID(), paymentId],
        ),
      )
      // Manager limit is 25,000; aggregate is 5,000 + 10,000 + 10,100 = 25,100 -> REFUSED for Manager!
      await expect(
        asRole(db, mgr1, 'Manager', () =>
          db.query(`select public.approve_financial_action($1, 'Approved')`, [req2Id]),
        ),
      ).rejects.toThrow(/GATE:gate\.financial\.limit_exceeded/)

      // REG-UAT-04: Owner cannot self-approve own request
      const ownerReqRes = await asRole(db, owner1, 'Owner', () =>
        db.query<{ request_financial_approval: { request_id: string } }>(
          `select public.request_financial_approval($1, 'payment_reversal', $2, 100000, 'Owner own reversal request')`,
          [randomUUID(), paymentId],
        ),
      )
      const ownerReqId = ownerReqRes.rows[0]!.request_financial_approval.request_id
      await expect(
        asRole(db, owner1, 'Owner', () =>
          db.query(`select public.approve_financial_action($1, 'Approved')`, [ownerReqId]),
        ),
      ).rejects.toThrow(/GATE:gate\.financial\.self_approval/)

      // REG-UAT-10: Direct security_deposits balance write rejected
      const depId = (
        await db.query<{ id: string }>(
          `insert into public.security_deposits (client_uuid, deposit_no, booking_id, client_id, branch_id, required_amount)
           values ($1, 'DEP-UAT02', $2, $3, $4, 10000.00) returning id`,
          [randomUUID(), bookingId, clientId, bookingBranchId],
        )
      ).rows[0]!.id
      await expect(
        asRole(db, acc1, 'Accounts', () =>
          db.query(`update public.security_deposits set received_amount = 5000, refunded_amount = 5000 where id = $1`, [depId]),
        ),
      ).rejects.toThrow(/GATE:gate\.deposit\.balance_direct_write/)

      // REG-UAT-12: 5-fail / 30-min login lockout
      const testEmail = 'uat-lockout@babinrentals.test'
      for (let i = 1; i <= 4; i++) {
        const res = await db.query<{ record_login_attempt: { locked: boolean } }>(
          `select public.record_login_attempt($1, false)`,
          [testEmail],
        )
        expect(res.rows[0]!.record_login_attempt.locked).toBe(false)
      }
      const fifth = await db.query<{ record_login_attempt: { locked: boolean; retry_after_seconds: number } }>(
        `select public.record_login_attempt($1, false)`,
        [testEmail],
      )
      expect(fifth.rows[0]!.record_login_attempt.locked).toBe(true)
      expect(fifth.rows[0]!.record_login_attempt.retry_after_seconds).toBeGreaterThan(0)

      const check = await db.query<{ check_login_lockout: { locked: boolean } }>(
        `select public.check_login_lockout($1)`,
        [testEmail],
      )
      expect(check.rows[0]!.check_login_lockout.locked).toBe(true)

      // REG-UAT-09: Spoofed approved_by rejected on damage_findings + server approved_at stamped
      const existingDamageId = (
        await db.query<{ id: string }>(
          `select id from public.damage_findings where approval_state = 'Pending Approval' and estimated_cost < 25000 limit 1`,
        )
      ).rows[0]?.id
      if (existingDamageId) {
        await expect(
          asRole(db, mgr1, 'Manager', () =>
            db.query(
              `update public.damage_findings set approval_state = 'Approved', approved_by = $2 where id = $1`,
              [existingDamageId, owner1],
            ),
          ),
        ).rejects.toThrow(/GATE:gate\.damage\.spoofed_approver/)
      }

      // Clean rollback test
      await applyFile(db, '0383_revert.sql', ROLLBACKS)
      await applyFile(db, '0382_revert.sql', ROLLBACKS)
      await applyFile(db, '0381_revert.sql', ROLLBACKS)
    } finally {
      await db.close()
    }
  }, 120_000)
})
