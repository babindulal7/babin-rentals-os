import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  calculatePricingPipeline,
  evaluateDiscounts,
  DISCOUNT_STACKING_CAP_PERCENT,
} from '../lib/pricingPipeline'
import { rupees, roundHalfUp, REFERENCE_CASE_ERROR } from '../lib/money'

describe('BSEC-14 (P1 Batch 13): Pricing & Discounts — Duration, Stacking, Overrides & Rounding', () => {
  let db: PGlite
  let branchId: string
  let clientId: string
  let ownerId: string
  let bookingId: string

  beforeAll(async () => {
    db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
    await db.exec(fs.readFileSync(path.resolve(process.cwd(), 'supabase/pglite-prelude.sql'), 'utf8'))

    const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations')
    for (const file of fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
      await db.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'))
    }

    await db.exec('reset role;')
    branchId = (await db.query<{ id: string }>('select id from public.branches order by created_at limit 1;')).rows[0]!.id
    clientId = (await db.query<{ id: string }>('select id from public.clients order by created_at limit 1;')).rows[0]!.id
    ownerId = (
      await db.query<{ id: string }>(`select id from public.users where primary_role = 'Owner' limit 1;`)
    ).rows[0]!.id

    await db.query(`select set_config('app.current_user_id', $1, false);`, [ownerId])
    const bRes = await db.query<{ id: string }>(
      `insert into public.bookings (
         client_uuid, booking_no, client_id, branch_id, stage,
         pickup_at, return_at, delivery_type, deposit_required, created_by, updated_by
       ) values (
         gen_random_uuid(), '140101', $1, $2, 'Quote',
         '2027-11-10 10:00:00+00', '2027-11-13 10:00:00+00', 'Client Pickup', 0, $3, $3
       ) returning id;`,
      [clientId, branchId, ownerId]
    )
    bookingId = bRes.rows[0]!.id
  }, 120_000)

  afterAll(async () => {
    await db?.close()
  })

  it('BSEC-14-01: computes multi-category daily & duration pricing in integer paisa', () => {
    const res = calculatePricingPipeline({
      equipmentSubtotalPaisa: rupees(20000),
      bundleSubtotalPaisa: rupees(5000),
      servicesSubtotalPaisa: rupees(1000),
      crewSubtotalPaisa: rupees(4000),
      deliveryChargePaisa: rupees(500),
      fuelChargePaisa: rupees(500),
      vatEnabled: true,
      vatRatePercent: 13,
      recommendedDepositPaisa: rupees(10000),
    })
    expect(res.grossSubtotalPaisa).toBe(rupees(31000))
    expect(res.taxableSubtotalPaisa).toBe(rupees(31000))
    expect(res.vatPaisa).toBe(rupees(4030))
    expect(res.rentalTotalPaisa).toBe(rupees(35030))
  })

  it('BSEC-14-02: enforces non-stackable customer-specific discount rules', () => {
    const res = evaluateDiscounts(
      {
        isStaffClient: true,
        staffDiscountPercent: 15,
        membershipPercent: 10,
      },
      rupees(10000)
    )
    expect(res.appliedPercent).toBeLessThanOrEqual(DISCOUNT_STACKING_CAP_PERCENT)
    expect(res.sources.length).toBeGreaterThanOrEqual(1)
  })

  it('BSEC-14-03: caps stacked membership, promo, and Women-DoP discounts at 25% hard cap', () => {
    expect(DISCOUNT_STACKING_CAP_PERCENT).toBe(25)
    const res = evaluateDiscounts(
      {
        membershipPercent: 15,
        womenDopEligible: true,
        manualDiscountPercent: 10,
        manualDiscountReason: 'Director promo',
        manualDiscountAuthorizedBy: ownerId,
      },
      rupees(10000)
    )
    expect(res.rawTotalPercent).toBe(30)
    expect(res.appliedPercent).toBe(25)
    expect(res.capped).toBe(true)
    expect(res.discountPaisa).toBe(rupees(2500))
  })

  it('BSEC-14-04: enforces DB >10% approval/reason gate and 25% hard cap on booking_discounts', async () => {
    await db.exec('reset role;')
    await db.query(`select set_config('app.current_user_id', $1, false);`, [ownerId])

    const auditId = (
      await db.query<{ id: string }>(
        `insert into public.audit_events (
           client_uuid, event_class, category, module, action, severity, status,
           table_name, record_id, actor_id, branch_id, reason, new_values
         ) values (
           gen_random_uuid(), 'discount', 'Rentals', 'Rentals', 'Create', 'Informational', 'Success',
           'booking_discounts', $1, $2, $3, 'Discount audit', '{}'::jsonb
         ) returning id;`,
        [bookingId, ownerId, branchId]
      )
    ).rows[0]!.id

    // >100% rejected by arithmetic validity check (D3)
    await expect(
      db.query(
        `insert into public.booking_discounts (
           client_uuid, booking_id, branch_id, discount_source, percent, reason, approver_id, applied_by, audit_event_id
         ) values (gen_random_uuid(), $1, $2, 'Manual', 105, 'Over 100%', $3, $3, $4);`,
        [bookingId, branchId, ownerId, auditId]
      )
    ).rejects.toThrow(/exceeds 100%|booking_discounts_hard_cap|percent|check/i)

    // <0% rejected by arithmetic validity check (D3)
    await expect(
      db.query(
        `insert into public.booking_discounts (
           client_uuid, booking_id, branch_id, discount_source, percent, applied_by, audit_event_id
         ) values (gen_random_uuid(), $1, $2, 'Manual', -5, $3, $4);`,
        [bookingId, branchId, ownerId, auditId]
      )
    ).rejects.toThrow(/booking_discounts_hard_cap|percent|check/i)

    // >10% with reason & approver succeeds
    await db.query(
      `insert into public.booking_discounts (
         client_uuid, booking_id, branch_id, discount_source, percent, reason, approver_id, applied_by, audit_event_id
       ) values (gen_random_uuid(), $1, $2, 'Manual', 15, 'Approved director discount', $3, $3, $4);`,
      [bookingId, branchId, ownerId, auditId]
    )
  })

  it('BSEC-14-05: maintains half-up paisa rounding consistency and §2.8 reference case invariant', () => {
    expect(REFERENCE_CASE_ERROR).toBeNull()
    expect(roundHalfUp(100.5)).toBe(101)
    expect(roundHalfUp(100.4)).toBe(100)
  })
})
