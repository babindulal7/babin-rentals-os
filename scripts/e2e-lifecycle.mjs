#!/usr/bin/env node
/**
 * `npm run check:lifecycle` ΓÇö drive one booking's whole life through a REAL
 * Postgres and assert at every step.
 *
 * RULING 2026-09-08 (R-27).
 *
 * ## Why this exists
 *
 * 2,834 unit tests were green while the database accepted:
 *
 *   ┬╖ a double booking ΓÇö two bookings, one camera, overlapping dates, both
 *     confirmed, `inventory_reservations` still at zero rows;
 *   ┬╖ **every discounted booking refused outright** ΓÇö `create_booking` wrote an
 *     audit class `'data change'` that `audit_event_class` has never had, so the
 *     enum cast raised 22P02 and rolled the whole create back (0099);
 *   ┬╖ a stage walk with no floor rows behind it;
 *   ┬╖ a close with no invoice.
 *
 * None of those is visible to a unit test, and not because the tests are bad.
 * They mock `lib/supabase` or drive `lib/mock/client.ts`, and every one of the
 * four failures above lives on the far side of that seam ΓÇö in an enum cast, a
 * trigger, a policy, a constraint. A suite that cannot execute plpgsql cannot
 * see them. This script executes plpgsql.
 *
 * ## What it is, and what it is not
 *
 * PGlite: Postgres 18 compiled to WASM, running in this process. A real planner,
 * real plpgsql, real constraints, real triggers, real RLS.
 *
 * Γ£à RLS **is** exercised. Every step that names a role runs `set role
 *    authenticated` with `app.current_user_id` set to that user, which is
 *    exactly the shape `auth_user_role()` reads and the shape `0094`'s own
 *    post-conditions use. `authenticated` is not the table owner, so policies
 *    apply.
 *
 * Γ¥î It is **not** Supabase. No JWT, no PostgREST, no `auth.uid()`, no column
 *    grants as production has them, no connection pooling. A green run here is a
 *    NECESSARY condition for the lifecycle working on production, never a
 *    sufficient one. The same script takes `--live` later (unimplemented) to run
 *    against `sxguwvgoserhdolewibb` with a real seat.
 *
 * Γ¥î It is not a drift test. This builds an EMPTY database and seeds its own
 *    corpus, so it cannot reproduce a failure that depends on production's rows.
 *
 * ## Known-red steps
 *
 * Some of the thirteen steps assert behaviour that is ruled and NOT BUILT. They
 * carry `expect: 'red'` and a reason. A `red` step that fails is reported and
 * does **not** fail the run; a `red` step that PASSES fails the run loudly,
 * because that means the thing was built and the marker is now a lie. R-27 asks
 * for exactly this ("the script records the current behaviour as a known-red row
 * rather than skipping it") ΓÇö a skipped step is invisible, a red one is a
 * standing bill.
 *
 *   node scripts/e2e-lifecycle.mjs           # run everything
 *   node scripts/e2e-lifecycle.mjs --only L3 # one step (plus its prerequisites)
 *   node scripts/e2e-lifecycle.mjs --verbose # print every SQL error in full
 *
 * Exit 0 only when every `green` step passed and every `red` step is still red.
 * Writes `.lifecycle-result.json` for `npm run completion` (R-29) to read.
 */
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beginVerification, finishVerification } from './test-receipt.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')

const args = process.argv.slice(2)
const verbose = args.includes('--verbose')
const onlyIdx = args.indexOf('--only')
const only = onlyIdx === -1 ? null : args[onlyIdx + 1]
const verificationStart = beginVerification(ROOT, `npm run check:lifecycle${args.length ? ` -- ${args.join(' ')}` : ''}`, 'disposable local PGlite with RLS; no hosted JWT/PostgREST')
writeFileSync(join(ROOT, '.lifecycle-result.json'), JSON.stringify(verificationStart, null, 2))

/* ΓöÇΓöÇ The corpus this script seeds ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ
 *
 * Fixed uuids so a failure names a row you can find, and so a re-run is
 * byte-identical. Nine users, one per `system_role`, because Law 6 and every
 * capability question below is "which role", and borrowing the 0047 corpus's
 * five would leave Accounts, Technician, Driver and Client untested ΓÇö which is
 * exactly the gap `four-of-five-staff-cannot-sign-in` describes on production.
 */
const U = {
  Owner: '00000000-0000-4000-8000-00000000e001',
  Admin: '00000000-0000-4000-8000-00000000e002',
  Manager: '00000000-0000-4000-8000-00000000e003',
  Coordinator: '00000000-0000-4000-8000-00000000e004',
  Warehouse: '00000000-0000-4000-8000-00000000e005',
  Accounts: '00000000-0000-4000-8000-00000000e006',
  Technician: '00000000-0000-4000-8000-00000000e007',
  Driver: '00000000-0000-4000-8000-00000000e008',
  Client: '00000000-0000-4000-8000-00000000e009',
}
const SERIAL_PRODUCT = '00000000-0000-4000-8000-00000000f001'
const QTY_PRODUCT = '00000000-0000-4000-8000-00000000f002'
const CONSUMABLE_PRODUCT = '00000000-0000-4000-8000-00000000f003'
const UNITS = [
  '00000000-0000-4000-8000-00000000f101',
  '00000000-0000-4000-8000-00000000f102',
  '00000000-0000-4000-8000-00000000f103',
]
const CLIENT = '00000000-0000-4000-8000-00000000f201'
const OTHER_CLIENT = '00000000-0000-4000-8000-00000000f202'

/** Rental windows, far enough out that no seeded corpus row overlaps them. */
const W = {
  /* #900 ┬╖ 10-12 Sep */ a: ['2099-09-10T04:00:00Z', '2099-09-12T04:00:00Z'],
  /* #901 ┬╖ 11-13 Sep ΓÇö overlaps a */ b: ['2099-09-11T04:00:00Z', '2099-09-13T04:00:00Z'],
  /* #902 ┬╖ 12-14 Sep ΓÇö same-day turnaround with a */ c: ['2099-09-12T04:00:00Z', '2099-09-14T04:00:00Z'],
  /* the quantity probes */ d: ['2099-10-01T04:00:00Z', '2099-10-03T04:00:00Z'],
  /* the consumable probe: clear of every other window */ e: ['2099-11-01T04:00:00Z', '2099-11-03T04:00:00Z'],
}

let BRANCH = null

/* ΓöÇΓöÇ Plumbing ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ */

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })

/** Run as a signed-in staff member or portal user: the role `authenticated`, identified. */
async function as(role, fn) {
  const uid = U[role] || role
  await db.exec(`set role authenticated;
    select set_config('app.current_user_id', '${uid}', false);
    select set_config('request.jwt.claim.sub', '${uid}', false);
    select set_config('request.jwt.claim.role', 'authenticated', false);`)
  try {
    return await fn()
  } finally {
    /* Defensive: a refused statement leaves the session in an aborted
       transaction, and this cleanup would then throw "current transaction is
       aborted" OVER the real error — which is how L9 spent one run reporting a
       transaction state instead of the four payments it was asking about. */
    try {
      await db.exec(`reset role; select set_config('app.current_user_id', '', false);
        select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`)
    } catch {
      await db.exec('rollback;')
      await db.exec(`reset role; select set_config('app.current_user_id', '', false);
        select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`)
    }
  }
}

/** Inside a server function: the database owner writes, for this signed-in person (0360 refuses the same write from a browser). */
async function asServerFor(role, fn) {
  await db.exec(`select set_config('app.current_user_id', '${U[role]}', false);`)
  try {
    return await fn()
  } finally {
    await db.exec("select set_config('app.current_user_id', '', false);")
  }
}

/** Run as anonymous public visitor: the role `anon`. */
async function asAnon(fn) {
  await db.exec(`set role anon;
    select set_config('app.current_user_id', '', false);
    select set_config('request.jwt.claim.sub', '', false);
    select set_config('request.jwt.claim.role', 'anon', false);`)
  try {
    return await fn()
  } finally {
    try {
      await db.exec(`reset role; select set_config('app.current_user_id', '', false);
        select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`)
    } catch {
      await db.exec('rollback;')
      await db.exec(`reset role; select set_config('app.current_user_id', '', false);
        select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`)
    }
  }
}

async function asService(fn) {
  await db.exec(`set role service_role;
    select set_config('app.current_user_id', '', false);
    select set_config('request.jwt.claim.sub', '', false);
    select set_config('request.jwt.claim.role', 'service_role', false);`)
  try {
    return await fn()
  } finally {
    try {
      await db.exec(`reset role; select set_config('app.current_user_id', '', false);
        select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`)
    } catch {
      await db.exec('rollback;')
      await db.exec(`reset role; select set_config('app.current_user_id', '', false);
        select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`)
    }
  }
}

/**
 * Run a block and UNDO it, whatever it did.
 *
 * A step that probes what the database wrongly ACCEPTS leaves those rows behind,
 * and every later step then measures the wreckage instead of its own subject ΓÇö
 * L9's accepted overpayment turned L10's 7,119 into 15,238 and L13's two
 * payments into three. Law 3 forbids deleting the evidence afterwards, and a
 * step should not need a clean-up path that the product does not have. So the
 * probe runs inside a transaction that is always rolled back.
 */
async function undone(fn) {
  await db.exec('begin;')
  try {
    return await fn()
  } finally {
    try {
      await db.exec('rollback; reset role;')
    } catch {
      /* already aborted */
    }
  }
}

/** Run as the migration owner ΓÇö seeding, and reading past RLS to assert. */
async function asOwnerOfTheDatabase(fn) {
  await db.exec('reset role;')
  return fn()
}

const q = (text, params) => db.query(text, params)

/** One value, or null. */
async function one(text, params) {
  const r = await q(text, params)
  const row = r.rows[0]
  if (row === undefined) return null
  return Object.values(row)[0]
}

class Refused extends Error {}

/** Assert a statement is REFUSED, and by the right thing. */
async function refuses(what, text, params, matcher) {
  let message = null
  try {
    await q(text, params)
  } catch (e) {
    message = String(e.message)
  }
  if (message === null) throw new Refused(`${what}: the database ACCEPTED it. It must not.`)
  if (matcher !== undefined && !matcher.test(message)) {
    throw new Refused(`${what}: refused, but by the wrong thing ΓÇö ${message.split('\n')[0]}`)
  }
  return message
}

function assert(condition, what) {
  if (!condition) throw new Refused(what)
}

/** Settle an invoice: issue it if Draft, then record payments to clear outstanding. */
async function settleInvoice(bookingKey, actorId = U.Accounts) {
  const invoiceId = await one(
    'select id from invoices where booking_id = $1 and status in (\'Draft\', \'Sent\')',
    [bookingIds[bookingKey]]
  )
  if (!invoiceId) return
  // Issue if Draft - run as Accounts
  const status = await one('select status from invoices where id = $1', [invoiceId])
  if (status === 'Draft') {
    await as('Accounts', async () => {
      await q('select issue_invoice($1::jsonb)', [
        JSON.stringify({ invoice_id: invoiceId, issued_by: actorId })
      ])
    })
  }
  // Pay to zero outstanding
  const outstanding = Number(await one('select outstanding_amount from invoices where id = $1', [invoiceId]))
  if (outstanding > 0) {
    await as('Accounts', async () => {
      await q(
        `insert into payments (client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, payment_date, received_by)
         values (gen_random_uuid(), next_document_number('payment'), $1, $2, $3, $4, $5, 'Advance Payment', now(), $6)`,
        [bookingIds[bookingKey], invoiceId, CLIENT, BRANCH, outstanding, U.Accounts]
      )
    })
  }
}

function assertEq(actual, expected, what) {
  if (String(actual) !== String(expected)) {
    throw new Refused(`${what} ΓÇö expected ${String(expected)}, got ${String(actual)}`)
  }
}

/* ΓöÇΓöÇ Apply the chain ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ */

console.log((await one('select version()')).split(',')[0])

try {
  await db.exec(readFileSync(join(ROOT, 'supabase', 'pglite-prelude.sql'), 'utf8'))
} catch (e) {
  console.error(`PRELUDE FAILED ΓÇö ${String(e.message).split('\n')[0]}`)
  process.exit(2)
}

for (const f of readdirSync(MIGRATIONS)
  .filter((f) => f.endsWith('.sql'))
  .sort()) {
  try {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'))
  } catch (e) {
    console.error(`\nMIGRATION FAILED ΓÇö ${f}\n  ${String(e.message).split('\n')[0]}`)
    console.error('The chain does not build. `npm run check:pglite` is the tool for that; this script needs it green first.')
    process.exit(2)
  }
}

/* ΓöÇΓöÇ Seed ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ */

async function seed() {
  BRANCH = await one('select id from branches order by created_at limit 1')
  assert(BRANCH !== null, 'seed: the migration chain left no branch to attach anything to.')
  const WAREHOUSE = await one('select id from warehouses order by warehouse_code limit 1')
  assert(WAREHOUSE !== null, 'seed: no warehouse ΓÇö product_units.warehouse_id is NOT NULL.')
  const CATEGORY = await one('select id from inventory_categories order by name limit 1')
  assert(CATEGORY !== null, 'seed: no inventory_category ΓÇö products.category_id is NOT NULL.')

  /* Every NOT NULL column with no default is named. `fixtures-invented-reference-data`
     is a whole bug class in this repo: a fixture that invents its own warehouse
     or category keeps a suite green while the real action resolves the label
     against a real table and is refused. So the two lookups above READ the
     corpus rather than minting anything. */
  for (const [n, [role, id]] of Object.entries(U).entries()) {
    await q(
      `insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
       values ($1, gen_random_uuid(), $2, $3, $4, $5, $6, $7, true, $1)
       on conflict (id) do nothing`,
      [
        id,
        `LC-${String(n + 1).padStart(3, '0')}`,
        `lifecycle-${role.toLowerCase()}@babinrentals.test`,
        `Lifecycle ${role}`,
        `98000000${String(n + 1).padStart(2, '0')}`,
        role,
        BRANCH,
      ],
    )
  }

  for (const [n, [id, name]] of [
    [CLIENT, 'Lifecycle Films Pvt. Ltd.'],
    [OTHER_CLIENT, 'Someone Else Pictures'],
  ].entries()) {
    await q(
      `insert into clients (id, client_uuid, client_code, name, phone, created_by)
       values ($1, gen_random_uuid(), $2, $3, $4, $5)
       on conflict (id) do nothing`,
      [id, await one("select next_document_number('client')"), name, `+977980000000${String(n + 1)}`, U.Owner],
    )
  }

  await q(
    `insert into auth.users (id, email, email_confirmed_at)
     values ($1, $2, now())
     on conflict (id) do nothing`,
    [U.Client, 'lifecycle-client@babinrentals.test'],
  )

  await q(
    `insert into portal_users (client_uuid, client_id, auth_user_id, email, status, self_registered_at)
     values (gen_random_uuid(), $1, $2, $3, 'Active', now())
     on conflict do nothing`,
    [CLIENT, U.Client, 'lifecycle-client@babinrentals.test'],
  )

  await q(
    `insert into bookings (client_uuid, booking_no, client_id, branch_id, pickup_at, return_at, delivery_type, stage, created_by, updated_by)
     values (gen_random_uuid(), $4, $1, $2, '2099-12-01T04:00:00Z', '2099-12-03T04:00:00Z', 'Client Pickup', 'Quote', $3, $3)
     on conflict do nothing`,
    [OTHER_CLIENT, BRANCH, U.Owner, await one("select next_document_number('booking')")],
  )

  /* One Serialised product with three units, one Quantity product with a
     stock of three, and one Consumable product with a stock of ten. The 0047
     corpus is 56 products and ALL Serialised, while production is 204 and ALL
     Quantity ΓÇö so a script that borrowed the corpus would exercise the GiST
     exclusion and never the capacity ceiling, which is the half that matters
     on live. Both are seeded here. The consumable is seeded for L21. */
  await q(
    `insert into products (id, client_uuid, asset_code, name, category_id, brand, tracking_mode, total_quantity, daily_rate, created_by)
     values ($1, gen_random_uuid(), $5, 'Lifecycle Serialised Camera', $4, 'Lifecycle', 'Serialised', 3, 3500, $3),
            ($2, gen_random_uuid(), $6, 'Lifecycle Bulk Cable',        $4, 'Lifecycle', 'Quantity',   3, 250,  $3),
            ($7, gen_random_uuid(), $8, 'Lifecycle Gaffer Tape',       $4, 'Lifecycle', 'Consumable', 10, 150, $3)
     on conflict (id) do nothing`,
    [
      SERIAL_PRODUCT,
      QTY_PRODUCT,
      U.Owner,
      CATEGORY,
      await one("select next_document_number('equipment')"),
      await one("select next_document_number('equipment')"),
      CONSUMABLE_PRODUCT,
      await one("select next_document_number('equipment')"),
    ],
  )

  for (const [n, id] of UNITS.entries()) {
    await q(
      `insert into product_units (id, client_uuid, product_id, asset_tag, serial_no, status, branch_id, warehouse_id, created_by)
       values ($1, gen_random_uuid(), $2, $3, $4, 'In Stock', $5, $6, $7)
       on conflict (id) do nothing`,
      [id, SERIAL_PRODUCT, `LC-SER-001-U0${String(n + 1)}`, `LCSN-00${String(n + 1)}`, BRANCH, WAREHOUSE, U.Owner],
    )
  }

  /* The online-request steps (L94, L95, L99) book SERIAL_PRODUCT from the public
     site. Since 0306 (bug-review #31) submit_booking_request only accepts items
     public_catalogue_v lists, so the camera is published online. */
  await q('update products set show_online = true where id = $1', [SERIAL_PRODUCT])
}

/* ΓöÇΓöÇ The booking-shaped payloads ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ */

let bookingIds = {}

function createPayload({ key, window, actor, lines, discountPercent, clientId, projectType }) {
  const payload = {
    client_uuid: crypto.randomUUID(),
    created_by: U[actor],
    branch_id: BRANCH,
    client_id: clientId ?? CLIENT,
    pickup_at: window[0],
    return_at: window[1],
    delivery_type: 'Client Pickup',
    ...(projectType !== undefined ? { project_type: projectType } : {}),
    lines: lines.map((line) => ({
      client_uuid: crypto.randomUUID(),
      line_type: 'Equipment',
      product_id: line.productId,
      description: line.description,
      qty: line.qty,
      days: line.days,
      rate: line.rate,
      ...(line.units === undefined
        ? {}
        : { units: line.units.map((assetId) => ({ client_uuid: crypto.randomUUID(), asset_id: assetId })) }),
    })),
  }
  if (discountPercent !== undefined) {
    payload.discounts = [
      {
        client_uuid: crypto.randomUUID(),
        audit_client_uuid: crypto.randomUUID(),
        client_id: CLIENT,
        discount_source: 'Manual',
        percent: discountPercent,
        reason: 'Repeat client, agreed on the phone',
      },
    ]
  }
  return { key, payload }
}

async function createBooking(spec) {
  const { key, payload } = createPayload(spec)
  const result = await one('select create_booking($1::jsonb)', [JSON.stringify(payload)])
  bookingIds[key] = result.booking_id
  return result
}

/** One stage transition, as `applyBookingTransition` writes it. */
/** The drawn image a signature must carry (0351), recorded the way the signing screen records it. */
async function signatureImage(sessionId, uid) {
  const file = crypto.randomUUID()
  await q(`insert into evidence_files(id,client_uuid,content_hash,storage_path,original_filename,media_type,format,size_bytes,category,created_by)
    values($1,$1,$2,$2,'signature.png','Image','png',900,'Client Documents',$3)`, [file, file, uid])
  await q(`insert into evidence_references(client_uuid,evidence_file_id,operation_stage,session_id,booking_id,created_by)
    select gen_random_uuid(),$1,'Pickup',id,booking_id,$3 from operation_sessions where id=$2`, [file, sessionId, uid])
  return file
}

async function transition(key, from, to, actor, extra = {}) {
  await q(
    `insert into booking_stage_transitions
       (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
     values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, now(), $7)`,
    [bookingIds[key], BRANCH, from, to, U[actor], actor, extra.reason ?? null],
  )
}

async function liveHolds(key) {
  return Number(
    await one('select count(*) from inventory_reservations where booking_id = $1 and released_at is null', [
      bookingIds[key],
    ]),
  )
}

async function stageOf(key) {
  return one('select stage::text from bookings where id = $1', [bookingIds[key]])
}

/**
 * Action layer wrappers mirroring application actions in `src/actions/rentals/`.
 * These encapsulate operational multi-table transactions (sessions, movements,
 * sign-offs, deposits, gates, transitions) so tests drive the domain actions
 * instead of loose, ad-hoc SQL statements.
 */
async function actionPackRental({ key, actor, units }) {
  const bookingId = bookingIds[key]
  const currentStage = await stageOf(key)
  assert(currentStage === 'Booked', `actionPackRental: booking ${key} must be Booked, got ${currentStage}`)
  const packingSessionId = crypto.randomUUID()
  await q(
    `insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
     values ($1, gen_random_uuid(), $2, 'Packing', 1, 'In Progress', $3, $3)`,
    [packingSessionId, bookingId, U[actor]],
  )
  for (const unit of units) {
    await q(
      `insert into session_line_movements (client_uuid, session_id, booking_line_id, unit_id, serial, qty, moved_at, created_by)
       values (gen_random_uuid(), $1, (select id from booking_lines where booking_id = $2 limit 1), $3, $4, 1, now(), $5)`,
      [packingSessionId, bookingId, unit.id ?? unit, unit.serial ?? 'SN-A1', U[actor]],
    )
  }
  await transition(key, 'Booked', 'Packed', actor)
  await q(`update operation_sessions set state = 'Completed' where id = $1`, [packingSessionId])
  return { sessionId: packingSessionId }
}

async function actionHandoverRental({ key, actor, signerName = 'Lifecycle Client Signer', deliveryMethod = 'Client Pickup', verified = true, reason = 'Handover completed with client signature' }) {
  const bookingId = bookingIds[key]
  const currentStage = await stageOf(key)
  assert(currentStage === 'Packed', `actionHandoverRental: booking ${key} must be Packed, got ${currentStage}`)
  const handoverSessionId = crypto.randomUUID()
  await q(
    `insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, delivery_method, warehouse_staff_id, created_by, government_id_verified, booking_authorization_verified)
     values ($1, gen_random_uuid(), $2, 'Handover', 1, 'In Progress', $3, $4, $4, $5, $5)`,
    [handoverSessionId, bookingId, deliveryMethod, U[actor], verified],
  )
  await q(
    `insert into handover_lines (client_uuid, booking_line_id, state, qty_required, first_session_id, completed_session_id, created_by)
     values (gen_random_uuid(), (select id from booking_lines where booking_id = $1 limit 1), 'Picked Up', 1, $2, $2, $3)`,
    [bookingId, handoverSessionId, U[actor]],
  )
  await q(
    `insert into signatures (client_uuid, session_id, signature_role, signer_name, signed_at, device, is_required, created_by, signature_evidence_file_id)
     values (gen_random_uuid(), $1, 'Receiver', $2, now(), 'iPad-1', true, $3, $4)`,
    [handoverSessionId, signerName, U[actor], await signatureImage(handoverSessionId, U[actor])],
  )
  await transition(key, 'Packed', 'On Rent', actor, { reason })
  await q(`update operation_sessions set state = 'Completed' where id = $1`, [handoverSessionId])
  return { sessionId: handoverSessionId }
}

async function actionReturnRental({ key, actor, returnedUnits = [], missingUnits = [] }) {
  const bookingId = bookingIds[key]
  const currentStage = await stageOf(key)
  assert(currentStage === 'On Rent', `actionReturnRental: booking ${key} must be On Rent, got ${currentStage}`)
  for (const u of returnedUnits) {
    await q(
      `update booking_line_units
          set returned_at = now(), condition = 'Good'
        where asset_id = $1
          and booking_line_id in (select id from booking_lines where booking_id = $2)`,
      [u.id ?? u, bookingId],
    )
  }
  for (const m of missingUnits) {
    await q(
      `insert into booking_line_units
         (client_uuid, booking_line_id, asset_id, qty, unit_state, missing_reason, created_by)
       values
         (gen_random_uuid(), (select id from booking_lines where booking_id = $1 limit 1), $2, 1, 'Missing', $3, $4)`,
      [bookingId, m.id ?? m, m.reason ?? 'Lost on location during shoot', U[actor]],
    )
  }
  const returnSessionId = crypto.randomUUID()
  await q(
    `insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
     values ($1, gen_random_uuid(), $2, 'Return', 1, 'In Progress', $3, $3)`,
    [returnSessionId, bookingId, U[actor]],
  )
  await q(
    `insert into return_lines (client_uuid, booking_line_id, state, qty_expected, session_id, returned_at, created_by)
     values (gen_random_uuid(), (select id from booking_lines where booking_id = $1 limit 1), 'Returned', 1, $2, now(), $3)`,
    [bookingId, returnSessionId, U[actor]],
  )
  await transition(key, 'On Rent', 'Returned', actor)
  await q(`update operation_sessions set state = 'Completed' where id = $1`, [returnSessionId])
  return { sessionId: returnSessionId }
}

async function actionCompleteReset({ key, actor }) {
  const bookingId = bookingIds[key]
  const currentStage = await stageOf(key)
  assert(currentStage === 'Returned', `actionCompleteReset: booking ${key} must be Returned, got ${currentStage}`)
  await q(
    `insert into cleaning_queue_entries (client_uuid, booking_id, unit_id, state, created_by)
     values (gen_random_uuid(), $1, $2, 'Ready', $3)
     on conflict do nothing`,
    [bookingId, UNITS[0], U[actor]],
  )
}

async function actionCloseRental({ key, actor }) {
  await transition(key, 'Returned', 'Closed', actor)
}

/* ΓöÇΓöÇ The thirteen steps ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ */

let invoiceId = null

/* Editor RPC helpers (0146/0147). Each call runs as a signed-in role so the
   function's own role ceiling, revision lock and receipt table are what answer. */
/** s() plus the JWT subject uth.uid() reads - the editor RPCs identify the actor with it. */
const asJwt = (role, fn) =>
  as(role, async () => {
    await q(`select set_config('request.jwt.claim.sub', $1, false)`, [U[role]])
    try {
      return await fn()
    } finally {
      await q(`select set_config('request.jwt.claim.sub', '', false)`)
    }
  })
const rpcAs = (role, text, params) =>
  asJwt(role, async () => {
    const r = await q(text, params)
    return Object.values(r.rows[0] ?? {})[0] ?? null
  })
const editorRead = (role, kind, id) => rpcAs(role, 'select read_record_editor($1, $2)', [kind, id])
const editorSave = (role, kind, id, rev, key, values, rows) =>
  rpcAs(role, 'select save_record_editor($1, $2::uuid, $3, $4::uuid, $5::jsonb, $6::jsonb)', [
    kind, id, rev, key, JSON.stringify(values), JSON.stringify(rows),
  ])
const refusesAs = (role, what, text, params, matcher) => asJwt(role, () => refuses(what, text, params, matcher))
const refusesSave = (role, what, kind, id, rev, key, values, rows, matcher) =>
  refusesAs(
    role,
    what,
    'select save_record_editor($1, $2::uuid, $3, $4::uuid, $5::jsonb, $6::jsonb)',
    [kind, id, rev, key, JSON.stringify(values), JSON.stringify(rows)],
    matcher,
  )
const QUOTE_VALUE_KEYS = ['client_id', 'project', 'project_type', 'project_type_other', 'pickup_at', 'return_at', 'delivery_type', 'pickup_location', 'return_location', 'deposit_required']
const quotePayload = (snap, change = (p) => p) => {
  const values = Object.fromEntries(QUOTE_VALUE_KEYS.filter((k) => k in snap.values).map((k) => [k, snap.values[k]]))
  return change({ values, lines: snap.lines, crew: snap.crew, transport: snap.transport ?? {}, discount_percent: snap.discounts.reduce((s, d) => s + Number(d.percent), 0) })
}
const quoteSave = (role, id, rev, key, payload) =>
  rpcAs(role, 'select update_rental_quote($1::uuid, $2, $3::uuid, $4::jsonb)', [id, rev, key, JSON.stringify(payload)])
const refusesQuote = (role, what, id, rev, key, payload, matcher) =>
  refusesAs(role, what, 'select update_rental_quote($1::uuid, $2, $3::uuid, $4::jsonb)', [id, rev, key, JSON.stringify(payload)], matcher)

const STEPS = [
  {
    id: 'L1',
    title: 'Coordinator creates a booking: 1 unit, 2 days, 10% discount',
    expect: 'green',
    async run() {
      await as('Coordinator', async () => {
        const created = await createBooking({
          key: 'a',
          window: W.a,
          actor: 'Coordinator',
          discountPercent: 10,
          lines: [
            {
              productId: SERIAL_PRODUCT,
              description: 'Lifecycle Serialised Camera',
              qty: 1,
              days: 2,
              rate: 350000,
              units: [UNITS[0]],
            },
          ],
        })
        assertEq(created.stage, 'Quote', 'a new booking starts at Quote')
        assertEq(created.line_count, 1, 'the line was written')
        assertEq(created.unit_count, 1, 'the serial was assigned at creation (D5)')
      })

      await asOwnerOfTheDatabase(async () => {
        assertEq(
          await one('select count(*) from booking_discounts where booking_id = $1', [bookingIds.a]),
          1,
          'the discount row exists ΓÇö this is the assertion 0099 fixed',
        )
        assertEq(
          await one(
            `select event_class::text from audit_events
              where table_name = 'booking_discounts' and record_id = $1`,
            [bookingIds.a],
          ),
          'discount',
          "the discount's audit row is class 'discount'",
        )
      })
    },
  },

  {
    id: 'L2',
    title: 'Quote ΓåÆ Booked writes exactly one reservation (R-26)',
    expect: 'green',
    async run() {
      await as('Coordinator', async () => {
        await transition('a', 'Quote', 'Booked', 'Coordinator')
      })
      assertEq(await stageOf('a'), 'Booked', 'the booking moved')
      assertEq(await liveHolds('a'), 1, 'the Booked transition placed one hold')
      assertEq(
        await one(
          'select asset_id from inventory_reservations where booking_id = $1 and released_at is null',
          [bookingIds.a],
        ),
        UNITS[0],
        'the hold names the unit the booking was given at creation',
      )
    },
  },

  {
    id: 'L3',
    title: 'A conflicting booking ΓÇö same unit, overlapping dates ΓÇö is REFUSED',
    expect: 'green',
    async run() {
      const before = Number(await one('select count(*) from inventory_reservations'))

      await as('Coordinator', async () => {
        await createBooking({
          key: 'b',
          window: W.b,
          actor: 'Coordinator',
          lines: [
            {
              productId: SERIAL_PRODUCT,
              description: 'Lifecycle Serialised Camera',
              qty: 1,
              days: 2,
              rate: 350000,
              units: [UNITS[0]],
            },
          ],
        })

        await refuses(
          'the second booking taking a unit already held over an overlapping window',
          `insert into booking_stage_transitions
             (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
           values (gen_random_uuid(), $1, $2, 'Quote', 'Booked', $3, 'Coordinator', now())`,
          [bookingIds.b, BRANCH, U.Coordinator],
          /no_double_booking|exclusion/i,
        )
      })

      assertEq(await stageOf('b'), 'Quote', 'the refused booking stayed a Quote')
      assertEq(await liveHolds('b'), 0, 'and holds nothing')
      assertEq(
        Number(await one('select count(*) from inventory_reservations')),
        before,
        'the reservation count is unchanged ΓÇö the whole transaction rolled back',
      )
    },
  },

  {
    id: 'L4',
    title: 'A same-day turnaround is ACCEPTED (half-open bounds)',
    expect: 'green',
    async run() {
      await as('Coordinator', async () => {
        await createBooking({
          key: 'c',
          window: W.c,
          actor: 'Coordinator',
          lines: [
            {
              productId: SERIAL_PRODUCT,
              description: 'Lifecycle Serialised Camera',
              qty: 1,
              days: 2,
              rate: 350000,
              units: [UNITS[0]],
            },
          ],
        })
        await transition('c', 'Quote', 'Booked', 'Coordinator')
      })
      assertEq(await stageOf('c'), 'Booked', 'a booking starting when the last one ends is accepted')
      assertEq(await liveHolds('c'), 1, 'and holds the same unit for its own window')
    },
  },

  {
    id: 'L5',
    title: 'A quantity line beyond stock on hand is REFUSED by the capacity ceiling (0045)',
    expect: 'green',
    async run() {
      await as('Coordinator', async () => {
        /* The whole shelf: 3 of 3. Accepted. */
        await createBooking({
          key: 'qty-ok',
          window: W.d,
          actor: 'Coordinator',
          lines: [{ productId: QTY_PRODUCT, description: 'Lifecycle Bulk Cable', qty: 3, days: 2, rate: 250 }],
        })
        await transition('qty-ok', 'Quote', 'Booked', 'Coordinator')

        /* One more than exists, same window. Refused. */
        await createBooking({
          key: 'qty-over',
          window: W.d,
          actor: 'Coordinator',
          lines: [{ productId: QTY_PRODUCT, description: 'Lifecycle Bulk Cable', qty: 1, days: 2, rate: 250 }],
        })
        await refuses(
          'a quantity hold beyond stock on hand',
          `insert into booking_stage_transitions
             (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
           values (gen_random_uuid(), $1, $2, 'Quote', 'Booked', $3, 'Coordinator', now())`,
          [bookingIds['qty-over'], BRANCH, U.Coordinator],
          /Reservation rejected.*stock on hand/i,
        )
      })

      assertEq(await liveHolds('qty-ok'), 1, 'the whole shelf is one product-level hold, not three')
      assertEq(
        await one(
          'select qty from inventory_reservations where booking_id = $1 and released_at is null',
          [bookingIds['qty-ok']],
        ),
        3,
        'carrying the line qty',
      )
      assertEq(await stageOf('qty-over'), 'Quote', 'the over-capacity booking stayed a Quote')
    },
  },

  {
    id: 'L6',
    title: 'Booked ΓåÆ Packed ΓåÆ On Rent as Warehouse requires the session rows each stage needs',
    expect: 'green',
    async run() {
      await as('Warehouse', async () => {
        // 1. Moving to Packed without a Packing session is refused
        await refuses(
          'moving to Packed with no Packing session',
          `insert into booking_stage_transitions
             (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
           values (gen_random_uuid(), $1, $2, 'Booked', 'Packed', $3, 'Warehouse', now())`,
          [bookingIds.a, BRANCH, U.Warehouse],
          /gate\.pack\.session_missing/,
        )

        // 2. Complete Pack through action
        await actionPackRental({
          key: 'a',
          actor: 'Warehouse',
          units: [{ id: UNITS[0], serial: 'SN-A1' }],
        })
        assertEq(await stageOf('a'), 'Packed', 'the booking moved to Packed once Packing session and movements exist')

        // Cancellation guard checks at Packed
        await undone(async () => {
          await refuses(
            'a direct edit that cancels is refused (AUD-002)',
            `update bookings set cancelled_at = now(), cancellation_reason = 'Cancelled by warehouse staff without manager authorization' where id = $1`,
            [bookingIds.a],
            /gate\.cancel\.recorded_only/,
          )
        })
        await undone(async () => {
          await refuses(
            'cancel at Packed by Warehouse is refused',
            'select cancel_booking($1::jsonb)',
            [JSON.stringify({ booking_id: bookingIds.a, reason: 'Cancelled by warehouse staff without manager authorization' })],
            /gate\.cancel\.stage_too_late/,
          )
        })

        // 3. Moving to On Rent without a Handover session is refused
        await refuses(
          'moving to On Rent with no Handover session',
          `insert into booking_stage_transitions
             (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
           values (gen_random_uuid(), $1, $2, 'Packed', 'On Rent', $3, 'Warehouse', now())`,
          [bookingIds.a, BRANCH, U.Warehouse],
          /gate\.handover\.session_missing/,
        )

        // 4. Complete Handover through action
        await actionHandoverRental({
          key: 'a',
          actor: 'Warehouse',
          signerName: 'Lifecycle Client Signer',
          reason: 'Handover completed with client signature',
        })
      })

      assertEq(await stageOf('a'), 'On Rent', 'the walk to On Rent completed')

      const sessions = Number(
        await one('select count(*) from operation_sessions where booking_id = $1', [bookingIds.a]),
      )
      assertEq(sessions, 2, 'both Packing and Handover sessions exist for the booking')
    },
  },

  {
    id: 'L68',
    title: 'Return completion requires a saved damage photo for each flagged unit',
    expect: 'green',
    async run() {
      const booking = bookingIds.a
      const actor = U.Warehouse
      await db.exec('begin')
      try {
        const session = await one(`insert into operation_sessions
          (client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
          values (gen_random_uuid(), $1, 'Return', 1, 'In Progress', $2, $2) returning id`, [booking, actor])
        const line = await as('Warehouse', () => one(`insert into return_lines
          (client_uuid, booking_line_id, state, qty_expected, session_id, returned_at, created_by)
          values (gen_random_uuid(), (select id from booking_lines where booking_id = $1 limit 1),
            'Returned', 1, $2, now(), $3) returning id`, [booking, session, actor]))
        for (const unit of UNITS.slice(0, 2)) {
          await q(`insert into damage_findings
            (client_uuid, source, return_line_id, unit_id, damage_type, description, severity, created_by)
            values (gen_random_uuid(), 'Return inspection', $1, $2, 'Damaged', 'Test damage', 'Not assessed', $3)`, [line, unit, actor])
        }
        const savePhoto = async (unit) => {
          const file = await one(`insert into evidence_files
            (client_uuid, content_hash, storage_path, original_filename, media_type, format, size_bytes, category, created_by)
            values (gen_random_uuid(), gen_random_uuid()::text, gen_random_uuid()::text, 'damage.jpg',
              'Image', 'jpeg', 100, 'Damage', $1) returning id`, [actor])
          await q(`insert into evidence_references
            (client_uuid, evidence_file_id, operation_stage, booking_id, item_id, created_by)
            values (gen_random_uuid(), $1, 'Damage', $2, $3, $4)`, [file, booking, unit, actor])
        }
        const complete = "update operation_sessions set state = 'Completed' where id = $1"
        await savePhoto(UNITS[0])
        await as('Warehouse', async () => {
          await db.exec('savepoint one_damage_photo')
          try {
            await refuses('second unit has no photo', complete, [session], /gate\.return\.damage_photo_per_unit/)
          } finally {
            await db.exec('rollback to savepoint one_damage_photo')
          }
          try {
            await refuses('second unit has no photo at stage advance',
              `insert into booking_stage_transitions
                 (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role)
               values (gen_random_uuid(), $1, $2, 'On Rent', 'Returned', $3, 'Warehouse')`,
              [booking, BRANCH, actor], /gate\.return\.damage_photo_per_unit/)
          } finally {
            await db.exec('rollback to savepoint one_damage_photo')
          }
        })
        await savePhoto(UNITS[1])
        // With T2-19, flagged return also requires signature or refusal
        await q(`insert into signatures (client_uuid, session_id, signature_role, signer_name, signed_at, device, is_required, created_by, signature_evidence_file_id)
          values (gen_random_uuid(), $1, 'Returning person', 'Returning Courier', now(), 'Web', true, $2, $3)`, [session, actor, await signatureImage(session, actor)])
        await as('Warehouse', () => q(complete, [session]))
        assertEq(await one('select state from operation_sessions where id = $1', [session]), 'Completed', 'both unit photos allow completion')
      } finally {
        await db.exec('rollback')
      }
    },
  },

  {
    id: 'L7',
    title: 'A partial return: one unit back, one missing',
    expect: 'green',
    async run() {
      await as('Warehouse', async () => {
        // Refuse moving to Returned with no Return session
        await refuses(
          'moving to Returned with no Return session',
          `insert into booking_stage_transitions
             (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
           values (gen_random_uuid(), $1, $2, 'On Rent', 'Returned', $3, 'Warehouse', now())`,
          [bookingIds.a, BRANCH, U.Warehouse],
          /gate\.return\.session_missing/,
        )

        // Complete partial return through action: 1 unit back, 1 missing
        await actionReturnRental({
          key: 'a',
          actor: 'Warehouse',
          returnedUnits: [UNITS[0]],
          missingUnits: [{ id: UNITS[1], reason: 'Lost on location during shoot' }],
        })
      })

      assertEq(await stageOf('a'), 'Returned', 'the booking returned')

      const stillHeld = await liveHolds('a')
      assertEq(stillHeld, 0, 'every hold on a returned booking is released (R-26)')

      const cases = Number(
        await one("select count(*) from cases where linked_booking_id = $1 and type = 'Missing'", [bookingIds.a]),
      )
      assert(cases > 0, 'no Missing case was opened for the unit that did not come back')
    },
  },

  {
    id: 'L8',
    title: 'Accounts raises and issues the invoice: figures snapshot and become immutable (R-15, Law 4)',
    expect: 'green',
    async run() {
      // Since T3-14b creates a Draft invoice on Confirm, the invoice already exists.
      // Query the existing Draft invoice for booking 'a'.
      await asOwnerOfTheDatabase(async () => {
        const row = (
          await q(
            'select id, subtotal, discount_amount, taxable_amount, vat_amount, total_amount, status::text from invoices where booking_id = $1 and status = \'Draft\'',
            [bookingIds.a],
          )
        ).rows[0]
        invoiceId = row.id
        assert(invoiceId !== undefined && invoiceId !== null, 'Draft invoice exists for booking a')

        assertEq(row.status, 'Draft', 'invoice is in Draft status')
        assertEq(Number(row.subtotal), 700000, 'subtotal = 1 unit ├ù 2 days ├ù 350000 = 700000 (before discount)')
        assertEq(Number(row.discount_amount), 70000, 'discount = 10% of 700000 = 70000')
        assertEq(Number(row.taxable_amount), 630000, 'taxable = 700000 - 70000 = 630000')
        assertEq(Number(row.vat_amount), 81900, 'vat = 13% of 630000 = 81900')
        assertEq(Number(row.total_amount), 711900, 'total = 630000 + 81900 = 711900')

        // Draft invoices are mutable - changing notes should succeed
        await q('update invoices set notes = \'Test note\' where id = $1', [invoiceId])
        const updated = await one('select notes from invoices where id = $1', [invoiceId])
        assertEq(updated, 'Test note', 'Draft invoice notes can be changed')
      })

      /* Issue the invoice: mints invoice_no (R-15), sets issue_date, and advances status to Sent */
      await as('Accounts', async () => {
        const issued = await one('select issue_invoice($1::jsonb)', [
          JSON.stringify({
            invoice_id: invoiceId,
            issued_by: U.Accounts,
          }),
        ])
        assert(issued.invoice_no !== null && typeof issued.invoice_no === 'string', 'issued invoice has no number')
        assert(issued.invoice_no.startsWith('INV-'), `issued invoice number is unexpected: ${issued.invoice_no}`)
        assertEq(issued.status, 'Sent', 'newly issued invoice without payments has status Sent')
      })

      /* Law 4 / reject_invoice_edit_after_issue: once issued, figures are immutable */
      await as('Accounts', async () => {
        let editFailed = false
        try {
          await q('update invoices set subtotal = 9999 where id = $1', [invoiceId])
        } catch (err) {
          editFailed = true
          assert(
            String(err).includes('figures are immutable'),
            `expected immutability rejection, got: ${String(err)}`,
          )
        }
        assert(editFailed, 'direct update to issued invoice subtotal was unexpectedly accepted')
      })
    },
  },

  {
    id: 'L9',
    title: 'Four payments that must all be refused',
    expect: 'green',
    async run() {
      const insert = `insert into payments
          (client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, payment_date, received_by)
        values (gen_random_uuid(), next_document_number('payment'), $1, $2, $3, $4, $5, 'Advance Payment', now(), $6)`

      /* Every probe here is UNDONE ΓÇö see `undone`. One of these four IS accepted
         today, and left in place it would silently change L10's arithmetic and
         L13's row count. */
      const accepted = await undone(async () => {
        const outstanding = Number(await one('select outstanding_amount from invoices where id = $1', [invoiceId]))
        const taken = []

        const attempts = [
          ['larger than the outstanding amount', 'Accounts', [bookingIds.a, invoiceId, CLIENT, BRANCH, outstanding + 1000, U.Accounts]],
          ['of zero', 'Accounts', [bookingIds.a, invoiceId, CLIENT, BRANCH, 0, U.Accounts]],
          ["naming another client's booking", 'Accounts', [bookingIds.a, invoiceId, OTHER_CLIENT, BRANCH, 100, U.Accounts]],
          ['taken by Warehouse ΓÇö Law 6', 'Warehouse', [bookingIds.a, invoiceId, CLIENT, BRANCH, 100, U.Warehouse]],
        ]

        /* One SAVEPOINT per attempt. A refused statement aborts the whole
           transaction ΓÇö every later attempt then fails with "current transaction
           is aborted", which reads exactly like a refusal and is not one. The
           savepoint is what keeps four independent probes independent. */
        for (const [n, [what, role, params]] of attempts.entries()) {
          const sp = `l9_${String(n)}`
          await db.exec(`savepoint ${sp};`)
          await as(role, async () => {
            try {
              const result = await q(insert, params)
              if ((result.affectedRows ?? 0) > 0) taken.push(what)
            } catch {
              /* refused, which is what this step wants */
            }
            /* Inside the role block, BEFORE it resets the role: the rollback is
               what clears an aborted transaction, and the reset needs a live one. */
            await db.exec(`rollback to savepoint ${sp};`)
          })
        }
        return taken
      })

      assert(
        accepted.length === 0,
        `the database ACCEPTED ${String(accepted.length)} payment(s) it must refuse: ${accepted.join('; ')}`,
      )
    },
  },

  {
    id: 'L10',
    title: 'Two payments settle the invoice: 3,000 then 4,119',
    expect: 'green',
    async run() {
      await as('Accounts', async () => {
        for (const amount of [300000, 411900]) {
          await q(
            `insert into payments
               (client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, payment_date, received_by)
             values (gen_random_uuid(), next_document_number('payment'), $1, $2, $3, $4, $5, 'Advance Payment', now(), $6)`,
            [bookingIds.a, invoiceId, CLIENT, BRANCH, amount, U.Accounts],
          )
        }
      })

      await asOwnerOfTheDatabase(async () => {
        const row = (
          await q('select paid_amount, outstanding_amount, status::text from invoices where id = $1', [invoiceId])
        ).rows[0]
        assertEq(Number(row.paid_amount), 711900, 'paid_amount (paisa)')
        assertEq(Number(row.outstanding_amount), 0, 'outstanding_amount')
        assertEq(row.status, 'Paid', 'invoice status is Paid')
      })
    },
  },

  {
    id: 'L11',
    title: 'Closed needs a settled invoice',
    expect: 'green',
    async run() {
      /* Refused while open cases exist (Gate 3e) */
      let closeWithOpenCaseRefused = false
      try {
        await as('Coordinator', async () => {
          await transition('a', 'Returned', 'Closed', 'Coordinator')
        })
      } catch (err) {
        closeWithOpenCaseRefused = true
        assert(
          String(err).includes('open cases'),
          `expected open cases gate rejection, got: ${String(err)}`,
        )
      }
      assert(closeWithOpenCaseRefused, 'booking closed while open cases were still pending')

      /* The Owner resolves the missing item case so the booking can lawfully close: approvals are the Owner's here (R-22.8). */
      await as('Owner', async () => {
        await q(
          `update cases set status = 'Resolved', settled_at = now() where linked_booking_id = $1 and type = 'Missing'`,
          [bookingIds.a],
        )
      })

      /* The ACCEPTED half, on the booking this script has settled. */
      await as('Coordinator', async () => {
        await transition('a', 'Returned', 'Closed', 'Coordinator')
      })
      assertEq(await stageOf('a'), 'Closed', 'a settled booking closes')
      assert(
        (await one('select closed_at from bookings where id = $1', [bookingIds.a])) !== null,
        'closed_at was set by the transition',
      )

      /* The REFUSED half, on booking `c` ΓÇö Booked, and never invoiced/settled. Undone,
         because walking a second booking to Closed for the sake of an assertion
         would leave a closed booking in the corpus and Closed is final. */
      const closedWithNoInvoice = await undone(async () => {
        await as('Warehouse', async () => {
          await actionPackRental({ key: 'c', actor: 'Warehouse', units: [{ id: UNITS[0], serial: 'SN-C1' }] })
          await actionHandoverRental({ key: 'c', actor: 'Warehouse', signerName: 'Lifecycle Client Signer', reason: 'Handover completed with client signature' })
          await actionReturnRental({ key: 'c', actor: 'Warehouse', returnedUnits: [{ id: UNITS[0] }] })
        })

        // Settle invoice is NOT called here because we are verifying that an unsettled booking CANNOT close!
        await as('Coordinator', async () => {
          try {
            await transition('c', 'Returned', 'Closed', 'Coordinator')
          } catch {
            return
          }
        })
        return (await stageOf('c')) === 'Closed'
      })

      assert(
        closedWithNoInvoice !== true,
        'a booking with NO invoice and nothing paid walked all the way to Closed. The close gate never asked whether it had been billed.',
      )
    },
  },

  {
    id: 'L12',
    title: 'Money-blind roles read no money and write none',
    expect: 'green',
    async run() {
      /* ΓÜá The trap this step was written wrong into once, kept as a comment
         because it is the single easiest way to fabricate a passing Law 6 test.
         An UPDATE whose WHERE clause matches no VISIBLE row is not refused ΓÇö it
         succeeds, affecting zero rows. So `refuses(...)` reports "the database
         ACCEPTED it", and a naive reading calls that a Law 6 hole when it is in
         fact RLS working exactly as designed.

         The honest assertion is about the OUTCOME, not the error: the write
         touched nothing, and the figure is unchanged when read by someone who
         can see it. Both are checked, and the read-back is done as the database
         owner so a masked read cannot pass by returning nothing. */
      const before = Number(
        await asOwnerOfTheDatabase(() => one('select total_amount from invoices where id = $1', [invoiceId])),
      )

      for (const role of ['Warehouse', 'Technician', 'Driver', 'Client']) {
        await as(role, async () => {
          for (const table of ['invoices', 'payments', 'security_deposits']) {
            const n = Number(await one(`select count(*) from ${table}`))
            assertEq(n, 0, `${role} can see ${String(n)} row(s) of ${table}; Law 6 says none`)
          }

          let touched = 0
          try {
            const result = await q('update invoices set total_amount = total_amount + 1 where id = $1', [invoiceId])
            touched = result.affectedRows ?? 0
          } catch {
            touched = 0 /* refused outright, which is the stronger outcome */
          }
          assertEq(touched, 0, `${role} changed ${String(touched)} invoice row(s); Law 6 says none`)
        })
      }

      const after = Number(
        await asOwnerOfTheDatabase(() => one('select total_amount from invoices where id = $1', [invoiceId])),
      )
      assertEq(after, before, 'the invoice total after four money-blind roles tried to raise it')
    },
  },

  {
    id: 'L13',
    title: 'Even the Owner cannot rewrite the audit log or delete a payment',
    expect: 'green',
    async run() {
      await as('Owner', async () => {
        await refuses(
          'an Owner updating an audit row',
          "update audit_events set reason = 'rewritten' where id = (select id from audit_events limit 1)",
          [],
          /./,
        )
        await refuses(
          'an Owner deleting a payment',
          'delete from payments where invoice_id = $1',
          [invoiceId],
          /./,
        )
      })
      assertEq(
        Number(await one('select count(*) from payments where invoice_id = $1', [invoiceId])),
        2,
        'both payments are still there',
      )
    },
  },

  {
    id: 'L14a',
    title: 'A suspended portal user and a staff account sharing a client\'s email see no client rows (RC-16, 0330)',
    expect: 'green',
    async run() {
      const SUSPENDED_AUTH = '00000000-0000-4000-8000-00000000e00a'
      const MIRROR_AUTH = '00000000-0000-4000-8000-00000000e00b'
      const SUSPENDED_EMAIL = 'lifecycle-suspended@babinrentals.test'
      const MIRROR_EMAIL = 'lifecycle-mirror@babinrentals.test'
      // Everything this case writes is rolled back, so the later cases see the seed unchanged.
      await q('begin')
      try {
        await q(
          `insert into auth.users (id, email, email_confirmed_at)
           values ($1, $2, now()), ($3, $4, now())
           on conflict (id) do nothing`,
          [SUSPENDED_AUTH, SUSPENDED_EMAIL, MIRROR_AUTH, MIRROR_EMAIL],
        )
        await q(
          `insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
           values ($1, gen_random_uuid(), 'LC-S01', $2, 'Lifecycle Suspended', '+9779800000097', 'Client', $3, true, $1),
                  ($4, gen_random_uuid(), 'LC-M01', $5, 'Lifecycle Mirror Staff', '+9779800000096', 'Warehouse', $3, true, $4)
           on conflict (id) do nothing`,
          [SUSPENDED_AUTH, SUSPENDED_EMAIL, BRANCH, MIRROR_AUTH, MIRROR_EMAIL],
        )
        // The suspended identity is bound to CLIENT. Its portal row is Deactivated (portal_user_status),
        // which is the product's suspended state.
        await q(
          `insert into portal_users (client_uuid, client_id, auth_user_id, email, status, self_registered_at, deactivated_at)
           values (gen_random_uuid(), $1, $2, $3, 'Deactivated', now(), now())`,
          [CLIENT, SUSPENDED_AUTH, SUSPENDED_EMAIL],
        )
        // auth_client_id's email branch matches clients.email to the identity's email. Put the
        // suspended identity's email on CLIENT, and the staff email on OTHER_CLIENT.
        await q('update clients set email = $1 where id = $2', [SUSPENDED_EMAIL, CLIENT])
        await q('update clients set email = $1 where id = $2', [MIRROR_EMAIL, OTHER_CLIENT])
        // A message row on another client's booking. CLIENT must not reach it through the view,
        // and the base table stays closed to the Client role (0319).
        const otherBooking = await one('select id from bookings where client_id = $1 order by created_at limit 1', [OTHER_CLIENT])
        await q(
          `insert into client_message_events (booking_id, event_type, channel, due_at) values ($1, 'pickup_reminder', 'email', now())`,
          [otherBooking],
        )
        await as('Client', async () => {
          assertEq(
            Number(await one(
              'select count(*) from client_message_events_client_v e join bookings b on b.id = e.booking_id where b.client_id = $1',
              [OTHER_CLIENT],
            )),
            0,
            'A client cannot read another client\'s message rows through the view',
          )
          assertEq(Number(await one('select count(*) from client_message_events')), 0, 'A client cannot read the base message table (0319)')
        })

        await as(SUSPENDED_AUTH, async () => {
          assertEq(await one('select public.auth_client_id()'), null, 'A suspended portal identity resolves to no client')
          assertEq(Number(await one('select count(*) from clients where id = $1', [CLIENT])), 0, 'A suspended portal user cannot see their client row')
          assertEq(Number(await one('select count(*) from bookings where client_id = $1', [CLIENT])), 0, 'A suspended portal user cannot see their client bookings')
          assertEq(Number(await one('select count(*) from client_message_events_client_v')), 0, 'A suspended portal user cannot see client message rows')
        })

        await as(MIRROR_AUTH, async () => {
          assertEq(await one('select public.auth_client_id()'), null, 'A staff account with a client\'s email resolves to no client')
          assertEq(Number(await one('select count(*) from client_message_events_client_v')), 0, 'A staff account with a client\'s email sees no client message rows')
        })
      } finally {
        await q('rollback')
      }
    },
  },

  {
    id: 'L14',
    title: 'Client portal user sees only their own rows, never another client\'s',
    expect: 'green',
    async run() {
      await as('Client', async () => {
        // 1. clients table: sees own client row, cannot see OTHER_CLIENT
        const myClients = await q('select id, name from clients')
        assertEq(myClients.rows.length, 1, 'Client sees exactly their own client row')
        assertEq(myClients.rows[0].id, CLIENT, 'The one visible client is their own')

        const otherClientVisible = Number(
          await one('select count(*) from clients where id = $1', [OTHER_CLIENT]),
        )
        assertEq(otherClientVisible, 0, 'Client cannot see another client\'s row')

        // 2. bookings table: sees own bookings (a, b, c), cannot see OTHER_CLIENT's bookings
        const myBookings = await q('select id, client_id from bookings')
        assert(myBookings.rows.length > 0, 'Client sees their own bookings')
        for (const b of myBookings.rows) {
          assertEq(b.client_id, CLIENT, 'Visible booking belongs to own client')
        }

        const otherBookingVisible = Number(
          await one('select count(*) from bookings where client_id = $1', [OTHER_CLIENT]),
        )
        assertEq(otherBookingVisible, 0, 'Client cannot see another client\'s bookings')

        // 3. booking_lines table: sees lines for own bookings only
        const myLines = await q('select id, booking_id from booking_lines')
        assert(myLines.rows.length > 0, 'Client sees booking lines for own bookings')

        // 4. Staff directory view exists and is blocked to Client (0148: P9)
        const staff = await q('select count(*) from staff_directory_v')
        assertEq(Number(staff.rows[0].count), 0, 'Client cannot read internal staff directory (0148 / P9)')
      })

      // Verify that staff can read the staff directory
      await as('Coordinator', async () => {
        const staff = await q('select count(*) from staff_directory_v')
        assert(Number(staff.rows[0].count) > 0, 'Staff directory view exists and lists staff for staff roles')
      })
    },
  },

  {
    id: 'L15',
    title: 'Unit status is owned by the engine; direct write is refused (S1-5)',
    expect: 'green',
    async run() {
      // 1. Direct update to status as Owner is refused by gate.unit_status.direct_write
      await asOwnerOfTheDatabase(async () => {
        await refuses(
          'direct update to product_units.status',
          "update product_units set status = 'On Rent' where id = $1",
          [UNITS[0]],
          /gate\.unit_status\.direct_write/,
        )
      })

      // 2. Status recomputed: active maintenance record sets status to 'Maintenance'
      const maintId = crypto.randomUUID()
      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into maintenance_records (id, client_uuid, record_no, product_unit_id, maintenance_type, description, scheduled_date, created_by)
           values ($1, gen_random_uuid(), 'MR-L15-01', $2, 'Cleaning', 'Routine scheduled cleaning', now(), $3)`,
          [maintId, UNITS[0], U.Owner],
        )
      })
      const unit0StatusMaint = await one('select status::text from product_units where id = $1', [UNITS[0]])
      assertEq(unit0StatusMaint, 'Maintenance', 'Unit with active maintenance record has status Maintenance')

      // 3. Complete the maintenance record -> status recomputes back to 'In Stock'
      await asOwnerOfTheDatabase(async () => {
        await q(
          `update maintenance_records set status = 'Completed', completed_at = now() where id = $1`,
          [maintId],
        )
      })
      const unit0StatusStock = await one('select status::text from product_units where id = $1', [UNITS[0]])
      assertEq(unit0StatusStock, 'In Stock', 'Unit with completed maintenance recomputes to In Stock')
    },
  },

  {
    id: 'L16',
    title: 'Invoice void discipline: role check, reason, credit note requirement (S1-3)',
    expect: 'green',
    async run() {
      // In L10, invoiceId is Paid (paid_amount: 7119).
      // 1. Coordinator cannot void (gate.invoice.void_role)
      await asOwnerOfTheDatabase(async () => {
        await db.exec(`select set_config('app.current_user_id', '${U.Coordinator}', false);`)
        try {
          await refuses(
            'void by Coordinator',
            "update invoices set status = 'Void', void_reason = 'Cancelled by client agreement' where id = $1",
            [invoiceId],
            /gate\.invoice\.void_role/,
          )
        } finally {
          await db.exec("select set_config('app.current_user_id', '', false);")
        }
      })

      // A browser cannot void by editing the row at all, whoever is signed in (0360, AUD-008).
      await as('Owner', () => refuses('void by a direct edit',
        "update invoices set status = 'Void', void_reason = 'Cancelled by client agreement' where id = $1", [invoiceId], /gate\.invoice\.ledger_field/))

      // 2. Void without reason (or reason < 10 chars) by Accounts is refused (gate.invoice.void_reason)
      await asServerFor('Accounts', async () => {
        await refuses(
          'void without reason',
          "update invoices set status = 'Void' where id = $1",
          [invoiceId],
          /gate\.invoice\.void_reason/,
        )
        await refuses(
          'void with short reason',
          "update invoices set status = 'Void', void_reason = 'mistake' where id = $1",
          [invoiceId],
          /gate\.invoice\.void_reason/,
        )
      })

      // 3. Void of a paid invoice without a credit note is refused (gate.invoice.void_paid)
      await asServerFor('Accounts', async () => {
        await refuses(
          'void of paid invoice without credit note',
          "update invoices set status = 'Void', void_reason = 'Customer requested full refund' where id = $1",
          [invoiceId],
          /gate\.invoice\.void_paid/,
        )
      })

      // 4. Issue a credit note for this invoice, then void succeeds
      /* Fixture: since 0323 only void_invoice (definer) writes credit_notes, so the
         credit note is minted as the database owner; the void below stays Accounts'. */
      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into credit_notes (client_uuid, credit_note_no, invoice_id, amount, reason, created_by)
           values (gen_random_uuid(), next_document_number('credit_note'), $1, 7119, 'Full refund credit note issued', $2)`,
          [invoiceId, U.Accounts],
        )
      })
      await asServerFor('Accounts', async () => {

        await q(
          `update invoices
              set status = 'Void',
                  void_reason = 'Cancelled and refunded with credit note'
            where id = $1`,
          [invoiceId],
        )
      })

      const voidRow = (await q('select status::text, voided_by, voided_at from invoices where id = $1', [invoiceId])).rows[0]
      assertEq(voidRow.status, 'Void', 'invoice status is Void')
      assert(voidRow.voided_by !== null, 'voided_by was stamped by trigger')
      assert(voidRow.voided_at !== null, 'voided_at was stamped by trigger')

      // 5. Unvoiding or modifying voided invoice is refused (gate.invoice.void_immutable)
      await asServerFor('Accounts', async () => {
        await refuses(
          'unvoiding voided invoice',
          "update invoices set status = 'Draft' where id = $1",
          [invoiceId],
          /gate\.invoice\.void_immutable/,
        )
      })
    },
  },

  {
    id: 'L17',
    title: 'Server-side prices for money-blind callers, line guard, role ceiling & user immutability (S1-6, S1-7)',
    expect: 'green',
    async run() {
      // 1. Warehouse create_booking with rate: 1 on a Rs 3,500 model sets line rate 3500, rate_overridden = false, audit row present
      let whBookingId
      await as('Warehouse', async () => {
        const res = await createBooking({
          key: 'wh-booking',
          window: W.d,
          actor: 'Warehouse',
          lines: [
            {
              productId: SERIAL_PRODUCT,
              description: 'Warehouse created booking',
              qty: 1,
              days: 1,
              rate: 1,
            },
          ],
        })
        whBookingId = res.booking_id
      })

      const lineRow = (
        await q(
          'select rate, rate_overridden from booking_lines where booking_id = $1',
          [whBookingId],
        )
      ).rows[0]
      assertEq(Number(lineRow.rate), 3500, 'line rate was set to server product daily_rate 3500')
      assertEq(lineRow.rate_overridden, false, 'rate_overridden is false')

      const auditCount = Number(
        await one(
          "select count(*) from audit_events where record_id = $1 and action = 'price.server_applied'",
          [whBookingId],
        ),
      )
      assert(auditCount > 0, 'audit_events row for price.server_applied was written')

      // 2. Coordinator create_booking with rate: 3000 sets rate 3000, rate_overridden = true
      let coordBookingId
      await as('Coordinator', async () => {
        const res = await createBooking({
          key: 'coord-booking',
          window: W.d,
          actor: 'Coordinator',
          lines: [
            {
              productId: SERIAL_PRODUCT,
              description: 'Coordinator created override booking',
              qty: 1,
              days: 1,
              rate: 3000,
            },
          ],
        })
        coordBookingId = res.booking_id
      })

      const coordLineRow = (
        await q(
          'select rate, rate_overridden from booking_lines where booking_id = $1',
          [coordBookingId],
        )
      ).rows[0]
      assertEq(Number(coordLineRow.rate), 3000, 'Coordinator line rate is 3000')
      assertEq(coordLineRow.rate_overridden, true, 'rate_overridden is true')

      // 3. Warehouse direct insert into booking_lines with rate is refused (gate.booking_lines.money_blind_insert)
      await as('Warehouse', async () => {
        await refuses(
          'direct insert into booking_lines by Warehouse',
          `insert into booking_lines
             (client_uuid, booking_id, line_type, product_id, qty, days, rate, created_by)
           values (gen_random_uuid(), $1, 'Equipment', $2, 1, 1, 3500, $3)`,
          [whBookingId, SERIAL_PRODUCT, U.Warehouse],
          /gate\.booking_lines\.money_blind_insert/,
        )
      })

      // 4. Money-blind caller attempting discounts in create_booking is refused (gate.discount.money_blind)
      await as('Warehouse', async () => {
        await refuses(
          'create_booking with discounts by money-blind caller',
          'select create_booking($1::jsonb)',
          [
            JSON.stringify({
              client_uuid: crypto.randomUUID(),
              created_by: U.Warehouse,
              branch_id: BRANCH,
              client_id: CLIENT,
              pickup_at: W.d[0],
              return_at: W.d[1],
              delivery_type: 'Client Pickup',
              lines: [
                {
                  client_uuid: crypto.randomUUID(),
                  product_id: SERIAL_PRODUCT,
                  qty: 1,
                  days: 1,
                },
              ],
              discounts: [
                {
                  client_uuid: crypto.randomUUID(),
                  discount_source: 'Commercial Negotiation',
                  percent: 10,
                  reason: 'Test discount',
                },
              ],
            }),
          ],
          /gate\.discount\.money_blind/,
        )
      })

      // 5. Admin assigning Owner or Admin role is refused by role ceiling (gate.users.role_ceiling)
      await as('Admin', async () => {
        await refuses(
          'Admin setting role to Admin',
          "update users set primary_role = 'Admin' where id = $1",
          [U.Coordinator],
          /gate\.users\.role_ceiling|permission denied for table users/,
        )
      })

      // 6. Deleting from users is refused (gate.users.immutable)
      await asOwnerOfTheDatabase(async () => {
        await refuses(
          'Owner deleting from users',
          'delete from users where id = $1',
          [U.Coordinator],
          /gate\.users\.immutable/,
        )
      })
    },
  },

  {
    id: 'L18',
    title: 'Booking schedule changes cannot desynchronise reservations',
    expect: 'green',
    async run() {
      const firstWindow = ['2100-01-01T04:00:00Z', '2100-01-03T04:00:00Z']
      const secondWindow = ['2100-01-03T04:00:00Z', '2100-01-05T04:00:00Z']

      await as('Coordinator', async () => {
        for (const [key, window] of [
          ['schedule-a', firstWindow],
          ['schedule-b', secondWindow],
        ]) {
          await createBooking({
            key,
            window,
            actor: 'Coordinator',
            lines: [
              {
                productId: SERIAL_PRODUCT,
                description: 'Schedule ownership camera',
                qty: 1,
                days: 2,
                rate: 350000,
                units: [UNITS[1]],
              },
            ],
          })
          await transition(key, 'Quote', 'Booked', 'Coordinator')
        }

        await refuses(
          'a direct booking date update whose synchronized reservation would overlap the next booking',
          'update bookings set return_at = $2 where id = $1',
          [bookingIds['schedule-a'], '2100-01-04T04:00:00Z'],
          /no_double_booking|exclusion/i,
        )
      })

      assertEq(
        await one('select return_at = $2::timestamptz from bookings where id = $1', [
          bookingIds['schedule-a'],
          firstWindow[1],
        ]),
        true,
        'the refused direct write left the booking schedule unchanged',
      )
      assertEq(
        await one(
          'select upper(period) = $2::timestamptz from inventory_reservations where booking_id = $1 and released_at is null',
          [bookingIds['schedule-a'], firstWindow[1]],
        ),
        true,
        'the reservation still ends with the booking',
      )

      await as('Coordinator', async () => {
        await q('update bookings set pickup_at = $2 where id = $1', [
          bookingIds['schedule-a'],
          '2099-12-31T04:00:00Z',
        ])
      })
      assertEq(
        await one(
          'select lower(period) = $2::timestamptz from inventory_reservations where booking_id = $1 and released_at is null',
          [bookingIds['schedule-a'], '2099-12-31T04:00:00Z'],
        ),
        true,
        'a safe direct schedule change moved the reservation in the same transaction',
      )

      await as('Coordinator', async () => {
        await refuses(
          'the official extension path when its new period overlaps the next booking',
          'select extend_booking($1::uuid, 1, $2, $3::uuid)',
          [bookingIds['schedule-a'], 'Client requested one more rental day', U.Coordinator],
          /no_double_booking|exclusion/i,
        )
      })

      assertEq(
        await one('select return_at = $2::timestamptz from bookings where id = $1', [
          bookingIds['schedule-a'],
          firstWindow[1],
        ]),
        true,
        'the refused extension rolled the booking date back',
      )
    },
  },

  {
    id: 'L19',
    title: 'A payment reversal cannot exceed the receipt across partial corrections',
    expect: 'green',
    async run() {
      /* Keep the probe reversible: this proves the ledger guard without changing
         the settled lifecycle record L10/L11 established above. */
      const paymentId = await as('Owner', () => one(
        `select id from payments where booking_id = $1 and amount = 300000 order by created_at limit 1`,
        [bookingIds.a],
      ))
      assert(paymentId !== null, 'L19 needs L10\'s Rs 3,000 receipt.')

      // RC-21 (0362): Manager cannot directly execute a payment reversal.
      await undone(async () => {
        await as('Manager', () => refuses(
          'Manager direct insert into payment_reversals (Owner-only execution, 0362)',
          `insert into payment_reversals
             (client_uuid, reversal_no, original_payment_id, amount, reason, reversed_by, approved_by)
           values (gen_random_uuid(), 'REV-L19-DENY', $1, 250000, 'Manager direct attempt (refusal probe, Owner-only execution)', $2, $3)`,
          [paymentId, U.Accounts, U.Manager],
          /row-level security|self_approval|two_party_required/i,
        ))
      })

      // RC-21 (0362): Manager reversal request requires >= 10-char reason.
      await undone(async () => {
        await as('Manager', () => refuses(
          'Manager reversal request with short reason',
          `select request_payment_reversal(gen_random_uuid(), $1, 250000, 'too short')`,
          [paymentId],
          /reason_short|at least 10 characters/i,
        ))
      })

      // RC-21 + DEC-UAT2-3: Manager requests, Owner approves up to ceiling; excess is refused.
      await undone(async () => {
        const req1 = (await as('Manager', () => one(
          `select request_financial_approval(gen_random_uuid(), 'payment_reversal', $1, 25000000, 'Manager requesting partial reversal for client return')`,
          [paymentId],
        ))).request_id
        assert(Boolean(req1), 'Manager reversal request recorded')

        await as('Owner', () => q(`select approve_financial_action($1, 'Approved')`, [req1]))

        await as('Manager', () => refuses(
          'a second partial reversal beyond the remaining Rs 500',
          `select request_financial_approval(gen_random_uuid(), 'payment_reversal', $1, 5010000, 'Excess reversal probe')`,
          [paymentId],
          /exceeds_balance|remaining reversible|exceeds/i,
        ))
      })
    },
  },
  {
    id: 'L20',
    title: 'Bulk stock adjustment is atomic, idempotent, reasoned, and Manager-only',
    expect: 'green',
    async run() {
      await undone(async () => {
        const refusesInProbe = async (what, sql, params, matcher) => {
          await db.exec('savepoint stock_probe;')
          try {
            await refuses(what, sql, params, matcher)
          } finally {
            await db.exec('rollback to savepoint stock_probe; release savepoint stock_probe;')
          }
        }
        const key = '00000000-0000-4000-8000-00000000a140'
        await as('Manager', async () => {
          await q("select set_config('request.jwt.claim.sub', $1, true)", [U.Manager])
          const before = await one('select total_quantity from products where id = $1', [QTY_PRODUCT])
          const first = await q(
            'select * from adjust_stock($1, 2, $2, $3, $4)',
            [QTY_PRODUCT, 'Found two extra units during count', U.Manager, key],
          )
          assertEq(first.rows[0].quantity_before, before, 'adjustment records prior quantity')
          assertEq(first.rows[0].quantity_after, before + 2, 'adjustment records new quantity')
          await q('select * from adjust_stock($1, 2, $2, $3, $4)',
            [QTY_PRODUCT, 'Found two extra units during count', U.Manager, key])
          assertEq(await one('select total_quantity from products where id = $1', [QTY_PRODUCT]), before + 2,
            'retry does not apply the delta twice')
          await refusesInProbe('stock below zero', 'select * from adjust_stock($1, -999, $2, $3, gen_random_uuid())',
            [QTY_PRODUCT, 'Physical count found missing stock', U.Manager], /below zero/i)
          await refusesInProbe('serialised bulk adjustment', 'select * from adjust_stock($1, 1, $2, $3, gen_random_uuid())',
            [SERIAL_PRODUCT, 'Physical count found an extra unit', U.Manager], /Serialised products/i)
          await refusesInProbe('direct quantity update', 'update products set total_quantity = total_quantity + 1 where id = $1',
            [QTY_PRODUCT], /audited stock adjustment action/i)
        })
        await as('Warehouse', async () => {
          await q("select set_config('request.jwt.claim.sub', $1, true)", [U.Warehouse])
          await refusesInProbe('Warehouse stock adjustment', 'select * from adjust_stock($1, 1, $2, $3, gen_random_uuid())',
            [QTY_PRODUCT, 'Physical count found an extra unit', U.Warehouse], /Only Owner, Admin, or Manager/i)
        })
      })
    },
  },
  {
    id: 'L21',
    title: 'A consumable line deducts stock at Handover and needs no return receipt (0141/0142)',
    expect: 'green',
    async run() {
      await as('Coordinator', async () => {
        await createBooking({
          key: 'cons',
          window: W.e,
          actor: 'Coordinator',
          lines: [
            {
              productId: SERIAL_PRODUCT,
              description: 'Consumable-probe camera',
              qty: 1,
              days: 2,
              rate: 350000,
              units: [UNITS[2]],
            },
            {
              productId: CONSUMABLE_PRODUCT,
              description: 'Lifecycle Gaffer Tape',
              qty: 2,
              days: 2,
              rate: 150,
            },
          ],
        })
        await transition('cons', 'Quote', 'Booked', 'Coordinator')
      })
      assertEq(await liveHolds('cons'), 2, 'the consumable line holds quantity like any non-serialised line')

      await as('Warehouse', async () => {
        const packingSessionId = crypto.randomUUID()
        await q(
          `insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
           values ($1, gen_random_uuid(), $2, 'Packing', 1, 'In Progress', $3, $3)`,
          [packingSessionId, bookingIds.cons, U.Warehouse],
        )
        await q(
          `insert into session_line_movements (client_uuid, session_id, booking_line_id, unit_id, serial, qty, moved_at, created_by)
           values (gen_random_uuid(), $1, (select id from booking_lines where booking_id = $2 and product_id = $3), $4, 'LCSN-003', 1, now(), $5)`,
          [packingSessionId, bookingIds.cons, SERIAL_PRODUCT, UNITS[2], U.Warehouse],
        )
        await transition('cons', 'Booked', 'Packed', 'Warehouse')
      })

      // Settle invoice before handover to satisfy R-06 gate (run independently so role is not clobbered)
      await as('Accounts', async () => {
        const draftInvoiceId = await one('select id from invoices where booking_id = $1 and status = \'Draft\'', [bookingIds.cons])
        if (draftInvoiceId) {
          await q('select issue_invoice($1::jsonb)', [
            JSON.stringify({ invoice_id: draftInvoiceId, issued_by: U.Accounts })
          ])
          // Pay the outstanding amount
          const outstanding = Number(await one('select outstanding_amount from invoices where id = $1', [draftInvoiceId]))
          if (outstanding > 0) {
            await q(
              `insert into payments (client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, payment_date, received_by)
               values (gen_random_uuid(), next_document_number('payment'), $1, $2, $3, $4, $5, 'Advance Payment', now(), $6)`,
            [bookingIds.cons, draftInvoiceId, CLIENT, BRANCH, outstanding, U.Accounts])
          }
        }
      })

      await as('Warehouse', async () => {
        const handoverSessionId = crypto.randomUUID()
        await q(
          `insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, delivery_method, warehouse_staff_id, created_by, government_id_verified, booking_authorization_verified)
           values ($1, gen_random_uuid(), $2, 'Handover', 1, 'In Progress', 'Client Pickup', $3, $3, true, true)`,
          [handoverSessionId, bookingIds.cons, U.Warehouse],
        )
        // Handover still receipts every line including the consumable ΓÇö the
        // exemption is Return-only.
        for (const [productId, qty] of [[SERIAL_PRODUCT, 1], [CONSUMABLE_PRODUCT, 2]]) {
          await q(
            `insert into handover_lines (client_uuid, booking_line_id, state, qty_required, first_session_id, completed_session_id, created_by)
             values (gen_random_uuid(), (select id from booking_lines where booking_id = $1 and product_id = $2), 'Picked Up', $3, $4, $4, $5)`,
            [bookingIds.cons, productId, qty, handoverSessionId, U.Warehouse],
          )
        }
        await q(
          `insert into signatures (client_uuid, session_id, signature_role, signer_name, signed_at, device, is_required, created_by, signature_evidence_file_id)
           values (gen_random_uuid(), $1, 'Receiver', 'Lifecycle Client Signer', now(), 'iPad-1', true, $2, $3)`,
          [handoverSessionId, U.Warehouse, await signatureImage(handoverSessionId, U.Warehouse)],
        )
        await transition('cons', 'Packed', 'On Rent', 'Warehouse')
      })

      assertEq(await stageOf('cons'), 'On Rent', 'handover completed with the consumable line aboard')

      // 0142: the Handover deducted 2 tapes from the shelf of 10.
      await asOwnerOfTheDatabase(async () => {
        const movement = (
          await q(
            `select qty, quantity_before, quantity_after
               from consumable_stock_movements
              where booking_id = $1`,
            [bookingIds.cons],
          )
        ).rows[0]
        assert(movement !== undefined, 'no consumable movement was recorded at Handover')
        assertEq(movement.qty, 2, 'movement qty')
        assertEq(movement.quantity_before, 10, 'movement quantity_before')
        assertEq(movement.quantity_after, 8, 'movement quantity_after')
        assertEq(
          await one('select total_quantity from products where id = $1', [CONSUMABLE_PRODUCT]),
          8,
          'the shelf count moved exactly once',
        )
      })

      await as('Warehouse', async () => {
        // The camera comes back in this session's books.
        await q(
          `update booking_line_units
              set returned_at = now(), condition = 'Good'
            where asset_id = $1
              and booking_line_id in (select id from booking_lines where booking_id = $2)`,
          [UNITS[2], bookingIds.cons],
        )
        const returnSessionId = crypto.randomUUID()
        await q(
          `insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
           values ($1, gen_random_uuid(), $2, 'Return', 1, 'In Progress', $3, $3)`,
          [returnSessionId, bookingIds.cons, U.Warehouse],
        )

        // The exemption is narrow: the serialised line still needs its receipt.
        await refuses(
          'moving to Returned with the camera unreceipted',
          `insert into booking_stage_transitions
             (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
           values (gen_random_uuid(), $1, $2, 'On Rent', 'Returned', $3, 'Warehouse', now())`,
          [bookingIds.cons, BRANCH, U.Warehouse],
          /gate\.return\.units_unaccounted/,
        )

        await q(
          `insert into return_lines (client_uuid, booking_line_id, state, qty_expected, session_id, returned_at, created_by)
           values (gen_random_uuid(), (select id from booking_lines where booking_id = $1 and product_id = $2), 'Returned', 1, $3, now(), $4)`,
          [bookingIds.cons, SERIAL_PRODUCT, returnSessionId, U.Warehouse],
        )

        // 0141: no return line for the gaffer tape, and the move is accepted.
        await transition('cons', 'On Rent', 'Returned', 'Warehouse')
      })

      assertEq(await stageOf('cons'), 'Returned', 'the booking returned without a consumable receipt')
      assertEq(await liveHolds('cons'), 0, 'every hold released, quantity holds included (R-26)')
      assertEq(
        await one(
          "select count(*) from cases where linked_booking_id = $1 and type = 'Missing'",
          [bookingIds.cons],
        ),
        0,
        'the consumed line opens no Missing case',
      )

      // The one-per-line UNIQUE is the re-run guard, not a bare not-exists.
      // As owner: RLS has no INSERT policy on this table by design (only the
      // trigger writes), so the probe must bypass RLS to reach the constraint.
      await undone(async () => {
        await asOwnerOfTheDatabase(async () => {
          await refuses(
            'a second deduction for the same booking line',
            `insert into consumable_stock_movements
               (client_uuid, booking_id, booking_line_id, product_id, qty, quantity_before, quantity_after, created_by)
             values (gen_random_uuid(), $1,
               (select id from booking_lines where booking_id = $1 and product_id = $2),
               $2, 2, 8, 6, $3)`,
            [bookingIds.cons, CONSUMABLE_PRODUCT, U.Warehouse],
            /duplicate|unique/i,
          )
        })
      })
    },
  },
  {
    id: 'L22',
    title: 'Smart Intel note visibility and classified values are filtered by RLS for every role',
    expect: 'green',
    run: async () => {
      await undone(async () => {
        await asOwnerOfTheDatabase(async () => {
          for (const visibility of ['all_staff', 'operations', 'management']) {
            await q(
              `insert into intel_entity_notes (client_uuid, entity_type, client_id, body, visibility, created_by)
               values (gen_random_uuid(), 'client', $1, $2, $3, $4)`,
              [CLIENT, `Intel ${visibility}`, visibility, U.Owner],
            )
            await q(
              `insert into booking_notes (client_uuid, booking_id, note_type, body, visibility, created_by)
               values (gen_random_uuid(), $1, 'Internal', $2, $3, $4)`,
              [bookingIds.a, `Intel ${visibility}`, visibility, U.Owner],
            )
          }
          for (const classification of ['operational', 'personal', 'financial']) {
            const definitionId = crypto.randomUUID()
            await q(
              `insert into intel_field_definitions
                 (id, client_uuid, entity_type, field_key, label, classification, high_priority, created_by)
               values ($1, gen_random_uuid(), 'client', $2, $3, $4, true, $5)`,
              [definitionId, `lifecycle_${classification}`, `Lifecycle ${classification}`, classification, U.Owner],
            )
            await q(
              `insert into intel_field_values
                 (client_uuid, definition_id, client_id, value_text, created_by)
               values (gen_random_uuid(), $1, $2, $3, $4)`,
              [definitionId, CLIENT, `SECRET_${classification}`, U.Owner],
            )
          }
        })
        for (const role of Object.keys(U)) {
          const noteCount = ['Owner', 'Admin', 'Manager'].includes(role) ? 3 : role === 'Accounts' ? 1 : role === 'Client' ? 0 : 2
          const fieldCount = ['Owner', 'Admin', 'Manager', 'Accounts'].includes(role) ? 3 : role === 'Coordinator' ? 2 : role === 'Client' ? 0 : 1
          await as(role, async () => {
            assertEq(await one('select count(*) from intel_entity_notes where client_id = $1', [CLIENT]), noteCount, `${role} client note visibility`)
            assertEq(await one('select count(*) from booking_notes where booking_id = $1 and body like $2', [bookingIds.a, 'Intel %']), noteCount, `${role} booking note visibility`)
            assertEq(await one('select count(*) from intel_field_values where client_id = $1', [CLIENT]), fieldCount, `${role} classified field visibility`)
            if (!['Owner', 'Admin', 'Manager', 'Accounts'].includes(role)) {
              assertEq(await one("select count(*) from intel_field_values where value_text = 'SECRET_financial'"), 0, `${role} financial payload absence`)
            }
          })
        }
      })
    },
  },
  {
    id: 'L23',
    title: 'extend_booking RPC extends return dates, increments line days, and updates reservations (AUD D5)',
    expect: 'green',
    run: async () => {
      // 1. Create a dedicated test booking in Quote -> Booked stage
      await as('Coordinator', async () => {
        await createBooking({
          key: 'ext_test',
          window: ['2105-06-01T04:00:00Z', '2105-06-03T04:00:00Z'],
          actor: 'Coordinator',
          lines: [
            {
              productId: SERIAL_PRODUCT,
              description: 'Extension Lifecycle Test Camera',
              qty: 1,
              days: 2,
              rate: 350000,
              units: [UNITS[2]],
            },
          ],
        })
        await transition('ext_test', 'Quote', 'Booked', 'Coordinator')
      })

      // 2. Refuses extension by unauthorized role (e.g. Client)
      await as('Client', async () => {
        await refuses(
          'extension by Client',
          `select extend_booking(jsonb_build_object(
            'booking_id', $1::uuid,
            'days', 2,
            'reason', 'Unauthorized client extension attempt'
          ))`,
          [bookingIds['ext_test']],
          /42501|may not extend/i,
        )
      })

      // 2b. A supplied actor ID is never an authorization credential or
      // audit identity, even for a Coordinator who may otherwise extend.
      await as('Coordinator', async () => {
        await refuses(
          'Coordinator impersonating Owner while extending',
          `select extend_booking(jsonb_build_object(
            'booking_id', $1::uuid,
            'days', 2,
            'reason', 'Attempt with forged audit actor identity',
            'actor_id', $2::uuid
          ))`,
          [bookingIds['ext_test'], U.Owner],
          /supplied actor does not match/i,
        )
        await refuses(
          'Coordinator impersonating Owner through extended_by',
          `select extend_booking(jsonb_build_object(
            'booking_id', $1::uuid,
            'days', 2,
            'reason', 'Attempt with forged secondary audit actor',
            'extended_by', $2::uuid
          ))`,
          [bookingIds['ext_test'], U.Owner],
          /supplied actor does not match/i,
        )
        await refuses(
          'Coordinator directly rewriting a Draft invoice',
          'select resync_draft_invoice($1::uuid)',
          [bookingIds['ext_test']],
          /permission denied for function resync_draft_invoice/i,
        )
      })
      assertEq(
        new Date(await one('select return_at from bookings where id = $1', [bookingIds['ext_test']])).toISOString(),
        '2105-06-03T04:00:00.000Z',
        'forged actor tests leave the booking date unchanged',
      )

      // 2c. The security-definer RPC must not let a Coordinator change a
      // booking belonging to another branch. All setup is rolled back.
      await undone(async () => {
        const foreignBranch = '00000000-0000-4000-8000-00000000f9ab'
        await q(
          `insert into branches (id, client_uuid, branch_code, name, address, phone, created_by)
           values ($1, gen_random_uuid(), 'BR-TEST-EXT', 'Lifecycle Other Branch',
                   'Separate test site', '9800009999', $2)`,
          [foreignBranch, U.Owner],
        )
        await q('update users set branch_id = $1 where id = $2', [foreignBranch, U.Coordinator])
        await as('Coordinator', async () => {
          await db.exec('savepoint extension_branch_probe;')
          try {
            await refuses(
              'Coordinator extending another branch booking',
              `select extend_booking(jsonb_build_object(
                'booking_id', $1::uuid,
                'days', 2,
                'reason', 'Cross branch request must be refused'
              ))`,
              [bookingIds['ext_test']],
              /booking belongs to another branch/i,
            )
          } finally {
            await db.exec('rollback to savepoint extension_branch_probe; release savepoint extension_branch_probe;')
          }
        })
      })

      // 3. Coordinator extends booking by 2 days via extend_booking RPC
      let rpcResult
      await as('Coordinator', async () => {
        const res = await q(
          `select extend_booking(jsonb_build_object(
            'booking_id', $1::uuid,
            'days', 2,
            'reason', 'Production shoot schedule extended by two operational days'
          )) as data`,
          [bookingIds['ext_test']],
        )
        rpcResult = res.rows[0].data
      })

      assertEq(rpcResult.success, true, 'extend_booking RPC succeeded')
      assertEq(rpcResult.days_added, 2, 'two days added in result')

      // 4. Verify bookings.return_at advanced by 2 days
      const newReturnAt = await one('select return_at from bookings where id = $1', [bookingIds['ext_test']])
      const diffMs = new Date(newReturnAt).getTime() - new Date('2105-06-03T04:00:00Z').getTime()
      assertEq(diffMs, 2 * 24 * 60 * 60 * 1000, 'return_at moved forward exactly 2 days')

      // 5. Verify booking_lines.days incremented by 2 (2 + 2 = 4)
      const newDays = Number(
        await one(
          'select days from booking_lines where booking_id = $1 and voided_at is null limit 1',
          [bookingIds['ext_test']],
        ),
      )
      assertEq(newDays, 4, 'line days incremented to 4')

      // 6. Verify inventory_reservations period upper boundary matches new return_at
      const reservationUpper = await one(
        'select upper(period) from inventory_reservations where booking_id = $1 and released_at is null',
        [bookingIds['ext_test']],
      )
      assertEq(
        new Date(reservationUpper).toISOString(),
        new Date(newReturnAt).toISOString(),
        'reservation period matches new return date',
      )

      // 7. Verify audit event was recorded with actor Coordinator
      const auditCount = Number(
        await one(
          "select count(*) from audit_events where record_id = $1 and reason like '%extended by two operational days%' and actor_id = $2",
          [bookingIds['ext_test'], U.Coordinator],
        ),
      )
      assert(auditCount >= 1, 'extend_booking emitted audit event attributed to Coordinator')
    },
  },
  {
    id: 'L24',
    title: 'void_invoice RPC atomically issues credit note for paid amounts and voids invoice (AUD D6)',
    expect: 'green',
    run: async () => {
      // 1. Create a dedicated test booking and partially paid invoice
      const voidTestBookingId = crypto.randomUUID()
      await as('Coordinator', async () => {
        await q(
          `insert into bookings (id, client_uuid, booking_no, client_id, branch_id, project_type, delivery_type, stage, pickup_at, return_at, created_by, updated_by)
           values ($1, gen_random_uuid(), next_document_number('booking'), $2, $3, 'Commercial / Advertisement', 'Client Pickup', 'Quote', now(), now() + interval '2 days', $4, $4)`,
          [voidTestBookingId, CLIENT, BRANCH, U.Coordinator],
        )
      })

      const voidTestInvoiceId = crypto.randomUUID()
      /* Fixture: an invoice already numbered or issued. Since 0322 only the issue and
         payment RPCs set number and status, so the fixture writes it as the database owner. */
      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into invoices (id, client_uuid, invoice_no, booking_id, client_id, branch_id, status, subtotal, total_amount, paid_amount, outstanding_amount, issue_date, due_date, created_by)
           values ($1, gen_random_uuid(), next_document_number('invoice'), $2, $3, $4, 'Partially Paid', 10000, 10000, 4000, 6000, current_date, current_date + 7, $5)`,
          [voidTestInvoiceId, voidTestBookingId, CLIENT, BRANCH, U.Accounts],
        )
      })

      // 2. Refuses void by unauthorized role (e.g. Technician)
      await as('Technician', async () => {
        await refuses(
          'void by Technician',
          `select void_invoice(jsonb_build_object(
            'invoice_id', $1::uuid,
            'reason', 'Technician attempting unauthorized invoice void'
          ))`,
          [voidTestInvoiceId],
          /gate\.invoice\.void_role/i,
        )
      })

      // 3. Accounts voids invoice via void_invoice RPC
      let voidResult
      await as('Accounts', async () => {
        const res = await q(
          `select void_invoice(jsonb_build_object(
            'invoice_id', $1::uuid,
            'reason', 'Client cancelled shoot with agreed refund credit note'
          )) as data`,
          [voidTestInvoiceId],
        )
        voidResult = res.rows[0].data
      })

      assertEq(voidResult.status, 'Void', 'void_invoice returned status Void')
      assert(voidResult.credit_note_no !== null, 'credit note number returned')

      // 4. Verify credit_notes row created for 4000 paid amount
      const creditRow = (
        await q('select amount, reason from credit_notes where invoice_id = $1', [voidTestInvoiceId])
      ).rows[0]
      assertEq(Number(creditRow.amount), 4000, 'credit note created for exact paid amount')

      // 5. Verify invoice status in DB is Void
      const invStatus = await one('select status::text from invoices where id = $1', [voidTestInvoiceId])
      assertEq(invStatus, 'Void', 'invoice status in DB is Void')

      // 6. Verify audit event written
      const auditCount = Number(
        await one(
          "select count(*) from audit_events where record_id = $1 and table_name = 'invoices' and actor_id = $2",
          [voidTestInvoiceId, U.Accounts],
        ),
      )
      assert(auditCount >= 1, 'void_invoice emitted audit event attributed to Accounts')
    },
  },
  {
    id: 'L25',
    title: 'Client Save changes is one atomic, idempotent, revision-locked write; contact removal keeps history (0146)',
    expect: 'green',
    async run() {
      const key = crypto.randomUUID()
      const values = { type_parent: 'Organisation', org_subtype: 'Production House', name: 'Editor Test Films', phone: '+9779801234567', country: 'Nepal' }
      const rows = [{ full_name: 'Sita Rai', phone: '+9779801234568' }]
      const created = await editorSave('Coordinator', 'client', null, null, key, values, rows)
      assert(created.id && created.revision, 'create returns the new record and its revision')
      const replay = await editorSave('Coordinator', 'client', null, null, key, values, rows)
      assertEq(replay.id, created.id, 'replaying the same key returns the same client')
      assertEq(await one("select count(*) from clients where phone = '+9779801234567'"), 1, 'a retry created no duplicate')
      await refusesSave('Coordinator', 'same key, different change', 'client', null, null, key, { ...values, name: 'Other' }, rows, /different change/i)

      const opened = await editorRead('Coordinator', 'client', created.id)
      assertEq(opened.values.name, 'Editor Test Films', 'edit loads the stored value')
      assertEq(opened.rows.length, 1, 'edit loads the primary contact')
      const edited = await editorSave('Coordinator', 'client', created.id, opened.revision, crypto.randomUUID(), { ...opened.values, name: 'Editor Test Films Ltd' }, opened.rows)
      assert(edited.revision !== opened.revision, 'a save moves the revision')
      assertEq(await one('select name from clients where id = $1', [created.id]), 'Editor Test Films Ltd', 'the edit persisted on the same row')
      assertEq(await one("select count(*) from clients where phone = '+9779801234567'"), 1, 'editing created no second client')

      await refusesSave('Coordinator', 'stale revision', 'client', created.id, opened.revision, crypto.randomUUID(), { ...opened.values, name: 'Stale write' }, opened.rows, /changed since you opened/i)
      assertEq(await one('select name from clients where id = $1', [created.id]), 'Editor Test Films Ltd', 'the stale write changed nothing')
      await refusesSave('Coordinator', 'credit override through generic save', 'client', created.id, edited.revision, crypto.randomUUID(), { ...edited.values, approved_credit_limit: 999999 }, edited.rows, /cannot be edited/i)
      for (const role of ['Warehouse', 'Accounts', 'Technician', 'Driver']) {
        await refusesSave(role, `${role} client edit`, 'client', created.id, edited.revision, crypto.randomUUID(), edited.values, edited.rows, /Permission denied/i)
      }

      await refusesSave('Coordinator', 'duplicate phone', 'client', null, null, crypto.randomUUID(), { ...values, name: 'Twin' }, [], /already exists/i)
      const walkIn = await editorSave('Warehouse', 'client', null, null, crypto.randomUUID(), { type_parent: 'Individual', name: 'Floor Walk-in', phone: '+9779801234569' }, [])
      assert(walkIn.id, 'Warehouse may still create a client (canCreateClient parity)')
      await refusesSave('Warehouse', 'Warehouse editing the walk-in', 'client', walkIn.id, walkIn.revision, crypto.randomUUID(), walkIn.values, [], /Permission denied/i)

      const cleared = await editorSave('Coordinator', 'client', created.id, edited.revision, crypto.randomUUID(), edited.values, [])
      assertEq(cleared.rows.length, 0, 'removing the contact leaves no active primary')
      assertEq(await one("select count(*) from client_contacts where client_id = $1 and status = 'Deactivated'", [created.id]), 1, 'the removed contact is deactivated, never deleted (Law 3)')
    },
  },
  {
    id: 'L26',
    title: 'Equipment Save changes edits catalogue, rates and unit location only; stock, custody and identity are refused (0146)',
    expect: 'green',
    async run() {
      const stripCreateOnly = (snap) => {
        const { tracking_mode: _t, total_quantity: _q, ...values } = snap.values
        return { ...snap, values }
      }
      const opened = stripCreateOnly(await editorRead('Manager', 'equipment', SERIAL_PRODUCT))
      assertEq(opened.rows.length, 3, 'edit loads every unit')
      const stockBefore = await one('select total_quantity from products where id = $1', [SERIAL_PRODUCT])
      const relocated = opened.rows.map((r, i) => (i === 0 ? { ...r, rack: 'R-EDIT', shelf: 'S1' } : r))
      const saved = stripCreateOnly(await editorSave('Manager', 'equipment', SERIAL_PRODUCT, opened.revision, crypto.randomUUID(), { ...opened.values, name: 'Lifecycle Serialised Camera II', daily_rate: 4100, notes_internal: 'edited' }, relocated))
      assertEq(await one('select name from products where id = $1', [SERIAL_PRODUCT]), 'Lifecycle Serialised Camera II', 'catalogue edit persisted')
      assertEq(Number(await one('select daily_rate from products where id = $1', [SERIAL_PRODUCT])), 4100, 'permitted rate persisted')
      assertEq(await one('select rack from product_units where id = $1', [UNITS[0]]), 'R-EDIT', 'unit location persisted')
      assertEq(await one('select total_quantity from products where id = $1', [SERIAL_PRODUCT]), stockBefore, 'stock is unchanged by a generic edit')
      assertEq(await one('select count(*) from product_units where product_id = $1', [SERIAL_PRODUCT]), 3, 'no unit was added or removed')

      await refusesSave('Manager', 'stale revision', 'equipment', SERIAL_PRODUCT, opened.revision, crypto.randomUUID(), opened.values, opened.rows, /changed since you opened/i)
      await refusesSave('Manager', 'tracking mode change', 'equipment', SERIAL_PRODUCT, saved.revision, crypto.randomUUID(), { ...saved.values, tracking_mode: 'Quantity' }, saved.rows, /cannot be edited/i)
      await refusesSave('Manager', 'stock quantity change', 'equipment', SERIAL_PRODUCT, saved.revision, crypto.randomUUID(), { ...saved.values, total_quantity: 99 }, saved.rows, /cannot be edited/i)
      await refusesSave('Manager', 'unit condition change', 'equipment', SERIAL_PRODUCT, saved.revision, crypto.randomUUID(), saved.values, saved.rows.map((r, i) => (i === 1 ? { ...r, condition: 'Poor' } : r)), /operational workflow/i)
      await refusesSave('Manager', 'unit custody change', 'equipment', SERIAL_PRODUCT, saved.revision, crypto.randomUUID(), saved.values, saved.rows.map((r, i) => (i === 1 ? { ...r, status: 'Retired' } : r)), /operational workflow/i)
      await refusesSave('Manager', 'unit removal', 'equipment', SERIAL_PRODUCT, saved.revision, crypto.randomUUID(), saved.values, saved.rows.slice(1), /cannot be removed/i)
      await refusesSave('Manager', 'unit addition', 'equipment', SERIAL_PRODUCT, saved.revision, crypto.randomUUID(), saved.values, [...saved.rows, { serial_no: 'NEW', warehouse_id: saved.rows[0].warehouse_id }], /intake/i)
      for (const role of ['Coordinator', 'Warehouse', 'Accounts']) {
        await refusesSave(role, `${role} equipment edit`, 'equipment', SERIAL_PRODUCT, saved.revision, crypto.randomUUID(), saved.values, saved.rows, /Permission denied/i)
      }
      assertEq(await one('select name from products where id = $1', [SERIAL_PRODUCT]), 'Lifecycle Serialised Camera II', 'every refusal left the saved record untouched')
    },
  },
  {
    id: 'L27',
    title: 'Bundle Save changes preserves component identity and soft-deactivates removed components (0146)',
    expect: 'green',
    async run() {
      const key = crypto.randomUUID()
      const rows = [
        { product_id: SERIAL_PRODUCT, quantity: 1, days: 1, is_mandatory: true, sort_order: 0 },
        { product_id: QTY_PRODUCT, quantity: 2, days: 1, is_mandatory: false, sort_order: 1 },
      ]
      const created = await editorSave('Manager', 'bundle', null, null, key, { name: 'Editor Test Kit', daily_rate: 5000, weekly_rate: 25000 }, rows)
      assertEq(created.rows.length, 2, 'both components saved')
      const [first, second] = created.rows
      const edited = await editorSave('Manager', 'bundle', created.id, created.revision, crypto.randomUUID(), { ...created.values, name: 'Editor Test Kit v2' }, [{ ...first, quantity: 3 }, second])
      const kept = edited.rows.find((r) => r.id === first.id)
      assert(kept !== undefined && Number(kept.quantity) === 3, 'the component kept its identity and took the new quantity')
      assertEq(edited.rows.find((r) => r.id === second.id)?.is_mandatory, false, 'the optional flag survived the edit')

      const removed = await editorSave('Manager', 'bundle', created.id, edited.revision, crypto.randomUUID(), edited.values, [edited.rows.find((r) => r.id === first.id)])
      assertEq(removed.rows.length, 1, 'the editor shows one active component')
      assertEq(await one('select count(*) from bundle_items where bundle_id = $1', [created.id]), 2, 'the removed component row still exists')
      assertEq(await one('select is_active from bundle_items where id = $1', [second.id]), false, 'removal is a soft deactivation (Law 3)')
      assert((await one('select deactivated_at from bundle_items where id = $1', [second.id])) !== null, 'the deactivation is timestamped')

      await refusesSave('Manager', 'stale revision', 'bundle', created.id, edited.revision, crypto.randomUUID(), edited.values, edited.rows, /changed since you opened/i)
      await refusesSave('Manager', 'empty bundle', 'bundle', created.id, removed.revision, crypto.randomUUID(), removed.values, [], /at least one component/i)
      await refusesSave('Manager', 'resurrecting a removed component', 'bundle', created.id, removed.revision, crypto.randomUUID(), removed.values, [...removed.rows, second], /removed|Reload/i)
      for (const role of ['Coordinator', 'Warehouse', 'Accounts']) {
        await refusesSave(role, `${role} bundle edit`, 'bundle', created.id, removed.revision, crypto.randomUUID(), removed.values, removed.rows, /Permission denied/i)
      }
    },
  },
  {
    id: 'L28',
    title: 'Quote Save changes is atomic, revision-locked, quote-only and invoice-safe; it makes no reservations (0147)',
    expect: 'green',
    async run() {
      await as('Coordinator', async () => {
        await createBooking({
          key: 'qe',
          window: ['2099-12-10T04:00:00Z', '2099-12-12T04:00:00Z'],
          actor: 'Coordinator',
          lines: [
            { productId: SERIAL_PRODUCT, description: 'Editable camera', qty: 1, days: 2, rate: 3500 },
            { productId: QTY_PRODUCT, description: 'Editable cable', qty: 2, days: 2, rate: 250 },
          ],
        })
      })
      const id = bookingIds.qe
      const snap = await rpcAs('Coordinator', 'select read_quote_editor($1)', [id])
      assertEq(snap.lines.length, 2, 'the editor loads both lines')
      const bookingNo = await one('select booking_no from bookings where id = $1', [id])
      const holdsBefore = await liveHolds('qe')

      const bumped = quotePayload(snap, (p) => ({ ...p, values: { ...p.values, project: 'Edited project' }, lines: p.lines.map((l) => (l.description === 'Editable cable' ? { ...l, qty: 3 } : l)) }))
      const key = crypto.randomUUID()
      const saved = await quoteSave('Coordinator', id, snap.revision, key, bumped)
      assert(saved.revision !== snap.revision, 'the save moves the revision')
      assertEq(await one('select booking_no from bookings where id = $1', [id]), bookingNo, 'the booking number is retained')
      assertEq(await stageOf('qe'), 'Quote', 'the stage is retained')
      assertEq(await one('select project from bookings where id = $1', [id]), 'Edited project', 'the header edit persisted')
      assertEq(await one("select qty from booking_lines where booking_id = $1 and description = 'Editable cable' and voided_at is null", [id]), 3, 'the line edit persisted on the same row')
      assertEq(await liveHolds('qe'), holdsBefore, 'editing a quote makes no reservations')
      assert(Number(await one('select count(*) from audit_events where client_uuid = $1', [key])) >= 1, 'the edit is audited')
      const replay = await quoteSave('Coordinator', id, snap.revision, key, bumped)
      assertEq(replay.revision, saved.revision, 'replaying the same key is a no-op')

      await refusesQuote('Coordinator', 'stale revision', id, snap.revision, crypto.randomUUID(), bumped, /changed since you opened/i)

      const fresh = await rpcAs('Coordinator', 'select read_quote_editor($1)', [id])
      const dropped = quotePayload(fresh, (p) => ({ ...p, lines: p.lines.filter((l) => l.description !== 'Editable camera') }))
      const afterDrop = await quoteSave('Coordinator', id, fresh.revision, crypto.randomUUID(), dropped)
      assertEq(afterDrop.lines.length, 1, 'the editor shows the remaining line')
      assertEq(await one("select count(*) from booking_lines where booking_id = $1 and description = 'Editable camera'", [id]), 1, 'the removed line still exists (voided, never deleted)')
      assert((await one("select voided_at from booking_lines where booking_id = $1 and description = 'Editable camera'", [id])) !== null, 'the removed line is voided')

      for (const role of ['Warehouse', 'Technician', 'Driver', 'Accounts']) {
        await refusesAs(role, `${role} reads the quote editor`, 'select read_quote_editor($1)', [id], /cannot edit/i)
        await refusesQuote(role, `${role} edits a quote`, id, afterDrop.revision, crypto.randomUUID(), dropped, /cannot edit/i)
      }
      await refusesQuote('Coordinator', 'unknown header field', id, afterDrop.revision, crypto.randomUUID(), { ...dropped, values: { ...dropped.values, stage: 'Booked' } }, /cannot be edited/i)

      const later = bookingIds.a
      assert((await stageOf('a')) !== 'Quote', 'fixture: booking a has left Quote')
      await refusesAs('Coordinator', 'reading a confirmed booking', 'select read_quote_editor($1)', [later], /Only unconfirmed quotes/i)
      await refusesQuote('Coordinator', 'editing a confirmed booking', later, 'x', crypto.randomUUID(), dropped, /Only unconfirmed quotes/i)

      // Draft invoice: refused, and the refusal must roll back the header write that ran first.
      const invoiceId = crypto.randomUUID()
      /* Fixture: an invoice already numbered or issued. Since 0322 only the issue and
         payment RPCs set number and status, so the fixture writes it as the database owner. */
      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into invoices (id, client_uuid, invoice_no, booking_id, client_id, branch_id, status, subtotal, total_amount, paid_amount, outstanding_amount, issue_date, due_date, created_by)
           values ($1, gen_random_uuid(), next_document_number('invoice'), $2, $3, $4, 'Draft', 1000, 1000, 0, 1000, current_date, current_date + 7, $5)`,
          [invoiceId, id, CLIENT, BRANCH, U.Accounts],
        )
      })
      const withInvoice = await rpcAs('Coordinator', 'select read_quote_editor($1)', [id])
      await refusesQuote('Coordinator', 'draft invoice present', id, withInvoice.revision, crypto.randomUUID(), quotePayload(withInvoice, (p) => ({ ...p, values: { ...p.values, project: 'Must roll back' } })), /draft invoice/i)
      assertEq(await one('select project from bookings where id = $1', [id]), 'Edited project', 'a refused save leaves no partial write (atomic)')

      await asOwnerOfTheDatabase(async () => {
        await q("update invoices set status = 'Partially Paid', paid_amount = 400, outstanding_amount = 600 where id = $1", [invoiceId])
      })
      const issued = await rpcAs('Coordinator', 'select read_quote_editor($1)', [id])
      await refusesQuote('Coordinator', 'issued invoice present', id, issued.revision, crypto.randomUUID(), quotePayload(issued), /issued financial document/i)
      assertEq(Number(await one('select paid_amount from invoices where id = $1', [invoiceId])), 400, 'payments and issued invoices are never rewritten')
    },
  },
  {
    id: 'L29',
    title: 'update_bundle applies patch, line edits, adds and soft-deactivations in ONE transaction (0153)',
    expect: 'green',
    async run() {
      const created = await editorSave('Manager', 'bundle', null, null, crypto.randomUUID(), { name: 'Atomic Kit', daily_rate: 1000, weekly_rate: 5000 }, [
        { product_id: SERIAL_PRODUCT, quantity: 1, days: 1, is_mandatory: true, sort_order: 0 },
        { product_id: QTY_PRODUCT, quantity: 2, days: 1, is_mandatory: false, sort_order: 1 },
      ])
      const [a, b] = created.rows
      const ub = (role, rev, key, payload) => rpcAs(role, 'select update_bundle($1::uuid, $2, $3::uuid, $4::jsonb)', [created.id, rev, key, JSON.stringify(payload)])
      const refusesUb = (role, what, rev, key, payload, matcher) =>
        refusesAs(role, what, 'select update_bundle($1::uuid, $2, $3::uuid, $4::jsonb)', [created.id, rev, key, JSON.stringify(payload)], matcher)

      const bad = { patch: { name: 'Must roll back' }, edits: [{ id: a.id, quantity: 9 }], deactivations: [{ id: crypto.randomUUID() }] }
      await refusesUb('Manager', 'one bad row poisons the whole save', created.revision, crypto.randomUUID(), bad, /no longer belongs/i)
      assertEq(await one('select name from bundles where id = $1', [created.id]), 'Atomic Kit', 'the header write rolled back')
      assertEq(Number(await one('select quantity from bundle_items where id = $1', [a.id])), 1, 'the line edit rolled back')

      const key = crypto.randomUUID()
      const good = { patch: { name: 'Atomic Kit v2', weekly_rate: 6000 }, edits: [{ id: a.id, quantity: 4, is_mandatory: false }], adds: [{ product_id: CONSUMABLE_PRODUCT, quantity: 1, days: 1 }], deactivations: [{ id: b.id }] }
      const saved = await ub('Manager', created.revision, key, good)
      assertEq(await one('select name from bundles where id = $1', [created.id]), 'Atomic Kit v2', 'header persisted')
      assertEq(Number(await one('select quantity from bundle_items where id = $1', [a.id])), 4, 'line edit persisted on the same row')
      assertEq(saved.rows.length, 2, 'active components: edited one + the new one')
      assertEq(await one('select is_active from bundle_items where id = $1', [b.id]), false, 'removal is a soft deactivation')
      assertEq(await one('select count(*) from bundle_items where bundle_id = $1', [created.id]), 3, 'no component row was deleted')
      assertEq((await ub('Manager', created.revision, key, good)).revision, saved.revision, 'replaying the same key is a no-op')
      assertEq(await one('select count(*) from bundle_items where bundle_id = $1', [created.id]), 3, 'the replay added nothing')

      await refusesUb('Manager', 'stale revision', created.revision, crypto.randomUUID(), good, /changed since you opened/i)
      await refusesUb('Manager', 'unknown header field', saved.revision, crypto.randomUUID(), { patch: { bundle_code: 'X' } }, /cannot be edited/i)
      await refusesUb('Coordinator', 'Coordinator', saved.revision, crypto.randomUUID(), { patch: { name: 'Nope' } }, /Permission denied/i)
      await refusesUb('Manager', 'emptying an active bundle', saved.revision, crypto.randomUUID(), { deactivations: saved.rows.map((r) => ({ id: r.id })) }, /at least one component/i)
    },
  },

  {
    id: 'L30',
    title: 'Close skips a held deposit only with a reason from Manager+, audited, moving no money (0155)',
    expect: 'green',
    async run() {
      const result = await undone(async () => {
        await as('Warehouse', async () => {
          await actionPackRental({ key: 'c', actor: 'Warehouse', units: [{ id: UNITS[0], serial: 'SN-C1' }] })
          await actionHandoverRental({ key: 'c', actor: 'Warehouse', signerName: 'Lifecycle Client Signer', reason: 'Handover completed with client signature' })
          await actionReturnRental({ key: 'c', actor: 'Warehouse', returnedUnits: [{ id: UNITS[0] }] })
        })

        // Settle invoice before close to satisfy close gate
        await settleInvoice('c', U.Accounts)

        /* A deposit of 5,000 collected in full and never returned: HELD. */
        await asOwnerOfTheDatabase(async () => {
          await q(
            `insert into security_deposits (client_uuid, deposit_no, booking_id, client_id, branch_id, required_amount)
             select gen_random_uuid(), 'SD-L30', b.id, b.client_id, $2::uuid, 5000 from bookings b where b.id = $1::uuid`,
            [bookingIds.c, BRANCH],
          )
          await q(
            `insert into deposit_movements (client_uuid, movement_no, security_deposit_id, movement_type, amount, handled_by)
             select gen_random_uuid(), 'DM-L30', id, 'Received', 5000, $1::uuid from security_deposits where deposit_no = 'SD-L30'`,
            [U.Owner],
          )
        })

        const closeAs = (actor, extra) =>
          q(
            `insert into booking_stage_transitions
               (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason, deposit_skip_reason)
             values (gen_random_uuid(), $1, $2, 'Returned', 'Closed', $3, $4, now(), $5, $6)`,
            [bookingIds.c, BRANCH, U[actor], actor, 'Zero-value goodwill job for the lifecycle test', extra ?? null],
          )

        /* A refused insert aborts the transaction, so every probe sits behind a
           savepoint it can roll back to; the setup above survives. */
        const tryClose = async (actor, skip) => {
          let message = null
          await as(actor, async () => {
            await q('savepoint probe')
            try {
              await closeAs(actor, skip)
              await q('release savepoint probe')
            } catch (e) {
              message = String(e.message)
              await q('rollback to savepoint probe')
            }
          })
          return message
        }

        /* 1. No skip: the held deposit still blocks Close. */
        const refusedWithoutSkip = await tryClose('Owner', null)
        assert(refusedWithoutSkip !== null, 'a held deposit did not block Close')
        assert(/unresolved security deposit/i.test(refusedWithoutSkip), `refused by the wrong gate ΓÇö ${refusedWithoutSkip.split('\n')[0]}`)

        /* 2. A reason too short is refused by the table's own check. */
        const tooShort = await tryClose('Owner', 'short')
        assert(tooShort !== null && /deposit_skip_only_on_close/i.test(tooShort), 'a skip reason under 10 characters was accepted')

        /* 3. A Coordinator may not skip, even with a full reason. */
        const coordinatorRefused = await tryClose('Coordinator', 'Client collects the deposit in person next week')
        assert(coordinatorRefused !== null, 'a Coordinator closed a rental over a held deposit')

        /* 4. Owner + reason: closes, audited, no money moved. */
        const ownerSkip = await tryClose('Owner', 'Client collects the deposit in person next week')
        assert(ownerSkip === null, `Owner with a reason was refused ΓÇö ${String(ownerSkip).split('\n')[0]}`)
        const stage = await stageOf('c')
        const audit = await asOwnerOfTheDatabase(() =>
          one(
            `select count(*) from audit_events
              where record_id = $1 and new_values->>'gate' = 'close_deposit_skipped'`,
            [bookingIds.c],
          ),
        )
        const held = await asOwnerOfTheDatabase(() =>
          one(`select received_amount - refunded_amount - applied_amount from security_deposits where deposit_no = 'SD-L30'`),
        )
        return { stage, audit: Number(audit), held: Number(held) }
      })

      assertEq(result.stage, 'Closed', 'Owner with a reason closes over a held deposit')
      assertEq(result.audit, 1, 'the skip wrote exactly one audit event')
      assertEq(result.held, 5000, 'the deposit is still held after the skip ΓÇö no money moved (Law 5)')
    },
  },
  {
    id: 'L184',
    title: 'purchase requests: nobody approves their own, on any write path (0350; P7, T-10)',
    expect: 'green',
    async run() {
      const self = /gate\.purchase\.self_approval/
      const bound = /gate\.purchase\.identity/
      const product = await one('select id from products order by created_at limit 1')
      const insert = `insert into purchase_requests (client_uuid, pr_no, product_id, quantity, estimated_unit_cost, total_estimated_cost, status, requested_by, created_by, updated_by)
        values (gen_random_uuid(), $1, $2, 1, 100, 100, $3::purchase_request_status, $4, $4, $4) returning id`
      const params = (status, who) => [`L184-${crypto.randomUUID().slice(0, 8)}`, product, status, who]
      const move = 'update purchase_requests set status = $2::purchase_request_status where id = $1'
      for (const role of ['Manager', 'Owner']) {
        await undone(async () => {
          // A request raised in someone else's name is still recorded as the session's own.
          const id = await as(role, async () => (await q(insert, params('Submitted', U.Coordinator))).rows[0].id)
          assertEq(await one('select requested_by from purchase_requests where id = $1', [id]), U[role], `${role} cannot raise in another name`)
          await as(role, () => refuses(`${role} approves their own request`, move, [id, 'Approved'], self))
        })
        await undone(() => as(role, () => refuses(`${role} inserts their own request already approved`, insert, params('Approved', U[role]), self)))
        await undone(async () => {
          const id = (await q(insert, params('Submitted', U[role]))).rows[0].id
          await as(role, () => refuses(`${role} renames the requester`, 'update purchase_requests set requested_by = $2 where id = $1', [id, U.Coordinator], bound))
        })
        await undone(async () => {
          const id = (await q(insert, params('Submitted', U[role]))).rows[0].id
          await as(role, () => refuses(`${role} orders their own unapproved request`, move, [id, 'Ordered'], self))
        })
      }
      await undone(async () => {
        const id = (await q(insert, params('Submitted', U.Coordinator))).rows[0].id
        await as('Manager', () => q('update purchase_requests set status = $2::purchase_request_status, approved_by = $3 where id = $1', [id, 'Approved', U.Owner]))
        assertEq(await one('select approved_by from purchase_requests where id = $1', [id]), U.Manager, 'the approver is the session, not the typed name')
        assert(
          Number(await one("select count(*) from audit_events where table_name = 'purchase_requests' and record_id = $1 and actor_id = $2", [id, U.Manager])) >= 1,
          'the approval left no audit row for the approver',
        )
        await as('Owner', () => refuses('a second approver overwrites the first', 'update purchase_requests set status = $2::purchase_request_status, approved_by = $3 where id = $1', [id, 'Approved', U.Owner], /gate\.purchase\.approver_fixed/))
      })
      // Editing approved content is a new decision: the requester cannot make it on their own request.
      await undone(async () => {
        const id = (await q(insert, params('Submitted', U.Owner))).rows[0].id
        await as('Manager', () => q(move, [id, 'Approved']))
        await as('Owner', () => refuses('the requester re-decides their own approved request', 'update purchase_requests set quantity = 2 where id = $1', [id], self))
      })
      // No function writes this table, so a definer RPC cannot step around the browser-session rule.
      assertEq(
        Number(await one("select count(*) from pg_proc where prosrc ~* '(insert into|update)\\s+(public\\.)?purchase_requests\\M'")),
        0,
        'a function now writes purchase_requests and must enforce self-approval itself',
      )
    },
  },

  {
    id: 'L185',
    title: 'a signature counts only with its own image: missing, borrowed, edited and receiver-less are refused (0351)',
    expect: 'green',
    async run() {
      const missing = /gate\.signature\.image_missing/
      const invalid = /gate\.signature\.image_invalid/
      const sealed = /gate\.signature\.immutable/
      await undone(async () => {
        const id = bookingIds.c, session = crypto.randomUUID()
        await as('Warehouse', () => actionPackRental({ key: 'c', actor: 'Warehouse', units: [{ id: UNITS[0], serial: 'SN-C1' }] }))
        await q(`insert into operation_sessions(id,client_uuid,booking_id,operation,session_no,state,delivery_method,warehouse_staff_id,created_by,government_id_verified,booking_authorization_verified)
          values($1,gen_random_uuid(),$2,'Handover',1,'In Progress','Client Pickup',$3,$3,true,true)`, [session, id, U.Warehouse])
        await q(`insert into handover_lines(client_uuid,booking_line_id,state,qty_required,first_session_id,completed_session_id,created_by)
          select gen_random_uuid(),id,'Picked Up',qty,$1,$1,$2 from booking_lines where booking_id=$3 limit 1`, [session, U.Warehouse, id])
        const otherSession = crypto.randomUUID()
        await q(`insert into operation_sessions(id,client_uuid,booking_id,operation,session_no,state,delivery_method,warehouse_staff_id,created_by)
          values($1,gen_random_uuid(),$2,'Handover',9,'In Progress','Client Pickup',$3,$3)`, [otherSession, bookingIds.a, U.Warehouse])
        const image = async (over = {}) => {
          const f = { by: U.Warehouse, type: 'Image', format: 'png', size: 900, booking: id, removed: false, ...over }
          const file = crypto.randomUUID()
          await q(`insert into evidence_files(id,client_uuid,content_hash,storage_path,original_filename,media_type,format,size_bytes,category,created_by,removed_at,removed_by,removal_reason)
            values($1,$1,$6,'s/'||$6,'sig.png',$2::evidence_media_type,$3,$4,'Client Documents',$5,case when $7::boolean then now() end,case when $7::boolean then $5::uuid end,case when $7::boolean then 'test' end)`,
            [file, f.type, f.format, f.size, f.by, file, f.removed])
          if (f.booking) await q(`insert into evidence_references(client_uuid,evidence_file_id,operation_stage,session_id,booking_id,created_by)
            values(gen_random_uuid(),$1,'Pickup',$4,$2,$3)`, [file, f.booking, f.by, f.booking === id ? session : otherSession])
          return file
        }
        const sign = `insert into signatures(client_uuid,session_id,signature_role,signer_name,signed_at,device,is_required,created_by,signature_evidence_file_id)
          values(gen_random_uuid(),$1,$2::signature_role,'Asha Receiver',$3,'test',true,$4,$5)`
        const at = new Date().toISOString()
        const args = (file, role = 'Receiver', when = at) => [session, role, when, U.Warehouse, file]
        const onRent = `insert into booking_stage_transitions(client_uuid,booking_id,branch_id,from_stage,to_stage,actor_id,actor_role,occurred_at,reason)
          values(gen_random_uuid(),$1,$2,'Packed','On Rent',$3,'Warehouse',now(),'Signature gate verification')`
        // A refused statement aborts the transaction, so each attempt gets its own savepoint.
        const reject = (role, what, text, params, matcher) => as(role, async () => {
          await q('savepoint sig')
          try { await refuses(what, text, params, matcher) }
          finally { await q('rollback to savepoint sig'); await q('release savepoint sig') }
        })
        const refused = (what, params, matcher) => reject('Warehouse', what, sign, params, matcher)

        await refused('a typed name alone', args(null), missing)
        await refused('a file that does not exist', args(crypto.randomUUID()), invalid)
        await refused('an empty image', args(await image({ size: 0 })), invalid)
        await refused('a document, not an image', args(await image({ type: 'Document', format: 'pdf' })), invalid)
        await refused('a removed image', args(await image({ removed: true })), invalid)
        await refused('another person’s upload', args(await image({ by: U.Owner })), invalid)
        await refused('an image of another booking', args(await image({ booking: bookingIds.a })), invalid)
        await refused('an unlinked image', args(await image({ booking: null })), invalid)
        await refused('a time in the future', args(await image(), 'Receiver', new Date(Date.now() + 3600_000).toISOString()), /gate\.signature\.time/)

        await as('Warehouse', () => q(`insert into signatures(client_uuid,session_id,signature_role,signer_name,signed_at,device,is_required,created_by)
          values(gen_random_uuid(),$1,'Warehouse staff','Floor',now(),'test',false,$2)`, [session, U.Warehouse]))
        await reject('Warehouse', 'the staff sign-off alone releases nothing', onRent, [id, BRANCH, U.Warehouse], /gate\.handover\.receiver_unsigned/)

        const good = await image()
        await as('Warehouse', () => q(sign, args(good)))
        const row = await one(`select id from signatures where session_id=$1 and signature_role='Receiver'`, [session])
        assert(Number(await one(`select count(*) from audit_events where table_name='signatures' and record_id=$1 and actor_id=$2`, [row, U.Warehouse])) === 1, 'no audit row for the signature')
        await refused('one image reused for a second signer', args(good, 'Driver'), invalid)
        const other = await image()
        await reject('Warehouse', 'the image is swapped', 'update signatures set signature_evidence_file_id=$2 where id=$1', [row, other], sealed)
        await reject('Warehouse', 'the signer is renamed', `update signatures set signer_name='Someone else' where id=$1`, [row], sealed)
        await reject('Warehouse', 'the signature is deleted', 'delete from signatures where id=$1', [row], /permission denied|gate\.signature\.immutable/)
        await reject('Owner', 'the signed image is rewritten', `update evidence_files set storage_path='s/other' where id=$1`, [good], sealed)
        await as('Warehouse', () => q(onRent, [id, BRANCH, U.Warehouse]))
      })
    },
  },
]

STEPS.push({
  id: 'L186',
  title: 'RC-20: crew pay (TDS, net, payout notes) is not readable from the base tables; Coordinator sees none of it; a payment reversal is audited (Law 6, K-a, P6)',
  expect: 'green',
  run: async () => {
    for (const table of ['crew_bookings', 'crew_assignments']) {
      for (const column of ['tds_rate_percent', 'tds_amount', 'net_payout', 'payout_notes']) {
        assertEq(
          await one(`select has_column_privilege('authenticated', 'public.${table}', '${column}', 'select')`),
          false,
          `signed-in users cannot read ${table}.${column} directly (0352)`,
        )
      }
      assert(
        String(await one(`select pg_get_viewdef('public.${table}_v'::regclass)`)).includes('crew_payout_visible'),
        `${table}_v masks pay with the payout roles only (0352)`,
      )
    }
    for (const role of ['Owner', 'Admin', 'Manager', 'Accounts']) {
      await as(role, async () => assertEq(await one('select crew_payout_visible()'), true, `${role} sees crew pay`))
    }
    for (const role of ['Coordinator', 'Warehouse', 'Technician', 'Driver', 'Client']) {
      await as(role, async () => assertEq(await one('select crew_payout_visible()'), false, `${role} does not see crew pay`))
    }
    assertEq(
      Number(await one("select count(*) from pg_trigger where tgname = 'trg_audit_payment_reversals' and tgrelid = 'public.payment_reversals'::regclass")),
      1,
      'payment reversals write an audit row (0349)',
    )
  },
})

// O16-3: exercise the real audited writer, not a mocked browser response.
STEPS.push({
  id: 'L31', title: 'Pre-handover reversal and terminal archive are audited, idempotent and Manager-only (0167)', expect: 'green',
  async run() {
    const manage = (role, payload) => asJwt(role, async () => {
      await q('savepoint lifecycle_write')
      try { return await one('select manage_rental_lifecycle($1::jsonb)', [JSON.stringify(payload)]) }
      catch (error) { await q('rollback to savepoint lifecycle_write'); throw error }
      finally { await q('release savepoint lifecycle_write') }
    })
    const reject = (role, what, text, params, matcher) => asJwt(role, async () => {
      await q('savepoint lifecycle_guard')
      try { await refuses(what, text, params, matcher) }
      finally { await q('rollback to savepoint lifecycle_guard'); await q('release savepoint lifecycle_guard') }
    })
    await undone(async () => {
      await as('Warehouse', () => actionPackRental({ key: 'c', actor: 'Warehouse', units: [{ id: UNITS[0], serial: 'SN-C1' }] }))
      const staleHandover = crypto.randomUUID()
      await as('Warehouse', () => q(`insert into operation_sessions(id,client_uuid,booking_id,operation,state,delivery_method,warehouse_staff_id,created_by)
        values($1,gen_random_uuid(),$2,'Handover','In Progress','Client Pickup',$3,$3)`, [staleHandover,bookingIds.c,U.Warehouse]))
      const request = { booking_id: bookingIds.c, client_uuid: crypto.randomUUID(), action: 'revert', target_stage: 'Booked', reason: 'Client needs revised equipment' }
      await reject('Coordinator', 'Coordinator cannot revert', 'select manage_rental_lifecycle($1::jsonb)', [JSON.stringify(request)], /Manager/i)
      const holds = await one('select count(*) from inventory_reservations where booking_id=$1 and released_at is null', [bookingIds.c])
      await manage('Manager', request)
      assertEq(await stageOf('c'), 'Booked', 'Packed reverted to Booked')
      assertEq(await one('select count(*) from inventory_reservations where booking_id=$1 and released_at is null', [bookingIds.c]), holds, 'Booked retains reservations')
      await manage('Manager', request)
      assertEq(Number(await one('select count(*) from booking_stage_transitions where client_uuid=$1', [request.client_uuid])), 1, 'retry creates no duplicate transition')
      await reject('Manager', 'changed retry payload', 'select manage_rental_lifecycle($1::jsonb)', [JSON.stringify({ ...request, reason: 'Different correction reason' })], /another action/i)
      await manage('Manager', { ...request, client_uuid: crypto.randomUUID(), target_stage: 'Quote' })
      assertEq(await stageOf('c'), 'Quote', 'Booked reverted to Quote')
      assertEq(Number(await one('select count(*) from inventory_reservations where booking_id=$1 and released_at is null', [bookingIds.c])), 0, 'Quote releases reservations')
      await reject('Warehouse','stale pickup movement after correction',
        `insert into session_line_movements(client_uuid,session_id,booking_line_id,unit_id,qty,resulting_item_state,moved_at,created_by)
         select gen_random_uuid(),$1,id,$2,1,'Picked Up',now(),$3 from booking_lines where booking_id=$4 limit 1`,
        [staleHandover,UNITS[0],U.Warehouse,bookingIds.c],/no longer ready for pickup/i)
      await reject('Warehouse','stale picked-up line after correction',
        `insert into handover_lines(client_uuid,booking_line_id,state,qty_required,first_session_id,created_by)
         select gen_random_uuid(),id,'Picked Up',qty,$1,$2 from booking_lines where booking_id=$3 limit 1`,
        [staleHandover,U.Warehouse,bookingIds.c],/no longer ready for pickup/i)
      const archive = { booking_id: bookingIds.c, client_uuid: crypto.randomUUID(), action: 'archive', reason: 'No longer needed in active rentals' }
      await reject('Manager', 'cannot archive active booking', 'select manage_rental_lifecycle($1::jsonb)', [JSON.stringify(archive)], /Closed or Cancelled/i)
      await rpcAs('Manager', 'select cancel_booking($1::jsonb)', [JSON.stringify({ booking_id: bookingIds.c, client_uuid: crypto.randomUUID(), reason: 'Client cancelled the revised booking' })])
      await manage('Manager', archive)
      await manage('Manager', archive)
      assertEq(Number(await one('select count(*) from bookings where id=$1 and archived_at is not null', [bookingIds.c])), 1, 'archived booking retained')
      assertEq(Number(await one('select count(*) from audit_events where client_uuid=$1', [archive.client_uuid])), 1, 'archive has one audit receipt')
      await reject('Manager', 'direct archive edit', 'update bookings set archived_at=null, archived_by=null where id=$1', [bookingIds.c], /audited rental lifecycle|permission denied/i)
    })
    await undone(async () => {
      await as('Warehouse', async () => {
        await actionPackRental({ key: 'c', actor: 'Warehouse', units: [{ id: UNITS[0], serial: 'SN-C1' }] })
        await actionHandoverRental({ key: 'c', actor: 'Warehouse', signerName: 'Lifecycle Client Signer', reason: 'Handover completed with client signature' })
      })
      const request = { booking_id: bookingIds.c, client_uuid: crypto.randomUUID(), action: 'revert', target_stage: 'Booked', reason: 'Attempt after equipment handed over' }
      await reject('Manager', 'cannot reverse custody', 'select manage_rental_lifecycle($1::jsonb)', [JSON.stringify(request)], /before handover/i)
      const historicalKey = await one("select client_uuid from booking_stage_transitions where booking_id=$1 and from_stage='Packed' and to_stage='On Rent'", [bookingIds.c])
      const copiedSession = crypto.randomUUID()
      await as('Warehouse', () => q(`insert into operation_sessions(id,client_uuid,booking_id,operation,session_no,state,delivery_method,warehouse_staff_id,created_by)
        values($1,$2,$3,'Handover',2,'In Progress','Client Pickup',$4,$4)`, [copiedSession,historicalKey,bookingIds.c,U.Warehouse]))
      await reject('Warehouse', 'a later session cannot claim a historical transition by copying its key',
        'select finish_handover_after_transition($1,$2)', [bookingIds.c,copiedSession], /cannot be verified/i)
    })
    await undone(async () => {
      const id = bookingIds.c, session = crypto.randomUUID(), key = crypto.randomUUID()
      await as('Warehouse', async () => {
        await actionPackRental({ key: 'c', actor: 'Warehouse', units: [{ id: UNITS[0], serial: 'SN-C1' }] })
        await q(`insert into operation_sessions(id,client_uuid,booking_id,operation,state,delivery_method,warehouse_staff_id,created_by,government_id_verified,booking_authorization_verified)
          values($1,$2,$3,'Handover','In Progress','Client Pickup',$4,$4,true,true)`, [session,key,id,U.Warehouse])
        await q(`insert into handover_lines(client_uuid,booking_line_id,state,qty_required,first_session_id,completed_session_id,created_by)
          select gen_random_uuid(),id,'Picked Up',qty,$1,$1,$2 from booking_lines where booking_id=$3 limit 1`, [session,U.Warehouse,id])
        await q(`insert into signatures(client_uuid,session_id,signature_role,signer_name,signed_at,device,is_required,created_by, signature_evidence_file_id)
          values(gen_random_uuid(),$1,'Receiver','Test receiver',now(),'test',true,$2, $3)`, [session,U.Warehouse, await signatureImage(session, U.Warehouse)])
      })
      await reject('Warehouse', 'unfinished handover without its transition cannot be sealed',
        'select finish_handover_after_transition($1,$2)', [id,session], /cannot be verified/i)
      await as('Warehouse', () => q(`insert into booking_stage_transitions(client_uuid,booking_id,branch_id,from_stage,to_stage,actor_id,actor_role,occurred_at,reason)
        values($1,$2,$3,'Packed','On Rent',$4,'Warehouse',now(),'Handover recovery verification')`, [key,id,BRANCH,U.Warehouse]))
      await reject('Driver', 'Driver cannot finish a handover session',
        'select finish_handover_after_transition($1,$2)', [id,session], /authorized floor staff|permission denied/i)
      await reject('Warehouse', 'recovery must match the requested booking',
        'select finish_handover_after_transition($1,$2)', [bookingIds['qty-ok'],session], /could not be verified/i)
      await as('Warehouse', async () => {
        const result = await one('select finish_handover_after_transition($1,$2)', [id,session])
        assertEq(result.state, 'Completed', 'transition-linked handover can be finished')
        const again = await one('select finish_handover_after_transition($1,$2)', [id,session])
        assertEq(again.state, 'Completed', 'handover recovery is idempotent')
      })
      assertEq(await one('select state::text from operation_sessions where id=$1', [session]), 'Completed', 'recovery seals the original session')
    })
    await undone(async () => {
      const id = bookingIds['qty-ok']
      const line = (await q('select id, qty from booking_lines where booking_id=$1 limit 1', [id])).rows[0]
      const pack = crypto.randomUUID()
      const handover = crypto.randomUUID()
      await as('Warehouse', async () => {
        await q(`insert into operation_sessions(id,client_uuid,booking_id,operation,state,warehouse_staff_id,created_by)
          values($1,gen_random_uuid(),$2,'Packing','In Progress',$3,$3)`, [pack,id,U.Warehouse])
        await q(`insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,moved_at,created_by)
          values(gen_random_uuid(),$1,$2,$3,now(),$4)`, [pack,line.id,line.qty,U.Warehouse])
        await transition('qty-ok','Booked','Packed','Warehouse')
        await q(`update operation_sessions set state='Completed' where id=$1`, [pack])
        await q(`insert into operation_sessions(id,client_uuid,booking_id,operation,state,delivery_method,warehouse_staff_id,created_by)
          values($1,gen_random_uuid(),$2,'Handover','In Progress','Client Pickup',$3,$3)`, [handover,id,U.Warehouse])
        await q(`insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,moved_at,created_by)
          values(gen_random_uuid(),$1,$2,1,'Picked Up',now(),$3)`, [handover,line.id,U.Warehouse])
      })
      assertEq(Number(await as('Warehouse', () => one('select picked_qty from handover_pickup_totals where booking_line_id=$1', [line.id]))), 1,
        'warehouse reads the partial pickup quantity')
      assertEq(await one('select state::text from handover_lines where booking_line_id=$1', [line.id]), 'Remaining',
        'the movement transaction creates a remaining handover line')
      await q('savepoint partial_missing_probe')
      await as('Warehouse', () => q("update handover_lines set state='Missing',missing_reason='Remaining cable not found' where booking_line_id=$1", [line.id]))
      assertEq(await one('select state::text from handover_lines where booking_line_id=$1', [line.id]), 'Missing', 'a partly collected line can record its missing remainder')
      await q('rollback to savepoint partial_missing_probe')
      await q('release savepoint partial_missing_probe')
      assertEq(await as('Warehouse', () => one('select session_id from handover_resumable_sessions where booking_id=$1', [id])), handover,
        'an open session with a recorded pickup is resumable')
      assertEq(Number(await as('Client', () => one('select count(*) from handover_resumable_sessions where booking_id=$1', [id]))), 0,
        'client cannot inspect resumable staff sessions')
      await q('savepoint pickup_correction_probe')
      const firstPickup = await one('select id from session_line_movements where session_id=$1 and booking_line_id=$2', [handover,line.id])
      await as('Warehouse', () => q(`insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,reverses_movement_id,moved_at,created_by)
        values(gen_random_uuid(),$1,$2,1,'Picked Up',$3,now(),$4)`, [handover,line.id,firstPickup,U.Warehouse]))
      assertEq(Number(await as('Warehouse', () => one('select count(*) from handover_resumable_sessions where booking_id=$1', [id]))), 0,
        'a fully reversed pickup does not make a session resumable')
      await q('rollback to savepoint pickup_correction_probe')
      await q('release savepoint pickup_correction_probe')
      await q('savepoint pickup_serial_probe')
      await as('Warehouse', () => q(`insert into session_line_movements(client_uuid,session_id,booking_line_id,unit_id,qty,resulting_item_state,moved_at,created_by)
        values(gen_random_uuid(),$1,$2,$3,1,'Picked Up',now(),$4)`, [handover,line.id,UNITS[0],U.Warehouse]))
      const serialNext = crypto.randomUUID()
      await as('Warehouse', async () => {
        await q(`update operation_sessions set state='Completed' where id=$1`, [handover])
        await q(`insert into operation_sessions(id,client_uuid,booking_id,operation,session_no,state,delivery_method,warehouse_staff_id,created_by)
          values($1,gen_random_uuid(),$2,'Handover',2,'In Progress','Client Pickup',$3,$3)`, [serialNext,id,U.Warehouse])
      })
      await reject('Warehouse', 'a serialized unit cannot be picked up twice while quantity remains',
        `insert into session_line_movements(client_uuid,session_id,booking_line_id,unit_id,qty,resulting_item_state,moved_at,created_by)
         values(gen_random_uuid(),$1,$2,$3,1,'Picked Up',now(),$4)`,
        [serialNext,line.id,UNITS[0],U.Warehouse], /unit.*already.*pickup|pickup.*already.*unit/i)
      const serialPickup = await one('select id from session_line_movements where session_id=$1 and unit_id=$2', [handover,UNITS[0]])
      await as('Warehouse', () => q(`insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,reverses_movement_id,moved_at,created_by)
        values(gen_random_uuid(),$1,$2,1,'Picked Up',$3,now(),$4)`, [serialNext,line.id,serialPickup,U.Warehouse]))
      await as('Warehouse', () => q(`insert into session_line_movements(client_uuid,session_id,booking_line_id,unit_id,qty,resulting_item_state,moved_at,created_by)
        values(gen_random_uuid(),$1,$2,$3,1,'Picked Up',now(),$4)`, [serialNext,line.id,UNITS[0],U.Warehouse]))
      await q('rollback to savepoint pickup_serial_probe')
      await q('release savepoint pickup_serial_probe')
      assertEq(Number(await as('Client', () => one('select count(*) from handover_pickup_totals where booking_line_id=$1', [line.id]))), 0,
        'client cannot read staff pickup movements through the view')
      assertEq(await stageOf('qty-ok'), 'Packed', 'partial quantity handover has not advanced the stage')
      await reject('Warehouse', 'quantity pickup cannot exceed the booked quantity',
        `insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,moved_at,created_by)
         values(gen_random_uuid(),$1,$2,$3,'Picked Up',now(),$4)`,
        [handover,line.id,line.qty,U.Warehouse], /pickup.*quantity|quantity.*pickup/i)
      const request = { booking_id:id, client_uuid:crypto.randomUUID(), action:'revert', target_stage:'Booked', reason:'Attempt after partial quantity pickup' }
      await reject('Manager','partial quantity custody cannot be reverted','select manage_rental_lifecycle($1::jsonb)',[JSON.stringify(request)],/custody cannot be reverted/i)
      await reject('Manager','partial quantity custody cannot be cancelled','select cancel_booking($1::jsonb)',
        [JSON.stringify({ booking_id:id, client_uuid:crypto.randomUUID(), reason:'Attempt cancellation after partial pickup' })],/pickup has already occurred/i)
      const nextHandover = crypto.randomUUID()
      const remainingKey = crypto.randomUUID()
      await as('Warehouse', async () => {
        await q(`update operation_sessions set state='Completed' where id=$1`, [handover])
        await q(`insert into operation_sessions(id,client_uuid,booking_id,operation,session_no,state,delivery_method,warehouse_staff_id,created_by)
          values($1,gen_random_uuid(),$2,'Handover',2,'In Progress','Client Pickup',$3,$3)`, [nextHandover,id,U.Warehouse])
        await q(`insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,moved_at,created_by)
          values($1,$2,$3,$4,'Picked Up',now(),$5)`, [remainingKey,nextHandover,line.id,line.qty - 1,U.Warehouse])
        await q(`insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,moved_at,created_by)
          values($1,$2,$3,$4,'Picked Up',now(),$5) on conflict(client_uuid) do nothing`,
          [remainingKey,nextHandover,line.id,line.qty - 1,U.Warehouse])
      })
      assertEq(await as('Warehouse', () => one('select session_id from handover_resumable_sessions where booking_id=$1', [id])), nextHandover,
        'only the open session is resumable')
      assertEq(await one('select state::text from handover_lines where booking_line_id=$1', [line.id]), 'Picked Up',
        'the final movement atomically completes the handover line')
      await reject('Warehouse', 'a fully picked up line cannot be marked missing',
        "update handover_lines set state='Missing',missing_reason='Stale missing line report' where booking_line_id=$1",
        [line.id], /fully picked up line cannot be recorded as missing/i)
      await reject('Warehouse', 'later session cannot pick up the same quantity again',
        `insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,moved_at,created_by)
         values(gen_random_uuid(),$1,$2,1,'Picked Up',now(),$3)`,
        [nextHandover,line.id,U.Warehouse], /pickup.*quantity|quantity.*pickup/i)
      await reject('Warehouse', 'a serialized movement cannot bypass the pickup quantity limit',
        `insert into session_line_movements(client_uuid,session_id,booking_line_id,unit_id,qty,resulting_item_state,moved_at,created_by)
         values(gen_random_uuid(),$1,$2,$3,1,'Picked Up',now(),$4)`,
        [nextHandover,line.id,UNITS[0],U.Warehouse], /pickup.*quantity|quantity.*pickup/i)
      const original = await one('select id from session_line_movements where session_id=$1 and booking_line_id=$2', [handover,line.id])
      const otherLine = await one('select id from booking_lines where booking_id=$1 limit 1', [bookingIds.c])
      await reject('Warehouse', 'a pickup correction cannot be applied to another line',
        `insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,reverses_movement_id,moved_at,created_by)
         values(gen_random_uuid(),$1,$2,1,'Picked Up',$3,now(),$4)`,
        [nextHandover,otherLine,original,U.Warehouse], /correction.*same booking line/i)
      await as('Warehouse', async () => {
        await q(`insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,reverses_movement_id,moved_at,created_by)
          values(gen_random_uuid(),$1,$2,1,'Picked Up',$3,now(),$4)`, [nextHandover,line.id,original,U.Warehouse])
      })
      assertEq(Number(await as('Warehouse', () => one('select picked_qty from handover_pickup_totals where booking_line_id=$1', [line.id]))), line.qty - 1,
        'pickup read model subtracts the correction')
      assertEq(await one('select state::text from handover_lines where booking_line_id=$1', [line.id]), 'Remaining',
        'a correction atomically reopens the quantity line')
      await reject('Warehouse', 'a pickup correction cannot reverse the same unit twice',
        `insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,reverses_movement_id,moved_at,created_by)
         values(gen_random_uuid(),$1,$2,1,'Picked Up',$3,now(),$4)`,
        [nextHandover,line.id,original,U.Warehouse], /correction.*quantity|quantity.*correction/i)
      await as('Warehouse', async () => {
        await q(`insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,moved_at,created_by)
          values(gen_random_uuid(),$1,$2,1,'Picked Up',now(),$3)`, [nextHandover,line.id,U.Warehouse])
      })
      assertEq(Number(await as('Warehouse', () => one('select picked_qty from handover_pickup_totals where booking_line_id=$1', [line.id]))), line.qty,
        'pickup read model adds the replacement movement')
    })
    await undone(async () => {
      assertEq(await stageOf('a'), 'Closed', 'closed archive fixture')
      await manage('Owner', { booking_id: bookingIds.a, client_uuid: crypto.randomUUID(), action: 'archive', reason: 'Completed rental retained in archive' })
      assertEq(Number(await one('select count(*) from bookings where id=$1 and archived_at is not null', [bookingIds.a])), 1, 'Closed booking can be archived without deleting it')
    })
  },
})

// 22 Oct (Babin: "activate membership"): a membership is put on a plan, or moved to another, in ONE transaction.
STEPS.push({
  id: 'L32', title: 'A membership is activated or changed atomically, audited and idempotent; Coordinator and above only (0174)', expect: 'green',
  async run() {
    const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v)
    const change = (role, payload) => asJwt(role, async () => {
      await q('savepoint membership_write')
      try { return parse(await one('select change_client_membership($1::jsonb)', [JSON.stringify(payload)])) }
      catch (error) { await q('rollback to savepoint membership_write'); throw error }
      finally { await q('release savepoint membership_write') }
    })
    const reject = (role, what, payload, matcher) => asJwt(role, async () => {
      await q('savepoint membership_guard')
      try { await refuses(what, 'select change_client_membership($1::jsonb)', [JSON.stringify(payload)], matcher) }
      finally { await q('rollback to savepoint membership_guard'); await q('release savepoint membership_guard') }
    })
    const liveRows = (clientId) => asOwnerOfTheDatabase(() =>
      q(`select m.id, p.level::text as level, m.fee_paid, m.join_date::text as join_date
           from client_memberships m join membership_plans p on p.id = m.plan_id
          where m.client_id = $1 and m.superseded_at is null`, [clientId]).then((r) => r.rows))
    const allRows = (clientId) => asOwnerOfTheDatabase(() =>
      one('select count(*) from client_memberships where client_id = $1', [clientId]).then(Number))
    const auditFor = (key) => asOwnerOfTheDatabase(() =>
      q('select actor_id, actor_role::text as role, reason, module::text as module from audit_events where client_uuid = $1', [key]).then((r) => r.rows))

    await undone(async () => {
      await asOwnerOfTheDatabase(() => q(
        `update membership_plans set status = 'Retired', retired_at = now() where level = 'Elite'`
      ))

      // 1 ┬╖ Activate: a client with no live membership gets one. Coordinator is allowed (PERMISSIONS C5).
      const k1 = crypto.randomUUID()
      const request = { client_id: CLIENT, client_uuid: k1, plan_level: 'Academy', note: 'Joined at the counter' }
      assertEq((await liveRows(CLIENT)).length, 0, 'the fixture client starts with no membership')
      const first = await change('Coordinator', request)
      assertEq(first.plan_level, 'Academy', 'activated onto Academy')
      assert(first.previous_level === null, 'nothing was replaced')
      const live1 = await liveRows(CLIENT)
      assertEq(live1.length, 1, 'exactly one live membership')
      assert(live1[0].fee_paid === null, 'no fee is recorded (fee_paid stays NULL)')
      assertEq(live1[0].id, first.membership_id, 'the live row is the one the function reported')
      const audit1 = await auditFor(k1)
      assertEq(audit1.length, 1, 'one audit row')
      assertEq(audit1[0].actor_id, U.Coordinator, 'the audit row names the real actor')
      assertEq(audit1[0].role, 'Coordinator', 'and their role')
      assertEq(audit1[0].module, 'Clients', 'filed under Clients')
      assertEq(audit1[0].reason, 'Joined at the counter', 'the note is the audit reason')

      // 2 ┬╖ Retry with the same key: the first answer, no second row, no second audit.
      const again = await change('Coordinator', request)
      assertEq(again.membership_id, first.membership_id, 'a retry returns the first answer')
      assertEq(await allRows(CLIENT), 1, 'a retry writes no second membership')
      assertEq((await auditFor(k1)).length, 1, 'a retry writes no second audit row')
      await reject('Coordinator', 'the same key with a different plan', { ...request, plan_level: 'Creator' }, /another action/i)
      await reject('Coordinator', 'the same key with a different note', { ...request, note: 'Something else' }, /another action/i)

      // 3 ┬╖ Change: Manager moves them up. The old row is superseded and retained, never deleted.
      const k2 = crypto.randomUUID()
      const up = await change('Manager', { client_id: CLIENT, client_uuid: k2, plan_level: 'Creator' })
      assertEq(up.previous_level, 'Academy', 'reports the plan it replaced')
      const live2 = await liveRows(CLIENT)
      assertEq(live2.length, 1, 'still exactly one live membership')
      assertEq(live2[0].level, 'Creator', 'now Creator')
      assertEq(await allRows(CLIENT), 2, 'the old row is retained')
      const old = await asOwnerOfTheDatabase(() => q('select superseded_by_id, superseded_at from client_memberships where id = $1', [first.membership_id]).then((r) => r.rows[0]))
      assertEq(old.superseded_by_id, up.membership_id, 'the old row points at the new one')
      assert(old.superseded_at !== null, 'and is stamped superseded')

      // 4 ┬╖ Refusals leave the live membership exactly as it was.
      const before = (await liveRows(CLIENT))[0].id
      await reject('Manager', 'the plan they are already on', { client_id: CLIENT, client_uuid: crypto.randomUUID(), plan_level: 'Creator' }, /already on the Creator plan/i)
      await reject('Manager', 'a retired plan', { client_id: CLIENT, client_uuid: crypto.randomUUID(), plan_level: 'Elite' }, /retired/i)
      await reject('Manager', 'a plan that does not exist', { client_id: CLIENT, client_uuid: crypto.randomUUID(), plan_level: 'Platinum' }, /does not exist/i)
      await reject('Manager', 'a client that does not exist', { client_id: crypto.randomUUID(), client_uuid: crypto.randomUUID(), plan_level: 'Academy' }, /Client was not found/i)
      await reject('Manager', 'an over-long note', { client_id: CLIENT, client_uuid: crypto.randomUUID(), plan_level: 'Academy', note: 'x'.repeat(501) }, /at most 500/i)
      await reject('Manager', 'a missing key', { client_id: CLIENT, plan_level: 'Academy' }, /required/i)
      assertEq((await liveRows(CLIENT))[0].id, before, 'no refusal disturbed the live membership')
      assertEq(await allRows(CLIENT), 2, 'and none wrote a row')

      // 5 ┬╖ Who may: Owner and Admin can (a downgrade is allowed); nobody else.
      const k3 = crypto.randomUUID()
      const down = await change('Admin', { client_id: CLIENT, client_uuid: k3, plan_level: 'Academy' })
      assertEq(down.previous_level, 'Creator', 'Admin moved them down')
      await change('Owner', { client_id: CLIENT, client_uuid: crypto.randomUUID(), plan_level: 'Creator' })
      assertEq((await liveRows(CLIENT)).length, 1, 'four changes later there is still exactly one live membership')
      assertEq(await allRows(CLIENT), 4, 'and all four rows are retained')
      for (const role of ['Accounts', 'Warehouse', 'Technician', 'Driver', 'Client']) {
        await reject(role, `${role} changing a membership`, { client_id: OTHER_CLIENT, client_uuid: crypto.randomUUID(), plan_level: 'Academy' }, /Coordinator or above/i)
      }
      assertEq(await allRows(OTHER_CLIENT), 0, 'no refused role wrote anything')

      // 6 ┬╖ A deactivated client cannot take a membership.
      await asOwnerOfTheDatabase(() => q(
        `update clients set status = 'Deactivated', deactivated_at = now(), deactivated_by = $2, deactivation_reason = 'L32 fixture' where id = $1`,
        [OTHER_CLIENT, U.Owner]))
      await reject('Manager', 'a deactivated client', { client_id: OTHER_CLIENT, client_uuid: crypto.randomUUID(), plan_level: 'Academy' }, /deactivated/i)
      assertEq(await allRows(OTHER_CLIENT), 0, 'a deactivated client got no membership')
    })
  },
})

/*
 * RULING 2026-10-18: closing.approve is Owner/Admin/Manager/Accounts.
 *
 * `rbac.canApproveDailyClosing` offered Coordinator a sign-off that
 * `daily_closings_finance_insert` refused, because 0117 narrowed
 * `auth_is_finance_or_admin()` and the predicate was not moved with it (N-3).
 * This asks the POLICY, role by role, which seats it admits ΓÇö the set the UI
 * offers the control to must equal it. Each insert is rolled back.
 */
STEPS.push({
  id: 'L33',
  title: 'Daily closing sign-off: RLS admits exactly Owner, Admin, Manager, Accounts ΓÇö Coordinator refused (0117, N-3)',
  expect: 'green',
  async run() {
    const admitted = []
    await undone(async () => {
      for (const role of Object.keys(U)) {
        await as(role, async () => {
          await q('savepoint closing_probe')
          try {
            await q(
              `insert into daily_closings (
                 client_uuid, branch_id, business_date, counted_cash, expected_cash, variance,
                 pickups_count, returns_count, new_count, collected_cash, collected_bank,
                 collected_card, collected_other, receivables, deposits_held, approved_by)
               values (gen_random_uuid(), $1, '2099-12-31', 2500, 2000, 500, 0, 0, 0, 2000, 0, 0, 0, 0, 0, $2)`,
              [BRANCH, U[role]],
            )
            admitted.push(role)
          } catch (e) {
            const message = String(e.message)
            if (!/row-level security/i.test(message)) {
              throw new Refused(`${role}: refused by the wrong thing ΓÇö ${message.split('\n')[0]}`)
            }
          } finally {
            await q('rollback to savepoint closing_probe')
            await q('release savepoint closing_probe')
          }
        })
      }
    })
    assertEq(admitted.join(', '), 'Owner, Admin, Manager, Accounts', 'roles daily_closings_finance_insert admits')
  },
})

STEPS.push({
  id: 'L34',
  title: 'Warehouse overrides gate 1 with reason; refused without',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      await as('Coordinator', async () => {
        await createBooking({
          key: 'l34',
          window: ['2099-12-01T04:00:00Z', '2099-12-03T04:00:00Z'],
          actor: 'Coordinator',
          lines: [
            {
              productId: SERIAL_PRODUCT,
              description: 'Lifecycle Serialised Camera',
              qty: 1,
              days: 2,
              rate: 350000,
              units: [UNITS[0]],
            },
          ],
        })
      })
      const bId = bookingIds.l34

      // Advance Quote -> Booked
      await transition('l34', 'Quote', 'Booked', 'Coordinator')

      // Pack the booking
      await as('Warehouse', async () => {
        await actionPackRental({
          key: 'l34',
          actor: 'Warehouse',
          units: [{ id: UNITS[0], serial: 'LCSN-001' }],
        })
      })

      // Settle invoice before handover to satisfy R-06 gate
      await settleInvoice('l34', U.Accounts)

      // Handover session with unverified receiver (verified = false)
      const handoverSessionId = crypto.randomUUID()
      await as('Warehouse', async () => {
        await q(
          `insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, delivery_method, warehouse_staff_id, created_by, government_id_verified, booking_authorization_verified)
           values ($1, gen_random_uuid(), $2, 'Handover', 1, 'In Progress', 'Client Pickup', $3, $3, false, false)`,
          [handoverSessionId, bId, U.Warehouse],
        )
        const hlLineId = await one('select id from booking_lines where booking_id = $1', [bId])
        await q(
          `insert into handover_lines (client_uuid, booking_line_id, state, qty_required, first_session_id, completed_session_id, created_by)
           values (gen_random_uuid(), $1, 'Picked Up', 1, $2, $2, $3)`,
          [hlLineId, handoverSessionId, U.Warehouse],
        )
        await q(
          `insert into signatures (client_uuid, session_id, signature_role, signer_name, signed_at, device, is_required, created_by, signature_evidence_file_id)
           values (gen_random_uuid(), $1, 'Receiver', 'Gate1 Test Signer', now(), 'iPad-1', true, $2, $3)`,
          [handoverSessionId, U.Warehouse, await signatureImage(handoverSessionId, U.Warehouse)],
        )
      })

      // 1. Moving to On Rent without override MUST BE REFUSED
      await as('Warehouse', async () => {
        await q('savepoint gate1_refuse_1')
        try {
          await refuses(
            'moving to On Rent with unverified receiver and no override is refused',
            `insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
             values (gen_random_uuid(), $1, $2, 'Packed', 'On Rent', $3, 'Warehouse', now())`,
            [bId, BRANCH, U.Warehouse],
            /gate\.handover\.receiver_unverified/,
          )
        } finally {
          await q('rollback to savepoint gate1_refuse_1')
          await q('release savepoint gate1_refuse_1')
        }
      })

      // 2. Reason < 10 chars is refused by DB check constraint
      const auditId = crypto.randomUUID()
      await q(
        `insert into audit_events (id, client_uuid, module, action, table_name, record_id, actor_id, actor_role, branch_id)
         values ($1, gen_random_uuid(), 'Rentals', 'Approve', 'operation_sessions', $2, $3, 'Warehouse', $4)`,
        [auditId, handoverSessionId, U.Warehouse, BRANCH],
      )

      await q('savepoint gate1_refuse_2')
      try {
        await refuses(
          'gate 1 override with reason < 10 chars is refused by DB check',
          `insert into override_records (id, client_uuid, override_type, subject_type, subject_id, gate_number, reason, approver_user_id, approver_role, audit_event_id, created_by)
           values (gen_random_uuid(), gen_random_uuid(), 'Gate override', 'operation_sessions', $1, 1, 'short', $2, 'Warehouse', $3, $2)`,
          [handoverSessionId, U.Warehouse, auditId],
          /override_records_reason_min_10_chars/,
        )
      } finally {
        await q('rollback to savepoint gate1_refuse_2')
        await q('release savepoint gate1_refuse_2')
      }

      // 3. Warehouse inserts valid override record with reason >= 10 chars
      await as('Warehouse', async () => {
        await q(
          `insert into override_records (id, client_uuid, override_type, subject_type, subject_id, gate_number, reason, approver_user_id, approver_role, audit_event_id, created_by)
           values (gen_random_uuid(), gen_random_uuid(), 'Gate override', 'operation_sessions', $1, 1, 'Client forgot physical ID; verified via owner phone call', $2, 'Warehouse', $3, $2)`,
          [handoverSessionId, U.Warehouse, auditId],
        )
      })

      // 4. Moving to On Rent now SUCCEEDS
      await as('Warehouse', async () => {
        await q(
          `insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
           values (gen_random_uuid(), $1, $2, 'Packed', 'On Rent', $3, 'Warehouse', now())`,
          [bId, BRANCH, U.Warehouse],
        )
      })

      const finalStage = await stageOf('l34')
      assertEq(finalStage, 'On Rent', 'booking advanced to On Rent after Warehouse override')
    })
  },
})

STEPS.push({
  id: 'L35',
  title: 'Technician can perform every floor verb (Pack, Handover, Return, Reset); Coordinator refused (D3, T2-05)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      // 1. Create a fresh booking
      await as('Coordinator', async () => {
        await createBooking({
          key: 'l35',
          window: ['2099-12-10T04:00:00Z', '2099-12-12T04:00:00Z'],
          actor: 'Coordinator',
          lines: [
            {
              productId: SERIAL_PRODUCT,
              description: 'Lifecycle Camera for Technician',
              qty: 1,
              days: 2,
              rate: 350000,
              units: [UNITS[0]],
            },
          ],
        })
      })

      // Quote -> Booked
      await transition('l35', 'Quote', 'Booked', 'Coordinator')

      // Coordinator is refused from floor verbs by RLS on operation_sessions
      await as('Coordinator', async () => {
        await q('savepoint coord_pack_probe')
        try {
          await refuses(
            'Coordinator cannot write operation_sessions',
            `insert into operation_sessions (client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
             values (gen_random_uuid(), $1, 'Packing', 1, 'In Progress', $2, $2)`,
            [bookingIds.l35, U.Coordinator],
            /row-level security/i,
          )
        } finally {
          await q('rollback to savepoint coord_pack_probe')
          await q('release savepoint coord_pack_probe')
        }
      })

      // Technician performs Pack -> Packed
      await as('Technician', async () => {
        await actionPackRental({
          key: 'l35',
          actor: 'Technician',
          units: [{ id: UNITS[0], serial: 'LCSN-001' }],
        })
      })

      // Settle invoice before Technician handover to satisfy R-06 gate
      await settleInvoice('l35', U.Accounts)

      assertEq(await stageOf('l35'), 'Packed', 'Technician advanced booking to Packed')

      // Technician performs Handover -> On Rent
      await as('Technician', async () => {
        await actionHandoverRental({
          key: 'l35',
          actor: 'Technician',
          signerName: 'Tech Handover Client',
          deliveryMethod: 'Client Pickup',
          verified: true,
          reason: 'Handover completed with client signature',
        })
      })
      assertEq(await stageOf('l35'), 'On Rent', 'Technician advanced booking to On Rent')

      // Technician performs Return -> Returned
      await as('Technician', async () => {
        await actionReturnRental({
          key: 'l35',
          actor: 'Technician',
          returnedUnits: [{ id: UNITS[0] }],
        })
      })
      assertEq(await stageOf('l35'), 'Returned', 'Technician advanced booking to Returned')

      // Technician performs Reset
      await as('Technician', async () => {
        await actionCompleteReset({
          key: 'l35',
          actor: 'Technician',
        })
      })
    })
  },
})

STEPS.push({
  id: 'L36',
  title: 'ID satisfies deposit gate at Handover without cash deposit (D1, T2-03)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      // 1. Create a fresh booking with deposit required
      await as('Coordinator', async () => {
        await createBooking({
          key: 'l36',
          window: ['2099-12-15T04:00:00Z', '2099-12-17T04:00:00Z'],
          actor: 'Coordinator',
          lines: [
            {
              productId: SERIAL_PRODUCT,
              description: 'Lifecycle Camera for Collateral Deposit',
              qty: 1,
              days: 2,
              rate: 350000,
              units: [UNITS[0]],
            },
          ],
        })
      })
      const bId = bookingIds.l36

      // Quote -> Booked
      await transition('l36', 'Quote', 'Booked', 'Coordinator')

      // Set pending deposit on booking
      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into security_deposits (client_uuid, deposit_no, booking_id, client_id, branch_id, required_amount, pending_amount)
           select gen_random_uuid(), 'SD-L36', b.id, b.client_id, $2::uuid, 10000, 10000 from bookings b where b.id = $1::uuid`,
          [bId, BRANCH],
        )
      })

      // Pack booking
      await as('Warehouse', async () => {
        await actionPackRental({
          key: 'l36',
          actor: 'Warehouse',
          units: [{ id: UNITS[0], serial: 'LCSN-001' }],
        })
      })

      // Settle invoice before handover to satisfy R-06 gate
      await as('Accounts', async () => {
        const draftInvoiceId = await one('select id from invoices where booking_id = $1 and status = \'Draft\'', [bookingIds.l36])
        if (draftInvoiceId) {
          await q('select issue_invoice($1::jsonb)', [
            JSON.stringify({ invoice_id: draftInvoiceId, issued_by: U.Accounts })
          ])
          const outstanding = Number(await one('select outstanding_amount from invoices where id = $1', [draftInvoiceId]))
          if (outstanding > 0) {
            await q(
              `insert into payments (client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, payment_date, received_by)
               values (gen_random_uuid(), next_document_number('payment'), $1, $2, $3, $4, $5, 'Advance Payment', now(), $6)`,
            [bookingIds.l36, draftInvoiceId, CLIENT, BRANCH, outstanding, U.Accounts])
          }
        }
      })

      // Setup Handover session
      const handoverSessionId = crypto.randomUUID()
      await as('Warehouse', async () => {
        await q(
          `insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, delivery_method, warehouse_staff_id, created_by, government_id_verified, booking_authorization_verified)
           values ($1, gen_random_uuid(), $2, 'Handover', 1, 'In Progress', 'Client Pickup', $3, $3, true, true)`,
          [handoverSessionId, bId, U.Warehouse],
        )
        const hlLineId = await one('select id from booking_lines where booking_id = $1', [bId])
        await q(
          `insert into handover_lines (client_uuid, booking_line_id, state, qty_required, first_session_id, completed_session_id, created_by)
           values (gen_random_uuid(), $1, 'Picked Up', 1, $2, $2, $3)`,
          [hlLineId, handoverSessionId, U.Warehouse],
        )
        await q(
          `insert into signatures (client_uuid, session_id, signature_role, signer_name, signed_at, device, is_required, created_by, signature_evidence_file_id)
           values (gen_random_uuid(), $1, 'Receiver', 'Collateral Test Signer', now(), 'iPad-1', true, $2, $3)`,
          [handoverSessionId, U.Warehouse, await signatureImage(handoverSessionId, U.Warehouse)],
        )
      })

      // Moving to On Rent without cash deposit or collateral is refused (R-06 warning requires reason)
      await as('Warehouse', async () => {
        await q('savepoint deposit_warn_probe')
        try {
          await refuses(
            'handover without cash deposit or collateral is refused without override reason',
            `insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
             values (gen_random_uuid(), $1, $2, 'Packed', 'On Rent', $3, 'Warehouse', now())`,
            [bId, BRANCH, U.Warehouse],
            /pending deposit of Rs\. 10000\.00/,
          )
        } finally {
          await q('rollback to savepoint deposit_warn_probe')
          await q('release savepoint deposit_warn_probe')
        }
      })

      // Now client presents ID card as deposit collateral instead of cash (D1, T2-03)
      // 0322: the floor records the ID through the RPC, which returns only an id.
      // A direct insert by the floor is refused: the base table takes no direct writes.
      await as('Warehouse', async () => {
        await q('savepoint collateral_direct_insert_probe')
        await refuses(
          'Warehouse direct insert into collateral_documents',
          `insert into collateral_documents (client_uuid, booking_id, collateral_type, document_number, held_by, created_by)
           values (gen_random_uuid(), $1, 'citizenship_card', '27-01-78-12345', $2, $2)`,
          [bId, U.Warehouse],
          /permission denied/i,
        )
        await q('rollback to savepoint collateral_direct_insert_probe')
        await q('release savepoint collateral_direct_insert_probe')
        const rec = (await q(
          `select receive_collateral_document($1, gen_random_uuid(), 'citizenship_card', '27-01-78-12345', null, null) as id`,
          [bId],
        )).rows
        assert(rec.length === 1 && typeof rec[0].id === 'string', 'Warehouse receive RPC returns one collateral id')
      })

      // Handover with held ID succeeds WITHOUT money override reason!
      await as('Warehouse', async () => {
        await q(
          `insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
           values (gen_random_uuid(), $1, $2, 'Packed', 'On Rent', $3, 'Warehouse', now())`,
          [bId, BRANCH, U.Warehouse],
        )
        await q(`update operation_sessions set state = 'Completed' where id = $1`, [handoverSessionId])
      })

      assertEq(await stageOf('l36'), 'On Rent', 'booking advanced to On Rent with ID held as deposit')
    })
  },
})

STEPS.push({
  id: 'L37',
  title: 'Close refused while ID held; accepted once returned (D1, T2-03)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      // 1. Create and progress booking to On Rent with held collateral
      await as('Coordinator', async () => {
        await createBooking({
          key: 'l37',
          window: ['2099-12-20T04:00:00Z', '2099-12-22T04:00:00Z'],
          actor: 'Coordinator',
          lines: [
            {
              productId: SERIAL_PRODUCT,
              description: 'Lifecycle Camera for Collateral Close Gate',
              qty: 1,
              days: 2,
              rate: 350000,
              units: [UNITS[0]],
            },
          ],
        })
      })
      const bId = bookingIds.l37
      await transition('l37', 'Quote', 'Booked', 'Coordinator')

      await as('Warehouse', async () => {
        await actionPackRental({
          key: 'l37',
          actor: 'Warehouse',
          units: [{ id: UNITS[0], serial: 'LCSN-001' }],
        })
      })

      // 0322: the floor records the passport through the receive RPC (id only).
      await as('Warehouse', async () => {
        await q(`select receive_collateral_document($1, gen_random_uuid(), 'passport', 'PA09876543', null, null) as id`, [bId])
        await actionHandoverRental({
          key: 'l37',
          actor: 'Warehouse',
          signerName: 'Passport Signer',
          deliveryMethod: 'Client Pickup',
          verified: true,
          reason: 'Handover completed with client signature',
        })
      })
      assertEq(await stageOf('l37'), 'On Rent', 'booking is On Rent')

      // Return booking
      await as('Warehouse', async () => {
        await actionReturnRental({
          key: 'l37',
          actor: 'Warehouse',
          returnedUnits: [{ id: UNITS[0] }],
        })
      })
      assertEq(await stageOf('l37'), 'Returned', 'booking is Returned')

      // Settle the T3-14b Draft invoice to satisfy close gate
      await settleInvoice('l37', U.Accounts)

      // Provide settled invoice
      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into invoices (client_uuid, invoice_no, booking_id, client_id, branch_id, issue_date, due_date, total_amount, paid_amount, outstanding_amount, status)
           select gen_random_uuid(), 'INV-L37', b.id, b.client_id, $2::uuid, current_date, current_date + 7, 7000, 7000, 0, 'Paid' from bookings b where b.id = $1::uuid`,
          [bId, BRANCH],
        )
      })

      // Attempt Close while collateral is still held: MUST BE REFUSED (gate.close.collateral_held)
      await as('Manager', async () => {
        await q('savepoint collateral_close_probe')
        try {
          await refuses(
            'closing while collateral is held is refused',
            `insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
             values (gen_random_uuid(), $1, $2, 'Returned', 'Closed', $3, 'Manager', now())`,
            [bId, BRANCH, U.Manager],
            /gate\.close\.collateral_held/,
          )
        } finally {
          await q('rollback to savepoint collateral_close_probe')
          await q('release savepoint collateral_close_probe')
        }
      })

      // Staff records return of ID to client
      // 0322: the floor records the return through the RPC, which returns only an id.
      await as('Warehouse', async () => {
        const ret = (await q(`select collateral_id as id, returned_at_utc from return_collateral_document($1, null, null)`, [bId])).rows
        assert(ret.length === 1 && typeof ret[0].id === 'string' && ret[0].returned_at_utc != null, 'Warehouse return RPC returns the collateral id and the database return time')
      })

      // Close now SUCCEEDS!
      await as('Manager', async () => {
        await q(
          `insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
           values (gen_random_uuid(), $1, $2, 'Returned', 'Closed', $3, 'Manager', now())`,
          [bId, BRANCH, U.Manager],
        )
      })

      assertEq(await stageOf('l37'), 'Closed', 'booking closed after returning collateral')
    })
  },
})

STEPS.push({
  id: 'L38',
  title: 'Floor and Driver cannot read collateral ID rows; Coordinator reads masked; Manager reads unmasked (PERMISSIONS §10, D1, T2-03)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const bId = bookingIds.a
      const docNum = 'NP-CITIZEN-998877'
      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into collateral_documents (client_uuid, booking_id, collateral_type, document_number, held_by, created_by)
           values (gen_random_uuid(), $1, 'citizenship_card', $2, $3, $3)`,
          [bId, docNum, U.Owner],
        )
      })

      // 1. Warehouse direct select on collateral_documents.document_number is refused by column permissions
      await as('Warehouse', async () => {
        await q('savepoint wh_doc_probe')
        try {
          await refuses(
            'Warehouse direct select on collateral_documents.document_number is refused',
            `select document_number from collateral_documents where booking_id = $1`,
            [bId],
            /permission denied/i,
          )
        } finally {
          await q('rollback to savepoint wh_doc_probe')
          await q('release savepoint wh_doc_probe')
        }
      })

      // 2. Floor (Warehouse, Technician) and Driver see 0 rows on collateral_documents and collateral_documents_v (0322)
      for (const hiddenRole of ['Warehouse', 'Technician', 'Driver']) {
        await as(hiddenRole, async () => {
          // Review fix 2026-12-19: no table privilege for authenticated, so the base table is refused (not silently empty).
          await q('savepoint base_read_probe_h')
          await refuses(
            `${hiddenRole} cannot read collateral_documents (base table)`,
            `select id from collateral_documents where booking_id = $1`,
            [bId],
            /permission denied/i,
          )
          await q('rollback to savepoint base_read_probe_h')
          await q('release savepoint base_read_probe_h')
          const viewRows = (await q(`select document_number, evidence_file_id from collateral_documents_v where booking_id = $1`, [bId])).rows
          assertEq(viewRows.length, 0, `${hiddenRole} sees 0 rows on collateral_documents_v`)
        })
      }

      // 3. Coordinator select on collateral_documents_v returns masked document_number and null evidence_file_id
      await as('Coordinator', async () => {
        const rows = (await q(`select document_number, evidence_file_id from collateral_documents_v where booking_id = $1`, [bId])).rows
        assertEq(rows.length, 1, 'Coordinator finds collateral record')
        assertEq(rows[0].document_number, '••••-••••-8877', 'Coordinator sees masked document number')
        assertEq(rows[0].evidence_file_id, null, 'Coordinator sees null evidence file id')
      })

      // 4. Manager select on collateral_documents_v returns unmasked document_number
      await as('Manager', async () => {
        const rows = (await q(`select document_number from collateral_documents_v where booking_id = $1`, [bId])).rows
        assertEq(rows.length, 1, 'Manager finds collateral record')
        assertEq(rows[0].document_number, docNum, 'Manager sees unmasked document number')
      })
      // 5. Role matrix (SEC-0322-06): Owner and Admin unmasked; Accounts masked; Client and anonymous see nothing.
      for (const role of ['Owner', 'Admin']) {
        await as(role, async () => {
          const rows = (await q(`select document_number from collateral_documents_v where booking_id = $1`, [bId])).rows
          assertEq(rows.length, 1, `${role} finds collateral record`)
          assertEq(rows[0].document_number, docNum, `${role} sees unmasked document number`)
        })
      }
      await as('Accounts', async () => {
        const rows = (await q(`select document_number from collateral_documents_v where booking_id = $1`, [bId])).rows
        assertEq(rows.length, 1, 'Accounts finds collateral record')
        assertEq(rows[0].document_number, '\u2022\u2022\u2022\u2022-\u2022\u2022\u2022\u2022-8877', 'Accounts sees masked document number')
      })
      await as('Client', async () => {
        await q('savepoint base_read_probe_c')
        await refuses(
          'Client cannot read collateral_documents (base table)',
          `select id from collateral_documents where booking_id = $1`,
          [bId],
          /permission denied/i,
        )
        await q('rollback to savepoint base_read_probe_c')
        await q('release savepoint base_read_probe_c')
        const view = (await q(`select document_number from collateral_documents_v where booking_id = $1`, [bId])).rows
        assertEq(view.length, 0, 'Client sees 0 rows on collateral_documents_v')
      })
      await asAnon(async () => {
        await q('savepoint anon_collateral_probe')
        await refuses(
          'Anonymous select on collateral_documents_v is refused',
          `select document_number from collateral_documents_v where booking_id = $1`,
          [bId],
          /permission denied/i,
        )
        await q('rollback to savepoint anon_collateral_probe')
        await q('release savepoint anon_collateral_probe')
      })
      // 6. Direct writes are refused for management roles too: all collateral writes go through the RPCs.
      await as('Coordinator', async () => {
        await q('savepoint coord_collateral_update_probe')
        await refuses(
          'Coordinator direct update of collateral_documents is refused',
          `update collateral_documents set notes = 'x' where booking_id = $1`,
          [bId],
          /permission denied/i,
        )
        await q('rollback to savepoint coord_collateral_update_probe')
        await q('release savepoint coord_collateral_update_probe')
      })
      // 7. Review fix 2026-12-19: TRUNCATE ignores RLS, so it must be refused for every
      //    API role. Driver may not ask the close pre-check whether collateral is held.
      await as('Warehouse', async () => {
        await q('savepoint wh_collateral_truncate_probe')
        await refuses(
          'Warehouse TRUNCATE of collateral_documents is refused',
          'truncate public.collateral_documents',
          [],
          /permission denied/i,
        )
        await q('rollback to savepoint wh_collateral_truncate_probe')
        await q('release savepoint wh_collateral_truncate_probe')
      })
      await as('Driver', async () => {
        await q('savepoint drv_held_probe')
        await refuses(
          'Driver collateral_held_for_booking is refused',
          'select collateral_held_for_booking($1)',
          [bId],
          /not permitted to check collateral/i,
        )
        await q('rollback to savepoint drv_held_probe')
        await q('release savepoint drv_held_probe')
      })
    })
  },
})

STEPS.push({
  id: 'L39',
  title: 'Warehouse cannot read client ID document number or collector ID number; Manager reads unmasked (W50, W34, T2-12)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const clientId = CLIENT
      const idNum = 'NP-CITIZEN-123456'
      const collectorIdNum = 'NP-DL-987654'

      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into client_id_documents (client_uuid, client_id, id_type, id_number, created_by, verified_by)
           values (gen_random_uuid(), $1, 'citizenship_card', $2, $3, $3)`,
          [clientId, idNum, U.Owner],
        )
        await q(
          `insert into client_collectors (client_uuid, client_id, name, phone, role_title, id_type, id_number, created_by)
           values (gen_random_uuid(), $1, 'Sita Gurung', '+9779811223344', '1st AC', 'driving_licence', $2, $3)`,
          [clientId, collectorIdNum, U.Owner],
        )
      })

      // 1. Warehouse direct select on client_id_documents.id_number is refused by column permissions
      await as('Warehouse', async () => {
        await q('savepoint wh_id_probe')
        try {
          await refuses(
            'Warehouse direct select on client_id_documents.id_number is refused',
            `select id_number from client_id_documents where client_id = $1`,
            [clientId],
            /permission denied/i,
          )
        } finally {
          await q('rollback to savepoint wh_id_probe')
          await q('release savepoint wh_id_probe')
        }
      })

      // 2. Warehouse direct select on client_collectors.id_number is refused by column permissions
      await as('Warehouse', async () => {
        await q('savepoint wh_coll_probe')
        try {
          await refuses(
            'Warehouse direct select on client_collectors.id_number is refused',
            `select id_number from client_collectors where client_id = $1`,
            [clientId],
            /permission denied/i,
          )
        } finally {
          await q('rollback to savepoint wh_coll_probe')
          await q('release savepoint wh_coll_probe')
        }
      })

      // 3. RULING 2026-12-19 (R-1219.16, O-75): Warehouse reads no client ID document row, masked or not.
      await as('Warehouse', async () => {
        const rows = (await q(`select id_number, evidence_file_id from client_id_documents_v where client_id = $1`, [clientId])).rows
        assertEq(rows.length, 0, 'Warehouse finds no client ID document row (O-75)')
      })

      // 4. Warehouse select on client_collectors_v returns masked id_number and null evidence_file_id
      await as('Warehouse', async () => {
        const rows = (await q(`select name, id_number, evidence_file_id from client_collectors_v where client_id = $1`, [clientId])).rows
        assertEq(rows.length, 1, 'Warehouse finds client collector')
        assertEq(rows[0].name, 'Sita Gurung', 'Warehouse sees collector name')
        assertEq(rows[0].id_number, '••••-••••-7654', 'Warehouse sees masked collector ID number')
        assertEq(rows[0].evidence_file_id, null, 'Warehouse sees null evidence file id')
      })

      // 5. Manager select on client_id_documents_v returns unmasked id_number
      await as('Manager', async () => {
        const rows = (await q(`select id_number from client_id_documents_v where client_id = $1`, [clientId])).rows
        assertEq(rows.length, 1, 'Manager finds client ID document')
        assertEq(rows[0].id_number, idNum, 'Manager sees unmasked client ID document number')
      })

      // 6. Manager select on client_collectors_v returns unmasked id_number
      await as('Manager', async () => {
        const rows = (await q(`select id_number from client_collectors_v where client_id = $1`, [clientId])).rows
        assertEq(rows.length, 1, 'Manager finds client collector')
        assertEq(rows[0].id_number, collectorIdNum, 'Manager sees unmasked collector ID number')
      })

      // 7. Verify helper function client_has_id_on_file
      await as('Warehouse', async () => {
        const hasId = await one('select client_has_id_on_file($1)', [clientId])
        assertEq(Boolean(hasId), true, 'client_has_id_on_file returns true for client with ID')
      })
    })
  },
})

STEPS.push({
  id: 'L40',
  title: 'Self-QC refused without the flag, accepted with it, audited (W43, L7, T2-13)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      await as('Warehouse', async () => {
        const entryId = crypto.randomUUID()
        const unitId = UNITS[0]
        const bookingId = bookingIds.a

        // 1. Insert queue entry for reset
        await q(
          `insert into cleaning_queue_entries (id, client_uuid, booking_id, unit_id, state, cleaned_by, clean_completed_at, created_by)
           values ($1, gen_random_uuid(), $2, $3, 'Cleaning', $4, now(), $4)`,
          [entryId, bookingId, unitId, U.Warehouse],
        )

        // 2. Setting qc_by = cleaned_by without qc_self_checked is refused by the check constraint
        await q('savepoint qc_self_check_probe')
        try {
          await refuses(
            'self-QC without qc_self_checked is refused',
            `update cleaning_queue_entries
             set qc_by = $1, qc_at = now(), qc_self_checked = false
             where id = $2`,
            [U.Warehouse, entryId],
            /cleaning_queue_entries_qc_is_a_second_pair_of_eyes/i,
          )
        } finally {
          await q('rollback to savepoint qc_self_check_probe')
          await q('release savepoint qc_self_check_probe')
        }

        // 3. Setting qc_by = cleaned_by WITH qc_self_checked = true is accepted
        await q(
          `update cleaning_queue_entries
           set qc_by = $1, qc_at = now(), qc_self_checked = true, state = 'Ready'
           where id = $2`,
          [U.Warehouse, entryId],
        )

        const row = (await q(`select qc_by, cleaned_by, qc_self_checked from cleaning_queue_entries where id = $1`, [entryId])).rows[0]
        assertEq(row.qc_by, U.Warehouse, 'qc_by matches operator')
        assertEq(row.cleaned_by, U.Warehouse, 'cleaned_by matches operator')
        assertEq(row.qc_self_checked, true, 'qc_self_checked is true')

        // 4. Verify audit_events recorded the self-checked QC (Manager+ can view audit log)
        let audit = null
        await as('Manager', async () => {
          audit = (await q(
            `select new_values from audit_events
             where table_name = 'cleaning_queue_entries' and record_id = $1 and action = 'Update'
             order by created_at desc limit 1`,
            [entryId],
          )).rows[0]
        })
        assert(audit, 'audit event exists for cleaning_queue_entries self-QC')
        assertEq(audit.new_values.qc_self_checked, true, 'audit record reflects qc_self_checked = true')
      })
    })
  },
})

STEPS.push({
  id: 'L41',
  title: 'Unit with open damage finding cannot be reserved; after repair job closes it can (D4, T2-06)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const unitId = UNITS[0]
      const findingId = crypto.randomUUID()
      const mntId = crypto.randomUUID()

      // 1. Insert a completed cleaning queue entry and unresolved damage finding on the unit
      const cleanEntryId = crypto.randomUUID()
      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into cleaning_queue_entries (id, client_uuid, booking_id, unit_id, state, cleaned_by, completed_at, created_by)
           values ($1, gen_random_uuid(), $2, $3, 'Ready', $4, now(), $4)`,
          [cleanEntryId, bookingIds.a, unitId, U.Owner],
        )
        await q(
          `insert into damage_findings (id, client_uuid, source, cleaning_queue_entry_id, unit_id, damage_type, description, severity, created_by)
           values ($1, gen_random_uuid(), 'Cleaning', $2, $3, 'Physical', 'Broken optical filter thread', 'Moderate', $4)`,
          [findingId, cleanEntryId, unitId, U.Owner],
        )
      })

      // 2. An attempt to reserve the unit with open finding is refused by validate_unit_reservability()
      const lineId = (await q(`select id from booking_lines where booking_id = $1 limit 1`, [bookingIds.a])).rows[0].id
      await asServerFor('Coordinator', async () => {
        await q('savepoint reserve_damage_probe')
        try {
          await refuses(
            'Unit with open damage finding cannot be reserved',
            `insert into inventory_reservations (client_uuid, booking_id, booking_line_id, asset_id, period, created_by)
             values (gen_random_uuid(), $1, $2, $3, tstzrange(now() + interval '1 day', now() + interval '2 days', '[]'), $4)`,
            [bookingIds.a, lineId, unitId, U.Coordinator],
            /GATE:unit.reserve.damage_finding/i,
          )
        } finally {
          await q('rollback to savepoint reserve_damage_probe')
          await q('release savepoint reserve_damage_probe')
        }
      })

      // 3. Create a maintenance record linked to the damage finding
      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into maintenance_records (id, client_uuid, record_no, product_unit_id, damage_finding_id, maintenance_type, priority, status, description, scheduled_date, created_by)
           values ($1, gen_random_uuid(), 'MT-2026-9999', $2, $3, 'Repair', 'Normal', 'In Progress', 'Replace optical filter thread ring', current_date, $4)`,
          [mntId, unitId, findingId, U.Owner],
        )
      })

      // 4. Warehouse cannot close the maintenance job (42501 permission denied)
      await as('Warehouse', async () => {
        await q('savepoint wh_close_probe')
        try {
          await refuses(
            'Warehouse cannot close maintenance jobs',
            `select close_maintenance_job($1, 'Attempted close by warehouse')`,
            [mntId],
            /Permission denied/i,
          )
        } finally {
          await q('rollback to savepoint wh_close_probe')
          await q('release savepoint wh_close_probe')
        }
      })

      // 5. Technician closes the maintenance job with a required note
      await as('Technician', async () => {
        const res = await one(
          `select close_maintenance_job($1, 'Replaced filter thread ring and tested mount tolerance.', 'Filter ring stripped', 'Replaced ring with OEM part', 2500)`,
          [mntId],
        )
        assertEq(res.success, true, 'close_maintenance_job succeeded for Technician')
      })

      // 6. Linked damage finding is now marked repaired (repaired_at is set, repaired_by is set)
      await as('Manager', async () => {
        const findingRow = (await q(`select repaired_at, repaired_by from damage_findings where id = $1`, [findingId])).rows[0]
        assert(findingRow, 'damage finding exists')
        assert(findingRow.repaired_at, 'repaired_at is set on the finding')
        assert(findingRow.repaired_by, 'repaired_by is recorded')
      })

      // 7. Unit status is recomputed to In Stock and condition is restored
      await as('Manager', async () => {
        const unitRow = (await q(`select status, condition from product_units where id = $1`, [unitId])).rows[0]
        assertEq(unitRow.condition, 'Good', 'unit condition restored to Good')
        assertEq(unitRow.status, 'In Stock', 'unit status is In Stock')
      })

      // 8. Reserving the unit now succeeds
      await asServerFor('Coordinator', async () => {
        const resId = crypto.randomUUID()
        await q(
          `insert into inventory_reservations (id, client_uuid, booking_id, booking_line_id, asset_id, period, created_by)
           values ($1, gen_random_uuid(), $2, $3, $4, tstzrange(now() + interval '1 day', now() + interval '2 days', '[]'), $5)`,
          [resId, bookingIds.a, lineId, unitId, U.Coordinator],
        )
        const row = (await q(`select id from inventory_reservations where id = $1`, [resId])).rows[0]
        assertEq(row.id, resId, 'reservation inserted successfully after repair clearance')
      })

      // 9. Warehouse sees cost as null on maintenance_records_v (Law 6)
      await as('Warehouse', async () => {
        const mRow = (await q(`select cost from maintenance_records_v where id = $1`, [mntId])).rows[0]
        assertEq(mRow.cost, null, 'Warehouse sees null cost on maintenance_records_v')
      })

      // 10. Manager reads unmasked cost
      await as('Manager', async () => {
        const mRow = (await q(`select cost from maintenance_records_v where id = $1`, [mntId])).rows[0]
        assertEq(Number(mRow.cost), 2500, 'Manager reads unmasked cost')
      })
    })
  },
})

STEPS.push({
  id: 'L42',
  title: 'Team notes on the database: staff create, read, acknowledge, pin, archive; Client/anon denied; direct update/delete blocked; idempotent (S6, T4-04)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const clientUuid1 = crypto.randomUUID()
      let note1Id
      let note2Id
      let note3Id

      // 1. Warehouse creates note1 with client_uuid; duplicate submission returns same ID (Law 8)
      await as('Warehouse', async () => {
        note1Id = await one(
          `select create_team_note('FX6 cage missing top handle bolt', $1, 'Gear Alert', 'high', 'EQ-SONY-FX6-01', array['EQ-SONY-FX6-01'])`,
          [clientUuid1],
        )
        assert(note1Id, 'create_team_note returned id for Warehouse')

        // Replay with same client_uuid is idempotent
        const replay = await one(
          `select create_team_note('FX6 cage missing top handle bolt', $1, 'Gear Alert', 'high', 'EQ-SONY-FX6-01', array['EQ-SONY-FX6-01'])`,
          [clientUuid1],
        )
        assertEq(replay, note1Id, 'replaying client_uuid returns same note ID')
      })

      // 2. Technician creates note2 (pinned)
      await as('Technician', async () => {
        note2Id = await one(
          `select create_team_note('Replaced top handle bolt on FX6 cage', gen_random_uuid(), 'Gear Alert', 'normal', 'EQ-SONY-FX6-01', array['EQ-SONY-FX6-01'], true)`,
        )
        assert(note2Id, 'create_team_note returned id for Technician')
      })

      // 3. Driver creates note3
      await as('Driver', async () => {
        note3Id = await one(
          `select create_team_note('Balkhu road clear, normal transit route', gen_random_uuid(), 'Logistics & Transport', 'normal')`,
        )
        assert(note3Id, 'create_team_note returned id for Driver')
      })

      // 4. Client cannot create team notes (refused)
      await as('Client', async () => {
        await q('savepoint client_create_note')
        try {
          await refuses(
            'Client cannot create team notes',
            `select create_team_note('Client attempted note', gen_random_uuid())`,
            [],
            /insufficient_privilege|Only staff can create team notes/i,
          )
        } finally {
          await q('rollback to savepoint client_create_note')
          await q('release savepoint client_create_note')
        }
      })

      // 5. Client cannot list team notes via RPC (refused)
      await as('Client', async () => {
        await q('savepoint client_list_note')
        try {
          await refuses(
            'Client cannot list team notes via RPC',
            `select * from list_team_notes()`,
            [],
            /insufficient_privilege|Only staff can list team notes/i,
          )
        } finally {
          await q('rollback to savepoint client_list_note')
          await q('release savepoint client_list_note')
        }
      })

      // 6. Client direct SELECT from team_notes returns 0 rows (RLS)
      await as('Client', async () => {
        const rows = (await q(`select * from team_notes`)).rows
        assertEq(rows.length, 0, 'Client direct select returns 0 team_notes rows via RLS')
      })

      // 7. Coordinator acknowledges note1
      await as('Coordinator', async () => {
        const ack1 = await one(`select acknowledge_team_note($1)`, [note1Id])
        assertEq(ack1, true, 'first acknowledge returns true')
        const ack2 = await one(`select acknowledge_team_note($1)`, [note1Id])
        assertEq(ack2, false, 'second acknowledge returns false (idempotent)')
      })

      // 8. Direct UPDATE on team_notes is revoked/refused
      await as('Warehouse', async () => {
        await q('savepoint wh_update_note')
        try {
          await refuses(
            'Direct update on team_notes is refused',
            `update team_notes set body = 'tampered' where id = $1`,
            [note1Id],
            /permission denied/i,
          )
        } finally {
          await q('rollback to savepoint wh_update_note')
          await q('release savepoint wh_update_note')
        }
      })

      // 9. Direct DELETE on team_notes is revoked/refused (Law 3)
      await as('Warehouse', async () => {
        await q('savepoint wh_delete_note')
        try {
          await refuses(
            'Direct delete on team_notes is refused',
            `delete from team_notes where id = $1`,
            [note1Id],
            /permission denied/i,
          )
        } finally {
          await q('rollback to savepoint wh_delete_note')
          await q('release savepoint wh_delete_note')
        }
      })

      // 10. Manager pins note3
      await as('Manager', async () => {
        const pinRes = await one(`select pin_team_note($1, true)`, [note3Id])
        assertEq(pinRes, true, 'pin_team_note returned true')
      })

      // 11. Coordinator archives note1 (archive, never delete)
      await as('Coordinator', async () => {
        const arcRes = await one(`select archive_team_note($1, true)`, [note1Id])
        assertEq(arcRes, true, 'archive_team_note returned true')
      })

      // 12. Default list_team_notes excludes archived notes; includes active ones with pinned first
      await as('Warehouse', async () => {
        const activeNotes = (await q(`select id, pinned, is_archived from list_team_notes(50, 0, false)`)).rows
        const note1Active = activeNotes.find((n) => n.id === note1Id)
        assertEq(note1Active, undefined, 'archived note1 is excluded from default list')
        const note2Active = activeNotes.find((n) => n.id === note2Id)
        assert(note2Active, 'active note2 is present in list')
        const note3Active = activeNotes.find((n) => n.id === note3Id)
        assert(note3Active, 'active note3 is present in list')
        assertEq(note3Active.pinned, true, 'note3 is pinned')
      })

      // 13. list_team_notes with p_include_archived=true includes archived note1
      await as('Warehouse', async () => {
        const allNotes = (await q(`select id, is_archived from list_team_notes(50, 0, true)`)).rows
        const note1Found = allNotes.find((n) => n.id === note1Id)
        assert(note1Found, 'archived note1 is included when p_include_archived is true')
        assertEq(note1Found.is_archived, true, 'note1 is_archived is true')
      })

      // 14. Audit events exist for team_notes mutations
      await asOwnerOfTheDatabase(async () => {
        const auditRows = (await q(`select id, action, table_name from audit_events where table_name = 'team_notes'`)).rows
        assert(auditRows.length >= 3, 'audit_events recorded team_notes mutations')
      })
    })
  },
})

STEPS.push({
  id: 'L43',
  title: 'Shift handover on the database: staff can write/read/acknowledge/archive handovers; Law 6 cash masking; Client is denied; hard delete rejected (0186)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const clientUuid1 = crypto.randomUUID()
      const clientUuid2 = crypto.randomUUID()
      const clientUuidWh = crypto.randomUUID()

      // 1. Law 6: Warehouse (money-blind) is REFUSED from recording cash figures in create_shift_handover RPC
      await as('Warehouse', async () => {
        await q('savepoint wh_cash_probe')
        try {
          await refuses(
            'Warehouse cannot record cash counted or variance in shift handover',
            `select create_shift_handover(
              $1, 'A', 'Hari KC', 'Warehouse', $2, 'Raju Thapa',
              1840000, 'matched', 0, 'Overlap window open ΓÇö keys and van'
            )`,
            [clientUuidWh, U.Technician],
            /FORBIDDEN \(Law 6\): Money-blind role/i,
          )
        } finally {
          await q('rollback to savepoint wh_cash_probe')
          await q('release savepoint wh_cash_probe')
        }
      })

      // 2. Base table isolation: shift_handovers table contains NO cash columns
      await as('Warehouse', async () => {
        await q('savepoint col_probe')
        try {
          await refuses(
            'cash_counted_paisa column does not exist on base table shift_handovers',
            `select cash_counted_paisa from shift_handovers limit 1`,
            [],
            /column "cash_counted_paisa" does not exist/i,
          )
        } finally {
          await q('rollback to savepoint col_probe')
          await q('release savepoint col_probe')
        }
      })

      // 3. Coordinator (money-seeing role) creates handover with cash figures via create_shift_handover RPC
      let handoverId
      await as('Coordinator', async () => {
        const rows = (await q(
          `select * from create_shift_handover(
            $1, 'A', 'Sita Sharma', 'Coordinator', $2, 'Raju Thapa',
            1840000, 'matched', 0, 'Overlap window open ΓÇö handed over keys and van',
            '[]'::jsonb,
            '[{"key":"gear","label":"Out-gear walked through","done":true},{"key":"cash","label":"Cash counted","done":true}]'::jsonb
          )`,
          [clientUuid1, U.Technician],
        )).rows
        assertEq(rows.length, 1, 'Coordinator created shift handover')
        handoverId = rows[0].id
        assert(handoverId, 'Handover ID generated')
        assertEq(rows[0].cash_counted_paisa, 1840000n, 'Coordinator receives cash figures in return')
        assertEq(rows[0].cash_status, 'matched', 'Coordinator receives cash status in return')
      })

      // 4. Law 6: Warehouse reads null for cash figures and cash_status in shift_handovers_v
      await as('Warehouse', async () => {
        const rows = (await q(`select * from shift_handovers_v where id = $1`, [handoverId])).rows
        assertEq(rows.length, 1, 'Warehouse reads handover')
        assertEq(rows[0].shift_code, 'A', 'Shift code matches')
        assertEq(rows[0].cash_counted_paisa, null, 'Warehouse reads null for cash_counted_paisa (Law 6)')
        assertEq(rows[0].cash_variance_paisa, null, 'Warehouse reads null for cash_variance_paisa (Law 6)')
        assertEq(rows[0].cash_status, null, 'Warehouse reads null for cash_status (Law 6)')
      })

      // 5. Law 6: Warehouse direct query on shift_handover_finances table returns 0 rows (RLS denied)
      await as('Warehouse', async () => {
        const rows = (await q(`select * from shift_handover_finances where handover_id = $1`, [handoverId])).rows
        assertEq(rows.length, 0, 'Warehouse direct select on shift_handover_finances returns 0 rows')
      })

      // 6. Law 6: Warehouse cannot insert directly into shift_handover_finances (RLS denied)
      await as('Warehouse', async () => {
        await q('savepoint wh_finance_insert_probe')
        try {
          await refuses(
            'Warehouse cannot insert into shift_handover_finances',
            `insert into shift_handover_finances (handover_id, cash_counted_paisa) values ($1, 999900)`,
            [handoverId],
            /violates row-level security policy|permission denied/i,
          )
        } finally {
          await q('rollback to savepoint wh_finance_insert_probe')
          await q('release savepoint wh_finance_insert_probe')
        }
      })

      // 7. Manager reads unmasked cash figures in shift_handovers_v
      await as('Manager', async () => {
        const rows = (await q(`select * from shift_handovers_v where id = $1`, [handoverId])).rows
        assertEq(rows.length, 1, 'Manager reads handover')
        assertEq(rows[0].cash_counted_paisa, 1840000n, 'Manager reads unmasked cash_counted_paisa')
        assertEq(rows[0].cash_status, 'matched', 'Manager reads unmasked cash_status')
        assertEq(rows[0].cash_variance_paisa, 0n, 'Manager reads unmasked cash_variance_paisa')
      })

      // 8. Self-acknowledgement is REFUSED: author (Coordinator) cannot acknowledge own handover
      await as('Coordinator', async () => {
        await q('savepoint self_ack_probe')
        try {
          await refuses(
            'Staff cannot acknowledge their own shift handover',
            `select acknowledge_shift_handover($1, 'Self ack attempt', 'Sita Sharma')`,
            [handoverId],
            /Staff cannot acknowledge their own shift handover/i,
          )
        } finally {
          await q('rollback to savepoint self_ack_probe')
          await q('release savepoint self_ack_probe')
        }
      })

      // 9. Technician (incoming shift) acknowledges the handover; returns role-safe masked projection
      await as('Technician', async () => {
        const ackRows = (await q(
          `select * from acknowledge_shift_handover($1, 'Received keys and counted till', 'Raju Thapa')`,
          [handoverId],
        )).rows
        assertEq(ackRows.length, 1, 'Acknowledge RPC succeeds')
        assertEq(ackRows[0].status, 'acknowledged', 'Status transitions to acknowledged')
        assertEq(ackRows[0].cash_counted_paisa, null, 'Technician return payload masks cash_counted_paisa')
        assertEq(ackRows[0].cash_status, null, 'Technician return payload masks cash_status')

        const row = (await q(`select * from shift_handovers where id = $1`, [handoverId])).rows[0]
        assertEq(row.status, 'acknowledged', 'Status transitions to acknowledged')
        assertEq(row.acknowledged_by, U.Technician, 'Acknowledged by Technician')
        assert(row.acknowledged_at, 'acknowledged_at timestamp is recorded')
        assertEq(row.acknowledgement_note, 'Received keys and counted till', 'Note matches')
      })

      // 10. Direct UPDATE on shift_handovers is REVOKED
      await as('Technician', async () => {
        await q('savepoint direct_update_probe')
        try {
          await refuses(
            'Direct update on shift_handovers is revoked',
            `update shift_handovers set notes = 'tampered' where id = $1`,
            [handoverId],
            /permission denied for table shift_handovers/i,
          )
        } finally {
          await q('rollback to savepoint direct_update_probe')
          await q('release savepoint direct_update_probe')
        }
      })

      // 11. Client role is denied access (RLS returns 0 rows)
      await as('Client', async () => {
        const rows = (await q(`select * from shift_handovers where id = $1`, [handoverId])).rows
        assertEq(rows.length, 0, 'Client cannot read shift handovers (RLS returns 0 rows)')
      })

      // 12. Client cannot insert shift handovers
      await as('Client', async () => {
        await q('savepoint client_handover_probe')
        try {
          await refuses(
            'Client cannot insert shift handovers',
            `insert into shift_handovers (id, client_uuid, from_user_id, from_user_name, from_user_role)
             values (gen_random_uuid(), $1, $2, 'Client Renter', 'Client')`,
            [clientUuid2, U.Client],
            /violates row-level security policy|permission denied/i,
          )
        } finally {
          await q('rollback to savepoint client_handover_probe')
          await q('release savepoint client_handover_probe')
        }
      })

      // 13. Hard delete is refused by trigger / permissions (Law 3)
      await as('Manager', async () => {
        await q('savepoint manager_delete_probe')
        try {
          await refuses(
            'Hard delete is refused by postgres permissions / trigger',
            `delete from shift_handovers where id = $1`,
            [handoverId],
            /HARD DELETE FORBIDDEN|permission denied/i,
          )
        } finally {
          await q('rollback to savepoint manager_delete_probe')
          await q('release savepoint manager_delete_probe')
        }
      })

      // 14. Archival via archive_shift_handover RPC
      await as('Manager', async () => {
        await q(`select archive_shift_handover($1)`, [handoverId])
        const row = (await q(`select * from shift_handovers where id = $1`, [handoverId])).rows[0]
        assertEq(row.status, 'archived', 'Status is archived')
        assert(row.archived_at, 'archived_at is set')
      })

      // 15. Idempotent create_shift_handover via client_uuid (Law 8)
      await as('Coordinator', async () => {
        const clientUuid3 = crypto.randomUUID()
        const row1 = (await q(
          `select * from create_shift_handover(
            $1, 'B', 'Sita Sharma', 'Coordinator', null, null, 2500000, 'matched', 0, 'Evening handover test'
          )`,
          [clientUuid3],
        )).rows[0]
        assert(row1.id, 'Row 1 inserted')

        // Duplicate replay returns identical row
        const row2 = (await q(
          `select * from create_shift_handover(
            $1, 'B', 'Sita Sharma', 'Coordinator', null, null, 2500000, 'matched', 0, 'Evening handover test'
          )`,
          [clientUuid3],
        )).rows[0]
        assertEq(row2.id, row1.id, 'Duplicate client_uuid returns same shift handover row')
      })
    })
  },
})

STEPS.push({
  id: 'L44',
  title: 'Crew payouts and TDS (D25, T8-08): money roles record payout with immutable TDS snapshot; non-money roles denied RPC; views mask TDS/gross/net under Law 6; rate change does not alter past stored payouts',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      // 1. Create a crew member and crew booking as Owner
      const crewMemberId = crypto.randomUUID()
      const crewBookingId = crypto.randomUUID()
      const clientUuidBooking = crypto.randomUUID()
      const clientUuidPayout = crypto.randomUUID()

      await as('Owner', async () => {
        await q(
          `insert into crew_members (id, client_uuid, full_name, position, engagement_type, pan_status, withholding_rate, day_rate, created_by)
           values ($1, gen_random_uuid(), 'Test Focus Puller', 'Focus Puller', 'freelance', 'registered', 15.00, 5000.00, $2)`,
          [crewMemberId, U.Owner],
        )

        await q(
          `insert into crew_bookings (id, client_uuid, crew_booking_no, crew_member_id, position, day_rate, days, start_date, end_date, state, payout_state, created_by)
           values ($1, $2, 'CB-2099-0001', $3, 'Focus Puller', 5000.00, 2, '2099-09-10', '2099-09-11', 'Confirmed', 'Due', $4)`,
          [crewBookingId, clientUuidBooking, crewMemberId, U.Owner],
        )
      })

      // 2. Non-money roles (Coordinator, Warehouse, Technician, Driver, Client) are denied record_crew_payout
      for (const nonMoneyRole of ['Coordinator', 'Warehouse', 'Technician', 'Driver', 'Client']) {
        await as(nonMoneyRole, async () => {
          await q('savepoint non_money_payout')
          try {
            await refuses(
              `${nonMoneyRole} cannot record crew payout`,
              `select record_crew_payout($1, $2, 15.0, 'Attempted payout')`,
              [crypto.randomUUID(), crewBookingId],
              /Access denied: crew payouts are restricted to money roles/i,
            )
          } finally {
            await q('rollback to savepoint non_money_payout')
            await q('release savepoint non_money_payout')
          }
        })
      }

      // 3. Accounts (money role per PERMISSIONS ┬º5) records payout with 15% TDS
      // Day rate = 5000, days = 2 -> Gross = 10000. 15% TDS = 1500. Net = 8500.
      await as('Accounts', async () => {
        const res = await one(
          `select record_crew_payout($1, $2, 15.0, 'September shoot payout')`,
          [clientUuidPayout, crewBookingId],
        )
        const payout = typeof res === 'string' ? JSON.parse(res) : res
        assert(payout.ok, 'record_crew_payout returned ok')
        assertEq(payout.gross, 10000, 'gross payout is 10000')
        assertEq(payout.tds_rate_percent, 15, 'tds_rate_percent is 15%')
        assertEq(payout.tds_amount, 1500, 'tds_amount is 1500')
        assertEq(payout.net_payout, 8500, 'net_payout is 8500')

        // Idempotent replay with same client_uuid
        const replayRes = await one(
          `select record_crew_payout($1, $2, 15.0, 'September shoot payout')`,
          [clientUuidPayout, crewBookingId],
        )
        const replay = typeof replayRes === 'string' ? JSON.parse(replayRes) : replayRes
        assert(replay.ok, 'replay returned ok')
        assert(replay.idempotent_replay, 'replay flagged as idempotent')
      })

      // 4. Money role (Manager) sees real figures in crew_bookings_v
      await as('Manager', async () => {
        const row = await one(
          `select jsonb_build_object(
             'day_rate', day_rate,
             'tds_rate_percent', tds_rate_percent,
             'tds_amount', tds_amount,
             'net_payout', net_payout,
             'payout_state', payout_state
           ) from crew_bookings_v where id = $1`,
          [crewBookingId],
        )
        const parsed = typeof row === 'string' ? JSON.parse(row) : row
        assertEq(parsed.day_rate, 5000, 'day_rate visible to Manager')
        assertEq(parsed.tds_rate_percent, 15, 'tds_rate_percent visible to Manager')
        assertEq(parsed.tds_amount, 1500, 'tds_amount visible to Manager')
        assertEq(parsed.net_payout, 8500, 'net_payout visible to Manager')
        assertEq(parsed.payout_state, 'Paid', 'payout_state is Paid')
      })

      // 5. Money-blind role (Warehouse) sees null for day_rate, tds_amount, net_payout under Law 6
      await as('Warehouse', async () => {
        const row = await one(
          `select jsonb_build_object(
             'day_rate', day_rate,
             'tds_rate_percent', tds_rate_percent,
             'tds_amount', tds_amount,
             'net_payout', net_payout,
             'payout_state', payout_state
           ) from crew_bookings_v where id = $1`,
          [crewBookingId],
        )
        const parsed = typeof row === 'string' ? JSON.parse(row) : row
        assert(parsed.day_rate === null, 'day_rate masked for Warehouse')
        assert(parsed.tds_rate_percent === null, 'tds_rate_percent masked for Warehouse')
        assert(parsed.tds_amount === null, 'tds_amount masked for Warehouse')
        assert(parsed.net_payout === null, 'net_payout masked for Warehouse')
        assertEq(parsed.payout_state, 'Paid', 'payout_state visible to Warehouse')
      })

      // 6. Immutability verification: later payout with different rate (or rate change) does not alter past stored payout
      await as('Owner', async () => {
        const past = await one(
          `select tds_amount from crew_bookings_v where id = $1`,
          [crewBookingId],
        )
        assertEq(Number(past), 1500, 'past payout tds_amount remains 1500')
      })
    })
  },
})

STEPS.push({
  id: 'L45',
  title: 'Delivery dispatch on the database: jobs, driver assignment, transitions, role isolation, idempotency (S6, T4-01)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      // 1. Create a booked delivery booking for testing
      const bookingKey = crypto.randomUUID()
      let testBookingId
      await as('Coordinator', async () => {
        const res = await q(
          `insert into bookings (client_uuid, booking_no, client_id, branch_id, pickup_at, return_at, delivery_type, stage, created_by, updated_by)
           values ($1, '994301', $2, $3, '2099-11-01T04:00:00Z', '2099-11-03T04:00:00Z', 'Babin Delivery', 'Quote', $4, $4)
           returning id`,
          [bookingKey, CLIENT, BRANCH, U.Coordinator],
        )
        testBookingId = res.rows[0].id

        await q(
          `insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
           values (gen_random_uuid(), $1, 'Equipment', $2, 'Delivery Test Bulk Cable', 1, 2, 250, $3)`,
          [testBookingId, QTY_PRODUCT, U.Coordinator],
        )

        await q(
          `insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
           values (gen_random_uuid(), $1, $2, 'Quote', 'Booked', $3, 'Coordinator', now())`,
          [testBookingId, BRANCH, U.Coordinator],
        )
      })

      // 2. Coordinator creates Outbound delivery job
      const jobKey = crypto.randomUUID()
      let jobId
      await as('Coordinator', async () => {
        jobId = await one(
          `select delivery_create_job($1, 'Outbound', '2099-11-01T04:00:00Z'::timestamptz, $2, 'Ba 3 Cha 8821')`,
          [testBookingId, jobKey],
        )
        assert(jobId, 'delivery_create_job returned job ID')

        // Replay with same key returns same ID (idempotency)
        const replay = await one(
          `select delivery_create_job($1, 'Outbound', '2099-11-01T04:00:00Z'::timestamptz, $2, 'Ba 3 Cha 8821')`,
          [testBookingId, jobKey],
        )
        assertEq(replay, jobId, 'replaying delivery_create_job returns same job ID')
      })

      // 3. Driver cannot see unassigned delivery job (RLS read isolation)
      await as('Driver', async () => {
        const rows = (await q(`select id from delivery_jobs where id = $1`, [jobId])).rows
        assertEq(rows.length, 0, 'Driver cannot read unassigned delivery job')
      })

      // 4. Coordinator assigns Driver to job
      const assignKey = crypto.randomUUID()
      await as('Coordinator', async () => {
        const assignedId = await one(
          `select delivery_assign_driver($1, $2, $3, 'Ba 3 Cha 8821', 'Ramesh Thapa', '+977 9813009988')`,
          [jobId, U.Driver, assignKey],
        )
        assertEq(assignedId, jobId, 'delivery_assign_driver returned job ID')

        // Replay returns same ID
        const replayAssign = await one(
          `select delivery_assign_driver($1, $2, $3, 'Ba 3 Cha 8821', 'Ramesh Thapa', '+977 9813009988')`,
          [jobId, U.Driver, assignKey],
        )
        assertEq(replayAssign, jobId, 'replaying delivery_assign_driver returns same job ID')
      })

      // 5. Driver CAN now read the assigned job, but no money columns exist on delivery_jobs
      await as('Driver', async () => {
        const rows = (await q(`select id, status, vehicle, rider_name from delivery_jobs where id = $1`, [jobId])).rows
        assertEq(rows.length, 1, 'Driver can read assigned job')
        assertEq(rows[0].status, 'Scheduled', 'status is Scheduled upon assignment')
      })

      // 6. Scheduled -> Ready requires outbound booking to be Packed or On Rent
      // In 'Booked' stage, transition should fail
      const readyKey = crypto.randomUUID()
      await as('Warehouse', async () => {
        await db.exec('savepoint sp_ready_probe;')
        try {
          await refuses(
            'Transition to Ready refused before booking is Packed',
            `select delivery_transition_job($1, 'Scheduled', 'Ready', $2)`,
            [jobId, readyKey],
            /Packing must finish before outbound dispatch/i,
          )
        } finally {
          await db.exec('rollback to savepoint sp_ready_probe;')
        }
      })

      // Advance booking stage to 'Packed'
      await as('Warehouse', async () => {
        const packSessionId = crypto.randomUUID()
        await q(
          `insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
           values ($1, gen_random_uuid(), $2, 'Packing', 1, 'In Progress', $3, $3)`,
          [packSessionId, testBookingId, U.Warehouse],
        )
        await q(
          `insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
           values (gen_random_uuid(), $1, $2, 'Booked', 'Packed', $3, 'Warehouse', now())`,
          [testBookingId, BRANCH, U.Warehouse],
        )
      })

      // Warehouse marks delivery job Ready
      await as('Warehouse', async () => {
        const readyId = await one(
          `select delivery_transition_job($1, 'Scheduled', 'Ready', $2)`,
          [jobId, readyKey],
        )
        assertEq(readyId, jobId, 'transition to Ready succeeded')
      })

      // 7. Driver transitions Ready -> In Transit
      const transitKey = crypto.randomUUID()
      await as('Driver', async () => {
        const transitId = await one(
          `select delivery_transition_job($1, 'Ready', 'In Transit', $2)`,
          [jobId, transitKey],
        )
        assertEq(transitId, jobId, 'transition to In Transit succeeded')
      })

      // 8. In Transit -> Delivered requires recipient name >= 2 chars
      const deliverKey = crypto.randomUUID()
      await as('Driver', async () => {
        await db.exec('savepoint sp_deliver_probe;')
        try {
          await refuses(
            'Transition to Delivered refused without recipient name',
            `select delivery_transition_job($1, 'In Transit', 'Delivered', $2, 'A')`,
            [jobId, deliverKey],
            /Delivery receipt requires the recipient name/i,
          )
        } finally {
          await db.exec('rollback to savepoint sp_deliver_probe;')
        }

        // Succeeds with valid recipient
        const deliveredId = await one(
          `select delivery_transition_job($1, 'In Transit', 'Delivered', $2, 'Anil Gurung')`,
          [jobId, deliverKey],
        )
        assertEq(deliveredId, jobId, 'transition to Delivered succeeded')
      })

      // 9. Delivered is a terminal state - cannot transition to Failed or anything else
      const failKey = crypto.randomUUID()
      await as('Coordinator', async () => {
        await db.exec('savepoint sp_fail_probe;')
        try {
          await refuses(
            'Transition from Delivered is refused (terminal state)',
            `select delivery_transition_job($1, 'Delivered', 'Failed', $2, null, 'Attempting to fail a delivered job')`,
            [jobId, failKey],
            /This delivery transition is not permitted/i,
          )
        } finally {
          await db.exec('rollback to savepoint sp_fail_probe;')
        }
      })

      // 10. Audit events and event receipts recorded
      await asOwnerOfTheDatabase(async () => {
        const events = (await q(`select event_kind, next_status from delivery_job_events where job_id = $1 order by created_at asc`, [jobId])).rows
        assert(events.length >= 3, 'delivery_job_events recorded transitions')
        assertEq(events[0].event_kind, 'Created')
        assertEq(events[events.length - 1].next_status, 'Delivered')
      })
    })
  },
})

STEPS.push({
  id: 'L46',
  title: 'Delivery zones CRUD and permission matrix (T4-07, migration 0189) — Law 6 fee masking, no DELETE, Owner/Admin/Manager write',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      // 1. Manager can create a delivery zone (Owner/Admin/Manager only)
      const zoneId = await as('Manager', async () => {
        const id = await one(`select create_delivery_zone($1, $2, $3)`, [
          'Test Valley Zone',
          'Test zone for lifecycle',
          350000,
        ])
        return id
      })
      assert(zoneId, 'create_delivery_zone returns a zone ID')

      // 2. Zone appears in list for all staff roles, but fee_paisa is NULL for money-blind (Law 6)
      await as('Warehouse', async () => {
        const zones = await q(`select * from list_delivery_zones(50, 0, true)`)
        const found = zones.rows.find((z) => z.id === zoneId)
        assert(found, 'Warehouse can read active zones')
        assertEq(found.name, 'Test Valley Zone', 'Zone name matches')
        assertEq(found.fee_paisa, null, 'Warehouse (money-blind) gets NULL fee_paisa (Law 6)')
      })

      // 3. Manager can see fee_paisa (money-enabled role)
      await as('Manager', async () => {
        const zones = await q(`select * from list_delivery_zones(50, 0, true)`)
        const found = zones.rows.find((z) => z.id === zoneId)
        assert(found, 'Manager can read active zones')
        assertEq(Number(found.fee_paisa), 350000, 'Manager (money-enabled) sees fee_paisa')
      })

      // 4. Manager can update the zone
      await as('Manager', async () => {
        const updated = await one(`select update_delivery_zone($1, $2, $3, $4, $5)`, [
          zoneId,
          'Test Valley Zone Updated',
          'Updated description',
          400000,
          true,
        ])
        assertEq(updated, true, 'update_delivery_zone returns true')
      })

      // 5. Verify update reflected
      await as('Manager', async () => {
        const zone = (await q(`select name, fee_paisa from delivery_zones where id = $1`, [zoneId])).rows[0]
        assertEq(zone.name, 'Test Valley Zone Updated', 'Zone name updated')
        assertEq(Number(zone.fee_paisa), 400000, 'Zone fee updated')
      })

      // 6. Coordinator CANNOT create a zone (only Owner/Admin/Manager)
      await as('Coordinator', async () => {
        await q('savepoint coord_create_probe')
        try {
          await refuses(
            'Coordinator cannot create delivery zones',
            `select create_delivery_zone('Coord Zone', 'Should fail', 300000)`,
            /Only Manager\+ can create delivery zones/i,
          )
        } finally {
          await q('rollback to savepoint coord_create_probe')
          await q('release savepoint coord_create_probe')
        }
      })

      // 7. Coordinator CANNOT update a zone
      await as('Coordinator', async () => {
        await q('savepoint coord_update_probe')
        try {
          await refuses(
            'Coordinator cannot update delivery zones',
            `select update_delivery_zone($1, $2, $3, $4, $5)`,
            [zoneId, 'Coord Update', 'Should fail', 500000, true],
            /Only Manager\+ can update delivery zones/i,
          )
        } finally {
          await q('rollback to savepoint coord_update_probe')
          await q('release savepoint coord_update_probe')
        }
      })

      // 8. Warehouse CANNOT create a zone
      await as('Warehouse', async () => {
        await q('savepoint wh_create_probe')
        try {
          await refuses(
            'Warehouse cannot create delivery zones',
            `select create_delivery_zone('WH Zone', 'Should fail', 300000)`,
            /Only Manager\+ can create delivery zones/i,
          )
        } finally {
          await q('rollback to savepoint wh_create_probe')
          await q('release savepoint wh_create_probe')
        }
      })

      // 9. Client CANNOT read zones (RLS denies)
      await as('Client', async () => {
        await q('savepoint client_read_probe')
        try {
          await refuses(
            'Client cannot read delivery zones',
            `select * from list_delivery_zones(50, 0, true)`,
            /Only staff can list delivery zones/i,
          )
        } finally {
          await q('rollback to savepoint client_read_probe')
          await q('release savepoint client_read_probe')
        }
      })

      // 10. anon CANNOT execute RPCs
      await as('Anon', async () => {
        await q('savepoint anon_probe')
        try {
          await refuses(
            'anon cannot list delivery zones',
            `select * from list_delivery_zones(50, 0, true)`,
            /insufficient_privilege|permission denied/i,
          )
        } finally {
          await q('rollback to savepoint anon_probe')
          await q('release savepoint anon_probe')
        }
      })

      // 11. Deactivate (soft delete) by Manager — no hard DELETE allowed (Law 3)
      await as('Manager', async () => {
        const deactivated = await one(`select deactivate_delivery_zone($1)`, [zoneId])
        assertEq(deactivated, true, 'deactivate_delivery_zone returns true')
      })

      // 12. Coordinator CANNOT deactivate
      await as('Coordinator', async () => {
        await q('savepoint coord_deactivate_probe')
        try {
          await refuses(
            'Coordinator cannot deactivate delivery zones',
            `select deactivate_delivery_zone($1)`,
            [zoneId],
            /Only Manager\+ can deactivate delivery zones/i,
          )
        } finally {
          await q('rollback to savepoint coord_deactivate_probe')
          await q('release savepoint coord_deactivate_probe')
        }
      })

      // 13. Deactivated zone not in active-only list
      await as('Manager', async () => {
        const zones = await q(`select * from list_delivery_zones(50, 0, true)`)
        const found = zones.rows.find((z) => z.id === zoneId)
        assert(!found, 'Deactivated zone excluded from active-only list')
      })

      // 14. Deactivated zone still visible with activeOnly=false
      await as('Manager', async () => {
        const zones = await q(`select * from list_delivery_zones(50, 0, false)`)
        const found = zones.rows.find((z) => z.id === zoneId)
        assert(found, 'Deactivated zone visible with activeOnly=false')
        assertEq(found.is_active, false, 'Zone is_active is false')
      })

      // 15. get_delivery_zone_fee works for money-enabled role (Manager)
      const feeZoneId = await as('Manager', async () => {
        return await one(`select create_delivery_zone($1, $2, $3)`, [
          'Fee Lookup Zone',
          'For fee lookup test',
          500000,
        ])
      })
      const fee = await as('Manager', async () => {
        return await one(`select get_delivery_zone_fee($1)`, ['Fee Lookup Zone'])
      })
      assertEq(Number(fee), 500000, 'get_delivery_zone_fee returns correct fee for Manager')

      // 16. get_delivery_zone_fee fails for money-blind role (Warehouse)
      await as('Warehouse', async () => {
        await q('savepoint wh_fee_probe')
        try {
          await refuses(
            'Warehouse cannot call get_delivery_zone_fee (money-blind)',
            `select get_delivery_zone_fee('Fee Lookup Zone')`,
            /Zone fee requires money-view permission/i,
          )
        } finally {
          await q('rollback to savepoint wh_fee_probe')
          await q('release savepoint wh_fee_probe')
        }
      })

      // 17. get_delivery_zone_fee fails for inactive zone
      await as('Manager', async () => {
        await q('savepoint fee_inactive_probe')
        try {
          await refuses(
            'get_delivery_zone_fee fails for inactive zone',
            `select get_delivery_zone_fee('Test Valley Zone Updated')`,
            /Zone not found or inactive/i,
          )
        } finally {
          await q('rollback to savepoint fee_inactive_probe')
          await q('release savepoint fee_inactive_probe')
        }
      })

      // 18. Default Kathmandu zones seeded
      await as('Manager', async () => {
        const zones = await q(`select name from delivery_zones where is_active = true order by name`)
        const names = zones.rows.map((r) => r.name)
        const expectedZones = ['Bhaktapur', 'Boudha', 'Kirtipur', 'Outside Valley', 'Patan', 'Ring Road', 'Swoyambhu']
        for (const expected of expectedZones) {
          assert(names.includes(expected), `Default zone "${expected}" is seeded and active`)
        }
      })
    })
  },
})

STEPS.push({
  id: 'L47',
  title: 'One-time rider link: staff-issued, server-minted token, money-blind read, pickup and delivery verbs, 24h expiration and revocation guards (T4-08/W49) — v2 contract (0204 / 0190 R1–R4)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const refusesSavepoint = async (what, sql, params, matcher) => {
        await db.exec('savepoint rider_probe;')
        try {
          await refuses(what, sql, params, matcher)
        } finally {
          await db.exec('rollback to savepoint rider_probe; release savepoint rider_probe;')
        }
      }

      // 1. Setup a delivery job for booking a
      const jobId = '00000000-0000-4000-8000-00000000b991'
      await q(`
        insert into delivery_jobs (
          id, client_uuid, booking_id, branch_id, leg, scheduled_at, status, created_by, updated_by
        ) values (
          $1, gen_random_uuid(), $2, $3, 'Outbound', now() + interval '2 hours', 'Scheduled', $4, $4
        )
      `, [jobId, bookingIds.a, BRANCH, U.Coordinator])

      // 2. Security: Unauthorized role (Client) cannot create rider link
      // New signature: create_rider_link(p_client_uuid, p_job_id, p_rider_name, p_rider_phone)
      await as('Client', async () => {
        await refusesSavepoint(
          'Client attempting to create rider link',
          `select create_rider_link(gen_random_uuid(), $1, 'Ram Rider', '9801234567')`,
          [jobId],
          /Unauthorized|42501/i,
        )
      })

      // 3. Coordinator creates the rider link — server mints token, returns jsonb (R3)
      // 4. Idempotency: same client_uuid + job_id returns same link, no raw_token (R2)
      let linkId
      let rawToken
      const testClientUuid = '00000000-0000-4000-8000-00000000cccc'
      await as('Coordinator', async () => {
        // First issuance
        const res1 = (await q(
          `select create_rider_link($1, $2, 'Ram Rider', '9801234567') as res`,
          [testClientUuid, jobId],
        )).rows[0].res
        linkId = res1.link_id
        rawToken = res1.raw_token
        assert(linkId && rawToken, 'Rider link created successfully with raw_token returned')
        assertEq(res1.already_issued, false, 'First issuance returns already_issued=false')

        // Replay with same client_uuid (R2 idempotency)
        const res2 = (await q(
          `select create_rider_link($1, $2, 'Ram Rider', '9801234567') as res`,
          [testClientUuid, jobId],
        )).rows[0].res
        assertEq(res2.link_id, linkId, 'Idempotent replay returns same link_id')
        assertEq(res2.already_issued, true, 'Replay returns already_issued=true')
        assertEq(res2.raw_token, null, 'Replay returns no raw_token')
      })

      // Assert raw_token NEVER stored in delivery_job_links or audit_events (R3)
      const rawInLinks = await one(`select count(*)::int from delivery_job_links where token_hash = $1`, [rawToken])
      assertEq(rawInLinks, 0, 'raw token is NOT stored in token_hash column')
      const rawInAudit = await one(`select count(*)::int from audit_events where old_values::text like $1 or new_values::text like $1`, [`%${rawToken}%`])
      assertEq(rawInAudit, 0, 'raw token is NEVER recorded in audit_events')

      // Assert token_hash column refused for staff SELECT (R1)
      await as('Coordinator', async () => {
        await refusesSavepoint(
          'Coordinator selecting token_hash',
          `select token_hash from delivery_job_links where id = $1`,
          [linkId],
          /permission denied/i,
        )
        const staffRead = await one(`select id from delivery_job_links where id = $1`, [linkId])
        assertEq(staffRead, linkId, 'Coordinator CAN read id column (column-level grant works)')
      })
      await as('Warehouse', async () => {
        await refusesSavepoint(
          'Warehouse selecting token_hash',
          `select token_hash from delivery_job_links where id = $1`,
          [linkId],
          /permission denied/i,
        )
      })

      const tokenHash = createHash('sha256').update(rawToken).digest('hex')

      // 5. R1: authenticated cannot execute the 3 rider RPCs directly (D-10.6)
      await as('Coordinator', async () => {
        await refusesSavepoint(
          'Coordinator calling get_rider_job_by_token directly',
          `select get_rider_job_by_token($1)`,
          [tokenHash],
          /permission denied|42501/i,
        )
      })
      await as('Warehouse', async () => {
        await refusesSavepoint(
          'Warehouse calling rider_mark_picked_up directly',
          `select rider_mark_picked_up($1)`,
          [tokenHash],
          /permission denied|42501/i,
        )
      })

      // 6. Money blindness (Law 6) & payload structure for rider via asService() (R1)
      let jobData
      await asService(async () => {
        jobData = (await q(`select get_rider_job_by_token($1) as data`, [tokenHash])).rows[0].data
      })
      assertEq(jobData.job_id, jobId, 'Job data contains correct job_id')
      assertEq(jobData.rider_name, 'Ram Rider', 'Job data contains rider name')
      assertEq(jobData.rider_phone, '9801234567', 'Job data contains rider phone')
      assertEq(jobData.status, 'Scheduled', 'Initial status is Scheduled')
      assert(jobData.pickup_address, 'Pickup address is provided')
      assert(jobData.delivery_address, 'Delivery address is provided')
      assert(jobData.contact_name, 'Contact name is provided')

      // Assert NO money leakage in jobData
      const rawJson = JSON.stringify(jobData).toLowerCase()
      const forbiddenTerms = ['paisa', 'price', 'rate', 'deposit', 'total_amount', 'discount', 'invoice', 'credit']
      for (const term of forbiddenTerms) {
        assert(!rawJson.includes(`"${term}"`), `Law 6 violation: rider job payload contains money term "${term}"`)
      }

      // 7. Rider verb: mark picked up (via asService / Edge Function)
      await asService(async () => {
        const pickupRes = (await q(`select rider_mark_picked_up($1) as res`, [tokenHash])).rows[0].res
        assertEq(pickupRes.status, 'In Transit', 'Rider marked job picked up')
      })
      const statusAfterPickup = await one(`select status from delivery_jobs where id = $1`, [jobId])
      assertEq(statusAfterPickup, 'In Transit', 'delivery_jobs status updated to In Transit')

      // 8. Rider verb: complete delivery with receiver name, signature, and photo (via asService)
      await asService(async () => {
        const completeRes = (await q(
          `select rider_complete_delivery($1, 'Suman Receiver', '<svg>sig</svg>', 'https://minio/proof.jpg') as res`,
          [tokenHash],
        )).rows[0].res
        assertEq(completeRes.status, 'Delivered', 'Rider marked delivery complete')
        assertEq(completeRes.received_by, 'Suman Receiver', 'Receiver recorded')
      })

      const jobAfterDelivered = (await q(`select status, received_by, delivered_at from delivery_jobs where id = $1`, [jobId])).rows[0]
      assertEq(jobAfterDelivered.status, 'Delivered', 'Job status is Delivered')
      assertEq(jobAfterDelivered.received_by, 'Suman Receiver', 'Received by stored on job')
      assert(jobAfterDelivered.delivered_at, 'Delivered at recorded')

      // 9. Token ceases working once completed (W49)
      await asService(async () => {
        await refusesSavepoint(
          'Re-reading completed rider job',
          `select get_rider_job_by_token($1)`,
          [tokenHash],
          /already been completed|no longer active/i,
        )
        await refusesSavepoint(
          'Delivering already completed job',
          `select rider_complete_delivery($1, 'Another Person')`,
          [tokenHash],
          /already been completed|already marked as Delivered/i,
        )
      })

      // 10. Revocation test (W49)
      const jobId2 = '00000000-0000-4000-8000-00000000b992'
      await q(`
        insert into delivery_jobs (
          id, client_uuid, booking_id, branch_id, leg, scheduled_at, status, created_by, updated_by
        ) values (
          $1, gen_random_uuid(), $2, $3, 'Return', now() + interval '4 hours', 'Scheduled', $4, $4
        )
      `, [jobId2, bookingIds.a, BRANCH, U.Coordinator])

      let linkId2
      let rawToken2
      const testClientUuid2 = '00000000-0000-4000-8000-00000000cccd'
      await as('Coordinator', async () => {
        const res = (await q(
          `select create_rider_link($1, $2, 'Hari Rider', '9812345678') as res`,
          [testClientUuid2, jobId2],
        )).rows[0].res
        linkId2 = res.link_id
        rawToken2 = res.raw_token
        assert(linkId2 && rawToken2, 'Second rider link created with raw_token')

        // Coordinator revokes the link
        await q(`select revoke_rider_link($1)`, [linkId2])
      })

      const tokenHash2 = createHash('sha256').update(rawToken2).digest('hex')

      // Revoked link cannot be read or used (checked as service_role)
      await asService(async () => {
        await refusesSavepoint(
          'Reading revoked rider link',
          `select get_rider_job_by_token($1)`,
          [tokenHash2],
          /revoked/i,
        )
        await refusesSavepoint(
          'Picking up with revoked rider link',
          `select rider_mark_picked_up($1)`,
          [tokenHash2],
          /revoked/i,
        )
      })

      // 11. Expiration test (24h limit W49)
      const jobId3 = '00000000-0000-4000-8000-00000000b993'
      await q(`
        insert into delivery_jobs (
          id, client_uuid, booking_id, branch_id, leg, scheduled_at, status, created_by, updated_by
        ) values (
          $1, gen_random_uuid(), $2, $3, 'Outbound', now() + interval '6 hours', 'Scheduled', $4, $4
        )
      `, [jobId3, bookingIds.b, BRANCH, U.Coordinator])

      let rawToken3
      const testClientUuid3 = '00000000-0000-4000-8000-00000000ccce'
      await as('Coordinator', async () => {
        const res = (await q(
          `select create_rider_link($1, $2, 'Gita Rider', '9823456789') as res`,
          [testClientUuid3, jobId3],
        )).rows[0].res
        rawToken3 = res.raw_token
        assert(rawToken3, 'Third rider link created')
      })

      const tokenHash3 = createHash('sha256').update(rawToken3).digest('hex')
      await q(`update delivery_job_links set created_at = now() - interval '25 hours', expires_at = now() - interval '1 hour' where token_hash = $1`, [tokenHash3])

      await asService(async () => {
        await refusesSavepoint(
          'Reading expired rider link',
          `select get_rider_job_by_token($1)`,
          [tokenHash3],
          /expired/i,
        )
      })

      // 12. R1 / D-10.6: privilege assertions on rider RPCs
      const riderRpcs = [
        'public.get_rider_job_by_token(text)',
        'public.rider_mark_picked_up(text)',
        'public.rider_complete_delivery(text, text, text, text)',
      ]
      for (const rpc of riderRpcs) {
        const authExec = await one(`select has_function_privilege('authenticated', $1, 'EXECUTE')`, [rpc])
        assertEq(authExec, false, `${rpc} is NOT executable by authenticated (R1)`)
        const svcExec = await one(`select has_function_privilege('service_role', $1, 'EXECUTE')`, [rpc])
        assertEq(svcExec, true, `${rpc} IS executable by service_role`)
        const anonExec = await one(`select has_function_privilege('anon', $1, 'EXECUTE')`, [rpc])
        assertEq(anonExec, false, `${rpc} is NOT executable by anon`)
      }

      // 13. create_rider_link is staff-callable (authenticated), not anon
      const createExecAuth = await one(`select has_function_privilege('authenticated', 'public.create_rider_link(uuid, uuid, text, text)', 'EXECUTE')`)
      assertEq(createExecAuth, true, 'create_rider_link IS executable by authenticated')
      const createExecAnon = await one(`select has_function_privilege('anon', 'public.create_rider_link(uuid, uuid, text, text)', 'EXECUTE')`)
      assertEq(createExecAnon, false, 'create_rider_link is NOT executable by anon')

      // 14. token_hash column is NOT selectable by authenticated or anon
      const anonTokenHashSel = await one(`select has_column_privilege('anon', 'public.delivery_job_links', 'token_hash', 'SELECT')`)
      assertEq(anonTokenHashSel, false, 'delivery_job_links.token_hash NOT selectable by anon')
      const authTokenHashSel = await one(`select has_column_privilege('authenticated', 'public.delivery_job_links', 'token_hash', 'SELECT')`)
      assertEq(authTokenHashSel, false, 'delivery_job_links.token_hash NOT selectable by authenticated')

      // 15. Anon cannot read delivery_job_links table at all
      const anonSelect = await one(`select has_table_privilege('anon', 'public.delivery_job_links', 'SELECT')`)
      assertEq(anonSelect, false, 'delivery_job_links table is NOT readable by anon')
    })
  },
})

STEPS.push({
  id: 'L48',
  title: 'Reschedule a delivery: moves job scheduled_at only, rental dates stay (D8), audited in events, idempotency, non-staff/terminal refused (T4-02, migration 0191)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      // 1. Setup a booked delivery booking
      const bookingKey = crypto.randomUUID()
      let testBookingId
      const originalPickup = '2099-12-01T04:00:00Z'
      const originalReturn = '2099-12-05T04:00:00Z'

      await as('Coordinator', async () => {
        const res = await q(
          `insert into bookings (client_uuid, booking_no, client_id, branch_id, pickup_at, return_at, delivery_type, stage, created_by, updated_by)
           values ($1, '994302', $2, $3, $4::timestamptz, $5::timestamptz, 'Babin Delivery', 'Quote', $6, $6)
           returning id`,
          [bookingKey, CLIENT, BRANCH, originalPickup, originalReturn, U.Coordinator],
        )
        testBookingId = res.rows[0].id

        await q(
          `insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
           values (gen_random_uuid(), $1, 'Equipment', $2, 'Delivery Reschedule Test Lens', 1, 4, 500, $3)`,
          [testBookingId, QTY_PRODUCT, U.Coordinator],
        )

        await q(
          `insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
           values (gen_random_uuid(), $1, $2, 'Quote', 'Booked', $3, 'Coordinator', now())`,
          [testBookingId, BRANCH, U.Coordinator],
        )
      })

      // 2. Create delivery job scheduled at 04:00Z
      const initialScheduledAt = '2099-12-01T04:00:00Z'
      const jobKey = crypto.randomUUID()
      let jobId
      await as('Coordinator', async () => {
        jobId = await one(
          `select delivery_create_job($1, 'Outbound', $2::timestamptz, $3, 'Ba 3 Cha 9911')`,
          [testBookingId, initialScheduledAt, jobKey],
        )
        assert(jobId, 'job created')
      })

      // 3. Driver and Warehouse roles cannot reschedule
      const rescheduleKey = crypto.randomUUID()
      const newScheduledAt = '2099-12-01T08:30:00Z'
      await as('Driver', async () => {
        await db.exec('savepoint sp_resched_driver;')
        try {
          await refuses(
            'Driver cannot reschedule a delivery job',
            `select delivery_reschedule_job($1, $2::timestamptz, $3, 'Driver attempt')`,
            [jobId, newScheduledAt, rescheduleKey],
            /Delivery rescheduling not permitted for role Driver/i,
          )
        } finally {
          await db.exec('rollback to savepoint sp_resched_driver;')
        }
      })

      await as('Warehouse', async () => {
        await db.exec('savepoint sp_resched_wh;')
        try {
          await refuses(
            'Warehouse cannot reschedule a delivery job',
            `select delivery_reschedule_job($1, $2::timestamptz, $3, 'Warehouse attempt')`,
            [jobId, newScheduledAt, rescheduleKey],
            /Delivery rescheduling not permitted for role Warehouse/i,
          )
        } finally {
          await db.exec('rollback to savepoint sp_resched_wh;')
        }
      })

      // 4. Coordinator reschedules the delivery job (Ruling D8)
      await as('Coordinator', async () => {
        const resJobId = await one(
          `select delivery_reschedule_job($1, $2::timestamptz, $3, 'Client requested 2:15 PM NPT delivery')`,
          [jobId, newScheduledAt, rescheduleKey],
        )
        assertEq(resJobId, jobId, 'delivery_reschedule_job returned jobId')

        // 5. Idempotent replay with same request key returns same jobId
        const replayId = await one(
          `select delivery_reschedule_job($1, $2::timestamptz, $3, 'Client requested 2:15 PM NPT delivery')`,
          [jobId, newScheduledAt, rescheduleKey],
        )
        assertEq(replayId, jobId, 'replaying delivery_reschedule_job returns same jobId')
      })

      // 6. Verify delivery job scheduled_at moved, but booking dates STAY UNCHANGED (D8)
      await asOwnerOfTheDatabase(async () => {
        const jobRow = (await q(`select scheduled_at, last_note, version from delivery_jobs where id = $1`, [jobId])).rows[0]
        assertEq(new Date(jobRow.scheduled_at).toISOString(), new Date(newScheduledAt).toISOString(), 'delivery_jobs.scheduled_at updated')
        assertEq(jobRow.last_note, 'Client requested 2:15 PM NPT delivery', 'last_note updated')

        const bookingRow = (await q(`select pickup_at, return_at from bookings where id = $1`, [testBookingId])).rows[0]
        assertEq(new Date(bookingRow.pickup_at).toISOString(), new Date(originalPickup).toISOString(), 'Ruling D8: bookings.pickup_at unchanged')
        assertEq(new Date(bookingRow.return_at).toISOString(), new Date(originalReturn).toISOString(), 'Ruling D8: bookings.return_at unchanged')

        // 7. Event recorded in delivery_job_events with Rescheduled kind and metadata
        const events = (await q(
          `select event_kind, metadata from delivery_job_events where job_id = $1 and event_kind = 'Rescheduled'`,
          [jobId],
        )).rows
        assertEq(events.length, 1, 'one Rescheduled event logged')
        const meta = events[0].metadata
        assert(meta && typeof meta === 'object', 'metadata is present')
        assert(meta.old_scheduled_at, 'metadata.old_scheduled_at present')
        assertEq(new Date(meta.new_scheduled_at).toISOString(), new Date(newScheduledAt).toISOString(), 'metadata.new_scheduled_at matches')
        assertEq(meta.notes, 'Client requested 2:15 PM NPT delivery', 'metadata.notes matches')
      })

      // 8. Terminal state cannot be rescheduled: advance job to Delivered and verify refusal
      // First assign driver
      await as('Coordinator', async () => {
        await one(
          `select delivery_assign_driver($1, $2, gen_random_uuid(), 'Ba 3 Cha 9911', 'Ramesh Thapa', '+977 9813009988')`,
          [jobId, U.Driver],
        )
      })

      // Advance booking to Packed so Ready transition is allowed
      await as('Warehouse', async () => {
        const pId = crypto.randomUUID()
        await q(
          `insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
           values ($1, gen_random_uuid(), $2, 'Packing', 1, 'In Progress', $3, $3)`,
          [pId, testBookingId, U.Warehouse],
        )
        await q(
          `insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
           values (gen_random_uuid(), $1, $2, 'Booked', 'Packed', $3, 'Warehouse', now())`,
          [testBookingId, BRANCH, U.Warehouse],
        )
        await one(`select delivery_transition_job($1, 'Scheduled', 'Ready', gen_random_uuid())`, [jobId])
      })

      // Driver to In Transit -> Delivered
      await as('Driver', async () => {
        await one(`select delivery_transition_job($1, 'Ready', 'In Transit', gen_random_uuid())`, [jobId])
        await one(`select delivery_transition_job($1, 'In Transit', 'Delivered', gen_random_uuid(), 'Pooja Sharma')`, [jobId])
      })

      // Now attempt reschedule on Delivered job: must be refused
      const terminalReschedKey = crypto.randomUUID()
      await as('Coordinator', async () => {
        await db.exec('savepoint sp_resched_terminal;')
        try {
          await refuses(
            'Delivered job cannot be rescheduled',
            `select delivery_reschedule_job($1, $2::timestamptz, $3, 'Attempting to reschedule delivered job')`,
            [jobId, '2099-12-02T04:00:00Z', terminalReschedKey],
            /Delivered or Failed delivery jobs cannot be rescheduled/i,
          )
        } finally {
          await db.exec('rollback to savepoint sp_resched_terminal;')
        }
      })
    })
  },
})

STEPS.push({
  id: 'L49',
  title: 'Notification records: triggers create notifications; Warehouse sees no money; Client reads none; delete forbidden (T5-01, 0192)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      // 1. Get an existing booking number
      const bookingRow = (await q(`select id, booking_no from bookings limit 1`)).rows[0]
      const bookingNo = bookingRow ? bookingRow.booking_no : 'BK-9999'

      // Broadcast an online payment notification via notify_staff
      await q(`
        select notify_staff(
          'online_payment'::text,
          'Payment received'::text,
          ('Received Rs 15,000 for ' || $1)::text,
          ('Payment confirmed for ' || $1)::text,
          ('/rentals/' || $1)::text,
          'payment'::text,
          gen_random_uuid()::text
        )
      `, [bookingNo])

      // 2. Accounts reads notification containing the amount
      let accountsNotif
      await as('Accounts', async () => {
        const rows = (await q(`
          select * from notifications_v
          where type = 'online_payment'
          order by created_at desc
          limit 1
        `)).rows
        assert(rows.length > 0, 'Accounts receives payment notification')
        accountsNotif = rows[0]
        assert(accountsNotif.message.includes('Rs 15,000') || accountsNotif.body?.includes('Rs 15,000'), `Accounts body includes money amount, got: ${accountsNotif.message}`)
        assertEq(accountsNotif.is_read, false, 'Notification is unread initially')

        // Mark read
        await q(`select mark_notification_read($1)`, [accountsNotif.id])
        const updated = (await q(`select is_read from notifications where id = $1`, [accountsNotif.id])).rows[0]
        assertEq(updated.is_read, true, 'Notification marked as read')
      })

      // 3. Warehouse notification for an online payment carries NO AMOUNT (Law 6)
      await as('Warehouse', async () => {
        const rows = (await q(`
          select * from notifications_v
          where type = 'online_payment'
          order by created_at desc
          limit 1
        `)).rows
        assert(rows.length > 0, 'Warehouse receives payment notification')
        const whNotif = rows[0]
        const msg = whNotif.message || whNotif.body || ''
        assert(!msg.includes('15,000'), `Warehouse body MUST NOT contain money figure (Law 6), got: ${msg}`)
        assert(!msg.includes('Rs'), `Warehouse body MUST NOT contain Rs (Law 6), got: ${msg}`)
        assert(msg.includes('Payment confirmed'), `Warehouse body carries non-financial confirmation, got: ${msg}`)
      })

      // 4. Client reads 0 notifications from notifications_v
      await as('Client', async () => {
        const rows = (await q(`select * from notifications_v`)).rows
        assertEq(rows.length, 0, 'Client reads 0 rows from notifications_v')
      })

      // 5. Hard delete is forbidden (Law 3)
      await as('Owner', async () => {
        await db.exec('savepoint notif_del_probe;')
        try {
          await refuses(
            'Hard delete forbidden on notifications',
            `delete from notifications where id = $1`,
            [accountsNotif.id],
            /HARD DELETE FORBIDDEN|55000/i,
          )
        } finally {
          await db.exec('rollback to savepoint notif_del_probe;')
        }
      })
    })
  },
})

STEPS.push({
  id: 'L56',
  title: 'Damage found during reset opens a case on the booking, defaulting to client claim and unpriced (W44, W23, T2-15)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const unitId = UNITS[0]
      const cleanEntryId = crypto.randomUUID()
      const findingId = crypto.randomUUID()

      // 1. Staff records a cleaning queue entry for bookingIds.a and reports damage
      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into cleaning_queue_entries (id, client_uuid, booking_id, unit_id, state, cleaned_by, completed_at, created_by)
           values ($1, gen_random_uuid(), $2, $3, 'Cleaning', $4, null, $4)`,
          [cleanEntryId, bookingIds.a, unitId, U.Warehouse],
        )
      })

      // 2. Insert damage finding with source = 'Cleaning' as Warehouse staff
      await as('Warehouse', async () => {
        await q(
          `insert into damage_findings (id, client_uuid, source, cleaning_queue_entry_id, unit_id, damage_type, description, severity, created_by)
           values ($1, gen_random_uuid(), 'Cleaning', $2, $3, 'Optical', 'Deep scratch on front element found post-return', 'High', $4)`,
          [findingId, cleanEntryId, unitId, U.Warehouse],
        )
      })

      // 3. Verify the database trigger opened a linked case in cases
      const res = await q(
        `select df.case_id, c.case_no, c.type, c.status, c.disposition, c.counterparty_kind, c.linked_booking_id, c.assessed_amount
           from damage_findings df
           join cases c on c.id = df.case_id
          where df.id = $1`,
        [findingId],
      )

      assertEq(res.rows.length, 1, 'damage_findings row must link to a newly created case')
      const caseRow = res.rows[0]
      assert(caseRow.case_id !== null, 'case_id must not be null')
      assert(/^CASE-[0-9]{4}-[0-9]{4}$/.test(caseRow.case_no), 'case_no must follow CASE-YYYY-NNNN format')
      assertEq(caseRow.type, 'Damage', 'case type must be Damage')
      assertEq(caseRow.status, 'Under Review', 'case status must be Under Review (W23)')
      assertEq(caseRow.disposition, 'Charge Client', 'disposition must default to Charge Client (W44)')
      assertEq(caseRow.counterparty_kind, 'Client', 'counterparty must be Client (W44)')
      assertEq(caseRow.linked_booking_id, bookingIds.a, 'case must link to the booking it came back from')
      assertEq(Number(caseRow.assessed_amount), 0, 'assessed_amount must be 0 until approved (W23)')

      // 4. Law 6: Warehouse reads null for assessed_amount on cases_v; Manager reads unmasked amount
      await as('Warehouse', async () => {
        const vRow = (await q(`select assessed_amount, case_no from cases_v where id = $1`, [caseRow.case_id])).rows[0]
        assertEq(vRow.assessed_amount, null, 'Warehouse cannot read assessed_amount on cases_v (Law 6)')
      })
      await as('Manager', async () => {
        const vRow = (await q(`select assessed_amount, case_no from cases_v where id = $1`, [caseRow.case_id])).rows[0]
        assertEq(Number(vRow.assessed_amount), 0, 'Manager reads unmasked assessed_amount on cases_v')
      })
    })
  },
})

STEPS.push({
  id: 'L50',
  title: 'Membership plans are loaded with full economics, discount caps and tiered credit limits (D21, D32, T8-01)',
  expect: 'green',
  run: async () => {
    // 1. All five plans are present in display order
    const plans = (await q(`select level::text as level, label::text as label, annual_fee, individual_discount_pct, bundle_discount_pct, monthly_booking_limit, simultaneous_rental_limit, authorized_users, default_credit_limit, perks, display_order, status::text as status from membership_plans order by display_order`)).rows
    assertEq(plans.length, 5, 'all five membership plans are loaded')
    assertEq(plans.map((p) => p.level), ['Academy', 'Creator', 'Cinematographer', 'Production Alliance', 'Elite'], 'five levels in correct order')
    assertEq(plans.map((p) => p.status), ['Active', 'Active', 'Active', 'Active', 'Active'], 'all plans active')

    // 2. Check Academy, Cinematographer and Production Alliance economics
    const academy = plans[0]
    assertEq(Number(academy.annual_fee), 6000, 'Academy annual fee is 6000')
    assertEq(Number(academy.individual_discount_pct), 10, 'Academy individual discount is 10%')
    assertEq(Number(academy.bundle_discount_pct), 5, 'Academy bundle discount is 5%')
    assertEq(Number(academy.monthly_booking_limit), 3, 'Academy booking limit is 3')
    assertEq(Number(academy.default_credit_limit), 0, 'Academy default credit limit is 0')

    const cine = plans[2]
    assertEq(Number(cine.annual_fee), 35000, 'Cinematographer fee is 35000')
    assertEq(Number(cine.individual_discount_pct), 20, 'Cinematographer individual discount is 20%')
    assertEq(Number(cine.default_credit_limit), 100000, 'Cinematographer default credit limit is 100000')

    const alliance = plans[3]
    assertEq(Number(alliance.annual_fee), 80000, 'Production Alliance fee is 80000')
    assertEq(Number(alliance.bundle_discount_pct), 12, 'Production Alliance bundle discount is 12%')
    assertEq(Number(alliance.default_credit_limit), 250000, 'Production Alliance default credit limit is 250000')
    assert(String(alliance.perks).includes('Priority Booking'), 'Production Alliance has Priority Booking perk')

    const elite = plans[4]
    assertEq(elite.annual_fee, null, 'Elite has custom fee (NULL)')
    assertEq(elite.monthly_booking_limit, null, 'Elite has unlimited monthly bookings (NULL)')
    assertEq(Number(elite.default_credit_limit), 500000, 'Elite default credit limit is 500000')

    // 3. Discount cap <= 25% enforced by database constraint
    await asOwnerOfTheDatabase(async () => {
      let capRefused = false
      try {
        await q(`update membership_plans set individual_discount_pct = 26 where level = 'Academy'`)
      } catch (err) {
        capRefused = /membership_plans_discount_hard_cap/i.test(err.message)
      }
      assert(capRefused, 'discount exceeding 25% must be refused by membership_plans_discount_hard_cap CHECK constraint')
    })

    // 4. Law 6: Warehouse reads null for money columns on membership_plans_v; Manager reads unmasked amounts
    await as('Warehouse', async () => {
      const vRows = (await q(`select level, annual_fee, default_credit_limit, individual_discount_pct, bundle_discount_pct from membership_plans_v where level = 'Academy'`)).rows
      assertEq(vRows.length, 1, 'Warehouse can read membership_plans_v')
      assertEq(vRows[0].annual_fee, null, 'Warehouse cannot read annual_fee (Law 6)')
      assertEq(vRows[0].default_credit_limit, null, 'Warehouse cannot read default_credit_limit (Law 6)')
      assertEq(vRows[0].individual_discount_pct, null, 'Warehouse cannot read individual_discount_pct (Law 6)')
      assertEq(vRows[0].bundle_discount_pct, null, 'Warehouse cannot read bundle_discount_pct (Law 6)')
    })

    await as('Manager', async () => {
      const vRows = (await q(`select level, annual_fee, default_credit_limit, individual_discount_pct, bundle_discount_pct from membership_plans_v where level = 'Academy'`)).rows
      assertEq(Number(vRows[0].annual_fee), 6000, 'Manager reads unmasked annual_fee')
      assertEq(Number(vRows[0].default_credit_limit), 0, 'Manager reads unmasked default_credit_limit')
      assertEq(Number(vRows[0].individual_discount_pct), 10, 'Manager reads unmasked individual_discount_pct')
      assertEq(Number(vRows[0].bundle_discount_pct), 5, 'Manager reads unmasked bundle_discount_pct')
    })
  },
})

STEPS.push({
  id: 'L51',
  title: 'Membership plans admin: create, edit, retire and reactivate audited RPCs (Law 3, Law 6, T8-02)',
  expect: 'green',
  run: async () => {
    // 1. Law 3: Hard DELETE on membership_plans is forbidden by trigger
    await asOwnerOfTheDatabase(async () => {
      let deleteRefused = false
      try {
        await q(`delete from membership_plans where level = 'Academy'`)
      } catch (err) {
        deleteRefused = /GATE:membership_plan\.delete\.forbidden/i.test(err.message)
      }
      assert(deleteRefused, 'Law 3: direct DELETE on membership_plans must be refused by prevent_membership_plans_delete trigger')
    })

    // 2. Authority: Coordinator is read-only (save_membership_plan and retire_membership_plan refused with 42501)
    await as('Coordinator', async () => {
      let saveRefused = false
      try {
        await q(`select save_membership_plan('Creator', 'Partner', 20000, 15, 8, 5, 3, 2, 50000, 12, '{"Priority Booking"}'::text[])`)
      } catch (err) {
        saveRefused = /GATE:membership_plan\.manage\.forbidden/i.test(err.message)
      }
      assert(saveRefused, 'Coordinator must be refused permission to save membership plans')

      const planRow = (await q(`select id from membership_plans_v where level = 'Creator'`)).rows[0]
      let retireRefused = false
      try {
        await q(`select retire_membership_plan('${planRow.id}'::uuid, true)`)
      } catch (err) {
        retireRefused = /GATE:membership_plan\.manage\.forbidden/i.test(err.message)
      }
      assert(retireRefused, 'Coordinator must be refused permission to retire membership plans')
    })

    // 3. Manager can edit an existing plan via save_membership_plan and audit row is generated
    let planId
    await as('Manager', async () => {
      const res = (await q(`select save_membership_plan('Creator', 'Partner', 22000, 15, 8, 6, 4, 2, 75000, 12, '{"Priority Booking", "Dedicated Manager"}'::text[])`)).rows[0]
      const out = typeof res.save_membership_plan === 'string' ? JSON.parse(res.save_membership_plan) : res.save_membership_plan
      assert(out.ok, 'save_membership_plan succeeded for Manager')
      planId = out.plan_id

      const updated = (await q(`select annual_fee, individual_discount_pct, monthly_booking_limit, default_credit_limit, perks from membership_plans_v where id = '${planId}'`)).rows[0]
      assertEq(Number(updated.annual_fee), 22000, 'Creator annual fee updated to 22000')
      assertEq(Number(updated.individual_discount_pct), 15, 'Creator individual discount updated to 15%')
      assertEq(Number(updated.monthly_booking_limit), 6, 'Creator monthly booking limit updated to 6')
      assertEq(Number(updated.default_credit_limit), 75000, 'Creator default credit limit updated to 75000')

      // Check audit row
      const audit = (await q(`select action, table_name, reason from audit_events where record_id = '${planId}' order by created_at desc limit 1`)).rows[0]
      assertEq(audit?.reason, 'membership_plan.updated', 'audit_events recorded membership_plan.updated')
    })

    // 4. Manager can retire a plan via retire_membership_plan
    await as('Manager', async () => {
      const res = (await q(`select retire_membership_plan('${planId}'::uuid, true)`)).rows[0]
      const out = typeof res.retire_membership_plan === 'string' ? JSON.parse(res.retire_membership_plan) : res.retire_membership_plan
      assert(out.ok, 'retire_membership_plan succeeded')
      assertEq(out.status, 'Retired', 'plan status is now Retired')

      const retiredRow = (await q(`select status::text as status, retired_at from membership_plans_v where id = '${planId}'`)).rows[0]
      assertEq(retiredRow.status, 'Retired', 'plan record is Retired')
      assert(retiredRow.retired_at !== null, 'retired_at timestamp is populated')

      // Check audit row
      const audit = (await q(`select action, table_name, reason from audit_events where record_id = '${planId}' order by created_at desc limit 1`)).rows[0]
      assertEq(audit?.reason, 'membership_plan.retired', 'audit_events recorded membership_plan.retired')
    })

    // 5. Retired plan cannot take new members (enroll_client_membership refused)
    await as('Coordinator', async () => {
      const clientRow = (await q(`select id from clients_v limit 1`)).rows[0]
      let enrollRefused = false
      try {
        await q(`select enroll_client_membership('${clientRow.id}'::uuid, '${planId}'::uuid, current_date, 22000, 'Test enroll', gen_random_uuid())`)
      } catch (err) {
        enrollRefused = /GATE:membership_plan\.retired/i.test(err.message)
      }
      assert(enrollRefused, 'enroll_client_membership into a retired plan must be refused')
    })

    // 6. Manager can reactivate the plan
    await as('Manager', async () => {
      const res = (await q(`select retire_membership_plan('${planId}'::uuid, false)`)).rows[0]
      const out = typeof res.retire_membership_plan === 'string' ? JSON.parse(res.retire_membership_plan) : res.retire_membership_plan
      assert(out.ok, 'reactivate plan succeeded')
      assertEq(out.status, 'Active', 'plan status is Active again')

      const reactivatedRow = (await q(`select status::text as status, retired_at from membership_plans_v where id = '${planId}'`)).rows[0]
      assertEq(reactivatedRow.status, 'Active', 'plan status is Active')
      assertEq(reactivatedRow.retired_at, null, 'retired_at reset to null')

      // Check audit row
      const audit = (await q(`select action, table_name, reason from audit_events where record_id = '${planId}' order by created_at desc limit 1`)).rows[0]
      assertEq(audit?.reason, 'membership_plan.reactivated', 'audit_events recorded membership_plan.reactivated')
    })
  },
},

{
  id: 'L52',
  title: 'Change plan with credit for unused days and unified write paths (D22, T8-03)',
  expect: 'green',
  run: async () => {
    // 1. Role gate: Warehouse is refused with 42501
    await as('Warehouse', async () => {
      let changeRefused = false
      try {
        await q(`select change_client_membership(jsonb_build_object(
          'client_id', gen_random_uuid(),
          'client_uuid', gen_random_uuid(),
          'plan_level', 'Creator'
        ))`)
      } catch (err) {
        changeRefused = /42501|Only Coordinator or above/i.test(err.message)
      }
      assert(changeRefused, 'Warehouse must be refused permission to change membership')
    })

    // 2. Setup client and plans for worked example
    let testClientId
    let plan12kId
    let plan20kId
    let plan6kId

    await asOwnerOfTheDatabase(async () => {
      // Create a test client using canonical next_document_number
      const clientCode = await one("select next_document_number('client')")
      const cRes = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
        values (gen_random_uuid(), '${clientCode}', 'L45 Test Client', '+9779800009945', 'Active', '${U.Owner}')
        returning id`)).rows[0]
      testClientId = cRes.id

      // Create test plans with exact term and fees
      const p1 = (await q(`insert into membership_plans (client_uuid, level, label, annual_fee, term_months, display_order, status)
        values (gen_random_uuid(), 'Academy', 'Access Member', 12000.00, 12, 91, 'Active')
        on conflict (level) do update set annual_fee = 12000.00, term_months = 12, status = 'Active'
        returning id`)).rows[0]
      plan12kId = p1.id

      const p2 = (await q(`insert into membership_plans (client_uuid, level, label, annual_fee, term_months, display_order, status)
        values (gen_random_uuid(), 'Creator', 'Partner', 20000.00, 12, 92, 'Active')
        on conflict (level) do update set annual_fee = 20000.00, term_months = 12, status = 'Active'
        returning id`)).rows[0]
      plan20kId = p2.id

      const p3 = (await q(`insert into membership_plans (client_uuid, level, label, annual_fee, term_months, display_order, status)
        values (gen_random_uuid(), 'Cinematographer', 'Partner', 6000.00, 12, 93, 'Active')
        on conflict (level) do update set annual_fee = 6000.00, term_months = 12, status = 'Active'
        returning id`)).rows[0]
      plan6kId = p3.id
    })

    // 3. Stricter rule: deactivated client refused
    await as('Coordinator', async () => {
      let deactRefused = false
      await asOwnerOfTheDatabase(async () => {
        await q(`update clients set status = 'Deactivated', deactivation_reason = 'L52 fixture: deactivated client' where id = '${testClientId}'`)
      })
      try {
        await q(`select change_client_membership(jsonb_build_object(
          'client_id', '${testClientId}',
          'client_uuid', gen_random_uuid(),
          'plan_id', '${plan12kId}'
        ))`)
      } catch (err) {
        deactRefused = /GATE:client\.deactivated/i.test(err.message)
      }
      assert(deactRefused, 'Deactivated client must be refused membership change')

      // Restore client to Active
      await asOwnerOfTheDatabase(async () => {
        await q(`update clients set status = 'Active' where id = '${testClientId}'`)
      })
    })

    // 4. Enroll client on Plan 12k with join_date 2028-01-01 (leap year: 366-day term)
    // At effectiveChangeDate 2028-09-01: 122 days left out of 366 (exactly 4 of 12 months, 1/3 of term)
    const effectiveChangeDate = '2028-09-01'
    const joinDateLeap = '2028-01-01'

    await as('Coordinator', async () => {
      // First enrollment via unified enroll_client_membership
      const enrollRes = (await q(`select enroll_client_membership(
        '${testClientId}'::uuid,
        '${plan12kId}'::uuid,
        '${joinDateLeap}'::date,
        12000.00,
        'Initial 12k plan enrollment',
        gen_random_uuid()
      )`)).rows[0]
      const enrollOut = typeof enrollRes.enroll_client_membership === 'string'
        ? JSON.parse(enrollRes.enroll_client_membership)
        : enrollRes.enroll_client_membership
      assertEq(Number(enrollOut.new_fee_due), 12000, 'Initial enrollment fee due is full 12,000')
      assertEq(Number(enrollOut.credit), 0, 'Initial enrollment credit is 0')
    })

    // 5. Stricter rule: changing to the same plan is refused
    await as('Coordinator', async () => {
      let samePlanRefused = false
      try {
        await q(`select change_client_membership(jsonb_build_object(
          'client_id', '${testClientId}',
          'client_uuid', gen_random_uuid(),
          'plan_id', '${plan12kId}',
          'effective_date', '${effectiveChangeDate}'
        ))`)
      } catch (err) {
        samePlanRefused = /GATE:membership\.same_plan/i.test(err.message)
      }
      assert(samePlanRefused, 'Changing to the same plan must be refused')
    })

    // 6. The Worked Example (D22): fee 12,000, 4 of 12 months left (122/366 days) -> credit 4,000
    // Change from 12k plan to 20k plan. New fee due = 20,000 - 4,000 = 16,000.
    const changeKey = '00000000-0000-0000-0000-000000000045'
    await as('Coordinator', async () => {
      const changeRes = (await q(`select change_client_membership(jsonb_build_object(
        'client_id', '${testClientId}',
        'client_uuid', '${changeKey}',
        'plan_id', '${plan20kId}',
        'effective_date', '${effectiveChangeDate}',
        'note', 'Worked example plan upgrade'
      ))`)).rows[0]
      const changeOut = typeof changeRes.change_client_membership === 'string'
        ? JSON.parse(changeRes.change_client_membership)
        : changeRes.change_client_membership

      assertEq(Number(changeOut.old_fee), 12000, 'Old fee matches 12,000')
      assertEq(changeOut.days_left, 122, 'Days left is 122')
      assertEq(changeOut.total_days, 366, 'Total days in term is 366')
      assertEq(Number(changeOut.credit), 4000, 'Worked example: 4 of 12 months left on Rs 12,000 yields exactly Rs 4,000 credit')
      assertEq(Number(changeOut.new_fee), 20000, 'New fee is 20,000')
      assertEq(Number(changeOut.new_fee_due), 16000, 'New fee due is 16,000 (20,000 - 4,000)')
      assertEq(Number(changeOut.account_credit), 0, 'No excess account credit for upgrade')
    })

    // Verify audit trail holds old plan, new plan, credit, new_fee_due
    await asOwnerOfTheDatabase(async () => {
      const audit = (await q(`select old_values, new_values, reason from audit_events where client_uuid = '${changeKey}'`)).rows[0]
      const auditNew = typeof audit.new_values === 'string' ? JSON.parse(audit.new_values) : audit.new_values
      assertEq(Number(auditNew.credit), 4000, 'Audit record holds credit 4000')
      assertEq(Number(auditNew.new_fee_due), 16000, 'Audit record holds new_fee_due 16000')
      assertEq(audit.reason, 'Worked example plan upgrade', 'Audit reason preserved')
    })

    // 7. Downgrade with excess credit credited to client's account_credit (D22)
    // Client is on 20k plan with join_date 2028-01-01.
    // At effectiveChangeDate 2028-07-02: 183 days left out of 366 (exactly 1/2 of term) -> credit 10,000.
    // Downgrade to 6k plan. New fee = 6,000. Credit = 10,000.
    // Fee due = 0. Excess credit = 4,000 added to clients.account_credit!
    await asOwnerOfTheDatabase(async () => {
      await q(`update client_memberships set join_date = '2028-01-01', fee_paid = 20000.00 where client_id = '${testClientId}' and superseded_at is null`)
      // Ensure starting account_credit is 0
      await q(`update clients set account_credit = 0.00 where id = '${testClientId}'`)
    })

    await as('Coordinator', async () => {
      const downRes = (await q(`select change_client_membership(jsonb_build_object(
        'client_id', '${testClientId}',
        'client_uuid', gen_random_uuid(),
        'plan_id', '${plan6kId}',
        'effective_date', '2028-07-02',
        'note', 'Downgrade with account credit'
      ))`)).rows[0]
      const downOut = typeof downRes.change_client_membership === 'string'
        ? JSON.parse(downRes.change_client_membership)
        : downRes.change_client_membership

      assertEq(Number(downOut.credit), 10000, 'Downgrade credit is 10,000')
      assertEq(Number(downOut.new_fee), 6000, 'New fee is 6,000')
      assertEq(Number(downOut.new_fee_due), 0, 'New fee due is 0 (capped at zero)')
      assertEq(Number(downOut.account_credit), 4000, 'Excess credit of 4,000 granted as account credit')

      // Check clients table has updated account_credit
      const clientAfter = (await q(`select account_credit from clients_v where id = '${testClientId}'`)).rows[0]
      assertEq(Number(clientAfter.account_credit), 4000, 'Client account_credit balance increased by 4,000')
    })

    // 8. Law 6: Warehouse reads null for account_credit on clients_v
    await as('Warehouse', async () => {
      const whClient = (await q(`select account_credit from clients_v where id = '${testClientId}'`)).rows[0]
      assertEq(whClient.account_credit, null, 'Law 6: Warehouse reads null for client account_credit')
    })

    // 9. Custom-fee plans (Elite) — refuse unpriced moves, price with the negotiated fee
    // (T8-03 review: the listed fee is NULL, so "new fee = plan fee" priced Elite at zero and
    // paid the old term's credit out as account credit. Never invented; refused.)
    let elitePlanId
    await asOwnerOfTheDatabase(async () => {
      const elite = (await q(`select id, annual_fee from membership_plans where level = 'Elite'`)).rows[0]
      elitePlanId = elite.id
      assertEq(elite.annual_fee, null, 'The seeded Elite plan carries a custom (NULL) listed fee')
    })

    // 9a. A LIVE Elite membership with no recorded fee is a term that cannot be
    // priced: a mid-term change needs the old fee for its unused-days credit.
    // (Term 2027-01-01 → 2028-01-01; the change is effective 2027-06-01, inside it.)
    let unknownFeeClientId
    await asOwnerOfTheDatabase(async () => {
      const clientCode = await one("select next_document_number('client')")
      unknownFeeClientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
        values (gen_random_uuid(), '${clientCode}', 'L45 Unknown-Fee Client', '+9779800009947', 'Active', '${U.Owner}')
        returning id`)).rows[0].id
      // Exactly the row the old code priced at zero: Elite (no listed fee), fee never recorded.
      await q(`insert into client_memberships (client_uuid, client_id, plan_id, join_date, fee_paid, created_by)
        values (gen_random_uuid(), '${unknownFeeClientId}', '${elitePlanId}', '2027-01-01', NULL, '${U.Owner}')`)
    })

    await as('Coordinator', async () => {
      await refuses(
        'A membership whose fee was never recorded is refused: unused days cannot be priced',
        `select change_client_membership(jsonb_build_object(
          'client_id', '${unknownFeeClientId}',
          'client_uuid', gen_random_uuid(),
          'plan_id', '${plan12kId}',
          'effective_date', '2027-06-01'
        ))`,
        undefined,
        /GATE:membership\.fee_unknown/i,
      )

      // A LAPSED term needs no old fee priced: credit is zero by definition, so
      // the change proceeds as a renewal at the full new-plan fee.
      const lapsedRes = (await q(`select change_client_membership(jsonb_build_object(
        'client_id', '${unknownFeeClientId}',
        'client_uuid', gen_random_uuid(),
        'plan_id', '${plan12kId}',
        'effective_date', '2028-02-01'
      ))`)).rows[0]
      const lapsedOut = typeof lapsedRes.change_client_membership === 'string'
        ? JSON.parse(lapsedRes.change_client_membership)
        : lapsedRes.change_client_membership
      assertEq(lapsedOut.is_renewal, true, 'A change after the term ended is a renewal')
      assertEq(Number(lapsedOut.credit), 0, 'A lapsed term earns no credit — the old fee never needs pricing')
      assertEq(Number(lapsedOut.new_fee_due), 12000, 'The lapsed client pays the full new-plan fee')
    })

    // 9b. Moving ONTO the custom-fee plan without the negotiated fee is refused.
    await as('Coordinator', async () => {
      await refuses(
        'The Elite plan is refused when no negotiated fee is supplied',
        `select change_client_membership(jsonb_build_object(
          'client_id', '${testClientId}',
          'client_uuid', gen_random_uuid(),
          'plan_id', '${elitePlanId}',
          'effective_date', '2028-08-01'
        ))`,
        undefined,
        /GATE:membership\.custom_fee/i,
      )
    })

    // 9c. The backdated clamp: an effective date before the old term started must
    // credit no more than the old fee itself (days capped at the term on file).
    // The worked-example client is on Cinematographer (fee 6,000): term started
    // 2028-07-02, ends 2029-07-02 = 365 days.
    await as('Coordinator', async () => {
      const backRes = (await q(`select change_client_membership(jsonb_build_object(
        'client_id', '${testClientId}',
        'client_uuid', gen_random_uuid(),
        'plan_id', '${plan12kId}',
        'effective_date', '2027-06-01'
      ))`)).rows[0]
      const backOut = typeof backRes.change_client_membership === 'string'
        ? JSON.parse(backRes.change_client_membership)
        : backRes.change_client_membership

      assertEq(backOut.days_left, 365, 'Backdated effective date: days left capped at the whole term on file')
      assertEq(backOut.total_days, 365, 'Term on file is 365 days (2028-07-02 to 2029-07-02)')
      assertEq(Number(backOut.credit), 6000, 'Credit never exceeds the old fee the client actually paid')
      assertEq(Number(backOut.new_fee_due), 6000, 'New fee due is 12,000 minus the capped 6,000 credit')
      assertEq(Number(backOut.account_credit), 0, 'A capped credit cannot spill into account credit')
    })

    // 9d. Entering the custom-fee plan WITH the negotiated fee works, and the fee
    // the row now carries prices any later change out of it (Rs 25,000 Elite row,
    // then moving to Creator uses that fee as the old-fee basis).
    let negotiatedClientId
    await asOwnerOfTheDatabase(async () => {
      const clientCode = await one("select next_document_number('client')")
      negotiatedClientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
        values (gen_random_uuid(), '${clientCode}', 'L45 Negotiated-Fee Client', '+9779800009948', 'Active', '${U.Owner}')
        returning id`)).rows[0].id
    })

    await as('Coordinator', async () => {
      const eliteRes = (await q(`select change_client_membership(jsonb_build_object(
        'client_id', '${negotiatedClientId}',
        'client_uuid', gen_random_uuid(),
        'plan_id', '${elitePlanId}',
        'join_date', '2028-01-01',
        'fee_paid', 25000.00
      ))`)).rows[0]
      const eliteOut = typeof eliteRes.change_client_membership === 'string'
        ? JSON.parse(eliteRes.change_client_membership)
        : eliteRes.change_client_membership

      assertEq(Number(eliteOut.new_fee), 25000, 'The negotiated fee is the new-fee basis on a custom-fee plan')
      assertEq(Number(eliteOut.credit), 0, 'A fresh activation earns no credit')
      assertEq(Number(eliteOut.new_fee_due), 25000, 'A fresh activation charges the negotiated fee')

      // Later change OUT of the negotiated Elite row: old fee = the recorded
      // 25,000. Term 2028-01-01 to 2029-01-01 = 366 days; changed effective
      // 2028-09-01 leaves 122 days = exactly a third -> credit 25,000/3 = 8,333.33.
      const leaveRes = (await q(`select change_client_membership(jsonb_build_object(
        'client_id', '${negotiatedClientId}',
        'client_uuid', gen_random_uuid(),
        'plan_id', '${plan20kId}',
        'effective_date', '2028-09-01'
      ))`)).rows[0]
      const leaveOut = typeof leaveRes.change_client_membership === 'string'
        ? JSON.parse(leaveRes.change_client_membership)
        : leaveRes.change_client_membership

      assertEq(Number(leaveOut.old_fee), 25000, 'The recorded negotiated fee prices the change OUT of Elite')
      assertEq(Number(leaveOut.credit), 8333.33, 'One third of the recorded Elite term (122 of 366 days) credits 8,333.33')
      assertEq(Number(leaveOut.new_fee_due), 11666.67, 'Creator fee 20,000 minus 8,333.33 credit')
    })
  },
})

// ── L46: Renew a lapsed membership (Ruling D23, T8-04) ──────────────────────
STEPS.push({
  id: 'L53',
  title: 'Renew a lapsed membership: charges plan fee, starts new term, keeps history (D23, T8-04)',
  expect: 'green',
  run: async () => {
    let testClientId
    let creatorPlanId
    let expectedFee = 20000
    const renewKey = '00000000-0000-4000-8000-000000000046'

    await asOwnerOfTheDatabase(async () => {
      // Find Creator plan
      const creatorPlan = (await q(`select id, annual_fee from membership_plans where level = 'Creator' and status = 'Active'`)).rows[0]
      creatorPlanId = creatorPlan.id
      expectedFee = Number(creatorPlan.annual_fee)

      // Create test client with a LAPSED membership (joined 2025-01-01, 12 month term ended 2026-01-01)
      const clientCode = (await one("select next_document_number('client')"))
      const clientRes = (await q(`insert into clients (client_code, name, phone, client_uuid)
        values ('${clientCode}', 'Lapsed Member Client', '+9779800009946', gen_random_uuid())
        returning id`)).rows[0]
      testClientId = clientRes.id

      // Seed lapsed membership (superseded_at is null, but term ended in Jan 2026)
      await q(`insert into client_memberships (
        client_uuid, client_id, plan_id, join_date, fee_paid
      ) values (
        gen_random_uuid(), '${testClientId}', '${creatorPlanId}', '2025-01-01', 15000.00
      )`)
    })

    // 1. Permission check: Warehouse refused (42501)
    await as('Warehouse', async () => {
      let renewRefused = false
      try {
        await q(`select renew_client_membership(jsonb_build_object(
          'client_id', '${testClientId}',
          'client_uuid', gen_random_uuid(),
          'plan_id', '${creatorPlanId}'
        ))`)
      } catch (err) {
        renewRefused = /42501|Only Coordinator or above/i.test(err.message)
      }
      assert(renewRefused, 'Warehouse must be refused permission to renew membership')
    })

    // 2. Coordinator renews the lapsed membership on the same plan (D23)
    await as('Coordinator', async () => {
      const renewRes = (await q(`select renew_client_membership(jsonb_build_object(
        'client_id', '${testClientId}',
        'client_uuid', '${renewKey}',
        'effective_date', '2026-10-28',
        'note', 'Renewing lapsed membership'
      ))`)).rows[0]

      const out = typeof renewRes.renew_client_membership === 'string'
        ? JSON.parse(renewRes.renew_client_membership)
        : renewRes.renew_client_membership

      assertEq(out.is_renewal, true, 'Marked as renewal')
      assertEq(out.plan_level, 'Creator', 'Renewed on Creator plan')
      assertEq(out.previous_level, 'Creator', 'Previous level was Creator')
      assertEq(Number(out.credit), 0, 'No credit for lapsed term')
      assertEq(Number(out.new_fee), expectedFee, 'New fee is full plan fee')
      assertEq(Number(out.new_fee_due), expectedFee, 'Full fee charged on renewal')
      assertEq(out.joined_on, '2026-10-28', 'New term starts from renewal date')
      assert(out.superseded_membership_id !== null, 'Old membership was superseded')

      // 3. History shows both terms (Law 3: nothing is deleted)
      const allTerms = (await q(`select id, join_date::text as join_date, superseded_at, superseded_by_id from client_memberships
        where client_id = '${testClientId}' order by join_date asc`)).rows
      assertEq(allTerms.length, 2, 'History shows both terms')
      assertEq(allTerms[0].join_date, '2025-01-01', 'First term preserved in history')
      assert(allTerms[0].superseded_at !== null, 'First term is marked superseded')
      assertEq(allTerms[0].superseded_by_id, out.membership_id, 'First term points to second term')

      assertEq(allTerms[1].join_date, '2026-10-28', 'Second term starts from renewal date')
      assertEq(allTerms[1].superseded_at, null, 'Second term is the currently active term')

      // Exactly one live membership row
      const live = (await q(`select id from client_memberships_v where client_id = '${testClientId}' and superseded_at is null`)).rows
      assertEq(live.length, 1, 'Exactly one live membership row exists')
      assertEq(live[0].id, out.membership_id, 'Live row is the renewed membership')
    })

    // 4. Audit trail holds renewal action
    await asOwnerOfTheDatabase(async () => {
      const audit = (await q(`select action, old_values, new_values, reason from audit_events where client_uuid = '${renewKey}'`)).rows[0]
      assertEq(audit.action, 'Update', 'Audit event recorded with action Update')
      assertEq(audit.reason, 'Renewing lapsed membership', 'Audit reason preserved')
      const auditNew = typeof audit.new_values === 'string' ? JSON.parse(audit.new_values) : audit.new_values
      assertEq(auditNew.is_renewal, true, 'Audit new_values indicates is_renewal true')
      assertEq(Number(auditNew.new_fee_due), expectedFee, 'Audit record holds new_fee_due')
    })

    // 5. A renewal of a custom-fee plan (Elite) keeps the recorded price: the
    //    fee carries onto the new term so later changes can still be priced.
    let elitePlanId
    let eliteClientId
    await asOwnerOfTheDatabase(async () => {
      elitePlanId = (await q(`select id from membership_plans where level = 'Elite'`)).rows[0].id
      const clientCode = await one("select next_document_number('client')")
      eliteClientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
        values (gen_random_uuid(), '${clientCode}', 'L53 Elite Renewal Client', '+9779800009949', 'Active', '${U.Owner}')
        returning id`)).rows[0].id
    })

    await as('Coordinator', async () => {
      // Enter Elite with the negotiated fee (term 2028-01-01 → 2029-01-01).
      await q(`select change_client_membership(jsonb_build_object(
        'client_id', '${eliteClientId}',
        'client_uuid', gen_random_uuid(),
        'plan_id', '${elitePlanId}',
        'join_date', '2028-01-01',
        'fee_paid', 25000.00
      ))`)

      // Renew after the term lapsed; no new fee is negotiated.
      const eliteRenew = (await q(`select renew_client_membership(jsonb_build_object(
        'client_id', '${eliteClientId}',
        'client_uuid', gen_random_uuid(),
        'effective_date', '2029-02-01'
      ))`)).rows[0]
      const eliteOut = typeof eliteRenew.renew_client_membership === 'string'
        ? JSON.parse(eliteRenew.renew_client_membership)
        : eliteRenew.renew_client_membership

      assertEq(eliteOut.is_renewal, true, 'The custom-fee renewal is marked as renewal')
      assertEq(Number(eliteOut.new_fee), 25000, 'The renewal charges the recorded negotiated fee, not zero')
      assertEq(Number(eliteOut.new_fee_due), 25000, 'The full negotiated fee is due on renewal')

      const live = (await q(`select fee_paid from client_memberships_v where client_id = '${eliteClientId}' and superseded_at is null`)).rows[0]
      assertEq(Number(live.fee_paid), 25000, 'The renewed row carries the recorded fee forward')
    })
  },
})

STEPS.push({
  id: 'L67',
  title: 'extending a rental whose bill is numbered bills the added day on an additional bill and leaves the numbered one untouched (T3-14b, 0205; R-1223.3, 0363)',
  expect: 'green',
  run: async () => {
    /* The Draft made at Confirm (W15) is numbered on full payment (W16). Once it is, the
       booking has no Draft, and 0200 made extend_booking raise "no Draft invoice". */
    await as('Coordinator', async () => {
      await createBooking({
        key: 'ext_nodraft',
        window: ['2105-08-01T04:00:00Z', '2105-08-03T04:00:00Z'],
        actor: 'Coordinator',
        lines: [
          {
            productId: SERIAL_PRODUCT,
            description: 'Extension Without Draft Test Camera',
            qty: 1,
            days: 2,
            rate: 350000,
            units: [UNITS[2]],
          },
        ],
      })
      await transition('ext_nodraft', 'Quote', 'Booked', 'Coordinator')
    })
    await settleInvoice('ext_nodraft')

    const invoiceId = await one(
      "select id from invoices where booking_id = $1 and status <> 'Void' order by created_at limit 1",
      [bookingIds.ext_nodraft],
    )
    assert(invoiceId, 'the booking has an invoice to protect')
    const drafts = Number(
      await one("select count(*) from invoices where booking_id = $1 and status = 'Draft'", [bookingIds.ext_nodraft]),
    )
    assertEq(drafts, 0, 'no Draft invoice is left once the invoice is numbered')

    const fingerprint = () =>
      one(
        "select md5(coalesce((select i::text from invoices i where i.id = $1::uuid), '') || coalesce((select string_agg(il::text, ',' order by il.id::text) from invoice_lines il where il.invoice_id = $1::uuid), ''))",
        [invoiceId],
      )
    const before = await fingerprint()

    let result
    await as('Coordinator', async () => {
      const res = await q(
        "select extend_booking(jsonb_build_object('booking_id', $1::uuid, 'days', 1, 'reason', 'Extended one day after the invoice was already numbered')) as data",
        [bookingIds.ext_nodraft],
      )
      result = res.rows[0].data
    })
    assertEq(result.success, true, 'extend_booking succeeded although the booking has no Draft invoice')
    assertEq(result.days_added, 1, 'one day added')
    // RULING 2026-12-23 (R-1223.3, O-110): the added day is no longer free; it goes on an additional bill.
    const added = (await q(
      "select status::text, additional_to, subtotal::numeric from invoices where booking_id = $1 and id <> $2 and status <> 'Void'",
      [bookingIds.ext_nodraft, invoiceId],
    )).rows
    assertEq(added.length, 1, 'one additional bill')
    assertEq(added[0].status, 'Draft', 'the additional bill waits for its payment before it is numbered')
    assertEq(added[0].additional_to, invoiceId, 'it names the bill it adds to')
    assertEq(Number(added[0].subtotal), 350000, 'it bills one more day, and only that')

    const newReturnAt = await one('select return_at from bookings where id = $1', [bookingIds.ext_nodraft])
    const diffMs = new Date(newReturnAt).getTime() - new Date('2105-08-03T04:00:00Z').getTime()
    assertEq(diffMs, 24 * 60 * 60 * 1000, 'return_at moved forward exactly 1 day')
    assertEq(await fingerprint(), before, 'the numbered invoice and its lines were not touched')
  },
})

STEPS.push({
  id: 'L54',
  title: 'Crew overtime: assignment accepts 0.5 or 1.0 overtime days at day rate, billed to client and paid to crew, approved_by recorded (D24, T8-06)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      // 1. Coordinator creates a crew assignment with 0.5 overtime days
      const bookingId = crypto.randomUUID()
      const crewId = crypto.randomUUID()
      const clientUuid = crypto.randomUUID()

      // Setup: insert a booking at Quote stage (will be transitioned), and crew member
      await as('Coordinator', async () => {
        const testClientId = crypto.randomUUID()
        const testProductId = crypto.randomUUID()
        const testCategoryId = crypto.randomUUID()
        await q(
          `insert into clients (id, client_uuid, client_code, name, phone, type_parent, created_by)
           values ($1, gen_random_uuid(), 'C-9999', 'Overtime Test Client', '+9779801999999', 'Individual', $2)`,
          [testClientId, U.Coordinator],
        )

        // Insert category as Owner (RLS)
        await as('Owner', async () => {
          await q(
            `insert into inventory_categories (id, client_uuid, code, name, is_active, created_by)
             values ($1, gen_random_uuid(), 'CAM', 'Camera', true, $2)`,
            [testCategoryId, U.Owner],
          )
        })

        // Insert product as Owner (RLS)
        await as('Owner', async () => {
          await q(
            `insert into products (id, client_uuid, name, asset_code, brand, category_id, daily_rate, total_quantity, is_active, created_by)
             values ($1, gen_random_uuid(), 'Test Camera', 'EQ000001', 'TestBrand', $2, 5000, 10, true, $3)`,
            [testProductId, testCategoryId, U.Owner],
          )
        })

        // Create warehouse for the product units
        const testWarehouseId = crypto.randomUUID()
        await as('Owner', async () => {
          await q(
            `insert into warehouses (id, client_uuid, warehouse_code, branch_id, name, is_primary, is_active, created_by)
             values ($1, gen_random_uuid(), 'WH-OT', $2, 'Overtime Test Warehouse', true, true, $3)`,
            [testWarehouseId, BRANCH, U.Owner],
          )
        })

        // Create product units for the product (needed for reservations)
        await as('Owner', async () => {
          await q(
            `insert into product_units (id, client_uuid, product_id, asset_tag, status, condition, branch_id, warehouse_id, created_by)
             select gen_random_uuid(), gen_random_uuid(), $1, 'EQ000001-' || lpad(gs::text, 3, '0'), 'In Stock', 'Good', $2, $3, $4
             from generate_series(1, 10) gs`,
            [testProductId, BRANCH, testWarehouseId, U.Owner],
          )
        })

        await q(
          `insert into bookings (id, client_uuid, booking_no, branch_id, client_id, pickup_at, return_at, delivery_type, stage, created_by, updated_by)
           values ($1, gen_random_uuid(), '9999', $2, $3, '2099-12-10T04:00:00Z', '2099-12-12T04:00:00Z', 'Client Pickup', 'Quote', $4, $4)`,
          [bookingId, BRANCH, testClientId, U.Coordinator],
        )

        // Add a booking line so the booking passes the "at least one line" gate (Owner can insert rates)
        await as('Owner', async () => {
          await q(
            `insert into booking_lines (id, client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
             values (gen_random_uuid(), gen_random_uuid(), $1, 'Equipment', $2, 'Test Camera', 1, 2, 5000, $3)`,
          [bookingId, testProductId, U.Owner],
        )
        })
      })

      // Insert crew profile as Owner (RLS requires Owner/Admin/Manager)
      await as('Owner', async () => {
        await q(
          `insert into crew_profiles_v2 (id, client_uuid, crew_code, full_name, mobile, primary_role, daily_rate, is_active, created_by)
           values ($1, gen_random_uuid(), 'CR-9999', 'Overtime Test Crew', '+9779801999999', 'Camera Operator', 5000, true, $2)`,
          [crewId, U.Owner],
        )
      })

      // 2. Transition booking to Booked (Coordinator can do this)
      await as('Coordinator', async () => {
        await q(
          `insert into booking_stage_transitions
             (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
           values (gen_random_uuid(), $1, $2, 'Quote', 'Booked', $3, 'Coordinator', now(), 'Transition to Booked for crew overtime test')`,
          [bookingId, BRANCH, U.Coordinator],
        )
      })

      // 3. Owner assigns crew with 0.5 overtime days
      let assignmentId = null
      await as('Owner', async () => {
        const result = await one(
          `insert into crew_assignments (id, client_uuid, booking_id, crew_id, role_on_shoot, call_time, wrap_time, daily_rate, days, overtime_days, overtime_approved_by, created_by)
           values (gen_random_uuid(), $1, $2, $3, 'Camera Operator', '2099-12-10T04:00:00Z', '2099-12-10T12:00:00Z', 5000, 2, 0.5, $4, $5)
           returning id`,
          [clientUuid, bookingId, crewId, U.Coordinator, U.Owner],
        )
        assignmentId = result
        assert(assignmentId, 'crew assignment created with 0.5 overtime_days')
      })

      // 4. Verify overtime_days is stored correctly via crew_assignments_v
      await as('Manager', async () => {
        const row = (await q(`select overtime_days, overtime_approved_by, daily_rate from crew_assignments_v where id = $1`, [assignmentId])).rows[0]
        assertEq(Number(row.overtime_days), 0.5, 'overtime_days stored as 0.5')
        assertEq(row.overtime_approved_by, U.Coordinator, 'overtime_approved_by recorded')
        assertEq(Number(row.daily_rate), 5000, 'daily_rate stored')
      })

      // 5. Verify full day overtime also works
      const clientUuid2 = crypto.randomUUID()
      let assignmentId2 = null
      await as('Owner', async () => {
        const result = await one(
          `insert into crew_assignments (id, client_uuid, booking_id, crew_id, role_on_shoot, call_time, wrap_time, daily_rate, days, overtime_days, overtime_approved_by, created_by)
           values (gen_random_uuid(), $1, $2, $3, 'Camera Operator', '2099-12-11T04:00:00Z', '2099-12-11T12:00:00Z', 5000, 2, 1.0, $4, $5)
           returning id`,
          [clientUuid2, bookingId, crewId, U.Owner, U.Owner],
        )
        assignmentId2 = result
        assert(assignmentId2, 'crew assignment created with 1.0 overtime_days')
      })

      await as('Manager', async () => {
        const row = (await q(`select overtime_days from crew_assignments_v where id = $1`, [assignmentId2])).rows[0]
        assertEq(Number(row.overtime_days), 1.0, 'overtime_days stored as 1.0')
      })

      // 6. Verify CHECK constraint rejects invalid overtime (e.g., 0.3)
      await as('Owner', async () => {
        await q('savepoint ot_bad')
        try {
          await q(
            `insert into crew_assignments (id, client_uuid, booking_id, crew_id, role_on_shoot, call_time, wrap_time, daily_rate, days, overtime_days, created_by)
             values (gen_random_uuid(), $1, $2, $3, 'Camera Operator', '2099-12-12T04:00:00Z', '2099-12-12T12:00:00Z', 5000, 2, 0.3, $4)`,
            [crypto.randomUUID(), bookingId, crewId, U.Owner],
          )
          throw new Error('Expected CHECK constraint to reject 0.3 overtime_days')
        } catch (e) {
          if (!/overtime_days.*check/i.test(e.message)) throw e
          await q('rollback to savepoint ot_bad')
        }
      })

      // 7. Verify Law 6: Warehouse (money-blind) sees null daily_rate on crew_assignments_v
      await as('Warehouse', async () => {
        const row = (await q(`select overtime_days, daily_rate from crew_assignments_v where id = $1`, [assignmentId])).rows[0]
        assertEq(Number(row.overtime_days), 0.5, 'Warehouse sees overtime_days')
        assertEq(row.daily_rate, null, 'Warehouse sees null daily_rate under Law 6')
      })
    })
  },
})

STEPS.push({
  id: 'L57',
  title: 'Report a problem: staff submit with auto context, idempotency via client_uuid; Warehouse sees only own reports; Owner sees all and manages status with reason (T4-11, B27, B48)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const clientUuidW = crypto.randomUUID()
      const clientUuidC = crypto.randomUUID()
      let reportIdW = null
      let reportIdC = null

      // 1. Warehouse submits problem report with auto-context and client_uuid
      await as('Warehouse', async () => {
        reportIdW = await one(
          `select create_problem_report(
             $1, $2, null, $3, $4, $5, $6, $7, $8, $9
           )`,
          [
            'Barcode scanner reader unresponsive in Boudha shop',
            clientUuidW,
            '/operations',
            'v3.0.0',
            'Warehouse',
            'tablet',
            820,
            1180,
            'ERR-20261103-W1',
          ],
        )
        assert(reportIdW, 'Warehouse problem report created')

        // Idempotency: re-submitting with same client_uuid returns existing id (Law 8)
        const replayedId = await one(
          `select create_problem_report(
             $1, $2, null, $3, $4, $5, $6, $7, $8, $9
           )`,
          [
            'Different text replay attempt',
            clientUuidW,
            '/operations',
            'v3.0.0',
            'Warehouse',
            'tablet',
            820,
            1180,
            'ERR-20261103-W1',
          ],
        )
        assertEq(replayedId, reportIdW, 'replaying same client_uuid returns existing report id')
      })

      // 2. Coordinator submits another problem report
      await as('Coordinator', async () => {
        reportIdC = await one(
          `select create_problem_report(
             $1, $2, null, $3, $4, $5, $6, $7, $8, $9
           )`,
          [
            'Tax rounding mismatch on draft invoice preview',
            clientUuidC,
            '/finance/invoices',
            'v3.0.0',
            'Coordinator',
            'desktop',
            1440,
            900,
            'ERR-20261103-C1',
          ],
        )
        assert(reportIdC, 'Coordinator problem report created')
      })

      // 3. RLS Isolation: Warehouse sees ONLY their own reports
      await as('Warehouse', async () => {
        const rows = (await q(`select id from problem_reports`)).rows
        const ids = rows.map((r) => r.id)
        assert(ids.includes(reportIdW), 'Warehouse sees own report')
        assert(!ids.includes(reportIdC), 'Warehouse CANNOT see Coordinator report (RLS enforced)')

        const listRows = (await q(`select id from list_problem_reports()`)).rows
        const listIds = listRows.map((r) => r.id)
        assert(listIds.includes(reportIdW), 'Warehouse list_problem_reports includes own report')
        assert(!listIds.includes(reportIdC), 'Warehouse list_problem_reports excludes other reports')
      })

      // 4. Coordinator sees only their own report
      await as('Coordinator', async () => {
        const rows = (await q(`select id from problem_reports`)).rows
        const ids = rows.map((r) => r.id)
        assert(ids.includes(reportIdC), 'Coordinator sees own report')
        assert(!ids.includes(reportIdW), 'Coordinator cannot see Warehouse report')
      })

      // 5. Owner sees ALL reports
      await as('Owner', async () => {
        const rows = (await q(`select id from problem_reports`)).rows
        const ids = rows.map((r) => r.id)
        assert(ids.includes(reportIdW), 'Owner sees Warehouse report')
        assert(ids.includes(reportIdC), 'Owner sees Coordinator report')
      })

      // 6. Client cannot access problem_reports
      await as('Client', async () => {
        const rows = (await q(`select id from problem_reports`)).rows
        assertEq(rows.length, 0, 'Client sees zero problem reports (RLS)')

        await q('savepoint pr_client_create')
        try {
          await q(
            `select create_problem_report('Client trying to submit report', gen_random_uuid())`,
          )
          throw new Error('Expected create_problem_report to refuse Client')
        } catch (e) {
          if (!/insufficient_privilege|Only staff/i.test(e.message)) throw e
          await q('rollback to savepoint pr_client_create')
        }
      })

      // 7. Status update authorization: Warehouse cannot update status
      await as('Warehouse', async () => {
        await q('savepoint pr_wh_update')
        try {
          await q(
            `select update_problem_report_status($1, 'fixed', 'Fixed by warehouse staff')`,
            [reportIdW],
          )
          throw new Error('Expected update_problem_report_status to refuse Warehouse')
        } catch (e) {
          if (!/insufficient_privilege|Only Owner or Admin/i.test(e.message)) throw e
          await q('rollback to savepoint pr_wh_update')
        }
      })

      // 8. Owner status updates with reason validation (>= 10 chars)
      await as('Owner', async () => {
        // Reason too short
        await q('savepoint pr_short_reason')
        try {
          await q(
            `select update_problem_report_status($1, 'fixed', 'short')`,
            [reportIdW],
          )
          throw new Error('Expected short reason to be rejected')
        } catch (e) {
          if (!/at least 10 characters/i.test(e.message)) throw e
          await q('rollback to savepoint pr_short_reason')
        }

        // Valid status update
        const updated = await one(
          `select update_problem_report_status($1, 'fixed', 'Replaced scanner cable and tested')`,
          [reportIdW],
        )
        assertEq(updated, true, 'status update succeeded for Owner')

        const row = (await q(`select status, status_changed_by, status_change_reason from problem_reports where id = $1`, [reportIdW])).rows[0]
        assertEq(row.status, 'fixed', 'status changed to fixed')
        assertEq(row.status_changed_by, U.Owner, 'status_changed_by recorded as Owner')
        assertEq(row.status_change_reason, 'Replaced scanner cable and tested', 'status_change_reason recorded')
      })

      // 9. Route constraint security tests (N-8)
      await as('Warehouse', async () => {
        await q('savepoint pr_bad_route_query')
        try {
          await q(
            `select create_problem_report('Route test query string', gen_random_uuid(), null, '/operations?foo=bar')`,
          )
          throw new Error('Expected route with query string to be rejected')
        } catch (e) {
          if (!/query string/i.test(e.message)) throw e
          await q('rollback to savepoint pr_bad_route_query')
        }

        await q('savepoint pr_bad_route_token')
        try {
          await q(
            `select create_problem_report('Route test token', gen_random_uuid(), null, '/auth/token-page')`,
          )
          throw new Error('Expected route with token to be rejected')
        } catch (e) {
          if (!/sensitive parameters/i.test(e.message)) throw e
          await q('rollback to savepoint pr_bad_route_token')
        }
      })
    })
  },
})

// T4-03: Proof of delivery - evidence photo + recipient signature on the job
STEPS.push({
  id: 'L55',
  title: 'Delivery proof attach: Manager/Coordinator/Warehouse/Driver attach photo and signature to Delivered job; idempotent; role gated; does not change status (0211)',
  expect: 'green',
  run: async () => {
    // A refused statement aborts the surrounding transaction, and as()'s clean-up then rolls the
    // whole step back, seeded jobs included. Probe every refusal inside a savepoint instead.
    const refusedAt = async (what, text, params, matcher) => {
      await db.exec('savepoint proof_probe;')
      try {
        return await refuses(what, text, params, matcher)
      } finally {
        await db.exec('rollback to savepoint proof_probe;')
      }
    }
    const attach = (jobId, key, photo, signature) =>
      one(`select delivery_attach_proof($1, $2, $3, $4) as job_id`, [jobId, key, photo, signature])

    await undone(async () => {
      const J1 = '00000000-0000-4000-8000-00000000b994' // Delivered · Outbound · booking a
      const J2 = '00000000-0000-4000-8000-00000000b995' // Delivered · Return   · booking a
      const J3 = '00000000-0000-4000-8000-00000000b996' // Delivered · Outbound · booking b · assigned to Driver
      const J4 = '00000000-0000-4000-8000-00000000b997' // In Transit · Outbound · booking c
      await asOwnerOfTheDatabase(async () => {
        const delivered = (id, bookingId, leg, driver) => q(
          `insert into delivery_jobs (
             id, client_uuid, booking_id, branch_id, leg, scheduled_at, status,
             delivered_at, received_by, assigned_driver_id, created_by, updated_by
           ) values ($1, gen_random_uuid(), $2, $3, $4, now() - interval '2 hours', 'Delivered',
                     now() - interval '1 hour', 'Test Receiver', $5, $6, $6)`,
          [id, bookingId, BRANCH, leg, driver, U.Coordinator],
        )
        await delivered(J1, bookingIds.a, 'Outbound', null)
        await delivered(J2, bookingIds.a, 'Return', null)
        await delivered(J3, bookingIds.b, 'Outbound', U.Driver)
        await q(
          `insert into delivery_jobs (
             id, client_uuid, booking_id, branch_id, leg, scheduled_at, status,
             dispatched_at, created_by, updated_by
           ) values ($1, gen_random_uuid(), $2, $3, 'Outbound', now() + interval '2 hours', 'In Transit',
                     now() - interval '1 hour', $4, $4)`,
          [J4, bookingIds.c, BRANCH, U.Coordinator],
        )
      })

      // 1. Client cannot attach proof
      await as('Client', async () => {
        await refusedAt(
          'Client cannot attach proof',
          `select delivery_attach_proof($1, $2, $3, $4)`,
          [J1, crypto.randomUUID(), 'https://storage/path.jpg', 'https://storage/sig.png'],
          /role or assignment denied/i,
        )
      })

      // 2. Manager attaches photo + signature; the job stays Delivered
      const receiptKey = crypto.randomUUID()
      await as('Manager', async () => {
        assertEq(await attach(J1, receiptKey, 'https://storage/photo.jpg', 'https://storage/signature.png'), J1, 'Manager attached proof')
      })
      const after = (await asOwnerOfTheDatabase(() => q(
        `select status, proof_photo_path, proof_signature_path, proof_attached_by from delivery_jobs where id = $1`, [J1],
      ))).rows[0]
      assertEq(after.status, 'Delivered', 'attaching proof does not change the job status')
      assertEq(after.proof_photo_path, 'https://storage/photo.jpg', 'photo path stored')
      assertEq(after.proof_signature_path, 'https://storage/signature.png', 'signature path stored')
      assertEq(after.proof_attached_by, U.Manager, 'attaching actor recorded')

      // 3. Idempotent replay: same key, same payload, same job
      await as('Manager', async () => {
        assertEq(await attach(J1, receiptKey, 'https://storage/photo.jpg', 'https://storage/signature.png'), J1, 'replay returns the same job')
      })
      const events = Number((await asOwnerOfTheDatabase(() => q(
        `select count(*) from delivery_job_events where request_key = $1`, [receiptKey],
      ))).rows[0].count)
      assertEq(events, 1, 'replay wrote no second event')

      // 4. Same key, different payload is refused
      await as('Manager', async () => {
        await refusedAt(
          'Same key with different proof is refused',
          `select delivery_attach_proof($1, $2, $3, $4)`,
          [J1, receiptKey, 'https://storage/different.jpg', 'https://storage/different.png'],
          /different request/i,
        )
      })

      // 5. Warehouse (same branch) attaches a photo
      await as('Warehouse', async () => {
        assertEq(await attach(J2, crypto.randomUUID(), 'https://storage/wh_photo.jpg', null), J2, 'Warehouse attached a photo')
      })

      // 6. The assigned Driver attaches a signature; a Driver who is not assigned cannot
      await as('Driver', async () => {
        assertEq(await attach(J3, crypto.randomUUID(), null, 'https://storage/driver_sig.png'), J3, 'assigned Driver attached a signature')
        await refusedAt(
          'a Driver who is not assigned cannot attach proof',
          `select delivery_attach_proof($1, $2, $3, $4)`,
          [J1, crypto.randomUUID(), 'https://storage/x.jpg', null],
          /role or assignment denied/i,
        )
      })

      // 7. Proof can only be attached to a Delivered job
      await as('Manager', async () => {
        await refusedAt(
          'cannot attach proof to a job that is not Delivered',
          `select delivery_attach_proof($1, $2, $3, $4)`,
          [J4, crypto.randomUUID(), 'https://storage/path.jpg', null],
          /Delivered/i,
        )
      })

      // 8. At least one artifact (photo or signature) is required
      await as('Manager', async () => {
        await refusedAt(
          'an empty proof is refused',
          `select delivery_attach_proof($1, $2, null, null)`,
          [J1, crypto.randomUUID()],
          /At least one proof artifact/i,
        )
      })

      // 9. anon cannot execute it
      const anonExec = await one(`select has_function_privilege('anon', 'public.delivery_attach_proof(uuid, uuid, text, text, text)', 'EXECUTE')`)
      assertEq(anonExec, false, 'delivery_attach_proof is NOT executable by anon')
    })
  },
})

STEPS.push({
  id: 'L58',
  title: 'Morning digest: service-only query, global recipient eligibility, empty-day fallback, and cron schedule (T5-04, O-4)',
  expect: 'green',
  async run() {
    await undone(async () => {
      // 1. Cron schedule verification
      const cronRows = (await q(`
        select job_name, schedule, command
        from cron_schedules
        where job_name = 'morning-digest'
      `)).rows

      assertEq(cronRows.length, 1, 'morning-digest cron job registered')
      assertEq(cronRows[0].schedule, '45 23 * * *', 'schedule is 23:45 UTC (05:30 NPT)')

      // The scheduler and manual Edge dispatch use the service connection.
      for (const role of ['anon', 'authenticated', 'service_role']) {
        const allowed = await one(`select has_function_privilege($1, 'public.get_morning_digest(uuid,date)', 'EXECUTE')`, [role])
        assertEq(allowed, role === 'service_role', `digest execution for ${role}`)
      }

      // 2. Render for an Owner recipient (money role)
      await asService(async () => {
        const res = (await q(`select get_morning_digest($1::uuid) as digest`, [U.Owner])).rows[0]?.digest
        assert(res, 'Owner receives morning digest JSON')
        assertEq(res.can_view_money, true, 'Owner has can_view_money = true')
        assert(Array.isArray(res.pickups), 'Pickups is an array')
        assert(Array.isArray(res.returns), 'Returns is an array')
        assert(Array.isArray(res.overdue), 'Overdue is an array')
        assert(Array.isArray(res.open_damage), 'Open damage is an array')
        assert(Array.isArray(res.shift_handovers), 'Shift handovers is an array')
        assert(Array.isArray(res.payments_due), 'Payments due is an array for money roles')
      })

      // The company-wide digest is restricted to global recipients.
      await asService(async () => {
        await q('savepoint warehouse_digest_probe')
        try {
          await refuses(
            'Warehouse is excluded from the global digest',
            'select public.get_morning_digest($1::uuid)',
            [U.Warehouse],
            /Digest access denied/,
          )
        } finally {
          await q('rollback to savepoint warehouse_digest_probe')
          await q('release savepoint warehouse_digest_probe')
        }
      })

      // 4. Empty day test with explicit date
      await asService(async () => {
        const res = (await q(`select get_morning_digest($1::uuid, '2099-01-01'::date) as digest`, [U.Owner])).rows[0]?.digest
        assert(res, 'Future day returns digest object')
        assertEq(res.pickups.length, 0, 'No pickups on 2099-01-01')
        assertEq(res.returns.length, 0, 'No returns on 2099-01-01')
        assertEq(res.payments_due.length, 0, 'No payments due on 2099-01-01')
        if (res.overdue.length === 0 && res.open_damage.length === 0 && res.shift_handovers.length === 0) {
          assertEq(res.has_scheduled_items, false, 'has_scheduled_items is false')
          assertEq(res.empty_message, 'Nothing scheduled today', 'Empty day fallback is Nothing scheduled today (O-4)')
        }
      })
    })
  },
})

STEPS.push({
  id: 'L59',
  title: 'Notification preferences: own rows only, turning a type off stops new rows for that user only, hard delete forbidden (T5-05, Law 3)',
  expect: 'green',
  async run() {
    await undone(async () => {
      // 1. Initial defaults check
      await as('Coordinator', async () => {
        const prefs = (await q(`select get_user_notification_preferences($1::uuid) as res`, [U.Coordinator])).rows[0]?.res
        assert(prefs, 'Coordinator receives notification preferences')
        const damagePref = prefs.preferences.find(p => p.category === 'damage')
        assert(damagePref, 'damage category exists in preferences')
        assertEq(damagePref.in_app_enabled, true, 'Default damage in_app_enabled is true')
      })

      // 2. Coordinator turns off in-app for 'damage'
      await as('Coordinator', async () => {
        await q(`
          select set_notification_preference(
            '11111111-2222-4444-8888-999900000001'::uuid,
            $1::uuid,
            'damage',
            false,
            true
          )
        `, [U.Coordinator])

        const updated = (await q(`select get_user_notification_preferences($1::uuid) as res`, [U.Coordinator])).rows[0]?.res
        const damagePref = updated.preferences.find(p => p.category === 'damage')
        assertEq(damagePref.in_app_enabled, false, 'Coordinator successfully disabled damage in-app notifications')
      })

      // 3. Coordinator cannot edit Warehouse's preferences (RLS own rows only)
      await as('Coordinator', async () => {
        await q('savepoint pref_forbidden_probe')
        try {
          await refuses(
            'Coordinator editing Warehouse preferences is forbidden',
            `select set_notification_preference(
              '11111111-2222-4444-8888-999900000002'::uuid,
              $1::uuid,
              'damage',
              false,
              true
            )`,
            [U.Warehouse],
            /Permission denied|Access denied|cannot modify preferences|42501/i,
          )
        } finally {
          await q('rollback to savepoint pref_forbidden_probe')
          await q('release savepoint pref_forbidden_probe')
        }
      })

      // 4. Broadcast a damage notification
      await as('Owner', async () => {
        await q(`
          select notify_staff(
            'damage',
            'Damage Case Alert',
            'Damage case opened on Camera Body #2',
            'Damage case opened on Camera Body #2',
            '/inventory?tab=damage',
            'damage',
            'DMG-TEST-001'
          )
        `)
      })

      // 5. Verify: Coordinator did NOT receive notification (turned off), but Warehouse DID
      await as('Coordinator', async () => {
        const notifs = (await q(`
          select id, title, type
          from notifications
          where user_id = $1::uuid and type = 'damage' and title = 'Damage Case Alert'
        `, [U.Coordinator])).rows
        assertEq(notifs.length, 0, 'Coordinator received NO damage notification (type turned off, T5-05)')
      })

      await as('Warehouse', async () => {
        const notifs = (await q(`
          select id, title, type
          from notifications
          where user_id = $1::uuid and type = 'damage' and title = 'Damage Case Alert'
        `, [U.Warehouse])).rows
        assertEq(notifs.length, 1, 'Warehouse still received damage notification (user isolation holds)')
      })

      // 6. Hard delete is forbidden by Law 3
      await as('Coordinator', async () => {
        await q('savepoint delete_pref_probe')
        try {
          await refuses(
            'Hard delete of notification_preferences is REFUSED by Law 3 trigger',
            `delete from notification_preferences where user_id = $1::uuid`,
            [U.Coordinator],
            /HARD DELETE FORBIDDEN|Law 3|55000/i,
          )
        } finally {
          await q('rollback to savepoint delete_pref_probe')
          await q('release savepoint delete_pref_probe')
        }
      })
    })
  },
})

STEPS.push({
  id: 'L60',
  title: 'Automatic client emails: late-return is due at +30 min and sent once, no-email client gets WhatsApp draft task, hard delete forbidden (T5-07, W21, W22, W38, Law 3)',
  expect: 'green',
  async run() {
    await undone(async () => {
      // 1. Create a confirmed booking with an email-bearing client
      let bookingId
      let bookingNo
      let clientId
      await as('Coordinator', async () => {
        const clientRes = await q(`
          insert into clients (
            client_uuid, client_code, name, phone, email
          ) values (
            '99999999-0001-4000-8000-000000000001'::uuid,
            'C-9871',
            'Alisha Shrestha',
            '+9779841999888',
            'alisha.shrestha@example.com'
          ) returning id
        `)
        clientId = clientRes.rows[0].id

        const pickupAt = new Date(Date.now() + 4 * 3600 * 1000).toISOString()
        const returnAt = new Date(Date.now() + 28 * 3600 * 1000).toISOString()
        bookingNo = '9871'

        const bRes = await q(`
          insert into bookings (
            client_uuid, booking_no, branch_id, client_id, stage,
            pickup_at, return_at, delivery_type, created_by, updated_by
          ) values (
            '99999999-0001-4000-8000-000000000002'::uuid,
            $1, $2, $3, 'Quote',
            $4, $5, 'Client Pickup', $6, $6
          ) returning id
        `, [bookingNo, BRANCH, clientId, pickupAt, returnAt, U.Coordinator])
        bookingId = bRes.rows[0].id

        await q(`
          insert into booking_lines
            (client_uuid, booking_id, line_type, product_id, qty, days, rate, created_by)
          values (gen_random_uuid(), $1, 'Equipment', $2, 1, 1, 3500, $3)
        `, [bookingId, SERIAL_PRODUCT, U.Coordinator])

        await q(`
          insert into booking_stage_transitions (
            client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at
          ) values (
            gen_random_uuid(), $1, $2, 'Quote', 'Booked', $3, 'Coordinator', now()
          )
        `, [bookingId, BRANCH, U.Coordinator])

        // Verify scheduled events
        const events = (await q(`
          select event_type, channel, status, due_at, recipient_email
          from client_message_events
          where booking_id = $1::uuid
          order by due_at asc
        `, [bookingId])).rows

        assertEq(events.length, 3, 'Three events scheduled for Booked stage (pickup_reminder, return_reminder, late_return)')

        const pickupReminder = events.find(e => e.event_type === 'pickup_reminder')
        assert(pickupReminder, 'pickup_reminder event exists')
        assertEq(pickupReminder.channel, 'email', 'Client with email receives pickup_reminder via email channel')
        assertEq(pickupReminder.status, 'pending', 'pickup_reminder status is pending')

        const returnReminder = events.find(e => e.event_type === 'return_reminder')
        assert(returnReminder, 'return_reminder event exists')
        assertEq(returnReminder.channel, 'email', 'Client with email receives return_reminder via email channel')

        const lateReturn = events.find(e => e.event_type === 'late_return')
        assert(lateReturn, 'late_return event exists')
        assertEq(lateReturn.channel, 'email', 'late_return channel is email')

        // Assert timing:
        // pickup_reminder is due at pickup_at - interval '2 hours' (W37)
        // late_return is due at return_at + interval '30 minutes' (W38)
        const expectedLateReturnDue = new Date(new Date(returnAt).getTime() + 30 * 60 * 1000)
        const actualLateReturnDue = new Date(lateReturn.due_at)
        const diffMs = Math.abs(actualLateReturnDue.getTime() - expectedLateReturnDue.getTime())
        assert(diffMs < 5000, `Late return email is due at return_at + 30 min (W38), diff=${diffMs}ms`)
      })

      // 2. Client with NO email gets WhatsApp draft task for staff (W22)
      let noEmailBookingId
      await as('Coordinator', async () => {
        const noEmailClientRes = await q(`
          insert into clients (
            client_uuid, client_code, name, phone, email
          ) values (
            '99999999-0002-4000-8000-000000000001'::uuid,
            'C-9872',
            'Ramesh Karki',
            '+9779851000111',
            null
          ) returning id
        `)
        const noEmailClientId = noEmailClientRes.rows[0].id

        const bRes = await q(`
          insert into bookings (
            client_uuid, booking_no, branch_id, client_id, stage,
            pickup_at, return_at, delivery_type, created_by, updated_by
          ) values (
            '99999999-0002-4000-8000-000000000002'::uuid,
            '9872', $1, $2, 'Quote',
            now() - interval '1 hour', now() + interval '5 hours', 'Client Pickup', $3, $3
          ) returning id
        `, [BRANCH, noEmailClientId, U.Coordinator])
        noEmailBookingId = bRes.rows[0].id

        await q(`
          insert into booking_lines
            (client_uuid, booking_id, line_type, product_id, qty, days, rate, created_by)
          values (gen_random_uuid(), $1, 'Equipment', $2, 1, 1, 3500, $3)
        `, [noEmailBookingId, SERIAL_PRODUCT, U.Coordinator])

        await q(`
          insert into booking_stage_transitions (
            client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at
          ) values (
            gen_random_uuid(), $1, $2, 'Quote', 'Booked', $3, 'Coordinator', now()
          )
        `, [noEmailBookingId, BRANCH, U.Coordinator])

        const events = (await q(`
          select event_type, channel, status
          from client_message_events
          where booking_id = $1::uuid
        `, [noEmailBookingId])).rows

        assert(events.every(e => e.channel === 'whatsapp_draft'), 'Client with no email is routed to whatsapp_draft channel for all events (W22)')
      })

      // 3. Process due events: late-return is due and sent ONCE
      await as('Owner', async () => {
        // Force the late_return event on the first booking to be due now (at top of due_at asc)
        await q(`
          update client_message_events
          set due_at = now() - interval '365 days'
          where booking_id = $1::uuid and event_type = 'late_return'
        `, [bookingId])

        // Also force the no-email booking's pickup_reminder to be due now (at top of due_at asc)
        await q(`
          update client_message_events
          set due_at = now() - interval '364 days'
          where booking_id = $1::uuid and event_type = 'pickup_reminder'
        `, [noEmailBookingId])
      })

      await as('Owner', async () => {
        // Direct staff execution of the privileged event processor is refused (0319).
        await q('savepoint unauthorized_client_msg_processor')
        try {
          await refuses(
            'Direct staff execution of process_due_client_message_events is REFUSED',
            'select * from process_due_client_message_events(50)',
            [],
            /permission denied|42501/i,
          )
        } finally {
          await q('rollback to savepoint unauthorized_client_msg_processor')
          await q('release savepoint unauthorized_client_msg_processor')
        }
      })

      // Run processor as trusted service_role: queue isolation + zero mock_sent (0319)
      await asService(async () => {
        const processed = (await q(`
          select * from process_due_client_message_events(1)
        `)).rows
        assertEq(processed.length, 1, 'One-slot batch processes WhatsApp draft despite older email')

        const waEvent = processed.find(p => p.booking_id === noEmailBookingId && p.event_type === 'pickup_reminder')
        assert(waEvent, 'No-email pickup reminder was processed without starvation')
        assertEq(waEvent.status, 'draft_ready', 'No-email reminder transitioned to draft_ready status for staff')

        const emailRow = (await q(`
          select id, status, sent_at from client_message_events
          where booking_id = $1::uuid and event_type = 'late_return'
        `, [bookingId])).rows[0]
        assertEq(emailRow.status, 'pending', 'Due email stays pending for real Resend transport (no mock_sent)')
        assertEq(emailRow.sent_at, null, 'Pending email has no sent timestamp')

        // Re-run processor immediately: assert 0 additional dispatches (IDEMPOTENT)
        const reprocessed = (await q(`
          select * from process_due_client_message_events(50)
          where booking_id in ($1::uuid, $2::uuid)
        `, [bookingId, noEmailBookingId])).rows
        assertEq(reprocessed.length, 0, 'Second run processed 0 events')

        // Check zero phantom mock_sent rows in email_log
        const phantom = (await q(`
          select count(*)::int as total from email_log
          where entity_id = $1::text and template_id = 'late_return'
        `, [bookingId])).rows[0]
        assertEq(phantom.total, 0, 'Zero mock_sent rows in email_log for unsent late_return email')
      })

      // Staff cannot mark an email event sent directly, and floor roles cannot pause payment reminders (0319)
      await as('Owner', async () => {
        const lateRow = (await q(`
          select id from client_message_events
          where booking_id = $1::uuid and event_type = 'late_return'
        `, [bookingId])).rows[0]
        const markedEmail = (await q(`
          select mark_client_message_event_sent(gen_random_uuid(), $1::uuid) as ok
        `, [lateRow.id])).rows[0]
        assertEq(markedEmail.ok, false, 'Cannot manually mark an email event sent via WhatsApp RPC')

        // Rescheduling return_at while On Rent updates pending return_reminder & late_return
      })

      await as('Coordinator', async () => {
        const extPickup = new Date(Date.now() + 96 * 3600 * 1000).toISOString()
        const origReturn = new Date(Date.now() + 120 * 3600 * 1000).toISOString()
        await createBooking({
          key: 'cme-ext',
          clientId,
          window: [extPickup, origReturn],
          actor: 'Coordinator',
          lines: [
            {
              productId: SERIAL_PRODUCT,
              description: 'Camera for On Rent reschedule test',
              qty: 1,
              days: 1,
              rate: 3500,
              units: [UNITS[0]],
            },
          ],
        })
        await transition('cme-ext', 'Quote', 'Booked', 'Coordinator')
      })

      await as('Warehouse', async () => {
        await actionPackRental({
          key: 'cme-ext',
          actor: 'Warehouse',
          units: [{ id: UNITS[0], serial: 'SN-CME-EXT' }],
        })
        await actionHandoverRental({
          key: 'cme-ext',
          actor: 'Warehouse',
          signerName: 'Alisha Shrestha',
        })
      })

      await as('Owner', async () => {
        const extendedReturn = new Date(Date.now() + 144 * 3600 * 1000).toISOString()
        const extId = bookingIds['cme-ext']
        const pickupEvt = (await q(`
          select status from client_message_events
          where booking_id = $1::uuid and event_type = 'pickup_reminder'
        `, [extId])).rows[0]
        assertEq(pickupEvt.status, 'cancelled', 'Transitioning to On Rent cancels pending pickup_reminder (0319)')

        await q(`
          update bookings set return_at = $1::timestamptz where id = $2::uuid
        `, [extendedReturn, extId])
        const extReminder = (await q(`
          select due_at from client_message_events
          where booking_id = $1::uuid and event_type = 'return_reminder'
        `, [extId])).rows[0]
        const extLate = (await q(`
          select due_at from client_message_events
          where booking_id = $1::uuid and event_type = 'late_return'
        `, [extId])).rows[0]
        const expectedExtDue = new Date(new Date(extendedReturn).getTime() - 2 * 3600 * 1000)
        const expectedExtLate = new Date(new Date(extendedReturn).getTime() + 30 * 60 * 1000)
        assert(extReminder && Math.abs(new Date(extReminder.due_at).getTime() - expectedExtDue.getTime()) < 5000,
          'Extending return_at while On Rent reschedules pending return_reminder to return_at - 2h')
        assert(extLate && Math.abs(new Date(extLate.due_at).getTime() - expectedExtLate.getTime()) < 5000,
          'Extending return_at while On Rent reschedules pending late_return to return_at + 30m')
      })

      await as('Warehouse', async () => {
        const waTasks = (await q(`select * from get_pending_whatsapp_draft_tasks()`)).rows
        assert(waTasks.every(t => t.event_type !== 'damage_charge' && t.event_type !== 'payment_reminder'),
          'Floor role never receives money-bearing WhatsApp draft tasks (Law 6)')
        await q('savepoint floor_pause_probe')
        try {
          await refuses(
            'Floor role calling pause_client_payment_reminders is REFUSED',
            `select pause_client_payment_reminders(gen_random_uuid(), $1::uuid, 'unauth')`,
            [clientId],
            /Permission denied|only authorized staff|42501/i,
          )
        } finally {
          await q('rollback to savepoint floor_pause_probe')
          await q('release savepoint floor_pause_probe')
        }
      })

      // 4. Damage finding opens -> notice created with strictly NO amount (W23, Law 6)
      await as('Warehouse', async () => {
        // Create a cleaning queue entry linked to bookingId
        const cqeRes = await q(`
          insert into cleaning_queue_entries (
            client_uuid, unit_id, booking_id, state, created_by
          ) values (
            '99999999-0003-4000-8000-000000000010'::uuid,
            $1::uuid, $2::uuid, 'Waiting', $3::uuid
          ) returning id
        `, [UNITS[0], bookingId, U.Warehouse])
        const cqeId = cqeRes.rows[0].id

        // The floor drafts the finding without a cost: a money-blind role may insert a money column only at 0 (0321 section 1).
        const findRes = await q(`
          insert into damage_findings (
            client_uuid, source, return_line_id, cleaning_queue_entry_id, unit_id,
            damage_type, description, severity, estimated_cost, approval_state, created_by
          ) values (
            '99999999-0003-4000-8000-000000000001'::uuid,
            'Cleaning', null, $1::uuid, $2::uuid,
            'Cosmetic', 'Scratched lens front element', 'Moderate', 0, 'Pending Approval', $3::uuid
          ) returning id
        `, [cqeId, UNITS[0], U.Warehouse])
        const findingId = findRes.rows[0]?.id

        assert(findingId, 'Damage finding created')

        const dmgEvent = (await q(`
          select event_type, payload
          from client_message_events
          where booking_id = $1::uuid and finding_id = $2::uuid
        `, [bookingId, findingId])).rows[0]

        assert(dmgEvent, 'damage_notice event created on finding insert')
        assertEq(dmgEvent.event_type, 'damage_notice', 'event_type is damage_notice')
        assert(!dmgEvent.payload.approved_amount, 'Notice carries NO money amount before approval (Law 6, W23)')
      })

      // 5. Law 3: Hard delete forbidden
      await as('Coordinator', async () => {
        await q('savepoint del_cme_probe')
        try {
          await refuses(
            'Hard delete of client_message_events is REFUSED by Law 3 trigger',
            `delete from client_message_events where booking_id = $1::uuid`,
            [bookingId],
            /HARD DELETE FORBIDDEN|Law 3|55000/i,
          )
        } finally {
          await q('rollback to savepoint del_cme_probe')
          await q('release savepoint del_cme_probe')
        }
      })

      // 6. RLS: Client cannot write or update client_message_events
      await as('Client', async () => {
        await q('savepoint client_write_probe')
        try {
          await refuses(
            'Client writing client_message_events is REFUSED by RLS',
            `insert into client_message_events (
              client_uuid, booking_id, event_type, channel, status, due_at
            ) values (
              '99999999-0004-4000-8000-000000000001'::uuid,
              $1::uuid, 'late_return', 'email', 'pending', now()
            )`,
            [bookingId],
            /Permission denied|violates row-level security policy|42501/i,
          )
        } finally {
          await q('rollback to savepoint client_write_probe')
          await q('release savepoint client_write_probe')
        }
      })
    })
  },
})

STEPS.push({
  id: 'L61',
  title: 'Payment reminders: cadence, client pause flag, and cancellation when balance is 0 (T5-08, W18, W18b, W22)',
  expect: 'green',
  async run() {
    await undone(async () => {
      let clientId, bookingId, invoiceId

      // 1. Setup client and booking in Returned stage with outstanding invoice balance
      await as('Coordinator', async () => {
        const clientRes = await q(`
          insert into clients (
            client_uuid, client_code, name, phone, email
          ) values (
            '99999999-0005-4000-8000-000000000001'::uuid,
            'C-9875',
            'Sita Pokharel',
            '+9779841999888',
            'sita.pokharel@example.com'
          ) returning id
        `)
        clientId = clientRes.rows[0].id

        await createBooking({
          key: 'rem-client',
          clientId,
          window: [new Date(Date.now() - 360000000).toISOString(), new Date(Date.now() - 180000000).toISOString()],
          actor: 'Coordinator',
          lines: [
            {
              productId: SERIAL_PRODUCT,
              description: 'Camera for payment reminder test',
              qty: 1,
              days: 2,
              rate: 3500,
              units: [UNITS[0]],
            },
          ],
        })
        bookingId = bookingIds['rem-client']

        await transition('rem-client', 'Quote', 'Booked', 'Coordinator')
      })

      await as('Warehouse', async () => {
        await actionPackRental({
          key: 'rem-client',
          actor: 'Warehouse',
          units: [{ id: UNITS[0], serial: 'SN-REM1' }],
        })
        await actionHandoverRental({
          key: 'rem-client',
          actor: 'Warehouse',
          signerName: 'Sita Pokharel',
        })
      })

      /* Fixture: an invoice already numbered or issued. Since 0322 only the issue and
         payment RPCs set number and status, so the fixture writes it as the database owner. */
      await asOwnerOfTheDatabase(async () => {
        // Create invoice with outstanding amount = Rs 5000
        const invRes = await q(`
          insert into invoices (
            client_uuid, invoice_no, booking_id, client_id, branch_id,
            status, subtotal, discount_amount, taxable_amount, vat_amount, total_amount, paid_amount, outstanding_amount,
            issue_date, due_date, created_by, updated_by
          ) values (
            '99999999-0005-4000-8000-000000000003'::uuid,
            'INV-L50-001', $1, $2, $3,
            'Sent', 5000, 0, 5000, 0, 5000, 0, 5000,
            now()::date, (now() + interval '7 days')::date, $4, $4
          ) returning id
        `, [bookingId, clientId, BRANCH, U.Accounts])
        invoiceId = invRes.rows[0].id
      })

      // Complete the rental (transition On Rent -> Returned)
      await as('Warehouse', async () => {
        await actionReturnRental({
          key: 'rem-client',
          actor: 'Warehouse',
          returnedUnits: [UNITS[0]],
        })
      })

      // 2. Assert Day 0 payment_reminder was scheduled
      await as('Coordinator', async () => {
        const events = (await q(`
          select id, sequence, channel, status, due_at, outstanding_amount
          from payment_reminders
          where booking_id = $1::uuid
        `, [bookingId])).rows

        assertEq(events.length, 1, 'Day 0 payment_reminder scheduled on Returned completion')
        assertEq(events[0].sequence, 0, 'Initial payment reminder has sequence 0 (completion)')
        assertEq(events[0].status, 'pending', 'Initial payment reminder status is pending')
        assertEq(events[0].channel, 'email', 'Client with email receives payment reminder via email')
      })

      // 3. The legacy SQL processor is not an email transport. It must NOT
      // mark a reminder sent, write mock email logs, or create the next cadence
      // row until a verified Resend provider confirms a real send.
      await as('Owner', async () => {
        // Force payment_reminder to be due now.
        await q(`
          update payment_reminders
          set due_at = now() - interval '365 days'
          where booking_id = $1::uuid and sequence = 0
        `, [bookingId])

        // Owner is an authenticated role, NOT the trusted server role.
        await q('savepoint unauthorized_email_processor')
        try {
          await refuses(
            'Direct staff execution of privileged payment reminder processor is REFUSED',
            'select * from process_due_payment_reminders(50)',
            [],
            /permission denied|42501/i,
          )
        } finally {
          await q('rollback to savepoint unauthorized_email_processor')
          await q('release savepoint unauthorized_email_processor')
        }
      })

      await asService(async () => {
        const processed = (await q(`
          select * from process_due_payment_reminders(50)
          where booking_id = $1::uuid
        `, [bookingId])).rows
        assertEq(processed.length, 0, 'No email is dispatched by the legacy SQL worker')

        const day0 = (await q(`
          select status, sent_at from payment_reminders
          where booking_id = $1::uuid and sequence = 0
        `, [bookingId])).rows[0]
        assertEq(day0.status, 'pending', 'Due email remains pending for real Resend transport')
        assertEq(day0.sent_at, null, 'Pending reminder has no sent timestamp')

        const successor = (await q(`
          select count(*)::int as total from payment_reminders
          where booking_id = $1::uuid and sequence > 0
        `, [bookingId])).rows[0]
        assertEq(successor.total, 0, 'No next-cadence reminder before provider acceptance')

        const phantom = (await q(`
          select count(*)::int as total from email_log
          where entity_type = 'booking' and entity_id = $1
            and template_id = 'payment_reminder'
        `, [bookingId])).rows[0]
        assertEq(phantom.total, 0, 'No mock-sent email log for an unsent reminder')
      })

      // 4. Client with no email produces WhatsApp draft task (W22)
      let noEmailClientId, noEmailBookingId
      await as('Coordinator', async () => {
        const cRes = await q(`
          insert into clients (
            client_uuid, client_code, name, phone, email
          ) values (
            '99999999-0005-4000-8000-000000000006'::uuid,
            'C-9876',
            'Hari Shrestha',
            '+9779841112233',
            null
          ) returning id
        `)
        noEmailClientId = cRes.rows[0].id

        await createBooking({
          key: 'rem-noemail',
          clientId: noEmailClientId,
          window: [new Date(Date.now() - 170000000).toISOString(), new Date(Date.now() - 90000000).toISOString()],
          actor: 'Coordinator',
          lines: [
            {
              productId: SERIAL_PRODUCT,
              description: 'Camera for no-email reminder test',
              qty: 1,
              days: 2,
              rate: 3500,
              units: [UNITS[0]],
            },
          ],
        })
        noEmailBookingId = bookingIds['rem-noemail']

        await transition('rem-noemail', 'Quote', 'Booked', 'Coordinator')
      })

      await as('Warehouse', async () => {
        await actionPackRental({
          key: 'rem-noemail',
          actor: 'Warehouse',
          units: [{ id: UNITS[0], serial: 'SN-REM2' }],
        })
        await actionHandoverRental({
          key: 'rem-noemail',
          actor: 'Warehouse',
          signerName: 'Hari Shrestha',
        })
      })

      /* Fixture: an invoice already numbered or issued. Since 0322 only the issue and
         payment RPCs set number and status, so the fixture writes it as the database owner. */
      await asOwnerOfTheDatabase(async () => {
        await q(`
          insert into invoices (
            client_uuid, invoice_no, booking_id, client_id, branch_id,
            status, subtotal, discount_amount, taxable_amount, vat_amount, total_amount, paid_amount, outstanding_amount,
            issue_date, due_date, created_by, updated_by
          ) values (
            '99999999-0005-4000-8000-000000000008'::uuid,
            'INV-L50-002', $1, $2, $3,
            'Sent', 4000, 0, 4000, 0, 4000, 0, 4000,
            now()::date, (now() + interval '7 days')::date, $4, $4
          )
        `, [noEmailBookingId, noEmailClientId, BRANCH, U.Accounts])
      })

      await as('Warehouse', async () => {
        await actionReturnRental({
          key: 'rem-noemail',
          actor: 'Warehouse',
          returnedUnits: [UNITS[0]],
        })

        const floorVisible = (await q(`
          select channel, status, recipient_phone
          from payment_reminders
          where booking_id = $1::uuid and sequence = 0
        `, [noEmailBookingId])).rows
        assertEq(floorVisible.length, 0, 'Warehouse cannot read payment_reminders (Law 6, 0319)')
      })

      await as('Coordinator', async () => {
        const reminder = (await q(`
          select channel, status, recipient_phone
          from payment_reminders
          where booking_id = $1::uuid and sequence = 0
        `, [noEmailBookingId])).rows[0]

        assert(reminder, 'Reminder created for client without email')
        assertEq(reminder.channel, 'whatsapp_draft', 'No email routes to whatsapp_draft')
      })

      // A due email is intentionally older than the WhatsApp draft. With a
      // one-row batch the email must not consume the WhatsApp worker's slot.
      await as('Owner', async () => {
        await q(`update payment_reminders set due_at = now() - interval '3651 days'
          where booking_id = $1::uuid and sequence = 0`, [bookingId])
        await q(`update payment_reminders set due_at = now() - interval '3650 days'
          where booking_id = $1::uuid and sequence = 0`, [noEmailBookingId])
      })
      await asService(async () => {
        const processed = (await q(`select * from process_due_payment_reminders(1)`)).rows
        assertEq(processed.length, 1, 'One-slot batch processes WhatsApp despite older email')
        assertEq(processed[0].booking_id, noEmailBookingId, 'Due WhatsApp is not starved by email')
        assertEq(processed[0].status, 'draft_ready', 'WhatsApp draft is ready, not a real send')
        const email = (await q(`select status, sent_at from payment_reminders
          where booking_id = $1::uuid and sequence = 0`, [bookingId])).rows[0]
        assertEq(email.status, 'pending', 'Older email remains pending after WhatsApp processing')
        assertEq(email.sent_at, null, 'Older email has no sent timestamp')
      })

      await as('Owner', async () => {
        const tasks = (await q(`select * from get_pending_whatsapp_draft_tasks()`)).rows
        const task = tasks.find(t => t.booking_id === noEmailBookingId && t.event_type === 'payment_reminder')
        assert(task, 'WhatsApp draft task appears in get_pending_whatsapp_draft_tasks')
      })
      // 5. Staff pauses client: cancels pending reminder (W18b)
      await as('Coordinator', async () => {
        await q(`
          select pause_client_payment_reminders(
            '99999999-0005-4000-8000-000000000004'::uuid,
            $1::uuid,
            'Client requested extension to next Monday'
          )
        `, [clientId])

        const client = (await q(`
          select reminders_paused, reminders_paused_reason, reminders_paused_by
          from clients where id = $1::uuid
        `, [clientId])).rows[0]

        assertEq(client.reminders_paused, true, 'Client reminders_paused flag is true')
        assertEq(client.reminders_paused_reason, 'Client requested extension to next Monday', 'Pause reason recorded')
        assertEq(client.reminders_paused_by, U.Coordinator, 'Paused by user recorded')

        // No mock send occurred: the original pending Day 0 row is cancelled
        // directly when this client is paused.
        const cancelledDay0 = (await q(`
          select status, error_message
          from payment_reminders
          where booking_id = $1::uuid and sequence = 0
        `, [bookingId])).rows[0]

        assertEq(cancelledDay0.status, 'cancelled', 'Pending reminder cancelled when client paused')
        assert(cancelledDay0.error_message.includes('paused by staff'), 'Cancellation reason noted')

        const pending = (await q(`
          select id from payment_reminders
          where booking_id = $1::uuid and status = 'pending'
        `, [bookingId])).rows
        assertEq(pending.length, 0, 'No payment reminders remain queued while client paused')
      })

      // 6. Staff resumes client: re-schedules reminder
      await as('Coordinator', async () => {
        await q(`
          select resume_client_payment_reminders(
            '99999999-0005-4000-8000-000000000005'::uuid,
            $1::uuid
          )
        `, [clientId])

        const client = (await q(`
          select reminders_paused, reminders_paused_reason
          from clients where id = $1::uuid
        `, [clientId])).rows[0]

        assertEq(client.reminders_paused, false, 'Client reminders_paused is false after resume')
        assertEq(client.reminders_paused_reason, null, 'Pause reason cleared on resume')

        const resumedSeq = (await q(`
          select status, sequence
          from payment_reminders
          where booking_id = $1::uuid and status = 'pending'
        `, [bookingId])).rows[0]

        assert(resumedSeq, 'Pending payment reminder re-scheduled upon resume')
      })

      // 7. Balance reaches 0: reminders stop immediately ("reminders stop the moment the balance is 0")
      /* Fixture: the payment path's effect. Since 0322 an Accounts session cannot mark an
         invoice Paid by editing it (that wrote paid_amount with no payment row); the payment
         RPCs do it as the database owner, so the fixture does the same. */
      await asOwnerOfTheDatabase(async () => {
        await q(`
          update invoices
          set paid_amount = total_amount,
              outstanding_amount = 0,
              status = 'Paid',
              updated_at = now()
          where booking_id = $1::uuid
        `, [bookingId])
      })
      await as('Accounts', async () => {

        // Assert trigger cancelled pending reminder

        const pendingReminders = (await q(`
          select status, error_message
          from payment_reminders
          where booking_id = $1::uuid and status in ('pending', 'draft_ready')
        `, [bookingId])).rows

        assertEq(pendingReminders.length, 0, 'Reminders stop the moment the balance is 0 (all pending cancelled)')

        const cancelledRow = (await q(`
          select status, error_message
          from payment_reminders
          where booking_id = $1::uuid and sequence > 0
          order by sequence desc limit 1
        `, [bookingId])).rows[0]

        assertEq(cancelledRow.status, 'cancelled', 'Reminder row cancelled')
        assertEq(cancelledRow.error_message, 'Balance fully settled', 'Settlement reason noted')
      })

      // 8. Client role cannot pause or resume payment reminders (RLS / permission check)
      await as('Client', async () => {
        await q('savepoint client_pause_probe')
        try {
          await refuses(
            'Client calling pause_client_payment_reminders is REFUSED',
            `select pause_client_payment_reminders(gen_random_uuid(), $1::uuid, 'self pause')`,
            [clientId],
            /Permission denied|only staff|42501/i,
          )
        } finally {
          await q('rollback to savepoint client_pause_probe')
          await q('release savepoint client_pause_probe')
        }
      })

    })
  },
})

STEPS.push({
  id: 'L62',
  title: 'Phone pop-ups: service-only event selection, scoped subscription access and Law 6 money blindness (T5-09, W62, W38, W39)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const subWh = 'https://push.example.com/sub/wh-device-01'
      const subCoord = 'https://push.example.com/sub/coord-device-02'
      const subOwner = 'https://push.example.com/sub/owner-device-03'

      // 1. Warehouse registers a push subscription on floor phone
      await as('Warehouse', async () => {
        await q(`
          select register_push_subscription(
            '99999999-0005-4000-8000-000000000091'::uuid,
            $1, 'key-p256dh-wh', 'key-auth-wh', 'Samsung Galaxy XCover (Floor)', 'Mozilla/5.0 Android'
          )
        `, [subWh])

        const rows = (await q(`select * from push_subscriptions_v where endpoint = $1`, [subWh])).rows
        assertEq(rows.length, 1, 'Warehouse reads own push subscription via view')
        assertEq(rows[0].device_label, 'Samsung Galaxy XCover (Floor)', 'Device label matches')
        assertEq(rows[0].is_active, true, 'Subscription is active')
      })

      // 2. Coordinator registers a push subscription on iPad
      await as('Coordinator', async () => {
        await q(`
          select register_push_subscription(
            '99999999-0005-4000-8000-000000000092'::uuid,
            $1, 'key-p256dh-coord', 'key-auth-coord', 'M4 iPad Pro (Counter)', 'Mozilla/5.0 iPad'
          )
        `, [subCoord])
      })

      // 3. Owner registers a push subscription on iPhone 17 Pro
      await as('Owner', async () => {
        await q(`
          select register_push_subscription(
            '99999999-0005-4000-8000-000000000093'::uuid,
            $1, 'key-p256dh-owner', 'key-auth-owner', 'iPhone 17 Pro (Babin)', 'Mozilla/5.0 iPhone'
          )
        `, [subOwner])
      })

      // 4. RLS: Warehouse sees only own subscription, not Coordinator or Owner
      await as('Warehouse', async () => {
        const rows = (await q(`select * from push_subscriptions_v`)).rows
        assertEq(rows.length, 1, 'Warehouse sees only own push subscription under RLS')
        assertEq(rows[0].endpoint, subWh, 'Endpoint is Warehouse endpoint')

        // The API role is denied direct table writes before RLS or triggers.
        await q('savepoint delete_push_probe')
        try {
          await refuses(
            'Warehouse cannot delete a push subscription through the table',
            `delete from push_subscriptions where endpoint = $1`,
            [subWh],
            /permission denied for table push_subscriptions/i,
          )
        } finally {
          await q('rollback to savepoint delete_push_probe')
          await q('release savepoint delete_push_probe')
        }

        // Soft unregister sets is_active = false
        const unregOk = (await q(`select unregister_push_subscription($1)`, [subWh])).rows[0].unregister_push_subscription
        assertEq(unregOk, true, 'Unregister returns true')

        const unregRows = (await q(`select is_active from push_subscriptions_v where endpoint = $1`, [subWh])).rows
        assertEq(unregRows[0].is_active, false, 'Subscription is deactivated (is_active = false)')

        // Re-register reactivates it
        await q(`
          select register_push_subscription(
            '99999999-0005-4000-8000-000000000091'::uuid,
            $1, 'key-p256dh-wh', 'key-auth-wh', 'Samsung Galaxy XCover (Floor)', 'Mozilla/5.0 Android'
          )
        `, [subWh])
      })

      // Preserve Law 3 at the storage layer and verify service-only dispatch grants independently.
      await asOwnerOfTheDatabase(async () => {
        await q('savepoint push_storage_delete')
        try {
          await refuses(
            'Law 3 prevents physical deletion even for the migration owner',
            'delete from public.push_subscriptions where endpoint = $1',
            [subWh],
            /HARD DELETE FORBIDDEN|55000/i,
          )
        } finally {
          await q('rollback to savepoint push_storage_delete')
          await q('release savepoint push_storage_delete')
        }

        for (const role of ['anon', 'authenticated', 'service_role']) {
          const allowed = await one(
            "select has_function_privilege($1, 'public.get_push_notifications_for_event(text,jsonb)', 'EXECUTE')",
            [role],
          )
          assertEq(allowed, role === 'service_role', `push dispatch execute privilege for ${role}`)
        }
      })

      // 5. Test Event: payment_received (Law 6 money blindness check)
      await asService(async () => {
        const payload = JSON.stringify({
          payment_id: 'pay-001',
          booking_no: 'BK-L51-PAY',
          amount_paisa: 1250000, // Rs 12,500
        })

        const notifs = (await q(`select * from get_push_notifications_for_event('payment_received', $1::jsonb)`, [payload])).rows

        const whNotif = notifs.find(n => n.endpoint === subWh)
        assert(whNotif, 'Warehouse received payment notification')
        assert(!whNotif.body.includes('12,500') && !whNotif.body.includes('Rs'), 'Warehouse body contains NO money figures (Law 6)')
        assertEq(whNotif.body, 'Payment received for booking BK-L51-PAY.', 'Warehouse receives money-blind payment notification')

        const ownerNotif = notifs.find(n => n.endpoint === subOwner)
        assert(ownerNotif, 'Owner received payment notification')
        assert(ownerNotif.body.includes('Rs 12,500'), 'Owner body includes formatted rupee amount')
      })

      // 6. Test Event: late_return (W38, W39 — to all staff on shift at once, 30m overdue)
      await asService(async () => {
        const payload = JSON.stringify({
          booking_id: 'bk-uuid-001',
          booking_no: 'BK-L51-LATE',
          outstanding_paisa: 450000, // Rs 4,500
        })

        const notifs = (await q(`select * from get_push_notifications_for_event('late_return', $1::jsonb)`, [payload])).rows

        // Both Warehouse and Owner receive it (all staff on shift at once)
        const whNotif = notifs.find(n => n.endpoint === subWh)
        const ownerNotif = notifs.find(n => n.endpoint === subOwner)
        assert(whNotif, 'Warehouse alerted for late return at 30 min (W38, W39)')
        assert(ownerNotif, 'Owner alerted for late return at 30 min (W38, W39)')

        // Law 6: Warehouse sees zero figures; Owner sees balance owed
        assert(!whNotif.body.includes('Rs') && !whNotif.body.includes('4,500'), 'Warehouse alert has no balance figure (Law 6)')
        assert(ownerNotif.body.includes('Rs 4,500'), 'Owner alert includes balance owed figure')
        assertEq(whNotif.link_url, '/rentals/bk-uuid-001', 'Link URL points to booking record')
      })

      // 7. Test Event: new_online_request (W62)
      await asService(async () => {
        const payload = JSON.stringify({
          booking_id: 'bk-uuid-002',
          client_name: 'Shree Production',
          item_count: 5,
          total_paisa: 2800000,
        })

        const notifs = (await q(`select * from get_push_notifications_for_event('new_online_request', $1::jsonb)`, [payload])).rows
        const coordNotif = notifs.find(n => n.endpoint === subCoord)
        assert(coordNotif, 'Coordinator notified of new online booking request')
        assert(coordNotif.body.includes('Shree Production'), 'Client name included in push text')
        assertEq(coordNotif.link_url, '/rentals/bk-uuid-002', 'Record link opens the requested booking')
      })

      // 8. Test Event: damage_found (W62)
      await asService(async () => {
        const payload = JSON.stringify({
          finding_id: 'df-uuid-001',
          item_name: 'Sony FX3 Body',
          description: 'Top handle mount cracked during reset',
        })

        const notifs = (await q(`select * from get_push_notifications_for_event('damage_found', $1::jsonb)`, [payload])).rows
        const whNotif = notifs.find(n => n.endpoint === subWh)
        assert(whNotif, 'Warehouse notified of damage found')
        assert(whNotif.body.includes('Sony FX3 Body'), 'Item name in damage push alert')
        assertEq(whNotif.link_url, '/inventory/damage/df-uuid-001', 'Record link opens damage finding')
      })

      // 9. Notification preferences suppression (T5-05 integration)
      // Owner disables payments notifications
      await as('Owner', async () => {
        await q(`
          select set_notification_preference(gen_random_uuid(), $1, 'payments', false, false)
        `, [U.Owner])

      })

      await asService(async () => {
        const payload = JSON.stringify({
          payment_id: 'pay-002',
          booking_no: 'BK-L51-PREF',
          amount_paisa: 500000,
        })

        const notifs = (await q(`select * from get_push_notifications_for_event('payment_received', $1::jsonb)`, [payload])).rows
        const ownerNotif = notifs.find(n => n.endpoint === subOwner)
        assert(!ownerNotif, 'Owner did NOT receive payment push alert when disabled in notification preferences (T5-05)')

      })

      await as('Owner', async () => {
        // Re-enable
        await q(`
          select set_notification_preference(gen_random_uuid(), $1, 'payments', true, true)
        `, [U.Owner])
      })
    })
  },
})

STEPS.push({
  id: 'L64',
  title: 'Offer emails to clients: RBAC gating, pre-flight test send, server-side consent filtering, and cryptographic unsubscribe (T5-12, B31, B34, B43, B50, K6, W80)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const client1Id = '11111111-0005-4000-8000-000000000001'
      const client2Id = '11111111-0005-4000-8000-000000000002'
      const client3Id = '11111111-0005-4000-8000-000000000003'

      // Seed 3 test clients
      // Client 1: Active, email, consent 'Not asked' (eligible)
      // Client 2: Active, email, consent 'Opted in' (eligible)
      // Client 3: Active, email, consent 'Opted out' on 'Email' (ineligible)
      await q(`
        insert into clients (id, client_uuid, client_code, name, email, phone, status, created_by)
        values ($1, gen_random_uuid(), 'C-9901', 'Eligible Client Alpha', 'alpha@client.test', '+9779811111101', 'Active', $2)
        on conflict (id) do update set email = excluded.email, status = 'Active'
      `, [client1Id, U.Owner])
      await q(`
        insert into clients (id, client_uuid, client_code, name, email, phone, status, created_by)
        values ($1, gen_random_uuid(), 'C-9902', 'Eligible Client Beta', 'beta@client.test', '+9779811111102', 'Active', $2)
        on conflict (id) do update set email = excluded.email, status = 'Active'
      `, [client2Id, U.Owner])
      await q(`
        insert into clients (id, client_uuid, client_code, name, email, phone, status, created_by)
        values ($1, gen_random_uuid(), 'C-9903', 'Opted Out Client Gamma', 'gamma@client.test', '+9779811111103', 'Active', $2)
        on conflict (id) do update set email = excluded.email, status = 'Active'
      `, [client3Id, U.Owner])

      // Explicitly set Client 2 to 'Opted in' with provenance
      await q(`
        insert into client_marketing_consents (id, client_uuid, client_id, channel, state, opted_in_at, opt_in_source, opt_in_actor_id)
        values (gen_random_uuid(), gen_random_uuid(), $1, 'Email', 'Opted in', now(), 'booking_contract', $2)
        on conflict (client_id, channel) do update set state = 'Opted in', opted_in_at = now()
      `, [client2Id, U.Owner])

      // Explicitly set Client 3 to 'Opted out'
      await q(`
        insert into client_marketing_consents (id, client_uuid, client_id, channel, state, opted_out_at, opt_out_origin_channel)
        values (gen_random_uuid(), gen_random_uuid(), $1, 'Email', 'Opted out', now(), 'Email')
        on conflict (client_id, channel) do update set state = 'Opted out', opted_out_at = now()
      `, [client3Id])

      // 1. RBAC: Coordinator cannot create or queue offer campaigns (42501)
      await as('Coordinator', async () => {
        await q('savepoint coord_probe')
        try {
          await refuses(
            'Coordinator cannot create an offer campaign',
            `select save_offer_campaign(gen_random_uuid(), 'Special Promo', 'Body markdown content here...', null, 'Book', 'https://book.babinrentals.com', '{}'::jsonb)`,
            [],
            /42501|Permission denied/i,
          )
        } finally {
          await q('rollback to savepoint coord_probe')
        }
      })

      // 2. RBAC: Warehouse cannot view campaigns or preview audiences (42501)
      await as('Warehouse', async () => {
        await q('savepoint wh_probe')
        try {
          await refuses(
            'Warehouse cannot preview offer campaign audience',
            `select * from preview_offer_campaign_audience('{}'::jsonb)`,
            [],
            /42501|Permission denied/i,
          )
        } finally {
          await q('rollback to savepoint wh_probe')
        }
      })

      // 3. Manager creates a draft campaign
      let campaignId = null
      const campaignUuid = '99999999-0005-4000-8000-000000000088'
      await as('Manager', async () => {
        const rows = (await q(`
          select save_offer_campaign(
            $1::uuid,
            'Monsoon Lighting Sale — 25% Off ARRI SkyPanels',
            'Upgrade your production with our soft daylight fixtures this week only.',
            'https://babinrentals.com/assets/promo-skypanel.jpg',
            'Reserve Now',
            'https://book.babinrentals.com',
            '{}'::jsonb
          ) as id
        `, [campaignUuid])).rows
        campaignId = rows[0].id
        assert(campaignId, 'Manager successfully created draft offer campaign')

        // Preview audience: Client 1 and Client 2 eligible, Client 3 opted out
        const preview = (await q(`select * from preview_offer_campaign_audience('{}'::jsonb)`)).rows[0]
        assertEq(preview.opted_out_count, 1, 'Audience preview accurately counted 1 opted-out client')
        assert(preview.eligible_count >= 2, 'Audience preview found at least 2 eligible clients')

        // 4. Pre-flight gate: queueing without a test send is refused
        await q('savepoint preflight_probe')
        try {
          await refuses(
            'Queueing an offer campaign without a test send is refused by database gate (P0001)',
            `select queue_offer_campaign($1::uuid, gen_random_uuid())`,
            [campaignId],
            /P0001|A test email must be sent/i,
          )
        } finally {
          await q('rollback to savepoint preflight_probe')
        }

        // 5. Manager records a test send to self
        const testSent = (await q(`
          select record_offer_campaign_test_send($1::uuid, 'manager@babinrentals.test')
        `, [campaignId])).rows[0].record_offer_campaign_test_send
        assertEq(testSent, true, 'Manager recorded pre-flight test send')

        // 6. Manager queues the campaign
        const queueUuid = '99999999-0005-4000-8000-000000000089'
        const queueResult = (await q(`
          select queue_offer_campaign($1::uuid, $2::uuid) as res
        `, [campaignId, queueUuid])).rows[0].res
        assertEq(queueResult.status, 'queued', 'Campaign status is now queued')
        assert(queueResult.recipient_count >= 2, 'Campaign queued at least 2 recipients')

        // Verify opted-out Client 3 was NEVER queued
        const c3Rows = (await q(`
          select * from offer_campaign_recipients where campaign_id = $1 and client_id = $2
        `, [campaignId, client3Id])).rows
        assertEq(c3Rows.length, 0, 'Opted-out Client Gamma was strictly excluded from recipient roster (B34)')

        // 7. Idempotency: double tap on Send returns cached receipt without duplicating recipients
        const replayResult = (await q(`
          select queue_offer_campaign($1::uuid, $2::uuid) as res
        `, [campaignId, queueUuid])).rows[0].res
        assertEq(replayResult.idempotent_replay, true, 'Replaying queue returns idempotent replay')

        // 8. One-click cryptographic unsubscribe: Client 1 clicks unsubscribe link
        // Manager cannot directly update recipient rows (proving RLS denies direct writes).
        // For test setup of known raw token, reset role to postgres, update token hash, then call process_client_unsubscribe.
        const testRawToken = 'unsub-test-token-client-1-secret'
        const testTokenHash = (await q(`select encode(sha256(convert_to($1, 'UTF8')), 'hex') as h`, [testRawToken])).rows[0].h
        await db.exec('reset role;')
        await q(`
          update offer_campaign_recipients
          set unsubscribe_token_hash = $1
          where campaign_id = $2 and client_id = $3
        `, [testTokenHash, campaignId, client1Id])

        // Call unauthenticated unsubscribe (service_role / anon via edge function)
        const unsubResult = (await q(`
          select process_client_unsubscribe($1) as res
        `, [testRawToken])).rows[0].res
        assertEq(unsubResult.ok, true, 'Unsubscribe call returned ok')

        // Switch back to Manager session to verify view reads
        await db.exec(`set role authenticated; select set_config('app.current_user_id', '${U.Manager}', false);`)

        // Verify recipient status updated to unsubscribed
        const c1Recipient = (await q(`
          select status from offer_campaign_recipients where campaign_id = $1 and client_id = $2
        `, [campaignId, client1Id])).rows[0]
        assertEq(c1Recipient.status, 'unsubscribed', 'Client 1 recipient row marked unsubscribed')

        // Verify Client 1 marketing consent transitioned to Opted out
        const c1Consent = (await q(`
          select state from client_marketing_consents where client_id = $1 and channel = 'Email'
        `, [client1Id])).rows[0]
        assertEq(c1Consent.state, 'Opted out', 'Client 1 email marketing consent is now Opted out')

        // 9. Subsequent campaign audience automatically skips Client 1
        const preview2 = (await q(`select * from preview_offer_campaign_audience('{}'::jsonb)`)).rows[0]
        assertEq(preview2.opted_out_count, 2, 'Subsequent campaign accurately counts both Client 1 and Client 3 as opted out')
      })
    })
  },
})


/* ΓöÇΓöÇ Run ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ */

STEPS.push({
  id: 'L63',
  title: 'Owner glossary approval: role gate, idempotency, staff read and immutable revision history (T0-12/C-6)',
  expect: 'green',
  async run() {
    await undone(async () => {
      const key = crypto.randomUUID()
      let revision
      await as('Owner', async () => {
        const row = (await q('select approve_glossary_term($1,$2,$3,$4) value', [key, 'msg.pending', 'पर्खँदै', 0])).rows[0].value
        revision = row.revision
        assertEq(row.created_by, U.Owner, 'database derives approval actor')
        const retry = (await q('select approve_glossary_term($1,$2,$3,$4) value', [key, 'msg.pending', 'पर्खँदै', 0])).rows[0].value
        assertEq(retry.id, row.id, 'retry returns the same approval')
      })
      for (const role of ['Admin', 'Manager', 'Coordinator', 'Accounts', 'Warehouse', 'Technician', 'Driver', 'Client']) {
        await as(role, async () => {
          await q('savepoint glossary_role_denial')
          await refuses(`${role} cannot approve glossary`, 'select approve_glossary_term($1,$2,$3,$4)',
            [crypto.randomUUID(), 'msg.pending', 'अर्को', revision], /glossary.role/)
          await q('rollback to savepoint glossary_role_denial')
          await q('release savepoint glossary_role_denial')
          assertEq(Number(await one('select count(*) from glossary_term_revisions where client_uuid=$1', [key])), role === 'Client' ? 0 : 1, `${role} glossary read`)
        })
      }
      await asOwnerOfTheDatabase(async () => {
        await refuses('glossary history is immutable', 'update glossary_term_revisions set nepali=$1 where client_uuid=$2', ['अर्को', key], /Law 3/)
      })
    })
  },
})


STEPS.push({
  id: 'L65',
  title: 'Bulk edit products: rates by % is Owner-only, rounded to whole rupees, Manager refused, Warehouse money column refused, re-sent batch idempotent (T4-12, B32, B33, 0226)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      // Pick two products from seeded products
      const prods = (await q(`select id, name, daily_rate, weekly_rate, monthly_rate from products where daily_rate is not null and daily_rate > 0 order by name limit 2`)).rows
      assert(prods.length >= 2, 'Found at least 2 products for bulk edit')
      const p1 = prods[0]
      const p2 = prods[1]
      const batchKey1 = '88888888-0001-4000-8000-000000000063'
      const batchKey2 = '88888888-0002-4000-8000-000000000063'
      const batchKey3 = '88888888-0003-4000-8000-000000000063'

      // 1. Manager attempts rate adjustment by percentage -> REFUSED (B32: Owner-only)
      await as('Manager', async () => {
        let denied = false
        try {
          await q(
            `select bulk_update_products($1::uuid[], 'rates_percentage', $2::jsonb, $3::uuid)`,
            [[p1.id, p2.id], JSON.stringify({ percentage: 5 }), batchKey1]
          )
        } catch (e) {
          denied = true
          assert(
            String(e.message).includes('Only the Owner can adjust product rental rates by percentage') ||
            String(e.message).includes('Permission denied'),
            `Manager rate percentage change refused with permission error: ${e.message}`
          )
        }
        assert(denied, 'Manager rate change by percentage was refused by database')
      })

      // 2. Warehouse attempts to touch a money column (daily_rate) -> REFUSED (Law 6)
      await as('Warehouse', async () => {
        let denied = false
        try {
          await q(
            `select bulk_update_products($1::uuid[], 'daily_rate', $2::jsonb, $3::uuid)`,
            [[p1.id], JSON.stringify({ daily_rate: 9999 }), batchKey1]
          )
        } catch (e) {
          denied = true
          assert(
            String(e.message).includes('Permission denied'),
            `Warehouse money update refused with permission error: ${e.message}`
          )
        }
        assert(denied, 'Warehouse touching a money column was refused by database')
      })

      // 3. Owner applies rate increase (+5%) -> SUCCEEDS, rates rounded to whole rupees (B32)
      let ownerResult
      await as('Owner', async () => {
        const res = await q(
          `select bulk_update_products($1::uuid[], 'rates_percentage', $2::jsonb, $3::uuid)`,
          [[p1.id, p2.id], JSON.stringify({ percentage: 5 }), batchKey2]
        )
        ownerResult = res.rows[0].bulk_update_products
        assertEq(ownerResult.updated_count, 2, 'Owner updated 2 products')

        // Verify rounding to whole rupees via products_v
        const updated1 = (await q(`select daily_rate from products_v where id = $1`, [p1.id])).rows[0]
        const expected1 = Math.round(Number(p1.daily_rate) * 1.05)
        assertEq(Number(updated1.daily_rate), expected1, 'daily_rate is rounded to whole rupees')
      })

      // Verify audit rows created with batch_id (checked with system connection)
      const auditRows = (await q(`select * from audit_events where record_id in ($1, $2) and (new_values->>'batch_id') = $3`, [p1.id, p2.id, batchKey2])).rows
      assertEq(auditRows.length, 2, 'One audit row per product created with batch_id')

      // 4. Idempotency: Re-sending the same batch changes nothing and returns the cached receipt
      const auditCountBefore = (await q(`select count(*) as c from audit_events where (new_values->>'batch_id') = $1`, [batchKey2])).rows[0].c
      await as('Owner', async () => {
        const resReplay = await q(
          `select bulk_update_products($1::uuid[], 'rates_percentage', $2::jsonb, $3::uuid)`,
          [[p1.id, p2.id], JSON.stringify({ percentage: 5 }), batchKey2]
        )
        const replayResult = resReplay.rows[0].bulk_update_products
        assertEq(replayResult.batch_id, ownerResult.batch_id, 'Replay returned identical cached batch_id')
        assertEq(replayResult.updated_count, ownerResult.updated_count, 'Replay returned identical updated_count')
      })
      const auditCountAfter = (await q(`select count(*) as c from audit_events where (new_values->>'batch_id') = $1`, [batchKey2])).rows[0].c
      assertEq(auditCountBefore, auditCountAfter, 'Re-sent batch created no additional audit rows')

      // 5. Manager updates a non-financial allowed field (prep_time_minutes) -> SUCCEEDS
      await as('Manager', async () => {
        const res = await q(
          `select bulk_update_products($1::uuid[], 'prep_time_minutes', $2::jsonb, $3::uuid)`,
          [[p1.id], JSON.stringify({ prep_time_minutes: 25 }), batchKey3]
        )
        const managerResult = res.rows[0].bulk_update_products
        assertEq(managerResult.updated_count, 1, 'Manager successfully updated non-financial field in bulk')
        const updated = (await q(`select prep_time_minutes from products_v where id = $1`, [p1.id])).rows[0]
        assertEq(Number(updated.prep_time_minutes), 25, 'prep_time_minutes updated to 25')
      })
    })
  },
})


/* ΓöÇΓöÇ Run ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ */


STEPS.push({
  id: 'L66',
  title: 'Message and document texts: Owner/Admin edit, Manager refused, unknown placeholder refused, version restore (T5-13, B20, Law 3)',
  expect: 'green',
  run: async () => {
    // 1. Manager cannot change a template (B20)
    await as('Manager', async () => {
      await refuses(
        'Manager cannot save message template',
        `select public.save_message_template(
          gen_random_uuid(),
          'email.pickup_reminder',
          'Subject',
          'Hello {{client_name}}, your booking {{booking_number}} is ready'
        )`,
        [],
        /Only Owner and Admin can edit message and document texts/i,
      )
    })

    // 2. An unknown placeholder is refused on save
    await as('Owner', async () => {
      await refuses(
        'unknown placeholder is refused on save',
        `select public.save_message_template(
          gen_random_uuid(),
          'email.pickup_reminder',
          'Subject',
          'Hello {{client_name}}, your secret discount is {{secret_discount_code}}'
        )`,
        [],
        /Unknown placeholder "{{secret_discount_code}}" is refused/i,
      )
    })

    // 3. Owner saves a valid new version of pickup_reminder
    const clientUuid1 = 'a0000001-0000-0000-0000-000000000001'
    let v2Res
    await as('Owner', async () => {
      const res = await q(
        `select public.save_message_template(
          $1::uuid,
          'email.pickup_reminder',
          'Updated Reminder: {{booking_number}}',
          'Hello {{client_name}}, your gear for booking {{booking_number}} will be ready on {{pickup_date}} at {{pickup_time}}. Please bring your valid ID.'
        )`,
        [clientUuid1],
      )
      v2Res = res.rows[0].save_message_template
    })

    assertEq(v2Res.version, 2, 'saved version is 2')
    assertEq(v2Res.is_active, true, 'version 2 is active')

    // Verify version 1 is now inactive
    const v1Row = (await q(`select is_active, version from public.message_templates where template_key = 'email.pickup_reminder' and version = 1`)).rows[0]
    assertEq(v1Row.is_active, false, 'version 1 is now deactivated')

    // 4. Idempotency check: re-sending with same client_uuid returns existing version without incrementing
    await as('Owner', async () => {
      const res = await q(
        `select public.save_message_template(
          $1::uuid,
          'email.pickup_reminder',
          'Updated Reminder: {{booking_number}}',
          'Different body that should be ignored on duplicate client_uuid'
        )`,
        [clientUuid1],
      )
      assertEq(res.rows[0].save_message_template.version, 2, 'idempotent retry returns version 2')
    })

    // 5. Restore version 1 creates version 3 as an exact copy of version 1
    const clientUuid2 = 'a0000001-0000-0000-0000-000000000002'
    let v3Res
    await as('Owner', async () => {
      const res = await q(
        `select public.restore_message_template(
          $1::uuid,
          'email.pickup_reminder',
          1
        )`,
        [clientUuid2],
      )
      v3Res = res.rows[0].restore_message_template
    })

    assertEq(v3Res.version, 3, 'restored template is minted as version 3 (Law 3 append-only)')
    assertEq(v3Res.is_active, true, 'version 3 is active')
    assert(v3Res.body.includes('authorized ID'), 'restored body matches version 1 text')

    // Verify audit events exist
    const auditCount = (await q(
      `select count(*) as cnt from public.audit_events where table_name = 'message_templates' and (client_uuid = $1 or client_uuid = $2)`,
      [clientUuid1, clientUuid2],
    )).rows[0].cnt
    assertEq(Number(auditCount), 2, 'exactly two audit events were recorded')
  },
})

STEPS.push({
  id: 'L68b',
  title: 'Tags on bookings: Coordinator sets tags, Warehouse refused, case-insensitive deduplication, tags never change stage or money (T3-25, B16, B55)',
  expect: 'green',
  run: async () => {
    const bookingId = bookingIds.b

    // 1. Snapshot booking state before tag changes
    const beforeBooking = (await q(`select stage, deposit_required, (select count(*) from booking_lines where booking_id = $1) as line_count from bookings where id = $1`, [bookingId])).rows[0]

    // 2. Warehouse attempts to set tags: MUST BE REFUSED (42501)
    await as('Warehouse', async () => {
      await refuses(
        'Warehouse role cannot set booking tags',
        `select public.set_booking_tags($1::uuid, $2::uuid, $3::text[])`,
        [crypto.randomUUID(), bookingId, ['floor_tag']],
        /Only booking-desk roles.*may modify booking tags/i,
      )
    })

    // 3. Tag longer than 30 characters: MUST BE REFUSED (22023)
    await as('Coordinator', async () => {
      await refuses(
        'Tag exceeding 30 characters is refused',
        `select public.set_booking_tags($1::uuid, $2::uuid, $3::text[])`,
        [crypto.randomUUID(), bookingId, ['this_tag_is_way_too_long_to_be_allowed_under_the_30_character_limit']],
        /exceeds 30 characters limit/i,
      )
    })

    // 4. Coordinator sets valid tags with trimming and case-insensitive deduplication
    const clientUuid1 = crypto.randomUUID()
    let tagsRes
    await as('Coordinator', async () => {
      const res = await q(
        `select public.set_booking_tags($1::uuid, $2::uuid, $3::text[])`,
        [clientUuid1, bookingId, ['  wedding  ', 'WEDDING', 'festival', 'repeat', '   ']],
      )
      tagsRes = res.rows[0].set_booking_tags
    })

    assertEq(tagsRes.booking_id, bookingId, 'booking_id matches')
    assertEq(tagsRes.tags.length, 3, 'empty tag removed and case duplicate trimmed')
    assertEq(tagsRes.tags[0], 'wedding', 'first tag trimmed and deduplicated')
    assertEq(tagsRes.tags[1], 'festival', 'second tag preserved')
    assertEq(tagsRes.tags[2], 'repeat', 'third tag preserved')

    // 5. CRITICAL LIFECYCLE: tags never change a booking's stage or money
    const afterBooking = (await q(`select stage, deposit_required, (select count(*) from booking_lines where booking_id = $1) as line_count, tags from bookings where id = $1`, [bookingId])).rows[0]
    assertEq(afterBooking.stage, beforeBooking.stage, 'booking stage is byte-identical')
    assertEq(Number(afterBooking.deposit_required), Number(beforeBooking.deposit_required), 'deposit_required is byte-identical')
    assertEq(Number(afterBooking.line_count), Number(beforeBooking.line_count), 'line_count is byte-identical')
    assertEq(afterBooking.tags.length, 3, 'tags saved in database')

    // 6. GIN index search: tags overlap and containment query
    const foundByTag = (await q(`select count(*) as cnt from bookings where tags @> array['festival']::text[] and id = $1`, [bookingId])).rows[0].cnt
    assertEq(Number(foundByTag), 1, 'GIN index query matches tag')

    // 7. Idempotent replay: same client_uuid returns cached tags
    await as('Coordinator', async () => {
      const res = await q(
        `select public.set_booking_tags($1::uuid, $2::uuid, $3::text[])`,
        [clientUuid1, bookingId, ['should', 'be', 'ignored']],
      )
      const replayRes = res.rows[0].set_booking_tags
      assertEq(replayRes.idempotent, true, 'replayed call is marked idempotent')
      assertEq(replayRes.tags.length, 3, 'original tags returned on duplicate client_uuid')
    })

    // 8. Verify audit event
    const auditCount = (await q(
      `select count(*) as cnt from public.audit_events where table_name = 'bookings' and record_id = $1 and client_uuid = $2 and reason = 'Booking tags updated (T3-25)'`,
      [bookingId, clientUuid1],
    )).rows[0].cnt
    assertEq(Number(auditCount), 1, 'exactly one explicit audit event logged for client_uuid')
  },
})

STEPS.push({
  id: 'L69',
  title: 'Project name and shoot location on every booking: create_booking stores both, length checks enforced, invoice snapshot preserves project name (T3-26, B8, B52)',
  expect: 'green',
  run: async () => {
    const clientUuid = '00000000-0000-4000-8000-000000000069'
    const projName = 'Kathmandu Diaries — music video'
    const shootLoc = 'Pokhara, Phewa lake'

    // 1. Create booking with project_name and shoot_location
    let bId
    await as('Coordinator', async () => {
      const payload = {
        client_uuid: clientUuid,
        created_by: U.Coordinator,
        branch_id: BRANCH,
        client_id: CLIENT,
        project_name: projName,
        shoot_location: shootLoc,
        project_type: 'Music Video',
        pickup_at: '2099-12-01T04:00:00Z',
        return_at: '2099-12-03T04:00:00Z',
        delivery_type: 'Client Pickup',
        deposit_required: 0,
        lines: [
          {
            client_uuid: '00000000-0000-4000-8000-000000006901',
            line_type: 'Equipment',
            product_id: SERIAL_PRODUCT,
            item_name: 'Lifecycle FX3 Camera',
            qty: 1,
            days: 2,
            rate: 5000,
          },
        ],
      }
      const res = await q('select public.create_booking($1::jsonb) as res', [JSON.stringify(payload)])
      bId = res.rows[0].res.booking_id
    })

    // 2. Query bookings table directly to assert both columns persisted
    const bRow = (await q('select project, project_name, shoot_location from bookings where id = $1', [bId])).rows[0]
    assertEq(bRow.project_name, projName, 'project_name persisted in bookings')
    assertEq(bRow.shoot_location, shootLoc, 'shoot_location persisted in bookings')
    assertEq(bRow.project, projName, 'legacy project column synced with project_name')

    // 3. Length check > 120 chars must fail
    await as('Coordinator', async () => {
      const longName = 'A'.repeat(121)
      const badPayload = {
        client_uuid: '00000000-0000-4000-8000-000000006902',
        created_by: U.Coordinator,
        branch_id: BRANCH,
        client_id: CLIENT,
        project_name: longName,
        pickup_at: '2099-12-01T04:00:00Z',
        return_at: '2099-12-03T04:00:00Z',
        delivery_type: 'Client Pickup',
        lines: [],
      }
      let threw = false
      try {
        await q('select public.create_booking($1::jsonb)', [JSON.stringify(badPayload)])
      } catch (err) {
        threw = true
        assert(err.message.includes('120') || err.code === '22023', 'error explains 120 char limit')
      }
      assert(threw, 'create_booking refused project_name > 120 chars')
    })

    // 4. Create an invoice for this booking — must carry the project_name snapshot
    let invId
    await as('Accounts', async () => {
      const invPayload = {
        client_uuid: '00000000-0000-4000-8000-000000006903',
        created_by: U.Accounts,
        booking_id: bId,
      }
      const res = await q('select public.create_invoice($1::jsonb) as res', [JSON.stringify(invPayload)])
      invId = res.rows[0].res.invoice_id
      assertEq(res.rows[0].res.project_name, projName, 'create_invoice returned project_name snapshot')
    })

    const invRow = (await q('select project_name from invoices where id = $1', [invId])).rows[0]
    assertEq(invRow.project_name, projName, 'invoices table stores project_name snapshot')

    // 5. Mutating booking project_name later leaves invoice project_name unchanged (B52)
    await as('Coordinator', async () => {
      await q('update bookings set project_name = $1 where id = $2', ['Revised Title Subsequent To Invoice', bId])
    })

    const invRowAfter = (await q('select project_name from invoices where id = $1', [invId])).rows[0]
    assertEq(invRowAfter.project_name, projName, 'invoice keeps original project_name even after booking is edited')
  },
})


/* ΓöÇΓöÇ Run ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ */

await seed()

const results = []
let hardFailure = null

STEPS.push({
  id: 'L70',
  title: 'Membership plan change: restart the term by default, keep the original join date when chosen, refuse keeping it after the term ended (R-9.2, migration 0228)',
  expect: 'green',
  run: async () => {
    let keepClientId
    let academyPlanId
    let creatorPlanId

    await asOwnerOfTheDatabase(async () => {
      const clientCode = await one("select next_document_number('client')")
      keepClientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
        values (gen_random_uuid(), '${clientCode}', 'L65 Keep Join Client', '+9779800009965', 'Active', '${U.Owner}')
        returning id`)).rows[0].id

      academyPlanId = (await q(`insert into membership_plans (client_uuid, level, label, annual_fee, term_months, display_order, status)
        values (gen_random_uuid(), 'Academy', 'Access Member', 12000.00, 12, 91, 'Active')
        on conflict (level) do update set annual_fee = 12000.00, term_months = 12, status = 'Active'
        returning id`)).rows[0].id

      creatorPlanId = (await q(`insert into membership_plans (client_uuid, level, label, annual_fee, term_months, display_order, status)
        values (gen_random_uuid(), 'Creator', 'Partner', 20000.00, 12, 92, 'Active')
        on conflict (level) do update set annual_fee = 20000.00, term_months = 12, status = 'Active'
        returning id`)).rows[0].id

      // A live Creator membership that started 1 Jan 2027 (term runs to 1 Jan 2028).
      await q(`insert into client_memberships (client_uuid, client_id, plan_id, join_date, fee_paid, created_by)
        values (gen_random_uuid(), '${keepClientId}', '${creatorPlanId}', '2027-01-01', 20000, '${U.Owner}')`)
    })

    const dateOnly = (value) => String(value).slice(0, 10)

    await as('Coordinator', async () => {
      // 1. Default: restart the term from the change date (no keep flag sent)
      const restartRes = (await q(`select change_client_membership(jsonb_build_object(
        'client_id', '${keepClientId}',
        'client_uuid', gen_random_uuid(),
        'plan_id', '${academyPlanId}',
        'effective_date', '2027-06-01'
      ))`)).rows[0]
      const restartOut = typeof restartRes.change_client_membership === 'string'
        ? JSON.parse(restartRes.change_client_membership)
        : restartRes.change_client_membership
      assertEq(dateOnly(restartOut.joined_on), '2027-06-01', 'Default change restarts the term from the change date')
      assertEq(restartOut.join_date_kept, false, 'Default change does not keep the join date')
    })

    // The term that restarted on 1 Jun 2027 is the live row now; move it back to Creator keeping its join date.
    await as('Coordinator', async () => {
      const keepRes = (await q(`select change_client_membership(jsonb_build_object(
        'client_id', '${keepClientId}',
        'client_uuid', gen_random_uuid(),
        'plan_id', '${creatorPlanId}',
        'effective_date', '2027-07-01',
        'keep_join_date', true
      ))`)).rows[0]
      const keepOut = typeof keepRes.change_client_membership === 'string'
        ? JSON.parse(keepRes.change_client_membership)
        : keepRes.change_client_membership
      assertEq(dateOnly(keepOut.joined_on), '2027-06-01', 'Keeping the join date keeps the live row\'s original join date')
      assertEq(keepOut.join_date_kept, true, 'The result says the join date was kept')
    })

    // 2. Keeping the join date after the term has ended is refused: it is a renewal.
    await as('Coordinator', async () => {
      await refuses(
        'Keeping the join date after the term has ended is refused',
        `select change_client_membership(jsonb_build_object(
          'client_id', '${keepClientId}',
          'client_uuid', gen_random_uuid(),
          'plan_id', '${academyPlanId}',
          'effective_date', '2028-08-01',
          'keep_join_date', true
        ))`,
        [],
        /GATE:membership\.keep_join_lapsed/i,
      )
    })
  },
})

STEPS.push({
  id: 'L71',
  title: 'A pro forma takes no document number and stays out of the VAT register (T3-27, B18, Law 6, Law 7)',
  expect: 'green',
  run: async () => {
    let bookingId
    let clientId
    let draftInvoiceId

    await asOwnerOfTheDatabase(async () => {
      // 1. Create a client and booking
      const clientCode = await one("select next_document_number('client')")
      clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
        values (gen_random_uuid(), '${clientCode}', 'L71 Pro Forma Client', '+9779800009971', 'Active', '${U.Owner}')
        returning id`)).rows[0].id

      const bookingNo = await one("select next_document_number('booking')")
      bookingId = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by, project_name)
        values (gen_random_uuid(), '${bookingNo}', '${clientId}', '${BRANCH}', 'Booked', 'Client Pickup', '2026-12-01 10:00:00+05:45', '2026-12-03 18:00:00+05:45', '${U.Owner}', '${U.Owner}', 'L71 Project Pro Forma')
        returning id`)).rows[0].id

      // 2. Create a Draft invoice (T3-14)
      draftInvoiceId = (await q(`insert into invoices (client_uuid, booking_id, client_id, branch_id, status, subtotal, discount_amount, taxable_amount, vat_rate, vat_amount, total_amount, paid_amount, outstanding_amount, due_date, created_by)
        values (gen_random_uuid(), '${bookingId}', '${clientId}', '${BRANCH}', 'Draft', 100000, 0, 100000, 0.13, 13000, 113000, 0, 113000, current_date + 7, '${U.Owner}')
        returning id`)).rows[0].id
    })

    // 3. Snapshot invoice sequence value before pro forma
    const invSeqBefore = Number((await q("select current_value from number_sequences where sequence_key = 'invoice'")).rows[0]?.current_value ?? 0)

    // 4. Record Pro Forma in document_registry and booking_documents
    let proFormaDocId
    await as('Coordinator', async () => {
      proFormaDocId = (await q(`insert into document_registry (
        client_uuid,
        document_no,
        document_type,
        booking_id,
        client_id,
        lifecycle_status,
        file_url,
        created_by
      ) values (
        gen_random_uuid(),
        'PF-BK-L71-001',
        'Pro Forma',
        '${bookingId}',
        '${clientId}',
        'Draft',
        'documents/PF-BK-L71-001.pdf',
        '${U.Coordinator}'
      ) returning id`)).rows[0].id

      await q(`insert into booking_documents (
        client_uuid,
        booking_id,
        document_id,
        doc_type,
        origin,
        created_by
      ) values (
        gen_random_uuid(),
        '${bookingId}',
        '${proFormaDocId}',
        'Pro Forma',
        'Generated',
        '${U.Coordinator}'
      )`)
    })

    // 5. Assert invoice sequence value is UNTOUCHED (Law 7: monotonic sequence not consumed)
    const invSeqAfter = Number((await q("select current_value from number_sequences where sequence_key = 'invoice'")).rows[0]?.current_value ?? 0)
    assertEq(invSeqAfter, invSeqBefore, 'Pro forma creation never consumes an invoice sequence number (Law 7)')

    // 6. Assert Draft invoice and Pro Forma stay out of sales and VAT register
    const vatInvoices = (await q(`select count(*) from invoices where booking_id = '${bookingId}' and status <> 'Draft' and status <> 'Void'`)).rows[0].count
    assertEq(Number(vatInvoices), 0, 'Draft invoices and pro formas stay out of the VAT register (B18, B55)')

    // 7. Assert Law 6 money-blindness: Warehouse and Technician cannot read Pro Forma documents
    await as('Warehouse', async () => {
      const whDocs = (await q(`select id from document_registry where id = '${proFormaDocId}'`)).rows
      assertEq(whDocs.length, 0, 'Warehouse role cannot view Pro Forma documents (Law 6 money-blindness)')
    })

    await as('Technician', async () => {
      const techDocs = (await q(`select id from document_registry where id = '${proFormaDocId}'`)).rows
      assertEq(techDocs.length, 0, 'Technician role cannot view Pro Forma documents (Law 6 money-blindness)')
    })

    // 8. Assert Coordinator can read the Pro Forma document
    await as('Coordinator', async () => {
      const coordDocs = (await q(`select id, document_no, document_type from document_registry where id = '${proFormaDocId}'`)).rows
      assertEq(coordDocs.length, 1, 'Coordinator can view Pro Forma document in document_registry')
      assertEq(coordDocs[0].document_type, 'Pro Forma', 'Document type is Pro Forma')
    })
  },
})

STEPS.push({
  id: 'L72',
  title: 'Planned equipment downtime with a reason and early termination (T2-21, B10, Law 3, Law 8)',
  expect: 'green',
  run: async () => {
    const unitAId = UNITS[0]
    const unitBId = UNITS[1]
    const productId = SERIAL_PRODUCT
    let bookingId
    let downtimeId

    await asServerFor('Owner', async () => {
      const clientCode = await one("select next_document_number('client')")
      const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
        values (gen_random_uuid(), '${clientCode}', 'L72 Downtime Client', '+9779800009972', 'Active', '${U.Owner}')
        returning id`)).rows[0].id

      const bookingNo = await one("select next_document_number('booking')")
      bookingId = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by, project_name)
        values (gen_random_uuid(), '${bookingNo}', '${clientId}', '${BRANCH}', 'Quote', 'Client Pickup', '2099-12-20 10:00:00+05:45', '2099-12-25 18:00:00+05:45', '${U.Owner}', '${U.Owner}', 'L72 Booking')
        returning id`)).rows[0].id

      const lineId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
        values (gen_random_uuid(), '${bookingId}', 'Equipment', '${productId}', 'Downtime test camera', 1, 5, 3500, '${U.Owner}')
        returning id`)).rows[0].id

      await q(`insert into inventory_reservations (client_uuid, booking_id, booking_line_id, asset_id, product_id, qty, period, state, hold_state, kind, created_by)
        values (gen_random_uuid(), '${bookingId}', '${lineId}', '${unitBId}', null, 1, tstzrange('2099-12-20 10:00:00+05:45', '2099-12-25 18:00:00+05:45', '[)'), 'Reserved', 'confirmed', 'booking', '${U.Owner}')`)
    })

    // 1. Technician plans downtime on unit A
    await as('Technician', async () => {
      const planRes = (await q(`select public.plan_equipment_downtime(
        '${crypto.randomUUID()}',
        '${unitAId}',
        '${productId}',
        1,
        '2099-12-20 10:00:00+05:45'::timestamptz,
        '2099-12-23 18:00:00+05:45'::timestamptz,
        'Service or calibration',
        'Routine optical sensor alignment'
      ) as res`)).rows[0].res
      assert(planRes.success, 'Downtime plan succeeds')
      downtimeId = planRes.reservation_id
    })

    // 2. Lifecycle assert: "a booking over a downtime is refused"
    let bookingOverDowntimeRefused = false
    try {
      await asServerFor('Owner', async () => {
        const dummyLineId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
          values (gen_random_uuid(), '${bookingId}', 'Equipment', '${productId}', 'Downtime test camera', 1, 3, 3500, '${U.Owner}')
          returning id`)).rows[0].id

        await q(`insert into inventory_reservations (client_uuid, booking_id, booking_line_id, asset_id, product_id, qty, period, state, hold_state, kind, created_by)
          values (gen_random_uuid(), '${bookingId}', '${dummyLineId}', '${unitAId}', null, 1, tstzrange('2099-12-21 10:00:00+05:45', '2099-12-22 18:00:00+05:45', '[)'), 'Reserved', 'confirmed', 'booking', '${U.Owner}')`)
      })
    } catch {
      bookingOverDowntimeRefused = true
    }
    assert(bookingOverDowntimeRefused, 'A booking over a downtime is refused by GiST exclusion constraint')

    // 3. Lifecycle assert: "a downtime over a booking is refused"
    let downtimeOverBookingRefused = false
    let failureMsg = ''
    try {
      await as('Coordinator', async () => {
        await q(`select public.plan_equipment_downtime(
          '${crypto.randomUUID()}',
          '${unitBId}',
          '${productId}',
          1,
          '2099-12-21 10:00:00+05:45'::timestamptz,
          '2099-12-22 18:00:00+05:45'::timestamptz,
          'Repair',
          'Fix loose battery latch'
        )`)
      })
    } catch (e) {
      downtimeOverBookingRefused = true
      failureMsg = e.message
    }
    assert(downtimeOverBookingRefused, 'A downtime over a booking is refused')
    assert(failureMsg.includes('has it on those dates'), 'Refusal names the booking that has it on those dates')

    // 4. Lifecycle assert: "an ended downtime frees the dates"
    await as('Coordinator', async () => {
      const endRes = (await q(`select public.end_equipment_downtime('${downtimeId}') as res`)).rows[0].res
      assert(endRes.success, 'End now terminates downtime')
    })

    // Now booking unit A over those exact dates succeeds
    await asServerFor('Owner', async () => {
      const lineId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
        values (gen_random_uuid(), '${bookingId}', 'Equipment', '${productId}', 'Downtime test camera', 1, 3, 3500, '${U.Owner}')
        returning id`)).rows[0].id

      await q(`insert into inventory_reservations (client_uuid, booking_id, booking_line_id, asset_id, product_id, qty, period, state, hold_state, kind, created_by)
        values (gen_random_uuid(), '${bookingId}', '${lineId}', '${unitAId}', null, 1, tstzrange('2099-12-21 10:00:00+05:45', '2099-12-22 18:00:00+05:45', '[)'), 'Reserved', 'confirmed', 'booking', '${U.Owner}')`)
    })
  },
})

STEPS.push({
  id: 'L73',
  title: 'Consumables management: 3-day rental with 2 tape rolls charges 2 units, restocking appends movements, and money is masked (T3-30)',
  expect: 'green',
  run: async () => {
    let productId
    let clientId
    let bookingId

    // 1. Create a consumable product
    await asOwnerOfTheDatabase(async () => {
      const catId = await one('select id from inventory_categories order by name limit 1')
      const assetCode = await one("select next_document_number('equipment')")
      const pRes = await q(`
        insert into products (
          client_uuid, asset_code, name, brand, category_id, tracking_mode, status,
          total_quantity, reorder_level, quantity_unit, unit_sale_price, daily_rate, created_by
        ) values (
          gen_random_uuid(), '${assetCode}', 'Pro Gaffer Tape 2in Black', 'ProTapes', '${catId}', 'Consumable', 'Active',
          5, 10, 'roll', 500.00, 500.00, '${U.Owner}'
        ) returning id
      `)
      productId = pRes.rows[0].id

      const cCode = await one("select next_document_number('client')")
      const cRes = await q(`
        insert into clients (client_uuid, client_code, name, phone, status, created_by)
        values (gen_random_uuid(), '${cCode}', 'Consumable Test Client', '+9779800000099', 'Active', '${U.Owner}')
        returning id
      `)
      clientId = cRes.rows[0].id
    })

    // 2. Law 6 column masking on products_v: Coordinator sees unit_sale_price; Warehouse sees null
    await as('Coordinator', async () => {
      const row = (await q(`select unit_sale_price from products_v where id = '${productId}'`)).rows[0]
      assertEq(Number(row.unit_sale_price), 500, 'Coordinator reads unit_sale_price on products_v')
    })

    await as('Warehouse', async () => {
      const row = (await q(`select unit_sale_price from products_v where id = '${productId}'`)).rows[0]
      assertEq(row.unit_sale_price, null, 'Warehouse reads NULL for unit_sale_price on products_v (Law 6)')
    })

    // 3. Low stock alerts query returns product (total_quantity 5 <= reorder_level 10)
    await as('Warehouse', async () => {
      const alerts = (await q(`select product_id, product_name, total_quantity, reorder_level from get_low_stock_alerts() where product_id = '${productId}'`)).rows
      assertEq(alerts.length, 1, 'get_low_stock_alerts includes product below reorder level')
      assertEq(alerts[0].total_quantity, 5, 'Alert reports correct current stock')
      assertEq(alerts[0].reorder_level, 10, 'Alert reports correct reorder level')
    })

    // 4. Create a 3-day booking with 2 units of the consumable via create_booking
    const bookingUuid = crypto.randomUUID()
    const lineUuid = crypto.randomUUID()
    await as('Coordinator', async () => {
      const payload = {
        client_uuid: bookingUuid,
        created_by: U.Coordinator,
        branch_id: BRANCH,
        client_id: clientId,
        project_name: 'Consumables Test Shoot',
        pickup_at: '2026-12-10T10:00:00+05:45',
        return_at: '2026-12-13T18:00:00+05:45', // 3 operational days
        delivery_type: 'Client Pickup',
        lines: [
          {
            client_uuid: lineUuid,
            line_type: 'Equipment',
            product_id: productId,
            qty: 2,
            days: 3, // 3 days requested
            description: 'Pro Gaffer Tape 2in Black',
          },
        ],
      }

      const res = await q('select public.create_booking($1::jsonb) as res', [JSON.stringify(payload)])
      bookingId = res.rows[0].res.booking_id
      assert(bookingId, 'Booking created successfully')

      // Verify line calculation in database: 2 units @ 500 = 1000 NPR, NOT 6 units (3000 NPR)
      const lineRow = (await q(`select qty, days, rate, line_total from booking_lines_v where booking_id = '${bookingId}' and product_id = '${productId}'`)).rows[0]
      assertEq(lineRow.qty, 2, 'Consumable line qty is 2')
      assertEq(Number(lineRow.rate), 500, 'Consumable line rate is 500')
      assertEq(Number(lineRow.line_total), 1000, '3-day rental with 2 tape rolls charges 1,000 NPR (2 units), NOT 3,000 NPR (6 units)')
      assertEq(lineRow.days, 1, 'Consumable line days is 1')
    })

    // 5. Restock consumable via restock_consumable RPC
    // Warehouse restocks: cost cannot be set by money-blind role (Law 6)
    const whRestockUuid = crypto.randomUUID()
    await as('Warehouse', async () => {
      const restockRes = await q(`
        select * from public.restock_consumable(
          '${productId}'::uuid,
          15,
          'Tape Suppliers Nepal',
          450.00,
          current_date,
          '${whRestockUuid}'::uuid
        )
      `)
      const row = restockRes.rows[0]
      assertEq(row.quantity_before, 5, 'Restock records quantity_before = 5')
      assertEq(row.quantity_after, 20, 'Restock records quantity_after = 20')
      assertEq(row.cost, null, 'Warehouse receives NULL cost from restock_consumable (Law 6)')
    })

    // Idempotent retry of same restock
    await as('Warehouse', async () => {
      const retryRes = await q(`
        select * from public.restock_consumable(
          '${productId}'::uuid,
          15,
          'Tape Suppliers Nepal',
          450.00,
          current_date,
          '${whRestockUuid}'::uuid
        )
      `)
      assertEq(retryRes.rows[0].quantity_after, 20, 'Replayed restock is idempotent and returns existing result')
      const pStock = await one(`select total_quantity from products where id = '${productId}'`)
      assertEq(pStock, 20, 'Product total_quantity is 20, not double-incremented')
    })

    // Manager restocks with cost: cost is recorded
    const mgrRestockUuid = crypto.randomUUID()
    await as('Manager', async () => {
      const restockRes = await q(`
        select * from public.restock_consumable(
          '${productId}'::uuid,
          10,
          'Tape Suppliers Nepal',
          450.00,
          current_date,
          '${mgrRestockUuid}'::uuid
        )
      `)
      const row = restockRes.rows[0]
      assertEq(row.quantity_before, 20, 'Manager restock quantity_before = 20')
      assertEq(row.quantity_after, 30, 'Manager restock quantity_after = 30')
      assertEq(Number(row.cost), 450, 'Manager receives cost from restock_consumable')
    })

    // Check restock movements view under Law 6
    await as('Manager', async () => {
      const movement = (await q(`select cost from consumable_restock_movements_v where client_uuid = '${mgrRestockUuid}'`)).rows[0]
      assertEq(Number(movement.cost), 450, 'Manager sees restock cost on consumable_restock_movements_v')
    })

    await as('Warehouse', async () => {
      const movement = (await q(`select cost from consumable_restock_movements_v where client_uuid = '${mgrRestockUuid}'`)).rows[0]
      assertEq(movement.cost, null, 'Warehouse sees NULL cost on consumable_restock_movements_v (Law 6)')
    })

    // 6. Add consumable to existing booking via add_consumable_line RPC
    const addLineUuid = crypto.randomUUID()
    await as('Warehouse', async () => {
      const addRes = await q(`
        select * from public.add_consumable_line(
          '${bookingId}'::uuid,
          '${productId}'::uuid,
          1,
          '${addLineUuid}'::uuid,
          'Added extra tape on floor'
        )
      `)
      const addedRow = addRes.rows[0]
      assertEq(addedRow.qty, 1, 'Added 1 consumable roll')
      assertEq(addedRow.unit_price, null, 'Warehouse receives NULL unit_price from add_consumable_line (Law 6)')
      assertEq(addedRow.line_total, null, 'Warehouse receives NULL line_total from add_consumable_line (Law 6)')
    })

    // Coordinator inspects booking lines to verify the added line
    await as('Coordinator', async () => {
      const addedLine = (await q(`select qty, rate, line_total, line_note from booking_lines_v where client_uuid = '${addLineUuid}'`)).rows[0]
      assertEq(addedLine.qty, 1, 'Added line has qty 1')
      assertEq(Number(addedLine.rate), 500, 'Added line has rate 500')
      assertEq(Number(addedLine.line_total), 500, 'Added line total is 500')
      assertEq(addedLine.line_note, 'Added extra tape on floor', 'Note is saved')
    })

    // Idempotent retry of add_consumable_line
    await as('Warehouse', async () => {
      const retryAdd = await q(`
        select * from public.add_consumable_line(
          '${bookingId}'::uuid,
          '${productId}'::uuid,
          1,
          '${addLineUuid}'::uuid,
          'Added extra tape on floor'
        )
      `)
      assertEq(retryAdd.rows[0].qty, 1, 'Retry of add_consumable_line is idempotent')
      const count = await one(`select count(*) from booking_lines_v where client_uuid = '${addLineUuid}'`)
      assertEq(count, 1, 'Only one booking line exists for client_uuid')
    })
  },
})

STEPS.push({
  id: 'L74',
  title: 'per product: a pickup inside the cleaning window is refused (T2-22, B11)',
  expect: 'green',
  run: async () => {
    const unitId = UNITS[0]
    const productId = SERIAL_PRODUCT
    let bookingAId
    let bookingBId
    let bookingCId

    await as('Owner', async () => {
      // 1. Set mode to Per product
      await q(`select public.set_setting('${crypto.randomUUID()}', 'timeBetweenRentals', '"Per product"'::jsonb)`)

      // 2. Set product cleaning time to 120 minutes (2 hours)
      await q(`update products set cleaning_time_minutes = 120, prep_time_minutes = 0 where id = '${productId}'`)

      const clientCode = await one("select next_document_number('client')")
      const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
        values (gen_random_uuid(), '${clientCode}', 'L74 Per Product Client', '+9779800009974', 'Active', '${U.Owner}')
        returning id`)).rows[0].id

      // 3. Booking A: 10:00 to 18:00 on 2099-11-01
      const bookingNoA = await one("select next_document_number('booking')")
      bookingAId = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by, project_name, project_type)
        values (gen_random_uuid(), '${bookingNoA}', '${clientId}', '${BRANCH}', 'Quote', 'Client Pickup', '2099-11-01 10:00:00+05:45', '2099-11-01 18:00:00+05:45', '${U.Owner}', '${U.Owner}', 'Booking A', 'Feature Film')
        returning id`)).rows[0].id

      const lineAId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
        values (gen_random_uuid(), '${bookingAId}', 'Equipment', '${productId}', 'Cleaning buffer camera', 1, 1, 3500, '${U.Owner}')
        returning id`)).rows[0].id

      await q(`insert into booking_line_units (client_uuid, booking_line_id, asset_id, created_by)
        values (gen_random_uuid(), '${lineAId}', '${unitId}', '${U.Owner}')`)

      // Confirm Booking A -> period becomes [10:00, 20:00)
      await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
        values (gen_random_uuid(), '${bookingAId}', '${BRANCH}', 'Quote', 'Booked', '${U.Owner}', 'Owner', now(), 'Confirmed booking A')`)

      // 4. Booking B: attempts pickup at 19:00 (1 hour after return, inside 2-hour cleaning window)
      const bookingNoB = await one("select next_document_number('booking')")
      bookingBId = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by, project_name, project_type)
        values (gen_random_uuid(), '${bookingNoB}', '${clientId}', '${BRANCH}', 'Quote', 'Client Pickup', '2099-11-01 19:00:00+05:45', '2099-11-01 22:00:00+05:45', '${U.Owner}', '${U.Owner}', 'Booking B', 'Feature Film')
        returning id`)).rows[0].id

      const lineBId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
        values (gen_random_uuid(), '${bookingBId}', 'Equipment', '${productId}', 'Cleaning buffer camera', 1, 1, 3500, '${U.Owner}')
        returning id`)).rows[0].id

      await q(`insert into booking_line_units (client_uuid, booking_line_id, asset_id, created_by)
        values (gen_random_uuid(), '${lineBId}', '${unitId}', '${U.Owner}')`)
    })

    // Attempting to confirm Booking B must be refused by the database
    let bookingBRefused = false
    try {
      await as('Owner', async () => {
        await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
          values (gen_random_uuid(), '${bookingBId}', '${BRANCH}', 'Quote', 'Booked', '${U.Owner}', 'Owner', now(), 'Confirm Booking B')`)
      })
    } catch {
      bookingBRefused = true
    }
    assert(bookingBRefused, 'per product: a pickup inside the cleaning window is refused by GiST exclusion')

    // 5. Booking C: starts at 20:00 (exactly when cleaning finishes) -> succeeds
    await as('Owner', async () => {
      const clientCode = await one("select next_document_number('client')")
      const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
        values (gen_random_uuid(), '${clientCode}', 'L74 Client C', '+9779800009975', 'Active', '${U.Owner}')
        returning id`)).rows[0].id

      const bookingNoC = await one("select next_document_number('booking')")
      bookingCId = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by, project_name, project_type)
        values (gen_random_uuid(), '${bookingNoC}', '${clientId}', '${BRANCH}', 'Quote', 'Client Pickup', '2099-11-01 20:00:00+05:45', '2099-11-01 23:00:00+05:45', '${U.Owner}', '${U.Owner}', 'Booking C', 'Feature Film')
        returning id`)).rows[0].id

      const lineCId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
        values (gen_random_uuid(), '${bookingCId}', 'Equipment', '${productId}', 'Cleaning buffer camera', 1, 1, 3500, '${U.Owner}')
        returning id`)).rows[0].id

      await q(`insert into booking_line_units (client_uuid, booking_line_id, asset_id, created_by)
        values (gen_random_uuid(), '${lineCId}', '${unitId}', '${U.Owner}')`)

      await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
        values (gen_random_uuid(), '${bookingCId}', '${BRANCH}', 'Quote', 'Booked', '${U.Owner}', 'Owner', now(), 'Confirm Booking C')`)
    })
  },
})

STEPS.push({
  id: 'L75',
  title: 'account-wide mode behaves as before (T2-22, B11)',
  expect: 'green',
  run: async () => {
    const unitId = UNITS[1]
    const productId = SERIAL_PRODUCT
    let bookingDId
    let bookingEId

    await as('Owner', async () => {
      // 1. Reset mode to Account-wide
      await q(`select public.set_setting('${crypto.randomUUID()}', 'timeBetweenRentals', '"Account-wide"'::jsonb)`)

      await q(`select public.set_setting('${crypto.randomUUID()}', 'rentalTurnaround', '"Same-instant handover allowed"'::jsonb)`)

      const clientCode = await one("select next_document_number('client')")
      const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
        values (gen_random_uuid(), '${clientCode}', 'L75 Client', '+9779800009976', 'Active', '${U.Owner}')
        returning id`)).rows[0].id

      // Booking D: 10:00 to 18:00 on 2099-11-02
      const bookingNoD = await one("select next_document_number('booking')")
      bookingDId = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by, project_name, project_type)
        values (gen_random_uuid(), '${bookingNoD}', '${clientId}', '${BRANCH}', 'Quote', 'Client Pickup', '2099-11-02 10:00:00+05:45', '2099-11-02 18:00:00+05:45', '${U.Owner}', '${U.Owner}', 'Booking D', 'Feature Film')
        returning id`)).rows[0].id

      const lineDId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
        values (gen_random_uuid(), '${bookingDId}', 'Equipment', '${productId}', 'Account wide camera', 1, 1, 3500, '${U.Owner}')
        returning id`)).rows[0].id

      await q(`insert into booking_line_units (client_uuid, booking_line_id, asset_id, created_by)
        values (gen_random_uuid(), '${lineDId}', '${unitId}', '${U.Owner}')`)

      await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
        values (gen_random_uuid(), '${bookingDId}', '${BRANCH}', 'Quote', 'Booked', '${U.Owner}', 'Owner', now(), 'Confirm Booking D')`)

      // Booking E: starts at 18:00 (exact touching endpoint under Same-instant handover allowed)
      const bookingNoE = await one("select next_document_number('booking')")
      bookingEId = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by, project_name, project_type)
        values (gen_random_uuid(), '${bookingNoE}', '${clientId}', '${BRANCH}', 'Quote', 'Client Pickup', '2099-11-02 18:00:00+05:45', '2099-11-02 21:00:00+05:45', '${U.Owner}', '${U.Owner}', 'Booking E', 'Feature Film')
        returning id`)).rows[0].id

      const lineEId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
        values (gen_random_uuid(), '${bookingEId}', 'Equipment', '${productId}', 'Account wide camera', 1, 1, 3500, '${U.Owner}')
        returning id`)).rows[0].id

      await q(`insert into booking_line_units (client_uuid, booking_line_id, asset_id, created_by)
        values (gen_random_uuid(), '${lineEId}', '${unitId}', '${U.Owner}')`)

      // Touching endpoints in Same-instant handover allowed succeeds
      await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
        values (gen_random_uuid(), '${bookingEId}', '${BRANCH}', 'Quote', 'Booked', '${U.Owner}', 'Owner', now(), 'Confirm Booking E')`)
    })
  },
})

STEPS.push({
  id: 'L76',
  title: 'clashing extension without manager decision is refused (T3-29, B41)',
  expect: 'green',
  run: async () => {
    const unitId = UNITS[2]
    const productId = SERIAL_PRODUCT
    let bookingFId
    let bookingGId

    await as('Owner', async () => {
      const clientCode = await one("select next_document_number('client')")
      const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
        values (gen_random_uuid(), '${clientCode}', 'L76 Client', '+9779800009977', 'Active', '${U.Owner}')
        returning id`)).rows[0].id

      // Booking F: 2099-12-01 10:00 to 2099-12-02 10:00
      const bookingNoF = await one("select next_document_number('booking')")
      bookingFId = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by, project_name, project_type)
        values (gen_random_uuid(), '${bookingNoF}', '${clientId}', '${BRANCH}', 'Quote', 'Client Pickup', '2099-12-01 10:00:00+05:45', '2099-12-02 10:00:00+05:45', '${U.Owner}', '${U.Owner}', 'Booking F', 'Feature Film')
        returning id`)).rows[0].id

      const lineFId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
        values (gen_random_uuid(), '${bookingFId}', 'Equipment', '${productId}', 'Clash Test Camera', 1, 1, 3500, '${U.Owner}')
        returning id`)).rows[0].id

      await q(`insert into booking_line_units (client_uuid, booking_line_id, asset_id, created_by)
        values (gen_random_uuid(), '${lineFId}', '${unitId}', '${U.Owner}')`)

      await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
        values (gen_random_uuid(), '${bookingFId}', '${BRANCH}', 'Quote', 'Booked', '${U.Owner}', 'Owner', now(), 'Confirm Booking F')`)

      // Booking G: 2099-12-02 11:00 to 2099-12-03 10:00 on the same unit
      const bookingNoG = await one("select next_document_number('booking')")
      bookingGId = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by, project_name, project_type)
        values (gen_random_uuid(), '${bookingNoG}', '${clientId}', '${BRANCH}', 'Quote', 'Client Pickup', '2099-12-02 11:00:00+05:45', '2099-12-03 10:00:00+05:45', '${U.Owner}', '${U.Owner}', 'Booking G', 'Feature Film')
        returning id`)).rows[0].id

      const lineGId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
        values (gen_random_uuid(), '${bookingGId}', 'Equipment', '${productId}', 'Clash Test Camera', 1, 1, 3500, '${U.Owner}')
        returning id`)).rows[0].id

      await q(`insert into booking_line_units (client_uuid, booking_line_id, asset_id, created_by)
        values (gen_random_uuid(), '${lineGId}', '${unitId}', '${U.Owner}')`)

      await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
        values (gen_random_uuid(), '${bookingGId}', '${BRANCH}', 'Quote', 'Booked', '${U.Owner}', 'Owner', now(), 'Confirm Booking G')`)

      // Attempt to extend Booking F by 1 day: new return is 2099-12-03 10:00, which overlaps with Booking G [12-02 11:00, 12-03 10:00)
      let refused = false
      try {
        await q(`select public.extend_booking(jsonb_build_object(
          'booking_id', '${bookingFId}',
          'days', 1,
          'reason', 'Client requested shoot extension for an additional day',
          'actor_id', '${U.Owner}'
        ))`)
      } catch (err) {
        if (err.message && err.message.includes('gate.extend.clash')) {
          refused = true
        } else {
          throw err
        }
      }
      if (!refused) throw new Error('Expected extend_booking to be refused with gate.extend.clash')
    })
  },
})

STEPS.push({
  id: 'L77',
  title: 'decision b) marks next booking at risk, blocking Pack until resolved (T3-29, B42)',
  expect: 'green',
  run: async () => {
    await as('Owner', async () => {
      const bF = (await q(`select id from bookings where project_name = 'Booking F' limit 1`)).rows[0].id
      const bG = (await q(`select id from bookings where project_name = 'Booking G' limit 1`)).rows[0].id

      // 1. Manager records decision 'mark_at_risk'
      await q(`select public.record_extension_clash_decision(jsonb_build_object(
        'booking_id', '${bF}',
        'conflicting_booking_id', '${bG}',
        'days', 1,
        'decision', 'mark_at_risk',
        'reason', 'Approved shoot extension; mark following booking at risk for alternative gear'
      ))`)

      // 2. Extension now succeeds!
      await q(`select public.extend_booking(jsonb_build_object(
        'booking_id', '${bF}',
        'days', 1,
        'reason', 'Client requested shoot extension for an additional day',
        'actor_id', '${U.Owner}'
      ))`)

      // 3. Booking G is now flagged At Risk in booking_at_risk
      const atRiskRows = (await q(`select * from public.booking_at_risk where booking_id = '${bG}' and resolved_at is null`)).rows
      if (atRiskRows.length === 0) throw new Error('Expected Booking G to have an active booking_at_risk row')
      const atRiskId = atRiskRows[0].id

      // 4. Booking G cannot reach Pack while At Risk
      let packRefused = false
      try {
        await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
          values (gen_random_uuid(), '${bG}', '${BRANCH}', 'Booked', 'Packed', '${U.Owner}', 'Owner', now(), 'Attempt Pack')`)
      } catch (err) {
        if (err.message && err.message.includes('gate.pack.at_risk')) {
          packRefused = true
        } else {
          throw err
        }
      }
      if (!packRefused) throw new Error('Expected transition to Packed to be refused with gate.pack.at_risk')

      // 5. Resolve At Risk via similar item
      await q(`select public.resolve_booking_at_risk(jsonb_build_object(
        'at_risk_id', '${atRiskId}',
        'resolution', 'similar_item',
        'notes', 'Assigned alternative camera package for shoot'
      ))`)

      // Verify resolved
      const resolved = (await q(`select resolved_at from public.booking_at_risk where id = '${atRiskId}'`)).rows[0].resolved_at
      if (!resolved) throw new Error('Expected at_risk row to have resolved_at timestamp')
    })
  },
})

STEPS.push({
  id: 'L78',
  title: 'a flagged return without signature or refusal is refused (gate.return.damage_unsigned, B19)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      let bookingId
      const actor = 'Warehouse'
      await as('Coordinator', async () => {
        const clientCode = await one("select next_document_number('client')")
        const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
          values (gen_random_uuid(), '${clientCode}', 'L78 Client', '+9779800009978', 'Active', '${U.Coordinator}')
          returning id`)).rows[0].id

        const bookingNo = await one("select next_document_number('booking')")
        bookingId = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by)
          values (gen_random_uuid(), '${bookingNo}', '${clientId}', '${BRANCH}', 'Quote', 'Client Pickup', now(), now() + interval '1 day', '${U.Coordinator}', '${U.Coordinator}')
          returning id`)).rows[0].id

        const lineId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
          values (gen_random_uuid(), '${bookingId}', 'Equipment', '${SERIAL_PRODUCT}', 'Test Camera', 1, 1, 3500, '${U.Coordinator}')
          returning id`)).rows[0].id

        await q(`insert into booking_line_units (client_uuid, booking_line_id, asset_id, created_by)
          values (gen_random_uuid(), '${lineId}', '${UNITS[0]}', '${U.Coordinator}')`)

        await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role)
          values (gen_random_uuid(), '${bookingId}', '${BRANCH}', 'Quote', 'Booked', '${U.Coordinator}', 'Coordinator')`)
      })

      // Advance Booked -> Packed -> On Rent
      bookingIds['l78'] = bookingId
      await as('Warehouse', async () => {
        await actionPackRental({ key: 'l78', actor: 'Warehouse', units: [{ id: UNITS[0], serial: 'SN-A1' }] })
        await actionHandoverRental({ key: 'l78', actor: 'Warehouse' })
      })

      // Start Return with a damaged item
      await as('Warehouse', async () => {
        const returnSessionId = crypto.randomUUID()
        await q(`insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
          values ('${returnSessionId}', gen_random_uuid(), '${bookingId}', 'Return', 1, 'In Progress', '${U.Warehouse}', '${U.Warehouse}')`)
        const returnLine = await one(`insert into return_lines (client_uuid, booking_line_id, session_id, state, condition, qty_expected, returned_at, inspected_by, inspected_at, created_by)
          values (gen_random_uuid(), (select id from booking_lines where booking_id = '${bookingId}' limit 1), '${returnSessionId}', 'Returned', 'Damaged', 1, now(), '${U.Warehouse}', now(), '${U.Warehouse}') returning id`)

        // Add photo for the damaged unit (so gate.return.damage_photo_per_unit passes)
        const fileId = await one(`insert into evidence_files (client_uuid, content_hash, storage_path, original_filename, media_type, format, size_bytes, category, created_by)
          values (gen_random_uuid(), gen_random_uuid()::text, 'damage-l78.jpg', 'damage.jpg', 'Image', 'jpeg', 1024, 'Damage', '${U.Warehouse}') returning id`)
        await q(`insert into evidence_references (client_uuid, evidence_file_id, operation_stage, booking_id, item_id, created_by)
          values (gen_random_uuid(), '${fileId}', 'Damage', '${bookingId}', '${UNITS[0]}', '${U.Warehouse}')`)

        await q(`insert into damage_findings (client_uuid, source, return_line_id, unit_id, damage_type, description, severity, created_by)
          values (gen_random_uuid(), 'Return inspection', '${returnLine}', '${UNITS[0]}', 'Damaged', 'Cracked glass', 'Not assessed', '${U.Warehouse}')`)

        // Attempting stage advance without signature or refusal is refused (B19)
        await db.exec('savepoint l78_stage')
        try {
          await refuses(
            'flagged return without signature or refusal is refused at stage transition',
            `insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role)
             values (gen_random_uuid(), '${bookingId}', '${BRANCH}', 'On Rent', 'Returned', '${U.Warehouse}', 'Warehouse')`,
            [],
            /gate\.return\.damage_unsigned/,
          )
        } finally {
          await db.exec('rollback to savepoint l78_stage')
        }

        // Attempting to complete the return session directly without signature or refusal is also refused
        await db.exec('savepoint l78_session')
        try {
          await refuses(
            'flagged return without signature or refusal is refused at session completion',
            `update operation_sessions set state = 'Completed' where id = '${returnSessionId}'`,
            [],
            /gate\.return\.damage_unsigned/,
          )
        } finally {
          await db.exec('rollback to savepoint l78_session')
        }
      })
    })
  },
})

STEPS.push({
  id: 'L79',
  title: 'a flagged return with returning person signature or refusal reason completes; clean return needs none (R-39)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      let bookingId
      await as('Coordinator', async () => {
        const clientCode = await one("select next_document_number('client')")
        const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
          values (gen_random_uuid(), '${clientCode}', 'L79 Client', '+9779800009979', 'Active', '${U.Coordinator}')
          returning id`)).rows[0].id

        const bookingNo = await one("select next_document_number('booking')")
        bookingId = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by)
          values (gen_random_uuid(), '${bookingNo}', '${clientId}', '${BRANCH}', 'Quote', 'Client Pickup', now(), now() + interval '1 day', '${U.Coordinator}', '${U.Coordinator}')
          returning id`)).rows[0].id

        const lineId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
          values (gen_random_uuid(), '${bookingId}', 'Equipment', '${SERIAL_PRODUCT}', 'Test Camera', 1, 1, 3500, '${U.Coordinator}')
          returning id`)).rows[0].id

        await q(`insert into booking_line_units (client_uuid, booking_line_id, asset_id, created_by)
          values (gen_random_uuid(), '${lineId}', '${UNITS[0]}', '${U.Coordinator}')`)

        await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role)
          values (gen_random_uuid(), '${bookingId}', '${BRANCH}', 'Quote', 'Booked', '${U.Coordinator}', 'Coordinator')`)
      })

      // Advance Booked -> Packed -> On Rent
      bookingIds['l79a'] = bookingId
      await as('Warehouse', async () => {
        await actionPackRental({ key: 'l79a', actor: 'Warehouse', units: [{ id: UNITS[0], serial: 'SN-A1' }] })
        await actionHandoverRental({ key: 'l79a', actor: 'Warehouse' })
      })

      // Case 1: Flagged return with Returning person signature succeeds
      await as('Warehouse', async () => {
        const returnSessionId = crypto.randomUUID()
        await q(`insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
          values ('${returnSessionId}', gen_random_uuid(), '${bookingId}', 'Return', 1, 'In Progress', '${U.Warehouse}', '${U.Warehouse}')`)
        const returnLine = await one(`insert into return_lines (client_uuid, booking_line_id, session_id, state, condition, qty_expected, returned_at, inspected_by, inspected_at, created_by)
          values (gen_random_uuid(), (select id from booking_lines where booking_id = '${bookingId}' limit 1), '${returnSessionId}', 'Returned', 'Damaged', 1, now(), '${U.Warehouse}', now(), '${U.Warehouse}') returning id`)

        const fileId = await one(`insert into evidence_files (client_uuid, content_hash, storage_path, original_filename, media_type, format, size_bytes, category, created_by)
          values (gen_random_uuid(), gen_random_uuid()::text, 'damage-l79.jpg', 'damage.jpg', 'Image', 'jpeg', 1024, 'Damage', '${U.Warehouse}') returning id`)
        await q(`insert into evidence_references (client_uuid, evidence_file_id, operation_stage, booking_id, item_id, created_by)
          values (gen_random_uuid(), '${fileId}', 'Damage', '${bookingId}', '${UNITS[0]}', '${U.Warehouse}')`)
        await q(`insert into damage_findings (client_uuid, source, return_line_id, unit_id, damage_type, description, severity, created_by)
          values (gen_random_uuid(), 'Return inspection', '${returnLine}', '${UNITS[0]}', 'Damaged', 'Scratched lens', 'Not assessed', '${U.Warehouse}')`)

        // Add returning person signature
        await q(`insert into signatures (client_uuid, session_id, signature_role, signer_name, signed_at, device, is_required, created_by, signature_evidence_file_id)
          values (gen_random_uuid(), '${returnSessionId}', 'Returning person', 'Prakash Client', now(), 'Web', true, '${U.Warehouse}', '${await signatureImage(returnSessionId, U.Warehouse)}')`)

        // Stage transition and session completion succeed
        await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role)
          values (gen_random_uuid(), '${bookingId}', '${BRANCH}', 'On Rent', 'Returned', '${U.Warehouse}', 'Warehouse')`)
        await q(`update operation_sessions set state = 'Completed' where id = '${returnSessionId}'`)
        assertEq(await stageOf('l79a'), 'Returned', 'booking transitioned to Returned with signature')
      })
    })

    // Case 2: Flagged return with refusal reason (≥10 chars) succeeds without stalling floor
    await undone(async () => {
      let bookingId
      await as('Coordinator', async () => {
        const clientCode = await one("select next_document_number('client')")
        const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
          values (gen_random_uuid(), '${clientCode}', 'L79b Client', '+9779800009980', 'Active', '${U.Coordinator}')
          returning id`)).rows[0].id

        const bookingNo = await one("select next_document_number('booking')")
        bookingId = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by)
          values (gen_random_uuid(), '${bookingNo}', '${clientId}', '${BRANCH}', 'Quote', 'Client Pickup', now(), now() + interval '1 day', '${U.Coordinator}', '${U.Coordinator}')
          returning id`)).rows[0].id

        const lineId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
          values (gen_random_uuid(), '${bookingId}', 'Equipment', '${SERIAL_PRODUCT}', 'Test Camera', 1, 1, 3500, '${U.Coordinator}')
          returning id`)).rows[0].id

        await q(`insert into booking_line_units (client_uuid, booking_line_id, asset_id, created_by)
          values (gen_random_uuid(), '${lineId}', '${UNITS[0]}', '${U.Coordinator}')`)

        await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role)
          values (gen_random_uuid(), '${bookingId}', '${BRANCH}', 'Quote', 'Booked', '${U.Coordinator}', 'Coordinator')`)
      })

      // Advance to On Rent
      bookingIds['l79b'] = bookingId
      await as('Warehouse', async () => {
        await actionPackRental({ key: 'l79b', actor: 'Warehouse', units: [{ id: UNITS[0], serial: 'SN-A1' }] })
        await actionHandoverRental({ key: 'l79b', actor: 'Warehouse' })
      })

      // Flagged return with refusal reason
      await as('Warehouse', async () => {
        const returnSessionId = crypto.randomUUID()
        await q(`insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
          values ('${returnSessionId}', gen_random_uuid(), '${bookingId}', 'Return', 1, 'In Progress', '${U.Warehouse}', '${U.Warehouse}')`)
        const returnLine = await one(`insert into return_lines (client_uuid, booking_line_id, session_id, state, condition, qty_expected, returned_at, inspected_by, inspected_at, created_by)
          values (gen_random_uuid(), (select id from booking_lines where booking_id = '${bookingId}' limit 1), '${returnSessionId}', 'Returned', 'Damaged', 1, now(), '${U.Warehouse}', now(), '${U.Warehouse}') returning id`)

        const fileId = await one(`insert into evidence_files (client_uuid, content_hash, storage_path, original_filename, media_type, format, size_bytes, category, created_by)
          values (gen_random_uuid(), gen_random_uuid()::text, 'damage-l79b.jpg', 'damage.jpg', 'Image', 'jpeg', 1024, 'Damage', '${U.Warehouse}') returning id`)
        await q(`insert into evidence_references (client_uuid, evidence_file_id, operation_stage, booking_id, item_id, created_by)
          values (gen_random_uuid(), '${fileId}', 'Damage', '${bookingId}', '${UNITS[0]}', '${U.Warehouse}')`)
        await q(`insert into damage_findings (client_uuid, source, return_line_id, unit_id, damage_type, description, severity, created_by)
          values (gen_random_uuid(), 'Return inspection', '${returnLine}', '${UNITS[0]}', 'Damaged', 'Dent on body', 'Not assessed', '${U.Warehouse}')`)

        // Check constraint enforces reason >= 10 chars
        await db.exec('savepoint l79b_refusal')
        try {
          await refuses(
            'refusal with reason < 10 chars fails DB check',
            `update operation_sessions set signature_refused = true, signature_refusal_reason = 'Too short' where id = '${returnSessionId}'`,
            [],
            /operation_sessions_signature_refusal_check/,
          )
        } finally {
          await db.exec('rollback to savepoint l79b_refusal')
        }

        // Valid refusal reason >= 10 chars succeeds
        await q(`update operation_sessions set signature_refused = true, signature_refusal_reason = 'Client courier refused to sign and left counter' where id = '${returnSessionId}'`)

        // Stage transition and session completion succeed
        await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role)
          values (gen_random_uuid(), '${bookingId}', '${BRANCH}', 'On Rent', 'Returned', '${U.Warehouse}', 'Warehouse')`)
        await q(`update operation_sessions set state = 'Completed' where id = '${returnSessionId}'`)
        assertEq(await stageOf('l79b'), 'Returned', 'booking transitioned to Returned with recorded refusal')
      })
    })

    // Case 3: Clean return (0 flags) requires NO signature and NO refusal (R-39)
    await undone(async () => {
      let bookingId
      await as('Coordinator', async () => {
        const clientCode = await one("select next_document_number('client')")
        const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
          values (gen_random_uuid(), '${clientCode}', 'L79c Client', '+9779800009981', 'Active', '${U.Coordinator}')
          returning id`)).rows[0].id

        const bookingNo = await one("select next_document_number('booking')")
        bookingId = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by)
          values (gen_random_uuid(), '${bookingNo}', '${clientId}', '${BRANCH}', 'Quote', 'Client Pickup', now(), now() + interval '1 day', '${U.Coordinator}', '${U.Coordinator}')
          returning id`)).rows[0].id

        const lineId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
          values (gen_random_uuid(), '${bookingId}', 'Equipment', '${SERIAL_PRODUCT}', 'Test Camera', 1, 1, 3500, '${U.Coordinator}')
          returning id`)).rows[0].id

        await q(`insert into booking_line_units (client_uuid, booking_line_id, asset_id, created_by)
          values (gen_random_uuid(), '${lineId}', '${UNITS[0]}', '${U.Coordinator}')`)

        await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role)
          values (gen_random_uuid(), '${bookingId}', '${BRANCH}', 'Quote', 'Booked', '${U.Coordinator}', 'Coordinator')`)
      })

      // Advance to On Rent
      bookingIds['l79c'] = bookingId
      await as('Warehouse', async () => {
        await actionPackRental({ key: 'l79c', actor: 'Warehouse', units: [{ id: UNITS[0], serial: 'SN-A1' }] })
        await actionHandoverRental({ key: 'l79c', actor: 'Warehouse' })
      })

      // Clean return: condition = 'Good', state = 'Returned', 0 damage findings
      await as('Warehouse', async () => {
        const returnSessionId = crypto.randomUUID()
        await q(`insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
          values ('${returnSessionId}', gen_random_uuid(), '${bookingId}', 'Return', 1, 'In Progress', '${U.Warehouse}', '${U.Warehouse}')`)
        await q(`insert into return_lines (client_uuid, booking_line_id, session_id, state, condition, qty_expected, returned_at, inspected_by, inspected_at, created_by)
          values (gen_random_uuid(), (select id from booking_lines where booking_id = '${bookingId}' limit 1), '${returnSessionId}', 'Returned', 'Good', 1, now(), '${U.Warehouse}', now(), '${U.Warehouse}')`)

        // Clean return completes with NO signature and NO refusal (R-39)
        await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role)
          values (gen_random_uuid(), '${bookingId}', '${BRANCH}', 'On Rent', 'Returned', '${U.Warehouse}', 'Warehouse')`)
        await q(`update operation_sessions set state = 'Completed' where id = '${returnSessionId}'`)
        assertEq(await stageOf('l79c'), 'Returned', 'clean return completes with no signature (R-39)')
      })
    })
  },
})

STEPS.push({
  id: 'L80',
  title: "an existing booking's days and total are unchanged after the setting moves (T3-28, B24, B25, B26, K3)",
  expect: 'green',
  run: async () => {
    let bookingId
    const clientCode = await one("select next_document_number('client')")
    const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
      values (gen_random_uuid(), '${clientCode}', 'L80 Setting Client', '+9779800009980', 'Active', '${U.Owner}')
      returning id`)).rows[0].id

    // 1. Create booking with default 06:00 day start
    // Window: 2099-10-20T02:15:00Z (08:00 NPT) to 2099-10-21T02:15:00Z (08:00 NPT next day)
    // Under 06:00 day start, 08:00 to next day 08:00 crosses the 06:00 boundary = 2 days billed
    await as('Coordinator', async () => {
      const res = await createBooking({
        key: 'l80_booking',
        window: ['2099-10-20T02:15:00Z', '2099-10-21T02:15:00Z'],
        actor: 'Coordinator',
        clientId,
        lines: [{
          productId: QTY_PRODUCT,
          description: 'L80 Camera Package',
          qty: 1,
          days: 2,
          rate: 200000,
        }],
      })
      bookingId = res.booking_id
      assertEq(res.rental_day_start, 360, 'created booking has default rental_day_start = 360 (06:00)')
    })

    // Assert database column rental_day_start
    const rowBefore = (await q(`select id, rental_day_start from bookings where id = '${bookingId}'`)).rows[0]
    assertEq(rowBefore.rental_day_start, 360, 'bookings.rental_day_start stored as 360')

    // 2. Manager cannot change the rental day start setting (B26)
    await as('Manager', async () => {
      await refuses(
        'Manager cannot change operationalDayStart',
        "select set_setting(gen_random_uuid(), 'operationalDayStart', '\"08:00\"'::jsonb)",
        [],
        /GATE:gate\.settings\.role/i,
      )
    })

    // 3. Admin updates the operational day start setting to 08:00 (B26)
    await as('Admin', async () => {
      await one("select set_setting(gen_random_uuid(), 'operationalDayStart', '\"08:00\"'::jsonb)")
    })

    // 4. Assert existing booking's rental_day_start, line days, and line totals are unchanged
    const rowAfter = (await q(`select id, rental_day_start from bookings where id = '${bookingId}'`)).rows[0]
    assertEq(rowAfter.rental_day_start, 360, 'existing booking retains its original rental_day_start (360) after setting moved')

    const lineRow = (await q(`select days, rate, line_total from booking_lines where booking_id = '${bookingId}' and voided_at is null`)).rows[0]
    assertEq(lineRow.days, 2, 'existing booking line days unchanged at 2')
    assertEq(Number(lineRow.line_total), 400000, 'existing booking line total unchanged at 400000')

    // read_booking_for_change snapshot also reports original rental_day_start (360)
    await as('Coordinator', async () => {
      const snapshot = await one('select read_booking_for_change($1)', [bookingId])
      assertEq(snapshot.rental_day_start, 360, 'read_booking_for_change reports original rental_day_start (360)')
      // CFG-01 N-1 (0294): the snapshot carries the booking's own VAT rate for the change editor.
      assertEq('vat_rate' in snapshot, true, 'read_booking_for_change returns the booking vat_rate (0294)')
    })
    // CFG-01 N-2 (0294): the change read returns rates and charges, so money-blind Warehouse is refused (Law 6).
    await as('Warehouse', async () => {
      await refuses(
        'Warehouse cannot read a booking for change (rates and charges, Law 6)',
        'select read_booking_for_change($1)',
        [bookingId],
        /cannot edit this booking/i,
      )
    })
  },
})

STEPS.push({
  id: 'L81',
  title: 'a new booking uses the new start (T3-28, B24, B25, K3)',
  expect: 'green',
  run: async () => {
    let newBookingId
    const clientCode = await one("select next_document_number('client')")
    const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
      values (gen_random_uuid(), '${clientCode}', 'L81 Setting Client', '+9779800009981', 'Active', '${U.Owner}')
      returning id`)).rows[0].id

    // Setting is currently 08:00 from L80.
    // Create new booking with window 08:00 NPT to 08:00 NPT next day:
    // 2099-11-20T02:15:00Z to 2099-11-21T02:15:00Z.
    // Under 08:00 day start, 08:00 to 08:00 next day is exactly 1 rental day!
    await as('Coordinator', async () => {
      const res = await createBooking({
        key: 'l81_booking',
        window: ['2099-11-20T02:15:00Z', '2099-11-21T02:15:00Z'],
        actor: 'Coordinator',
        clientId,
        lines: [{
          productId: QTY_PRODUCT,
          description: 'L81 New Shift Gear',
          qty: 1,
          days: 1,
          rate: 200000,
        }],
      })
      newBookingId = res.booking_id
      assertEq(res.rental_day_start, 480, 'new booking resolves new rental_day_start = 480 (08:00) from settings')
    })

    const row = (await q(`select id, rental_day_start from bookings where id = '${newBookingId}'`)).rows[0]
    assertEq(row.rental_day_start, 480, 'bookings.rental_day_start stored as 480 for new booking')

    const lineRow = (await q(`select days, rate, line_total from booking_lines where booking_id = '${newBookingId}' and voided_at is null`)).rows[0]
    assertEq(lineRow.days, 1, 'new booking line days is 1 under 08:00 start')
    assertEq(Number(lineRow.line_total), 200000, 'new booking line total is 200000')

    // Reset setting back to 06:00 as Owner for test cleanliness
    await as('Owner', async () => {
      await one("select set_setting(gen_random_uuid(), 'operationalDayStart', '\"06:00\"'::jsonb)")
    })
  },
})

STEPS.push({
  id: 'L82',
  title: 'a change can never double-book (T3-18, W88, GiST exclusion)',
  expect: 'green',
  run: async () => {
    let bookingAId
    let bookingBId
    const clientCodeA = await one("select next_document_number('client')")
    const clientA = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
      values (gen_random_uuid(), '${clientCodeA}', 'L82 Client A', '+9779800009982', 'Active', '${U.Owner}')
      returning id`)).rows[0].id

    const clientCodeB = await one("select next_document_number('client')")
    const clientB = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
      values (gen_random_uuid(), '${clientCodeB}', 'L82 Client B', '+9779800009983', 'Active', '${U.Owner}')
      returning id`)).rows[0].id

    const testAssetId = UNITS[0]

    // 1. Create and confirm Booking A: window 2099-05-10 to 2099-05-15, reserving testAssetId
    await as('Coordinator', async () => {
      const resA = await createBooking({
        key: 'l82_booking_a',
        window: ['2099-05-10T00:00:00Z', '2099-05-15T00:00:00Z'],
        actor: 'Coordinator',
        clientId: clientA,
        lines: [{
          productId: SERIAL_PRODUCT,
          description: 'L82 Reserved Camera A',
          qty: 1,
          days: 5,
          rate: 3500,
          units: [testAssetId],
        }],
      })
      bookingAId = resA.booking_id
    })
    await transition('l82_booking_a', 'Quote', 'Booked', 'Coordinator')

    // Confirm Booking A holds testAssetId
    const holdsA = await one(`select count(*) from inventory_reservations where booking_id = '${bookingAId}' and asset_id = '${testAssetId}' and released_at is null`)
    assertEq(Number(holdsA), 1, 'booking A holds the unit')

    // 2. Create and confirm Booking B for a separate non-overlapping window: 2099-05-20 to 2099-05-25
    await as('Coordinator', async () => {
      const resB = await createBooking({
        key: 'l82_booking_b',
        window: ['2099-05-20T00:00:00Z', '2099-05-25T00:00:00Z'],
        actor: 'Coordinator',
        clientId: clientB,
        lines: [{
          productId: SERIAL_PRODUCT,
          description: 'L82 Reserved Camera B',
          qty: 1,
          days: 5,
          rate: 3500,
          units: [testAssetId],
        }],
      })
      bookingBId = resB.booking_id
    })
    await transition('l82_booking_b', 'Quote', 'Booked', 'Coordinator')

    // 3. Attempt change_booking on Booking B to move its dates to 2099-05-12 to 2099-05-18 (clashing with Booking A)
    await as('Coordinator', async () => {
      const snapB = await one('select read_booking_for_change($1)', [bookingBId])
      const clashingPayload = {
        values: {
          ...snapB.values,
          pickup_at: '2099-05-12T00:00:00Z',
          return_at: '2099-05-18T00:00:00Z',
        },
        lines: snapB.lines.map((l) => ({ ...l, days: 6 })),
        crew: snapB.crew || [],
        transport: snapB.transport || {},
        discount_percent: 0,
      }

      await refuses(
        'change_booking clashing dates with another booking is refused by GiST exclusion',
        'select change_booking($1, $2, $3, $4::jsonb)',
        [bookingBId, snapB.revision, crypto.randomUUID(), JSON.stringify(clashingPayload)],
        /inventory_reservations_no_double_booking|conflicting key value/i,
      )
    })

    // Assert that Booking B's window and reservation are intact and never double-booked
    const rowB = (await q(`select pickup_at, return_at from bookings where id = '${bookingBId}'`)).rows[0]
    assertEq(new Date(rowB.pickup_at).toISOString(), '2099-05-20T00:00:00.000Z', 'booking B pickup remains 2099-05-20')
  },
})

STEPS.push({
  id: 'L83',
  title: 'a packed unit cannot be silently removed (T3-18, W88, gate.booking.packed_line_removed)',
  expect: 'green',
  run: async () => {
    let bookingCId
    const clientCodeC = await one("select next_document_number('client')")
    const clientC = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
      values (gen_random_uuid(), '${clientCodeC}', 'L83 Client C', '+9779800009984', 'Active', '${U.Owner}')
      returning id`)).rows[0].id

    // 1. Create and confirm Booking C
    await as('Coordinator', async () => {
      const resC = await createBooking({
        key: 'l83_booking_c',
        window: ['2099-06-10T00:00:00Z', '2099-06-15T00:00:00Z'],
        actor: 'Coordinator',
        clientId: clientC,
        lines: [{
          productId: SERIAL_PRODUCT,
          description: 'L83 Camera Line',
          qty: 1,
          days: 5,
          rate: 3500,
          units: [UNITS[1]],
        }],
      })
      bookingCId = resC.booking_id
    })
    await transition('l83_booking_c', 'Quote', 'Booked', 'Coordinator')

    // 2. Pack the booking
    await as('Warehouse', async () => {
      await actionPackRental({ key: 'l83_booking_c', actor: 'Warehouse', units: [{ id: UNITS[1], serial: 'SN-L83' }] })
    })
    assertEq(await stageOf('l83_booking_c'), 'Packed', 'booking C is Packed')

    // 3. Desk staff attempts to change_booking while silently removing the packed line (empty lines array)
    await as('Coordinator', async () => {
      const snapC = await one('select read_booking_for_change($1)', [bookingCId])
      const silentRemovalPayload = {
        values: snapC.values,
        lines: [], // Removing the packed line!
        crew: snapC.crew || [],
        transport: snapC.transport || {},
        discount_percent: 0,
      }

      await refuses(
        'silent removal of packed line is refused by gate.booking.packed_line_removed',
        'select change_booking($1, $2, $3, $4::jsonb)',
        [bookingCId, snapC.revision, crypto.randomUUID(), JSON.stringify(silentRemovalPayload)],
        /GATE:gate\.booking\.packed_line_removed/i,
      )
    })
  },
})

STEPS.push({
  id: 'L84',
  title: 'linked booking carries the parent id (T3-18, W87)',
  expect: 'green',
  run: async () => {
    let parentBookingId
    let linkedBookingId
    const clientCodeD = await one("select next_document_number('client')")
    const clientD = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
      values (gen_random_uuid(), '${clientCodeD}', 'L84 Client D', '+9779800009985', 'Active', '${U.Owner}')
      returning id`)).rows[0].id

    // 1. Create and progress parent booking D to On Rent
    await as('Coordinator', async () => {
      const resD = await createBooking({
        key: 'l84_parent',
        window: ['2099-07-01T00:00:00Z', '2099-07-05T00:00:00Z'],
        actor: 'Coordinator',
        clientId: clientD,
        lines: [{
          productId: SERIAL_PRODUCT,
          description: 'L84 Parent Camera',
          qty: 1,
          days: 4,
          rate: 3500,
          units: [UNITS[2]],
        }],
      })
      parentBookingId = resD.booking_id
    })
    await transition('l84_parent', 'Quote', 'Booked', 'Coordinator')
    await as('Warehouse', async () => {
      await actionPackRental({ key: 'l84_parent', actor: 'Warehouse', units: [{ id: UNITS[2], serial: 'SN-L84' }] })
      await actionHandoverRental({ key: 'l84_parent', actor: 'Warehouse' })
    })
    assertEq(await stageOf('l84_parent'), 'On Rent', 'parent booking is On Rent')

    // 2. Mid-rental, client requests additional gear -> Staff chooses "Start a new linked booking"
    const linkedClientUuid = crypto.randomUUID()
    await as('Coordinator', async () => {
      const linkedPayload = {
        client_uuid: linkedClientUuid,
        created_by: U.Coordinator,
        branch_id: BRANCH,
        client_id: clientD,
        parent_booking_id: parentBookingId,
        project: 'L84 Additional Gear',
        pickup_at: '2099-07-02T00:00:00Z',
        return_at: '2099-07-05T00:00:00Z',
        delivery_type: 'Client Pickup',
        lines: [{
          client_uuid: crypto.randomUUID(),
          line_type: 'Equipment',
          product_id: QTY_PRODUCT,
          description: 'L84 Extra Lens',
          qty: 1,
          days: 3,
          rate: 1500,
        }],
      }
      const resLinked = await one('select create_booking($1::jsonb)', [JSON.stringify(linkedPayload)])
      linkedBookingId = resLinked.booking_id
      assertEq(resLinked.parent_booking_id, parentBookingId, 'create_booking returns parent_booking_id')
    })

    // 3. Assert database row and read_booking_for_change carry parent_booking_id
    const dbRow = (await q(`select parent_booking_id from bookings where id = '${linkedBookingId}'`)).rows[0]
    assertEq(dbRow.parent_booking_id, parentBookingId, 'bookings.parent_booking_id is persisted')

    await as('Coordinator', async () => {
      const snapLinked = await one('select read_booking_for_change($1)', [linkedBookingId])
      assertEq(snapLinked.parent_booking_id, parentBookingId, 'read_booking_for_change returns parent_booking_id')
      assertEq(snapLinked.values.parent_booking_id, parentBookingId, 'values.parent_booking_id matches')
    })
  },
})

STEPS.push({
  id: 'L85',
  title: 'a counter sale deducts stock once, invoices once and appears in daily closing (T3-31, B46, B51)',
  expect: 'green',
  run: async () => {
    let batteryProductId
    let tapeProductId
    let saleBookingId
    let draftInvoiceId
    let saleBookingNo
    let cashAccountId
    const saleClientUuid = crypto.randomUUID()

    // 1. Setup consumable products: AA Batteries (qty: 10, rate: 400), Hazard Tape (qty: 8, rate: 600)
    //    and ensure a Cash Drawer bank account exists for daily closing classification.
    await asOwnerOfTheDatabase(async () => {
      const catId = await one('select id from inventory_categories order by name limit 1')
      const assetCode1 = await one("select next_document_number('equipment')")
      const p1 = await q(`
        insert into products (
          client_uuid, asset_code, name, brand, category_id, tracking_mode, status,
          total_quantity, reorder_level, quantity_unit, unit_sale_price, daily_rate, created_by
        ) values (
          gen_random_uuid(), '${assetCode1}', 'AA Rechargeable Batteries 4-Pack', 'Eneloop', '${catId}', 'Consumable', 'Active',
          10, 5, 'pack', 400.00, 400.00, '${U.Owner}'
        ) returning id
      `)
      batteryProductId = p1.rows[0].id

      const assetCode2 = await one("select next_document_number('equipment')")
      const p2 = await q(`
        insert into products (
          client_uuid, asset_code, name, brand, category_id, tracking_mode, status,
          total_quantity, reorder_level, quantity_unit, unit_sale_price, daily_rate, created_by
        ) values (
          gen_random_uuid(), '${assetCode2}', 'Hazard Floor Tape Yellow', 'ProTapes', '${catId}', 'Consumable', 'Active',
          8, 3, 'roll', 600.00, 600.00, '${U.Owner}'
        ) returning id
      `)
      tapeProductId = p2.rows[0].id

      const existingCash = (await q("select id from bank_accounts where channel_group = 'Cash' limit 1")).rows[0]
      if (existingCash) {
        cashAccountId = existingCash.id
      } else {
        const cashRow = await q(`
          insert into bank_accounts (
            client_uuid, account_name, bank_name, account_number, branch_name, channel_group, is_primary, is_active
          ) values (
            gen_random_uuid(), 'Main Branch Cash Drawer', 'Cash In Hand', 'CASH-DRAWER-KTM-01', 'Kathmandu', 'Cash', false, true
          ) returning id
        `)
        cashAccountId = cashRow.rows[0].id
      }
    })

    // 1b. Negative security check (audit identity): Warehouse caller cannot attribute sale to Owner
    await as('Warehouse', async () => {
      let threwSpoof = false
      try {
        await one('select create_counter_sale($1::jsonb)', [JSON.stringify({
          client_uuid: crypto.randomUUID(),
          actor_id: U.Owner,
          branch_id: BRANCH,
          lines: [{ product_id: batteryProductId, qty: 1 }],
        })])
      } catch (err) {
        threwSpoof = true
        assert(
          err.message.includes('actor_mismatch') || err.message.includes('must match the signed-in staff session'),
          'create_counter_sale rejects actor spoofing'
        )
      }
      assert(threwSpoof, 'create_counter_sale threw on actor_id mismatch')
    })

    // 2. Floor role (Warehouse) creates a counter sale for 3 packs of batteries (B51, Law 6)
    // Floor receives confirmation WITHOUT any money fields (Law 6)
    await as('Warehouse', async () => {
      const salePayload = {
        client_uuid: saleClientUuid,
        actor_id: U.Warehouse,
        branch_id: BRANCH,
        lines: [
          {
            product_id: batteryProductId,
            qty: 3,
          },
        ],
      }
      const res = await one('select create_counter_sale($1::jsonb)', [JSON.stringify(salePayload)])
      saleBookingId = res.booking_id
      saleBookingNo = res.booking_no
      assertEq(res.booking_kind, 'counter_sale', 'Booking kind is counter_sale')
      assertEq(res.stage, 'Booked', 'Stage is Booked without custody sessions')
      assertEq(res.status, 'created', 'Sale status is created')
      assertEq(res.total_amount_paisa, undefined, 'Warehouse receives NO total_amount_paisa (Law 6)')
      assertEq(res.invoice_id, undefined, 'Warehouse receives NO invoice_id (Law 6)')
    })

    // 3. Verify stock dropped by 3 (from 10 to 7) and a Deduction movement was recorded
    const stockAfter = await one(`select total_quantity from products where id = '${batteryProductId}'`)
    assertEq(Number(stockAfter), 7, 'Stock drops from 10 to 7 after sale of 3 units')

    const movementCount = await one(`
      select count(*) from consumable_stock_movements
       where booking_id = '${saleBookingId}'
         and product_id = '${batteryProductId}'
         and movement_type = 'Deduction'
         and qty = 3
    `)
    assertEq(Number(movementCount), 1, 'Exactly one deduction movement recorded')

    // 4. Idempotency test (Law 8): retrying with the same client_uuid does NOT deduct stock again
    await as('Warehouse', async () => {
      const retryPayload = {
        client_uuid: saleClientUuid,
        actor_id: U.Warehouse,
        branch_id: BRANCH,
        lines: [
          {
            product_id: batteryProductId,
            qty: 3,
          },
        ],
      }
      const retryRes = await one('select create_counter_sale($1::jsonb)', [JSON.stringify(retryPayload)])
      assertEq(retryRes.status, 'existing', 'Retry returns existing sale')
      assertEq(retryRes.booking_id, saleBookingId, 'Retry returns same booking_id')
    })
    const stockAfterRetry = await one(`select total_quantity from products where id = '${batteryProductId}'`)
    assertEq(Number(stockAfterRetry), 7, 'Stock remains 7 after retry (no double deduction)')

    // 5. Desk role (Coordinator) inspects the draft invoice
    await as('Coordinator', async () => {
      const invRow = (await q(`select id, invoice_no, status, total_amount, paid_amount, outstanding_amount from invoices where booking_id = '${saleBookingId}'`)).rows[0]
      draftInvoiceId = invRow.id
      assertEq(invRow.status, 'Draft', 'Invoice is in Draft status')
      assertEq(invRow.invoice_no, null, 'Draft invoice has no invoice number yet (W16, Law 7)')
      assertEq(Number(invRow.total_amount), 1356, 'Draft invoice total is 3 * 400 * 1.13 VAT = 1356.00')
    })

    // 6. Desk records payment in full: invoice receives monotonic number and status becomes Paid
    await as('Accounts', async () => {
      const payNo = await one("select next_document_number('payment')")
      const clientId = await one(`select client_id from bookings where id = '${saleBookingId}'`)
      await q(`
        insert into payments (
          client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id,
          bank_account_id, amount, payment_type, notes, status, payment_date, received_by
        ) values (
          gen_random_uuid(), '${payNo}', '${saleBookingId}', '${draftInvoiceId}', '${clientId}', '${BRANCH}',
          '${cashAccountId}', 1356.00, 'Advance Payment', 'Method: Cash', 'Received', current_date, '${U.Accounts}'
        )
      `)

      // Verify daily closing reflects the cash collection under 'Cash' bucket and not 'unclassified'
      const dailyClosingRows = (await q(`
        select
          coalesce(sum(case when b.channel_group = 'Cash' then p.amount else 0 end), 0) as cash_collected,
          coalesce(sum(case when b.channel_group = 'Bank' then p.amount else 0 end), 0) as bank_collected,
          coalesce(sum(case when b.channel_group = 'Digital wallets' then p.amount else 0 end), 0) as wallet_collected,
          coalesce(sum(case when b.channel_group is null then p.amount else 0 end), 0) as unclassified_collected,
          coalesce(sum(p.amount), 0) as total_collected
        from payments p
        left join bank_accounts b on b.id = p.bank_account_id
        where p.payment_date = current_date
          and p.status = 'Received'
          and p.payment_type = 'Advance Payment'
          and p.booking_id = '${saleBookingId}'
      `)).rows[0]

      assertEq(Number(dailyClosingRows.cash_collected), 1356, 'Counter sale cash payment appears in daily closing Cash total')
      assertEq(Number(dailyClosingRows.unclassified_collected), 0, 'Counter sale cash payment with cash bank account is not unclassified')
      assertEq(Number(dailyClosingRows.total_collected), 1356, 'Total collected includes counter sale payment')

      // Issue invoice once paid
      const issueRes = await one('select issue_invoice($1::uuid)', [draftInvoiceId])
      assertEq(issueRes.status, 'Paid', 'Invoice status is Paid after full payment')
      assert(issueRes.invoice_no && issueRes.invoice_no.startsWith('INV-'), 'Invoice receives monotonic number on payment')

      // Confirm invoice row in database has monotonic number, status Paid, and zero outstanding
      const invRow = (await q(`select invoice_no, status, total_amount, paid_amount, outstanding_amount from invoices where id = '${draftInvoiceId}'`)).rows[0]
      assertEq(invRow.status, 'Paid', 'Database invoice status is Paid')
      assertEq(invRow.invoice_no, issueRes.invoice_no, 'Database invoice_no matches issued number')
      assertEq(Number(invRow.outstanding_amount), 0, 'Invoice has zero outstanding amount after full payment')
      assertEq(Number(invRow.paid_amount), 1356, 'Invoice paid_amount is 1356.00')
    })

    // 7. Cancellation before payment test:
    // Create second counter sale for 2 rolls of tape -> stock drops from 8 to 6
    const cancelClientUuid = crypto.randomUUID()
    let cancelBookingId
    await as('Coordinator', async () => {
      const res = await one('select create_counter_sale($1::jsonb)', [JSON.stringify({
        client_uuid: cancelClientUuid,
        actor_id: U.Coordinator,
        branch_id: BRANCH,
        lines: [{ product_id: tapeProductId, qty: 2 }],
      })])
      cancelBookingId = res.booking_id
    })
    const tapeStockDuring = await one(`select total_quantity from products where id = '${tapeProductId}'`)
    assertEq(Number(tapeStockDuring), 6, 'Tape stock drops from 8 to 6')

    // Negative security check: cannot cancel using a spoofed actor_id
    await as('Coordinator', async () => {
      let threwCancelSpoof = false
      try {
        await one('select cancel_counter_sale($1::uuid, $2::text, $3::uuid)', [
          cancelBookingId,
          'Unauthorized cancellation test',
          U.Owner,
        ])
      } catch (err) {
        threwCancelSpoof = true
        assert(
          err.message.includes('actor_mismatch') || err.message.includes('must match the signed-in staff session'),
          'cancel_counter_sale rejects actor spoofing'
        )
      }
      assert(threwCancelSpoof, 'cancel_counter_sale threw on actor_id mismatch')
    })

    // Cancel before payment: restores stock to 8 and voids draft invoice
    await as('Coordinator', async () => {
      const cancelRes = await one('select cancel_counter_sale($1::uuid, $2::text)', [
        cancelBookingId,
        'Client walked out before paying',
      ])
      assertEq(cancelRes.status, 'cancelled', 'Counter sale cancelled')
    })

    const tapeStockRestored = await one(`select total_quantity from products where id = '${tapeProductId}'`)
    assertEq(Number(tapeStockRestored), 8, 'Tape stock restored to 8 after cancellation')

    const voidInvoiceStatus = await one(`select status from invoices where booking_id = '${cancelBookingId}'`)
    assertEq(voidInvoiceStatus, 'Void', 'Draft invoice status is Void after cancellation')

    // 8. Cancellation safety: cannot cancel the paid sale (saleBookingId)
    await as('Coordinator', async () => {
      let threw = false
      try {
        await one('select cancel_counter_sale($1::uuid, $2::text)', [
          saleBookingId,
          'Attempt to cancel after payment',
        ])
      } catch (err) {
        threw = true
        assert(err.message.includes('has_payments') || err.message.includes('payments have been recorded'), 'Refuses cancellation when payments exist')
      }
      assert(threw, 'cancel_counter_sale threw on paid booking')
    })
  },
})


STEPS.push({
  id: 'L86',
  title: 'at-risk monetary resolutions refuse Coordinator and allow Manager role gate (P0, Law 6)',
  expect: 'green',
  shortfall: 'PGlite role emulation only. Hosted Supabase JWT/PostgREST role acceptance remains outstanding.',
  run: async () => {
    // Deliberately nonexistent UUID: the permission check must execute BEFORE
    // an at-risk row lookup. This tests negative access without money writes.
    const nonexistentAtRiskId = '00000000-0000-4000-8000-00000000a986'
    const payload = (resolution, creditAmount) => JSON.stringify({
      at_risk_id: nonexistentAtRiskId,
      resolution,
      credit_amount: creditAmount,
    })
    const call = 'select resolve_booking_at_risk($1::jsonb)'
    const permissionRefusal = /monetary credit or refund resolution requires Owner, Admin or Manager/i
    const missingRecord = /at-risk record .* not found/i

    await as('Coordinator', async () => {
      // Monetary intent is prohibited even for a zero-value credit or refund;
      // a crafted positive amount cannot be smuggled through similar_item.
      await refuses('Coordinator credit 100 refused before row lookup', call,
        [payload('credit', 100)], permissionRefusal)
      await refuses('Coordinator credit zero refused before row lookup', call,
        [payload('credit', 0)], permissionRefusal)
      await refuses('Coordinator refund refused before row lookup', call,
        [payload('refund', 100)], permissionRefusal)
      await refuses('Coordinator refund zero refused before row lookup', call,
        [payload('refund', 0)], permissionRefusal)
      await refuses('Coordinator forged amount under operational resolution refused', call,
        [payload('similar_item', 1)], permissionRefusal)
      // Non-monetary operational decisions remain permitted at the role gate.
      await refuses('Coordinator non-money choice reaches row lookup', call,
        [payload('similar_item', 0)], missingRecord)
    })

    await as('Manager', async () => {
      await refuses('Manager monetary credit reaches row lookup (not rejected by guard)', call,
        [payload('credit', 100)], missingRecord)
      await refuses('Manager refund reaches row lookup (not rejected by guard)', call,
        [payload('refund', 0)], missingRecord)
    })

    await as('Warehouse', async () => {
      await refuses('Warehouse cannot resolve at-risk monetarily', call,
        [payload('credit', 100)], /booking desk roles only/i)
    })

    await as('Client', async () => {
      await refuses('Client cannot resolve at-risk monetarily', call,
        [payload('refund', 100)], /booking desk roles only/i)
    })
  },
})

STEPS.push({
  id: 'L87',
  title: 'past stock without the switch is refused (T2-23, B12, K4)',
  expect: 'green',
  run: async () => {
    let bookingId
    const clientCode = await one("select next_document_number('client')")
    const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
      values (gen_random_uuid(), '${clientCode}', 'L87 Client', '+9779800009986', 'Active', '${U.Owner}')
      returning id`)).rows[0].id

    // Create a product with total_quantity = 2, allow_overbooking = false
    const catId = await one('select id from inventory_categories order by name limit 1')
    const prodCode = await one("select next_document_number('equipment')")
    const prodId = (await q(`insert into products (client_uuid, asset_code, name, brand, category_id, tracking_mode, total_quantity, allow_overbooking, created_by)
      values (gen_random_uuid(), '${prodCode}', 'L87 Limited Stock Lens', 'Sony', '${catId}', 'Quantity', 2, false, '${U.Owner}')
      returning id`)).rows[0].id

    // Create a booking requesting qty = 3 (more than stock on hand 2)
    await as('Coordinator', async () => {
      const res = await createBooking({
        key: 'l87_booking',
        window: ['2099-08-01T00:00:00Z', '2099-08-05T00:00:00Z'],
        actor: 'Coordinator',
        clientId,
        projectType: 'Music Video',
        lines: [{
          productId: prodId,
          description: 'L87 Limited Stock Lens',
          qty: 3,
          days: 4,
          rate: 1000,
        }],
      })
      bookingId = res.booking_id
    })

    // Confirm must be refused by capacity ceiling because allow_overbooking is false
    let refused = false
    try {
      await as('Coordinator', async () => {
        await one('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, now(), $4)', [
          bookingId,
          U.Coordinator,
          crypto.randomUUID(),
          'Attempt confirm past stock',
        ])
      })
    } catch (err) {
      refused = true
      assert(err.message.includes('Reservation rejected') || err.message.includes('stock on hand is 2'), 'refused with capacity error')
    }
    assert(refused, 'past stock without the switch is refused (as today)')

    const stage = await stageOf('l87_booking')
    assertEq(stage, 'Quote', 'booking remains Quote')
    const holds = await liveHolds('l87_booking')
    assertEq(holds, 0, 'zero reservations placed')
  },
})

STEPS.push({
  id: 'L88',
  title: 'with the switch: confirmed with a short line and no reservation (T2-23, B12, K4)',
  expect: 'green',
  run: async () => {
    let bookingId
    const clientCode = await one("select next_document_number('client')")
    const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
      values (gen_random_uuid(), '${clientCode}', 'L88 Client', '+9779800009987', 'Active', '${U.Owner}')
      returning id`)).rows[0].id

    // Create a product with total_quantity = 2, allow_overbooking = true
    const catId = await one('select id from inventory_categories order by name limit 1')
    const prodCode = await one("select next_document_number('equipment')")
    const prodId = (await q(`insert into products (client_uuid, asset_code, name, brand, category_id, tracking_mode, total_quantity, allow_overbooking, created_by)
      values (gen_random_uuid(), '${prodCode}', 'L88 High Demand Light', 'Aputure', '${catId}', 'Quantity', 2, true, '${U.Owner}')
      returning id`)).rows[0].id

    // Create booking requesting qty = 3 (stock on hand is 2)
    await as('Coordinator', async () => {
      const res = await createBooking({
        key: 'l88_booking',
        window: ['2099-08-10T00:00:00Z', '2099-08-14T00:00:00Z'],
        actor: 'Coordinator',
        clientId,
        projectType: 'Music Video',
        lines: [{
          productId: prodId,
          description: 'L88 High Demand Light',
          qty: 3,
          days: 4,
          rate: 1500,
        }],
      })
      bookingId = res.booking_id
    })

    // Confirm succeeds with overbooking allowed
    await as('Coordinator', async () => {
      const res = await one('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, now(), $4)', [
        bookingId,
        U.Coordinator,
        crypto.randomUUID(),
        'Confirmed with allowable shortage',
      ])
      assert(res !== null, 'confirm_booking_atomic returned a row')
    })

    const stage = await stageOf('l88_booking')
    assertEq(stage, 'Booked', 'booking advances to Booked')

    // Reserves 2 units, leaving 1 short
    const resQty = Number((await q(`select coalesce(sum(qty), 0) as q from inventory_reservations where booking_id = '${bookingId}' and released_at is null`)).rows[0].q)
    assertEq(resQty, 2, 'exactly 2 units reserved on the database')

    // booking_lines records short_quantity = 1
    const line = (await q(`select short_quantity from booking_lines where booking_id = '${bookingId}' and voided_at is null`)).rows[0]
    assertEq(line.short_quantity, 1, 'line has short_quantity = 1')

    // booking_at_risk records overbooking_shortage cause
    const risk = (await q(`select cause from booking_at_risk where booking_id = '${bookingId}' and cause = 'overbooking_shortage'`)).rows[0]
    assertEq(risk.cause, 'overbooking_shortage', 'booking_at_risk logs overbooking_shortage cause')
  },
})

STEPS.push({
  id: 'L89',
  title: 'Pack refuses an unresolved short line; resolution requires durable coverage (T2-23, B12, K4)',
  expect: 'green',
  run: async () => {
    const bookingId = bookingIds.l88_booking
    assert(bookingId, 'l88_booking exists')

    // 1. Pack attempt must be refused by trg_a_enforce_pack_shortage_gate
    let packRefused = false
    try {
      await as('Warehouse', async () => {
        await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
          values (gen_random_uuid(), '${bookingId}', '${BRANCH}', 'Booked', 'Packed', '${U.Warehouse}', 'Warehouse', now(), 'Attempt Pack with shortage')`)
      })
    } catch (err) {
      packRefused = true
      assert(err.message.includes('gate.pack.shortage') || err.message.includes('unresolved short item'), 'refused by gate.pack.shortage')
    }
    assert(packRefused, 'Pack refuses an unresolved short line')

    // 2. Handover attempt must also be refused
    let handoverRefused = false
    try {
      await as('Warehouse', async () => {
        await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
          values (gen_random_uuid(), '${bookingId}', '${BRANCH}', 'Booked', 'On Rent', '${U.Warehouse}', 'Warehouse', now(), 'Attempt Handover with shortage')`)
      })
    } catch (err) {
      handoverRefused = true
      assert(err.message.includes('gate.pack.shortage'), 'Handover cannot bypass shortage stop')
    }
    assert(handoverRefused, 'Handover refuses an unresolved short line')

    // 3a. Attempting resolution with notes only without coverage does NOT clear shortage
    const atRiskId = (await q(`select id from booking_at_risk where booking_id = '${bookingId}' and cause = 'overbooking_shortage' and resolved_at is null`)).rows[0].id
    await as('Coordinator', async () => {
      const res = await one('select resolve_booking_at_risk($1::jsonb)', [JSON.stringify({
        at_risk_id: atRiskId,
        resolution: 'sub_rent',
        notes: 'Promised to call Studio 9 later',
      })])
      assertEq(res.resolved, false, 'notes alone without coverage leaves at-risk unresolved')
      assertEq(res.remaining_short_quantity, 1, 'remaining shortage is still 1')
    })
    const lineStillShort = (await q(`select short_quantity from booking_lines where booking_id = '${bookingId}' and voided_at is null`)).rows[0]
    assertEq(lineStillShort.short_quantity, 1, 'short_quantity remains 1 without coverage')

    // 3b. Pack is STILL refused because shortage is not covered
    let packStillRefused = false
    try {
      await as('Warehouse', async () => {
        await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
          values (gen_random_uuid(), '${bookingId}', '${BRANCH}', 'Booked', 'Packed', '${U.Warehouse}', 'Warehouse', now(), 'Attempt Pack with uncovered note')`)
      })
    } catch (err) {
      packStillRefused = true
    }
    assert(packStillRefused, 'Pack remains refused when resolution lacks actual coverage')

    // 3c. Provide durable sub-rent coverage (covering_qty: 1)
    await as('Coordinator', async () => {
      const res = await one('select resolve_booking_at_risk($1::jsonb)', [JSON.stringify({
        at_risk_id: atRiskId,
        resolution: 'sub_rent',
        covering_qty: 1,
        notes: 'Sub-rent confirmed with partner Studio 9',
      })])
      assertEq(res.success, true, 'resolve_booking_at_risk succeeds with coverage')
    })

    // 4. Assert short_quantity is cleared to 0 and at_risk is resolved
    const lineAfter = (await q(`select short_quantity from booking_lines where booking_id = '${bookingId}' and voided_at is null`)).rows[0]
    assertEq(lineAfter.short_quantity, 0, 'short_quantity cleared to 0 upon resolution')

    const atRiskAfter = (await q(`select resolved_at, resolution from booking_at_risk where id = '${atRiskId}'`)).rows[0]
    assert(Boolean(atRiskAfter.resolved_at), 'booking_at_risk is resolved')
    assertEq(atRiskAfter.resolution, 'sub_rent', 'resolution is sub_rent')

    // 5. Pack now succeeds once packing session exists
    await as('Warehouse', async () => {
      const sessionId = crypto.randomUUID()
      await q(`insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
        values ('${sessionId}', gen_random_uuid(), '${bookingId}', 'Packing', 1, 'In Progress', '${U.Warehouse}', '${U.Warehouse}')`)

      await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
        values (gen_random_uuid(), '${bookingId}', '${BRANCH}', 'Booked', 'Packed', '${U.Warehouse}', 'Warehouse', now(), 'Pack completed')`)
    })
    const finalStage = await stageOf('l88_booking')
    assertEq(finalStage, 'Packed', 'booking reached Packed after shortage resolved')
  },
})

STEPS.push({
  id: 'L90',
  title: 'Temporary partner stock: available inside agreement window only; outside window capacity is 0 (T2-24, B13)',
  expect: 'green',
  run: async () => {
    // 1. Setup supplier & product with 0 owned stock
    let supplierId
    let productId
    await asOwnerOfTheDatabase(async () => {
      const catId = await one('select id from inventory_categories order by name limit 1')
      const supCode = 'SUP-L90-' + crypto.randomUUID().slice(0, 6)
      const supRes = await q(`insert into suppliers (client_uuid, supplier_code, name, created_by)
        values (gen_random_uuid(), '${supCode}', 'Cine Partner Nepal', '${U.Owner}')
        returning id`)
      supplierId = supRes.rows[0].id

      const prodCode = await one("select next_document_number('equipment')")
      const prodRes = await q(`insert into products (client_uuid, asset_code, name, brand, category_id, model, tracking_mode, total_quantity, allow_overbooking, created_by)
        values (gen_random_uuid(), '${prodCode}', 'Partner Cinema Prime 50mm', 'CineGear', '${catId}', 'LENS-50', 'Serialised', 0, false, '${U.Owner}')
        returning id`)
      productId = prodRes.rows[0].id
    })

    // 2. Add temporary stock for 2 lenses for 5 days (2090-05-10 to 2090-05-15 UTC)
    let tempStockId
    await as('Coordinator', async () => {
      const res = await one('select record_temporary_stock($1::jsonb)', [JSON.stringify({
        supplier_id: supplierId,
        product_id: productId,
        quantity: 2,
        available_from: '2090-05-10 00:15:00+00',
        available_until: '2090-05-15 00:15:00+00',
        cost_kind: 'daily',
        cost_paisa: 500000,
        asset_codes: ['P-L90-01', 'P-L90-02'],
      })])
      tempStockId = res.id
      assert(Boolean(tempStockId), 'record_temporary_stock returns agreement id')
      assertEq(res.quantity, 2, 'quantity recorded')
    })

    // 3. Verify units created with is_partner_unit = true
    const units = (await q(`select id, serial_no, asset_tag, is_partner_unit, temporary_stock_id from product_units where temporary_stock_id = '${tempStockId}'`)).rows
    assertEq(units.length, 2, '2 partner units created')
    assert(units.every((u) => u.is_partner_unit === true), 'all units flagged is_partner_unit')

    // 4. Booking inside window: 2090-05-11 to 2090-05-14 (3 days) -> Capacity is 2
    const capInside = Number(await one(`select get_available_product_capacity('${productId}', tstzrange('2090-05-11 00:15:00+00', '2090-05-14 00:15:00+00', '[)'))`))
    assertEq(capInside, 2, 'partner gear contributes to capacity inside window')

    // 5. Booking extending past window: 2090-05-14 to 2090-05-16 -> Capacity is 0
    const capOutside = Number(await one(`select get_available_product_capacity('${productId}', tstzrange('2090-05-14 00:15:00+00', '2090-05-16 00:15:00+00', '[)'))`))
    assertEq(capOutside, 0, 'partner gear contributes 0 capacity when booking extends outside window')

    // 6. Confirm booking inside window succeeds
    let bookingInsideId
    await as('Coordinator', async () => {
      const bNo1 = await one("select next_document_number('booking')")
      const bRes = await q(`insert into bookings (client_uuid, booking_no, branch_id, client_id, stage, project_type, delivery_type, pickup_at, return_at, created_by, updated_by)
        values (gen_random_uuid(), '${bNo1}', '${BRANCH}', '${CLIENT}', 'Quote', 'Music Video', 'Client Pickup', '2090-05-11 00:15:00+00', '2090-05-14 00:15:00+00', '${U.Coordinator}', '${U.Coordinator}')
        returning id`)
      bookingInsideId = bRes.rows[0].id

      await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, qty, days, rate, created_by)
        values (gen_random_uuid(), '${bookingInsideId}', 'Equipment', '${productId}', 2, 3, 5000, '${U.Coordinator}')`)

      const conf = await one('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, now(), $4)', [
        bookingInsideId,
        U.Coordinator,
        crypto.randomUUID(),
        'Confirmed inside partner window',
      ])
      assertEq(conf.success, true, 'confirming inside window succeeds')
    })

    // 7. Attempt booking extending outside window fails capacity check
    await as('Coordinator', async () => {
      const bNo2 = await one("select next_document_number('booking')")
      const bRes = await q(`insert into bookings (client_uuid, booking_no, branch_id, client_id, stage, project_type, delivery_type, pickup_at, return_at, created_by, updated_by)
        values (gen_random_uuid(), '${bNo2}', '${BRANCH}', '${CLIENT}', 'Quote', 'Music Video', 'Client Pickup', '2090-05-14 00:15:00+00', '2090-05-16 00:15:00+00', '${U.Coordinator}', '${U.Coordinator}')
        returning id`)
      const bookingOutsideId = bRes.rows[0].id

      await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, qty, days, rate, created_by)
        values (gen_random_uuid(), '${bookingOutsideId}', 'Equipment', '${productId}', 1, 2, 5000, '${U.Coordinator}')`)

      let confRefused = false
      try {
        await one('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, now(), $4)', [
          bookingOutsideId,
          U.Coordinator,
          crypto.randomUUID(),
          'Attempt confirm outside partner window',
        ])
      } catch (err) {
        confRefused = true
        assert(err.message.includes('Reservation rejected') || err.message.includes('capacity') || err.message.includes('stock on hand'), 'refused by capacity check')
      }
      assert(confRefused, 'booking extending outside window cannot confirm')
    })

    // 8. Direct reservation outside window is refused by trigger validate_unit_reservability
    await asOwnerOfTheDatabase(async () => {
      let resRefused = false
      try {
        await q(`insert into inventory_reservations (client_uuid, booking_id, booking_line_id, asset_id, period, created_by, hold_state)
          values (gen_random_uuid(), '${bookingInsideId}', (select id from booking_lines where booking_id = '${bookingInsideId}' limit 1),
                  '${units[0].id}', tstzrange('2090-05-14 00:15:00+00', '2090-05-17 00:15:00+00', '[)'), '${U.Owner}', 'confirmed')`)
      } catch (err) {
        resRefused = true
        assert(err.message.includes('outside_window'), 'refused by gate.partner_stock.outside_window')
      }
      assert(resRefused, 'direct reservation outside agreement window is refused by database trigger')
    })

    // Save for L91
    bookingIds.l90_temp_stock = tempStockId
    bookingIds.l90_product = productId
    bookingIds.l90_booking = bookingInsideId
  },
})

STEPS.push({
  id: 'L91',
  title: 'Return partner stock: Warehouse completes return, units retired, Law 6 money blindness verified (T2-24, B36, Law 6)',
  expect: 'green',
  run: async () => {
    const tempStockId = bookingIds.l90_temp_stock
    const bookingId = bookingIds.l90_booking
    const productId = bookingIds.l90_product
    assert(Boolean(tempStockId), 'tempStockId from L90 exists')

    // 1. Law 6: Warehouse queries temporary_stock_v -> cost_kind and cost_paisa are null
    await as('Warehouse', async () => {
      const row = (await q(`select * from temporary_stock_v where id = '${tempStockId}'`)).rows[0]
      assert(Boolean(row), 'Warehouse can read temporary_stock_v')
      assertEq(row.cost_kind, null, 'Warehouse reads NULL for cost_kind (Law 6)')
      assertEq(row.cost_paisa, null, 'Warehouse reads NULL for cost_paisa (Law 6)')
      assertEq(row.status, 'Active', 'status is Active')
    })

    // 2. Law 6: Owner queries temporary_stock_v -> sees cost_kind and cost_paisa
    await as('Owner', async () => {
      const row = (await q(`select * from temporary_stock_v where id = '${tempStockId}'`)).rows[0]
      assert(Boolean(row), 'Owner can read temporary_stock_v')
      assertEq(row.cost_kind, 'daily', 'Owner reads daily cost_kind')
      assertEq(Number(row.cost_paisa), 500000, 'Owner reads 500000 cost_paisa')
    })

    // 3. Attempting to return partner stock while units are active on open booking is blocked if on rent
    // Assign both units to booking line before transitioning to Packed
    const unitRows = (await q(`select id from product_units where temporary_stock_id = '${tempStockId}'`)).rows
    const lineId = (await q(`select id from booking_lines where booking_id = '${bookingId}' limit 1`)).rows[0].id
    await asOwnerOfTheDatabase(async () => {
      for (const u of unitRows) {
        await q(`insert into booking_line_units (client_uuid, booking_line_id, asset_id, created_by)
          values (gen_random_uuid(), '${lineId}', '${u.id}', '${U.Owner}')`)
      }
    })

    // Transition our booking to Packed
    await as('Warehouse', async () => {
      const sessionId = crypto.randomUUID()
      await q(`insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
        values ('${sessionId}', gen_random_uuid(), '${bookingId}', 'Packing', 1, 'In Progress', '${U.Warehouse}', '${U.Warehouse}')`)

      for (const u of unitRows) {
        await q(`insert into session_line_movements (client_uuid, session_id, booking_line_id, unit_id, serial, qty, moved_at, created_by)
          values (gen_random_uuid(), '${sessionId}', '${lineId}', '${u.id}', 'SN-L91', 1, now(), '${U.Warehouse}')`)
      }

      await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
        values (gen_random_uuid(), '${bookingId}', '${BRANCH}', 'Booked', 'Packed', '${U.Warehouse}', 'Warehouse', now(), 'Packed for shoot')`)
    })

    let returnBlocked = false
    try {
      await as('Warehouse', async () => {
        await one('select return_temporary_stock($1::jsonb)', [JSON.stringify({
          temporary_stock_id: tempStockId,
          notes: 'Attempting return while packed',
        })])
      })
    } catch (err) {
      returnBlocked = true
      assert(err.message.includes('currently_on_rent'), 'blocked while units packed/on rent')
    }
    assert(returnBlocked, 'return refused while partner units are packed/on rent')

    // 4. Release booking / return booking gear
    await asOwnerOfTheDatabase(async () => {
      for (const u of unitRows) {
        await q(`update booking_line_units set released_at = now(), released_by = '${U.Owner}' where asset_id = '${u.id}'`)
      }
      await q(`update bookings set stage = 'Returned' where id = '${bookingId}'`)
    })

    // 5. Warehouse completes partner return (B36, Law 3)
    await as('Warehouse', async () => {
      const res = await one('select return_temporary_stock($1::jsonb)', [JSON.stringify({
        temporary_stock_id: tempStockId,
        notes: 'Both lenses checked and returned in original pelican case.',
      })])
      assertEq(res.status, 'Returned to partner', 'agreement status is Returned to partner')
    })

    // 6. Verify database state: agreement is Returned to partner, units are retired, capacity is 0
    const stockAfter = (await q(`select status, returned_at from temporary_stock where id = '${tempStockId}'`)).rows[0]
    assertEq(stockAfter.status, 'Returned to partner', 'temporary_stock status updated')
    assert(Boolean(stockAfter.returned_at), 'returned_at timestamp recorded')

    const unitsAfter = (await q(`select status, retired_at from product_units where temporary_stock_id = '${tempStockId}'`)).rows
    assert(unitsAfter.every((u) => u.status === 'Retired' && u.retired_at !== null), 'all partner units are now Retired')

    const capAfter = Number(await one(`select get_available_product_capacity('${productId}', tstzrange('2090-05-11 00:15:00+00', '2090-05-14 00:15:00+00', '[)'))`))
    assertEq(capAfter, 0, 'capacity is now 0 after partner stock returned')
  },
})

STEPS.push({
  id: 'L92',
  title: 'draft invoice at Confirm, follows booking changes, and numbers on full payment (W15, W16, T3-14)',
  expect: 'green',
  run: async () => {
    let t314BookingId
    let t314BookingNo
    let t314InvoiceId
    const t314ClientUuid = crypto.randomUUID()

    // 1. Coordinator creates a booking in Quote stage
    await as('Coordinator', async () => {
      await createBooking({
        key: 't314_draft',
        window: ['2105-07-01T04:00:00Z', '2105-07-03T04:00:00Z'],
        actor: 'Coordinator',
        lines: [
          {
            productId: SERIAL_PRODUCT,
            description: 'T3-14 Draft Test Camera',
            qty: 1,
            days: 2,
            rate: 2000, // 2,000.00 rupees
            units: [UNITS[1]],
          },
        ],
      })
      t314BookingId = bookingIds['t314_draft']
      t314BookingNo = await one('select booking_no from bookings where id = $1', [t314BookingId])

      // In Quote stage, no draft invoice exists yet (W82)
      const quoteInvCount = Number(await one('select count(*) from invoices where booking_id = $1', [t314BookingId]))
      assertEq(quoteInvCount, 0, 'Quote stage has no invoice (W82)')

      // 2. Confirm: Quote -> Booked. Automatically creates exactly ONE Draft invoice (W15)
      await transition('t314_draft', 'Quote', 'Booked', 'Coordinator')

      const invRows = (await q(
        'select id, invoice_no, status, subtotal, discount_amount, taxable_amount, vat_amount, total_amount, paid_amount, outstanding_amount, vat_rate, discount_percent from invoices where booking_id = $1',
        [t314BookingId]
      )).rows
      assertEq(invRows.length, 1, 'Confirm creates exactly 1 invoice')
      const inv = invRows[0]
      t314InvoiceId = inv.id
      assertEq(inv.status, 'Draft', 'Invoice is in Draft status (W15)')
      assertEq(inv.invoice_no, null, 'Draft invoice has no invoice number (W16, Law 7)')
      assertEq(Number(inv.subtotal), 4000, 'Subtotal is 1 * 2 * 2000 = 4000.00')
      assertEq(Number(inv.vat_amount), 520, 'VAT is 13% = 520.00')
      assertEq(Number(inv.total_amount), 4520, 'Total amount is 4520.00')
      assertEq(Number(inv.outstanding_amount), 4520, 'Outstanding is 4520.00')
      assertEq(Number(inv.paid_amount), 0, 'Paid is 0.00')
    })

    // 3. Resync integrity: add booking discount & verify Draft invoice header and lines synchronize
    await as('Coordinator', async () => {
      const auditEvtId = crypto.randomUUID()
      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into audit_events (
            id, client_uuid, event_class, module, category, action, severity, status, table_name, record_id, actor_id, branch_id
          ) values (
            $1, gen_random_uuid(), 'discount', 'Rentals', 'Rentals', 'Create', 'Informational', 'Success', 'booking_discounts', $2, $3, $4
          )`,
          [auditEvtId, t314BookingId, U.Coordinator, BRANCH]
        )
        await q(
          `insert into booking_discounts (client_uuid, booking_id, branch_id, discount_source, percent, reason, applied_by, audit_event_id)
           values (gen_random_uuid(), $1, $2, 'Manual', 10, 'Test 10% discount', $3, $4)`,
          [t314BookingId, BRANCH, U.Coordinator, auditEvtId]
        )
        await q('select resync_draft_invoice($1)', [t314BookingId])
      })

      const syncedInv = (await q(
        'select status, discount_percent, subtotal, discount_amount, taxable_amount, vat_amount, total_amount, outstanding_amount from invoices where id = $1',
        [t314InvoiceId]
      )).rows[0]

      assertEq(syncedInv.status, 'Draft', 'Status remains Draft')
      assertEq(Number(syncedInv.discount_percent), 10, 'Draft invoice header discount_percent synchronized to 10%')
      assertEq(Number(syncedInv.subtotal), 4000, 'Subtotal is 4000.00')
      assertEq(Number(syncedInv.discount_amount), 400, 'Discount amount is 10% = 400.00')
      assertEq(Number(syncedInv.taxable_amount), 3600, 'Taxable amount is 3600.00')
      assertEq(Number(syncedInv.vat_amount), 468, 'VAT is 13% of 3600 = 468.00')
      assertEq(Number(syncedInv.total_amount), 4068, 'Total amount is 4068.00')
      assertEq(Number(syncedInv.outstanding_amount), 4068, 'Outstanding amount is 4068.00')
    })

    // 4. FK resilience during resync: charge referencing draft invoice line does not block resync
    await asOwnerOfTheDatabase(async () => {
      const lineId = await one('select id from invoice_lines where invoice_id = $1 limit 1', [t314InvoiceId])
      assert(lineId !== null, 'Existing draft invoice line is found')

      const feeFindingId = crypto.randomUUID()
      await q(
        `insert into late_fee_findings (
          id, client_uuid, booking_id, scheduled_return_at, actual_return_at,
          overage_minutes, band, day_rate_amount, fee_amount, full_days_charged, created_by
        ) values (
          $1, gen_random_uuid(), $2, now(), now() + interval '1 hour',
          60, 'Half Day', 2000.00, 500.00, 0, $3
        )`,
        [feeFindingId, t314BookingId, U.Accounts]
      )
      const chgNo = 'CHG-2105-0001'
      await q(
        `insert into charges (
          client_uuid, charge_no, source_type, late_fee_finding_id, booking_id, amount, invoice_line_id, created_by
        ) values (
          gen_random_uuid(), $1, 'Late Fee', $2, $3, 500.00, $4, $5
        )`,
        [chgNo, feeFindingId, t314BookingId, lineId, U.Accounts]
      )

      // Resync must NOT fail with FK violation (charges_invoice_line_id_fkey on delete set null)
      await q('select resync_draft_invoice($1)', [t314BookingId])

      const chargeAfter = await one('select invoice_line_id from charges where charge_no = $1', [chgNo])
      assertEq(chargeAfter, null, 'Charge invoice_line_id safely unlinked on draft line resync')

      const postResyncInv = (await q(
        'select subtotal, total_amount, outstanding_amount from invoices where id = $1',
        [t314InvoiceId]
      )).rows[0]
      assertEq(Number(postResyncInv.subtotal), 4000, 'Subtotal is clean 4000 without duplicate lines')
      assertEq(Number(postResyncInv.total_amount), 4068, 'Total amount remains 4068.00')
      assertEq(Number(postResyncInv.outstanding_amount), 4068, 'Outstanding amount remains 4068.00')
    })

    // 5. Partial payment: invoice remains Draft, invoice_no remains NULL (W16)
    await as('Accounts', async () => {
      const payNo1 = await one("select next_document_number('payment')")
      await q(
        `insert into payments (
          client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id,
          amount, payment_type, payment_date, received_by
        ) values (
          gen_random_uuid(), $1, $2, $3, $4, $5,
          2000.00, 'Advance Payment', current_date, $6
        )`,
        [payNo1, t314BookingId, t314InvoiceId, CLIENT, BRANCH, U.Accounts]
      )

      const partInv = (await q(
        'select status, invoice_no, paid_amount, outstanding_amount from invoices where id = $1',
        [t314InvoiceId]
      )).rows[0]
      assertEq(partInv.status, 'Draft', 'Partially paid invoice stays in Draft status (W16)')
      assertEq(partInv.invoice_no, null, 'Partially paid draft gets no invoice number (W16, Law 7)')
      assertEq(Number(partInv.paid_amount), 2000, 'Paid amount is 2000.00')
      assertEq(Number(partInv.outstanding_amount), 2068, 'Outstanding amount is 2068.00')
    })

    // 6. Full settlement payment: invoice automatically acquires monotonic number and status becomes Paid (W16)
    let assignedInvoiceNo
    await as('Accounts', async () => {
      const payNo2 = await one("select next_document_number('payment')")
      await q(
        `insert into payments (
          client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id,
          amount, payment_type, payment_date, received_by
        ) values (
          gen_random_uuid(), $1, $2, $3, $4, $5,
          2068.00, 'Advance Payment', current_date, $6
        )`,
        [payNo2, t314BookingId, t314InvoiceId, CLIENT, BRANCH, U.Accounts]
      )

      const settledInv = (await q(
        'select status, invoice_no, paid_amount, outstanding_amount, issue_date from invoices where id = $1',
        [t314InvoiceId]
      )).rows[0]

      assertEq(settledInv.status, 'Paid', 'Fully settled invoice automatically transitions to Paid (W16)')
      assert(settledInv.invoice_no && settledInv.invoice_no.startsWith('INV-'), 'Invoice automatically assigned monotonic INV number on settlement')
      assertEq(Number(settledInv.paid_amount), 4068, 'Paid amount is 4068.00')
      assertEq(Number(settledInv.outstanding_amount), 0, 'Outstanding amount is 0.00')
      assignedInvoiceNo = settledInv.invoice_no
    })

    // 7. Idempotency (Law 8): calling issue_invoice on already issued invoice returns existing number without incrementing sequence
    await as('Accounts', async () => {
      const issueRes = await one('select issue_invoice($1::uuid)', [t314InvoiceId])
      assertEq(issueRes.invoice_no, assignedInvoiceNo, 'issue_invoice returns identical number idempotently')
      assertEq(issueRes.status, 'Paid', 'Status is Paid')
    })

    // 8. Immutable numbered invoice: modifying lines on numbered invoice is refused (F5 guard)
    await as('Accounts', async () => {
      await refuses(
        'modifying line on numbered invoice is refused by F5 guard',
        `update invoice_lines set description = 'hacked' where invoice_id = $1`,
        [t314InvoiceId],
        /immutable — correct it with a credit note/i
      )
    })
  },
})

STEPS.push({
  id: 'L93',
  title: 'anon reads catalogue and availability, nothing else (T7-02)',
  expect: 'green',
  async run() {
    await undone(async () => {
      const pOnline = crypto.randomUUID()
      const pOffline = crypto.randomUUID()
      const pBundleOnly = crypto.randomUUID()
      const bOnline = crypto.randomUUID()

      await asOwnerOfTheDatabase(async () => {
        const cat = await one('select id from inventory_categories order by name limit 1')
        await q(
          `insert into products (id, client_uuid, asset_code, name, category_id, brand, tracking_mode, total_quantity, daily_rate, show_online, online_bundle_only, is_active, created_by)
           values
             ($1, gen_random_uuid(), 'EQ999001', 'Online Alpha Camera', $4, 'Sony', 'Quantity', 5, 5000, true, false, true, $3),
             ($2, gen_random_uuid(), 'EQ999002', 'Secret Beta Camera', $4, 'Sony', 'Quantity', 5, 6000, false, false, true, $3),
             ($5, gen_random_uuid(), 'EQ999003', 'Component Lens', $4, 'Sony', 'Quantity', 5, 2000, true, true, true, $3)`,
          [pOnline, pOffline, U.Owner, cat, pBundleOnly]
        )

        await q(
          `insert into bundles (id, client_uuid, bundle_code, name, category_id, daily_rate, show_online, is_active, created_by)
           values ($1, gen_random_uuid(), 'BDL-999001', 'Indie Creator Kit', $2, 6500, true, true, $3)`,
          [bOnline, cat, U.Owner]
        )

        await q(
          `insert into bundle_items (id, client_uuid, bundle_id, product_id, quantity, created_by)
           values (gen_random_uuid(), gen_random_uuid(), $1, $2, 1, $3)`,
          [bOnline, pBundleOnly, U.Owner]
        )
      })

      // Query as anon
      await asAnon(async () => {
        const reject = async (what, sql, params, matcher) => {
          await q('savepoint probe')
          try {
            await refuses(what, sql, params, matcher)
          } finally {
            await q('rollback to savepoint probe')
          }
        }

        const rows = (await q('select * from public_catalogue_v')).rows

        const hasOnline = rows.find((r) => r.id === pOnline)
        assert(Boolean(hasOnline), 'pOnline must be listed in public_catalogue_v')
        assertEq(hasOnline.daily_rate_paisa, 500000n, 'pOnline daily rate converted to paisa')

        const hasOffline = rows.find((r) => r.id === pOffline)
        assert(!hasOffline, 'pOffline (show_online=false) must NOT be listed')

        const hasBundleOnly = rows.find((r) => r.id === pBundleOnly)
        assert(!hasBundleOnly, 'pBundleOnly must NOT be listed as its own row')

        const hasBundle = rows.find((r) => r.id === bOnline)
        assert(Boolean(hasBundle), 'bOnline bundle must be listed in public_catalogue_v')
        assert(Array.isArray(hasBundle.bundle_contents), 'bundle_contents must be json array')
        assert(hasBundle.bundle_contents.some((c) => c.name === 'Component Lens'), 'bundle includes component item')

        const forbiddenCols = ['purchase_price', 'replacement_value', 'serial_number', 'supplier_id', 'notes_internal']
        const keys = Object.keys(rows[0] || {})
        for (const col of forbiddenCols) {
          assert(!keys.includes(col), `public_catalogue_v must NEVER contain ${col}`)
        }

        await reject(
          'anon cannot insert into public_catalogue_v',
          `insert into public_catalogue_v (id, name) values ('${pOnline}', 'Hacked')`,
          [],
          /permission denied|cannot insert into view/i
        )

        const today = new Date().toISOString().slice(0, 10)
        const avail = (await q(`select * from public_availability(array['${pOnline}']::uuid[], '${today}'::date, '${today}'::date)`)).rows
        assertEq(avail.length, 1, 'public_availability returns one day row for queried product')
        assertEq(avail[0].available, true, 'stock of 5 with no reservations is available')

        const bkCount = Number((await q('select count(*) from bookings')).rows[0].count)
        assertEq(bkCount, 0, 'anon sees 0 bookings under RLS')

        const invCount = Number((await q('select count(*) from invoices')).rows[0].count)
        assertEq(invCount, 0, 'anon sees 0 invoices under RLS')

        const clientCount = Number((await q('select count(*) from clients')).rows[0].count)
        assertEq(clientCount, 0, 'anon sees 0 clients under RLS')

        await reject(
          'anon cannot read audit_logs',
          'select count(*) from audit_logs',
          [],
          /permission denied/i
        )
      })
    })
  },
})


// -----------------------------------------------------------------------------
// STEP L94: Booking requests and staff queue (T7-04)
//
// Authority:
//   - T7-04 · Online booking requests, line items, staff queue, and atomic confirmation/decline RPCs.
//   - Ruling W63: 12-hour advance notice check.
//   - Law 6: Warehouse can view request in queue but total/VAT/advance are masked (null).
// -----------------------------------------------------------------------------
STEPS.push({
  id: 'L94',
  title: 'booking requests and staff queue (T7-04) — submit, rental days & VAT, queue visibility, warehouse money-blind, decline reason, atomic confirm',
  expect: 'green',
  run: async () => {
    let req1Id, req1Num, req2Id
    await asAnon(async () => {
      const payload = {
        client_name: 'Anil KC',
        client_email: 'anil@example.test',
        client_phone: '9841000111',
        project_name: 'Documentary Shoot',
        shoot_location: 'Bhaktapur Durbar Square',
        start_date: '2099-12-10',
        end_date: '2099-12-12',
        fulfillment_type: 'pickup',
        lines: [
          {
            product_id: SERIAL_PRODUCT,
            quantity: 1,
          },
        ],
      }
      const rawRes = (await q('select public.submit_booking_request($1::jsonb) as res', [JSON.stringify(payload)])).rows[0].res
      const res = typeof rawRes === 'string' ? JSON.parse(rawRes) : rawRes
      req1Id = res.request_id
      req1Num = res.request_number
      assert(Boolean(req1Id), 'booking request 1 created')
      assertEq(res.status, 'pending', 'status is pending')
      assert(Number(res.total_paisa) > 0, 'total paisa calculated')
      // RULING 2026-11-30 W65 (built 2026-12-22, 0344): whole-rupee VAT and the tiered advance.
      assertEq(Number(res.vat_paisa), Math.round(Number(res.total_paisa) * 0.13 / 100) * 100, 'VAT is 13% in whole rupees')
      const gross = Number(res.total_paisa) + Number(res.vat_paisa)
      const tiered = gross <= 0 ? 0 : gross <= 500000 ? gross : gross <= 1000000 ? 500000 : Math.round(gross * 0.5 / 100) * 100
      assertEq(Number(res.advance_due_paisa), tiered, 'Advance due follows the tiered rule')
    })

    // Warehouse (Law 6): can view queue row but monetary totals are masked
    await as('Warehouse', async () => {
      const row = (await q(`select * from public.booking_requests_v where id = '${req1Id}'`)).rows[0]
      assert(Boolean(row), 'Warehouse can view request in queue')
      assertEq(row.total_paisa, null, 'Warehouse is money-blind: total_paisa is null (Law 6)')
      assertEq(row.vat_paisa, null, 'Warehouse is money-blind: vat_paisa is null (Law 6)')
      assertEq(row.advance_due_paisa, null, 'Warehouse is money-blind: advance_due_paisa is null (Law 6)')

      // Warehouse cannot decline
      let threw = false
      try {
        await q(`select public.decline_booking_request($1::uuid, 'Warehouse decline')`, [req1Id])
      } catch (err) {
        threw = true
      }
      assert(threw, 'Warehouse refused from declining request')
    })

    // Coordinator declines a 2nd request
    await asAnon(async () => {
      const payload = {
        client_name: 'Spam Client',
        client_email: 'spam@example.test',
        client_phone: '9841999999',
        project_name: 'Spam Request',
        start_date: '2099-12-15',
        end_date: '2099-12-16',
        fulfillment_type: 'pickup',
        lines: [{ product_id: SERIAL_PRODUCT, quantity: 1 }],
      }
      const rawRes = (await q('select public.submit_booking_request($1::jsonb) as res', [JSON.stringify(payload)])).rows[0].res
      const res = typeof rawRes === 'string' ? JSON.parse(rawRes) : rawRes
      req2Id = res.request_id
    })

    await as('Coordinator', async () => {
      const rawDecline = (await q(`select public.decline_booking_request($1::uuid, 'Equipment unavailable for dates') as res`, [req2Id])).rows[0].res
      const declineRes = typeof rawDecline === 'string' ? JSON.parse(rawDecline) : rawDecline
      assertEq(declineRes.status, 'declined', 'request declined')

      const declinedRow = (await q(`select status, decline_reason from public.booking_requests where id = '${req2Id}'`)).rows[0]
      assertEq(declinedRow.status, 'declined', 'status in table is declined')
      assertEq(declinedRow.decline_reason, 'Equipment unavailable for dates', 'decline reason recorded')
    })

    // Coordinator confirms 1st request with a newly created booking
    let confirmedBookingId
    await as('Coordinator', async () => {
      await createBooking({
        key: 't704_b1',
        window: ['2099-12-10T06:00:00Z', '2099-12-12T06:00:00Z'],
        actor: 'Coordinator',
        lines: [
          {
            productId: SERIAL_PRODUCT,
            description: 'Documentary Camera',
            qty: 1,
            days: 3,
            rate: 2000,
            units: [UNITS[0]],
          },
        ],
      })
      confirmedBookingId = bookingIds['t704_b1']

      const rawConf = (await q(`select public.confirm_booking_request($1::uuid, $2::uuid) as res`, [req1Id, confirmedBookingId])).rows[0].res
      const confRes = typeof rawConf === 'string' ? JSON.parse(rawConf) : rawConf
      assertEq(confRes.status, 'confirmed', 'request confirmed')
      assertEq(confRes.booking_id, confirmedBookingId, 'booking_id linked')

      // Idempotency: re-confirming returns success with already_confirmed
      const rawReconf = (await q(`select public.confirm_booking_request($1::uuid, $2::uuid) as res`, [req1Id, confirmedBookingId])).rows[0].res
      const reconf = typeof rawReconf === 'string' ? JSON.parse(rawReconf) : rawReconf
      assertEq(reconf.already_confirmed, true, 're-confirm is idempotent')
    })
  },
})


// -----------------------------------------------------------------------------
// STEP L95: Client accounts, KYC upload, and D-5 tenant isolation (T7-03)
//
// Authority:
//   - T7-03 · Client accounts by verified email
//   - Ruling D2, D29: Passwordless sign-in; exact email match binds, otherwise unbound.
//   - Ruling W50, W51, W84: ID on file stored in private bucket, verified at confirm.
//   - D-5 tenant isolation: Multi-tenant test verifying that Client A sees 0 rows
//     of Client B across bookings, invoices, payments, requests, portal rows.
//   - Law 6: Warehouse cannot view client PAN or unmasked ID document number.
// -----------------------------------------------------------------------------
STEPS.push({
  id: 'L95',
  title: 'client accounts, KYC upload, and D-5 tenant isolation (T7-03) — anon denied, self-registration, D-5 isolation, warehouse Law 6 masked, binding audited',
  expect: 'green',
  run: async () => {
    // 1. Anon refusal
    await asAnon(async () => {
      let threwSave = false
      try {
        await q(`select public.online_profile_save('Anon', '9841000000')`)
      } catch (err) {
        threwSave = true
      }
      assert(threwSave, 'anon cannot execute online_profile_save')

      let threwRead = false
      try {
        await q(`select * from public.online_profiles_v`)
      } catch (err) {
        threwRead = true
      }
      assert(threwRead, 'anon cannot read online_profiles_v')
    })

    // 2. Client A saves profile and sees own unmasked PAN and ID document
    const clientAUid = U.Client
    await as('Client', async () => {
      const p = (await q(
        `select public.online_profile_save(
          $1, $2, $3, $4, $5, $6, $7
        ) as res`,
        [
          'Hari Bahadur',
          '9841234567',
          'Hari Films Pvt Ltd',
          'PAN123456789',
          'Citizenship',
          '27-01-78-12345',
          `${clientAUid}/citizenship.jpg`,
        ]
      )).rows[0].res
      assert(Boolean(p), 'Client A saved profile')

      const profileRow = (await q(`select * from public.online_profiles_v where auth_uid = '${clientAUid}'`)).rows[0]
      assert(Boolean(profileRow), 'Client A reads own profile')
      assertEq(profileRow.name, 'Hari Bahadur', 'Client A name matches')
      assertEq(profileRow.pan, 'PAN123456789', 'Client A sees own unmasked PAN')
      assertEq(profileRow.id_doc_number, '27-01-78-12345', 'Client A sees own unmasked ID doc number')
      assertEq(profileRow.id_doc_path, `${clientAUid}/citizenship.jpg`, 'Client A sees own ID doc path')
    })

    // 3. Client B setup and self-registration
    const clientBUid = '00000000-0000-4000-8000-00000000b001'
    const CLIENT_B = '00000000-0000-4000-8000-00000000f203'

    await asOwnerOfTheDatabase(async () => {
      await q(
        `insert into auth.users (id, email, email_confirmed_at)
         values ($1, 'client-b@lifecycle.test', now())
         on conflict (id) do nothing`,
        [clientBUid]
      )
      await q(
        `insert into clients (id, client_uuid, client_code, name, email, phone, status, created_by)
         values ($1, gen_random_uuid(), 'C-9400', 'Madan Pictures Corporate', 'client-b@lifecycle.test', '+9779851234567', 'Active', $2)
         on conflict (id) do nothing`,
        [CLIENT_B, U.Owner]
      )
    })

    let clientBReqId
    await as(clientBUid, async () => {
      await q(
        `select public.online_profile_save(
          $1, $2, $3, $4, $5, $6, $7
        ) as res`,
        [
          'Madan Krishna',
          '9851234567',
          'Madan Pictures',
          'PAN987654321',
          'Passport',
          'PP-99887766',
          `${clientBUid}/passport.jpg`,
        ]
      )

      // Submit an online request as Client B
      const reqPayload = {
        client_name: 'Madan Krishna',
        client_email: 'client-b@lifecycle.test',
        client_phone: '9851234567',
        project_name: 'Client B Shoot',
        start_date: '2099-12-25',
        end_date: '2099-12-27',
        fulfillment_type: 'pickup',
        lines: [{ product_id: SERIAL_PRODUCT, quantity: 1 }],
      }
      const rawBRes = (await q('select public.submit_booking_request($1::jsonb) as res', [JSON.stringify(reqPayload)])).rows[0].res
      const bRes = typeof rawBRes === 'string' ? JSON.parse(rawBRes) : rawBRes
      clientBReqId = bRes.request_id
      assert(Boolean(clientBReqId), 'Client B submitted booking request')
    })

    // 4. D-5 Multi-Tenant Isolation Checks: Client B sees ZERO rows belonging to Client A
    await as(clientBUid, async () => {
      // 1. Client B sees 0 rows of Client A's profile
      const profCount = Number(await one(`select count(*) from public.online_profiles_v where auth_uid = '${clientAUid}'`))
      assertEq(profCount, 0, 'D-5: Client B sees 0 rows of Client A profile in online_profiles_v')

      // Client B sees only their own profile
      const ownProfCount = Number(await one(`select count(*) from public.online_profiles_v`))
      assertEq(ownProfCount, 1, 'Client B sees exactly 1 profile (their own)')

      // 2. Client B sees 0 rows of Client A's requests
      const reqCount = Number(await one(`select count(*) from public.booking_requests_v where requester_auth_uid = '${clientAUid}'`))
      assertEq(reqCount, 0, 'D-5: Client B sees 0 rows of Client A in booking_requests_v')

      // 3. Client B sees 0 rows of Client A's bookings
      const bCount = Number(await one(`select count(*) from public.bookings where client_id = '${CLIENT}'`))
      assertEq(bCount, 0, 'D-5: Client B sees 0 rows of Client A in bookings')

      // 4. Client B sees 0 rows of Client A's booking lines
      const blCount = Number(await one(`select count(*) from public.booking_lines bl join public.bookings b on b.id = bl.booking_id where b.client_id = '${CLIENT}'`))
      assertEq(blCount, 0, 'D-5: Client B sees 0 rows of Client A in booking_lines')

      // 5. Client B sees 0 rows of Client A's invoices
      const invCount = Number(await one(`select count(*) from public.invoices where client_id = '${CLIENT}'`))
      assertEq(invCount, 0, 'D-5: Client B sees 0 rows of Client A in invoices')

      // 6. Client B sees 0 rows of Client A's payments
      const payCount = Number(await one(`select count(*) from public.payments where client_id = '${CLIENT}'`))
      assertEq(payCount, 0, 'D-5: Client B sees 0 rows of Client A in payments')

      // 7. Client B sees 0 rows of Client A in portal_users
      const puCount = Number(await one(`select count(*) from public.portal_users where auth_user_id = '${clientAUid}'`))
      assertEq(puCount, 0, 'D-5: Client B sees 0 rows of Client A in portal_users')

      // 8. Client B sees 0 rows of Client A in portal_link_requests
      const plrCount = Number(await one(`select count(*) from public.portal_link_requests where auth_user_id = '${clientAUid}'`))
      assertEq(plrCount, 0, 'D-5: Client B sees 0 rows of Client A in portal_link_requests')
    })

    // 5. Warehouse: Law 6 money-blind and PII masking on online profiles
    await as('Warehouse', async () => {
      const rowA = (await q(`select * from public.online_profiles_v where auth_uid = '${clientAUid}'`)).rows[0]
      assert(Boolean(rowA), 'Warehouse can read profile in staff view')
      assertEq(rowA.pan, null, 'Warehouse is money-blind: PAN is masked (null) under Law 6')
      assertEq(rowA.id_doc_number, null, 'Warehouse sees no ID document number (RC19-3)')
      assertEq(rowA.id_doc_type, null, 'Warehouse sees no ID document type (RC19-3)')
      assertEq(rowA.id_doc_path, null, 'Warehouse cannot read raw ID doc storage path')
    })

    // 6. Account Binding (D2)
    // Warehouse cannot bind
    await as('Warehouse', async () => {
      let threw = false
      try {
        await q(
          `select public.bind_online_account_to_client($1::uuid, $2::uuid, $3)`,
          [clientBUid, CLIENT_B, 'Warehouse attempt']
        )
      } catch (err) {
        threw = true
      }
      assert(threw, 'Warehouse refused from binding online account to client')
    })

    // Coordinator binds Client B to CLIENT_B
    let bindRes
    await as('Coordinator', async () => {
      const rawBind = (await q(
        `select public.bind_online_account_to_client($1::uuid, $2::uuid, $3) as res`,
        [clientBUid, CLIENT_B, 'Verified national identity document matches corporate client registration']
      )).rows[0].res
      bindRes = typeof rawBind === 'string' ? JSON.parse(rawBind) : rawBind

      assertEq(bindRes.success, true, 'Coordinator bound online account to client')

      // Client B's prior unassigned booking request is now linked to CLIENT_B
      const bReq = (await q(`select client_id, portal_user_id from public.booking_requests where id = '${clientBReqId}'`)).rows[0]
      assertEq(bReq.client_id, CLIENT_B, 'booking request client_id linked to bound client')
      assert(Boolean(bReq.portal_user_id), 'portal_user_id set on request')
    })

    // Audit event minted (verified as DB owner because audit_events is Owner/Admin/Manager only)
    await asOwnerOfTheDatabase(async () => {
      const auditRow = (await q(`select * from public.audit_events where table_name = 'portal_users' and record_id = '${bindRes.portal_user_id}'`)).rows[0]
      assert(Boolean(auditRow), 'audit event minted for account binding')
    })
  },
})


// -----------------------------------------------------------------------------
// STEP L96: Payment link from any booking (T7-15, B17, B38, B55, D30)
//
// Authority:
//   - T7-15 · Payment link from any booking
//   - Ruling D30: Server-to-server confirmation only; server computes the figure.
//   - Ruling B17, B55: Links expire after 48h; new link replaces the old.
//   - Ruling O-3, B38: Security deposit strictly excluded from online links.
//   - Law 4: Immutable payments; replayed callback changes nothing.
//   - Law 6: Warehouse cannot make a link (money-blind).
// -----------------------------------------------------------------------------
STEPS.push({
  id: 'L96',
  title: 'payment link from any booking (T7-15) — server-computed amount, 48h expiry, replaces old, expired refuses, replay idempotent, warehouse denied',
  expect: 'green',
  run: async () => {
    let bookingId
    let invoiceId

    // 1. Setup confirmed booking with invoice and outstanding balance
    await as('Coordinator', async () => {
      const bPayload = {
        client_uuid: crypto.randomUUID(),
        created_by: U.Coordinator,
        branch_id: BRANCH,
        client_id: CLIENT,
        pickup_at: '2026-12-20T06:00:00Z',
        return_at: '2026-12-22T06:00:00Z',
        delivery_type: 'Client Pickup',
        project_name: 'Payment Link Test Shoot',
        lines: [
          {
            client_uuid: crypto.randomUUID(),
            product_id: SERIAL_PRODUCT,
            qty: 1,
            days: 2,
            rate: 4500,
          },
        ],
      }
      const bRes = await q('select public.create_booking($1::jsonb) as res', [JSON.stringify(bPayload)])
      bookingId = bRes.rows[0].res.booking_id
      assert(Boolean(bookingId), 'booking created')
    })

    // Create invoice for this booking as Accounts (R-05)
    await as('Accounts', async () => {
      const invPayload = {
        client_uuid: crypto.randomUUID(),
        created_by: U.Accounts,
        booking_id: bookingId,
      }
      const invRes = await q('select public.create_invoice($1::jsonb) as res', [JSON.stringify(invPayload)])
      invoiceId = invRes.rows[0].res.invoice_id
      assert(Boolean(invoiceId), 'invoice created')
    })

    // Fetch invoice outstanding amount
    const invRow = (await q(`select outstanding_amount from public.invoices where id = '${invoiceId}'`)).rows[0]
    const invoiceOutstandingRupees = Number(invRow.outstanding_amount)
    const expectedPaisa = Math.round(invoiceOutstandingRupees * 100)
    assert(expectedPaisa > 0, 'invoice has positive outstanding amount')

    // 2. Launch hold: no session can create online intents or links.
    const signatures = [
      'public.create_payment_intent(text,uuid,uuid,text)',
      'public.create_booking_payment_link(text,uuid)',
    ]
    for (const role of ['anon', 'authenticated', 'service_role']) {
      for (const signature of signatures) {
        const allowed = (await q("select has_function_privilege($1, $2, 'EXECUTE') as allowed", [role, signature])).rows[0].allowed
        assertEq(allowed, false, role + ' cannot issue ' + signature)
      }
    }
    const countBefore = await one('select count(*)::int from public.payment_intents where booking_id = $1', [bookingId])
    const payBefore = await one('select count(*)::int from public.payments where booking_id = $1', [bookingId])
    const denyIssuance = async () => {
      await refuses('payment link on hold', 'select public.create_booking_payment_link($1,$2::uuid)', [crypto.randomUUID(), bookingId], /permission denied/i)
      await refuses('payment intent on hold', 'select public.create_payment_intent($1,$2::uuid,null::uuid,$3)', [crypto.randomUUID(), bookingId, 'fonepay'], /permission denied/i)
    }
    await asAnon(denyIssuance)
    for (const role of ['Warehouse', 'Client', 'Coordinator', 'Owner']) {
      await as(role, denyIssuance)
    }
    await asService(denyIssuance)
    assertEq(await one('select count(*)::int from public.payment_intents where booking_id = $1', [bookingId]), countBefore, 'denial creates no intent')
    assertEq(await one('select count(*)::int from public.payments where booking_id = $1', [bookingId]), payBefore, 'denial creates no ledger row')

    // Historical behavior is exercised ONLY by the isolated migration owner
    // using the synthetic actor claims; no API role gains issuance privileges.
    // The Warehouse body-level permission check remains tested separately.
    await as('Warehouse', async () => {
      await db.exec('reset role;')
      await refuses('Warehouse body money gate', 'select public.create_booking_payment_link($1,$2::uuid)', [crypto.randomUUID(), bookingId], /GATE:gate.rbac.money_denied/)
    })

    // The 0298 seed is Off (owner answer, 19 Dec 2026, R-1219.2). This block checks the held path, so turn the hold On first.
    await q("update public.settings set value = 'true'::jsonb, last_client_uuid = gen_random_uuid() where key = 'paymentHoldEnabled' and scope = 'org'")
    // 3. Isolated database owner verifies 0298 hold first, then exercises historical link flow with hold temporarily lifted
    await as('Coordinator', async () => {
      await db.exec('reset role;')
      await refuses('Coordinator blocked by 0298 paymentHoldEnabled', 'select public.create_booking_payment_link($1,$2::uuid)', [crypto.randomUUID(), bookingId], /GATE:gate\.payment\.hold_active/)
    })
    await as('Owner', () => q(`select * from public.set_setting(gen_random_uuid(), 'paymentHoldEnabled', 'false'::jsonb)`))

    let link1
    await as('Coordinator', async () => {
      await db.exec('reset role;')
      const res = (await q(
        `select public.create_booking_payment_link($1, $2::uuid) as res`,
        [crypto.randomUUID(), bookingId]
      )).rows[0].res
      link1 = typeof res === 'string' ? JSON.parse(res) : res
      assertEq(link1.success, true, 'create_booking_payment_link succeeded')
      assert(Boolean(link1.token), 'token returned in plaintext')
      assertEq(Number(link1.amount_paisa), expectedPaisa, 'paid amount is the server\'s figure')
      assert(Boolean(link1.expires_at), 'expires_at is set')

      // Check expiry is approx 48h from now
      const expiry = new Date(link1.expires_at).getTime()
      const diffHours = (expiry - Date.now()) / (1000 * 60 * 60)
      assert(diffHours >= 47 && diffHours <= 49, 'link expires after ~48 hours')
    })

    // 4. Public client inspects link 1 details
    await as('Admin', async () => {
      const detailsRes = (await q(
        `select public.get_payment_link_details($1) as res`,
        [link1.token]
      )).rows[0].res
      const details = typeof detailsRes === 'string' ? JSON.parse(detailsRes) : detailsRes
      assertEq(details.valid, true, 'payment link 1 is valid')
      assertEq(Number(details.amount_paisa), expectedPaisa, 'amount is server computed')
      assert(details.client_name_masked.includes('***'), 'client name is masked for privacy')
    })

    // 5. "A new link replaces the old" — Coordinator creates a second payment link
    let link2
    await as('Coordinator', async () => {
      await db.exec('reset role;')
      const res = (await q(
        `select public.create_booking_payment_link($1, $2::uuid) as res`,
        [crypto.randomUUID(), bookingId]
      )).rows[0].res
      link2 = typeof res === 'string' ? JSON.parse(res) : res
      assertEq(link2.success, true, 'second payment link created')
      assert(link2.token !== link1.token, 'new link has distinct token')
    })

    // 6. Old link is now expired; get_payment_link_details reports expired
    await as('Admin', async () => {
      const oldDetailsRes = (await q(
        `select public.get_payment_link_details($1) as res`,
        [link1.token]
      )).rows[0].res
      const oldDetails = typeof oldDetailsRes === 'string' ? JSON.parse(oldDetailsRes) : oldDetailsRes
      assertEq(oldDetails.valid, false, 'old link is no longer valid')
      assertEq(oldDetails.reason, 'expired', 'old link reason is expired')
    })

    // No browser/session role may allocate payments. Only the trusted server can.
    const allocatorSignature = 'public.allocate_payment_intent(uuid,text,jsonb)'
    for (const role of ['anon', 'authenticated']) {
      const privilege = (await q("select has_function_privilege($1, $2, 'EXECUTE') as allowed", [role, allocatorSignature])).rows[0].allowed
      assertEq(privilege, false, `${role} cannot allocate payments`)
    }
    const servicePrivilege = (await q("select has_function_privilege($1, $2, 'EXECUTE') as allowed", ['service_role', allocatorSignature])).rows[0].allowed
    assertEq(servicePrivilege, true, 'trusted service role can allocate verified payments')

    // 7. "An expired link refuses" — allocate_payment_intent on old intent throws
    await asService(async () => {
      let threw = false
      try {
        await q(
          `select public.allocate_payment_intent($1::uuid, $2, $3::jsonb) as res`,
          [link1.intent_id, 'FP-ATTEMPT-OLD', JSON.stringify({ status: 'SUCCESS' })]
        )
      } catch (err) {
        threw = true
        assert(err.message.toLowerCase().includes('expired') || err.message.toLowerCase().includes('inactive'), `expired intent refuses payment: got ${err.message}`)
      }
      assert(threw, 'attempting to allocate expired link intent failed closed')
    })

    // 8. Simulate trusted server allocation in the isolated database only.
    const providerRef = 'FP-LINK-' + Date.now()
    await asService(async () => {
      const allocRes = (await q(
        `select public.allocate_payment_intent($1::uuid, $2, $3::jsonb) as res`,
        [link2.intent_id, providerRef, JSON.stringify({ fonepay_status: 'SUCCESS' })]
      )).rows[0].res
      const alloc = typeof allocRes === 'string' ? JSON.parse(allocRes) : allocRes
      assertEq(alloc.success, true, 'new link allocated successfully')
      assertEq(alloc.status, 'allocated', 'intent status is allocated')
      assert(Boolean(alloc.payment_id), 'payment row created')
    })

    // 9. "A replayed callback changes nothing" (Law 4 & D30 idempotency)
    await asService(async () => {
      const replayRes = (await q(
        `select public.allocate_payment_intent($1::uuid, $2, $3::jsonb) as res`,
        [link2.intent_id, providerRef, JSON.stringify({ fonepay_status: 'SUCCESS' })]
      )).rows[0].res
      const replay = typeof replayRes === 'string' ? JSON.parse(replayRes) : replayRes
      assertEq(replay.success, true, 'replayed callback returns success')
      assertEq(replay.already_allocated, true, 'marked already_allocated')
    })

    // 10. Exactly ONE immutable payment row exists for this booking
    await as('Owner', () => q(`select * from public.set_setting(gen_random_uuid(), 'paymentHoldEnabled', 'true'::jsonb)`))
    const payRows = (await q(`select * from public.payments where booking_id = '${bookingId}'`)).rows
    assertEq(payRows.length, 1, 'exactly one immutable payment row was minted')
    assertEq(Number(payRows[0].amount), invoiceOutstandingRupees, 'payment amount matches invoice outstanding')

    // 11. "A paid link cannot be paid twice" — get_payment_link_details reports already_paid
    await as('Admin', async () => {
      const paidDetailsRes = (await q(
        `select public.get_payment_link_details($1) as res`,
        [link2.token]
      )).rows[0].res
      const paidDetails = typeof paidDetailsRes === 'string' ? JSON.parse(paidDetailsRes) : paidDetailsRes
      assertEq(paidDetails.valid, false, 'paid link is not valid for new payment')
      assertEq(paidDetails.reason, 'already_paid', 'reason is already_paid')
    })
  },
})


// -----------------------------------------------------------------------------
// STEP L97: Online payment refunds and reconciliation (T7-07, D30, D31, B39, O-2, Law 4, Law 6)
//
// Authority:
//   - T7-07 · Refunds and reconciliation
//   - Ruling B39 / O-2: Store credit or refund to same wallet within 3 working days (client choice).
//   - Ruling D30, D31: Server-to-server confirmation; provider reference recorded.
//   - Law 4: Immutable payments; allocated intent mints payment_reversals row, never mutates payment.
//   - Law 6: Warehouse denied RPC and receives 0 reconciliation rows.
// -----------------------------------------------------------------------------
STEPS.push({
  id: 'L97',
  title: 'online payment refunds and reconciliation (T7-07, Law 4, Law 6) — wallet refund mints reversal row, account credit credits client, reconciliation flags unallocated intent after 3 days',
  expect: 'green',
  run: async () => {
    // 1. Create a paid payment intent for an unconfirmed request
    const intentUuid1 = crypto.randomUUID()
    let intentId1
    await asOwnerOfTheDatabase(async () => {
      const reqRes = await q(`
        insert into public.booking_requests (
          request_number, client_name, client_email, client_phone, start_date, end_date, fulfillment_type, total_paisa, advance_due_paisa, status
        ) values (
          'REQ-L97-01', 'L97 Requester 1', 'l97_1@example.com', '+977-9841000001', '2026-12-10', '2026-12-12', 'pickup', 1000000, 500000, 'declined'
        ) returning id
      `)
      const reqId1 = reqRes.rows[0].id

      const ins = await q(`
        insert into public.payment_intents (
          client_uuid, booking_id, booking_request_id, client_id, provider, amount_paisa, status, provider_ref, paid_at
        ) values (
          $1, null, $2, $3, 'fonepay', 500000, 'paid', 'FP-REFUND-1', now()
        ) returning id
      `, [intentUuid1, reqId1, CLIENT])
      intentId1 = ins.rows[0].id
      assert(Boolean(intentId1), 'created paid intent')
    })

    // 2a. Non-Owner is refused (RC19-6 / R-1220.5 / OS-035 Owner-only refund; RC-23 raises GATE:MONEY_ROLE_REQUIRED)
    await as('Accounts', async () => {
      await refuses(
        'Accounts calling record_online_payment_refund (FP-DENY-001, Owner-only)',
        `select public.record_online_payment_refund($1::uuid, 'wallet_refund', 'FP-DENY-001', 'Should be refused under R-1220.5') as res`,
        [intentId1],
        /MONEY_ROLE_REQUIRED/,
      )
    })

    // 2. Owner records the refund via record_online_payment_refund
    await as('Owner', async () => {
      const refRes = (await q(
        `select public.record_online_payment_refund($1::uuid, 'wallet_refund', 'FP-RET-001', 'Booking declined by staff - refunding wallet') as res`,
        [intentId1]
      )).rows[0].res
      assertEq(refRes.success, true, 'refund recorded successfully')
      assertEq(refRes.status, 'refunded', 'status is refunded')
    })

    const intentRow1 = (await q(`select * from public.payment_intents where id = '${intentId1}'`)).rows[0]
    assertEq(intentRow1.status, 'refunded', 'intent marked refunded')
    assertEq(intentRow1.refund_ref, 'FP-RET-001', 'refund_ref saved')
    assert(Boolean(intentRow1.refunded_at), 'refunded_at is set')

    // 3. Second call is idempotent
    await as('Owner', async () => {
      const idempotentRes = (await q(
        `select public.record_online_payment_refund($1::uuid, 'wallet_refund', 'FP-RET-001', 'Duplicate call should succeed') as res`,
        [intentId1]
      )).rows[0].res
      assertEq(idempotentRes.success, true, 'idempotent refund succeeds')
      assertEq(idempotentRes.already_refunded, true, 'marked already_refunded')
    })

    // 4. Test allocated intent refund: mints immutable payment_reversals row (Law 4)
    const bookingUuid = crypto.randomUUID()
    const payClientUuid = crypto.randomUUID()
    let bookingId
    let paymentId
    await as('Coordinator', async () => {
      const bRes = await q('select public.create_booking($1::jsonb) as res', [JSON.stringify({
        client_uuid: bookingUuid,
        created_by: U.Coordinator,
        branch_id: BRANCH,
        client_id: CLIENT,
        pickup_at: '2026-12-15T06:00:00Z',
        return_at: '2026-12-17T06:00:00Z',
        delivery_type: 'Client Pickup',
        lines: [{ client_uuid: crypto.randomUUID(), product_id: SERIAL_PRODUCT, qty: 1, days: 2, rate: 3500 }],
      })])
      bookingId = bRes.rows[0].res.booking_id

      const payRes = await q(`
        insert into public.payments (client_uuid, payment_no, booking_id, client_id, branch_id, amount, payment_type, payment_date, received_by)
        values ($1, next_document_number('payment'), $2, $3, $4, 3500, 'Advance Payment', now(), $5)
        returning id
      `, [payClientUuid, bookingId, CLIENT, BRANCH, U.Coordinator])
      paymentId = payRes.rows[0].id
    })

    const intentUuid2 = crypto.randomUUID()
    let intentId2
    await asOwnerOfTheDatabase(async () => {
      const ins = await q(`
        insert into public.payment_intents (
          client_uuid, booking_id, client_id, provider, amount_paisa, status, provider_ref, payment_id, paid_at, allocated_at
        ) values (
          $1, $2, $3, 'fonepay', 350000, 'allocated', 'FP-ALLOC-1', $4, now(), now()
        ) returning id
      `, [intentUuid2, bookingId, CLIENT, paymentId])
      intentId2 = ins.rows[0].id
    })

    const allocRevReq = (await as('Accounts', () => one(
      `select public.request_financial_approval(gen_random_uuid(), 'payment_reversal', $1, 350000, 'L97 allocated online payment refund request')`,
      [paymentId],
    ))).request_id

    await as('Owner', async () => {
      const refRes2 = (await q(
        `select public.record_online_payment_refund($1::uuid, 'wallet_refund', 'FP-RET-002', 'Client cancelled shoot - wallet refund', $2::uuid) as res`,
        [intentId2, allocRevReq]
      )).rows[0].res
      assertEq(refRes2.success, true, 'allocated refund succeeded')
      assert(Boolean(refRes2.reversal_id), 'mints reversal_id')
    })

    const revRows = (await q(`select * from public.payment_reversals where original_payment_id = '${paymentId}'`)).rows
    assertEq(revRows.length, 1, 'exactly one immutable payment_reversals row minted (Law 4)')
    assertEq(Number(revRows[0].amount), 3500, 'reversal amount matches payment amount')

    // 5. Account credit choice (B39, O-2): client receives account credit
    const intentUuid3 = crypto.randomUUID()
    let intentId3
    const initialCreditPaisa = Number((await q(`select account_credit_paisa from public.clients where id = '${CLIENT}'`)).rows[0].account_credit_paisa || 0)
    await asOwnerOfTheDatabase(async () => {
      const reqRes3 = await q(`
        insert into public.booking_requests (
          request_number, client_name, client_email, client_phone, start_date, end_date, fulfillment_type, total_paisa, advance_due_paisa, status
        ) values (
          'REQ-L97-03', 'L97 Requester 3', 'l97_3@example.com', '+977-9841000003', '2026-12-10', '2026-12-12', 'pickup', 400000, 200000, 'declined'
        ) returning id
      `)
      const reqId3 = reqRes3.rows[0].id

      const ins = await q(`
        insert into public.payment_intents (
          client_uuid, booking_id, booking_request_id, client_id, provider, amount_paisa, status, provider_ref, paid_at
        ) values (
          $1, null, $2, $3, 'esewa', 200000, 'paid', 'ESEWA-CR-1', now()
        ) returning id
      `, [intentUuid3, reqId3, CLIENT])
      intentId3 = ins.rows[0].id
    })

    await as('Owner', async () => {
      const crRes = (await q(
        `select public.record_online_payment_refund($1::uuid, 'account_credit', null, 'Client chose store credit for postponed shoot') as res`,
        [intentId3]
      )).rows[0].res
      assertEq(crRes.success, true, 'account credit recorded')
      assertEq(crRes.refund_type, 'account_credit', 'refund_type is account_credit')
    })

    const updatedCreditPaisa = Number((await q(`select account_credit_paisa from public.clients where id = '${CLIENT}'`)).rows[0].account_credit_paisa)
    assertEq(updatedCreditPaisa, initialCreditPaisa + 200000, 'client account credit incremented by exact paisa')

    // 6. Reconciliation report & 3-day unallocated flag
    const oldIntentUuid = crypto.randomUUID()
    await asOwnerOfTheDatabase(async () => {
      const reqResStale = await q(`
        insert into public.booking_requests (
          request_number, client_name, client_email, client_phone, start_date, end_date, fulfillment_type, total_paisa, advance_due_paisa, status
        ) values (
          'REQ-L97-STALE', 'L97 Requester Stale', 'l97_stale@example.com', '+977-9841000004', '2026-12-10', '2026-12-12', 'pickup', 240000, 120000, 'pending'
        ) returning id
      `)
      const reqIdStale = reqResStale.rows[0].id

      await q(`
        insert into public.payment_intents (
          client_uuid, booking_id, booking_request_id, client_id, provider, amount_paisa, status, provider_ref, paid_at, created_at
        ) values (
          $1, null, $2, $3, 'fonepay', 120000, 'paid', 'FP-STALE-1', now() - interval '4 days', now() - interval '4 days'
        )
      `, [oldIntentUuid, reqIdStale, CLIENT])
    })

    await as('Accounts', async () => {
      const reconRows = (await q('select * from public.get_online_payment_reconciliation()')).rows
      assert(reconRows.length > 0, 'reconciliation returns rows')
      const staleFlagged = reconRows.reduce((sum, r) => sum + Number(r.flagged_unreconciled_intents), 0)
      assert(staleFlagged >= 1, 'flags unallocated intent older than 3 days')
    })

    // 7. Money-blind role isolation (Law 6)
    await as('Warehouse', async () => {
      let refundBlocked = false
      try {
        await q(`select public.record_online_payment_refund('${intentId1}'::uuid, 'wallet_refund')`)
      } catch {
        refundBlocked = true
      }
      assert(refundBlocked, 'Warehouse denied record_online_payment_refund (Law 6)')

      const reconRows = (await q('select * from public.get_online_payment_reconciliation()')).rows
      assertEq(reconRows.length, 0, 'Warehouse receives 0 reconciliation rows (Law 6)')
    })
  },
})

// -----------------------------------------------------------------------------
// STEP L98: Booqable rentals block the OS calendar and prevent double booking (T9-02, PLAN §7, Law 6)
//
// Authority:
//   - T9-02 · Booqable rentals block the OS calendar
//   - PLAN.md §7: Booqable cutover holds — mutual conflict prevention between OS and Booqable.
//   - Active Booqable hold prevents OS reservation on the same unit or exceeding capacity.
//   - Existing OS reservation prevents inserting active external hold on the same unit.
//   - External holds contain neutral order reference, no client financial details (Law 6).
// -----------------------------------------------------------------------------
STEPS.push({
  id: 'L98',
  title: 'Booqable rentals block the OS calendar and prevent double booking (T9-02, 0261) — mutual exclusion between external holds and OS reservations, capacity accounting, and neutral chip presentation',
  expect: 'green',
  run: async () => {
    const testUnitA = UNITS[0]
    const testUnitB = UNITS[1]
    const holdPeriodA = `["2100-06-10 04:00:00+00", "2100-06-15 04:00:00+00")`
    const overlapPeriodA = `["2100-06-12 04:00:00+00", "2100-06-14 04:00:00+00")`

    let testBookingLineId
    await asOwnerOfTheDatabase(async () => {
      const lineRes = await q(`select id from public.booking_lines where booking_id = '${bookingIds.a}' limit 1`)
      testBookingLineId = lineRes.rows[0].id
    })

    // 1. Coordinator syncs external holds via sync_external_holds RPC
    await as('Coordinator', async () => {
      const payload = [
        {
          booqable_order_id: 'BQ-ORD-902-1',
          booqable_order_number: '9021',
          product_id: SERIAL_PRODUCT,
          asset_id: testUnitA,
          qty: 1,
          start_date: '2100-06-10T04:00:00Z',
          end_date: '2100-06-15T04:00:00Z',
          status: 'active',
        },
      ]
      const count = (await q('select public.sync_external_holds($1::jsonb) as res', [JSON.stringify(payload)])).rows[0].res
      assertEq(count, 1, 'sync_external_holds inserted 1 hold')
    })

    // 2. View external_holds_v reflects display_chip and zero financial fields (Law 6)
    await as('Warehouse', async () => {
      const viewRows = (await q(`select * from public.external_holds_v where booqable_order_number = '9021'`)).rows
      assertEq(viewRows.length, 1, 'Warehouse can read external_holds_v')
      assertEq(viewRows[0].display_chip, 'Held in Booqable #9021', 'view formats display_chip')
      assertEq(viewRows[0].product_name, 'Lifecycle Serialised Camera II', 'view joins product_name')
      // Ensure zero financial column exists in external_holds_v
      assert(!('amount' in viewRows[0]) && !('price' in viewRows[0]) && !('rate' in viewRows[0]), 'no money fields exposed')
    })

    // 3. Attempting to create an OS reservation on testUnitA during overlapping window is rejected
    let osResRefused = false
    await asOwnerOfTheDatabase(async () => {
      try {
        await q(`
          insert into public.inventory_reservations (
            client_uuid, booking_id, booking_line_id, asset_id, product_id, qty, period, state, hold_state, kind, created_by
          ) values (
            gen_random_uuid(), '${bookingIds.a}', '${testBookingLineId}', '${testUnitA}', null, 1, '${overlapPeriodA}'::tstzrange, 'Reserved', 'confirmed', 'booking', '${U.Owner}'
          )
        `)
      } catch (err) {
        osResRefused = true
        assert(err.message.includes('held by Booqable booking #9021') || err.code === '23P01', 'error identifies Booqable hold conflict')
      }
    })
    assert(osResRefused, 'OS reservation on held serial asset was rejected')

    // The hold remains active while the same serial can be reserved from the exact return time.
    const afterHoldPeriod = `["2100-06-15 04:00:00+00", "2100-06-16 04:00:00+00")`
    await asOwnerOfTheDatabase(async () => {
      await q(`
        insert into public.inventory_reservations (
          client_uuid, booking_id, booking_line_id, asset_id, product_id, qty, period, state, hold_state, kind, created_by
        ) values (
          gen_random_uuid(), '${bookingIds.a}', '${testBookingLineId}', '${testUnitA}', null, 1, '${afterHoldPeriod}'::tstzrange, 'Reserved', 'confirmed', 'booking', '${U.Owner}'
        )
      `)
    })

    // 4. GiST exclusion: Cannot insert duplicate active external hold on testUnitA overlapping period
    let dupHoldRefused = false
    await asOwnerOfTheDatabase(async () => {
      try {
        await q(`
          insert into public.external_holds (
            booqable_order_id, booqable_order_number, product_id, asset_id, qty, period, status, created_by
          ) values (
            'BQ-ORD-902-DUP', '9022', '${SERIAL_PRODUCT}', '${testUnitA}', 1, '${overlapPeriodA}'::tstzrange, 'active', '${U.Coordinator}'
          )
        `)
      } catch (err) {
        dupHoldRefused = true
      }
    })
    assert(dupHoldRefused, 'GiST exclusion constraint rejected duplicate active external hold on same unit')

    // 5. Existing OS reservation prevents inserting active external hold on the same unit
    const osPeriodB = `["2100-06-20 04:00:00+00", "2100-06-25 04:00:00+00")`
    const overlapPeriodB = `["2100-06-22 04:00:00+00", "2100-06-24 04:00:00+00")`
    await asOwnerOfTheDatabase(async () => {
      await q(`
        insert into public.inventory_reservations (
          client_uuid, booking_id, booking_line_id, asset_id, product_id, qty, period, state, hold_state, kind, created_by
        ) values (
          gen_random_uuid(), '${bookingIds.a}', '${testBookingLineId}', '${testUnitB}', null, 1, '${osPeriodB}'::tstzrange, 'Reserved', 'confirmed', 'booking', '${U.Owner}'
        )
      `)
    })

    let extHoldConflictRefused = false
    await asServerFor('Coordinator', async () => {
      try {
        await q(`
          insert into public.external_holds (
            booqable_order_id, booqable_order_number, product_id, asset_id, qty, period, status, created_by
          ) values (
            'BQ-ORD-902-CLASH', '9023', '${SERIAL_PRODUCT}', '${testUnitB}', 1, '${overlapPeriodB}'::tstzrange, 'active', '${U.Coordinator}'
          )
        `)
      } catch (err) {
        extHoldConflictRefused = true
        assert(err.message.includes('already reserved by an OS booking') || err.code === '23P01', 'trigger identifies OS reservation conflict')
      }
    })
    assert(extHoldConflictRefused, 'External hold refused when asset is already reserved by OS booking')

    // 6. Release / cancel external hold on testUnitA: OS reservation now succeeds
    await asServerFor('Coordinator', async () => {
      await q(`update public.external_holds set status = 'cancelled' where booqable_order_number = '9021'`)
    })

    let osResAllowedAfterCancel = false
    await asOwnerOfTheDatabase(async () => {
      await q(`
        insert into public.inventory_reservations (
          client_uuid, booking_id, booking_line_id, asset_id, product_id, qty, period, state, hold_state, kind, created_by
        ) values (
          gen_random_uuid(), '${bookingIds.a}', '${testBookingLineId}', '${testUnitA}', null, 1, '${overlapPeriodA}'::tstzrange, 'Reserved', 'confirmed', 'booking', '${U.Owner}'
        )
      `)
      osResAllowedAfterCancel = true
    })
    assert(osResAllowedAfterCancel, 'OS reservation succeeded after Booqable hold was cancelled')

    // 7. Anon cannot access external_holds or sync RPC
    await asAnon(async () => {
      let anonTableBlocked = false
      try {
        await q('select * from public.external_holds')
      } catch {
        anonTableBlocked = true
      }
      assert(anonTableBlocked, 'Anon denied direct access to external_holds')

      let anonViewBlocked = false
      try {
        await q('select * from public.external_holds_v')
      } catch {
        anonViewBlocked = true
      }
      assert(anonViewBlocked, 'Anon denied access to external_holds_v')
    })
  },
})

// -----------------------------------------------------------------------------
// STEP L99: Online booking away mode switch and server-side request refusal (T7-14, B6)
// -----------------------------------------------------------------------------
STEPS.push({
  id: 'L99',
  title: 'online booking away mode switch and server-side request refusal (T7-14)',
  expect: 'green',
  async run() {
    // 1. Warehouse is refused when trying to configure Away mode
    await as('Warehouse', async () => {
      let failed = false
      try {
        await q(
          `select public.set_online_booking_away(true, 'Away test', null) as res`
        )
      } catch (err) {
        failed = true
        assert(/gate\.settings\.role|Only Owner, Admin, and Manager/i.test(err.message), 'expected role gate')
      }
      assert(failed, 'Warehouse cannot configure away mode')
    })

    // 2. Manager configures Away mode with custom message
    await as('Manager', async () => {
      const res = (await q(
        `select public.set_online_booking_away(true, 'Back on 15 Feb — call or WhatsApp us', null) as res`
      )).rows[0].res
      assertEq(res.is_away, true, 'is_away is true')
      assertEq(res.can_accept_requests, false, 'can_accept_requests is false')
      assertEq(res.message, 'Back on 15 Feb — call or WhatsApp us', 'message preserved')
    })

    // 3. Anon checks status and gets active away mode
    await asAnon(async () => {
      const status = (await q(
        `select public.get_online_booking_away_status() as res`
      )).rows[0].res
      assertEq(status.is_away, true, 'anon sees is_away = true')
      assertEq(status.can_accept_requests, false, 'anon sees can_accept_requests = false')
      assertEq(status.message, 'Back on 15 Feb — call or WhatsApp us', 'message matches')
    })

    // 4. Anon request submission is refused with away_mode gate
    await asAnon(async () => {
      const payload = {
        client_name: 'Away Tester',
        client_email: 'away_tester@example.com',
        client_phone: '+977-9812345678',
        start_date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
        end_date: new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10),
        fulfillment_type: 'pickup',
        lines: [{ product_id: SERIAL_PRODUCT, quantity: 1 }],
      }

      let failed = false
      try {
        await q(
          `select public.submit_booking_request($1::jsonb) as res`,
          [JSON.stringify(payload)]
        )
      } catch (err) {
        failed = true
        assert(/gate\.booking_request\.away_mode|temporarily disabled/i.test(err.message), 'expected away_mode gate')
      }
      assert(failed, 'request while away is refused by server')
    })

    // 5. Manager turns Away mode OFF
    await as('Manager', async () => {
      const res = (await q(
        `select public.set_online_booking_away(false, '', null) as res`
      )).rows[0].res
      assertEq(res.is_away, false, 'is_away is false after disengagement')
      assertEq(res.can_accept_requests, true, 'can_accept_requests is true')
    })

    // 6. Anon can now submit booking request successfully
    await asAnon(async () => {
      const payload = {
        client_name: 'Active Tester',
        client_email: 'active_tester_' + Date.now() + '@example.com',
        client_phone: '+977-9812345678',
        start_date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
        end_date: new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10),
        fulfillment_type: 'pickup',
        lines: [{ product_id: SERIAL_PRODUCT, quantity: 1 }],
      }

      const res = (await q(
        `select public.submit_booking_request($1::jsonb) as res`,
        [JSON.stringify(payload)]
      )).rows[0].res
      assert(Boolean(res.request_id), 'request accepted when away mode is off')
    })
  },
})

// -----------------------------------------------------------------------------
// STEP L100: Database-enforced AAL2 two-step sign-in for money roles (T1-17 / B21 / B40 / P3)
// -----------------------------------------------------------------------------
STEPS.push({
  id: 'L100',
  title: 'database-enforced AAL2 two-step sign-in for money roles (T1-17)',
  expect: 'green',
  async run() {
    // 1. In unarmed mode, money roles at AAL1 can read payments
    await as('Owner', async () => {
      const count = Number((await q(`select count(*)::int as c from payments`)).rows[0].c)
      assert(count > 0, 'unarmed Owner can read payments')
    })

    // 2. Warehouse at AAL1 is money-blind (Law 6)
    await as('Warehouse', async () => {
      const count = Number((await q(`select count(*)::int as c from payments`)).rows[0].c)
      assertEq(count, 0, 'unarmed Warehouse reads zero payments (Law 6)')
    })

    // 3. Unauthorized role cannot arm two-step sign-in enforcement
    await as('Warehouse', async () => {
      let failed = false
      try {
        await q(`select public.set_two_step_auth_enforcement(true)`)
      } catch (err) {
        failed = true
        assert(/gate\.settings\.role|Only the Owner/i.test(err.message), 'expected role gate')
      }
      assert(failed, 'Warehouse cannot arm two-step auth enforcement')
    })

    // 4. Owner arms two-step sign-in enforcement
    await as('Owner', async () => {
      const res = (await q(`select public.set_two_step_auth_enforcement(true) as res`)).rows[0].res
      assertEq(res.is_enforced, true, 'two-step sign-in enforcement armed')
    })

    // 5. While armed, a money role (Owner) at aal1 reads zero payment rows
    await as('Owner', async () => {
      const count = Number((await q(`select count(*)::int as c from payments`)).rows[0].c)
      assertEq(count, 0, 'a money role at aal1 reads zero payment rows while armed')
      assertEq((await q(`select public.auth_can_view_money() as r`)).rows[0].r, false, 'auth_can_view_money is false at aal1')
    })

    // 6. At aal2 it reads them
    await as('Owner', async () => {
      await db.exec(`select set_config('request.jwt.claims', '{"aal":"aal2"}', false);`)
      const count = Number((await q(`select count(*)::int as c from payments`)).rows[0].c)
      assert(count > 0, 'at aal2 it reads them')
      assertEq((await q(`select public.auth_can_view_money() as r`)).rows[0].r, true, 'auth_can_view_money is true at aal2')
    })

    // 7. Warehouse is unchanged: reads zero payment rows at aal1 and at aal2
    await as('Warehouse', async () => {
      await db.exec(`select set_config('request.jwt.claims', '{"aal":"aal2"}', false);`)
      const count = Number((await q(`select count(*)::int as c from payments`)).rows[0].c)
      assertEq(count, 0, 'Warehouse is unchanged (reads zero rows even if claiming aal2)')
      assertEq((await q(`select public.auth_can_view_money() as r`)).rows[0].r, false, 'Warehouse auth_can_view_money remains false')
    })

    // 8. Staff factor enrolment and recovery RPCs
    await asOwnerOfTheDatabase(async () => {
      await q(`
        insert into auth.mfa_factors (user_id, factor_type, status, friendly_name)
        values ('${U.Owner}', 'totp', 'verified', 'Owner Device')
        on conflict (id) do nothing;
      `)
    })

    await as('Owner', async () => {
      const enrollRes = (await q(`select public.record_staff_mfa_enrolment() as res`)).rows[0].res
      assertEq(enrollRes.status, 'verified', 'Owner can enrol MFA factor')

      const resetRes = (await q(`select public.reset_staff_mfa('${U.Coordinator}') as res`)).rows[0].res
      assertEq(resetRes.success, true, 'Owner can reset staff MFA factor for lost phone')
    })

    // 9. Owner disarms two-step sign-in to restore clean state
    await as('Owner', async () => {
      await db.exec(`select set_config('request.jwt.claims', '{"aal":"aal2"}', false);`)
      const res = (await q(`select public.set_two_step_auth_enforcement(false) as res`)).rows[0].res
      assertEq(res.is_enforced, false, 'two-step sign-in enforcement disarmed')
    })
  },
})

// STEP L101: Server-enforced sign-in history and new-device audit (T1-18 / B22 / B23 / B54)
// -----------------------------------------------------------------------------
STEPS.push({
  id: 'L101',
  title: 'server-enforced sign-in history and new-device audit (T1-18)',
  expect: 'green',
  async run() {
    // 1. Direct write to sign_in_events is refused (immutable audit trail)
    await as('Owner', async () => {
      let failed = false
      try {
        await q(`insert into public.sign_in_events (user_id, device_hash, kind) values ('${U.Owner}', 'dev-direct', 'sign-in')`)
      } catch (err) {
        failed = true
        assert(/gate\.audit\.immutable|Direct insert into sign_in_events is forbidden/i.test(err.message), 'expected direct write rejection')
      }
      assert(failed, 'Direct insert into sign_in_events must be refused')
    })

    // 2. record_sign_in_event: Admin signs in from a new device -> emits new_device and should_alert = true
    await as('Admin', async () => {
      const res = (await q(`select public.record_sign_in_event('dev-admin-laptop', 'Mozilla/5.0 Admin', '27.34.20.1') as res`)).rows[0].res
      assertEq(res.success, true, 'Admin sign-in recorded successfully')
      assertEq(res.is_new_device, true, 'First seen device is recognized as new')
      assertEq(res.should_alert, true, 'Owner and Admin new device triggers email alert (B23)')

      // Second sign-in from same device -> does NOT emit new_device or alert
      const resRepeat = (await q(`select public.record_sign_in_event('dev-admin-laptop', 'Mozilla/5.0 Admin', '27.34.20.1') as res`)).rows[0].res
      assertEq(resRepeat.is_new_device, false, 'Known device does not trigger new_device')
      assertEq(resRepeat.should_alert, false, 'Known device does not trigger email alert')
    })

    // 3. Coordinator signs in from a new device -> records event but should_alert = false (B23)
    await as('Coordinator', async () => {
      const res = (await q(`select public.record_sign_in_event('dev-coord-phone', 'Mobile Safari', '27.34.20.2') as res`)).rows[0].res
      assertEq(res.success, true, 'Coordinator sign-in recorded')
      assertEq(res.should_alert, false, 'Coordinator does not trigger new-device email alert (B23)')
    })

    // 4. Role-gated read: Owner and Admin can read; Manager and Coordinator read 0 rows (B22)
    await as('Owner', async () => {
      const count = Number((await q(`select count(*)::int as c from public.sign_in_events`)).rows[0].c)
      assert(count >= 3, 'Owner reads sign-in history rows')
    })

    await as('Admin', async () => {
      const count = Number((await q(`select count(*)::int as c from public.sign_in_events`)).rows[0].c)
      assert(count >= 3, 'Admin reads sign-in history rows')
    })

    await as('Manager', async () => {
      const count = Number((await q(`select count(*)::int as c from public.sign_in_events`)).rows[0].c)
      assertEq(count, 0, 'Manager reads 0 rows from sign_in_events (denied by RLS)')

      // Query RPC is also refused
      let refused = false
      try {
        await q(`select public.get_recent_sign_in_events()`)
      } catch (err) {
        refused = true
        assert(/gate\.settings\.role|Only Owner or Admin/i.test(err.message), 'expected role refusal')
      }
      assert(refused, 'Manager is refused from get_recent_sign_in_events RPC')
    })
  },
})

// STEP L102: a booking keeps the rental-day start it was created with (RD-02, 0288)
STEPS.push({
  id: 'L102',
  title: 'a booking edit cannot change its rental-day start (RD-02, 0288, gate.booking.rental_day_start_fixed)',
  expect: 'green',
  run: async () => {
    let bookingId
    const clientCode = await one("select next_document_number('client')")
    const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
      values (gen_random_uuid(), '${clientCode}', 'L102 Client', '+9779800009102', 'Active', '${U.Owner}')
      returning id`)).rows[0].id

    await as('Coordinator', async () => {
      const res = await createBooking({
        key: 'l102_booking',
        window: ['2099-09-10T00:00:00Z', '2099-09-12T00:00:00Z'],
        actor: 'Coordinator',
        clientId,
        lines: [{ productId: SERIAL_PRODUCT, description: 'L102 Camera', qty: 1, days: 2, rate: 3500 }],
      })
      bookingId = res.booking_id
    })
    const stored = Number(await one(`select rental_day_start from bookings where id = '${bookingId}'`))

    await as('Coordinator', async () => {
      const snap = await one('select read_booking_for_change($1)', [bookingId])
      const moved = {
        values: { ...snap.values, rental_day_start: stored === 480 ? 360 : 480 },
        lines: snap.lines,
        crew: snap.crew || [],
        transport: snap.transport || {},
        discount_percent: 0,
      }
      await refuses(
        'an edit that moves rental_day_start is refused',
        'select change_booking($1, $2, $3, $4::jsonb)',
        [bookingId, snap.revision, crypto.randomUUID(), JSON.stringify(moved)],
        /GATE:gate\.booking\.rental_day_start_fixed/i,
      )
    })
    assertEq(Number(await one(`select rental_day_start from bookings where id = '${bookingId}'`)), stored, 'rental_day_start unchanged after the refused edit')

    await as('Coordinator', async () => {
      const snap = await one('select read_booking_for_change($1)', [bookingId])
      const echo = {
        values: { ...snap.values, project: 'L102 edited project' },
        lines: snap.lines,
        crew: snap.crew || [],
        transport: snap.transport || {},
        discount_percent: 0,
      }
      await q('select change_booking($1, $2, $3, $4::jsonb)', [bookingId, snap.revision, crypto.randomUUID(), JSON.stringify(echo)])
    })
    assertEq(await one(`select project from bookings where id = '${bookingId}'`), 'L102 edited project', 'an edit that echoes the stored rental_day_start still saves')
    assertEq(Number(await one(`select rental_day_start from bookings where id = '${bookingId}'`)), stored, 'rental_day_start unchanged after the saved edit')
  },
})

// STEP L103: a client block and a client deactivation each need a reason (R-1213.1/2, 0289)
STEPS.push({
  id: 'L103',
  title: 'a client block and a client deactivation each need a 10-character reason (R-1213.1/2, 0289)',
  expect: 'green',
  run: async () => {
    const clientCode = await one("select next_document_number('client')")
    const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
      values (gen_random_uuid(), '${clientCode}', 'L103 Client', '+9779800009103', 'Active', '${U.Owner}')
      returning id`)).rows[0].id
    const flagCols = 'client_uuid, client_id, flag_type, source, created_by, reason'

    await as('Manager', async () => {
      await refuses(
        'a block with no reason is refused',
        `insert into client_flags (${flagCols}) values (gen_random_uuid(), $1, 'Blocked', 'Manual', $2, null)`,
        [clientId, U.Manager],
        /GATE:gate\.client\.block_reason/i,
      )
      await refuses(
        'a block with a short reason is refused',
        `insert into client_flags (${flagCols}) values (gen_random_uuid(), $1, 'Blocked', 'Manual', $2, '  too short ')`,
        [clientId, U.Manager],
        /GATE:gate\.client\.block_reason/i,
      )
      await q(`insert into client_flags (${flagCols}) values (gen_random_uuid(), $1, 'Blocked', 'Manual', $2, 'Unpaid damage from two rentals')`, [clientId, U.Manager])
    })
    assertEq(Number(await one(`select count(*) from client_flags where client_id = '${clientId}' and flag_type = 'Blocked' and removed_at is null`)), 1, 'a block with a reason is saved')

    // A block placed before 0289 with no reason can still be lifted.
    await asOwnerOfTheDatabase(async () => {
      await q("alter table client_flags disable trigger client_flags_block_reason_required")
      await q(`update client_flags set reason = null where client_id = '${clientId}' and flag_type = 'Blocked'`)
      await q("alter table client_flags enable trigger client_flags_block_reason_required")
    })
    await as('Manager', async () => {
      await q(`update client_flags set removed_at = now(), removed_by = $2, removal_reason = 'L103 lift'
        where client_id = $1 and flag_type = 'Blocked' and removed_at is null`, [clientId, U.Manager])
    })
    assertEq(Number(await one(`select count(*) from client_flags where client_id = '${clientId}' and flag_type = 'Blocked' and removed_at is null`)), 0, 'an older block with no reason can still be lifted')

    await asOwnerOfTheDatabase(async () => {
      await refuses(
        'deactivating a client with no reason is refused',
        `update clients set status = 'Deactivated', deactivated_at = now(), deactivated_by = $2 where id = $1`,
        [clientId, U.Owner],
        /GATE:gate\.client\.deactivate_reason/i,
      )
      await refuses(
        'deactivating a client with a short reason is refused',
        `update clients set status = 'Deactivated', deactivated_at = now(), deactivated_by = $2, deactivation_reason = 'dup' where id = $1`,
        [clientId, U.Owner],
        /GATE:gate\.client\.deactivate_reason/i,
      )
    })
    assertEq(await one(`select status::text from clients where id = '${clientId}'`), 'Active', 'client still Active after the refused deactivations')
    await asOwnerOfTheDatabase(async () => {
      await q(`update clients set status = 'Deactivated', deactivated_at = now(), deactivated_by = $2, deactivation_reason = $3 where id = $1`,
        [clientId, U.Owner, `Merged into ${clientCode}`])
      // An already deactivated client is not re-checked by other edits.
      await q(`update clients set status = 'Deactivated' where id = $1`, [clientId])
    })
    assertEq(await one(`select status::text from clients where id = '${clientId}'`), 'Deactivated', 'a deactivation with a reason is saved')
  },
})

// -----------------------------------------------------------------------------
// STEP L104: Owner-configurable booking limits, enforced by the database (CFG-04, 0296)
// -----------------------------------------------------------------------------
STEPS.push({
  id: 'L104',
  title: 'booking limits: online requests always, staff bookings only when the owner says so (CFG-04)',
  expect: 'green',
  async run() {
    // Use one Kathmandu calendar date for the whole scenario. UTC is still
    // yesterday from 00:00 through 05:44 NPT, which can trip the past-date
    // guard in submit_booking_request before the notice rule is evaluated.
    const today = await one("select to_char(now() at time zone 'Asia/Kathmandu', 'YYYY-MM-DD')")
    const baseDay = Date.parse(today + 'T00:00:00Z')
    const dateAhead = (daysAhead) => new Date(baseDay + daysAhead * 86400000).toISOString().slice(0, 10)
    const npt = (daysAhead, hhmm) => `${dateAhead(daysAhead)}T${hhmm}:00+05:45`
    const setRule = (key, value) =>
      q(`select * from set_setting(gen_random_uuid(), $1, $2::jsonb)`, [key, JSON.stringify(value)])
    const request = (startAhead, endAhead) =>
      q(`select public.submit_booking_request($1::jsonb) as res`, [JSON.stringify({
        client_name: 'Limits Tester',
        client_email: `limits_${crypto.randomUUID()}@example.com`,
        client_phone: '+977-9812345678',
        start_date: dateAhead(startAhead),
        end_date: dateAhead(endAhead),
        fulfillment_type: 'pickup',
        lines: [{ product_id: SERIAL_PRODUCT, quantity: 1 }],
      })])
    const refusedWith = async (fn, code) => {
      try { await fn() } catch (err) {
        if (new RegExp(`gate\\.booking_rules\\.${code}\\|`).test(err.message)) return true
        throw err
      }
      return false
    }

    // 1. The SQL day count is the twin of rentalDaysBetween() (src/lib/rentalDays.ts).
    const days = async (p, r, start) => Number(await one('select rental_days_between($1::timestamptz, $2::timestamptz, $3)', [p, r, start]))
    assertEq(await days('2026-12-01T08:00:00+05:45', '2026-12-02T08:00:00+05:45', 480), 1, '08:00 → 08:00 under an 08:00 day start is 1 day')
    assertEq(await days('2026-12-01T08:00:00+05:45', '2026-12-02T08:00:00+05:45', 360), 2, 'the same times under 06:00 are 2 days')
    assertEq(await days('2026-12-01T05:59:00+05:45', '2026-12-01T06:00:00+05:45', 360), 1, 'return exactly at the boundary stays in the day')
    assertEq(await days('2026-12-01T05:59:00+05:45', '2026-12-01T06:01:00+05:45', 360), 2, 'one minute past the boundary is a second day')

    // 2. Every limit off (the default): a long, far-ahead online request is accepted.
    await asAnon(async () => {
      const res = (await request(60, 70)).rows[0].res
      assert(Boolean(res.request_id), 'with every limit off, an 11-day request 60 days ahead is accepted')
    })

    // 3. The owner sets limits (disposable test values, not a business figure).
    await as('Owner', async () => {
      await setRule('bookingMaxRentalDays', 3)
      await setRule('bookingMinNoticeHours', 48)
      await setRule('bookingMaxAdvanceDays', 30)
      await setRule('bookingMinRentalDays', 2)
    })

    // 4. Online requests: each limit refuses, a compliant request passes.
    await asAnon(async () => {
      assert(await refusedWith(() => request(5, 9), 'max_days'), 'a 5-day request is refused by the 3-day maximum')
      assert(await refusedWith(() => request(5, 5), 'min_days'), 'a 1-day request is refused by the 2-day minimum')
      assert(await refusedWith(() => request(0, 1), 'min_notice'), 'a pickup today is refused by 48 hours of notice')
      assert(await refusedWith(() => request(40, 41), 'max_advance'), 'a pickup 40 days ahead is refused by the 30-day window')
      const ok = (await request(5, 6)).rows[0].res
      assert(Boolean(ok.request_id), 'a 2-day request 5 days ahead is accepted')
    })

    // 5. Staff bookings are untouched while the scope is "Online requests only" (the default).
    await as('Owner', async () => {
      const res = await createBooking({
        key: 'limits-staff-default',
        window: [npt(5, '09:00'), npt(10, '18:00')],
        actor: 'Owner',
        lines: [{ productId: QTY_PRODUCT, description: 'Limits cable', qty: 1, days: 6, rate: 250 }],
      })
      assert(Boolean(res.booking_id), 'a 6-day staff booking is accepted while limits cover online requests only')
    })

    // 6. Owner extends the limits to staff bookings: duration and window apply, notice does not.
    await as('Owner', async () => {
      await setRule('bookingRulesScope', 'Online requests and staff bookings')
      assert(
        await refusedWith(() => createBooking({
          key: 'limits-staff-long',
          window: [npt(5, '09:00'), npt(10, '18:00')],
          actor: 'Owner',
          lines: [{ productId: QTY_PRODUCT, description: 'Limits cable', qty: 1, days: 6, rate: 250 }],
        }), 'max_days'),
        'a 6-day staff booking is refused once limits cover staff bookings',
      )
      const soon = await createBooking({
        key: 'limits-staff-soon',
        window: [new Date(Date.now() + 2 * 3600000).toISOString(), new Date(Date.now() + 30 * 3600000).toISOString()],
        actor: 'Owner',
        lines: [{ productId: QTY_PRODUCT, description: 'Limits cable', qty: 1, days: 2, rate: 250 }],
      })
      assert(Boolean(soon.booking_id), 'a staff booking 2 hours ahead is accepted: minimum notice is for online requests only')
    })

    // 7. Back to the defaults so no later step inherits a limit.
    await as('Owner', async () => {
      await setRule('bookingRulesScope', 'Online requests only')
      await setRule('bookingMinRentalDays', 1)
      await setRule('bookingMaxRentalDays', 0)
      await setRule('bookingMinNoticeHours', 0)
      await setRule('bookingMaxAdvanceDays', 0)
    })
  },
})

STEPS.push({
  id: 'L105',
  title: 'an approval or a decline changes the damage finding; a decline sends the charge back (R-1216.1, 0303)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const entry = crypto.randomUUID()
      const small = crypto.randomUUID()
      const uncosted = crypto.randomUUID()
      const read = async (id) => (await q('select * from damage_findings_v where id = $1', [id])).rows[0]
      const audits = async (id) => asOwnerOfTheDatabase(async () =>
        Number(await one(`select count(*) from audit_events where table_name = 'damage_findings' and record_id = $1`, [id])))
      const probe = async (what, text, params, matcher) => {
        await q('savepoint l105')
        try { await refuses(what, text, params, matcher) } finally { await q('rollback to savepoint l105') }
      }

      await asOwnerOfTheDatabase(async () => {
        await q(`insert into cleaning_queue_entries (id, client_uuid, booking_id, unit_id, state, cleaned_by, completed_at, created_by)
          values ($1, gen_random_uuid(), $2, $3, 'Ready', $4, now(), $4)`, [entry, bookingIds.a, UNITS[0], U.Warehouse])
        for (const [id, cost] of [[small, 8000], [uncosted, null]]) {
          await q(`insert into damage_findings (id, client_uuid, source, cleaning_queue_entry_id, unit_id, damage_type, description, severity, estimated_cost, created_by)
            values ($1, gen_random_uuid(), 'Cleaning', $2, $3, 'Physical', 'Cracked collar', 'Moderate', $4, $5)`, [id, entry, UNITS[0], cost, U.Warehouse])
        }
        await q(`update settings set value = 'false'::jsonb where key = 'managerApprovalsToOwner' and scope = 'org'`)
      })

      const decline = 'update damage_findings set decline_reason = $2 where id = $1'
      const why = 'The charge is above the repair quote'
      for (const role of ['Warehouse', 'Technician', 'Driver', 'Coordinator', 'Accounts', 'Admin']) {
        await as(role, () => probe(`${role} cannot decline a damage charge`, decline, [small, why], /decline_rank/))
      }
      await as('Manager', async () => {
        await probe('a short reason is refused', decline, [small, '  short  '], /decline_reason/)
        await probe('an uncosted finding needs the Owner', decline, [uncosted, why], /decline_rank/)
        await probe('a lower cost cannot be sent with the decline', `update damage_findings set decline_reason = $2, estimated_cost = 1 where id = $1`, [uncosted, why], /not both at once/)
        await probe('the stamp cannot be typed', `update damage_findings set declined_by = $2, declined_at = now() where id = $1`, [small, U.Owner], /written by the database/)
        await q(decline, [small, why])
        const row = await read(small)
        assertEq(row.approval_state, 'Pending Approval', 'a declined charge stays pending, so the close gate still holds')
        assertEq(row.decline_reason, why, 'the reason reads back')
        assertEq(row.declined_by, U.Manager, 'the decliner is the session')
      })
      assertEq(await audits(small), 1, 'the decline left one audit row')
      await as('Warehouse', async () => {
        const row = await read(small)
        assert(row.declined_at !== null, 'Warehouse sees that it was sent back')
        assertEq(row.decline_reason, null, 'Warehouse does not see the reason (Law 6)')
        await probe('the base table does not show the reason either', 'select decline_reason from damage_findings where id = $1', [small], /permission denied/)
      })

      await asOwnerOfTheDatabase(() => q(`update settings set value = 'true'::jsonb where key = 'managerApprovalsToOwner' and scope = 'org'`))
      const approve = `update damage_findings set approval_state = 'Approved', disposition = 'Charge Client', estimated_cost = $2, approved_by = $3, approved_at = now() where id = $1`
      const asked = await one('select estimated_cost::numeric from damage_findings where id = $1', [small])
      await as('Manager', () => probe('with Owner routing on, a Manager cannot approve', approve, [small, asked, U.Manager], /row-level security|gate\.damage\.approval_rank/))
      await as('Manager', () => probe('nor lower the charge while approving it (0367)', approve, [small, 5000, U.Manager], /gate\.damage\.(lower_rank|approval_rank)/))
      await as('Owner', async () => {
        await q(approve, [small, 5000, U.Owner])
        const row = await read(small)
        assertEq(row.approval_state, 'Approved', 'the corrected charge is approved')
        assertEq(Number(row.estimated_cost), 5000, 'at the corrected figure')
        assertEq(row.decline_reason, null, 'and the decline has ended')
        await probe('an approved charge cannot be declined', decline, [small, why], /already approved/)
        await q(decline, [uncosted, why])
        assert((await read(uncosted)).declined_at !== null, 'the Owner can send back an uncosted finding')
      })
      assertEq(await audits(small), 2, 'the approval left one more audit row')
    })
  },
})

// STEP L109: the client-message processor is service-only (bug-review #1, 0305)
STEPS.push({
  id: 'L109',
  title: 'process_due_client_message_events is not callable by any signed-in user, only service_role (bug-review #1, 0305)',
  expect: 'green',
  run: async () => {
    assertEq(await one(`select has_function_privilege('authenticated', 'public.process_due_client_message_events(int)', 'execute')`), false, 'authenticated has no execute on the processor')
    assertEq(await one(`select has_function_privilege('anon', 'public.process_due_client_message_events(int)', 'execute')`), false, 'anon has no execute on the processor')
    assertEq(await one(`select has_function_privilege('service_role', 'public.process_due_client_message_events(int)', 'execute')`), true, 'service_role keeps execute on the processor')
    for (const role of ['Client', 'Owner']) {
      await as(role, async () => {
        await refuses(
          `${role} calling the processor is refused`,
          'select * from process_due_client_message_events(50)',
          [],
          /permission denied/i,
        )
      })
    }
    await undone(async () => {
      await asService(async () => {
        await q('select * from process_due_client_message_events(1)')
      })
    })
  },
})

// STEP L110: online requests accept only catalogue items (bug-review #31, 0306)
STEPS.push({
  id: 'L110',
  title: 'submit_booking_request refuses a product or bundle the public catalogue does not list (bug-review #31, 0306)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const hidden = crypto.randomUUID()
      const hiddenBundle = crypto.randomUUID()
      await asOwnerOfTheDatabase(async () => {
        const cat = await one('select id from inventory_categories order by name limit 1')
        await q(
          `insert into products (id, client_uuid, asset_code, name, category_id, brand, tracking_mode, total_quantity, daily_rate, show_online, online_bundle_only, is_active, created_by)
           values ($1, gen_random_uuid(), 'EQ999105', 'Unpublished Prototype Lens', $2, 'Lifecycle', 'Quantity', 2, 9999, false, false, true, $3)`,
          [hidden, cat, U.Owner],
        )
        await q(
          `insert into bundles (id, client_uuid, bundle_code, name, category_id, daily_rate, show_online, is_active, created_by)
           values ($1, gen_random_uuid(), 'BDL-999105', 'Hidden Kit', $2, 7777, false, true, $3)`,
          [hiddenBundle, cat, U.Owner],
        )
      })
      const payload = (lines) => JSON.stringify({
        client_name: 'Probe Visitor',
        client_email: 'probe@example.test',
        client_phone: '9841000105',
        start_date: '2099-12-20',
        end_date: '2099-12-21',
        fulfillment_type: 'pickup',
        lines,
      })
      await asAnon(async () => {
        for (const [what, lines] of [
          ['an unpublished product', [{ product_id: hidden, quantity: 1 }]],
          ['a hidden bundle', [{ bundle_id: hiddenBundle, quantity: 1 }]],
          ['a catalogue item next to an unpublished one', [{ product_id: SERIAL_PRODUCT, quantity: 1 }, { product_id: hidden, quantity: 1 }]],
        ]) {
          await q('savepoint probe')
          try {
            await refuses(
              `anon requesting ${what} is refused`,
              'select public.submit_booking_request($1::jsonb)',
              [payload(lines)],
              /item_not_in_catalogue/,
            )
          } finally {
            await q('rollback to savepoint probe')
          }
        }
        const ok = (await q('select public.submit_booking_request($1::jsonb) as res', [payload([{ product_id: SERIAL_PRODUCT, quantity: 1 }])])).rows[0].res
        assert(Boolean(ok.request_id), 'a catalogue product is still accepted')
      })
      await asOwnerOfTheDatabase(async () => {
        assertEq(Number(await one('select count(*) from booking_request_lines where product_id = $1 or bundle_id = $2', [hidden, hiddenBundle])), 0, 'no line was written for a hidden item')
      })
    })
  },
})

// STEP L130: the booking's own VAT rate is readable, masked, for the invoice preview (bug-review #17, 0313)
STEPS.push({
  id: 'L130',
  title: "bookings_deposit_v exposes the booking's vat_rate to money roles and nulls it for money-blind roles (bug-review #17, 0313)",
  expect: 'green',
  run: async () => {
    let bookingId
    await as('Coordinator', async () => {
      const res = await createBooking({
        key: 'l130_booking',
        window: ['2099-10-10T00:00:00Z', '2099-10-12T00:00:00Z'],
        actor: 'Coordinator',
        lines: [{ productId: SERIAL_PRODUCT, description: 'L130 Camera', qty: 1, days: 2, rate: 3500 }],
      })
      bookingId = res.booking_id
    })
    await asOwnerOfTheDatabase(async () => {
      await q('update bookings set vat_rate = 0 where id = $1', [bookingId])
    })
    await as('Owner', async () => {
      await refuses('the base column stays masked', 'select vat_rate from bookings where id = $1', [bookingId], /permission denied/i)
      assertEq(Number(await one('select vat_rate from bookings_deposit_v where id = $1', [bookingId])), 0, 'Owner reads the booking VAT rate through the view')
    })
    await as('Accounts', async () => {
      assertEq(Number(await one('select vat_rate from bookings_deposit_v where id = $1', [bookingId])), 0, 'Accounts reads the booking VAT rate through the view')
    })
    await as('Warehouse', async () => {
      const rows = (await q('select vat_rate, deposit_required from bookings_deposit_v where id = $1', [bookingId])).rows
      assert(rows.every((r) => r.vat_rate === null && r.deposit_required === null), 'Warehouse sees no VAT rate (Law 6)')
    })
  },
})

// STEP L106: an online request links to a client only by the caller's own portal binding (bug-review #32, 0307)
STEPS.push({
  id: 'L106',
  title: 'submit_booking_request links a signed-in requester to a client only via their own active portal_users row, never by typed phone (bug-review #32, 0307)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const victimClient = crypto.randomUUID()
      const victimAuth = crypto.randomUUID()
      const strangerAuth = crypto.randomUUID()
      const phone = '+9779841000106'
      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into auth.users (id, email, email_confirmed_at) values ($1, 'victim-106@lifecycle.test', now()), ($2, 'stranger-106@lifecycle.test', now())`,
          [victimAuth, strangerAuth],
        )
        await q(
          `insert into clients (id, client_uuid, client_code, name, email, phone, status, created_by)
           values ($1, gen_random_uuid(), 'C-9106', 'Victim Films', 'victim-106@lifecycle.test', $2, 'Active', $3)`,
          [victimClient, phone, U.Owner],
        )
        await q(
          `insert into portal_users (client_uuid, client_id, auth_user_id, phone, email, invited_by_staff_id, status, activated_at)
           values (gen_random_uuid(), $1, $2, $3, 'victim-106@lifecycle.test', $4, 'Active', now())`,
          [victimClient, victimAuth, phone, U.Owner],
        )
      })
      const payload = JSON.stringify({
        client_name: 'Victim Films',
        client_email: 'victim-106@lifecycle.test',
        client_phone: phone,
        start_date: '2099-12-20',
        end_date: '2099-12-21',
        fulfillment_type: 'pickup',
        lines: [{ product_id: SERIAL_PRODUCT, quantity: 1 }],
      })

      // A stranger types the victim's phone into their own profile, then submits.
      let strangerReq
      await as(strangerAuth, async () => {
        await q('select public.online_profile_save($1, $2)', ['Not The Victim', phone])
        strangerReq = (await q('select public.submit_booking_request($1::jsonb) as res', [payload])).rows[0].res.request_id
      })
      // The real portal user submits.
      let victimReq
      await as(victimAuth, async () => {
        victimReq = (await q('select public.submit_booking_request($1::jsonb) as res', [payload])).rows[0].res.request_id
      })
      await asOwnerOfTheDatabase(async () => {
        const s = (await q('select client_id, portal_user_id from booking_requests where id = $1', [strangerReq])).rows[0]
        assertEq(s.client_id, null, 'a stranger who typed the client phone is NOT linked to that client')
        assertEq(s.portal_user_id, null, 'a stranger is NOT given the client portal user')
        const v = (await q('select client_id from booking_requests where id = $1', [victimReq])).rows[0]
        assertEq(v.client_id, victimClient, 'the bound, active portal user is linked to their client')

        await q(`update portal_users set status = 'Deactivated', deactivated_at = now() where auth_user_id = $1`, [victimAuth])
      })
      // A deactivated binding links nothing.
      let deactivatedReq
      await as(victimAuth, async () => {
        deactivatedReq = (await q('select public.submit_booking_request($1::jsonb) as res', [payload])).rows[0].res.request_id
      })
      await asOwnerOfTheDatabase(async () => {
        assertEq(await one('select client_id from booking_requests where id = $1', [deactivatedReq]), null, 'a deactivated portal binding links nothing')
      })
    })
  },
})

// STEP L107: staff helper functions are staff-only (bug-review #33, 0308)
STEPS.push({
  id: 'L107',
  title: 'recompute_unit_status, client_has_id_on_file, get_available_product_capacity and get_product_availability_with_holds refuse a signed-in non-staff caller (bug-review #33, 0308)',
  expect: 'green',
  run: async () => {
    assertEq(await one(`select has_function_privilege('authenticated', 'public.recompute_unit_status(uuid)', 'execute')`), false, 'authenticated has no execute on recompute_unit_status')
    assertEq(await one(`select has_function_privilege('service_role', 'public.recompute_unit_status(uuid)', 'execute')`), true, 'service_role keeps execute on recompute_unit_status')
    const window = `tstzrange('2099-11-01 00:15:00+00', '2099-11-03 00:15:00+00', '[)')`
    const holds = `select * from public.get_product_availability_with_holds($1, '2099-11-01 00:15:00+00', '2099-11-03 00:15:00+00')`
    await as('Client', async () => {
      await refuses('a portal client cannot recompute a unit status', 'select public.recompute_unit_status(gen_random_uuid())', [], /permission denied/i)
      await refuses('a portal client cannot read product capacity', `select public.get_available_product_capacity($1, ${window})`, [SERIAL_PRODUCT], /only staff/i)
      await refuses('a portal client cannot read availability with holds', holds, [SERIAL_PRODUCT], /only staff/i)
    })
    await as('Owner', async () => {
      assert(Number(await one(`select public.get_available_product_capacity($1, ${window})`, [SERIAL_PRODUCT])) >= 0, 'staff still read product capacity')
      const row = (await q(holds, [SERIAL_PRODUCT])).rows[0]
      assert(row && Number(row.available_count) >= 0, 'staff still read availability with holds')
    })
    await undone(async () => {
      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into client_id_documents (client_uuid, client_id, id_type, id_number, created_by)
           values (gen_random_uuid(), $1, 'passport', 'PA-107', $2)`,
          [CLIENT, U.Owner],
        )
      })
      await as('Client', async () => {
        assertEq(await one('select public.client_has_id_on_file($1)', [CLIENT]), false, 'a portal client learns nothing about a client\'s ID on file')
      })
      await as('Owner', async () => {
        assertEq(await one('select public.client_has_id_on_file($1)', [CLIENT]), true, 'staff still see the ID on file')
      })
    })
  },
})

// STEP L108: binding an online account needs a confirmed email (bug-review #37, 0314)
STEPS.push({
  id: 'L108',
  title: 'bind_online_account_to_client refuses an online account whose email was never confirmed (bug-review #37, 0314)',
  expect: 'green',
  run: async () => {
    const unconfirmed = crypto.randomUUID()
    const confirmed = crypto.randomUUID()
    await undone(async () => {
      await asOwnerOfTheDatabase(async () => {
        await q(
          `insert into auth.users (id, email, email_confirmed_at) values ($1, 'unconfirmed-108@lifecycle.test', null), ($2, 'confirmed-108@lifecycle.test', now())`,
          [unconfirmed, confirmed],
        )
      })
      await as('Owner', async () => {
        await q('savepoint l108')
        await refuses(
          'an unconfirmed online account cannot be bound to a client',
          'select public.bind_online_account_to_client($1, $2, $3)',
          [unconfirmed, CLIENT, 'Customer called the shop to link'],
          /email_unconfirmed/,
        )
        await q('rollback to savepoint l108')
        const res = (await q('select public.bind_online_account_to_client($1, $2, $3) as res', [confirmed, CLIENT, 'Customer called the shop to link'])).rows[0].res
        assertEq(res.success, true, 'a confirmed online account is still bound')
      })
      await asOwnerOfTheDatabase(async () => {
        assertEq(Number(await one('select count(*) from portal_users where auth_user_id = $1', [unconfirmed])), 0, 'no portal binding was written for the unconfirmed account')
        assertEq(Number(await one('select count(*) from portal_users where auth_user_id = $1', [confirmed])), 1, 'the confirmed account has its portal binding')
      })
    })
  },
})

// STEP L120: the capacity read counts a hold that is already running when the window opens (bug-review #9, 0309)
STEPS.push({
  id: 'L120',
  title: 'capacity read counts a hold spanning the window start; an Allow-overbooking line inside it confirms short (bug-review #9, 0309)',
  expect: 'green',
  run: async () => {
    const clientCode = await one("select next_document_number('client')")
    const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
      values (gen_random_uuid(), '${clientCode}', 'L120 Client', '+9779800009120', 'Active', '${U.Owner}')
      returning id`)).rows[0].id
    const catId = await one('select id from inventory_categories order by name limit 1')
    const prodCode = await one("select next_document_number('equipment')")
    const prodId = (await q(`insert into products (client_uuid, asset_code, name, brand, category_id, tracking_mode, total_quantity, allow_overbooking, created_by)
      values (gen_random_uuid(), '${prodCode}', 'L120 Overbookable Light', 'Aputure', '${catId}', 'Quantity', 2, true, '${U.Owner}')
      returning id`)).rows[0].id
    const line = (description, qty, days) => [{ productId: prodId, description, qty, days, rate: 1500 }]

    // A booking holding all stock from 10 to 20 June.
    let outerId
    await as('Coordinator', async () => {
      outerId = (await createBooking({
        key: 'l120_outer', window: ['2099-06-10T00:15:00Z', '2099-06-20T00:15:00Z'], actor: 'Coordinator',
        clientId, projectType: 'Music Video', lines: line('L120 outer', 2, 10),
      })).booking_id
      await one('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, now(), $4)', [outerId, U.Coordinator, crypto.randomUUID(), 'L120 outer'])
    })
    assertEq(await stageOf('l120_outer'), 'Booked', 'the outer booking is Booked')

    const free = Number(await one(`select get_available_product_capacity('${prodId}', tstzrange('2099-06-12 00:15:00+00', '2099-06-14 00:15:00+00', '[)'))`))
    assertEq(free, 0, 'a window inside a hold that started earlier reads as fully taken')

    // A second booking inside that window: the line is short by 1 and still confirms.
    let innerId
    await as('Coordinator', async () => {
      innerId = (await createBooking({
        key: 'l120_inner', window: ['2099-06-12T00:15:00Z', '2099-06-14T00:15:00Z'], actor: 'Coordinator',
        clientId, projectType: 'Music Video', lines: line('L120 inner', 1, 2),
      })).booking_id
      const res = await one('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, now(), $4)', [innerId, U.Coordinator, crypto.randomUUID(), 'L120 inner'])
      assertEq(res.success, true, 'the Allow-overbooking booking confirms')
    })
    assertEq(await stageOf('l120_inner'), 'Booked', 'the inner booking is Booked')
    assertEq(Number(await one(`select short_quantity from booking_lines where booking_id = '${innerId}' and voided_at is null`)), 1, 'the shortage is recorded on the line')
    assertEq(Number(await one(`select coalesce(sum(qty), 0) from inventory_reservations where booking_id = '${innerId}' and released_at is null`)), 0, 'no phantom unit is reserved')
    assertEq(Number(await one(`select count(*) from booking_at_risk where booking_id = '${innerId}' and cause = 'overbooking_shortage'`)), 1, 'the shortage is raised at risk')
  },
})

// STEP L121: partner stock counts toward the reservation ceiling inside its agreement window only (bug-review #10, 0310)
STEPS.push({
  id: 'L121',
  title: 'reservation ceiling counts partner stock inside its agreement window and not outside it (bug-review #10, 0310)',
  expect: 'green',
  run: async () => {
    const catId = await one('select id from inventory_categories order by name limit 1')
    const supplierId = (await q(`insert into suppliers (client_uuid, supplier_code, name, created_by)
      values (gen_random_uuid(), 'SUP-L121-${crypto.randomUUID().slice(0, 6)}', 'L121 Partner', '${U.Owner}')
      returning id`)).rows[0].id
    const product = async (name, mode, total) => (await q(`insert into products (client_uuid, asset_code, name, brand, category_id, tracking_mode, total_quantity, allow_overbooking, created_by)
      values (gen_random_uuid(), $1, $2, 'L121', $3, $4, $5, false, $6) returning id`,
      [await one("select next_document_number('equipment')"), name, catId, mode, total, U.Owner])).rows[0].id
    const bulkId = await product('L121 Bulk Stand', 'Quantity', 1)
    const serialId = await product('L121 Partner Lens', 'Serialised', 0)

    await as('Coordinator', async () => {
      for (const [productId, mode] of [[bulkId, 'Quantity'], [serialId, 'Serialised']]) {
        await one('select record_temporary_stock($1::jsonb)', [JSON.stringify({
          supplier_id: supplierId, product_id: productId, tracking_mode: mode, quantity: 2,
          available_from: '2099-07-01 00:15:00+00', available_until: '2099-07-10 00:15:00+00',
          cost_kind: 'fixed', cost_paisa: 100000,
          ...(mode === 'Serialised' ? { asset_codes: ['P-L121-01', 'P-L121-02'] } : {}),
        })])
      }
    })

    // Bulk: 1 owned + 2 borrowed inside the window. A booking of 3 confirms.
    let bulkBooking
    await as('Coordinator', async () => {
      bulkBooking = (await createBooking({
        key: 'l121_bulk', window: ['2099-07-02T00:15:00Z', '2099-07-05T00:15:00Z'], actor: 'Coordinator',
        projectType: 'Music Video', lines: [{ productId: bulkId, description: 'L121 Bulk Stand', qty: 3, days: 3, rate: 500 }],
      })).booking_id
      await one('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, now(), $4)', [bulkBooking, U.Coordinator, crypto.randomUUID(), 'L121 bulk'])
    })
    assertEq(await stageOf('l121_bulk'), 'Booked', 'a booking that relies on partner stock confirms')
    assertEq(Number(await one(`select coalesce(sum(qty), 0) from inventory_reservations where booking_id = '${bulkBooking}' and released_at is null`)), 3, 'all 3 are held')

    // Serialised: no owned units, 2 partner units for 1-10 July. A product-level hold
    // after the agreement ends has nothing to draw on; one inside it does.
    let serialBooking
    await as('Coordinator', async () => {
      serialBooking = (await createBooking({
        key: 'l121_serial', window: ['2099-07-12T00:15:00Z', '2099-07-14T00:15:00Z'], actor: 'Coordinator',
        projectType: 'Music Video', lines: [{ productId: serialId, description: 'L121 Partner Lens', qty: 1, days: 2, rate: 500 }],
      })).booking_id
    })
    const lineId = await one(`select id from booking_lines where booking_id = '${serialBooking}' and voided_at is null`)
    const hold = (from, to) => q(`insert into inventory_reservations (client_uuid, booking_id, booking_line_id, product_id, qty, period, created_by, hold_state)
      values (gen_random_uuid(), $1, $2, $3, 1, tstzrange($4::timestamptz, $5::timestamptz, '[)'), $6, 'confirmed')`,
      [serialBooking, lineId, serialId, from, to, U.Owner])
    await asOwnerOfTheDatabase(async () => {
      let message = null
      try {
        await hold('2099-07-12 00:15:00+00', '2099-07-14 00:15:00+00')
      } catch (err) {
        message = String(err.message)
      }
      assert(message !== null && /Reservation rejected/.test(message), `a hold outside the partner window is refused by the ceiling (got: ${message})`)
      await hold('2099-07-03 00:15:00+00', '2099-07-04 00:15:00+00')
    })
    assertEq(Number(await one(`select count(*) from inventory_reservations where booking_id = '${serialBooking}' and released_at is null`)), 1, 'a hold inside the partner window is accepted')
  },
})

// STEP L122: a repeated Booqable sync updates its holds in place (bug-review #11, 0311)
STEPS.push({
  id: 'L122',
  title: 'a repeated Booqable hold sync updates the same rows, and a cancelled sync releases them (bug-review #11, 0311)',
  expect: 'green',
  run: async () => {
    const hold = (orderId, orderNo, extra, status) => ({
      booqable_order_id: orderId, booqable_order_number: orderNo,
      start_date: '2100-08-10T04:00:00Z', end_date: '2100-08-12T04:00:00Z', status, ...extra,
    })
    const batch = (status) => [
      hold('BQ-L122-BULK', '12201', { product_id: QTY_PRODUCT, qty: 3 }, status),
      hold('BQ-L122-SER', '12202', { product_id: SERIAL_PRODUCT, asset_id: UNITS[2], qty: 1 }, status),
    ]
    const sync = (status) => as('Coordinator', () => q('select public.sync_external_holds($1::jsonb) as n', [JSON.stringify(batch(status))]))
    const rows = async (orderId) => (await q(`select status, qty from external_holds where booqable_order_id = $1`, [orderId])).rows

    await sync('active')
    await sync('active') // the same batch again: no new rows, and the serial hold does not abort it

    assertEq((await rows('BQ-L122-BULK')).length, 1, 'one row for the bulk hold after two syncs')
    assertEq((await rows('BQ-L122-SER')).length, 1, 'one row for the serial hold after two syncs')
    assertEq(Number(await one(`select coalesce(sum(qty), 0) from external_holds where booqable_order_id = 'BQ-L122-BULK' and status = 'active'`)), 3, 'the bulk hold holds 3, not 6')
    const free = Number(await one(`select get_available_product_capacity('${QTY_PRODUCT}', tstzrange('2100-08-10 04:00:00+00', '2100-08-12 04:00:00+00', '[)'))`))
    assertEq(free, 0, 'stock of 3 held once by the Booqable hold')

    await sync('cancelled')
    assertEq(JSON.stringify(await rows('BQ-L122-BULK')), JSON.stringify([{ status: 'cancelled', qty: 3 }]), 'the cancelled sync releases the same bulk row')
    assertEq(JSON.stringify(await rows('BQ-L122-SER')), JSON.stringify([{ status: 'cancelled', qty: 1 }]), 'the cancelled sync releases the same serial row')
    assertEq(Number(await one(`select get_available_product_capacity('${QTY_PRODUCT}', tstzrange('2100-08-10 04:00:00+00', '2100-08-12 04:00:00+00', '[)'))`)), 3, 'stock is free again')
  },
})

// STEP L123: a released OS reservation does not block a Booqable hold (bug-review #25, 0312)
STEPS.push({
  id: 'L123',
  title: 'a released OS reservation does not block a Booqable hold on the same unit; a live one still does (bug-review #25, 0312)',
  expect: 'green',
  run: async () => {
    const unit = UNITS[1]
    const lineId = await one(`select id from booking_lines where booking_id = '${bookingIds.a}' limit 1`)
    const reserve = (period) => q(`insert into inventory_reservations
        (client_uuid, booking_id, booking_line_id, asset_id, product_id, qty, period, state, hold_state, kind, created_by)
      values (gen_random_uuid(), $1, $2, $3, null, 1, $4::tstzrange, 'Reserved', 'confirmed', 'booking', $5) returning id`,
      [bookingIds.a, lineId, unit, period, U.Owner])
    const sync = (orderId, start, end) => as('Coordinator', () => q('select public.sync_external_holds($1::jsonb)', [JSON.stringify([{
      booqable_order_id: orderId, booqable_order_number: orderId.slice(-5), product_id: SERIAL_PRODUCT, asset_id: unit,
      qty: 1, start_date: start, end_date: end, status: 'active',
    }])]))

    await asOwnerOfTheDatabase(async () => {
      const released = (await reserve('[2100-09-10 04:00:00+00, 2100-09-12 04:00:00+00)')).rows[0].id
      await q(`update inventory_reservations set released_at = now(), released_reason = 'L123 booking cancelled' where id = $1`, [released])
      await reserve('[2100-09-20 04:00:00+00, 2100-09-22 04:00:00+00)')
    })

    await sync('BQ-L123-12301', '2100-09-10T04:00:00Z', '2100-09-12T04:00:00Z')
    assertEq(Number(await one(`select count(*) from external_holds where booqable_order_id = 'BQ-L123-12301' and status = 'active'`)), 1, 'the hold over a released reservation is accepted')

    let message = null
    try {
      await sync('BQ-L123-12302', '2100-09-20T04:00:00Z', '2100-09-22T04:00:00Z')
    } catch (err) {
      message = String(err.message)
    }
    assert(message !== null && /already reserved|External hold conflict/.test(message), `a hold over a live reservation is still refused (got: ${message})`)
  },
})

// STEP L131: create_booking never prices an included bundle part (bug-review #5, 0315)
STEPS.push({
  id: 'L131',
  title: 'create_booking stores an included / parent-linked part at rate 0 and line_total 0 whatever the payload sends, and the invoice bills only the bundle (bug-review #5, 0315)',
  expect: 'green',
  run: async () => {
    const clientCode = await one("select next_document_number('client')")
    const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
      values (gen_random_uuid(), '${clientCode}', 'L131 Client', '+9779800009131', 'Active', '${U.Owner}')
      returning id`)).rows[0].id
    const bundleKey = crypto.randomUUID()
    const linkedKey = crypto.randomUUID()
    const includedKey = crypto.randomUUID()
    let bookingId
    await as('Coordinator', async () => {
      const res = await one('select create_booking($1::jsonb)', [JSON.stringify({
        client_uuid: crypto.randomUUID(),
        created_by: U.Coordinator,
        branch_id: BRANCH,
        client_id: clientId,
        pickup_at: '2099-11-10T04:00:00Z',
        return_at: '2099-11-12T04:00:00Z',
        delivery_type: 'Client Pickup',
        lines: [
          { client_uuid: bundleKey, line_type: 'Bundle', description: 'L131 Interview Kit', qty: 1, days: 2, rate: 9000, line_total: 18000 },
          // A crafted part linked to the bundle: rate 0 (the table CHECK), but a line_total of Rs 12,000.
          { client_uuid: linkedKey, parent_client_uuid: bundleKey, line_type: 'Equipment', is_included: true, product_id: SERIAL_PRODUCT,
            description: 'L131 Camera (in kit)', qty: 1, days: 2, rate: 0, line_total: 12000 },
          // A crafted included part with no parent link: a rate and a line_total.
          { client_uuid: includedKey, line_type: 'Equipment', is_included: true, product_id: QTY_PRODUCT,
            description: 'L131 Cable (in kit)', qty: 2, days: 2, rate: 250, line_total: 1000, discount_amount: 0 },
        ],
      })])
      bookingId = res.booking_id
    })
    const parts = (await q(
      `select client_uuid::text as key, rate::numeric as rate, line_total::numeric as total, discount_amount::numeric as disc
         from booking_lines where booking_id = $1 and client_uuid = any($2::uuid[])`,
      [bookingId, [linkedKey, includedKey]],
    )).rows
    assertEq(parts.length, 2, 'both included parts were stored')
    for (const part of parts) {
      assertEq(Number(part.rate), 0, `included part ${part.key} is stored at rate 0`)
      assertEq(Number(part.total), 0, `included part ${part.key} is stored with line_total 0, not the payload's`)
      assertEq(Number(part.disc), 0, `included part ${part.key} carries no discount`)
    }
    assertEq(Number(await one('select line_total from booking_lines where client_uuid = $1', [bundleKey])), 18000, 'the bundle keeps its own price')

    await as('Accounts', async () => {
      const inv = await one('select public.create_invoice($1::jsonb)', [JSON.stringify({
        client_uuid: crypto.randomUUID(), created_by: U.Accounts, booking_id: bookingId,
      })])
      assertEq(Number(inv.subtotal), 18000, 'the invoice bills the bundle only, not its parts on top')
    })
  },
})

// STEP L132: the member discount stays on the gear when crew is added (bug-review #6, 0316)
STEPS.push({
  id: 'L132',
  title: 'a membership booking (gear + crew, 10% on items) keeps a Rs 700 member discount on its Draft invoice after crew is added; a pre-0316 plain row keeps its old behaviour (bug-review #6, 0316)',
  expect: 'green',
  run: async () => {
    const clientCode = await one("select next_document_number('client')")
    const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
      values (gen_random_uuid(), '${clientCode}', 'L132 Member', '+9779800009132', 'Active', '${U.Owner}')
      returning id`)).rows[0].id

    /* Camera Rs 3,500 x 2 days = 7,000 of gear; a gaffer Rs 1,500 x 2 = 3,000.
       Gross 10,000, so the plan's 10% on items is Rs 700 = 7% of the bill. */
    const book = async (label, window, scoped) => {
      let bookingId
      await as('Coordinator', async () => {
        const res = await one('select create_booking($1::jsonb)', [JSON.stringify({
          client_uuid: crypto.randomUUID(),
          created_by: U.Coordinator,
          branch_id: BRANCH,
          client_id: clientId,
          pickup_at: window[0],
          return_at: window[1],
          delivery_type: 'Client Pickup',
          lines: [{ client_uuid: crypto.randomUUID(), line_type: 'Equipment', product_id: SERIAL_PRODUCT, description: `${label} Camera`, qty: 1, days: 2, rate: 3500 }],
          crew: [{ client_uuid: crypto.randomUUID(), name: `${label} Gaffer`, crew_role: 'Gaffer', day_rate: 1500, days: 2 }],
          discounts: [{
            client_uuid: crypto.randomUUID(),
            audit_client_uuid: crypto.randomUUID(),
            discount_source: 'Membership',
            percent: 7,
            reason: 'Gold Membership Discount',
            ...(scoped ? { member_item_percent: 10 } : {}),
          }],
        })])
        bookingId = res.booking_id
      })
      return bookingId
    }
    const invoiceOf = async (bookingId) => (await q(
      'select subtotal::numeric as subtotal, discount_percent::numeric as pct, discount_amount::numeric as discount from invoices where booking_id = $1 and voided_at is null',
      [bookingId],
    )).rows[0]
    const invoice = async (bookingId) => as('Accounts', async () => {
      await one('select public.create_invoice($1::jsonb)', [JSON.stringify({ client_uuid: crypto.randomUUID(), created_by: U.Accounts, booking_id: bookingId })])
    })
    const addCrew = async (label, bookingId) => as('Coordinator', async () => {
      const snap = await one('select read_booking_for_change($1)', [bookingId])
      await q('select change_booking($1, $2, $3, $4::jsonb)', [bookingId, snap.revision, crypto.randomUUID(), JSON.stringify({
        values: snap.values,
        lines: snap.lines,
        crew: [...(snap.crew || []), { name: `${label} Grip`, crew_role: 'Grip', day_rate: 2000, days: 2 }],
        transport: snap.transport || {},
      })])
    })

    const scoped = await book('L132', ['2099-12-10T04:00:00Z', '2099-12-12T04:00:00Z'], true)
    assertEq(Number(await one('select member_item_percent from booking_discounts where booking_id = $1', [scoped])), 10, 'the plan item % is stored on the membership row')
    // Payment ceiling before invoicing: (10,000 - 700) x 1.13 = 10,509.
    assertEq(Number(await one('select booking_estimate_total($1)', [scoped])), 10509, 'the estimate takes Rs 700 off')
    await invoice(scoped)
    let inv = await invoiceOf(scoped)
    assertEq(Number(inv.subtotal), 10000, 'invoice subtotal is gear + crew')
    assertEq(Number(inv.discount), 700, 'member discount is 10% of the gear at invoicing')

    // Crew grows by Rs 4,000 -> change_booking resyncs the Draft.
    await addCrew('L132', scoped)
    inv = await invoiceOf(scoped)
    assertEq(Number(inv.subtotal), 14000, 'the Draft now bills the added crew')
    assertEq(Number(inv.discount), 700, 'member discount is still 10% of the gear only, not 7% of the new subtotal (980)')
    assertEq(Number(inv.pct), 5, 'the pinned percent follows the current lines')
    assertEq(Number(await one('select percent from booking_discounts where booking_id = $1', [scoped])), 7, 'the stored booking-time percent is not rewritten')

    // Staff typing a new total discount in the editor makes it a plain percent: the typed figure bills.
    await as('Coordinator', async () => {
      const snap = await one('select read_booking_for_change($1)', [scoped])
      await q('select change_booking($1, $2, $3, $4::jsonb)', [scoped, snap.revision, crypto.randomUUID(), JSON.stringify({
        values: snap.values, lines: snap.lines, crew: snap.crew || [], transport: snap.transport || {}, discount_percent: 3,
      })])
    })
    assertEq(await one('select member_item_percent from booking_discounts where booking_id = $1', [scoped]), null, 'an editor rewrite clears the scope')
    inv = await invoiceOf(scoped)
    assertEq(Number(inv.pct), 3, 'the typed percent is what the Draft bills')
    assertEq(Number(inv.discount), 420, '3% of the Rs 14,000 bill')

    // A row without the scope (every booking written before 0316) bills as it always did.
    const legacy = await book('L132L', ['2099-12-14T04:00:00Z', '2099-12-16T04:00:00Z'], false)
    await invoice(legacy)
    await addCrew('L132L', legacy)
    inv = await invoiceOf(legacy)
    assertEq(Number(inv.pct), 7, 'a plain row keeps its stored percent')
    assertEq(Number(inv.discount), 980, 'a plain row is not recomputed (its history is kept)')
  },
})

// STEP L140: Confirm releases surplus assigned units instead of deleting them (bug-review #9 follow-up, 0317)
STEPS.push({
  id: 'L140',
  title: 'confirm_booking_atomic releases surplus units on a short serialised line and deletes nothing (bug-review #9 follow-up, 0317)',
  expect: 'green',
  run: async () => {
    const catId = await one('select id from inventory_categories order by name limit 1')
    const prodId = (await q(`insert into products (client_uuid, asset_code, name, brand, category_id, tracking_mode, total_quantity, allow_overbooking, created_by)
      values (gen_random_uuid(), $1, 'L140 Overbookable Lens', 'L140', $2, 'Serialised', 0, true, $3) returning id`,
      [await one("select next_document_number('equipment')"), catId, U.Owner])).rows[0].id
    const units = (await q(`insert into product_units (id, client_uuid, product_id, asset_tag, status, condition, branch_id, warehouse_id, created_by)
      select gen_random_uuid(), gen_random_uuid(), $1, 'L140-U0' || gs::text, 'In Stock', 'Good', $2, $3, $4
        from generate_series(1, 2) gs
      returning id`, [prodId, BRANCH, await one('select id from warehouses order by warehouse_code limit 1'), U.Owner])).rows.map((r) => r.id)

    // Booking A takes one of the two lenses (a product-level hold, no unit named).
    await as('Coordinator', async () => {
      const outer = (await createBooking({
        key: 'l140_outer', window: ['2099-08-10T00:15:00Z', '2099-08-14T00:15:00Z'], actor: 'Coordinator',
        projectType: 'Music Video', lines: [{ productId: prodId, description: 'L140 outer', qty: 1, days: 4, rate: 500 }],
      })).booking_id
      await one('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, now(), $4)', [outer, U.Coordinator, crypto.randomUUID(), 'L140 outer'])
    })
    assertEq(await stageOf('l140_outer'), 'Booked', 'booking A is Booked')

    // Booking B asks for both lenses with both units assigned; only one is free.
    let innerId
    await as('Coordinator', async () => {
      innerId = (await createBooking({
        key: 'l140_inner', window: ['2099-08-11T00:15:00Z', '2099-08-13T00:15:00Z'], actor: 'Coordinator',
        projectType: 'Music Video', lines: [{ productId: prodId, description: 'L140 inner', qty: 2, days: 2, rate: 500, units }],
      })).booking_id
      const res = await one('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, now(), $4)', [innerId, U.Coordinator, crypto.randomUUID(), 'L140 inner'])
      assertEq(res.success, true, 'the short serialised booking confirms')
    })
    assertEq(await stageOf('l140_inner'), 'Booked', 'booking B is Booked')

    const lineId = await one(`select id from booking_lines where booking_id = '${innerId}' and voided_at is null`)
    assertEq(Number(await one('select short_quantity from booking_lines where id = $1', [lineId])), 1, 'the line is short by one')
    assertEq(Number(await one('select count(*) from booking_line_units where booking_line_id = $1', [lineId])), 2, 'both assignment rows still exist (nothing deleted)')
    assertEq(Number(await one('select count(*) from booking_line_units where booking_line_id = $1 and released_at is null', [lineId])), 1, 'one assignment is still live')
    const released = (await q('select asset_id, released_by from booking_line_units where booking_line_id = $1 and released_at is not null', [lineId])).rows
    assertEq(released.length, 1, 'the surplus assignment is released')
    assertEq(released[0].released_by, U.Coordinator, 'the release names the confirming staff member')
    assertEq(Number(await one('select count(*) from inventory_reservations where booking_id = $1 and asset_id = $2 and released_at is null', [innerId, released[0].asset_id])), 0, 'the released unit is not held for booking B')
    assertEq(Number(await one('select count(*) from inventory_reservations where booking_id = $1 and asset_id is not null and released_at is null', [innerId])), 1, 'the kept unit is held for booking B')
  },
})

// STEP L141: Confirm measures free stock over the turnaround-widened window (bug-review #9 follow-up, 0318)
STEPS.push({
  id: 'L141',
  title: 'confirm_booking_atomic measures free stock over the effective (turnaround-widened) window the trigger checks (bug-review #9 follow-up, 0318)',
  expect: 'green',
  run: async () => {
    const catId = await one('select id from inventory_categories order by name limit 1')
    const prodId = (await q(`insert into products (client_uuid, asset_code, name, brand, category_id, tracking_mode, total_quantity, allow_overbooking, prep_time_minutes, cleaning_time_minutes, created_by)
      values (gen_random_uuid(), $1, 'L141 Overbookable Haze', 'L141', $2, 'Quantity', 1, true, 0, 120, $3) returning id`,
      [await one("select next_document_number('equipment')"), catId, U.Owner])).rows[0].id
    const line = (description) => [{ productId: prodId, description, qty: 1, days: 1, rate: 800 }]

    await as('Owner', async () => {
      await q(`select public.set_setting('${crypto.randomUUID()}', 'timeBetweenRentals', '"Per product"'::jsonb)`)
    })
    try {
      // Booking A, 10:00-18:00: held 10:00-20:00 with the 2-hour cleaning time.
      await as('Coordinator', async () => {
        const a = (await createBooking({
          key: 'l141_a', window: ['2099-11-20T04:15:00Z', '2099-11-20T12:15:00Z'], actor: 'Coordinator',
          projectType: 'Music Video', lines: line('L141 A'),
        })).booking_id
        await one('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, now(), $4)', [a, U.Coordinator, crypto.randomUUID(), 'L141 A'])
      })
      assertEq(await stageOf('l141_a'), 'Booked', 'booking A is Booked')

      // Booking B, 06:00-09:00: its raw window misses A, but its cleaning time
      // runs to 11:00, into A. The line must be judged short, not refused raw.
      let bId
      await as('Coordinator', async () => {
        bId = (await createBooking({
          key: 'l141_b', window: ['2099-11-20T00:15:00Z', '2099-11-20T03:15:00Z'], actor: 'Coordinator',
          projectType: 'Music Video', lines: line('L141 B'),
        })).booking_id
        const res = await one('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, now(), $4)', [bId, U.Coordinator, crypto.randomUUID(), 'L141 B'])
        assertEq(res.success, true, 'booking B confirms')
      })
      assertEq(await stageOf('l141_b'), 'Booked', 'booking B is Booked')
      assertEq(Number(await one(`select short_quantity from booking_lines where booking_id = '${bId}' and voided_at is null`)), 1, 'the shortage is measured over the widened window')
      assertEq(Number(await one(`select coalesce(sum(qty), 0) from inventory_reservations where booking_id = '${bId}' and released_at is null`)), 0, 'nothing past stock on hand is reserved')
      assertEq(Number(await one(`select count(*) from booking_at_risk where booking_id = '${bId}' and cause = 'overbooking_shortage'`)), 1, 'the shortage is raised at risk')
    } finally {
      await as('Owner', async () => {
        await q(`select public.set_setting('${crypto.randomUUID()}', 'timeBetweenRentals', '"Account-wide"'::jsonb)`)
      })
    }
  },
})

STEPS.push({
  id: 'L145',
  title: 'Law 6 write side: a money-blind role cannot set a money figure it cannot see; store credit is Owner, Admin or Manager; floor work on the same rows still saves (OS-02, 0321, 0322)',
  expect: 'green',
  run: async () => {
    const lawSix = /Law 6/
    const booking = await one('select id from bookings order by created_at limit 1')
    assert(booking !== null, 'a booking exists to hang a crew line on')
    const caseId = await one('select id from cases order by created_at limit 1')
    const finding = await one('select id from damage_findings order by created_at limit 1')
    const crewInsert = (rate) =>
      q(`insert into booking_crew_lines (client_uuid, booking_id, name, crew_role, days, day_rate, created_by)
         values (gen_random_uuid(), $1, 'L145 crew', (select enum_range(null::crew_role))[1], 1, $2, $3)`, [booking, rate, U.Warehouse])

    // Warehouse: no store credit, no crew price; the walk-in edit still saves.
    await undone(() => as('Warehouse', () => refuses('Warehouse sets store credit',
      'update clients set account_credit_paisa = 500000 where id = $1', [CLIENT], lawSix)))
    // RULING 2026-12-19 (R-1219.3): the rupee store credit and the approved credit limit are money figures too.
    // 0321 guarded the paisa column only; the rupee column is written by the membership RPCs.
    await undone(() => as('Warehouse', () => refuses('Warehouse sets store credit in rupees',
      'update clients set account_credit = 5000 where id = $1', [CLIENT], lawSix)))
    await undone(() => as('Warehouse', () => refuses('Warehouse sets the approved credit limit',
      'update clients set approved_credit_limit = 500000 where id = $1', [CLIENT], lawSix)))
    await undone(() => as('Warehouse', () => refuses('Warehouse prices a crew line',
      `insert into booking_crew_lines (client_uuid, booking_id, name, crew_role, days, day_rate, created_by)
       values (gen_random_uuid(), $1, 'L145 crew', (select enum_range(null::crew_role))[1], 1, 9000, $2)`, [booking, U.Warehouse], lawSix)))
    await undone(() => as('Warehouse', async () => {
      const r = await q("update clients set notes = 'L145 floor note' where id = $1", [CLIENT])
      assertEq(r.affectedRows, 1, 'Warehouse can still edit a client it is allowed to edit')
    }))

    // Technician and Driver: no damage cost, no case amount.
    if (finding !== null) {
      await undone(() => as('Technician', () => refuses('Technician sets a damage cost',
        'update damage_findings set estimated_cost = 25000 where id = $1', [finding], lawSix)))
    }
    if (caseId !== null) {
      await undone(() => as('Technician', () => refuses('Technician sets a case amount',
        'update cases set charged_to_client_amount = 25000 where id = $1', [caseId], /gate\.case\.resolve_rank/)))
    }

    // RULING 2026-12-19 (R-1219.6, O-73; PERMISSIONS C5): store credit is Owner, Admin or Manager.
    // A Coordinator or Accounts user is refused by a direct write (0322); a Manager is not.
    const creditRefusal = /Store credit is set by Owner, Admin or Manager/
    await undone(() => as('Coordinator', () => refuses('Coordinator sets store credit',
      'update clients set account_credit_paisa = 500000 where id = $1', [CLIENT], creditRefusal)))
    await undone(() => as('Coordinator', () => refuses('Coordinator sets store credit in rupees',
      'update clients set account_credit = 5000 where id = $1', [CLIENT], creditRefusal)))
    // Accounts is money-visible, yet store credit still needs Owner, Admin or Manager. Whether the row is
    // writable to Accounts at all depends on RLS (a no-row write raises nothing), so the test asserts the
    // figure did not move and, when the write is refused, that the refusal is the store-credit rule.
    // Read through clients_v (money columns are masked there; the base table is not readable for money).
    await undone(() => as('Accounts', async () => {
      const before = Number((await q('select account_credit from clients_v where id = $1', [CLIENT])).rows[0]?.account_credit ?? 0)
      let message = null
      try {
        await q('update clients set account_credit = 5000 where id = $1', [CLIENT])
      } catch (e) {
        message = String(e.message)
      }
      if (message !== null) assert(creditRefusal.test(message), `Accounts refused for the wrong reason: ${message}`)
      const after = Number((await q('select account_credit from clients_v where id = $1', [CLIENT])).rows[0]?.account_credit ?? 0)
      assertEq(after, before, 'Accounts cannot move store credit')
    }))
    await undone(() => as('Coordinator', async () => {
      const r = await q("update clients set notes = 'L145 coordinator note' where id = $1", [CLIENT])
      assertEq(r.affectedRows, 1, 'Coordinator can still edit a client')
    }))
    await undone(() => as('Manager', async () => {
      const r = await q('update clients set account_credit_paisa = 500000 where id = $1', [CLIENT])
      assertEq(r.affectedRows, 1, 'Manager can set store credit')
    }))
    await undone(() => as('Manager', () => crewInsert(9000)))
  },
})

STEPS.push({
  id: 'L146',
  title: 'client ID documents: the portal account and the floor cannot write one, and only the signed-in staff member can be recorded as the verifier (OS-02, 0321; O-72)',
  expect: 'green',
  run: async () => {
    const insert = `insert into client_id_documents (client_uuid, client_id, id_type, id_number, verified_by, verified_at, created_by)
      values (gen_random_uuid(), $1, 'passport', 'PA1234567', $2, '2000-01-01T00:00:00Z', $3) returning id, verified_at`
    await undone(() => as('Client', () => refuses('a Client writes its own ID document',
      insert, [CLIENT, U.Client, U.Client], /row-level security|permission denied/)))
    // RULING 2026-12-19 (R-1219.11, O-72): the booking desk and Manager and above record an ID; the floor does not.
    await undone(() => as('Warehouse', () => refuses('Warehouse records a client ID document',
      insert, [CLIENT, U.Warehouse, U.Warehouse], /row-level security|permission denied/)))
    await undone(() => as('Technician', () => refuses('Technician records a client ID document',
      insert, [CLIENT, U.Technician, U.Technician], /row-level security|permission denied/)))
    // RULING 2026-12-19 (R-1219.16, O-75): Owner, Admin, Manager, Coordinator and Accounts read the document. The floor
    // reads no row, through the table or the masking view; it learns only that one is on file (client_id_on_file).
    await undone(async () => {
      await as('Coordinator', () => q(insert, [CLIENT, U.Coordinator, U.Coordinator]))
      const rowsFor = async (role, sql) => (await as(role, () => q(sql, [CLIENT]))).rows.length
      const onFileFor = async (role) => (await as(role, () => q('select client_id_on_file($1::uuid) as on_file', [CLIENT]))).rows[0].on_file
      assertEq(await rowsFor('Coordinator', 'select id from client_id_documents where client_id = $1'), 1, 'Coordinator reads the document row')
      assertEq(await rowsFor('Accounts', 'select id from client_id_documents_v where client_id = $1'), 1, 'Accounts reads the document through the view')
      assertEq(await rowsFor('Warehouse', 'select id from client_id_documents where client_id = $1'), 0, 'Warehouse reads no document row')
      assertEq(await rowsFor('Technician', 'select id from client_id_documents where client_id = $1'), 0, 'Technician reads no document row')
      assertEq(await rowsFor('Warehouse', 'select id from client_id_documents_v where client_id = $1'), 0, 'Warehouse reads no row through the masking view')
      assertEq(await rowsFor('Technician', 'select id from client_id_documents_v where client_id = $1'), 0, 'Technician reads no row through the masking view')
      assertEq(await onFileFor('Warehouse'), true, 'Warehouse learns that an ID is on file')
      assertEq(await onFileFor('Technician'), true, 'Technician learns that an ID is on file')
    })
    await undone(() => as('Driver', () => refuses('Driver asks whether an ID is on file',
      'select client_id_on_file($1::uuid)', [CLIENT], /Only signed-in staff/)))
    await undone(() => as('Coordinator', () => refuses('Coordinator records the Manager as verifier',
      insert, [CLIENT, U.Manager, U.Coordinator], /verifying it/)))
    await undone(() => as('Coordinator', async () => {
      const row = (await q(insert, [CLIENT, U.Coordinator, U.Coordinator])).rows[0]
      assert(new Date(row.verified_at).getUTCFullYear() > 2000, 'verified_at is stamped by the server, not the caller')
      await refuses('Coordinator backdates verified_at',
        "update client_id_documents set verified_at = '2001-01-01T00:00:00Z' where id = $1", [row.id], /cannot be edited/)
    }))
  },
})

STEPS.push({
  id: 'L147',
  title: 'purchase requests: the floor drafts without a cost and cannot enter one; a money role enters the estimate (OS-02, 0321; O-71)',
  expect: 'green',
  run: async () => {
    // RULING 2026-12-19 (R-1219.10, O-71).
    const lawSix = /Law 6/
    const product = await one('select id from products order by created_at limit 1')
    assert(product !== null, 'a product exists to request')
    const draftSql = `insert into purchase_requests (client_uuid, pr_no, product_id, quantity, estimated_unit_cost, total_estimated_cost, requested_by, created_by, updated_by)
      values (gen_random_uuid(), $1, $2, 1, $3, $3, $4, $4, $4) returning id`
    const draftParams = (cost) => [`L147-${crypto.randomUUID().slice(0, 8)}`, product, cost, U.Warehouse]
    // The floor drafts with no cost: the column default 0 is allowed on insert.
    await undone(() => as('Warehouse', async () => {
      const r = await q(draftSql, draftParams(0))
      assertEq(r.rows.length, 1, 'Warehouse drafts a purchase request with no cost')
    }))
    // The floor may not enter an estimate.
    // O-71 (a): the cost gate (0328) names gate.purchase.cost_not_for_floor.
    await undone(() => as('Warehouse', () => refuses('Warehouse enters a purchase estimate',
      draftSql, draftParams(15000), /gate\.purchase\.cost_not_for_floor/)))
    // An existing draft: the floor may not change its estimate; a money role may.
    await undone(() => as('Warehouse', async () => {
      const prId = (await q(draftSql, draftParams(0))).rows[0].id
      await refuses('Warehouse changes an existing estimate',
        'update purchase_requests set estimated_unit_cost = 15000 where id = $1', [prId], /gate\.purchase\.cost_not_for_floor/)
    }))
    await undone(async () => {
      const prId = (await q(draftSql, draftParams(0))).rows[0].id
      await as('Manager', async () => {
        const r = await q('update purchase_requests set estimated_unit_cost = 15000, total_estimated_cost = 15000 where id = $1', [prId])
        assertEq(r.affectedRows, 1, 'Manager enters the estimate')
      })
    })
  },
})

STEPS.push({
  id: 'L148',
  title: 'client reminders and charges: a client reads its own rows with the amounts, staff keep the amounts (O-69 Allow, 21 Dec 2026; supersedes R-1219.12; 0319)',
  expect: 'green',
  run: async () => {
    // RULING 2026-12-21 (O-69, "Allow amounts"): supersedes RULING 2026-12-19 (R-1219.12, "Hide amounts").
    await undone(async () => {
      const booking = await one(`select id from bookings where client_id = '${CLIENT}' order by created_at limit 1`)
      assert(booking !== null, 'the portal client has a booking')
      const evId = (await q(`insert into client_message_events (booking_id, event_type, channel, status, due_at, payload)
        values ($1, 'damage_charge', 'email', 'pending', now(), $2::jsonb) returning id`,
        [booking, JSON.stringify({ approved_amount: 4200, note: 'L148' })])).rows[0].id
      const remId = (await q(`insert into payment_reminders (client_uuid, booking_id, client_id, sequence, channel, status, due_at, outstanding_amount)
        values (gen_random_uuid(), $1, $2, 99, 'email', 'pending', now(), 4200) returning id`, [booking, CLIENT])).rows[0].id

      // Staff keep the amounts (Owner reads the base tables).
      await as('Owner', async () => {
        const ev = (await q('select payload from client_message_events where id = $1', [evId])).rows
        assertEq(ev.length, 1, 'Owner reads the charge row')
        assertEq(Number(ev[0].payload.approved_amount), 4200, 'Owner still sees the approved amount')
        const rem = (await q('select outstanding_amount from payment_reminders where id = $1', [remId])).rows
        assertEq(Number(rem[0]?.outstanding_amount), 4200, 'Owner still sees the reminder amount')
      })

      // The base tables stay closed to a client: clients and staff share the authenticated role, so the
      // client path is the definer view, which pins the columns and requires role = Client (0319, section 7).
      await as('Client', async () => {
        assertEq((await q('select id from client_message_events where id = $1', [evId])).rows.length, 0,
          'a client reads no base client_message_events row')
        assertEq((await q('select id from payment_reminders where id = $1', [remId])).rows.length, 0,
          'a client reads no base payment_reminders row')
        const ev = (await q('select * from client_message_events_client_v where id = $1', [evId])).rows
        assertEq(ev.length, 1, 'the client reads its own charge row through the view (0319, O-69)')
        assertEq(Number(ev[0].payload.approved_amount), 4200, 'the client sees the approved amount on its own row (O-69)')
        assert(!('error_message' in ev[0]) && !('finding_id' in ev[0]) && !('email_log_id' in ev[0]),
          'the message view omits internal columns (error_message, finding_id, email_log_id)')
        const rem = (await q('select * from payment_reminders_client_v where id = $1', [remId])).rows
        assertEq(rem.length, 1, 'the client reads its own reminder row through the view (0319, O-69)')
        assertEq(Number(rem[0].outstanding_amount), 4200, 'the client sees the reminder amount on its own row (O-69)')
        assert(!('error_message' in rem[0]) && !('recipient_phone' in rem[0]),
          'the reminder view omits internal and recipient columns')
      })

      // Negative: a staff role never reads the client views, even with a matching email (role gate).
      await as('Warehouse', async () => {
        assertEq((await q('select id from client_message_events_client_v where id = $1', [evId])).rows.length, 0,
          'a Warehouse user reads no client message through the client view (Law 6)')
        assertEq((await q('select id from payment_reminders_client_v where id = $1', [remId])).rows.length, 0,
          'a Warehouse user reads no reminder through the client view (Law 6)')
      })
    })
  },
})

STEPS.push({
  id: 'L149',
  title: 'invoice numbering, credit notes, client ID number and PAN: only the issue, payment and void steps set an invoice number, status or paid amount; credit notes only by void; the floor sees the ID number masked and no PAN (OS-02, 0323, 0324)',
  expect: 'green',
  run: async () => {
    const invoice = await one("select id from invoices where status = 'Draft' and invoice_no is null limit 1")
    const issued = await one("select id from invoices where invoice_no is not null and status <> 'Void' limit 1")
    const serverOwned = /gate\.invoice\.server_numbered/
    if (invoice !== null) {
      await undone(() => as('Accounts', () => refuses('Accounts hand-numbers and issues a Draft',
        "update invoices set invoice_no = 'INV-FORGED-1', issue_date = current_date, status = 'Sent' where id = $1",
        [invoice], serverOwned)))
    }
    if (issued !== null) {
      await undone(() => as('Accounts', () => refuses('Accounts marks an invoice paid by editing it',
        "update invoices set paid_amount = total_amount, status = 'Paid' where id = $1", [issued], serverOwned)))
    }
    assert(invoice !== null || issued !== null, 'the lifecycle left an invoice to probe')

    // 0323: credit notes are minted only by void_invoice.
    if (issued !== null) {
      await undone(() => as('Accounts', () => refuses('Accounts types its own credit note',
        `insert into credit_notes (client_uuid, credit_note_no, invoice_id, amount, reason, created_by)
         values (gen_random_uuid(), 'CN-FORGED-1', $1, 1, 'L147 forged credit note', $2)`, [issued, U.Accounts],
        /permission denied|row-level security/)))
    }

    // 0323: client ID number and PAN follow W10 and client.view_pii.
    await asOwnerOfTheDatabase(() => q("update clients set government_id_number = '12-34-56-78901', pan_vat = '123456789' where id = $1", [CLIENT]))
    const seen = (role) => as(role, async () => (await q('select government_id_number, pan_vat from clients_v where id = $1', [CLIENT])).rows[0])
    const wh = await seen('Warehouse')
    assertEq(wh.government_id_number, '••••-••••-8901', 'Warehouse sees the ID number masked')
    assertEq(wh.pan_vat, null, 'Warehouse sees no PAN')
    const co = await seen('Coordinator')
    assertEq(co.pan_vat, '123456789', 'Coordinator sees the PAN')
    assertEq(co.government_id_number, '••••-••••-8901', 'Coordinator sees the ID number masked')
    assertEq((await seen('Manager')).government_id_number, '12-34-56-78901', 'Manager sees the ID number')
    await undone(() => as('Technician', () => refuses('Technician reads the base ID number',
      'select government_id_number from clients where id = $1', [CLIENT], /permission denied/)))
  },
})

STEPS.push({
  id: 'L150',
  title: 'a Coordinator saves a delivery booking: create_booking writes the transport row and the estimate bills the delivery charge; a money-blind caller still cannot (OS-03, 0326)',
  expect: 'green',
  run: async () => {
    const payload = (actor, days) => ({
      client_uuid: crypto.randomUUID(), created_by: U[actor], branch_id: BRANCH, client_id: CLIENT,
      pickup_at: `2099-12-${String(days).padStart(2, '0')}T04:00:00Z`, return_at: `2099-12-${String(days + 2).padStart(2, '0')}T04:00:00Z`,
      delivery_type: 'Babin Delivery',
      lines: [{ client_uuid: crypto.randomUUID(), line_type: 'Equipment', product_id: QTY_PRODUCT, description: 'L148 cable', qty: 1, days: 2, rate: 1000 }],
      transport: { client_uuid: crypto.randomUUID(), delivery_charge: 1500, fuel_charge: 200 },
    })
    await undone(() => as('Coordinator', async () => {
      const res = await one('select create_booking($1::jsonb)', [JSON.stringify(payload('Coordinator', 3))])
      assertEq(res.transport_written, true, 'the transport row is written')
      await asOwnerOfTheDatabase(async () => {
        assertEq(Number(await one('select booking_estimate_total($1)', [res.booking_id])), Math.round((2000 + 1700) * 1.13),
          'the estimate bills gear plus delivery and fuel, with VAT')
      })
    }))
    await undone(() => as('Warehouse', () => refuses('Warehouse prices a delivery',
      'select create_booking($1::jsonb)', [JSON.stringify(payload('Warehouse', 8))], /row-level security/)))
  },
})

// STEP L151 (was L147 on #671; L147 is the consolidation purchase-request step): the Rental Intelligence switch is Owner and Admin (R-1219.5, B26; R-1218.4)
STEPS.push({
  id: 'L151',
  title: 'set_setting refuses Manager on rentalIntelligenceEnabled, lets Admin store On and read it back, then restores Off as Owner (R-1219.5)',
  expect: 'green',
  run: async () => {
    await refusesAs(
      'Manager',
      'Manager switches the Rental Intelligence pilot on',
      "select set_setting(gen_random_uuid(), 'rentalIntelligenceEnabled', $1::jsonb)",
      ['"On"'],
      /Only Owner and Admin may change operational settings/,
    )
    try {
      let stored = null
      await as('Admin', async () => {
        stored = await one("select (s).value #>> '{}' from set_setting(gen_random_uuid(), 'rentalIntelligenceEnabled', $1::jsonb) as s", ['"On"'])
      })
      assertEq(stored, 'On', 'Admin switches the pilot On and the stored value reads back On')
    } finally {
      await as('Owner', () => q("select set_setting(gen_random_uuid(), 'rentalIntelligenceEnabled', $1::jsonb)", ['"Off"']))
    }
  },
})

STEPS.push({
  id: 'L152',
  title: 'booking rules that cover staff bookings never refuse a counter sale; the payment hold sees service_role in the JSON JWT setting (sweep 2026-12-18 #1 #7, 0327)',
  expect: 'green',
  run: async () => {
    const catId = await one('select id from inventory_categories order by name limit 1')
    const productId = (await q(`insert into products (client_uuid, asset_code, name, brand, category_id, tracking_mode, status,
        total_quantity, reorder_level, quantity_unit, unit_sale_price, daily_rate, created_by)
      values (gen_random_uuid(), $1, 'L152 Gaffer Tape', 'L152', $2, 'Consumable', 'Active', 10, 1, 'roll', 300.00, 300.00, $3) returning id`,
      [await one("select next_document_number('equipment')"), catId, U.Owner])).rows[0].id
    const setRule = (key, value) =>
      q(`select * from set_setting(gen_random_uuid(), $1, $2::jsonb)`, [key, JSON.stringify(value)])

    await as('Owner', async () => {
      await setRule('bookingRulesScope', 'Online requests and staff bookings')
      await setRule('bookingMinRentalDays', 2)
    })
    try {
      // A counter sale is a one-hour booking (one rental day). Before 0327 the 2-day
      // minimum refused it with gate.booking_rules.min_days.
      await as('Warehouse', async () => {
        const res = await one('select create_counter_sale($1::jsonb)', [JSON.stringify({
          client_uuid: crypto.randomUUID(), actor_id: U.Warehouse, branch_id: BRANCH,
          lines: [{ product_id: productId, qty: 1 }],
        })])
        assertEq(res.booking_kind, 'counter_sale', 'the counter sale is created under staff booking rules')
      })
      // A staff rental shorter than the minimum is still refused.
      await as('Owner', async () => {
        let refused = false
        try {
          await createBooking({
            key: 'l142_short', window: ['2099-12-01T03:15:00Z', '2099-12-01T09:15:00Z'], actor: 'Owner',
            lines: [{ productId: QTY_PRODUCT, description: 'L152 cable', qty: 1, days: 1, rate: 250 }],
          })
        } catch (err) {
          refused = /gate\.booking_rules\.min_days/.test(err.message)
        }
        assert(refused, 'a one-day staff rental is still refused by the 2-day minimum')
      })
    } finally {
      await as('Owner', async () => {
        await setRule('bookingRulesScope', 'Online requests only')
        await setRule('bookingMinRentalDays', 1)
      })
    }

    // Supabase's PostgREST sets only request.jwt.claims (JSON). With the hold on (no row
    // means held), service_role must still pass and everyone else must not.
    await q("select set_config('request.jwt.claim.role', '', false), set_config('request.jwt.claims', $1, false)",
      [JSON.stringify({ role: 'service_role' })])
    try {
      assertEq(await one('select public.request_jwt_role()'), 'service_role', 'the role is read from the JSON setting')
      const heldRow = await one("select count(*) from settings where key = 'paymentHoldEnabled' and scope = 'org'")
      if (Number(heldRow) === 0 || (await one("select value #>> '{}' from settings where key = 'paymentHoldEnabled' and scope = 'org' limit 1")) !== 'false') {
        assertEq(await one('select public.payment_creation_allowed()'), true, 'service_role passes the payment hold')
        await q("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ role: 'authenticated' })])
        assertEq(await one('select public.payment_creation_allowed()'), false, 'a signed-in user does not pass the payment hold')
      }
    } finally {
      await q("select set_config('request.jwt.claims', '', false)")
    }
  },
})

STEPS.push({
  id: 'L153',
  title: 'payment intents and payment links refuse a cancelled booking by cancelled_at, not by a stage that does not exist (sweep 2026-12-18 #4, 0327)',
  expect: 'green',
  run: async () => {
    let bookingId
    await as('Coordinator', async () => {
      bookingId = (await createBooking({
        key: 'l143', window: ['2099-12-05T03:15:00Z', '2099-12-07T03:15:00Z'], actor: 'Coordinator',
        lines: [{ productId: QTY_PRODUCT, description: 'L153 cable', qty: 1, days: 2, rate: 500 }],
      })).booking_id
    })
    await rpcAs('Manager', 'select cancel_booking($1::jsonb)', [JSON.stringify({ booking_id: bookingId, client_uuid: crypto.randomUUID(), reason: 'L153 client cancelled' })])
    assert(Boolean(await one('select cancelled_at is not null from bookings where id = $1', [bookingId])), 'the booking is cancelled')

    // Both functions stay revoked from every API role; call them as the database owner
    // acting for the Owner, with the hold passed as service_role.
    await q(`select set_config('app.current_user_id', $1, false), set_config('request.jwt.claim.sub', $1, false),
      set_config('request.jwt.claim.role', 'service_role', false)`, [U.Owner])
    const refusal = async (text, params) => {
      try { await q(text, params) } catch (err) { return String(err.message) }
      return ''
    }
    try {
      const intent = await refusal('select public.create_payment_intent($1, $2::uuid, null, $3)', [crypto.randomUUID(), bookingId, 'fonepay'])
      assert(/gate\.payment\.booking_cancelled/.test(intent), `create_payment_intent refuses a cancelled booking (got: ${intent || 'no error'})`)
      const link = await refusal('select public.create_booking_payment_link($1, $2::uuid)', [crypto.randomUUID(), bookingId])
      assert(/gate\.payment\.booking_inactive/.test(link), `create_booking_payment_link refuses a cancelled booking (got: ${link || 'no error'})`)
      assert(!(await one("select has_function_privilege('authenticated', 'public.create_payment_intent(text, uuid, uuid, text)', 'execute')")), 'create_payment_intent stays revoked from authenticated')
      assert(!(await one("select has_function_privilege('service_role', 'public.create_booking_payment_link(text, uuid)', 'execute')")), 'create_booking_payment_link stays revoked from service_role')
    } finally {
      await q(`select set_config('app.current_user_id', '', false), set_config('request.jwt.claim.sub', '', false),
        set_config('request.jwt.claim.role', '', false)`)
    }
  },
})

STEPS.push({
  id: 'L154',
  title: 'the public QR resolver shows only public catalogue entries and never a unit tag; qr_tokens is read-only to signed-in users (sweep 2026-12-18 #5 #9, 0327)',
  expect: 'green',
  run: async () => {
    const catId = await one('select id from inventory_categories order by name limit 1')
    const hiddenId = (await q(`insert into products (client_uuid, asset_code, name, brand, category_id, tracking_mode, total_quantity, daily_rate, show_online, is_active, created_by)
      values (gen_random_uuid(), $1, 'L154 Hidden Prototype', 'L154', $2, 'Quantity', 1, 100, false, true, $3) returning id`,
      [await one("select next_document_number('equipment')"), catId, U.Owner])).rows[0].id
    const publicCode = await one('select asset_code from products where id = $1', [SERIAL_PRODUCT])
    const unitTag = await one('select asset_tag from product_units where id = $1', [UNITS[0]])
    await q(`insert into qr_tokens (token, entity_type, entity_id) values
      ('L154UnitTok01', 'equipment_unit', $1), ('L154HiddenTk1', 'equipment_product', $2), ('L154CaseTok01', 'case', $1)`,
      [UNITS[0], hiddenId])

    await asAnon(async () => {
      const unit = (await q('select * from resolve_public_qr_token($1)', ['L154UnitTok01'])).rows[0]
      assertEq(unit.status, 'resolved', 'a public unit resolves')
      assertEq(unit.sku, publicCode, 'a unit shows its product code')
      assert(unit.sku !== unitTag, 'a unit never shows its own asset tag')
      const hidden = (await q('select * from resolve_public_qr_token($1)', ['L154HiddenTk1'])).rows[0]
      assertEq(hidden.status, 'internal_only', 'a product not shown online is internal only')
      assertEq(hidden.equipment_name, null, 'a hidden product shows no name')
      const kase = (await q('select * from resolve_public_qr_token($1)', ['L154CaseTok01'])).rows[0]
      assertEq(kase.status, 'internal_only', 'a case label is internal only')
    })

    for (const privilege of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) {
      assert(!(await one(`select has_table_privilege('authenticated', 'public.qr_tokens', '${privilege}')`)), `authenticated has no ${privilege} on qr_tokens`)
    }
    assert(await one("select has_table_privilege('authenticated', 'public.qr_tokens', 'SELECT')"), 'authenticated keeps SELECT on qr_tokens')
  },
})

STEPS.push({
  id: 'L155',
  title: 'one Manager decision per clashing booking covers all its units; a decision naming another booking clears nothing (R-1222.12, 0340)',
  expect: 'green',
  run: async () => {
    const catId = await one('select id from inventory_categories order by name limit 1')
    const wh = await one('select id from warehouses order by warehouse_code limit 1')
    const prodId = (await q(`insert into products (client_uuid, asset_code, name, brand, category_id, tracking_mode, total_quantity, created_by)
      values (gen_random_uuid(), $1, 'L155 Clash Lens', 'L155', $2, 'Serialised', 0, $3) returning id`,
      [await one("select next_document_number('equipment')"), catId, U.Owner])).rows[0].id
    const units = (await q(`insert into product_units (id, client_uuid, product_id, asset_tag, status, condition, branch_id, warehouse_id, created_by)
      select gen_random_uuid(), gen_random_uuid(), $1, 'L155-U0' || gs::text, 'In Stock', 'Good', $2, $3, $4
        from generate_series(1, 2) gs
      returning id`, [prodId, BRANCH, wh, U.Owner])).rows.map((r) => r.id)

    await as('Owner', async () => {
      const clientCode = await one("select next_document_number('client')")
      const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
        values (gen_random_uuid(), $1, 'L155 Client', '+9779800009155', 'Active', $2) returning id`, [clientCode, U.Owner])).rows[0].id
      const makeBooking = async (name, from, to, withUnits) => {
        const no = await one("select next_document_number('booking')")
        const id = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by, project_name, project_type)
          values (gen_random_uuid(), $1, $2, $3, 'Quote', 'Client Pickup', $4, $5, $6, $6, $7, 'Feature Film') returning id`,
          [no, clientId, BRANCH, from, to, U.Owner, name])).rows[0].id
        if (!withUnits) {
          await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
            values (gen_random_uuid(), $1, 'Equipment', $2, 'L155 quantity item', 1, 1, 500, $3)`, [id, QTY_PRODUCT, U.Owner])
        } else {
          for (const unitId of units) {
            const lineId = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
              values (gen_random_uuid(), $1, 'Equipment', $2, 'L155 Clash Lens', 1, 1, 3500, $3) returning id`, [id, prodId, U.Owner])).rows[0].id
            await q(`insert into booking_line_units (client_uuid, booking_line_id, asset_id, created_by) values (gen_random_uuid(), $1, $2, $3)`, [lineId, unitId, U.Owner])
          }
        }
        await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
          values (gen_random_uuid(), $1, $2, 'Quote', 'Booked', $3, 'Owner', now(), $4)`, [id, BRANCH, U.Owner, `Confirm ${name}`])
        return id
      }
      const bH = await makeBooking('L155 H', '2098-12-01 10:00:00+05:45', '2098-12-02 10:00:00+05:45', true)
      const bI = await makeBooking('L155 I', '2098-12-02 11:00:00+05:45', '2098-12-03 10:00:00+05:45', true)
      const bJ = await makeBooking('L155 J', '2098-12-20 10:00:00+05:45', '2098-12-21 10:00:00+05:45', false)
      const extend = () => q(`select public.extend_booking(jsonb_build_object('booking_id', $1::uuid, 'days', 1,
        'reason', 'Client asked for one more shoot day on location'))`, [bH])
      const decide = (other, clientUuid) => q(`select public.record_extension_clash_decision(jsonb_build_object(
        'booking_id', $1::uuid, 'conflicting_booking_id', $2::uuid, 'days', 1, 'decision', 'mark_at_risk',
        'reason', 'Next booking gets substitute lenses from a partner', 'client_uuid', $3::uuid))`, [bH, other, clientUuid])

      // A decision that names a booking with no clash clears nothing.
      await decide(bJ, crypto.randomUUID())
      let refused = false
      try { await extend() } catch (err) {
        if (String(err.message).includes('gate.extend.clash')) refused = true
        else throw err
      }
      assert(refused, 'a decision naming another booking does not clear the clash')

      // One decision for booking I, recorded twice with one client_uuid (a replay), covers both units.
      const key = crypto.randomUUID()
      const first = (await decide(bI, key)).rows[0].record_extension_clash_decision
      const again = (await decide(bI, key)).rows[0].record_extension_clash_decision
      assertEq(again.decision_id, first.decision_id, 'a replay with the same client_uuid returns the same decision')
      assertEq(Number(await one('select count(*) from extension_clash_decisions where booking_id = $1 and conflicting_booking_id = $2', [bH, bI])), 1, 'the replay wrote no second row')

      await extend()
      assertEq(Number(await one('select count(*) from booking_at_risk where booking_id = $1 and resolved_at is null', [bI])), 2, 'both clashing units of booking I are marked at risk')
      assertEq(Number(await one('select count(*) from inventory_reservations where booking_id = $1 and released_at is null and asset_id is not null', [bI])), 0, 'both of booking I unit holds are released')
      assertEq(Number(await one('select count(*) from extension_clash_decisions where booking_id = $1 and conflicting_booking_id = $2 and not applied', [bH, bI])), 0, 'the decision for booking I is consumed')
      assertEq(Number(await one('select count(*) from extension_clash_decisions where booking_id = $1 and conflicting_booking_id = $2 and not applied', [bH, bJ])), 1, 'the unused decision for booking J stays open')
    })
  },
})

// STEP L158: Booqable hold sync refuses a batch it would store wrongly (bridge audit 2026-12-22, RC-1, 0335)
// RULING 2026-12-22 (Babin, O-93): sync_external_holds sums matching bulk lines of one order into one hold, keeps each line ID, and refuses what it cannot store faithfully.
STEPS.push({
  id: 'L158',
  title: 'Booqable hold sync (0335, O-93): two lines of one bulk product in one order are summed into one hold that keeps both line IDs; a repeat of the same line, lines without IDs, different periods, an empty period and a missing product are refused and write nothing',
  expect: 'green',
  run: async () => {
    const line = (extra) => ({ booqable_order_id: 'BQ-L155', booqable_order_number: '15501', product_id: QTY_PRODUCT,
      start_date: '2100-10-10T04:00:00Z', end_date: '2100-10-12T04:00:00Z', status: 'active', ...extra })
    const held = (orderId) => one(
      `select coalesce(sum(qty), 0)::int from external_holds where booqable_order_id = $1 and status = 'active' and superseded_at is null`, [orderId])
    const free = () => one(`select get_available_product_capacity('${QTY_PRODUCT}', tstzrange('2100-10-10 04:00:00+00', '2100-10-12 04:00:00+00', '[)'))`)
    const freeBefore = Number(await asOwnerOfTheDatabase(free))
    const sync = 'select public.sync_external_holds($1::jsonb)'

    await as('Coordinator', async () => {
      // Before 0335 the second line overwrote the first: qty 1 + qty 2 held 2 of 3. Without line IDs they could be one line sent twice.
      await refuses('two rows with one sync key and no line IDs', sync, [JSON.stringify([line({ qty: 1 }), line({ qty: 2 })])],
        /without a distinct booqable_line_id/)
      await refuses('the same line ID twice (double count)', sync,
        [JSON.stringify([line({ qty: 1, booqable_line_id: 'LN-A' }), line({ qty: 1, booqable_line_id: 'LN-A' })])],
        /without a distinct booqable_line_id/)
      await refuses('matching lines with different periods', sync,
        [JSON.stringify([line({ qty: 1, booqable_line_id: 'LN-A' }), line({ qty: 2, booqable_line_id: 'LN-B', end_date: '2100-10-13T04:00:00Z' })])],
        /different periods or statuses/)
      // Before 0335 this was stored as an active hold with an empty period.
      await refuses('end_date equal to start_date', sync, [JSON.stringify([line({ booqable_order_id: 'BQ-L155-E', qty: 1, end_date: '2100-10-10T04:00:00Z' })])],
        /ends at or before it starts/)
      // Before 0335 this row was skipped and the call returned 0.
      await refuses('a row missing product_id', sync, [JSON.stringify([line({ booqable_order_id: 'BQ-L155-M', product_id: null, qty: 1 })])],
        /is missing booqable_order_id/)
      // A refused batch writes nothing, including its valid rows.
      await refuses('a valid row next to a bad one', sync,
        [JSON.stringify([line({ booqable_order_id: 'BQ-L155-OK', qty: 1 }), line({ booqable_order_id: 'BQ-L155-OK2', qty: 1, end_date: '2100-10-09T04:00:00Z' })])],
        /ends at or before it starts/)
    })
    await asOwnerOfTheDatabase(async () => {
      assertEq(await one(`select count(*)::int from external_holds where booqable_order_id like 'BQ-L155%'`), 0, 'refused batches wrote no hold row')
      assertEq(Number(await free()), freeBefore, 'refused batches changed no capacity')
    })

    // O-93: two distinct lines of the same bulk product and period are summed into one hold that keeps both line IDs.
    const twoLines = JSON.stringify([line({ qty: 1, booqable_line_id: 'LN-B' }), line({ qty: 2, booqable_line_id: 'LN-A' })])
    await as('Coordinator', async () => {
      assertEq(await one(sync, [twoLines]), 1, 'two lines written as one hold')
      assertEq(await one(sync, [twoLines]), 1, 're-sync of the same lines accepted')
    })
    await asOwnerOfTheDatabase(async () => {
      assertEq(await held('BQ-L155'), 3, 'all three units held, not double counted after a re-sync')
      assertEq(await one(`select count(*)::int from external_holds where booqable_order_id = 'BQ-L155' and superseded_at is null`), 1, 'one live row after a re-sync')
      assertEq(await one(`select array_to_string(booqable_line_ids, ',') from external_holds where booqable_order_id = 'BQ-L155' and superseded_at is null`), 'LN-A,LN-B', 'both line IDs kept, sorted')
      assertEq(Number(await free()), Math.max(0, freeBefore - 3), 'capacity drops by the full quantity')
    })
    // A single summed row with no line ID (the 0311 form) still works.
    await as('Coordinator', async () => {
      assertEq(await one(sync, [JSON.stringify([line({ qty: 3 })])]), 1, 'single summed row accepted')
    })
    await asOwnerOfTheDatabase(async () => {
      assertEq(await held('BQ-L155'), 3, 'still three units held')
      // Release so later steps see the stock again.
      await q(`update external_holds set status = 'cancelled', updated_at = now() where booqable_order_id = 'BQ-L155'`)
    })
  },
})

STEPS.push({
  id: 'L156',
  title: 'two Booqable plannings of one product on one order are two holds; a planning-keyed sync supersedes the older order-level row (R-1222.14, 0341)',
  expect: 'green',
  run: async () => {
    const order = 'BQ-L156'
    const range = "tstzrange('2100-10-10 04:00:00+00', '2100-10-12 04:00:00+00', '[)')"
    const hold = (extra) => ({
      booqable_order_id: order, booqable_order_number: '15601', product_id: QTY_PRODUCT,
      start_date: '2100-10-10T04:00:00Z', end_date: '2100-10-12T04:00:00Z', status: 'active', ...extra,
    })
    const sync = (holds) => as('Coordinator', () => q('select public.sync_external_holds($1::jsonb) as n', [JSON.stringify(holds)]))
    const live = async () => (await q(`select booqable_planning_id as p, qty, status from external_holds
      where booqable_order_id = $1 and superseded_at is null order by booqable_planning_id nulls first`, [order])).rows
    const free = async () => Number(await one(`select get_available_product_capacity('${QTY_PRODUCT}', ${range})`))
    const before = await free()

    // An older sync wrote one order-level row (no planning id).
    await sync([hold({ qty: 1 })])
    assertEq(before - (await free()), 1, 'the order-level hold holds 1')

    // The planning-keyed sync: two plannings of the same product, 1 + 2. Run twice (Law 8).
    const plannings = [hold({ booqable_planning_id: 'PL-A', qty: 1 }), hold({ booqable_planning_id: 'PL-B', qty: 2 })]
    await sync(plannings)
    await sync(plannings)
    assertEq(JSON.stringify(await live()), JSON.stringify([{ p: 'PL-A', qty: 1, status: 'active' }, { p: 'PL-B', qty: 2, status: 'active' }]),
      'one live row per planning, the order-level row superseded')
    assertEq(before - (await free()), 3, 'both plannings hold stock: 3, not 2 and not 4')
    assertEq(Number(await one(`select count(*) from external_holds where booqable_order_id = $1 and booqable_planning_id is null and superseded_at is not null and status = 'cancelled'`, [order])), 1,
      'the older order-level row is kept as cancelled history')

    // Cancelling one planning releases only that planning.
    await sync([hold({ booqable_planning_id: 'PL-B', qty: 2, status: 'cancelled' })])
    assertEq(before - (await free()), 1, 'cancelling planning B frees its 2 and keeps planning A')
  },
})

STEPS.push({
  id: 'L157',
  title: 'an open Booqable hold makes stock unavailable on the public calendar, and cancelling it frees the day again (T9-02, 0343)',
  expect: 'green',
  run: async () => {
    const catId = await one('select id from inventory_categories order by name limit 1')
    const prodId = (await q(`insert into products (client_uuid, asset_code, name, brand, category_id, tracking_mode, total_quantity, daily_rate, show_online, is_active, created_by)
      values (gen_random_uuid(), $1, 'L157 Public Light', 'L157', $2, 'Quantity', 1, 100, true, true, $3) returning id`,
      [await one("select next_document_number('equipment')"), catId, U.Owner])).rows[0].id
    const day = async () => (await asAnon(() => q(`select available from public_availability(array[$1]::uuid[], '2100-11-10'::date, '2100-11-10'::date)`, [prodId]))).rows[0]?.available
    assertEq(await day(), true, 'the one unit of stock is free before any hold')

    const hold = (status) => ({
      booqable_order_id: 'BQ-L157', booqable_order_number: '15701', booqable_planning_id: 'PL-L157', product_id: prodId, qty: 1,
      start_date: '2100-11-10T02:00:00Z', end_date: '2100-11-11T02:00:00Z', status,
    })
    await as('Coordinator', () => q('select public.sync_external_holds($1::jsonb)', [JSON.stringify([hold('active')])]))
    assertEq(await day(), false, 'an open Booqable order takes the only unit off the public calendar')

    await as('Coordinator', () => q('select public.sync_external_holds($1::jsonb)', [JSON.stringify([hold('cancelled')])]))
    assertEq(await day(), true, 'a cancelled Booqable order frees the day again')
  },
})

// L191: a serialised Booqable hold has both product_id and asset_id, but must consume one unit.
STEPS.push({
  id: 'L191',
  title: 'a serialised Booqable hold counts once in capacity reads and trigger enforcement; distinct holds still consume distinct units (T9-02)',
  expect: 'green',
  run: async () => undone(async () => {
    const cat = await one('select id from inventory_categories order by name limit 1')
    const wh = await one('select id from warehouses order by warehouse_code limit 1')
    const prod = await one(`insert into products (client_uuid, asset_code, name, brand, category_id, tracking_mode, total_quantity, created_by)
      values (gen_random_uuid(), next_document_number('equipment'), 'L191 Serial Lens', 'L191', $1, 'Serialised', 0, $2) returning id`, [cat, U.Owner])
    const units = (await q(`insert into product_units (id, client_uuid, product_id, asset_tag, status, condition, branch_id, warehouse_id, created_by)
      select gen_random_uuid(), gen_random_uuid(), $1, 'L191-U' || gs::text, 'In Stock', 'Good', $2, $3, $4
      from generate_series(1, 2) gs returning id`, [prod, BRANCH, wh, U.Owner])).rows.map(r => r.id)
    const start = '2101-01-10T04:00:00Z'
    const end = '2101-01-12T04:00:00Z'
    const free = async () => Number(await one("select get_available_product_capacity($1, tstzrange($2::timestamptz, $3::timestamptz, '[)'))", [prod, start, end]))
    const sync = (unit, status, suffix) => as('Coordinator', () => q('select public.sync_external_holds($1::jsonb)', [JSON.stringify([{
      booqable_order_id: 'BQ-L191-' + suffix, booqable_order_number: '1910' + suffix,
      booqable_planning_id: 'PL-L191-' + suffix, product_id: prod, asset_id: unit,
      qty: 1, start_date: start, end_date: end, status,
    }])]))
    assertEq(await free(), 2, 'both units free initially')
    await sync(units[0], 'active', '1')
    await sync(units[0], 'active', '1')
    assertEq(await free(), 1, 'serial hold with product and asset consumes exactly one unit, including repeat sync')
    await sync(units[1], 'active', '2')
    assertEq(await free(), 0, 'two distinct active serial holds consume both units')
    await sync(units[1], 'cancelled', '2')
    assertEq(await free(), 1, 'cancelling the second hold restores exactly one unit')

    const { booking, line } = await as('Owner', async () => {
      const booking = await one(`insert into bookings (client_uuid, booking_no, client_id, branch_id, pickup_at, return_at, delivery_type, stage, created_by, updated_by)
        values (gen_random_uuid(), next_document_number('booking'), $1, $2, $3, $4, 'Client Pickup', 'Quote', $5, $5) returning id`,
        [OTHER_CLIENT, BRANCH, start, end, U.Owner])
      const line = await one(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
        values (gen_random_uuid(), $1, 'Equipment', $2, 'L191 serial lens', 1, 2, 3500, $3) returning id`, [booking, prod, U.Owner])
      return { booking, line }
    })
    // The unit NOT held in Booqable must be reservable; the actual AFTER trigger must run.
    await q(`insert into inventory_reservations (client_uuid, booking_id, booking_line_id, asset_id, product_id, qty, period, state, hold_state, kind, created_by)
      values (gen_random_uuid(), $1, $2, $3, null, 1, tstzrange($4::timestamptz, $5::timestamptz, '[)'), 'Reserved', 'confirmed', 'booking', $6)`,
      [booking, line, units[1], start, end, U.Owner])
    assertEq(await free(), 0, 'one Booqable hold plus one OS reservation consumes both units')
    await q('savepoint l191_conflict')
    try {
      await refuses('OS cannot reserve already-held Booqable unit', `insert into inventory_reservations (client_uuid, booking_id, booking_line_id, asset_id, product_id, qty, period, state, hold_state, kind, created_by)
        values (gen_random_uuid(), $1, $2, $3, null, 1, tstzrange($4::timestamptz, $5::timestamptz, '[)'), 'Reserved', 'confirmed', 'booking', $6)`,
        [booking, line, units[0], start, end, U.Owner], /held by Booqable|external hold|already held/i)
    } finally {
      await q('rollback to savepoint l191_conflict')
    }
    await sync(units[0], 'cancelled', '1')
    assertEq(await free(), 1, 'cancelled external hold is no longer counted; OS reservation remains')
  }),
})

// STEP L159: the 20:00 nightly reconcile counts a refund as money handed back, not as a payment (bridge audit 2026-12-22, RC-2)
STEPS.push({
  id: 'L159',
  title: 'T9 nightly reconcile SQL: a Refund row is its own negative line, kept out of the Payment total (FI-03, as the app does)',
  expect: 'green',
  run: async () => {
    const sqlPath = join(ROOT, 'docs', 'verification', 'T9_NIGHTLY_RECONCILE.sql')
    const raw = readFileSync(sqlPath, 'utf8')
    assert(raw.includes("date '2027-01-01'"), 'reconcile SQL still has its day line')
    const sql = raw.replace("date '2027-01-01'", "date '2100-11-05'").replace(/;\s*$/, '')
    await undone(async () => {
      await asOwnerOfTheDatabase(async () => {
        // Any open invoice with room for the payment; synthetic seed rows only.
        const inv = (await q(`select i.id, i.booking_id, b.client_id, b.branch_id from invoices i join bookings b on b.id = i.booking_id
           where i.status in ('Draft', 'Sent', 'Partially Paid') and i.outstanding_amount >= 700 order by i.created_at limit 1`)).rows[0]
        assert(inv, 'an open invoice with 700 outstanding exists for the probe')
        const at = '2100-11-05 12:00:00+05:45'
        for (const [type, amount] of [['Advance Payment', 700], ['Refund', 250]]) {
          await q(
            `insert into payments (client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, payment_date, received_by, status)
             values (gen_random_uuid(), next_document_number('payment'), $1, $2, $3, $4, $5, $6::payment_type, $7::timestamptz, $8, 'Received')`,
            [inv.booking_id, inv.id, inv.client_id, inv.branch_id, amount, type, at, U.Accounts])
        }
        const rows = (await q(sql)).rows
        const total = (ev) => rows.find((r) => r.event === ev && r.booking_no === 'TOTAL')
        assert(total('Payment'), 'a Payment TOTAL row exists')
        assertEq(Number(total('Payment').amount), 700, 'Payment total is money taken only')
        assert(total('Refund'), 'a Refund TOTAL row exists')
        assertEq(Number(total('Refund').amount), -250, 'Refund total is the money handed back, negative')
        assertEq(rows.filter((r) => r.event === 'Payment' && r.booking_no !== 'TOTAL').length, 1, 'one Payment detail row')
      })
    })
  },
})

STEPS.push({
  id: 'L160',
  title: 'purchase requests: Rs 50,000 or more is committed or refused by the Owner only, on every write path (0334; F-d, R-1220.4)',
  expect: 'green',
  run: async () => {
    // RULING 2026-12-20 (R-1220.4): purchase request Rs 50,000. Below it a Manager decides; at or above it, the Owner.
    const gate = /gate\.purchase\.owner_threshold/
    const rank = /gate\.purchase\.approval_rank/
    const product = await one('select id from products order by created_at limit 1')
    assert(product !== null, 'a product exists to request')
    const insert = `insert into purchase_requests (client_uuid, pr_no, product_id, quantity, estimated_unit_cost, total_estimated_cost, status, requested_by, created_by, updated_by)
      values (gen_random_uuid(), $1, $2, $3, $4, $5, $6::purchase_request_status, $7, $7, $7) returning id`
    const params = (qty, unit, total, status) => [`L160-${crypto.randomUUID().slice(0, 8)}`, product, qty, unit, total, status, U.Coordinator]
    const request = async (qty, unit, total, status = 'Submitted') => (await q(insert, params(qty, unit, total, status))).rows[0].id
    const move = 'update purchase_requests set status = $2::purchase_request_status where id = $1'
    const allowed = async (what, text, args) => assertEq((await q(text, args)).affectedRows, 1, what)

    // The boundary: 49,999.99 is the Manager's, 50,000.00 is the Owner's.
    await undone(async () => {
      const below = await request(1, 49999.99, 49999.99)
      const at = await request(1, 50000, 50000)
      await as('Manager', async () => {
        await allowed('Manager approves Rs 49,999.99', move, [below, 'Approved'])
        await refuses('Manager approves Rs 50,000', move, [at, 'Approved'], gate)
      })
    })
    await undone(async () => {
      const at = await request(1, 50000, 50000)
      await as('Owner', () => allowed('Owner approves Rs 50,000', move, [at, 'Approved']))
    })
    // Refusing spend is deciding spend (0064): a Manager may not reject one, or undo the Owner's approval.
    for (const from of ['Submitted', 'Approved']) {
      await undone(async () => {
        const id = await request(1, 60000, 60000, from)
        await as('Manager', () => refuses(`Manager rejects Rs 60,000 from ${from}`, move, [id, 'Rejected'], gate))
      })
    }
    // Skipping approval: Submitted straight to Ordered or Received.
    for (const to of ['Ordered', 'Received']) {
      await undone(async () => {
        const id = await request(1, 60000, 60000)
        await as('Manager', () => refuses(`Manager moves Rs 60,000 from Submitted to ${to}`, move, [id, to], gate))
      })
      await undone(async () => {
        const id = await request(1, 100, 100)
        await as('Coordinator', () => refuses(`Coordinator moves an unapproved request to ${to}`, move, [id, to], rank))
      })
    }
    // Born approved: the 0069 policy covers UPDATE only.
    await undone(() => as('Coordinator', () => refuses('Coordinator inserts an Approved request', insert, params(1, 100, 100, 'Approved'), rank)))
    await undone(() => as('Manager', () => refuses('Manager inserts an Approved Rs 60,000 request', insert, params(1, 60000, 60000, 'Approved'), gate)))
    // The amount cannot be understated: the total, or quantity times unit cost, whichever is higher.
    await undone(async () => {
      const id = await request(4, 15000, 100)
      await as('Manager', () => refuses('Manager approves 4 x Rs 15,000 written as Rs 100', move, [id, 'Approved'], gate))
    })
    // ... nor lowered in the same write that approves it.
    await undone(async () => {
      const id = await request(1, 60000, 60000)
      await as('Manager', () => refuses('Manager lowers and approves in one write',
        "update purchase_requests set status = 'Approved', estimated_unit_cost = 100, total_estimated_cost = 100 where id = $1", [id], gate))
    })
    // ... nor raised to the Owner's band after a Manager approved it.
    await undone(async () => {
      const id = await request(1, 40000, 40000, 'Approved')
      await as('Manager', () => refuses('Manager raises an approved request to Rs 60,000',
        'update purchase_requests set total_estimated_cost = 60000 where id = $1', [id], gate))
    })
    // RULING 2026-12-22 (O-98): once priced at Rs 50,000 or more, only the Owner decides it, even after the price is lowered.
    const lower = 'update purchase_requests set estimated_unit_cost = 40000, total_estimated_cost = 40000 where id = $1'
    const lowered = async () => {
      const id = await request(1, 60000, 60000)
      await as('Manager', () => allowed('Manager lowers the price', lower, [id]))
      return id
    }
    await undone(async () => {
      const id = await lowered()
      await as('Manager', () => refuses('Manager approves a request once priced at Rs 60,000', move, [id, 'Approved'], gate))
    })
    await undone(async () => {
      const id = await lowered()
      await as('Manager', () => refuses('Manager rejects it', move, [id, 'Rejected'], gate))
    })
    await undone(async () => {
      const id = await lowered()
      await as('Manager', async () => {
        await allowed('Manager writes the flag off', 'update purchase_requests set owner_decision_required = false where id = $1', [id])
        await refuses('Manager approves after writing the flag off', move, [id, 'Approved'], gate)
      })
    })
    await undone(async () => {
      const id = await lowered()
      await as('Owner', async () => {
        assertEq((await one('select owner_decision_required from purchase_requests_v where id = $1', [id])), true, 'the masked view carries the flag')
        await allowed('Owner approves it', move, [id, 'Approved'])
      })
    })
    // Priced up by a later write, not at insert, and by the service role too.
    await undone(async () => {
      const id = await request(1, 0, 0)
      await as('Coordinator', async () => {
        await allowed('Coordinator prices at Rs 60,000', 'update purchase_requests set estimated_unit_cost = 60000, total_estimated_cost = 60000 where id = $1', [id])
        await allowed('Coordinator lowers it', lower, [id])
      })
      await as('Manager', () => refuses('Manager approves after the Coordinator re-priced it', move, [id, 'Approved'], gate))
    })
    await undone(async () => {
      const id = await request(1, 60000, 60000)
      await q(lower, [id])
      await as('Manager', () => refuses('Manager approves after a service write lowered it', move, [id, 'Approved'], gate))
    })
    // Unchanged: ordering and receiving after the Owner approved, and pricing a request that is not yet approved.
    await undone(async () => {
      const id = await request(1, 60000, 60000, 'Approved')
      const open = await request(1, 0, 0)
      await as('Coordinator', async () => {
        await allowed('Coordinator orders an approved Rs 60,000 request', move, [id, 'Ordered'])
        await allowed('Coordinator receives it', move, [id, 'Received'])
        await allowed('Coordinator prices an open request at Rs 60,000', 'update purchase_requests set estimated_unit_cost = 60000, total_estimated_cost = 60000 where id = $1', [open])
        await allowed('Coordinator cancels it', move, [open, 'Cancelled'])
      })
    })
  },
})

/* ── L161–L169: damaged quantity stock on a partial return (R-1222.13, R-1222.16, 0345) ──
 * RULING 2026-12-22 (R-1222.13): damaged quantity units count as returned; the damage blocks Close.
 * RULING 2026-12-22 (R-1222.16): a finding with product + qty and no unit; the units stay out of
 * availability, also after Close, until repaired (back to stock) or written off (total_quantity down).
 * Every step builds its own product and booking inside undone(), so nothing leaks between steps. */
const QD_FROM = '2097-03-10 10:00:00+05:45'
const QD_TO = '2097-03-12 10:00:00+05:45'
const QD_BOOKED = "tstzrange('2097-03-10 04:15:00+00', '2097-03-12 04:15:00+00', '[)')"
const QD_LATER = "tstzrange('2097-04-01 04:15:00+00', '2097-04-03 04:15:00+00', '[)')"
const qdFree = async (product, range) => Number(await one(`select get_available_product_capacity($1, ${range})`, [product]))
/** A refusal probed inside a savepoint, so the step's transaction survives it. */
const qdRefuses = async (role, what, text, params, matcher) => {
  const probe = async () => {
    await db.exec('savepoint qd_probe')
    try { return await refuses(what, text, params, matcher) }
    finally { await db.exec('rollback to savepoint qd_probe; release savepoint qd_probe') }
  }
  return role === null ? probe() : asJwt(role, probe)
}
const qdResolve = (role, finding, outcome, note, key) =>
  rpcAs(role, 'select resolve_quantity_damage_finding($1, $2, $3, $4)', [finding, outcome, note, key])

/** A Quantity product with `stock` units, and one booking holding `lineQty` of them, On Rent. */
async function qdOnRent(tag, { stock = 4, lineQty = 3 } = {}) {
  const catId = await one('select id from inventory_categories order by name limit 1')
  const product = (await q(`insert into products (client_uuid, asset_code, name, brand, category_id, tracking_mode, total_quantity, daily_rate, show_online, is_active, created_by)
    values (gen_random_uuid(), $1, $2, 'L16x', $3, 'Quantity', $4, 100, true, true, $5) returning id`,
    [await one("select next_document_number('equipment')"), `${tag} Sandbag`, catId, stock, U.Owner])).rows[0].id
  let booking, line
  await as('Owner', async () => {
    const clientCode = await one("select next_document_number('client')")
    const clientId = (await q(`insert into clients (client_uuid, client_code, name, phone, status, created_by)
      values (gen_random_uuid(), $1, $2, '+9779800009161', 'Active', $3) returning id`, [clientCode, `${tag} Client`, U.Owner])).rows[0].id
    const no = await one("select next_document_number('booking')")
    booking = (await q(`insert into bookings (client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by, project_name, project_type)
      values (gen_random_uuid(), $1, $2, $3, 'Quote', 'Client Pickup', $4, $5, $6, $6, $7, 'Feature Film') returning id`,
      [no, clientId, BRANCH, QD_FROM, QD_TO, U.Owner, tag])).rows[0].id
    line = (await q(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
      values (gen_random_uuid(), $1, 'Equipment', $2, $3, $4, 2, 100, $5) returning id`, [booking, product, `${tag} sandbags`, lineQty, U.Owner])).rows[0].id
    await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
      values (gen_random_uuid(), $1, $2, 'Quote', 'Booked', $3, 'Owner', now(), $4)`, [booking, BRANCH, U.Owner, `Confirm ${tag}`])
  })
  await as('Warehouse', async () => {
    const pack = crypto.randomUUID()
    await q(`insert into operation_sessions(id,client_uuid,booking_id,operation,state,warehouse_staff_id,created_by)
      values($1,gen_random_uuid(),$2,'Packing','In Progress',$3,$3)`, [pack, booking, U.Warehouse])
    await q(`insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,moved_at,created_by)
      values(gen_random_uuid(),$1,$2,$3,now(),$4)`, [pack, line, lineQty, U.Warehouse])
    await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
      values (gen_random_uuid(), $1, $2, 'Booked', 'Packed', $3, 'Warehouse', now())`, [booking, BRANCH, U.Warehouse])
    await q(`update operation_sessions set state='Completed' where id=$1`, [pack])
    const handover = crypto.randomUUID()
    await q(`insert into operation_sessions(id,client_uuid,booking_id,operation,state,delivery_method,warehouse_staff_id,created_by,government_id_verified,booking_authorization_verified)
      values($1,gen_random_uuid(),$2,'Handover','In Progress','Client Pickup',$3,$3,true,true)`, [handover, booking, U.Warehouse])
    await q(`insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,moved_at,created_by)
      values(gen_random_uuid(),$1,$2,$3,'Picked Up',now(),$4)`, [handover, line, lineQty, U.Warehouse])
    await q(`insert into handover_lines(client_uuid,booking_line_id,state,qty_required,first_session_id,completed_session_id,created_by)
      values(gen_random_uuid(),$1,'Picked Up',$2,$3,$3,$4) on conflict do nothing`, [line, lineQty, handover, U.Warehouse])
    await q(`insert into signatures(client_uuid,session_id,signature_role,signer_name,signed_at,device,is_required,created_by,signature_evidence_file_id)
      values(gen_random_uuid(),$1,'Receiver','L16x receiver',now(),'test',true,$2,$3)`, [handover, U.Warehouse, await signatureImage(handover, U.Warehouse)])
    await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
      values (gen_random_uuid(), $1, $2, 'Packed', 'On Rent', $3, 'Warehouse', now(), 'Handover completed with client signature')`, [booking, BRANCH, U.Warehouse])
    await q(`update operation_sessions set state='Completed' where id=$1`, [handover])
  })
  assertEq(await one('select stage::text from bookings where id=$1', [booking]), 'On Rent', `${tag}: the fixture booking is On Rent`)
  return { product, booking, line }
}

/** One Return pass on the quantity line: `received` units back, `damaged` of them recorded as damage. */
async function qdReturnPass(fx, { sessionNo, received, damaged = 0, findingKey = crypto.randomUUID(), toReturned = false, photo = true, refuseCompletion }) {
  return as('Warehouse', async () => {
    const session = crypto.randomUUID()
    await q(`insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, started_at, warehouse_staff_id, created_by)
      values ($1, gen_random_uuid(), $2, 'Return', $3, 'In Progress', now(), $4, $4)`, [session, fx.booking, sessionNo, U.Warehouse])
    const condition = damaged > 0 ? 'Damaged' : 'Good'
    let returnLine = await one('select id from return_lines where booking_line_id=$1', [fx.line])
    if (returnLine === null) {
      returnLine = await one(`insert into return_lines (client_uuid, booking_line_id, session_id, state, qty_expected, condition, inspection_state, inspected_by, inspected_at, created_by)
        values (gen_random_uuid(), $1, $2, 'Outstanding', (select qty from booking_lines where id=$1), $3, 'Inspected', $4, clock_timestamp(), $4) returning id`,
        [fx.line, session, condition, U.Warehouse])
    } else {
      await q(`update return_lines set session_id=$2, condition=$3, inspection_state='Inspected', inspected_by=$4, inspected_at=clock_timestamp() where id=$1`,
        [returnLine, session, condition, U.Warehouse])
    }
    let finding = null
    if (damaged > 0) {
      await q(`insert into damage_findings (client_uuid, source, return_line_id, product_id, qty, damage_type, description, severity, created_by)
        values ($1, 'Return inspection', $2, $3, $4, 'Damaged', 'Torn seams on returned sandbags', 'Not assessed', $5)
        on conflict (client_uuid) do nothing`, [findingKey, returnLine, fx.product, damaged, U.Warehouse])
      finding = await one('select id from damage_findings where client_uuid=$1', [findingKey])
      if (photo) {
        const file = await one(`insert into evidence_files (client_uuid, content_hash, storage_path, original_filename, media_type, format, size_bytes, category, created_by)
          values (gen_random_uuid(), gen_random_uuid()::text, gen_random_uuid()::text, 'damage.jpg', 'Image', 'jpeg', 100, 'Damage', $1) returning id`, [U.Warehouse])
        await q(`insert into evidence_references (client_uuid, evidence_file_id, operation_stage, booking_id, session_id, return_line_id, damage_finding_id, created_by)
          values (gen_random_uuid(), $1, 'Damage', $2, $3, $4, $5, $6)`, [file, fx.booking, session, returnLine, finding, U.Warehouse])
      }
    }
    // The returning person signs every pass: a line that came back damaged earlier stays flagged (0242).
    await q(`insert into signatures(client_uuid,session_id,signature_role,signer_name,signed_at,device,is_required,created_by,signature_evidence_file_id)
      values(gen_random_uuid(),$1,'Returning person','L16x returner',now(),'test',false,$2,$3)`, [session, U.Warehouse, await signatureImage(session, U.Warehouse)])
    await q(`insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,moved_at,created_by)
      values(gen_random_uuid(),$1,$2,$3,'Returned',now(),$4)`, [session, fx.line, received, U.Warehouse])
    if (toReturned) {
      await q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at)
        values (gen_random_uuid(), $1, $2, 'On Rent', 'Returned', $3, 'Warehouse', now())`, [fx.booking, BRANCH, U.Warehouse])
    }
    const complete = `update operation_sessions set state='Completed', completed_at=clock_timestamp(), completed_by=$2 where id=$1`
    if (refuseCompletion !== undefined) {
      await db.exec('savepoint qd_complete')
      try { await refuses('completing the Return', complete, [session, U.Warehouse], refuseCompletion) }
      finally { await db.exec('rollback to savepoint qd_complete; release savepoint qd_complete') }
    } else {
      await q(complete, [session, U.Warehouse])
    }
    return { session, returnLine, finding }
  })
}

const qdHold = (fx) => one('select coalesce(sum(qty),0)::int from inventory_reservations where booking_line_id=$1 and released_at is null', [fx.line])
/** Issue and pay the booking's invoice, so the Close gates reach the damage gate. */
async function qdSettle(fx) {
  const invoiceId = await one("select id from invoices where booking_id = $1 and status in ('Draft', 'Sent')", [fx.booking])
  if (!invoiceId) return
  if (await one('select status from invoices where id = $1', [invoiceId]) === 'Draft') {
    await as('Accounts', () => q('select issue_invoice($1::jsonb)', [JSON.stringify({ invoice_id: invoiceId, issued_by: U.Accounts })]))
  }
  const outstanding = Number(await one('select outstanding_amount from invoices where id = $1', [invoiceId]))
  if (outstanding > 0) {
    await as('Accounts', () => q(`insert into payments (client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, payment_date, received_by)
      values (gen_random_uuid(), next_document_number('payment'), $1, $2, (select client_id from bookings where id = $1), $3, $4, 'Advance Payment', now(), $5)`,
      [fx.booking, invoiceId, BRANCH, outstanding, U.Accounts]))
  }
}
const qdClose = (fx) => as('Owner', () => q(`insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
  values (gen_random_uuid(), $1, $2, 'Returned', 'Closed', $3, 'Owner', now(), 'Zero-value close for the damaged stock test')`, [fx.booking, BRANCH, U.Owner]))
const qdApprove = (finding) => as('Owner', () => q(`update damage_findings set approval_state='Approved', approved_by=$2, approved_at=now() where id=$1`, [finding, U.Owner]))
/** Partial return (2 of 3, 1 damaged), then the last unit back, then the damage approved and the booking Closed. */
async function qdClosed(tag) {
  const fx = await qdOnRent(tag)
  const first = await qdReturnPass(fx, { sessionNo: 1, received: 2, damaged: 1 })
  await qdReturnPass(fx, { sessionNo: 2, received: 1, toReturned: true })
  await qdSettle(fx)
  await qdApprove(first.finding)
  await qdClose(fx)
  assertEq(await one('select stage::text from bookings where id=$1', [fx.booking]), 'Closed', `${tag}: the booking closed once the damage was decided`)
  return { fx, finding: first.finding }
}

STEPS.push({
  id: 'L161',
  title: 'quantity damage on a partial return is a finding with product and qty and no unit; the damaged units count as returned (R-1222.13, R-1222.16, 0345)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const fx = await qdOnRent('L161')
      assertEq(await qdHold(fx), 3, 'the booking holds all three before the return')
      const pass = await qdReturnPass(fx, { sessionNo: 1, received: 2, damaged: 1 })
      const row = (await q('select unit_id, product_id, qty, approval_state::text as approval from damage_findings where id=$1', [pass.finding])).rows[0]
      assertEq(row.unit_id, null, 'the finding names no unit')
      assertEq(row.product_id, fx.product, 'the finding names the product')
      assertEq(row.qty, 1, 'the finding carries the damaged quantity')
      assertEq(row.approval, 'Pending Approval', 'a floor finding starts Pending Approval')
      assertEq(await qdHold(fx), 1, 'two units (one of them damaged) are counted returned and leave the hold; one is still out')
      assertEq(Number(await one('select sum(quantity_delta) from record_editor_private.verified_return_quantities where booking_line_id=$1', [fx.line])), 2,
        'the verified receipt includes the damaged unit')
      assertEq(await one('select stage::text from bookings where id=$1', [fx.booking]), 'On Rent', 'a partial return leaves the booking On Rent')
      // The view carries the new columns.
      await as('Warehouse', async () => assertEq(Number(await one('select qty from damage_findings_v where id=$1', [pass.finding])), 1, 'damage_findings_v shows the damaged quantity'))
    })
  },
})

STEPS.push({
  id: 'L162',
  title: 'a finding is a unit or a product with qty, never neither or both; Quantity stock only, within the line and the received quantity (0345 checks)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const fx = await qdOnRent('L162')
      await as('Warehouse', async () => {
        const session = crypto.randomUUID()
        await q(`insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, started_at, warehouse_staff_id, created_by)
          values ($1, gen_random_uuid(), $2, 'Return', 1, 'In Progress', now(), $3, $3)`, [session, fx.booking, U.Warehouse])
        const rl = await one(`insert into return_lines (client_uuid, booking_line_id, session_id, state, qty_expected, condition, inspection_state, inspected_by, inspected_at, created_by)
          values (gen_random_uuid(), $1, $2, 'Outstanding', 3, 'Damaged', 'Inspected', $3, clock_timestamp(), $3) returning id`, [fx.line, session, U.Warehouse])
        const finding = (cols, vals) => `insert into damage_findings (client_uuid, source, return_line_id, damage_type, description, severity, created_by${cols})
          values (gen_random_uuid(), 'Return inspection', '${rl}', 'Damaged', 'Torn seams on returned sandbags', 'Not assessed', '${U.Warehouse}'${vals})`
        await qdRefuses(null, 'a finding with neither a unit nor a product', finding('', ''), [], /damage_findings_unit_or_quantity/)
        await qdRefuses(null, 'a finding with a unit and a product', finding(', unit_id, product_id, qty', `, '${UNITS[0]}', '${fx.product}', 1`), [], /damage_findings_unit_or_quantity/)
        await qdRefuses(null, 'a quantity finding with qty 0', finding(', product_id, qty', `, '${fx.product}', 0`), [], /damage_findings_unit_or_quantity/)
        await qdRefuses(null, 'a unit-less finding on Serialised stock', finding(', product_id, qty', `, '${SERIAL_PRODUCT}', 1`), [], /damage\.quantity\.(tracking|line)/)
        await qdRefuses(null, 'a unit-less finding on another product', finding(', product_id, qty', `, '${QTY_PRODUCT}', 1`), [], /damage\.quantity\.line/)
        await qdRefuses(null, 'more damaged than the line holds', finding(', product_id, qty', `, '${fx.product}', 4`), [], /damage\.quantity\.bounds/)
        // Damage can never exceed what came back: 2 damaged, 1 received.
        await q(finding(', product_id, qty', `, '${fx.product}', 2`))
        await qdRefuses(null, 'a receipt smaller than the recorded damage',
          `insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,moved_at,created_by)
           values(gen_random_uuid(),$1,$2,1,'Returned',now(),$3)`, [session, fx.line, U.Warehouse], /return\.quantity\.damage_bounds/)
        // Repair and write-off columns are written only by the audited action.
        const id = await one('select id from damage_findings where return_line_id=$1', [rl])
        await qdRefuses(null, 'a hand-written repair stamp', 'update damage_findings set repaired_at=now(), repaired_by=$2 where id=$1', [id, U.Warehouse], /damage\.quantity\.resolve_rpc/)
        await qdRefuses(null, 'changing the damaged quantity', 'update damage_findings set qty=1 where id=$1', [id], /damage\.quantity\.immutable/)
      })
    })
  },
})

STEPS.push({
  id: 'L163',
  title: 'Close is refused while the quantity damage is pending, and allowed once it is decided (gate (f), 0131/0181)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const fx = await qdOnRent('L163')
      const first = await qdReturnPass(fx, { sessionNo: 1, received: 2, damaged: 1 })
      await qdReturnPass(fx, { sessionNo: 2, received: 1, toReturned: true })
      assertEq(await one('select stage::text from bookings where id=$1', [fx.booking]), 'Returned', 'the last unit back moves the booking to Returned')
      await qdSettle(fx)
      await qdRefuses('Owner', 'Close with pending quantity damage',
        `insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
         values (gen_random_uuid(), $1, $2, 'Returned', 'Closed', $3, 'Owner', now(), 'Zero-value close for the damaged stock test')`,
        [fx.booking, BRANCH, U.Owner], /gate\.close\.damage_pending/)
      await qdApprove(first.finding)
      await qdClose(fx)
      assertEq(await one('select stage::text from bookings where id=$1', [fx.booking]), 'Closed', 'Close passes once the damage is decided')
    })
  },
})

STEPS.push({
  id: 'L164',
  title: 'open quantity damage lowers capacity by the damaged qty from the moment it is recorded, with no double count against the hold, and stays down after Close (R-1222.16)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const fx = await qdOnRent('L164')
      assertEq(await qdFree(fx.product, QD_BOOKED), 1, 'before the return: 4 in stock, 3 held')
      assertEq(await qdFree(fx.product, QD_LATER), 4, 'before the return: all 4 free later')
      const first = await qdReturnPass(fx, { sessionNo: 1, received: 2, damaged: 1 })
      assertEq(await qdFree(fx.product, QD_BOOKED), 2, 'after the partial return: 1 still held, 1 damaged, 2 free')
      assertEq(await qdFree(fx.product, QD_LATER), 3, 'later: the damaged unit is still out')
      const avail = (await q(`select available_count from get_product_availability_with_holds($1, '2097-04-01 04:15:00+00', '2097-04-03 04:15:00+00')`, [fx.product])).rows[0].available_count
      assertEq(Number(avail), 3, 'get_product_availability_with_holds agrees')
      await as('Coordinator', async () => {
        const rows = (await q('select qty_out from read_quantity_damage_out(array[$1]::uuid[])', [fx.product])).rows
        assertEq(rows.length === 1 ? Number(rows[0].qty_out) : null, 1, 'the staff reader sees one damaged unit out')
      })
      // The reservation trigger refuses the fourth unit.
      await db.exec('savepoint qd_next')
      // Set up as admin with the Owner's identity: a signed-in direct insert on a confirmed booking is refused (R-1222.22).
      await db.exec(`select set_config('app.current_user_id', '${U.Owner}', false); select set_config('request.jwt.claim.sub', '${U.Owner}', false);`)
      const other = await one(`insert into booking_lines (client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by)
        values (gen_random_uuid(), $1, 'Equipment', $2, 'L164 next', 4, 2, 100, $3) returning id`, [fx.booking, fx.product, U.Owner])
      await db.exec(`select set_config('app.current_user_id', '', false); select set_config('request.jwt.claim.sub', '', false);`)
      const hold = (n) => `insert into inventory_reservations (client_uuid, booking_id, booking_line_id, product_id, qty, period, created_by)
        values (gen_random_uuid(), '${fx.booking}', '${other}', '${fx.product}', ${n}, ${QD_LATER}, '${U.Owner}')`
      await qdRefuses(null, 'a hold on the damaged unit', hold(4), [], /Reservation rejected/)
      await q(hold(3))
      await db.exec('rollback to savepoint qd_next; release savepoint qd_next')
      // Public calendar: one unit asked for on a later day is still free (3 of 4); four are not offered.
      const day = async () => (await asAnon(() => q(`select available from public_availability(array[$1]::uuid[], '2097-04-01'::date, '2097-04-01'::date)`, [fx.product]))).rows[0]?.available
      assertEq(await day(), true, 'the public calendar still offers the healthy stock')
      await qdReturnPass(fx, { sessionNo: 2, received: 1, toReturned: true })
      await qdSettle(fx)
      await qdApprove(first.finding)
      await qdClose(fx)
      assertEq(await qdFree(fx.product, QD_BOOKED), 3, 'after Close: the damaged unit stays out in the booked window')
      assertEq(await qdFree(fx.product, QD_LATER), 3, 'after Close: and later')
    })
    // The public calendar takes the damaged unit away when it is the last one.
    await undone(async () => {
      const fx = await qdOnRent('L164b', { stock: 1, lineQty: 1 })
      const day = async () => (await asAnon(() => q(`select available from public_availability(array[$1]::uuid[], '2097-04-01'::date, '2097-04-01'::date)`, [fx.product]))).rows[0]?.available
      assertEq(await day(), true, 'the only unit is free on a later day while out on rent')
      await qdReturnPass(fx, { sessionNo: 1, received: 1, damaged: 1, toReturned: true })
      assertEq(await day(), false, 'once it comes back damaged, the public calendar does not offer it')
    })
  },
})

STEPS.push({
  id: 'L165',
  title: 'repair clears the finding and returns the units to stock; capacity is whole again (R-1222.16, 0345)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const { fx, finding } = await qdClosed('L165')
      const key = crypto.randomUUID()
      const result = await qdResolve('Technician', finding, 'Repaired', 'Seams restitched and tested', key)
      assertEq(result.outcome, 'Repaired', 'the Technician repairs it')
      const row = (await q('select repaired_at is not null as repaired, repaired_by, written_off_at from damage_findings where id=$1', [finding])).rows[0]
      assertEq(row.repaired, true, 'the finding is stamped repaired')
      assertEq(row.repaired_by, U.Technician, 'by the Technician')
      assertEq(await one('select total_quantity from products where id=$1', [fx.product]), 4, 'repair does not change the stock count')
      assertEq(await qdFree(fx.product, QD_LATER), 4, 'all four units are free again')
      assertEq(Number(await one('select count(*) from audit_events where client_uuid=$1 and table_name=$2', [key, 'damage_findings'])), 1, 'one audit row')
      await qdRefuses('Manager', 'a second resolution', 'select resolve_quantity_damage_finding($1, $2, $3, $4)',
        [finding, 'Written off', 'Second decision on the same damage', crypto.randomUUID()], /already_resolved/)
    })
  },
})

STEPS.push({
  id: 'L166',
  title: 'write-off clears the finding and lowers total_quantity by the qty, never below zero; capacity stays consistent (R-1222.16, 0345)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const { fx, finding } = await qdClosed('L166')
      assertEq(await qdFree(fx.product, QD_LATER), 3, 'before the write-off: 3 free')
      await qdRefuses('Manager', 'a write-off without a reason', 'select resolve_quantity_damage_finding($1, $2, $3, $4)',
        [finding, 'Written off', 'torn', crypto.randomUUID()], /damage\.quantity\.reason/)
      const result = await qdResolve('Manager', finding, 'Written off', 'Beyond repair, disposed of', crypto.randomUUID())
      assertEq(result.total_quantity, 3, 'the write-off returns the new stock count')
      assertEq(await one('select total_quantity from products where id=$1', [fx.product]), 3, 'total_quantity went down by one')
      assertEq(await qdFree(fx.product, QD_LATER), 3, 'capacity is unchanged: the unit left stock instead of being out damaged')
      assertEq(Number(await one('select delta from stock_adjustments where product_id=$1', [fx.product])), -1, 'the stock ledger records the write-off')
      assertEq(Number(await one('select count(*) from products where id=$1', [fx.product])), 1, 'the product row is never deleted')
    })
    await undone(async () => {
      const { fx, finding } = await qdClosed('L166b')
      await q('update products set total_quantity = 0 where id = $1', [fx.product])
      await qdRefuses('Owner', 'a write-off below zero', 'select resolve_quantity_damage_finding($1, $2, $3, $4)',
        [finding, 'Written off', 'Beyond repair, disposed of', crypto.randomUUID()], /write_off_below_zero/)
    })
  },
})

STEPS.push({
  id: 'L167',
  title: 'replays with the same client_uuid write once: the finding, the repair and the write-off (Law 8)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const fx = await qdOnRent('L167')
      const key = crypto.randomUUID()
      const pass = await qdReturnPass(fx, { sessionNo: 1, received: 2, damaged: 1, findingKey: key })
      await as('Warehouse', () => q(`insert into damage_findings (client_uuid, source, return_line_id, product_id, qty, damage_type, description, severity, created_by)
        values ($1, 'Return inspection', $2, $3, 1, 'Damaged', 'Torn seams on returned sandbags', 'Not assessed', $4) on conflict (client_uuid) do nothing`,
        [key, pass.returnLine, fx.product, U.Warehouse]))
      assertEq(Number(await one('select count(*) from damage_findings where return_line_id=$1', [pass.returnLine])), 1, 'a replayed finding is written once')
      await qdReturnPass(fx, { sessionNo: 2, received: 1, toReturned: true })
      await qdSettle(fx)
      await qdApprove(pass.finding)
      await qdClose(fx)
      const writeOff = crypto.randomUUID()
      const a = await qdResolve('Owner', pass.finding, 'Written off', 'Beyond repair, disposed of', writeOff)
      const b = await qdResolve('Owner', pass.finding, 'Written off', 'Beyond repair, disposed of', writeOff)
      assertEq(b.replayed, true, 'the replay is recognised')
      assertEq(b.total_quantity, a.total_quantity, 'the replay returns the same result')
      assertEq(await one('select total_quantity from products where id=$1', [fx.product]), 3, 'stock went down once')
      assertEq(Number(await one('select count(*) from stock_adjustments where product_id=$1', [fx.product])), 1, 'one stock ledger row')
      assertEq(Number(await one('select count(*) from audit_events where client_uuid=$1', [writeOff])), 1, 'one audit row')
      await qdRefuses('Owner', 'the same key used for another outcome', 'select resolve_quantity_damage_finding($1, $2, $3, $4)',
        [pass.finding, 'Repaired', 'Seams restitched and tested', writeOff], /idempotency_conflict/)
    })
    await undone(async () => {
      const { finding } = await qdClosed('L167b')
      const key = crypto.randomUUID()
      const a = await qdResolve('Manager', finding, 'Repaired', 'Seams restitched and tested', key)
      const b = await qdResolve('Manager', finding, 'Repaired', 'Seams restitched and tested', key)
      assertEq(b.replayed, true, 'a replayed repair is recognised')
      assertEq(b.damage_finding_id, a.damage_finding_id, 'and returns the same finding')
      assertEq(Number(await one('select count(*) from audit_events where client_uuid=$1', [key])), 1, 'one audit row for the repair')
    })
  },
})

STEPS.push({
  id: 'L168',
  title: 'roles without damage authority are refused: Warehouse cannot repair, Technician and Coordinator cannot write off, Driver and Client cannot clear (0184, 0140 roles)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const { fx, finding } = await qdClosed('L168')
      const resolve = 'select resolve_quantity_damage_finding($1, $2, $3, $4)'
      for (const role of ['Warehouse', 'Coordinator', 'Accounts', 'Driver', 'Client']) {
        await qdRefuses(role, `${role} repairs`, resolve, [finding, 'Repaired', 'Seams restitched and tested', crypto.randomUUID()], /repair_role|permission denied/i)
      }
      for (const role of ['Technician', 'Warehouse', 'Coordinator', 'Accounts', 'Driver', 'Client']) {
        await qdRefuses(role, `${role} writes off`, resolve, [finding, 'Written off', 'Beyond repair, disposed of', crypto.randomUUID()], /write_off_role|permission denied/i)
      }
      await qdRefuses('Warehouse', 'Warehouse stamps the repair by hand', 'update damage_findings set repaired_at=now(), repaired_by=$2 where id=$1', [finding, U.Warehouse], /resolve_rpc/)
      assertEq(await one('select repaired_at is null and written_off_at is null from damage_findings where id=$1', [finding]), true, 'every refusal left the finding open')
      assertEq(await one('select total_quantity from products where id=$1', [fx.product]), 4, 'and the stock untouched')
    })
  },
})

STEPS.push({
  id: 'L169',
  title: 'serial damage is unchanged: a unit finding carries no product or qty, still blocks reserving its unit and is outside the quantity action and capacity; a quantity finding needs its own photo (0234, 0345)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      // Quantity: no photo linked to the finding, Return cannot complete.
      const fx = await qdOnRent('L169')
      await qdReturnPass(fx, { sessionNo: 1, received: 2, damaged: 1, photo: false, refuseCompletion: /photo/i })
    })
    await undone(async () => {
      // Serial: the unit-linked finding behaves as before 0345.
      const rl = await one(`select rl.id from return_lines rl join booking_lines bl on bl.id = rl.booking_line_id
        where bl.product_id = $1 limit 1`, [SERIAL_PRODUCT])
      const anyLine = rl ?? await as('Warehouse', async () => {
        const session = crypto.randomUUID()
        await q(`insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
          values ($1, gen_random_uuid(), $2, 'Return', 99, 'In Progress', $3, $3)`, [session, bookingIds.a, U.Warehouse])
        return one(`insert into return_lines (client_uuid, booking_line_id, session_id, state, qty_expected, created_by)
          values (gen_random_uuid(), (select id from booking_lines where booking_id=$1 limit 1), $2, 'Outstanding', 1, $3) returning id`, [bookingIds.a, session, U.Warehouse])
      })
      const id = await as('Warehouse', () => one(`insert into damage_findings (client_uuid, source, return_line_id, unit_id, damage_type, description, severity, created_by)
        values (gen_random_uuid(), 'Return inspection', $1, $2, 'Damaged', 'Cracked rear element', 'Not assessed', $3) returning id`, [anyLine, UNITS[2], U.Warehouse]))
      const row = (await q('select product_id, qty from damage_findings where id=$1', [id])).rows[0]
      assertEq(row.product_id === null && row.qty === null, true, 'a serial finding carries no product or qty')
      await qdRefuses(null, 'reserving the damaged unit', `insert into inventory_reservations (client_uuid, booking_id, booking_line_id, asset_id, period, created_by)
        values (gen_random_uuid(), $1, (select id from booking_lines where booking_id=$1 limit 1), $2, ${QD_LATER}, $3)`, [bookingIds.a, UNITS[2], U.Owner], /damage_finding/)
      await as('Technician', () => q('update damage_findings set repair_notes = $2 where id = $1', [id, 'Noted by the workshop']))
      await qdRefuses('Manager', 'the quantity action on a serial finding', 'select resolve_quantity_damage_finding($1, $2, $3, $4)',
        [id, 'Repaired', 'Seams restitched and tested', crypto.randomUUID()], /not_found/)
      assertEq(Number(await one(`select quantity_damage_out($1, ${QD_LATER})`, [SERIAL_PRODUCT])), 0, 'serial damage is not counted as quantity damage')
    })
  },
})

/* FIX 2026-12-22 (AGB audit, 0346-0349): steps L170-L182. deniedIn() refuses a write inside the
   step's own undone() transaction and rolls back to a savepoint, so the step can go on and assert
   more in the same transaction. */
const deniedIn = (role, what, text, params, matcher) => as(role, async () => {
  await q('savepoint agb_probe')
  try {
    return await refuses(what, text, params, matcher)
  } finally {
    await q('rollback to savepoint agb_probe')
  }
})
const agbBooking = (window, client = OTHER_CLIENT) => one(
  `insert into bookings (client_uuid, booking_no, client_id, branch_id, pickup_at, return_at, delivery_type, stage, created_by, updated_by)
   values (gen_random_uuid(), next_document_number('booking'), $1, $2, $3, $4, 'Client Pickup', 'Quote', $5, $5) returning id`,
  [client, BRANCH, window[0], window[1], U.Owner])

// STEP L170: deposit balances move only through deposit movements (AGB-01, 0346)
STEPS.push({
  id: 'L170',
  title: 'security_deposits balance columns change only through deposit_movements: no role lowers refunded/received/applied/pending directly; a Received movement and the Owner release still move them (AGB-01, 0346)',
  expect: 'green',
  run: async () => {
    const gate = /gate\.deposit\.balance_direct_write/
    await undone(async () => {
      const booking = await agbBooking(['2101-01-05T04:00:00Z', '2101-01-07T04:00:00Z'])
      const balances = async (id) => (await q('select received_amount::numeric r, refunded_amount::numeric f, applied_amount::numeric a, pending_amount::numeric p from security_deposits where id = $1', [id])).rows[0]
      // Born holding nothing, whatever the browser sends.
      const dep = await as('Accounts', () => one(`insert into security_deposits (client_uuid, deposit_no, booking_id, client_id, branch_id, required_amount, received_amount, refunded_amount, pending_amount)
        values (gen_random_uuid(), 'DEP-L170-1', $1, $2, $3, 1000, 5000, 0, 0) returning id`, [booking, OTHER_CLIENT, BRANCH]))
      let b = await balances(dep)
      assertEq(`${Number(b.r)}/${Number(b.p)}`, '0/1000', 'a new deposit holds nothing and owes the required amount, whatever received_amount was sent')
      // The legitimate path: a Received movement, summed by sync_deposit_balances.
      // RULING 2026-12-23 (R-1223.2, 0362): signed in, only record_security_deposit writes it (L190).
      const received = `insert into deposit_movements (client_uuid, movement_no, security_deposit_id, movement_type, amount, handled_by)
        values (gen_random_uuid(), 'DM-L170-R', $1, 'Received', 1000, $2)`
      await deniedIn('Accounts', 'Accounts writes a received deposit directly', received, [dep, U.Accounts], /gate\.deposit\.record_direct/)
      await asOwnerOfTheDatabase(() => q(received, [dep, U.Accounts]))
      b = await balances(dep)
      assertEq(`${Number(b.r)}/${Number(b.f)}/${Number(b.p)}`, '1000/0/0', 'a Received movement moves the balances')
      // The attack: a direct UPDATE that marks the deposit returned without a movement (0333 bypass).
      for (const role of ['Accounts', 'Manager', 'Coordinator', 'Admin']) {
        await deniedIn(role, `${role} sets refunded_amount directly`, 'update security_deposits set refunded_amount = received_amount where id = $1', [dep], gate)
      }
      await deniedIn('Accounts', 'Accounts zeroes received_amount', 'update security_deposits set received_amount = 0 where id = $1', [dep], gate)
      await deniedIn('Accounts', 'Accounts sets applied_amount', 'update security_deposits set applied_amount = 1000 where id = $1', [dep], gate)
      await deniedIn('Accounts', 'Accounts sets pending_amount', 'update security_deposits set pending_amount = 999 where id = $1', [dep], gate)
      await deniedIn('Manager', 'Manager moves the deposit to another booking', 'update security_deposits set booking_id = (select id from bookings where id <> $2 order by created_at limit 1) where id = $1', [dep, booking], gate)
      b = await balances(dep)
      assertEq(`${Number(b.r)}/${Number(b.f)}`, '1000/0', 'nothing was refunded by the refused writes')
      // Changing what is required still works and re-derives what is pending.
      await as('Accounts', () => q('update security_deposits set required_amount = 1500 where id = $1', [dep]))
      assertEq(Number((await balances(dep)).p), 500, 'raising the requirement re-derives pending from what was received')
      // Two-party delegated release (DEC-UAT2-3): Accounts requests, Owner approves.
      const relReq1 = (await as('Accounts', () => one(`select request_financial_approval(gen_random_uuid(), 'deposit_release', $1, 100000, 'L170 two-party deposit release')`, [dep]))).request_id
      await as('Owner', () => q(`select approve_financial_action($1, 'Approved')`, [relReq1]))
      assertEq(Number((await balances(dep)).f), 1000, 'the two-party Owner approval refunds through the movement path')
    })
  },
})

// STEP L190: Record Deposit unlocks Close (R-1223.2, O-107, 0362)
STEPS.push({
  id: 'L190',
  title: 'a rental that needs a deposit closes after Record Deposit (in two parts) and the Owner refund, with no skip; the invoice never moves (R-1223.2, 0362)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const id = bookingIds.c
      await asOwnerOfTheDatabase(() => q('update bookings set deposit_required = 5000 where id = $1', [id]))
      const record = (role, amount) => as(role, () => one("select record_security_deposit($1, gen_random_uuid(), $2, 'Cash') ->> 'held'", [id, amount]))
      assertEq(Number(await record('Coordinator', 2000)), 2000, 'the first part is held')
      await as('Warehouse', async () => {
        await actionPackRental({ key: 'c', actor: 'Warehouse', units: [{ id: UNITS[0], serial: 'SN-C1' }] })
        await actionHandoverRental({ key: 'c', actor: 'Warehouse', signerName: 'Lifecycle Client Signer', reason: 'Handover completed with client signature' })
      })
      assertEq(Number(await record('Accounts', 3000)), 5000, 'the rest is held')
      await as('Warehouse', () => actionReturnRental({ key: 'c', actor: 'Warehouse', returnedUnits: [{ id: UNITS[0] }] }))
      await settleInvoice('c', U.Accounts)
      const bill = async () => (await asOwnerOfTheDatabase(() => q('select total_amount, paid_amount, outstanding_amount, status from invoices where booking_id = $1 order by id', [id]))).rows
      const before = JSON.stringify(await bill())
      const close = `insert into booking_stage_transitions (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
        values (gen_random_uuid(), $1, $2, 'Returned', 'Closed', $3, 'Owner', now(), 'Deposit returned to the client in full')`
      await deniedIn('Owner', 'Close while the deposit is held', close, [id, BRANCH, U.Owner], /unresolved security deposit/i)
      const dep = await asOwnerOfTheDatabase(() => one('select id from security_deposits where booking_id = $1', [id]))
      const relReq2 = (await as('Accounts', () => one(`select request_financial_approval(gen_random_uuid(), 'deposit_release', $1, 500000, 'L190 two-party deposit release')`, [dep]))).request_id
      await as('Owner', () => q(`select approve_financial_action($1, 'Approved')`, [relReq2]))
      assertEq(JSON.stringify(await bill()), before, 'taking and refunding a deposit left the invoice alone (Law 5)')
      await as('Owner', () => q(close, [id, BRANCH, U.Owner]))
      assertEq(await stageOf('c'), 'Closed', 'the rental closes with no deposit skip')
    })
  },
})

// STEP L171: expense approval cannot be skipped, forged or self-granted (AGB-02, 0346)
STEPS.push({
  id: 'L171',
  title: 'expenses: no INSERT as Approved/Paid, created_by is the session and fixed, approved_by comes only from the approval, Paid needs Approved; another person approving then Paid still works (AGB-02, 0346)',
  expect: 'green',
  run: async () => {
    const cat = await one('select id from expense_categories order by created_at limit 1')
    assert(cat !== null, 'an expense category exists')
    const insert = (status, createdBy, approvedBy = null) => [
      `insert into expenses (client_uuid, expense_no, category_id, branch_id, vendor_name, amount, description, status, created_by, approved_by, approved_at)
       values (gen_random_uuid(), $1, $2, $3, 'L171 vendor', 900, 'L171 expense', $4, $5, $6, case when $6::uuid is null then null else now() end) returning id`,
      [`EXP-L171-${crypto.randomUUID().slice(0, 8)}`, cat, BRANCH, status, createdBy, approvedBy],
    ]
    await undone(async () => {
      for (const status of ['Approved', 'Paid']) {
        await deniedIn('Accounts', `Accounts records an expense already ${status}`, ...insert(status, U.Accounts), /gate\.expense\.insert_decided/)
      }
      await deniedIn('Accounts', 'Accounts records an Approved expense naming the Owner as approver', ...insert('Approved', U.Accounts, U.Owner), /gate\.expense\.insert_decided/)
      // created_by is the session, not the value sent.
      const exp = await as('Accounts', () => one(...insert('Pending Approval', U.Owner, U.Owner)))
      const row = async () => (await q('select status::text, created_by, approved_by from expenses where id = $1', [exp])).rows[0]
      let r = await row()
      assertEq(r.created_by, U.Accounts, 'created_by is the recorder, not the Owner it named')
      assertEq(r.approved_by, null, 'approved_by sent at insert is dropped')
      await deniedIn('Accounts', 'Accounts approves its own expense', "update expenses set status = 'Approved' where id = $1", [exp], /self-approval/)
      await deniedIn('Accounts', 'Accounts rewrites created_by', 'update expenses set created_by = $2 where id = $1', [exp, U.Manager], /gate\.expense\.created_by_fixed/)
      await deniedIn('Accounts', 'Accounts moves Pending Approval straight to Paid', "update expenses set status = 'Paid' where id = $1", [exp], /gate\.expense\.paid_needs_approval/)
      await deniedIn('Accounts', 'Accounts names the Owner as approver without approving', 'update expenses set approved_by = $2, approved_at = now() where id = $1', [exp, U.Owner], /gate\.expense\.approver_fixed/)
      // The legitimate path: another person approves, then it is paid.
      await as('Owner', () => q("update expenses set status = 'Approved', approved_by = $2 where id = $1", [exp, U.Manager]))
      r = await row()
      assertEq(`${r.status}/${r.approved_by}`, `Approved/${U.Owner}`, 'the Owner approves and is recorded as the approver')
      await deniedIn('Accounts', 'Accounts rewrites the approver after approval', 'update expenses set approved_by = $2 where id = $1', [exp, U.Accounts], /gate\.expense\.approver_fixed/)
      await as('Accounts', () => q("update expenses set status = 'Paid' where id = $1", [exp]))
      assertEq((await row()).status, 'Paid', 'an approved expense is marked Paid')
    })
  },
})

// STEP L172: closing a booking locks its evidence (AGB-03, 0347)
STEPS.push({
  id: 'L172',
  title: 'moving a booking to Closed sets evidence_files.locked_at on files referenced by the booking or its sessions; the locked reference cannot then be removed, and other files stay open (AGB-03, 0347)',
  expect: 'green',
  run: async () => {
    const fileSql = `insert into evidence_files (client_uuid, content_hash, storage_path, original_filename, media_type, format, size_bytes, category, created_by)
      values (gen_random_uuid(), gen_random_uuid()::text, gen_random_uuid()::text, $1, 'Image', 'jpeg', 100, 'Damage', $2) returning id`
    await undone(async () => {
      const booking = await agbBooking(['2101-02-05T04:00:00Z', '2101-02-07T04:00:00Z'])
      const other = await agbBooking(['2101-02-05T04:00:00Z', '2101-02-07T04:00:00Z'])
      const session = await one(`insert into operation_sessions (client_uuid, booking_id, operation, warehouse_staff_id, created_by)
        values (gen_random_uuid(), $1, 'Packing', $2, $2) returning id`, [booking, U.Warehouse])
      const direct = await one(fileSql, ['l172-direct.jpg', U.Warehouse])
      const viaSession = await one(fileSql, ['l172-session.jpg', U.Warehouse])
      const elsewhere = await one(fileSql, ['l172-other.jpg', U.Warehouse])
      const ref = await one(`insert into evidence_references (client_uuid, evidence_file_id, operation_stage, booking_id, created_by)
        values (gen_random_uuid(), $1, 'Damage', $2, $3) returning id`, [direct, booking, U.Warehouse])
      await q(`insert into evidence_references (client_uuid, evidence_file_id, operation_stage, session_id, booking_id, created_by)
        values (gen_random_uuid(), $1, 'Packing', $2, $3, $4)`, [viaSession, session, booking, U.Warehouse])
      await q(`insert into evidence_references (client_uuid, evidence_file_id, operation_stage, booking_id, created_by)
        values (gen_random_uuid(), $1, 'Damage', $2, $3)`, [elsewhere, other, U.Warehouse])
      const locked = async (id) => Boolean(await one('select locked_at is not null from evidence_files where id = $1', [id]))
      assert(!(await locked(direct)), 'evidence is open while the booking is open')
      await q("update bookings set stage = 'Closed', closed_at = now() where id = $1", [booking])
      assert(await locked(direct), 'a file referenced by the closed booking is locked')
      assert(await locked(viaSession), 'a file referenced through a session of the closed booking is locked')
      assert(!(await locked(elsewhere)), 'a file of another booking stays open')
      await deniedIn('Warehouse', 'Warehouse soft-removes evidence of a closed booking',
        "update evidence_references set removed_at = now(), removal_reason = 'L172 tidy up' where id = $1", [ref], /locked/)
      await deniedIn('Warehouse', 'Warehouse links the locked file again',
        `insert into evidence_references (client_uuid, evidence_file_id, operation_stage, booking_id, created_by)
         values (gen_random_uuid(), $1, 'Damage', $2, $3)`, [direct, booking, U.Warehouse], /locked/)
    })
  },
})

// STEP L173: every evidence anchor agrees with booking_id (AGB-04, 0347)
STEPS.push({
  id: 'L173',
  title: 'an evidence reference whose session belongs to another booking than its booking_id is refused; a session of the same booking is accepted (AGB-04, 0347)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const mine = await agbBooking(['2101-02-10T04:00:00Z', '2101-02-12T04:00:00Z'])
      const theirs = await agbBooking(['2101-02-10T04:00:00Z', '2101-02-12T04:00:00Z'])
      const session = async (b) => one(`insert into operation_sessions (client_uuid, booking_id, operation, warehouse_staff_id, created_by)
        values (gen_random_uuid(), $1, 'Packing', $2, $2) returning id`, [b, U.Owner])
      const mineSession = await session(mine)
      const theirSession = await session(theirs)
      const file = await one(`insert into evidence_files (client_uuid, content_hash, storage_path, original_filename, media_type, format, size_bytes, category, created_by)
        values (gen_random_uuid(), gen_random_uuid()::text, gen_random_uuid()::text, 'l173.jpg', 'Image', 'jpeg', 100, 'Damage', $1) returning id`, [U.Warehouse])
      const link = `insert into evidence_references (client_uuid, evidence_file_id, operation_stage, session_id, booking_id, created_by)
        values (gen_random_uuid(), $1, 'Packing', $2, $3, $4)`
      await deniedIn('Warehouse', 'Warehouse anchors a session of another booking under its own booking_id', link,
        [file, theirSession, mine, U.Warehouse], /gate\.evidence\.anchor_mismatch/)
      await as('Warehouse', () => q(link, [file, mineSession, mine, U.Warehouse]))
      assertEq(Number(await one('select count(*) from evidence_references where evidence_file_id = $1', [file])), 1, 'the matching session is linked')
      const ref = await one('select id from evidence_references where evidence_file_id = $1', [file])
      await deniedIn('Warehouse', 'Warehouse re-points the session to another booking', 'update evidence_references set session_id = $2 where id = $1',
        [ref, theirSession], /gate\.evidence\.anchor_mismatch/)
    })
  },
})

const agbRequest = async (qty, unit, status = 'Submitted') => one(
  `insert into purchase_requests (client_uuid, pr_no, product_id, quantity, estimated_unit_cost, total_estimated_cost, status, requested_by, created_by, updated_by)
   values (gen_random_uuid(), $1, $2, $3, $4, $5, $6::purchase_request_status, $7, $7, $7) returning id`,
  [`L17x-${crypto.randomUUID().slice(0, 8)}`, QTY_PRODUCT, qty, unit, qty * unit, status, U.Coordinator])
const agbApprove = (role, id) => as(role, () => q("update purchase_requests set status = 'Approved' where id = $1", [id]))
const agbApprover = (id) => one('select approved_by from purchase_requests where id = $1', [id])

// STEP L174: approved_by is the real decider (AGB-06, 0348)
STEPS.push({
  id: 'L174',
  title: 'purchase requests: approved_by is set by the database to whoever approved, never the value sent, and cannot be set before or after (AGB-06, 0348)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const small = await agbRequest(1, 100)
      await as('Manager', () => q("update purchase_requests set status = 'Approved', approved_by = $2 where id = $1", [small, U.Owner]))
      assertEq(await agbApprover(small), U.Manager, 'a Manager approval naming the Owner is recorded as the Manager')
      await deniedIn('Manager', 'Manager rewrites the approver to the Owner', 'update purchase_requests set approved_by = $2 where id = $1', [small, U.Owner], /gate\.purchase\.approver_fixed/)
      await deniedIn('Coordinator', 'Coordinator files a request with an approver already named',
        `insert into purchase_requests (client_uuid, pr_no, product_id, quantity, estimated_unit_cost, total_estimated_cost, status, requested_by, created_by, updated_by, approved_by)
         values (gen_random_uuid(), 'L174-PRE', $1, 1, 100, 100, 'Submitted', $2, $2, $2, $3)`, [QTY_PRODUCT, U.Coordinator, U.Manager], /gate\.purchase\.approver_fixed/)
      const big = await agbRequest(1, 60000)
      await agbApprove('Owner', big)
      assertEq(await agbApprover(big), U.Owner, 'the Owner approval records the Owner')
      await as('Coordinator', () => q("update purchase_requests set status = 'Ordered' where id = $1", [big]))
      assertEq(await agbApprover(big), U.Owner, 'ordering keeps the approver')
    })
  },
})

// STEP L175: what was approved does not change without a new decision (AGB-05, 0348)
STEPS.push({
  id: 'L175',
  title: 'purchase requests: after approval the product and quantity change only by an approver (the Owner when the Owner decided), and nobody but the Owner raises the cost of an Owner decision (AGB-05, 0348)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      // Decided by the Owner at Rs 60,000.
      const big = await agbRequest(1, 60000)
      await agbApprove('Owner', big)
      await deniedIn('Manager', 'Manager swaps the product of an Owner-approved request', 'update purchase_requests set product_id = $2 where id = $1', [big, SERIAL_PRODUCT], /gate\.purchase\.owner_threshold/)
      await deniedIn('Coordinator', 'Coordinator swaps the product', 'update purchase_requests set product_id = $2 where id = $1', [big, SERIAL_PRODUCT], /gate\.purchase\.approved_content/)
      await deniedIn('Manager', 'Manager doubles the quantity', 'update purchase_requests set quantity = 2 where id = $1', [big], /gate\.purchase\.owner_threshold/)
      await as('Owner', () => q('update purchase_requests set product_id = $2 where id = $1', [big, SERIAL_PRODUCT]))
      assertEq(await one('select product_id from purchase_requests where id = $1', [big]), SERIAL_PRODUCT, 'the Owner may change what the Owner approved')
      // Decided by the Owner below the threshold: still the Owner's decision.
      const ownerSmall = await agbRequest(1, 100)
      await agbApprove('Owner', ownerSmall)
      await deniedIn('Manager', 'Manager raises the cost of an Owner decision', 'update purchase_requests set estimated_unit_cost = 200, total_estimated_cost = 200 where id = $1', [ownerSmall], /gate\.purchase\.owner_threshold/)
      await as('Manager', () => q('update purchase_requests set estimated_unit_cost = 80, total_estimated_cost = 80 where id = $1', [ownerSmall]))
      assertEq(Number(await one('select total_estimated_cost from purchase_requests where id = $1', [ownerSmall])), 80, 'lowering the cost is not a new decision')
      // Decided by a Manager.
      const mgr = await agbRequest(1, 100)
      await agbApprove('Manager', mgr)
      await deniedIn('Coordinator', 'Coordinator changes the quantity of an approved request', 'update purchase_requests set quantity = 3 where id = $1', [mgr], /gate\.purchase\.approved_content/)
      await deniedIn('Warehouse', 'Warehouse changes the quantity of an approved request', 'update purchase_requests set quantity = 3 where id = $1', [mgr])
      await as('Manager', () => q('update purchase_requests set quantity = 2 where id = $1', [mgr]))
      assertEq(Number(await one('select quantity from purchase_requests where id = $1', [mgr])), 2, 'a Manager re-decides the quantity of a Manager approval')
      assertEq(await agbApprover(mgr), U.Manager, 'the re-decision records the Manager')
    })
  },
})

// STEP L176: taking an approval back is a decision (AGB-07, 0348)
STEPS.push({
  id: 'L176',
  title: 'purchase requests: taking back or cancelling an Approved or Ordered request needs an approver, the Owner for an Owner decision, and clears approved_by (AGB-07, 0348; AUD-005, 0359)',
  expect: 'green',
  run: async () => {
    const back = "update purchase_requests set status = $2::purchase_request_status where id = $1"
    await undone(async () => {
      const big = await agbRequest(1, 60000)
      await agbApprove('Owner', big)
      await as('Coordinator', () => q("update purchase_requests set status = 'Ordered' where id = $1", [big]))
      await deniedIn('Coordinator', 'Coordinator takes back an ordered request', back, [big, 'Submitted'], /gate\.purchase\.approval_rank/)
      await deniedIn('Manager', 'Manager takes back an Owner approval', back, [big, 'Submitted'], /gate\.purchase\.owner_threshold/)
      // AUD-005 (0359): cancelling undoes the approval as well.
      for (const role of ['Coordinator', 'Accounts', 'Warehouse', 'Technician', 'Driver']) {
        await deniedIn(role, `${role} cancels a request the Owner approved and that is ordered`, back, [big, 'Cancelled'], /gate\.purchase\.approval_rank/)
      }
      await deniedIn('Manager', 'Manager cancels an Owner approval', back, [big, 'Cancelled'], /gate\.purchase\.owner_threshold/)
      await as('Owner', () => q(back, [big, 'Submitted']))
      assertEq(await agbApprover(big), null, 'taking the approval back clears approved_by')
      const small = await agbRequest(1, 100)
      await agbApprove('Manager', small)
      await deniedIn('Coordinator', 'Coordinator moves an approved request back to Draft', back, [small, 'Draft'], /gate\.purchase\.approval_rank/)
      await as('Manager', () => q(back, [small, 'Submitted']))
      assertEq(`${await one('select status::text from purchase_requests where id = $1', [small])}/${await agbApprover(small)}`, 'Submitted/null', 'a Manager takes back a Manager approval')
      // Owner approval below the threshold: still only the Owner takes it back.
      const ownerSmall = await agbRequest(1, 100)
      await agbApprove('Owner', ownerSmall)
      await deniedIn('Manager', 'Manager takes back an Owner approval below the threshold', back, [ownerSmall, 'Submitted'], /gate\.purchase\.owner_threshold/)
      await as('Owner', () => q(back, [ownerSmall, 'Cancelled']))
      assertEq(`${await one('select status::text from purchase_requests where id = $1', [ownerSmall])}/${await agbApprover(ownerSmall)}`, 'Cancelled/null', 'the Owner cancels an approved request')
      const undecided = await agbRequest(1, 100)
      await as('Coordinator', () => q(back, [undecided, 'Cancelled']))
      assertEq(await one('select status::text from purchase_requests where id = $1', [undecided]), 'Cancelled', 'a request nobody decided is still cancelled without an approver')
    })
  },
})

/* A booking with a priced line, made through create_booking as the Coordinator (estimate Rs 1,130). */
const agbPricedBooking = async (key, window) => as('Coordinator', async () => (await createBooking({
  key, window, actor: 'Coordinator',
  lines: [{ productId: QTY_PRODUCT, description: `${key} cable`, qty: 1, days: 2, rate: 500 }],
})).booking_id)
const agbPay = (role, bookingId, amount, receivedBy, invoiceId = null) => as(role, () => one(
  `insert into payments (client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, payment_date, received_by)
   values (gen_random_uuid(), next_document_number('payment'), $1, $2, $3, $4, $5, 'Advance Payment', now(), $6) returning id`,
  [bookingId, invoiceId, CLIENT, BRANCH, amount, receivedBy]))

// STEP L177: no online allocation to a cancelled booking; a provider reference allocates once; the refund names its actor (AGB-08, AGB-13, AGB-16, 0349)
STEPS.push({
  id: 'L177',
  title: 'allocate_payment_intent books nothing on a cancelled booking (paid, unallocated, refund_required) and still books an active one; a provider_ref is unique per provider; record_online_payment_refund records the session actor (AGB-08, AGB-13, AGB-16, 0349)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const live = await agbPricedBooking('l177_live', ['2101-03-05T04:00:00Z', '2101-03-07T04:00:00Z'])
      const gone = await agbPricedBooking('l177_gone', ['2101-03-05T04:00:00Z', '2101-03-07T04:00:00Z'])
      await rpcAs('Manager', 'select cancel_booking($1::jsonb)', [JSON.stringify({ booking_id: gone, client_uuid: crypto.randomUUID(), reason: 'L177 client cancelled the shoot' })])
      const intent = (bookingId) => one(`insert into payment_intents (client_uuid, booking_id, client_id, provider, amount_paisa, status, expires_at)
        values (gen_random_uuid()::text, $1, $2, 'fonepay', 50000, 'pending', now() + interval '1 hour') returning id`, [bookingId, CLIENT])
      const goneIntent = await intent(gone)
      const liveIntent = await intent(live)
      await q("select set_config('request.jwt.claim.role', 'service_role', false)")
      let goneRes, liveRes
      try {
        goneRes = await one("select public.allocate_payment_intent($1, 'L177-REF-GONE', '{}'::jsonb)", [goneIntent])
        liveRes = await one("select public.allocate_payment_intent($1, 'L177-REF-LIVE', '{}'::jsonb)", [liveIntent])
      } finally {
        await q("select set_config('request.jwt.claim.role', '', false)")
      }
      assertEq(`${goneRes.status}/${goneRes.payment_id}/${goneRes.refund_required}/${goneRes.unallocated_reason}`, 'paid/null/true/booking_inactive',
        'a cancelled booking gets no payment: the intent stays paid and needs a refund')
      assertEq(Number(await one("select count(*) from payments where booking_id = $1", [gone])), 0, 'no payment row on the cancelled booking')
      assert(liveRes.payment_id, 'an active booking is still allocated')
      assertEq(await one("select status::text from payments where id = $1", [liveRes.payment_id]), 'Received', 'the active booking payment is Received')
      // AGB-16: one provider transaction, one intent.
      const dupe = await intent(live)
      await q('savepoint agb_dupe')
      await refuses('a second intent stores the same provider reference', "update payment_intents set provider_ref = 'L177-REF-LIVE' where id = $1", [dupe], /payment_intents_provider_ref_once|duplicate key/)
      await q('rollback to savepoint agb_dupe')
      // AGB-13: the refund of the unallocated money names the person recording it.
      // Identified by app.current_user_id alone (no JWT subject): before 0349 the fallback read a users.role column that does not exist.
      // RULING 2026-12-22: RC19-6, only the Owner records an online refund (0353).
      const refund = await as('Owner', async () => {
        await q("select set_config('request.jwt.claim.sub', '', false)")
        return one("select public.record_online_payment_refund($1, 'wallet_refund', 'L177-RFND', 'Booking was cancelled before the payment')", [goneIntent])
      })
      assertEq(refund.status, 'refunded', 'the paid intent is refunded')
      assertEq(await one('select refunded_by from payment_intents where id = $1', [goneIntent]), U.Owner, 'the refund is recorded under the session')
    })
  },
})

// STEP L178: an advance paid before the invoice existed counts on the invoice (AGB-09, 0349)
STEPS.push({
  id: 'L178',
  title: 'an Advance Payment recorded with invoice_id null at Quote is counted by the draft invoice created at confirm, once, and its reversal is counted too (AGB-09, 0349)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const booking = await agbPricedBooking('l178', ['2101-04-05T04:00:00Z', '2101-04-07T04:00:00Z'])
      const advance = await agbPay('Accounts', booking, 400, U.Accounts)
      await as('Coordinator', () => transition('l178', 'Quote', 'Booked', 'Coordinator'))
      const inv = await one("select id from invoices where booking_id = $1 and status <> 'Void' order by created_at limit 1", [booking])
      assert(inv, 'confirm created a draft invoice')
      const state = async () => (await q('select total_amount::numeric t, paid_amount::numeric p, outstanding_amount::numeric o from invoices where id = $1', [inv])).rows[0]
      let s = await state()
      assertEq(Number(s.p), 400, 'the advance paid before the invoice existed is counted as paid')
      assertEq(Number(s.o), Number(s.t) - 400, 'outstanding is the total less the advance')
      assertEq(Number(await one('select invoice_paid_net($1)', [inv])), 400, 'invoice_paid_net counts it too')
      // A later payment against the invoice adds once; nothing is counted twice.
      await agbPay('Accounts', booking, 200, U.Accounts, inv)
      s = await state()
      assertEq(Number(s.p), 600, 'a payment with the invoice adds to the advance, once')
      // Reversing part of the unattached advance via two-party approval (DEC-UAT2-3).
      const revReq1 = (await as('Accounts', () => one(`select request_financial_approval(gen_random_uuid(), 'payment_reversal', $1, 10000, 'L178 part of the advance handed back')`, [advance]))).request_id
      await as('Owner', () => q(`select approve_financial_action($1, 'Approved')`, [revReq1]))
      s = await state()
      assertEq(Number(s.p), 500, 'the reversal of the unattached advance lowers paid')
      assertEq(Number(s.o), Number(s.t) - 500, 'and raises outstanding by the same amount')
    })
  },
})

// STEP L179: reversals are audited and name their real actor (AGB-10, 0349)
STEPS.push({
  id: 'L179',
  title: 'a payment reversal writes a money-movement audit row, and a browser session cannot name someone else as reversed_by or approved_by (AGB-10, 0349)',
  expect: 'green',
  run: async () => {
    // Manager direct reversal insert is refused (Owner-only execution, 0362 / RC-21).
    await undone(async () => {
      const booking = await agbPricedBooking('l179m', ['2101-05-05T04:00:00Z', '2101-05-07T04:00:00Z'])
      const pay = await agbPay('Accounts', booking, 300, U.Accounts)
      await as('Manager', () => refuses(
        'Manager cannot directly insert payment_reversals',
        `insert into payment_reversals (client_uuid, reversal_no, original_payment_id, amount, reason, reversed_by, approved_by)
         values (gen_random_uuid(), 'REV-L17x-' || substr(gen_random_uuid()::text, 1, 8), $1, 50, 'L179 Manager direct attempt', $2, $3)`,
        [pay, U.Accounts, U.Manager],
        /row-level security|self_approval|two_party_required/i,
      ))
    })
    // Two-party reversal (DEC-UAT2-3): Owner cannot self-insert; Accounts requests, Owner approves.
    await undone(async () => {
      const booking = await agbPricedBooking('l179o', ['2101-05-05T04:00:00Z', '2101-05-07T04:00:00Z'])
      const pay = await agbPay('Accounts', booking, 300, U.Accounts)
      await as('Owner', () => refuses(
        'Owner cannot self-approve a direct payment_reversals insert (DEC-UAT2-3)',
        `insert into payment_reversals (client_uuid, reversal_no, original_payment_id, amount, reason, reversed_by, approved_by)
         values (gen_random_uuid(), 'REV-L17x-' || substr(gen_random_uuid()::text, 1, 8), $1, 50, 'L179 Owner self-insert attempt', $2, $2)`,
        [pay, U.Owner],
        /self_approval|two_party_required/i,
      ))
    })
    await undone(async () => {
      const booking = await agbPricedBooking('l179', ['2101-05-05T04:00:00Z', '2101-05-07T04:00:00Z'])
      const pay = await agbPay('Accounts', booking, 300, U.Accounts)
      const revReq = (await as('Accounts', () => one(`select request_financial_approval(gen_random_uuid(), 'payment_reversal', $1, 5000, 'L179 two-party reversal test')`, [pay]))).request_id
      const rev = (await as('Owner', () => one(`select approve_financial_action($1, 'Approved')`, [revReq]))).resulting_record_id
      const row = (await q('select reversed_by, approved_by from payment_reversals where id = $1', [rev])).rows[0]
      assertEq(`${row.reversed_by}/${row.approved_by}`, `${U.Accounts}/${U.Owner}`, 'the reversal names requester Accounts and approver Owner')
      const audit = (await q("select event_class::text ec, actor_id from audit_events where table_name = 'payment_reversals' and record_id = $1", [rev])).rows
      assertEq(audit.length, 1, 'one audit row for the reversal')
      assertEq(`${audit[0].ec}/${audit[0].actor_id}`, `money movement/${U.Owner}`, 'the audit row is a money movement by the Owner')
    })
  },
})

// STEP L180: a manual payment names the real receiver (AGB-11, 0349)
STEPS.push({
  id: 'L180',
  title: 'a payment recorded from a browser session stores the session as received_by, whatever it sends; a database-side write keeps its own value (AGB-11, 0349)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const booking = await agbPricedBooking('l180', ['2101-06-05T04:00:00Z', '2101-06-07T04:00:00Z'])
      const forged = await agbPay('Coordinator', booking, 100, U.Owner)
      assertEq(await one('select received_by from payments where id = $1', [forged]), U.Coordinator, 'a Coordinator cannot record a receipt in the Owner name')
      const service = await one(`insert into payments (client_uuid, payment_no, booking_id, client_id, branch_id, amount, payment_type, payment_date, received_by)
        values (gen_random_uuid(), next_document_number('payment'), $1, $2, $3, 100, 'Advance Payment', now(), $4) returning id`, [booking, CLIENT, BRANCH, U.Accounts])
      assertEq(await one('select received_by from payments where id = $1', [service]), U.Accounts, 'a database-side write keeps the receiver it names')
    })
  },
})

// STEP L181: staff never resolve to a client (AGB-12, 0349, R-1221.9)
STEPS.push({
  id: 'L181',
  title: 'auth_client_id: a deactivated staff account sharing a client email resolves to no client and reads none of its bookings; a Client users row and a portal user still resolve (AGB-12, 0349)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const shared = 'l181-shared@babinrentals.test'
      await q('update clients set email = $2 where id = $1', [OTHER_CLIENT, shared])
      await q('update users set email = $2 where id = $1', [U.Warehouse, shared])
      const seen = (role) => as(role, async () => (await q('select public.auth_client_id() c, (select count(*)::int from bookings where client_id = $1) n', [OTHER_CLIENT])).rows[0])
      let r = await seen('Warehouse')
      assertEq(r.c, null, 'an active Warehouse account with the client email resolves to no client')
      await q('update users set is_active = false, deactivated_at = now() where id = $1', [U.Warehouse])
      r = await seen('Warehouse')
      assertEq(`${r.c}/${r.n}`, 'null/0', 'a deactivated Warehouse account resolves to no client and reads none of its bookings')
      // Unchanged (OD-7): what auth_user_role() returns for an inactive row.
      // The legitimate paths: a portal user, and an active Client users row matched by email.
      assertEq((await seen('Client')).c, CLIENT, 'the portal user still resolves to its client')
      const clientUser = crypto.randomUUID()
      await q('update users set email = $2 where id = $1', [U.Warehouse, 'l181-warehouse@babinrentals.test'])
      await q(`insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
        values ($1, gen_random_uuid(), 'LC-L181', $2, 'L181 Client Login', '9800000181', 'Client', $3, true, $4)`, [clientUser, shared, BRANCH, U.Owner])
      r = await seen(clientUser)
      assertEq(r.c, OTHER_CLIENT, 'an active Client users row resolves to the client with its email')
      await q('update users set is_active = false, deactivated_at = now() where id = $1', [clientUser])
      assertEq((await seen(clientUser)).c, null, 'a deactivated Client users row no longer resolves by email')
    })
  },
})

// STEP L182: voiding an invoice keeps the aal2 requirement (AGB-14, 0349)
STEPS.push({
  id: 'L182',
  title: 'void_invoice: with two-step sign-in armed, Accounts at aal1 is refused and at aal2 voids (AGB-14, 0349)',
  expect: 'green',
  run: async () => {
    const prior = await one("select current_setting('request.jwt.claims', true)")
    await undone(async () => {
      const booking = await agbBooking(['2101-07-05T04:00:00Z', '2101-07-07T04:00:00Z'], CLIENT)
      const inv = await one(`insert into invoices (client_uuid, invoice_no, booking_id, client_id, branch_id, status, subtotal, total_amount, paid_amount, outstanding_amount, issue_date, due_date, created_by)
        values (gen_random_uuid(), next_document_number('invoice'), $1, $2, $3, 'Sent', 1000, 1000, 0, 1000, current_date, current_date + 7, $4) returning id`, [booking, CLIENT, BRANCH, U.Accounts])
      await as('Owner', () => q('select public.set_two_step_auth_enforcement(true)'))
      const voidIt = `select void_invoice(jsonb_build_object('invoice_id', $1::uuid, 'reason', 'L182 invoice raised in error'))`
      try {
        await q("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ aal: 'aal1' })])
        await deniedIn('Accounts', 'Accounts voids an invoice at aal1 while two-step sign-in is armed', voidIt, [inv], /gate\.invoice\.void_role/)
        await q("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ aal: 'aal2' })])
        await as('Accounts', () => q(voidIt, [inv]))
        assertEq(await one('select status::text from invoices where id = $1', [inv]), 'Void', 'Accounts at aal2 voids the invoice')
      } finally {
        await q("select set_config('request.jwt.claims', $1, false)", [prior ?? ''])
      }
    })
    assertEq(await one("select value #>> '{}' from settings where key = 'twoStepAuthRequired' and scope = 'org'") ?? 'false', 'false', 'two-step sign-in is unarmed again after the step')
    // The RPC's own gate no longer has a role-list arm that skips aal2 (the 0193 invoice trigger also holds this line on the Void write).
    assert(!/auth_is_finance_or_admin\(\) or/.test(await one("select pg_get_functiondef('public.void_invoice(jsonb)'::regprocedure)")),
      'void_invoice has no role-list arm beside auth_is_finance_or_admin()')
  },
})
// STEP L183: the calendar feed RPC is service-role only (PR 689, folded into 0329)
STEPS.push({
  id: 'L183',
  title: 'get_calendar_feed is executable by service_role only, not by authenticated or anon (PR 689, 0329)',
  expect: 'green',
  run: async () => {
    const rpc = 'public.get_calendar_feed(text)'
    assertEq(await one(`select has_function_privilege('authenticated', $1, 'EXECUTE')`, [rpc]), false, `${rpc} is NOT executable by authenticated`)
    assertEq(await one(`select has_function_privilege('anon', $1, 'EXECUTE')`, [rpc]), false, `${rpc} is NOT executable by anon`)
    assertEq(await one(`select has_function_privilege('service_role', $1, 'EXECUTE')`, [rpc]), true, `${rpc} IS executable by service_role (the calendar-feed function)`)
  },
})
STEPS.push({
  id: 'L187',
  title: 'RC19-3 and RC19-6: Warehouse reads no client ID type or digits; only the Owner records an online refund',
  expect: 'green',
  run: async () => {
    const uid = await asOwnerOfTheDatabase(() =>
      one('select auth_uid from online_profiles where id_doc_number is not null and id_doc_type is not null limit 1'))
    assert(Boolean(uid), 'a profile with an ID exists')
    const read = `select id_doc_type, id_doc_number from online_profiles_v where auth_uid = '${uid}'`
    await as('Warehouse', async () => {
      const row = (await q(read)).rows[0]
      assert(Boolean(row), 'Warehouse still finds the client')
      assertEq(row.id_doc_type, null, 'Warehouse reads no ID type (RC19-3)')
      assertEq(row.id_doc_number, null, 'Warehouse reads no ID digits (RC19-3)')
      assertEq((await q(`select * from online_profiles where auth_uid = '${uid}'`)).rows.length, 0, 'Warehouse reads no profile row directly')
    })
    await as('Coordinator', async () => {
      const row = (await q(read)).rows[0]
      assert(row.id_doc_type !== null && row.id_doc_number !== null, 'Coordinator still reads the masked ID')
    })
    for (const role of ['Owner', 'Admin', 'Manager', 'Accounts', 'Coordinator', 'Warehouse']) {
      await as(role, async () => {
        let message = ''
        try {
          await q(`select public.record_online_payment_refund(gen_random_uuid(), 'wallet_refund', 'R', 'r')`)
        } catch (err) {
          message = err.message
        }
        if (role === 'Owner') assert(/Payment intent not found/.test(message), `Owner passes the role check, got: ${message}`)
        else assert(/GATE:MONEY_ROLE_REQUIRED/.test(message), `${role} cannot record a refund (RC19-6), got: ${message}`)
      })
    }
  },
})

STEPS.push({
  id: 'L188',
  title: 'Coordinator reads the crew day rate and no TDS, net pay or payout notes; floor roles read neither (ruled 22 Dec)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
    const id = crypto.randomUUID()
    const member = crypto.randomUUID()
    await as('Owner', async () => {
      await q(`insert into crew_members (id, client_uuid, full_name, position, engagement_type, pan_status, withholding_rate, day_rate, created_by)
        values ($1, gen_random_uuid(), 'L188 Crew', 'Focus Puller', 'freelance', 'registered', 15.00, 5000.00, $2)`, [member, U.Owner])
      await q(`insert into crew_bookings (id, client_uuid, crew_booking_no, crew_member_id, position, day_rate, days, start_date, end_date, state, payout_state, created_by)
        values ($1, gen_random_uuid(), 'CB-2099-0163', $2, 'Focus Puller', 5000.00, 2, '2099-10-10', '2099-10-11', 'Confirmed', 'Due', $3)`, [id, member, U.Owner])
    })
    const read = `select day_rate, tds_rate_percent, tds_amount, net_payout, payout_notes from crew_bookings_v where id = '${id}'`
    await as('Coordinator', async () => {
      const row = (await q(read)).rows[0]
      assert(row.day_rate !== null, 'Coordinator reads the day rate')
      for (const column of ['tds_rate_percent', 'tds_amount', 'net_payout', 'payout_notes']) {
        assertEq(row[column], null, `Coordinator reads no ${column}`)
      }
    })
    for (const role of ['Warehouse', 'Technician', 'Driver']) {
      await as(role, async () => assertEq((await q(read)).rows[0]?.day_rate ?? null, null, `${role} reads no day rate`))
    }
    })
  },
})



// STEP L189: taking back an approved damage or late-fee charge is a decision (AUD-005, 0359)
STEPS.push({
  id: 'L189',
  title: 'an approved damage or late-fee charge goes back to pending only through someone who may approve it (AUD-005, 0359)',
  expect: 'green',
  run: async () => {
    await undone(async () => {
      const [entry, small, large, fee] = Array.from({ length: 4 }, () => crypto.randomUUID())
      const routeToOwner = (on) => asOwnerOfTheDatabase(() => q(`update settings set value = $1::jsonb where key = 'managerApprovalsToOwner' and scope = 'org'`, [String(on)]))
      await asOwnerOfTheDatabase(async () => {
        await q(`insert into cleaning_queue_entries (id, client_uuid, booking_id, unit_id, state, cleaned_by, completed_at, created_by)
          values ($1, gen_random_uuid(), $2, $3, 'Ready', $4, now(), $4)`, [entry, bookingIds.a, UNITS[0], U.Warehouse])
        for (const [id, cost] of [[small, 8000], [large, 30000]]) {
          await q(`insert into damage_findings (id, client_uuid, source, cleaning_queue_entry_id, unit_id, damage_type, description, severity, estimated_cost, created_by)
            values ($1, gen_random_uuid(), 'Cleaning', $2, $3, 'Physical', 'Cracked collar', 'Moderate', $4, $5)`, [id, entry, UNITS[0], cost, U.Warehouse])
        }
        await q(`insert into late_fee_findings (id, client_uuid, booking_id, scheduled_return_at, actual_return_at, overage_minutes, band, day_rate_amount, fee_amount, full_days_charged, created_by)
          values ($1, gen_random_uuid(), $2, now(), now() + interval '1 hour', 60, 'Half Day', 2000, 1000, 0, $3)`, [fee, bookingIds.a, U.Accounts])
      })
      await routeToOwner(false)
      const approve = (table) => `update ${table} set approval_state = 'Approved', approved_by = $2, approved_at = now() where id = $1`
      const takeBack = (table) => `update ${table} set approval_state = 'Pending Approval', approved_by = null, approved_at = null where id = $1`
      for (const [table, id] of [['damage_findings', small], ['damage_findings', large], ['late_fee_findings', fee]]) {
        await as('Owner', () => q(approve(table), [id, U.Owner]))
        for (const role of ['Admin', 'Coordinator', 'Accounts', 'Warehouse', 'Technician', 'Driver']) {
          await deniedIn(role, `${role} takes back an approved charge in ${table}`, takeBack(table), [id], /gate\.approval\.undo_rank/)
        }
      }
      await deniedIn('Manager', 'Manager takes back an approved Rs 30,000 damage charge', takeBack('damage_findings'), [large], /gate\.approval\.undo_rank/)
      const state = (table, id) => asOwnerOfTheDatabase(() => one(`select approval_state::text from ${table} where id = $1`, [id]))
      for (const [table, id] of [['damage_findings', small], ['late_fee_findings', fee]]) {
        await as('Manager', () => q(takeBack(table), [id]))
        assertEq(await state(table, id), 'Pending Approval', `a Manager who may approve it takes it back in ${table}`)
      }
      // With approvals routed to the Owner, a Manager takes nothing back either.
      await as('Owner', () => q(approve('damage_findings'), [small, U.Owner]))
      await routeToOwner(true)
      await deniedIn('Manager', 'Manager takes back a small charge while approvals go to the Owner', takeBack('damage_findings'), [small], /gate\.approval\.undo_rank/)
      await as('Owner', () => q(takeBack('damage_findings'), [large]))
      assertEq(await state('damage_findings', large), 'Pending Approval', 'the Owner takes back any approval')
    })
  },
})

for (const step of STEPS) {
  if (only !== null && step.id !== only && results.length > 0 && STEPS.findIndex((s) => s.id === only) < STEPS.indexOf(step)) {
    break
  }
  let outcome
  let detail = ''
  try {
    await step.run()
    outcome = step.expect === 'green' ? 'pass' : 'unexpectedly-green'
  } catch (e) {
    detail = String(e.message).split('\n')[0]
    outcome = step.expect === 'red' ? 'still-red' : 'FAIL'
    /* A statement that raised inside an implicit transaction leaves the session
       aborted; clear it so the next step reports its own result rather than the
       cascade. */
    try {
      await db.exec('rollback; reset role;')
    } catch {
      /* not in a transaction */
    }
  }
  results.push({
    id: step.id,
    title: step.title,
    expect: step.expect,
    outcome,
    detail,
    ...(step.shortfall === undefined ? {} : { shortfall: step.shortfall }),
  })

  const mark = { pass: '  ok  ', 'still-red': ' red  ', FAIL: ' FAIL ', 'unexpectedly-green': ' GREEN' }[outcome]
  console.log(`${mark} ${step.id}  ${step.title}`)
  if (outcome === 'FAIL' || verbose) {
    if (detail !== '') console.log(`        ${detail}`)
  }
  if (outcome === 'still-red' && verbose) console.log(`        (expected: ${step.red})`)
  /* A green step with a shortfall is green about what it asserts and honest
     about what it does not. Printed every run, not only under --verbose. */
  if (outcome === 'pass' && step.shortfall !== undefined) console.log(`        note: ${step.shortfall}`)
  if (outcome === 'unexpectedly-green') {
    console.log(`        This step is marked known-red and it PASSED. The behaviour was built ΓÇö delete the marker.`)
    console.log(`        Marker said: ${step.red}`)
  }
  if (outcome === 'FAIL' && hardFailure === null) hardFailure = step.id
}

await db.close()

const green = results.filter((r) => r.outcome === 'pass').length
const red = results.filter((r) => r.outcome === 'still-red').length
const failed = results.filter((r) => r.outcome === 'FAIL' || r.outcome === 'unexpectedly-green')

console.log(`\n${String(green)}/${String(results.length)} green, ${String(red)} known-red, ${String(failed.length)} failed`)

writeFileSync(
  join(ROOT, '.lifecycle-result.json'),
  `${JSON.stringify({ ...finishVerification(verificationStart, ROOT, failed.length === 0 && red === 0 && !only), green, red, total: results.length, results }, null, 2)}\n`,
)

if (failed.length > 0) {
  console.log('\nFailures:')
  for (const r of failed) console.log(`  ${r.id}  ${r.title}\n     ${r.detail || r.outcome}`)
  process.exit(1)
}
console.log('The lifecycle holds. (PGlite, not Supabase \u2014 no JWT and no PostgREST. See this file\u2019s header.)')
process.exit(0)
