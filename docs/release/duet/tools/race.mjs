import pg from 'pg'
const cfg = { host: '127.0.0.1', port: 55499, user: 'postgres', database: process.argv[2] }
const a = new pg.Client(cfg), b = new pg.Client(cfg), s = new pg.Client(cfg)
await a.connect(); await b.connect(); await s.connect()
const owner = (await s.query("select id from users where primary_role='Owner' order by created_at limit 1")).rows[0].id
const cat = (await s.query('select id from inventory_categories order by name limit 1')).rows[0].id
const code = (await s.query("select next_document_number('equipment') as c")).rows[0].c
const pid = (await s.query(`insert into products (client_uuid, asset_code, name, category_id, brand, tracking_mode, total_quantity, daily_rate, created_by)
  values (gen_random_uuid(), $1, 'Race Cable', $2, 'Race', 'Quantity', 3, 100, $3) returning id`, [code, cat, owner])).rows[0].id
const ins = (c, qty) => c.query(`insert into inventory_reservations (client_uuid, product_id, qty, period, created_by, kind, downtime_reason, hold_state)
  values (gen_random_uuid(), $1, $2, tstzrange('2099-05-01','2099-05-03','[)'), $3, 'downtime', 'Repair', 'confirmed')`, [pid, qty, owner])
let results = []
const ROUNDS = Number(process.argv[3] ?? 20)
for (let round = 0; round < ROUNDS; round++) {
  await s.query('delete from inventory_reservations where product_id = $1', [pid]).catch(async () => {
    await s.query("set session_replication_role = replica"); await s.query('delete from inventory_reservations where product_id = $1', [pid]); await s.query("set session_replication_role = origin") })
  await a.query('begin'); await b.query('begin')
  const ra = ins(a, 2).then(() => 'ok', (e) => 'refused: ' + e.message.split('\n')[0])
  const rb = ins(b, 2).then(() => 'ok', (e) => 'refused: ' + e.message.split('\n')[0])
  const [x, y] = await Promise.all([ra.then(async (r) => { await a.query(r === 'ok' ? 'commit' : 'rollback'); return r }), rb.then(async (r) => { await b.query(r === 'ok' ? 'commit' : 'rollback'); return r })])
  const held = (await s.query('select coalesce(sum(qty),0)::int as n from inventory_reservations where product_id=$1 and released_at is null', [pid])).rows[0].n
  results.push({ x, y, held })
}
const over = results.filter((r) => r.held > 3).length
const losers = results.map((r) => (r.x === 'ok' ? r.y : r.x))
console.log(JSON.stringify({ rounds: results.length, both_ok: results.filter((r) => r.x === 'ok' && r.y === 'ok').length, overbooked_rounds: over, stock_refusals: losers.filter((m) => /would have/.test(m)).length, deadlocks: losers.filter((m) => /deadlock/.test(m)).length, other: losers.filter((m) => !/would have|deadlock/.test(m)).slice(0, 3) }))
await a.end(); await b.end(); await s.end()
