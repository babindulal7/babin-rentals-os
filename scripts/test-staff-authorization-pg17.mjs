// Independent PostgreSQL 17 check of the staff role boundaries (L17-A and L17-B), on a disposable local cluster.
//   STAFF_AUTH_PG17=1 node scripts/test-staff-authorization-pg17.mjs
// It refuses to run unless the cluster is local (127.0.0.1) and STAFF_AUTH_PG17 is set.
import assert from 'node:assert/strict'
import pg from 'pg'

if (process.env.STAFF_AUTH_PG17 !== '1') throw new Error('Set STAFF_AUTH_PG17=1 (local disposable PostgreSQL 17 only).')
const config = { host: '127.0.0.1', port: 55487, database: 'babin_pickup_race', user: 'postgres' }
const admin = new pg.Client(config)
await admin.connect()
const version = (await admin.query('show server_version')).rows[0].server_version
assert.match(version, /^17\./, `expected PostgreSQL 17, got ${version}`)

const suffix = String(Date.now()).slice(-6)
const userId = (n) => `00000000-0000-4000-9000-${suffix.padStart(6, '0')}${String(n).padStart(6, '0')}`
const U = { Owner: userId(1), Admin: userId(2), Manager: userId(3), Coordinator: userId(4), Warehouse: userId(5), Target: userId(6) }
const branch = (await admin.query('select id from branches order by created_at limit 1')).rows[0].id
for (const [role, id] of Object.entries(U)) {
  const primary = role === 'Target' ? 'Coordinator' : role
  await admin.query(`insert into users(id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
    values($1, gen_random_uuid(), $2, $3, $4, '9800000077', $5::system_role, $6, true, $1)`,
    [id, `PG-${role.slice(0, 4).toUpperCase()}-${suffix}`, `pg-${role.toLowerCase()}-${suffix}@isolated.test`, `PG ${role}`, primary, branch])
}

// A session as a signed-in browser user, as PostgREST sets it.
const asUser = async (who, fn) => {
  const c = new pg.Client(config)
  await c.connect()
  try {
    await c.query("select set_config('app.current_user_id', $1, false), set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', 'authenticated', false)", [U[who]])
    await c.query('set role authenticated')
    return await fn(c)
  } finally {
    await c.end()
  }
}
const roleOf = async (id) => (await admin.query('select primary_role::text as r from users where id = $1', [id])).rows[0].r
const auditCount = async (id) => (await admin.query("select count(*)::int as n from audit_events where table_name = 'users' and record_id = $1", [id])).rows[0].n

let passed = 0
const check = async (name, fn) => {
  await fn()
  console.log(`PASS ${name}`)
  passed++
}
const expectDirectDenied = async (who) => {
  const before = await roleOf(U.Target)
  const audits = await auditCount(U.Target)
  let error = null
  await asUser(who, async (c) => { try { await c.query("update users set primary_role = 'Accounts' where id = $1", [U.Target]) } catch (e) { error = e } })
  assert.ok(error, `${who} direct role change must be refused`)
  assert.equal(error.code, '42501', `${who}: expected permission denied (42501), got ${error.code} ${error.message}`)
  assert.match(error.message, /permission denied for table users/)
  assert.equal(await roleOf(U.Target), before, `${who}: the target role changed`)
  assert.equal(await auditCount(U.Target), audits, `${who}: a refused write left an audit row`)
}
const expectRoleRefused = async (who, id, to) => {
  const before = await roleOf(id)
  let message = null
  await asUser(who, async (c) => { try { await c.query('select set_staff_role($1, $2)', [id, to]) } catch (e) { message = String(e.message) } })
  assert.ok(message, `${who} set_staff_role(${to}) must be refused`)
  assert.match(message, /Only the Owner may assign a staff role/, `${who}: refused by the wrong thing: ${message}`)
  assert.equal(await roleOf(id), before, `${who}: the role changed`)
}

for (const who of ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse']) {
  await check(`L17-A direct role change by ${who} is denied by the column permission`, () => expectDirectDenied(who))
}
await check('L17-A a direct write to is_active or branch_id by Admin is denied', async () => {
  for (const sql of ["update users set is_active = false where id = $1", 'update users set branch_id = null where id = $1']) {
    let error = null
    await asUser('Admin', async (c) => { try { await c.query(sql, [U.Target]) } catch (e) { error = e } })
    assert.equal(error?.code, '42501', sql)
  }
  assert.equal((await admin.query('select is_active from users where id = $1', [U.Target])).rows[0].is_active, true)
})
await check('L17-B Admin, Manager, Coordinator and Warehouse cannot assign a role through the function', async () => {
  await expectRoleRefused('Admin', U.Target, 'Manager')
  await expectRoleRefused('Admin', U.Target, 'Owner')
  await expectRoleRefused('Manager', U.Target, 'Admin')
  await expectRoleRefused('Coordinator', U.Coordinator, 'Owner')
  await expectRoleRefused('Admin', U.Admin, 'Owner')
  await expectRoleRefused('Warehouse', U.Warehouse, 'Manager')
})
await check('L17-B the Owner changes a role through the function; it is audited; the change is reversed', async () => {
  const audits = await auditCount(U.Target)
  try {
    await asUser('Owner', (c) => c.query('select set_staff_role($1, $2)', [U.Target, 'Driver']))
    assert.equal(await roleOf(U.Target), 'Driver')
    assert.ok((await auditCount(U.Target)) > audits, 'the Owner change wrote an audit row')
  } finally {
    await asUser('Owner', (c) => c.query('select set_staff_role($1, $2)', [U.Target, 'Coordinator']))
    assert.equal(await roleOf(U.Target), 'Coordinator')
  }
})
await check('L17-B the role ceiling is kept on the server path (gate.users.role_ceiling)', async () => {
  const c = new pg.Client(config)
  await c.connect()
  try {
    await c.query("select set_config('app.current_user_id', $1, false)", [U.Admin])
    let message = null
    try { await c.query("update users set primary_role = 'Admin' where id = $1", [U.Target]) } catch (e) { message = String(e.message) }
    assert.match(message ?? '', /gate\.users\.role_ceiling/, 'the trusted path must still name the ceiling')
  } finally {
    await c.end()
  }
  assert.equal(await roleOf(U.Target), 'Coordinator')
})

for (const who of ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse']) {
  await admin.query('delete from users where id = $1', [U[who]]).catch(() => {})
}
await admin.end()
console.log(`\n${passed} passed, 0 failed (PostgreSQL ${version})`)
