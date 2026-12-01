import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { calculatePricingPipeline } from '../lib/pricingPipeline'
import { rupees } from '../lib/money'

describe('BSEC-15 (P1 Batch 10): VAT, TDS, Invoice Uniqueness, Credit Notes & Accountant Reconciliation', () => {
  let db: PGlite
  let branchId: string
  let clientId: string
  let ownerId: string
  let warehouseId: string
  let bookingId: string

  async function setActor(userId: string | null) {
    await db.exec('reset role;')
    if (!userId) {
      await db.exec(`
        select set_config('app.current_user_id', '', false),
               set_config('request.jwt.claim.sub', '', false),
               set_config('request.jwt.claim.role', 'anon', false),
               set_config('request.jwt.claims', '{}', false);
        set role anon;
      `)
      return
    }
    const claims = JSON.stringify({ sub: userId, role: 'authenticated', aal: 'aal1' })
    await db.query(
      `select set_config('app.current_user_id', $1, false),
              set_config('request.jwt.claim.sub', $1, false),
              set_config('request.jwt.claim.role', 'authenticated', false),
              set_config('request.jwt.claims', $2, false);`,
      [userId, claims]
    )
    await db.exec('set role authenticated;')
  }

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

    warehouseId = 'f0000000-0000-4000-8000-000000001501'
    await db.query(
      `insert into auth.users (id, email) values ($1, 'bsec15-wh@babinrentals.test') on conflict (id) do nothing;`,
      [warehouseId]
    )
    await db.query(
      `insert into public.users (id, client_uuid, full_name, email, employee_code, mobile, branch_id, primary_role, is_active)
       values ($1, gen_random_uuid(), 'BSEC15 WH', 'bsec15-wh@babinrentals.test', 'EMP-B15-WH', '+977-9800001501', $2, 'Warehouse', true)
       on conflict (id) do update set primary_role = 'Warehouse', is_active = true;`,
      [warehouseId, branchId]
    )

    await db.query(`select set_config('app.current_user_id', $1, false);`, [ownerId])
    const bRes = await db.query<{ id: string }>(
      `insert into public.bookings (
         client_uuid, booking_no, client_id, branch_id, stage,
         pickup_at, return_at, delivery_type, deposit_required, vat_rate, created_by, updated_by
       ) values (
         gen_random_uuid(), '150101', $1, $2, 'Booked',
         '2027-10-01 10:00:00+00', '2027-10-04 10:00:00+00', 'Client Pickup', 50000, 0.13, $3, $3
       ) returning id;`,
      [clientId, branchId, ownerId]
    )
    bookingId = bRes.rows[0]!.id
  }, 120_000)

  afterAll(async () => {
    await db?.close()
  })

  it('BSEC-15-01: computes configured 13% VAT and 0% VAT-exempt totals in integer paisa', () => {
    const withVat = calculatePricingPipeline({
      equipmentSubtotalPaisa: rupees(30000),
      bundleSubtotalPaisa: rupees(0),
      servicesSubtotalPaisa: rupees(0),
      crewSubtotalPaisa: rupees(0),
      deliveryChargePaisa: rupees(0),
      fuelChargePaisa: rupees(0),
      vatEnabled: true,
      vatRatePercent: 13,
      recommendedDepositPaisa: rupees(5000),
    })
    expect(withVat.taxableSubtotalPaisa).toBe(rupees(30000))
    expect(withVat.vatPaisa).toBe(rupees(3900))
    expect(withVat.rentalTotalPaisa).toBe(rupees(33900))

    const noVat = calculatePricingPipeline({
      equipmentSubtotalPaisa: rupees(30000),
      bundleSubtotalPaisa: rupees(0),
      servicesSubtotalPaisa: rupees(0),
      crewSubtotalPaisa: rupees(0),
      deliveryChargePaisa: rupees(0),
      fuelChargePaisa: rupees(0),
      vatEnabled: false,
      vatRatePercent: 13,
      recommendedDepositPaisa: rupees(5000),
    })
    expect(noVat.vatPaisa).toBe(0)
    expect(noVat.rentalTotalPaisa).toBe(rupees(30000))
  })

  it('BSEC-15-02: enforces crew TDS bounds (0-100%) and masks TDS fields from money-blind roles', async () => {
    await db.exec('reset role;')
    await db.query(`select set_config('app.current_user_id', $1, false);`, [ownerId])

    // A draft may be unassigned: populate an exact synthetic row rather than
    // relying on optional seed crew or allowing an empty result to pass.
    const fixture = await db.query<{ id: string }>(
      `insert into public.crew_bookings (
         client_uuid, crew_booking_no, booking_id, position, day_rate, days,
         start_date, end_date, tds_rate_percent, tds_amount, net_payout, created_by
       ) values (
         gen_random_uuid(), 'CB-2027-9501', $1, 'Test crew', 10000, 1,
         '2027-10-01', '2027-10-01', 10, 1000, 9000, $2
       ) returning id;`,
      [bookingId, ownerId]
    )
    expect(fixture.rows).toHaveLength(1)
    const crewBookingId = fixture.rows[0]!.id

    for (const invalidRate of [-1, 120]) {
      await expect(
        db.query(
          `update public.crew_bookings set tds_rate_percent = $1 where id = $2;`,
          [invalidRate, crewBookingId]
        )
      ).rejects.toThrow(/tds_rate_percent/i)
    }

    // Prove the positive control is visible and contains real, non-zero
    // synthetic values before checking the same row under Warehouse.
    await setActor(ownerId)
    const ownerView = await db.query<{ tds_rate_percent: string | number; tds_amount: string | number; net_payout: string | number }>(
      `select tds_rate_percent, tds_amount, net_payout from public.crew_bookings_v where id = $1;`,
      [crewBookingId]
    )
    expect(ownerView.rows).toHaveLength(1)
    expect(Number(ownerView.rows[0]!.tds_rate_percent)).toBe(10)
    expect(Number(ownerView.rows[0]!.tds_amount)).toBe(1000)
    expect(Number(ownerView.rows[0]!.net_payout)).toBe(9000)

    await setActor(warehouseId)
    const viewCheck = await db.query<{ tds_rate_percent: number | null; tds_amount: number | null; net_payout: number | null }>(
      `select tds_rate_percent, tds_amount, net_payout from public.crew_bookings_v where id = $1;`,
      [crewBookingId]
    )
    expect(viewCheck.rows).toEqual([{ tds_rate_percent: null, tds_amount: null, net_payout: null }])
  })

  it('BSEC-15-03: rejects duplicate invoice numbers and issues monotonic sequence numbers', async () => {
    await db.exec('reset role;')
    await db.query(`select set_config('app.current_user_id', $1, false);`, [ownerId])

    const invNo1 = (await db.query<{ no: string }>(`select public.next_document_number('invoice') as no;`)).rows[0]!.no
    const invNo2 = (await db.query<{ no: string }>(`select public.next_document_number('invoice') as no;`)).rows[0]!.no
    expect(invNo1).toMatch(/^INV-\d+$/)
    expect(invNo2).toMatch(/^INV-\d+$/)
    expect(Number(invNo2.slice(4))).toBe(Number(invNo1.slice(4)) + 1)

    await db.query(
      `insert into public.invoices (
         client_uuid, invoice_no, booking_id, client_id, branch_id,
         status, issue_date, due_date, subtotal, discount_amount, taxable_amount, vat_rate, vat_amount, total_amount, created_by, updated_by
       ) values (
         gen_random_uuid(), $1, $2, $3, $4,
         'Sent', current_date, current_date + 7, 10000, 0, 10000, 0.13, 1300, 11300, $5, $5
       );`,
      [invNo1, bookingId, clientId, branchId, ownerId]
    )

    // Duplicate invoice_no rejected
    await expect(
      db.query(
        `insert into public.invoices (
           client_uuid, invoice_no, booking_id, client_id, branch_id,
           status, issue_date, due_date, subtotal, discount_amount, taxable_amount, vat_rate, vat_amount, total_amount, created_by, updated_by
         ) values (
           gen_random_uuid(), $1, $2, $3, $4,
           'Sent', current_date, current_date + 7, 10000, 0, 10000, 0.13, 1300, 11300, $5, $5
         );`,
        [invNo1, bookingId, clientId, branchId, ownerId]
      )
    ).rejects.toThrow(/unique|invoice_no/i)
  })

  it('BSEC-15-04: enforces credit_notes constraints (positive amount, >=10 char reason, unique number) and Law 4', async () => {
    await db.exec('reset role;')
    const invId = (await db.query<{ id: string }>(`select id from public.invoices where booking_id = $1 limit 1;`, [bookingId]))
      .rows[0]!.id

    await expect(
      db.query(
        `insert into public.credit_notes (client_uuid, credit_note_no, invoice_id, amount, reason, created_by)
         values (gen_random_uuid(), 'CN-2027-0001', $1, 0, 'Valid long reason text', $2);`,
        [invId, ownerId]
      )
    ).rejects.toThrow(/credit_notes_amount_positive/i)

    await expect(
      db.query(
        `insert into public.credit_notes (client_uuid, credit_note_no, invoice_id, amount, reason, created_by)
         values (gen_random_uuid(), 'CN-2027-0002', $1, 5000, 'short', $2);`,
        [invId, ownerId]
      )
    ).rejects.toThrow(/credit_notes_reason_length/i)

    // Positive control and exact uniqueness assertion: prove a valid credit
    // note persists and a duplicate reference cannot create another record.
    const noteNo = (await db.query<{ no: string }>(
      "select public.next_document_number('credit_note') as no;"
    )).rows[0]!.no
    const insertNote = () => db.query(
      `insert into public.credit_notes (client_uuid, credit_note_no, invoice_id, amount, reason, created_by)
       values (gen_random_uuid(), $1, $2, 500, 'Synthetic valid correction', $3);`,
      [noteNo, invId, ownerId]
    )
    await insertNote()
    await expect(insertNote()).rejects.toThrow(/credit_note_no|unique/i)
    const persisted = await db.query<{ amount: string | number; invoice_id: string; created_by: string }>(
      'select amount, invoice_id, created_by from public.credit_notes where credit_note_no = $1;',
      [noteNo]
    )
    expect(persisted.rows).toHaveLength(1)
    expect(Number(persisted.rows[0]!.amount)).toBe(500)
    expect(persisted.rows[0]!.invoice_id).toBe(invId)
    expect(persisted.rows[0]!.created_by).toBe(ownerId)
  })

  it('BSEC-15-05: reconciles invoice totals against payments minus reversals and excludes deposits', async () => {
    await setActor(ownerId)
    await db.exec('reset role;')

    // Independent, priced booking with no reliance on earlier test cases.
    const booking = await db.query<{ id: string }>(
      `insert into public.bookings (
         client_uuid, booking_no, client_id, branch_id, stage, pickup_at, return_at,
         delivery_type, deposit_required, vat_rate, created_by, updated_by
       ) values (gen_random_uuid(), '150105', $1, $2, 'Quote',
         '2027-10-10 10:00:00+00', '2027-10-11 10:00:00+00',
         'Client Pickup', 0, 0.13, $3, $3) returning id;`,
      [clientId, branchId, ownerId]
    )
    const id = booking.rows[0]!.id
    const product = await db.query<{ id: string }>('select id from public.products order by created_at limit 1;')
    expect(product.rows).toHaveLength(1)
    await db.query(
      `insert into public.booking_lines (
         client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by
       ) values (gen_random_uuid(), $1, 'Equipment', $2, 'Reconciliation test item', 1, 1, 10000, $3);`,
      [id, product.rows[0]!.id, ownerId]
    )
    await db.query(
      `select public.create_invoice(jsonb_build_object('client_uuid', gen_random_uuid(),
        'created_by', $2::uuid, 'booking_id', $1::uuid, 'booking_no', '150105', 'vat_rate', 0.13));`,
      [id, ownerId]
    )
    const invoices = await db.query<{ id: string }>(
      'select id from public.invoices where booking_id = $1;', [id]
    )
    expect(invoices.rows).toHaveLength(1)
    const invoiceId = invoices.rows[0]!.id
    async function assertBalance(paid: number, outstanding: number) {
      const result = await db.query<{ total_amount: string | number; paid_amount: string | number; outstanding_amount: string | number }>(
        'select total_amount, paid_amount, outstanding_amount from public.invoices where id = $1;',
        [invoiceId]
      )
      expect(result.rows).toHaveLength(1)
      const row = result.rows[0]!
      expect(Number(row.total_amount)).toBe(11300)
      expect(Number(row.paid_amount)).toBe(paid)
      expect(Number(row.outstanding_amount)).toBe(outstanding)
    }
    await assertBalance(0, 11300)

    const payment = await db.query<{ id: string }>(
      `insert into public.payments (
         client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id,
         amount, payment_type, payment_date, status, received_by
       ) values (gen_random_uuid(), public.next_document_number('payment'),
         $1, $2, $3, $4, 5000, 'Advance Payment', now(), 'Received', $5) returning id;`,
      [id, invoiceId, clientId, branchId, ownerId]
    )
    expect(payment.rows).toHaveLength(1)
    await assertBalance(5000, 6300)

    await db.query(
      `insert into public.security_deposits (
         client_uuid, deposit_no, booking_id, client_id, branch_id, required_amount,
         received_amount, refunded_amount, applied_amount, pending_amount, created_by
       ) values (gen_random_uuid(), 'DEP-150105', $1, $2, $3, 2500, 2500, 0, 0, 0, $4);`,
      [id, clientId, branchId, ownerId]
    )
    const deposit = await db.query<{ received_amount: string | number }>(
      'select received_amount from public.security_deposits where booking_id = $1;', [id]
    )
    expect(deposit.rows).toHaveLength(1)
    expect(Number(deposit.rows[0]!.received_amount)).toBe(2500)
    await assertBalance(5000, 6300)

    const paymentId = payment.rows[0]!.id
    const reverse = (amount: number) => db.query(
      `insert into public.payment_reversals (
         client_uuid, reversal_no, original_payment_id, amount, reason, reversed_by, approved_by
       ) values (gen_random_uuid(), public.next_document_number('payment_reversal'),
         $1, $2, 'Synthetic reconciliation correction', $3, $3);`,
      [paymentId, amount, ownerId]
    )
    await reverse(1000)
    await assertBalance(4000, 7300)
    await expect(reverse(4001)).rejects.toThrow(/remaining reversible amount/i)
    await assertBalance(4000, 7300)

    // Reversals must leave the original receipt intact and the deposit separate.
    const original = await db.query<{ amount: string | number }>(
      'select amount from public.payments where id = $1;', [paymentId]
    )
    expect(original.rows).toHaveLength(1)
    expect(Number(original.rows[0]!.amount)).toBe(5000)
    const corrections = await db.query<{ amount: string | number }>(
      'select amount from public.payment_reversals where original_payment_id = $1;', [paymentId]
    )
    expect(corrections.rows).toHaveLength(1)
    expect(Number(corrections.rows[0]!.amount)).toBe(1000)
  })
})
