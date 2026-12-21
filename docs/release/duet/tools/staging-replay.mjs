// Read-only rehearsal on a throwaway PGlite database: rebuild staging's applied set, then apply
// the 24 pending files in the staging plan's order, run the plan's post-checks, then try reverts.
// Run from the repo root: node docs/release/duet/tools/staging-replay.mjs <repo> <appliedListFile> <mode: apply|revert-main|revert-cand> [candRollbackDir]
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
const [repo, appliedFile, mode = 'apply', candDir] = process.argv.slice(2)
const mig = join(repo, 'supabase/migrations')
const all = readdirSync(mig).filter((f) => f.endsWith('.sql')).sort()
const applied = new Set(readFileSync(appliedFile, 'utf8').split('\n').filter(Boolean))
const PLAN = '0298 0300 0301 0302 0306 0307 0308 0309 0310 0311 0312 0313 0314 0315 0316 0317 0318 0319 0321 0323 0324 0325 0326 0327'.split(' ')
const num = (f) => f.split('_')[0]
const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
await db.exec(readFileSync(join(repo, 'supabase/pglite-prelude.sql'), 'utf8'))
const run = async (label, sql) => { const t = Date.now(); try { await db.exec(sql); return { label, ok: true, ms: Date.now() - t } } catch (e) { try { await db.exec('rollback') } catch {} return { label, ok: false, err: String(e.message).split('\n')[0] } } }
const one = async (sql) => (await db.query(sql)).rows[0]
// 1. staging's applied set, in staging's order: 4-digit files by number, 0303/0305/0322 after 0297, timestamp files where staging has them (before 0270)
const base = all.filter((f) => applied.has(num(f)))
const ts = base.filter((f) => /^\d{14}_/.test(f)), nums = base.filter((f) => !/^\d{14}_/.test(f))
const order = [...nums, ...ts]
let bad = 0
for (const f of order) { const r = await run(f, readFileSync(join(mig, f), 'utf8')); if (!r.ok) { bad++; console.log('BASE FAIL', f, r.err) } }
console.log(`base: ${order.length - bad}/${order.length} applied (staging's set)`)
const pre = await one(`select to_regclass('public.qr_tokens') as qr, to_regprocedure('public.request_jwt_role()') as jwt, to_regprocedure('public.payment_creation_allowed()') as pca`)
console.log('preflight (expect all null):', JSON.stringify(pre))
// 2. the 24
for (const n of PLAN) {
  const f = all.find((x) => x.startsWith(n + '_'))
  const r = await run(f, readFileSync(join(mig, f), 'utf8'))
  console.log(r.ok ? `ok   ${f} ${r.ms}ms` : `FAIL ${f}: ${r.err}`)
  if (!r.ok) { process.exitCode = 1; break }
}
// 3. post-checks from the staging plan (sections 5 and 11)
const checks = [
  ['0298 payment_creation_allowed exists', `select to_regprocedure('public.payment_creation_allowed()') is not null as v`, true],
  ['0298 paymentHoldEnabled seeded Off (only if an Owner exists)', `select coalesce((select value::text from public.settings where key='paymentHoldEnabled'),'no row') as v`, null],
  ['0300 document_access_tokens exists', `select to_regclass('public.document_access_tokens') is not null as v`, true],
  ['0302 qr_tokens exists', `select to_regclass('public.qr_tokens') is not null as v`, true],
  ['0302 qr_tokens RLS on', `select relrowsecurity as v from pg_class where oid='public.qr_tokens'::regclass`, true],
  ['0321 money-write guard triggers (count of tables)', `select count(distinct tgrelid)::int as v from pg_trigger t join pg_proc p on p.oid=t.tgfoid where p.proname='reject_money_blind_money_write' and not t.tgisinternal`, null],
  ['0323 trg_invoices_server_owned_fields', `select exists(select 1 from pg_trigger where tgname='trg_invoices_server_owned_fields' and tgrelid='public.invoices'::regclass) as v`, true],
  ['0325 collateral_documents_v exists', `select to_regclass('public.collateral_documents_v') is not null as v`, true],
  ['0327 request_jwt_role exists', `select to_regprocedure('public.request_jwt_role()') is not null as v`, true],
  ['0327 authenticated TRUNCATE qr_tokens', `select has_table_privilege('authenticated','public.qr_tokens','TRUNCATE') as v`, false],
  ['0327 authenticated INSERT qr_tokens', `select has_table_privilege('authenticated','public.qr_tokens','INSERT') as v`, false],
  ['0327 authenticated SELECT qr_tokens', `select has_table_privilege('authenticated','public.qr_tokens','SELECT') as v`, true],
  ['anon SELECT qr_tokens (plan expects false)', `select has_table_privilege('anon','public.qr_tokens','SELECT') as v`, false],
  ['anon can EXECUTE resolve_public_qr_token', `select has_function_privilege('anon','public.resolve_public_qr_token(text)','EXECUTE') as v`, true],
  ['create_payment_intent revoked from authenticated', `select not has_function_privilege('authenticated', p.oid, 'EXECUTE') as v from pg_proc p where p.proname='create_payment_intent' limit 1`, true],
  ['create_booking_payment_link revoked from authenticated', `select not has_function_privilege('authenticated', p.oid, 'EXECUTE') as v from pg_proc p where p.proname='create_booking_payment_link' limit 1`, true],
]
if (mode === 'apply' && !process.exitCode) {
  for (const [label, sql, want] of checks) {
    try { const v = (await one(sql))?.v; const pass = want === null ? 'info' : (v === want ? 'PASS' : 'FAIL'); console.log(`${pass} ${label}: ${v}`) } catch (e) { console.log(`FAIL ${label}: ${String(e.message).split('\n')[0]}`) }
  }
}
// 4. reverts, newest first
if (mode !== 'apply' && !process.exitCode) {
  const dir = mode === 'revert-cand' ? candDir : join(repo, 'supabase/rollbacks')
  for (const n of ['0319', '0316', '0315', '0301', '0300', '0298']) {
    const f = readdirSync(dir).find((x) => x.startsWith(n + '_'))
    const r = await run(f, readFileSync(join(dir, f), 'utf8'))
    console.log(r.ok ? `revert ok   ${f}` : `revert STOP ${f}: ${r.err}`)
  }
  const after = await one(`select to_regprocedure('public.request_jwt_role()') is not null as jwt_role, (select prosrc like '%request_jwt_role%' from pg_proc where proname='payment_creation_allowed' limit 1) as pca_uses_jwt_role, (select prosrc like '%cancelled_at%' from pg_proc where proname='create_payment_intent' limit 1) as intent_checks_cancelled_at`)
  console.log('after reverts:', JSON.stringify(after))
  for (const n of ['0300', '0301', '0315', '0316', '0319']) {
    const f = all.find((x) => x.startsWith(n + '_'))
    const r = await run(f, readFileSync(join(mig, f), 'utf8'))
    console.log(r.ok ? `re-apply ok   ${f}` : `re-apply FAIL ${f}: ${r.err}`)
  }
}
await db.close()
