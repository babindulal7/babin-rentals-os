#!/usr/bin/env node
/** T2-12: disposable Postgres/RLS acceptance. Never contacts a hosted database. */
import { createRequire } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = process.env.T212_SOURCE_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), '..')
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')
const require = createRequire(join(ROOT, 'package.json'))
const { PGlite } = require('@electric-sql/pglite')
const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto')
const { btree_gist } = require('@electric-sql/pglite/contrib/btree_gist')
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
  /* #900 · 10-12 Sep */ a: ['2099-09-10T04:00:00Z', '2099-09-12T04:00:00Z'],
  /* #901 · 11-13 Sep — overlaps a */ b: ['2099-09-11T04:00:00Z', '2099-09-13T04:00:00Z'],
  /* #902 · 12-14 Sep — same-day turnaround with a */ c: ['2099-09-12T04:00:00Z', '2099-09-14T04:00:00Z'],
  /* the quantity probes */ d: ['2099-10-01T04:00:00Z', '2099-10-03T04:00:00Z'],
  /* the consumable probe: clear of every other window */ e: ['2099-11-01T04:00:00Z', '2099-11-03T04:00:00Z'],
}

let BRANCH = null

/* ── Plumbing ─────────────────────────────────────────────────────────────── */

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })

/** Run as a signed-in staff member: the role `authenticated`, identified. */
async function as(role, fn) {
  await db.exec(`set role authenticated;
    select set_config('app.current_user_id', '${U[role]}', false);
    select set_config('request.jwt.claim.sub', '${U[role]}', false);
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

/**
 * Run a block and UNDO it, whatever it did.
 *
 * A step that probes what the database wrongly ACCEPTS leaves those rows behind,
 * and every later step then measures the wreckage instead of its own subject —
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

/** Run as the migration owner — seeding, and reading past RLS to assert. */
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
    throw new Refused(`${what}: refused, but by the wrong thing — ${message.split('\n')[0]}`)
  }
  return message
}

function assert(condition, what) {
  if (!condition) throw new Refused(what)
}

function assertEq(actual, expected, what) {
  if (String(actual) !== String(expected)) {
    throw new Refused(`${what} — expected ${String(expected)}, got ${String(actual)}`)
  }
}

/* ── Apply the chain ──────────────────────────────────────────────────────── */

console.log((await one('select version()')).split(',')[0])

try {
  await db.exec(readFileSync(join(ROOT, 'supabase', 'pglite-prelude.sql'), 'utf8'))
} catch (e) {
  console.error(`PRELUDE FAILED — ${String(e.message).split('\n')[0]}`)
  process.exit(2)
}

for (const f of readdirSync(MIGRATIONS)
  .filter((f) => f.endsWith('.sql'))
  .sort()) {
  try {
    await db.exec(readFileSync(f.startsWith('0182_') && process.env.T212_MIGRATION ? process.env.T212_MIGRATION : join(MIGRATIONS, f), 'utf8'))
  } catch (e) {
    console.error(`\nMIGRATION FAILED — ${f}\n  ${String(e.message).split('\n')[0]}`)
    console.error('The chain does not build. `npm run check:pglite` is the tool for that; this script needs it green first.')
    process.exit(2)
  }
}

/* ── Seed ─────────────────────────────────────────────────────────────────── */

async function seed() {
  BRANCH = await one('select id from branches order by created_at limit 1')
  assert(BRANCH !== null, 'seed: the migration chain left no branch to attach anything to.')
  const WAREHOUSE = await one('select id from warehouses order by warehouse_code limit 1')
  assert(WAREHOUSE !== null, 'seed: no warehouse — product_units.warehouse_id is NOT NULL.')
  const CATEGORY = await one('select id from inventory_categories order by name limit 1')
  assert(CATEGORY !== null, 'seed: no inventory_category — products.category_id is NOT NULL.')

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
     Quantity — so a script that borrowed the corpus would exercise the GiST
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
}

/* ── The booking-shaped payloads ──────────────────────────────────────────── */

await seed()
await db.exec('grant usage on schema storage to authenticated,anon; grant select,insert,update,delete on storage.objects to authenticated,anon; alter table storage.objects enable row level security;')
let passed = 0
function check(condition, label) { if (!condition) throw new Error(label); passed += 1 }
async function denied(role, statement, params = [], matcher = /permission|scope|authorized|immutable|policy|GATE:/i) {
  await db.exec('begin')
  let error = null
  try {
    await as(role, async () => { try { await q(statement, params) } catch (e) { error = e } })
  } finally { await db.exec('rollback; reset role;') }
  check(error !== null && matcher.test(String(error.message)), `${role}: expected refusal matching ${matcher}, got ${error?.message ?? 'accepted'}`)
}
async function upload(role, clientId = CLIENT, override = {}) {
  const id = crypto.randomUUID()
  const path = `${clientId}/${U[role]}/${id}.jpg`
  await as(role, () => q("insert into storage.objects(bucket_id,name) values('client-identities',$1)", [path]))
  const payload = { id, client_uuid: id, client_id: clientId, storage_path: path, content_hash: 'a'.repeat(64), content_type: 'image/jpeg', size_bytes: 1024, ...override }
  const result = await as(role, () => one('select register_client_identity_file($1::jsonb)', [JSON.stringify(payload)]))
  check(result === id, `${role}: photo registration returns the stable key`)
  return { id, path, payload }
}
async function document(role, photo, clientId = CLIENT, number = 'NP-PRIVATE-IDENTITY-998877', type = 'citizenship_card', expiry = null) {
  return as(role, () => one(`insert into client_id_documents(client_uuid,client_id,id_type,id_number,evidence_file_id,expiry_date,created_by)
    values(gen_random_uuid(),$1,$2,$3,$4,$5,$6) returning id`, [clientId,type,number,photo.id,expiry,U[role]]))
}
async function booking(clientId, branch = BRANCH) {
  return one(`insert into bookings(client_uuid,booking_no,client_id,branch_id,pickup_at,return_at,delivery_type,stage,created_by,updated_by)
    values(gen_random_uuid(),next_document_number('booking'),$1,$2,'2099-12-15T00:15Z','2099-12-16T00:15Z','Client Pickup','Packed',$3,$3) returning id`, [clientId,branch,U.Owner])
}
async function session(bookingId, collector = null) {
  return as('Owner', () => one(`insert into operation_sessions(client_uuid,booking_id,operation,session_no,state,delivery_method,warehouse_staff_id,created_by,receiver_collector_id)
    values(gen_random_uuid(),$1,'Handover',1,'In Progress','Client Pickup',$2,$2,$3) returning id`, [bookingId,U.Owner,collector]))
}
try {
  const bookingId = await booking(CLIENT)
  const lineId = await as('Owner',()=>one(`insert into booking_lines(client_uuid,booking_id,line_type,product_id,description,qty,days,rate,created_by)
    values(gen_random_uuid(),$1,'Equipment',$2,'Identity custody probe',3,1,250,$3) returning id`, [bookingId,QTY_PRODUCT,U.Owner]))
  const sessionId = await session(bookingId)
  const stageSql = `insert into booking_stage_transitions(client_uuid,booking_id,branch_id,from_stage,to_stage,actor_id,actor_role)
    values(gen_random_uuid(),$1,$2,'Packed','On Rent',$3,'Owner')`
  const moveSql = `insert into session_line_movements(client_uuid,session_id,booking_line_id,qty,resulting_item_state,moved_at,created_by)
    values(gen_random_uuid(),$1,$2,1,'Picked Up',now(),$3)`
  const lineSql = `insert into handover_lines(client_uuid,booking_line_id,state,qty_required,first_session_id,created_by)
    values(gen_random_uuid(),$1,'Picked Up',3,$2,$3)`
  const unitSql = `insert into booking_line_units(client_uuid,booking_line_id,asset_id,qty,unit_state,handover_session_id,created_by)
    values(gen_random_uuid(),$1,$2,1,'Picked Up',$3,$4)`
  await denied('Owner', stageSql, [bookingId,BRANCH,U.Owner], /gate.handover.client_id_missing/)
  await denied('Owner', moveSql, [sessionId,lineId,U.Owner], /gate.handover.client_id_missing/)
  await denied('Owner', lineSql, [lineId,sessionId,U.Owner], /gate.handover.client_id_missing/)
  await denied('Owner', unitSql, [lineId,UNITS[0],sessionId,U.Owner], /gate.handover.client_id_missing/)
  await denied('Owner', "update operation_sessions set state='Completed' where id=$1", [sessionId], /gate.handover.client_id_missing/)
  check(await as('Warehouse', () => one('select client_has_id_on_file($1)',[CLIENT])) === false, 'missing permanent ID is reported false')

  const photo = await upload('Warehouse')
  check(await as('Warehouse', () => one('select register_client_identity_file($1::jsonb)',[JSON.stringify(photo.payload)])) === photo.id, 'same retry key returns original file')
  await denied('Warehouse','select register_client_identity_file($1::jsonb)',[JSON.stringify({...photo.payload,content_hash:'b'.repeat(64)})],/retry ID.*different/)
  await denied('Warehouse','select register_client_identity_file($1::jsonb)',[JSON.stringify({...photo.payload,size_bytes:3145729})],/size|check|retry/i)
  check(Number(await one('select count(*) from client_identity_files where id=$1',[photo.id]))===1,'photo retry is not duplicated')

  const expiredId=await document('Warehouse',photo,CLIENT,'EXPIRED-PASSPORT','passport','2000-01-01')
  check(await as('Warehouse', () => one('select client_has_id_on_file($1)',[CLIENT]))===false,'expired passport cannot satisfy handover')
  await denied('Owner',moveSql,[sessionId,lineId,U.Owner],/gate.handover.client_id_missing/)
  await denied('Warehouse',`insert into client_id_documents(client_uuid,client_id,id_type,id_number,evidence_file_id,created_by)
    values(gen_random_uuid(),$1,'citizenship_card','',$2,$3)`,[CLIENT,photo.id,U.Warehouse],/check|number/i)
  await denied('Warehouse',`insert into client_id_documents(client_uuid,client_id,id_type,id_number,evidence_file_id,created_by)
    values(gen_random_uuid(),$1,'citizenship_card','NO-PHOTO',null,$2)`,[CLIENT,U.Warehouse],/photo|null/i)
  await denied('Warehouse',`insert into client_id_documents(client_uuid,client_id,id_type,id_number,evidence_file_id,expiry_date,created_by)
    values(gen_random_uuid(),$1,'citizenship_card','EXPIRING-CITIZENSHIP',$2,'2099-01-01',$3)`,[CLIENT,photo.id,U.Warehouse],/check/i)
  const docId = await document('Warehouse',photo)
  check(await as('Warehouse', () => one('select client_has_id_on_file($1)',[CLIENT]))===true,'persisted photo plus citizenship ID satisfies permanent gate')
  check(await as('Warehouse',()=>one('select is_valid from client_id_documents_v where id=$1',[expiredId]))===false,'Expired row stays invalid even while another document is valid')
  const today=await one("select (now() at time zone 'Asia/Kathmandu')::date::text")
  const expiringToday=await document('Warehouse',photo,CLIENT,'VALID-TODAY','passport',today)
  check(await as('Warehouse',()=>one('select is_valid from client_id_documents_v where id=$1',[expiringToday]))===true,'Document expiring today is valid through the Kathmandu civil day')
  const collector = await as('Warehouse',()=>one(`insert into client_collectors(client_uuid,client_id,name,phone,id_number,evidence_file_id,created_by)
    values(gen_random_uuid(),$1,'Authorized Collector','9801112233','COLLECTOR-PRIVATE-NUMBER',$2,$3) returning id`,[CLIENT,photo.id,U.Warehouse]))
  for (const role of Object.keys(U)) {
    const docs = await as(role,()=>q('select id_number,evidence_file_id,is_valid,has_photo from client_id_documents_v where id=$1',[docId]))
    if(role==='Driver') { check(docs.rows.length===0,'Driver cannot see unassigned client identity'); continue }
    check(docs.rows.length===1,`${role}: scoped permanent identity can be found`)
    check(docs.rows[0].id_number===(['Owner','Admin','Manager'].includes(role)?'NP-PRIVATE-IDENTITY-998877':'••••-••••'),`${role}: ID number masking is enforced`)
    check(Boolean(docs.rows[0].evidence_file_id)===['Owner','Admin','Manager','Client'].includes(role),`${role}: evidence reference is private`)
    check(docs.rows[0].is_valid===true && docs.rows[0].has_photo===true,`${role}: safe proof status is available`)
    await denied(role,'select id_number from client_id_documents where id=$1',[docId],/permission denied/i)
    const paths = await as(role,()=>q('select storage_path from client_identity_files where id=$1',[photo.id]))
    check(paths.rows.length===(['Owner','Admin','Manager','Client'].includes(role)?1:0),`${role}: original photo metadata privacy`)
    const objects = await as(role,()=>q("select name from storage.objects where bucket_id='client-identities' and name=$1",[photo.path]))
    check(objects.rows.length===(['Owner','Admin','Manager','Client'].includes(role)?1:0),`${role}: private original download authorization`)
  }
  for (const role of ['Owner','Admin','Manager','Coordinator','Technician']) {
    const allowedPhoto=await upload(role)
    check(Boolean(await document(role,allowedPhoto,CLIENT,`${role}-PERMITTED-ID`)),`${role}: scoped identity capture is permitted`)
  }
  await db.exec('begin')
  try {
    await as('Owner',()=>q('update users set is_active=false where id=$1',[U.Client]))
    check(Number(await as('Client',()=>one('select count(*) from client_id_documents_v where client_id=$1',[CLIENT])))===0,'Deactivated account cannot regain identity access through Client fallback')
  } finally { await db.exec('rollback; reset role;') }
  await db.exec('begin; set role anon;')
  try {
    check(Number(await one("select count(*) from storage.objects where bucket_id='client-identities'"))===0,'Anonymous requests cannot download private identity originals')
  } finally { await db.exec('rollback; reset role;') }
  for (const role of ['Client','Driver','Accounts']) {
    await denied(role,`insert into client_id_documents(client_uuid,client_id,id_type,id_number,evidence_file_id,created_by)
      values(gen_random_uuid(),$1,'citizenship_card','DENIED',$2,$3)`,[CLIENT,photo.id,U[role]])
    await denied(role,`insert into client_collectors(client_uuid,client_id,name,phone,evidence_file_id,created_by)
      values(gen_random_uuid(),$1,'Denied Collector','9802223333',$2,$3)`,[CLIENT,photo.id,U[role]])
    await denied(role,"insert into storage.objects(bucket_id,name) values('client-identities',$1)",[`${CLIENT}/${U[role]}/${crypto.randomUUID()}.jpg`])
  }
  await denied('Owner','update client_id_documents set id_number=$1 where id=$2',['MUTATED',docId],/permission|immutable/i)
  await denied('Owner','delete from client_id_documents where id=$1',[docId],/permission|deleted/i)
  await denied('Owner','update client_identity_files set storage_path=$1 where id=$2',['replacement',photo.id],/permission|immutable/i)
  const replaced=await as('Owner',()=>q("update storage.objects set name='replacement' where bucket_id='client-identities' and name=$1 returning id",[photo.path]))
  check(replaced.rows.length===0,'Storage originals are immutable')
  await as('Owner',()=>q(moveSql,[sessionId,lineId,U.Owner]))
  check(Number(await one('select count(*) from session_line_movements where session_id=$1',[sessionId]))===1,'partial handover records custody once valid ID exists')
  check(await one('select stage::text from bookings where id=$1',[bookingId])==='Packed','partial handover leaves stage Packed')
  const second = await booking(CLIENT)
  const colSession = await session(second,collector)
  check(await one('select receiver_name from operation_sessions where id=$1',[colSession])==='Authorized Collector','collector is snapshotted on the session')
  await as('Warehouse',()=>q('update client_collectors set is_active=false where id=$1',[collector]))
  await denied('Owner',"update operation_sessions set state='Completed' where id=$1",[colSession],/active collector/i)
  const colLine=await as('Owner',()=>one(`insert into booking_lines(client_uuid,booking_id,line_type,product_id,qty,days,rate,created_by)
    values(gen_random_uuid(),$1,'Equipment',$2,2,1,250,$3) returning id`,[second,QTY_PRODUCT,U.Owner]))
  await denied('Owner',moveSql,[colSession,colLine,U.Owner],/active collector/i)
  const reactivated=await as('Warehouse',()=>q('update client_collectors set is_active=true where id=$1 returning id',[collector])); check(reactivated.rows.length===0,'Deactivated collectors cannot be reactivated')

  const secondCollector=await as('Owner',()=>one(`insert into client_collectors(client_uuid,client_id,name,phone,evidence_file_id,created_by)
    values(gen_random_uuid(),$1,'Final Receiver','9803334455',$2,$3) returning id`,[CLIENT,photo.id,U.Owner]))
  const completedSession=await session(await booking(CLIENT),secondCollector)
  await as('Owner',()=>q("update operation_sessions set state='Completed',completed_at=now(),completed_by=$2 where id=$1",[completedSession,U.Owner]))
  await denied('Owner','update operation_sessions set receiver_collector_id=null where id=$1',[completedSession],/immutable|sealed|completed/i)

  const outside = crypto.randomUUID()
  const otherBranch = await one(`insert into branches(client_uuid,branch_code,name,address,phone,email,pan_vat_no,is_headquarters,is_active)
    values(gen_random_uuid(),'BR-IDN','Identity outside branch','Outside','9805554433','outside@example.test','123456789',false,true) returning id`)
  await q(`insert into clients(id,client_uuid,client_code,name,phone,created_by)
    values($1,gen_random_uuid(),next_document_number('client'),'Outside identity client','+9779804443322',$2)`,[outside,U.Owner])
  await booking(outside,otherBranch)
  const outsidePhoto=await upload('Owner',outside)
  const outsideDoc=await document('Owner',outsidePhoto,outside,'OUTSIDE-PRIVATE-ID')
  for(const role of ['Manager','Coordinator','Warehouse','Technician','Accounts','Driver','Client']) {
    check(Number(await as(role,()=>one('select count(*) from client_id_documents_v where id=$1',[outsideDoc])))===0,`${role}: cross-branch/other-client identity stays hidden`)
    check(await as(role,()=>one('select client_has_id_on_file($1)',[outside]))===false,`${role}: validity helper does not disclose another scope`)
    check(Number(await as(role,()=>one("select count(*) from storage.objects where bucket_id='client-identities' and name=$1",[outsidePhoto.path])))===0,`${role}: cross-scope original photo download stays closed`)
  }
  await denied('Warehouse','select register_client_identity_file($1::jsonb)',[JSON.stringify({...outsidePhoto.payload,id:crypto.randomUUID(),client_uuid:crypto.randomUUID()})])
  await denied('Owner',`insert into client_id_documents(client_uuid,client_id,id_type,id_number,evidence_file_id,created_by)
    values(gen_random_uuid(),$1,'citizenship_card','WRONG-CLIENT-PHOTO',$2,$3)`,[CLIENT,outsidePhoto.id,U.Owner],/photo.*client/i)
  const audit = (await q("select old_values,new_values from audit_events where table_name in ('client_identity_files','client_id_documents','client_collectors')")).rows
  check(audit.length>0,'identity writes are audited in Postgres')
  const auditText=JSON.stringify(audit)
  check(!auditText.includes('NP-PRIVATE-IDENTITY-998877')&&!auditText.includes('COLLECTOR-PRIVATE-NUMBER')&&!auditText.includes(photo.path),'audit never copies private numbers or original photo paths')
  console.log(`T2-12 client identity acceptance: ${passed} assertions passed (disposable Postgres/RLS; hosted Storage not tested).`)
} catch(error) { console.error('T2-12 acceptance failed:',error.message); process.exitCode=1 } finally { await db.close() }
