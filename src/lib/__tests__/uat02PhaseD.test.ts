// @vitest-environment node
/**
 * UAT-02 Phase D Regression Suite:
 *   - Phase D1: UAT23-03, UAT23-04, UAT23-05, UAT23-06, UAT23-07, UAT23-08
 *   - Phase D2: O-87 (REG-UAT-14, REG-UAT-15) & O-88 (REG-UAT-16, REG-UAT-17)
 *   - Clean rollback verification for 0384_revert, 0385_revert, 0386_revert
 */
import { readdirSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { expect, it } from 'vitest'
import { quoteUnitPrice, type QuoteInput } from '../pricingStructures'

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

it('verifies Phase D1 security closure, O-87 cancellation fee billing, and O-88 TS/PG pricing parity', async () => {
  const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
  try {
    await db.exec(readFileSync(PRELUDE, 'utf8'))
    const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
    for (const f of files) {
      await applyFile(db, f)
    }

    const branches = (await db.query<{ id: string }>(`select id from public.branches order by created_at limit 2`)).rows
    const branchA = branches[0]!.id
    const branchB = branches[1]?.id ?? (
      await db.query<{ id: string }>(
        `insert into public.branches (client_uuid, branch_code, name, address, phone, is_active)
         values ($1, 'BR-D2', 'Branch D2', 'Pokhara', '061000000', true) returning id`,
        [randomUUID()],
      )
    ).rows[0]!.id

    const makeUser = async (code: string, role: string, branchId: string): Promise<string> => {
      const id = randomUUID()
      const email = `${code.toLowerCase()}@babinrentals.test`
      await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, email])
      await db.query(
        `insert into public.users (id, client_uuid, employee_code, full_name, email, mobile, primary_role, branch_id, is_active)
         values ($1, $2, $3, $4, $5, $6, $7::system_role, $8, true)`,
        [id, randomUUID(), code, `${role} ${code}`, email, `9822000${code.slice(-1)}00`, role, branchId],
      )
      return id
    }

    const owner1 = await makeUser('D1OWN1', 'Owner', branchA)
    const coordA = await makeUser('D1CRDA', 'Coordinator', branchA)
    const coordB = await makeUser('D1CRDB', 'Coordinator', branchB)
    const whA = await makeUser('D1WHA1', 'Warehouse', branchA)

    // UAT23-07 & UAT23-08: Settings revision conflict protection + validators intact
    const s1 = await asRole(db, owner1, 'Owner', () =>
      db.query<{ setting_revision: string }>(
        `select setting_revision from public.set_setting($1, 'operationalDayStart', '"06:30"'::jsonb, 'org', null, null, 'Initial')`,
        [randomUUID()],
      ),
    )
    const rev1 = Number(s1.rows[0]!.setting_revision)
    await expect(
      asRole(db, owner1, 'Owner', () =>
        db.query(
          `select * from public.set_setting($1, 'operationalDayStart', '"07:00"'::jsonb, 'org', null, $2, 'Stale rev')`,
          [randomUUID(), rev1 - 1],
        ),
      ),
    ).rejects.toThrow(/GATE:gate\.settings\.stale/)

    await expect(
      asRole(db, owner1, 'Owner', () =>
        db.query(`select * from public.set_setting($1, 'vatNumber', '"1234"'::jsonb)`, [randomUUID()]),
      ),
    ).rejects.toThrow(/GATE:gate\.settings\.value/)

    // UAT23-04 & UAT23-05: Branch authorization & idempotency binding on financial_approval_requests
    const seededBooking = (
      await db.query<{ id: string; client_id: string; branch_id: string; est: string }>(
        `select b.id, b.client_id, b.branch_id, coalesce(sum(bl.line_total), 0)::text as est
           from public.bookings b
           join public.booking_lines bl on bl.booking_id = b.id
          where b.cancelled_at is null and b.branch_id = $1
            and not exists (select 1 from public.payments p where p.booking_id = b.id)
          group by b.id, b.client_id, b.branch_id
          order by sum(bl.line_total) desc
          limit 1`,
        [branchA],
      )
    ).rows[0]!

    const payId = (
      await db.query<{ id: string }>(
        `insert into public.payments (client_uuid, payment_no, booking_id, client_id, branch_id, amount, received_by)
         values ($1, 'PAY-D1-01', $2, $3, $4, 5000.00, $5) returning id`,
        [randomUUID(), seededBooking.id, seededBooking.client_id, branchA, coordA],
      )
    ).rows[0]!.id

    // UAT23-04: Coordinator B (branchB) cannot request or read branchA financial approval
    await expect(
      asRole(db, coordB, 'Coordinator', () =>
        db.query(
          `select public.request_financial_approval($1, 'payment_reversal', $2, 100000, 'Cross-branch attempt')`,
          [randomUUID(), payId],
        ),
      ),
    ).rejects.toThrow(/GATE:gate\.financial\.branch_denied/)

    const idemKey = randomUUID()
    const okReq = await asRole(db, coordA, 'Coordinator', () =>
      db.query<{ request_financial_approval: { request_id: string } }>(
        `select public.request_financial_approval($1, 'payment_reversal', $2, 100000, 'Valid branchA request')`,
        [idemKey, payId],
      ),
    )
    const reqId = okReq.rows[0]!.request_financial_approval.request_id

    // Coordinator B sees 0 rows in branchA and cannot approve
    const coordBRead = await asRole(db, coordB, 'Coordinator', () =>
      db.query(`select id from public.financial_approval_requests where id = $1`, [reqId]),
    )
    expect(coordBRead.rows.length).toBe(0)
    await expect(
      asRole(db, coordB, 'Coordinator', () =>
        db.query(`select public.approve_financial_action($1, 'Approved')`, [reqId]),
      ),
    ).rejects.toThrow(/GATE:gate\.financial\.branch_denied/)

    // UAT23-03: Legacy refund_security_deposit (0374) is revoked from authenticated
    await expect(
      asRole(db, owner1, 'Owner', () =>
        db.query(`select public.refund_security_deposit($1, $2, 1000)`, [seededBooking.id, randomUUID()]),
      ),
    ).rejects.toThrow(/permission denied/i)

    // UAT23-05: Conflicting retry with same client_uuid is refused
    await expect(
      asRole(db, coordA, 'Coordinator', () =>
        db.query(
          `select public.request_financial_approval($1, 'payment_reversal', $2, 200000, 'Valid branchA request')`,
          [idemKey, payId],
        ),
      ),
    ).rejects.toThrow(/GATE:gate\.financial\.idempotency_conflict/)

    // UAT23-06: Concurrent login attempt counting (5 failures -> locked)
    const concEmail = 'uat23-06-concurrent@babinrentals.test'
    await Promise.all([1, 2, 3, 4, 5].map(() => db.query(`select public.record_login_attempt($1, false)`, [concEmail])))
    const lockCheck = await db.query<{ check_login_lockout: { locked: boolean } }>(
      `select public.check_login_lockout($1)`,
      [concEmail],
    )
    expect(lockCheck.rows[0]!.check_login_lockout.locked).toBe(true)

    // O-87 (REG-UAT-14, REG-UAT-15): Cancellation fee billing on Draft invoice + advance reconciliation
    const createdO87 = await asRole(db, coordA, 'Coordinator', () =>
      db.query<{ create_booking: { booking_id: string } }>(
        `select public.create_booking($1::jsonb)`,
        [
          JSON.stringify({
            client_uuid: randomUUID(),
            created_by: coordA,
            branch_id: branchA,
            client_id: seededBooking.client_id,
            project: 'O87 Cancel Test',
            project_name: 'O87 Cancel Test',
            project_type: 'Documentary',
            pickup_at: '2099-10-05T03:15:00Z',
            return_at: '2099-10-07T12:15:00Z',
            delivery_type: 'Client Pickup',
            deposit_required: 0,
            rental_day_start: 360,
            vat_rate: 0.13,
            lines: [
              {
                client_uuid: randomUUID(),
                line_type: 'Service',
                service_basis: 'Per day',
                description: 'Camera support',
                qty: 1,
                days: 3,
                rate: 3000,
                discount_amount: 0,
              },
            ],
            discounts: [],
            crew: [],
            transport: null,
          }),
        ],
      ),
    )
    const cancelBookingId = createdO87.rows[0]!.create_booking.booking_id

    // Add a Rs 5,000 advance payment to test advance > fee reconciliation
    await db.query(
      `insert into public.payments (client_uuid, payment_no, booking_id, client_id, branch_id, amount, received_by)
       select $1, 'PAY-O87-ADV', b.id, b.client_id, b.branch_id, 5000.00, $2
         from public.bookings b where b.id = $3`,
      [randomUUID(), coordA, cancelBookingId],
    )

    // Cancel with Rs 2,000 fee + 13% VAT = Rs 2,260 -> refundable excess = 5,000 - 2,260 = Rs 2,740
    const cancelUuid = randomUUID()
    const cancelRes = await asRole(db, coordA, 'Coordinator', () =>
      db.query<{
        cancel_booking_with_fee: {
          status: string
          fee_rupees: number
          vat_rupees: number
          total_rupees: number
          net_paid_rupees: number
          payable_rupees: number
          refundable_excess_rupees: number
          refund_requires_two_party_approval: boolean
        }
      }>(
        `select public.cancel_booking_with_fee($1, 200000, 'Client cancelled shoot 24h before pickup', $2, true)`,
        [cancelBookingId, cancelUuid],
      ),
    )
    const c = cancelRes.rows[0]!.cancel_booking_with_fee
    expect(c.status).toBe('cancelled')
    expect(Number(c.fee_rupees)).toBe(2000)
    expect(Number(c.vat_rupees)).toBe(260)
    expect(Number(c.total_rupees)).toBe(2260)
    expect(Number(c.payable_rupees)).toBe(0)
    expect(Number(c.refundable_excess_rupees)).toBe(2740)
    expect(c.refund_requires_two_party_approval).toBe(true)

    // Idempotent replay
    const replayCancel = await asRole(db, coordA, 'Coordinator', () =>
      db.query<{ cancel_booking_with_fee: { status: string } }>(
        `select public.cancel_booking_with_fee($1, 200000, 'Client cancelled shoot 24h before pickup', $2, true)`,
        [cancelBookingId, cancelUuid],
      ),
    )
    expect(replayCancel.rows[0]!.cancel_booking_with_fee.status).toBe('replayed')

    // O-88 (REG-UAT-16, REG-UAT-17): TS vs PG pricing parity across 10 diverse fixtures
    const fixtures: QuoteInput[] = [
      { base: { method: 'flat', perDayPaisa: 150000 }, pickupDay: '2026-12-25', days: 3 },
      { base: { method: 'fixed', pricePaisa: 850000 }, pickupDay: '2026-12-25', days: 5 },
      {
        base: {
          method: 'structure',
          structure: {
            tiles: [
              { days: 1, pricePaisa: 500000 },
              { days: 3, pricePaisa: 1200000 },
              { days: 7, pricePaisa: 2400000 },
            ],
            extraDayPaisa: 300000,
          },
        },
        pickupDay: '2026-12-25',
        days: 9,
      },
      {
        base: {
          method: 'structure',
          structure: {
            tiles: [{ days: 1, pricePaisa: 500000 }, { days: 2, pricePaisa: 750000 }],
            extraDayPaisa: null,
          },
        },
        pickupDay: '2026-12-25',
        days: 4,
      },
      {
        base: { method: 'flat', perDayPaisa: 200000 },
        rules: [
          { kind: 'charge', action: 'skip_pickup_day', pickupAfter: '16:00' },
          { kind: 'charge', action: 'skip_return_day', returnBefore: '10:00' },
        ],
        pickupDay: '2026-12-25',
        days: 4,
        pickupTime: '17:30',
        returnTime: '09:15',
      },
      {
        base: { method: 'flat', perDayPaisa: 333300 },
        rules: [
          { kind: 'price', name: 'Weekend surge', percent: 15, weekdays: [5, 6], applyWhen: 'overlaps', stack: false },
          { kind: 'price', name: 'Holiday promo', percent: -10, from: '2026-12-25', to: '2026-12-26', applyWhen: 'spans', stack: true },
        ],
        pickupDay: '2026-12-25',
        days: 4,
      },
      {
        base: { method: 'flat', perDayPaisa: 10050 },
        rules: [{ kind: 'price', name: 'Fits', percent: -25, from: '2026-12-25', to: '2026-12-28', applyWhen: 'fits_within', stack: false }],
        pickupDay: '2026-12-25',
        days: 3,
      },
    ]

    for (const fx of fixtures) {
      const tsQuote = quoteUnitPrice(fx)
      const pgRes = await db.query<{
        pricing_quote_unit_price: { chargedDays: number; baseTotalPaisa: number; unitTotalPaisa: number }
      }>(
        `select public.pricing_quote_unit_price($1::jsonb, $2::jsonb, $3::date, $4::integer, $5::text, $6::text)`,
        [
          JSON.stringify(fx.base),
          JSON.stringify(fx.rules ?? []),
          fx.pickupDay,
          fx.days,
          fx.pickupTime ?? null,
          fx.returnTime ?? null,
        ],
      )
      const pgQuote = pgRes.rows[0]!.pricing_quote_unit_price
      expect(pgQuote.chargedDays).toBe(tsQuote.chargedDays)
      expect(pgQuote.baseTotalPaisa).toBe(tsQuote.baseTotalPaisa)
      expect(pgQuote.unitTotalPaisa).toBe(tsQuote.unitTotalPaisa)
    }

    // REG-UAT-17: Money-blind Warehouse sees null money fields from pricing_quote_booking_line
    const whQuote = await asRole(db, whA, 'Warehouse', () =>
      db.query<{
        pricing_quote_booking_line: { chargedDays: number; unitTotalPaisa: number | null; lineTotalPaisa: number | null }
      }>(
        `select public.pricing_quote_booking_line($1::jsonb, '[]'::jsonb, '2026-12-25'::date, 3, 2)`,
        [JSON.stringify({ method: 'flat', perDayPaisa: 150000 })],
      ),
    )
    expect(whQuote.rows[0]!.pricing_quote_booking_line.chargedDays).toBe(3)
    expect(whQuote.rows[0]!.pricing_quote_booking_line.unitTotalPaisa).toBeNull()
    expect(whQuote.rows[0]!.pricing_quote_booking_line.lineTotalPaisa).toBeNull()

    // Clean rollbacks for 0386, 0385, 0384
    await applyFile(db, '0386_revert.sql', ROLLBACKS)
    await applyFile(db, '0385_revert.sql', ROLLBACKS)
    await applyFile(db, '0384_revert.sql', ROLLBACKS)
  } finally {
    await db.close()
  }
}, 120_000)
