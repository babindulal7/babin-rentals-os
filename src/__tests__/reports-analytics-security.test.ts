import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  calculateActiveRentals,
  calculatePaymentDue,
  calculatePickupsToday,
  calculateReturnsToday,
  calculateRevenueToday,
  countOverdue,
} from '../lib/kpiEngine'
import { canViewFinancialReports, canViewMoney, type SystemRole } from '../lib/rbac'
import { rupees } from '../lib/money'
import { startOfCalendarDay, endOfCalendarDay, startOfOperationalDay, endOfOperationalDay } from '../lib/queries/dayBounds'
import type { RentalRow } from '../data/rentals'
import { statusToken } from '../lib/workflow'

function makeRentalRow(overrides: Partial<RentalRow>): RentalRow {
  return {
    bookingNo: '270101',
    bookedOn: 'Booked 10 Feb',
    client: 'Test Client',
    avatar: ['TC'],
    avatarTone: 'neutral',
    project: 'Test project',
    location: 'Kathmandu',
    crew: 'None',
    kit: 'Test kit',
    items: 1,
    status: 'Booked',
    pickup: { ad: new Date('2027-02-10T06:00:00+05:45'), time: '06:00 AM', who: 'Test staff' },
    ret: { ad: new Date('2027-02-12T06:00:00+05:45'), time: '06:00 AM', who: 'Test staff' },
    amount: rupees(10000),
    due: rupees(5000),
    progress: 0,
    progressTone: 'primary',
    flags: [],
    ...overrides,
    statusKey: statusToken(overrides.status ?? 'Booked'),
  }
}

describe('BSEC-27 (P1 Batch 11): Reports & Analytics — Reconciliation, Utilization, Filters & Role Gates', () => {
  let db: PGlite
  let branchId: string
  const staffIds: Partial<Record<SystemRole, string>> = {}
  const clientUserId = 'e0000000-0000-4000-8000-000000002799'
  let crewBookingId: string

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
    const roles: SystemRole[] = ['Owner', 'Admin', 'Manager', 'Accounts', 'Coordinator', 'Warehouse', 'Technician', 'Driver']
    for (const [index, role] of roles.entries()) {
      const id = `e0000000-0000-4000-8000-0000000027${String(index + 1).padStart(2, '0')}`
      const email = `bsec27-${role.toLowerCase()}@babinrentals.test`
      staffIds[role] = id
      await db.query('insert into auth.users (id, email) values ($1, $2);', [id, email])
      await db.query(
        `insert into public.users (id, client_uuid, full_name, email, employee_code, mobile, branch_id, primary_role, is_active)
         values ($1, gen_random_uuid(), $2, $3, $4, $5, $6, $7, true);`,
        [id, `BSEC27 ${role}`, email, `EMP-B27-${index + 1}`, `+977-98000027${String(index + 1).padStart(2, '0')}`, branchId, role]
      )
    }
    await db.query('insert into auth.users (id, email) values ($1, $2);', [clientUserId, 'bsec27-client@babinrentals.test'])
    const ownerId = staffIds.Owner!
    await setActor(ownerId)
    await db.exec('reset role;')
    const fixture = await db.query<{ id: string }>(
      `insert into public.crew_bookings (
         client_uuid, crew_booking_no, position, day_rate, days, start_date, end_date,
         tds_rate_percent, tds_amount, net_payout, created_by
       ) values (
         gen_random_uuid(), 'CB-2027-9527', 'Synthetic report crew', 10000, 1,
         '2027-02-10', '2027-02-10', 10, 1000, 9000, $1
       ) returning id;`,
      [ownerId]
    )
    expect(fixture.rows).toHaveLength(1)
    crewBookingId = fixture.rows[0]!.id
  }, 120_000)

  afterAll(async () => {
    await db?.close()
  })

  it('BSEC-27-01: reconciles daily revenue in integer paisa and excludes Cancelled rentals', () => {
    const today = new Date('2027-02-10T10:00:00+05:45')
    const rows = [
      makeRentalRow({ amount: rupees(12000), flags: [] }),
      makeRentalRow({ bookingNo: '270102', amount: rupees(8000), flags: ['Cancelled'] }),
      makeRentalRow({ bookingNo: '270103', amount: rupees(5000), pickup: { ad: new Date('2027-02-11T06:00:00+05:45'), time: '06:00 AM', who: 'Test staff' } }),
    ]
    expect(calculateRevenueToday(rows, today)).toBe(rupees(12000))
  })

  it('BSEC-27-02: sums outstanding payment balances excluding Cancelled rentals', () => {
    const rows = [
      makeRentalRow({ due: rupees(4500), flags: [] }),
      makeRentalRow({ bookingNo: '270102', due: rupees(9000), flags: ['Cancelled'] }),
      makeRentalRow({ bookingNo: '270103', due: rupees(1500), flags: ['Overdue'] }),
    ]
    expect(calculatePaymentDue(rows)).toBe(rupees(6000))
  })

  it('BSEC-27-03: computes active rentals, pickups, returns, and overdue counts accurately', () => {
    const today = new Date('2027-02-10T10:00:00+05:45')
    const rows = [
      makeRentalRow({ status: 'On Rent', progress: 2, flags: [] }),
      makeRentalRow({ bookingNo: '270102', status: 'Booked', progress: 0, flags: ['Overdue'] }),
      makeRentalRow({ bookingNo: '270103', status: 'Closed', progress: 4, flags: [] }),
    ]
    expect(calculateActiveRentals(rows)).toBe(2)
    expect(countOverdue(rows)).toBe(1)
    expect(calculatePickupsToday(rows, today)).toEqual({ total: 3, done: 2 })
    expect(calculateReturnsToday(rows, today)).toEqual({ total: 0, overdue: 0 })
  })

  it('BSEC-27-04: separates calendar-midnight finance day bounds from 06:00 operational day bounds', () => {
    expect(startOfCalendarDay('2027-02-10')).toBe('2027-02-10T00:00:00.000+05:45')
    expect(endOfCalendarDay('2027-02-10')).toBe('2027-02-10T23:59:59.999+05:45')
    expect(startOfOperationalDay('2027-02-10', 360)).toBe('2027-02-10T06:00:00.000+05:45')
    expect(endOfOperationalDay('2027-02-10', 360)).toBe('2027-02-11T05:59:59.999+05:45')
  })

  it('BSEC-27-05: restricts company-wide financial reports to Owner/Admin/Manager/Accounts and masks DB money views', async () => {
    const allowed: SystemRole[] = ['Owner', 'Admin', 'Manager', 'Accounts']
    const denied: SystemRole[] = ['Coordinator', 'Warehouse', 'Technician', 'Driver', 'Client']

    for (const r of allowed) expect(canViewFinancialReports(r)).toBe(true)
    for (const r of denied) expect(canViewFinancialReports(r)).toBe(false)

    for (const r of ['Warehouse', 'Technician', 'Driver', 'Client'] as SystemRole[]) {
      expect(canViewMoney(r)).toBe(false)
    }

    // Read the exact same populated row under each role; an empty staff
    // result is a failure, not evidence that amounts were masked.
    for (const role of [...allowed, 'Coordinator', 'Warehouse', 'Technician', 'Driver'] as SystemRole[]) {
      await setActor(staffIds[role]!)
      const actual = await db.query<{
        day_rate: string | number | null
        tds_rate_percent: string | number | null
        tds_amount: string | number | null
        net_payout: string | number | null
      }>(
        `select day_rate, tds_rate_percent, tds_amount, net_payout
           from public.crew_bookings_v where id = $1;`,
        [crewBookingId]
      )
      expect(actual.rows, role).toHaveLength(1)
      const row = actual.rows[0]!
      // Report access and operational money visibility are distinct:
      // Coordinator is allowed operational money but not company reports.
      if (canViewMoney(role)) {
        expect([Number(row.day_rate), Number(row.tds_rate_percent), Number(row.tds_amount), Number(row.net_payout)], role)
          .toEqual([10000, 10, 1000, 9000])
      } else {
        expect(row, role).toEqual({ day_rate: null, tds_rate_percent: null, tds_amount: null, net_payout: null })
      }
    }
    await setActor(clientUserId)
    const external = await db.query('select id from public.crew_bookings_v where id = $1;', [crewBookingId])
    expect(external.rows).toEqual([])
  })
})
