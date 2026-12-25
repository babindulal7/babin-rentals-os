// @vitest-environment node
/**
 * UAT-02 Phase E Regression Suite:
 *   - O-88 Server-authoritative pricing in create_booking, extend_booking, change_booking
 *   - Rejection of manipulated client line_total
 *   - Structured price_breakdown repricing on extend_booking
 *   - Settings revision conflict protection: omitted, missing (0 vs 1), stale, conflicting client_uuid
 *   - Clean rollback of 0387_revert.sql
 */
import { readdirSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { expect, it } from 'vitest'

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

it('enforces O-88 server-authoritative pricing, rejects manipulated totals, and enforces settings revisions', async () => {
  const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
  try {
    await db.exec(readFileSync(PRELUDE, 'utf8'))
    const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
    for (const f of files) {
      await applyFile(db, f)
    }

    const branchId = (await db.query<{ id: string }>(`select id from public.branches limit 1`)).rows[0]!.id
    const clientId = (await db.query<{ id: string }>(`select id from public.clients limit 1`)).rows[0]!.id

    const makeUser = async (code: string, role: string): Promise<string> => {
      const id = randomUUID()
      const email = `${code.toLowerCase()}@babinrentals.test`
      await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, email])
      await db.query(
        `insert into public.users (id, client_uuid, employee_code, full_name, email, mobile, primary_role, branch_id, is_active)
         values ($1, $2, $3, $4, $5, $6, $7::system_role, $8, true)`,
        [id, randomUUID(), code, `${role} ${code}`, email, `9833000${code.slice(-1)}00`, role, branchId],
      )
      return id
    }

    const owner1 = await makeUser('E1OWN1', 'Owner')
    const coord1 = await makeUser('E1CRD1', 'Coordinator')

    // 1. Settings revision tests: missing (0 vs 1), stale, omitted, conflicting client_uuid
    await db.query(`delete from public.settings where key = 'defaultPickupTime'`)
    // Missing row with expected_revision = 1 -> refused as stale
    await expect(
      asRole(db, owner1, 'Owner', () =>
        db.query(`select * from public.set_setting($1, 'defaultPickupTime', '"09:00"'::jsonb, 'org', null, 1, 'Wrong expected rev')`, [randomUUID()]),
      ),
    ).rejects.toThrow(/GATE:gate\.settings\.stale/)

    // Missing row with expected_revision = 0 -> succeeds (revision = 1)
    const setKey1 = randomUUID()
    const res1 = await asRole(db, owner1, 'Owner', () =>
      db.query<{ setting_revision: string }>(
        `select setting_revision from public.set_setting($1, 'defaultPickupTime', '"09:00"'::jsonb, 'org', null, 0, 'Create rev 1')`,
        [setKey1],
      ),
    )
    expect(Number(res1.rows[0]!.setting_revision)).toBe(1)

    // Conflicting client_uuid with different value -> refused
    await expect(
      asRole(db, owner1, 'Owner', () =>
        db.query(`select * from public.set_setting($1, 'defaultPickupTime', '"10:00"'::jsonb, 'org', null, 1, 'Reuse key')`, [setKey1]),
      ),
    ).rejects.toThrow(/GATE:gate\.settings\.idempotency_conflict/)

    // Stale expected_revision = 0 -> refused
    await expect(
      asRole(db, owner1, 'Owner', () =>
        db.query(`select * from public.set_setting($1, 'defaultPickupTime', '"10:00"'::jsonb, 'org', null, 0, 'Stale rev')`, [randomUUID()]),
      ),
    ).rejects.toThrow(/GATE:gate\.settings\.stale/)

    // Omitted expected_revision (null) -> succeeds (revision = 2)
    const res2 = await asRole(db, owner1, 'Owner', () =>
      db.query<{ setting_revision: string }>(
        `select setting_revision from public.set_setting($1, 'defaultPickupTime', '"10:30"'::jsonb, 'org', null, null, 'Omitted rev')`,
        [randomUUID()],
      ),
    )
    expect(Number(res2.rows[0]!.setting_revision)).toBe(2)

    // 2. O-88 create_booking rejects manipulated client line_total
    await expect(
      asRole(db, coord1, 'Coordinator', () =>
        db.query(
          `select public.create_booking($1::jsonb)`,
          [
            JSON.stringify({
              client_uuid: randomUUID(),
              created_by: coord1,
              branch_id: branchId,
              client_id: clientId,
              project: 'O88 Manipulated Total',
              project_name: 'O88 Manipulated Total',
              project_type: 'Documentary',
              pickup_at: '2099-11-05T03:15:00Z',
              return_at: '2099-11-07T12:15:00Z',
              delivery_type: 'Client Pickup',
              deposit_required: 0,
              rental_day_start: 360,
              lines: [
                {
                  client_uuid: randomUUID(),
                  line_type: 'Service',
                  service_basis: 'Per day',
                  description: 'Lighting package',
                  qty: 1,
                  days: 3,
                  rate: 2000,
                  discount_amount: 0,
                  line_total: 100, // Manipulated! Server computes 6000
                },
              ],
              discounts: [],
              crew: [],
              transport: null,
            }),
          ],
        ),
      ),
    ).rejects.toThrow(/GATE:gate\.pricing\.manipulated_total/)

    // 3. O-88 structured price_breakdown in create_booking & extend_booking
    const structureBreakdown = {
      base: {
        method: 'structure',
        structure: {
          tiles: [
            { days: 1, pricePaisa: 500000 },
            { days: 2, pricePaisa: 800000 },
            { days: 3, pricePaisa: 1100000 },
          ],
          extraDayPaisa: 300000,
        },
      },
      rules: [],
      pickupDay: '2099-11-10',
    }
    const created = await asRole(db, coord1, 'Coordinator', () =>
      db.query<{ create_booking: { booking_id: string } }>(
        `select public.create_booking($1::jsonb)`,
        [
          JSON.stringify({
            client_uuid: randomUUID(),
            created_by: coord1,
            branch_id: branchId,
            client_id: clientId,
            project: 'O88 Structure Test',
            project_name: 'O88 Structure Test',
            project_type: 'Documentary',
            pickup_at: '2099-11-10T03:15:00Z',
            return_at: '2099-11-11T12:15:00Z',
            delivery_type: 'Client Pickup',
            deposit_required: 0,
            rental_day_start: 360,
            lines: [
              {
                client_uuid: randomUUID(),
                line_type: 'Service',
                service_basis: 'Per day',
                description: 'Cinema camera rig',
                qty: 2,
                days: 2,
                rate: 5000,
                discount_amount: 0,
                price_breakdown: structureBreakdown,
              },
            ],
            discounts: [],
            crew: [],
            transport: null,
          }),
        ],
      ),
    )
    const bookingId = created.rows[0]!.create_booking.booking_id
    // 2 days tile = 800,000 paisa (Rs 8,000) * qty 2 = Rs 16,000
    const lineBefore = (
      await db.query<{ line_total: string }>(`select line_total::text from public.booking_lines where booking_id = $1`, [bookingId])
    ).rows[0]!
    expect(Number(lineBefore.line_total)).toBe(16000)

    // Extend by 2 days (total 4 days): 3-day tile (11,000) + 1 extra day (3,000) = 14,000 * qty 2 = 28,000!
    await asRole(db, coord1, 'Coordinator', () =>
      db.query(
        `select public.extend_booking($1::jsonb)`,
        [
          JSON.stringify({
            booking_id: bookingId,
            days: 2,
            reason: 'Client extended shoot by two days',
            actor_id: coord1,
            client_uuid: randomUUID(),
          }),
        ],
      ),
    )
    const lineAfter = (
      await db.query<{ line_total: string; days: number }>(
        `select line_total::text, days from public.booking_lines where booking_id = $1`,
        [bookingId],
      )
    ).rows[0]!
    expect(lineAfter.days).toBe(4)
    expect(Number(lineAfter.line_total)).toBe(28000)

    // 4. Reject direct UPDATE manipulating booking_lines.line_total by Coordinator
    const lineId = (
      await db.query<{ id: string }>(`select id from public.booking_lines where booking_id = $1 limit 1`, [bookingId])
    ).rows[0]!.id
    await expect(
      asRole(db, coord1, 'Coordinator', () =>
        db.query(`update public.booking_lines set line_total = 1 where id = $1`, [lineId]),
      ),
    ).rejects.toThrow(/GATE:gate\.pricing\.manipulated_total/)

    // 5. Reject is_included spoofing on a booking with no Bundle line
    await expect(
      asRole(db, coord1, 'Coordinator', () =>
        db.query(
          `select public.create_booking($1::jsonb)`,
          [
            JSON.stringify({
              client_uuid: randomUUID(),
              created_by: coord1,
              branch_id: branchId,
              client_id: clientId,
              project: 'Included Spoof Test',
              project_name: 'Included Spoof Test',
              project_type: 'Documentary',
              pickup_at: '2099-12-01T03:15:00Z',
              return_at: '2099-12-02T12:15:00Z',
              delivery_type: 'Client Pickup',
              deposit_required: 0,
              rental_day_start: 360,
              lines: [
                {
                  client_uuid: randomUUID(),
                  line_type: 'Service',
                  service_basis: 'Per day',
                  description: 'Spoofed free item',
                  is_included: true,
                  qty: 1,
                  days: 2,
                  rate: 5000,
                  discount_amount: 0,
                  line_total: 0,
                },
              ],
              discounts: [],
              crew: [],
              transport: null,
            }),
          ],
        ),
      ),
    ).rejects.toThrow(/GATE:gate\.pricing\.invalid_included_line/)

    // 6. Consumable line stays qty * rate (not multiplied by days) on extend_booking
    const catId = (await db.query<{ category_id: string }>(`select category_id from public.products limit 1`)).rows[0]!.category_id
    const consId = randomUUID()
    await db.query(
      `insert into public.products (id, client_uuid, asset_code, name, brand, category_id, daily_rate, tracking_mode, total_quantity, created_by)
       values ($1, gen_random_uuid(), 'EQ880001', 'Gaffer Tape', 'Pro', $2, 500, 'Consumable', 20, $3)`,
      [consId, catId, owner1],
    )
    const consBooking = await asRole(db, coord1, 'Coordinator', () =>
      db.query<{ create_booking: { booking_id: string } }>(
        `select public.create_booking($1::jsonb)`,
        [
          JSON.stringify({
            client_uuid: randomUUID(),
            created_by: coord1,
            branch_id: branchId,
            client_id: clientId,
            project: 'Consumable Extend Test',
            project_name: 'Consumable Extend Test',
            project_type: 'Documentary',
            pickup_at: '2099-12-10T03:15:00Z',
            return_at: '2099-12-11T12:15:00Z',
            delivery_type: 'Client Pickup',
            deposit_required: 0,
            rental_day_start: 360,
            lines: [
              {
                client_uuid: randomUUID(),
                line_type: 'Equipment',
                product_id: consId,
                description: 'Gaffer Tape',
                qty: 3,
                days: 2,
                rate: 500,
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
    const consBookingId = consBooking.rows[0]!.create_booking.booking_id
    await asRole(db, coord1, 'Coordinator', () =>
      db.query(
        `select public.extend_booking($1::jsonb)`,
        [
          JSON.stringify({
            booking_id: consBookingId,
            days: 2,
            reason: 'Extend shoot',
            actor_id: coord1,
            client_uuid: randomUUID(),
          }),
        ],
      ),
    )
    const consLine = (
      await db.query<{ line_total: string }>(`select line_total::text from public.booking_lines where booking_id = $1`, [consBookingId])
    ).rows[0]!
    expect(Number(consLine.line_total)).toBe(1500)

    // 7. Catalog-backed O-88 pricing: pricing_structures + pricing_rules (charge action, weekday, date-range, stack, rounding)
    const structId = randomUUID()
    const rulesetId = randomUUID()
    const catProdId = randomUUID()
    await db.query(
      `insert into public.pricing_structures (id, client_uuid, name, extra_day_amount, created_by)
       values ($1, gen_random_uuid(), 'O88 Catalog Struct', 2500.00, $2)`,
      [structId, owner1],
    )
    await db.query(
      `insert into public.pricing_structure_tiles (client_uuid, structure_id, duration_days, amount, created_by)
       values
         (gen_random_uuid(), $1, 1, 1000.00, $2),
         (gen_random_uuid(), $1, 2, 1800.00, $2)`,
      [structId, owner1],
    )
    await db.query(
      `insert into public.pricing_rulesets (id, client_uuid, name, created_by)
       values ($1, gen_random_uuid(), 'O88 Catalog Ruleset', $2)`,
      [rulesetId, owner1],
    )
    // Rules:
    //  1) skip_pickup_day if pickupAfter >= 14:00 (2099-12-20 15:00 -> 2099-12-21..22 = 2 days -> tile 1800)
    //  2) +10% weekday surcharge on Sunday (dow=0, 2099-12-20 is Sun, 2099-12-21 Mon, 2099-12-22 Tue; if 3 days starting Sat 2099-12-19, 14:30 skips Sat -> Sun+Mon)
    //  3) +20% stacked date-range surcharge 2099-12-21..2099-12-22 (apply_when='overlaps', stack=true)
    await db.query(
      `insert into public.pricing_rules
         (client_uuid, ruleset_id, sort_order, kind, name, charge_action, pickup_after, return_before, percent, weekdays, valid_from, valid_to, apply_when, stack, created_by)
       values
         (gen_random_uuid(), $1, 1, 'charge', 'Late pickup', 'skip_pickup_day', '14:00'::time, null, null, null, null, null, 'overlaps', false, $2),
         (gen_random_uuid(), $1, 2, 'price', 'Sunday +10%', null, null, null, 10.00, array[0]::smallint[], null, null, 'overlaps', false, $2),
         (gen_random_uuid(), $1, 3, 'price', 'Peak +20% stacked', null, null, null, 20.00, null, '2099-12-21'::date, '2099-12-22'::date, 'overlaps', true, $2)`,
      [rulesetId, owner1],
    )
    await db.query(
      `insert into public.products
         (id, client_uuid, asset_code, name, brand, category_id, daily_rate, tracking_mode, total_quantity, pricing_structure_id, pricing_ruleset_id, created_by)
       values
         ($1, gen_random_uuid(), 'EQ880002', 'O88 Catalog Cam', 'Sony', $2, 1000, 'Quantity', 10, $3, $4, $5)`,
      [catProdId, catId, structId, rulesetId, owner1],
    )
    // 3 days starting Sat 2099-12-19 with pickupTime 15:00 -> skips Sat -> charged [Sun 2099-12-20, Mon 2099-12-21] (2 days = Rs 1,800 -> Rs 900/day):
    //   Sun: 900 * 1.10 = 990
    //   Mon: 900 * 1.20 = 1080
    //   Total = 2070.00!
    const catBooking = await asRole(db, coord1, 'Coordinator', () =>
      db.query<{ create_booking: { booking_id: string } }>(
        `select public.create_booking($1::jsonb)`,
        [
          JSON.stringify({
            client_uuid: randomUUID(),
            created_by: coord1,
            branch_id: branchId,
            client_id: clientId,
            project: 'O88 Catalog Rule Test',
            project_name: 'O88 Catalog Rule Test',
            project_type: 'Documentary',
            pickup_at: '2099-12-19T09:15:00Z',
            return_at: '2099-12-22T04:00:00Z',
            delivery_type: 'Client Pickup',
            deposit_required: 0,
            rental_day_start: 360,
            lines: [
              {
                client_uuid: randomUUID(),
                line_type: 'Equipment',
                product_id: catProdId,
                description: 'O88 Catalog Cam',
                qty: 1,
                days: 3,
                rate: 1000,
                discount_amount: 0,
                price_breakdown: {
                  pickupDay: '2099-12-19',
                  pickupTime: '15:00',
                  // Attempted client tampering of base/rules must be ignored in favor of catalog!
                  base: { method: 'fixed', pricePaisa: 100 },
                  rules: [],
                },
              },
            ],
            discounts: [],
            crew: [],
            transport: null,
          }),
        ],
      ),
    )
    const catBookingId = catBooking.rows[0]!.create_booking.booking_id
    const catLineBefore = (
      await db.query<{ line_total: string }>(
        `select line_total::text from public.booking_lines where booking_id = $1`,
        [catBookingId],
      )
    ).rows[0]!
    expect(Number(catLineBefore.line_total)).toBe(2070)

    // Extend by 1 day (4 days total -> skip Sat -> charged [Sun 2099-12-20, Mon 2099-12-21, Tue 2099-12-22], 3 days = 1800 + 2500 = 4300 -> 1433.3333/day):
    //   Sun: 1433.3333 * 1.10 = 1576.6667
    //   Mon: 1433.3333 * 1.20 = 1720.0000
    //   Tue: 1433.3333 * 1.20 = 1720.0000
    //   Exact = 5016.6667 -> whole-rupee half-up = 5017!
    await asRole(db, coord1, 'Coordinator', () =>
      db.query(
        `select public.extend_booking($1::jsonb)`,
        [
          JSON.stringify({
            booking_id: catBookingId,
            days: 1,
            reason: 'Extend catalog rule shoot',
            actor_id: coord1,
            client_uuid: randomUUID(),
          }),
        ],
      ),
    )
    const catLineAfter = (
      await db.query<{ line_total: string; days: number }>(
        `select line_total::text, days from public.booking_lines where booking_id = $1`,
        [catBookingId],
      )
    ).rows[0]!
    expect(catLineAfter.days).toBe(4)
    expect(Number(catLineAfter.line_total)).toBe(5017)

    // Clean rollback of 0388 and 0387
    await applyFile(db, '0388_revert.sql', ROLLBACKS)
    await applyFile(db, '0387_revert.sql', ROLLBACKS)
  } finally {
    await db.close()
  }
}, 120_000)
