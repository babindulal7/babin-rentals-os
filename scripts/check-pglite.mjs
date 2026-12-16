#!/usr/bin/env node
/**
 * Apply every migration to a throwaway Postgres **in this process** — no Docker,
 * no Supabase stack, no network.
 *
 * ## Why this exists
 *
 * `check:rebuild` and `db:apply` both need the local Supabase stack, which needs
 * Docker. When `com.docker.service` is stopped — and an unelevated shell cannot
 * start it — there is no way to execute a migration at all, so a new `.sql` file
 * is unverifiable and every claim about it is a reading. That is how
 * `0092`'s probe shipped: it committed a real UPDATE to a production product row
 * because nothing had ever run it.
 *
 * PGlite is Postgres 18 compiled to WASM, running inside Node. It is a real
 * planner, real plpgsql, real constraints and real triggers.
 *
 * ## What it proves, and what it does not
 *
 * ✅ The chain **builds from scratch in filename order** — every CREATE, every
 *    ALTER, every trigger body compiles, every pre/post-condition block passes,
 *    and constraints hold against whatever rows the seed migrations insert.
 *
 * ❌ It is **not** a Supabase environment. `supabase/pglite-prelude.sql` creates
 *    the API roles, the `auth` and `storage` schemas and an `auth.users` stub so
 *    the DDL is applicable — it does NOT reproduce Supabase's privilege model,
 *    JWT claims or PostgREST. **RLS behaviour proven here is not proven for
 *    production.** For that you still need a real stack and a real seat.
 *
 * ❌ It is not a drift test either. This builds an EMPTY database, so it cannot
 *    reproduce a failure that depends on production's rows — `0088` and `0089`
 *    both fail on live for exactly that reason and pass here.
 *
 * ## It also runs a gate
 *
 * After the chain builds, it asserts the one view invariant that has been broken
 * before: no view in `public` is readable by `anon`. See `auditAnonViewReads` for
 * why that is measured against `pg_class` rather than against a list of the three
 * views the 3 Oct audit happened to name.
 *
 *   node scripts/check-pglite.mjs              # apply all, report failures
 *   node scripts/check-pglite.mjs --stop       # stop at the first failure
 *   node scripts/check-pglite.mjs --from 0090  # skip ahead (chain may not build)
 *
 * Exit 0 only when every file applied.
 */
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ALLOWED_ANON_FUNCTIONS } from './allowed-anon-functions.mjs'
import { ALLOWED_ANON_VIEWS } from './allowed-anon-views.mjs'
import { beginVerification, finishVerification } from './test-receipt.mjs'
import { assertMigrationIntegrity } from './migration-integrity.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')
const PRELUDE_PATH = join(ROOT, 'supabase', 'pglite-prelude.sql')

const args = process.argv.slice(2)
const stopFirst = args.includes('--stop')
const fromIdx = args.indexOf('--from')
const from = fromIdx === -1 ? null : args[fromIdx + 1]
const verificationStart = beginVerification(ROOT, `npm run check:pglite${args.length ? ` -- ${args.join(' ')}` : ''}`, 'disposable local PGlite; no network')
writeFileSync(join(ROOT, '.pglite-result.json'), JSON.stringify(verificationStart, null, 2))

try {
  const migrationAudit = assertMigrationIntegrity({
    migrationDir: MIGRATIONS,
    ledgerPath: join(ROOT, 'docs', 'plans', 'MIGRATION_LEDGER.md'),
  })
  console.log(`migration-integrity gate: ${migrationAudit.migrationCount} files, 0 unapproved numeric collisions`)
} catch (error) {
  console.error(String(error.message))
  process.exit(2)
}

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
const version = (await db.query('select version()')).rows[0].version.split(',')[0]
console.log(version)

try {
  await db.exec(readFileSync(PRELUDE_PATH, 'utf8'))
} catch (e) {
  console.error(`\nPRELUDE FAILED — ${String(e.message).split('\n')[0]}`)
  console.error('supabase/pglite-prelude.sql is what stands in for the Supabase environment.')
  process.exit(2)
}

let files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
if (from) files = files.filter((f) => f.slice(0, 4) >= from)

const failures = []
let applied = 0

for (const f of files) {
  try {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'))
    applied++
  } catch (e) {
    const msg = String(e.message).split('\n')[0]
    failures.push({ f, msg })
    console.log(`  FAIL  ${f}\n          ${msg}`)
    // Each migration carries its own begin/commit, so a failure leaves the
    // session in an aborted transaction and every later file would report the
    // same cascade rather than its own result.
    try { await db.exec('rollback') } catch { /* not in a transaction */ }
    if (stopFirst) break
  }
}

// ── the view-leak gate ────────────────────────────────────────────────────────
//
// One invariant, no allow-list: no view in `public` may be readable by `anon`.
//
// It is deliberately not "the three views the audit named". An allow-list passes
// the moment someone adds a fourth leaky view, which is the failure this exists to
// catch, and it goes stale silently — nobody edits a list they don't know exists.
// The list is derived from `pg_class` on every run, so a new view is covered the
// day it is created and the check cannot be forgotten on the way in.
//
// ## Why this can be measured here at all
//
// Because `supabase/pglite-prelude.sql:49` runs
// `alter default privileges in schema public grant all on tables to anon, …`
// BEFORE any migration. That is what Supabase does, so every view this chain
// creates is anon-readable unless a migration revokes it — which is exactly the
// condition that produced the 3 Oct audit findings. Without that line the gate
// would pass for the wrong reason and mean nothing.
//
// ## It checks the GRANT, not the rows
//
// A view can return zero rows and still be a hole; a view can return rows and be
// correct for the roles meant to read it. So this asks `has_table_privilege`,
// which is the thing that must be false. Row-level predicates on the three
// offending views are a second line of defence, asserted by 0148's own
// post-conditions — this gate does not attempt to replace them, because "the view
// filters" and "the view is not reachable" are different guarantees and only one
// of them survives a later migration that forgets the predicate.
async function auditAnonViewReads(db) {
  const { rows } = await db.query(`
    select c.relname as view
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'v'
      and has_table_privilege('anon', c.oid, 'SELECT')
    order by c.relname
  `)
  const total = await db.query(`
    select count(*)::int as n
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'v'
  `)
  const leaked = rows.map((r) => r.view).filter((v) => !ALLOWED_ANON_VIEWS.has(v))
  return { leaked, checked: total.rows[0].n }
}

// ── the view-write gate ──────────────────────────────────────────────────────
//
// Invariant: no view in `public` takes INSERT, UPDATE, DELETE or TRUNCATE from
// `anon` or `authenticated`. A simple view is auto-updatable and runs the write
// as its owner (`postgres`, BYPASSRLS), so a write grant on a view is a write
// past RLS. 0095 closed this on 6 Sep; views made after it were born writable
// again (Supabase default privileges cannot single out views) until 0292.
// It also checks the views that must stay security_invoker (0292): a later
// CREATE OR REPLACE VIEW that drops the option puts back a view with no row
// predicate.
const INVOKER_VIEWS = ['external_holds_v']
async function auditViewWrites(db) {
  const { rows } = await db.query(`
    select c.relname || ' (' || r.role || ' ' || p.priv || ')' as hole
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('anon'), ('authenticated')) r(role)
    cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p(priv)
    where n.nspname = 'public'
      and c.relkind in ('v', 'm')
      and has_table_privilege(r.role, c.oid, p.priv)
    order by 1
  `)
  const inv = await db.query(
    `select c.relname as view
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'v'
       and c.relname = any($1::text[])
       and not coalesce('security_invoker=true' = any (c.reloptions), false)`,
    [INVOKER_VIEWS],
  )
  return { writable: rows.map((r) => r.hole), notInvoker: inv.rows.map((r) => r.view) }
}

// ── the function-leak gate ───────────────────────────────────────────────────
//
// Invariant: no mutating, definer, or business RPC in `public` may be executable
// by `anon`.
// anon may only execute:
//   - auth_* session/role inspection helpers used by RLS
//   - pure mathematical calculators (invoice_vat_amount, etc.)
//   - public workflow navigation helpers (next_booking_stage, retired_stage_to_canonical)
async function auditAnonFunctionExecution(db) {
  const { rows } = await db.query(`
    select
      p.proname as fn,
      pg_get_function_identity_arguments(p.oid) as args,
      p.prosecdef as is_definer,
      p.provolatile as volatility
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype <> 'trigger'::regtype
      and has_function_privilege('anon', p.oid, 'execute')
    order by p.proname;
  `)

  const leaked = rows.filter((r) => !ALLOWED_ANON_FUNCTIONS.has(r.fn))
  return { leaked: leaked.map((r) => `${r.fn}(${r.args})`), checked: rows.length }
}

// Trigger functions are never meant to be called over /rest/v1/rpc. PostgreSQL does not check
// EXECUTE when it fires a trigger, so anon needs no grant on them (0278). The Supabase advisor
// flags any that anon can execute (anon_security_definer_function_executable).
async function auditAnonTriggerExecution(db) {
  const { rows } = await db.query(`
    select p.proname as fn
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype = 'trigger'::regtype
      and has_function_privilege('anon', p.oid, 'execute')
    order by p.proname;
  `)
  const total = await db.query(`
    select count(*)::int as n from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype
  `)
  return { leaked: rows.map((r) => r.fn), checked: total.rows[0].n }
}

async function auditSecurityDefinerSearchPath(db) {
  const { rows } = await db.query(`
    SELECT p.proname, n.nspname, p.proconfig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true;
  `)
  const unpinned = rows.filter((r) => {
    const config = r.proconfig || []
    return !config.some((c) => c.toLowerCase().startsWith('search_path='))
  })
  return { unpinned: unpinned.map((r) => r.proname), checked: rows.length }
}

// ── staff-only booking-clash tables ──────────────────────────────────────────
// Supabase's public-table defaults grant far more than SELECT to browser roles.
// RLS prevents unauthorized row reads, but TRUNCATE is outside RLS altogether.
// Assert BOTH explicit ACL minimization and role-scoped RLS on the real PGlite
// migration chain. This is offline verification, NOT a hosted JWT/API test.
async function auditClashTableIsolation(db) {
  const required = [
    ['extension_clash_decisions', 'extension_clash_decisions_select'],
    ['booking_at_risk', 'booking_at_risk_select'],
    ['client_account_credits', 'client_account_credits_select'],
  ]
  const { rows } = await db.query(`
    select c.relname as table_name, c.relrowsecurity as rls_enabled,
      has_table_privilege('anon', c.oid, 'SELECT') as anon_read,
      has_table_privilege('authenticated', c.oid, 'SELECT') as signed_in_read,
      has_table_privilege('authenticated', c.oid, 'INSERT') as signed_in_insert,
      has_table_privilege('authenticated', c.oid, 'UPDATE') as signed_in_update,
      has_table_privilege('authenticated', c.oid, 'DELETE') as signed_in_delete,
      has_table_privilege('authenticated', c.oid, 'TRUNCATE') as signed_in_truncate,
      has_table_privilege('authenticated', c.oid, 'REFERENCES') as signed_in_references,
      has_table_privilege('authenticated', c.oid, 'TRIGGER') as signed_in_trigger
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname='public'
      and c.relname in ('extension_clash_decisions','booking_at_risk','client_account_credits')
      and c.relkind in ('r','p')
  `)
  const predicates = (await db.query(`
    select tablename, policyname, qual
    from pg_policies
    where schemaname='public'
      and policyname in ('extension_clash_decisions_select','booking_at_risk_select','client_account_credits_select')
  `)).rows
  const violations = []
  for (const [table, name] of required) {
    const row = rows.find((r) => r.table_name === table)
    const predicate = predicates.find((p) => p.tablename === table && p.policyname === name)
    if (!row) { violations.push(table + ': missing table'); continue }
    if (!row.rls_enabled) violations.push(table + ': RLS disabled')
    if (row.anon_read) violations.push(table + ': anon SELECT granted')
    if (!row.signed_in_read) violations.push(table + ': staff SELECT grant missing')
    for (const privilege of ['insert','update','delete','truncate','references','trigger']) {
      if (row['signed_in_' + privilege]) violations.push(table + ': authenticated ' + privilege.toUpperCase() + ' granted')
    }
    const qual = String(predicate?.qual ?? '')
    if (!qual.includes('auth_user_role()') || /\btrue\b/i.test(qual) || /['"]Client['"]/i.test(qual)) {
      violations.push(table + ': SELECT policy is not limited to approved staff roles')
    }
  }
  return { checked: required.length, violations }
}

// ── public catalogue availability privacy gate ──────────────────────────────
// One-use synthetic records in a rollback-only transaction. We exercise the
// real anonymous SECURITY DEFINER RPC after applying the complete migration
// chain. PGlite does not substitute for a hosted JWT/PostgREST acceptance test.
async function auditPublicAvailabilityVisibility(db) {
  const violations = []
  let checked = 0
  try {
    await db.exec('begin')
    const products = (await db.query(
      'select id from public.products order by id limit 4',
    )).rows
    if (products.length < 4) throw new Error('four fixture products are required')

    const [visible, hidden, bundleOnly, inactive] = products.map((p) => p.id)
    const productCases = [
      [visible, true, false, true],
      [hidden, false, false, true],
      [bundleOnly, true, true, true],
      [inactive, true, false, false],
    ]
    for (const [id, showOnline, bundleOnlyFlag, active] of productCases) {
      await db.query(
        `update public.products
           set show_online=$2, online_bundle_only=$3, is_active=$4, daily_rate=100
         where id=$1`,
        [id, showOnline, bundleOnlyFlag, active],
      )
    }

    const publishedBundle = (await db.query(
      `insert into public.bundles
         (client_uuid,bundle_code,name,daily_rate,show_online,is_active)
       values (gen_random_uuid(),'PUBLIC-AVAIL-TEST-01','Public QA bundle',100,true,true)
       returning id`,
    )).rows[0].id
    const hiddenBundle = (await db.query(
      `insert into public.bundles
         (client_uuid,bundle_code,name,daily_rate,show_online,is_active)
       values (gen_random_uuid(),'PUBLIC-AVAIL-TEST-02','Hidden QA bundle',100,false,true)
       returning id`,
    )).rows[0].id
    // A bundle-only component must be counted within the published bundle,
    // but its UUID must not independently reveal a schedule to an anonymous user.
    await db.query(
      `insert into public.bundle_items (client_uuid,bundle_id,product_id,quantity,days)
       values (gen_random_uuid(),$1,$2,1,1)`,
      [publishedBundle, bundleOnly],
    )
    await db.query(
      `insert into public.bundle_items (client_uuid,bundle_id,product_id,quantity,days)
       values (gen_random_uuid(),$1,$2,1,1)`,
      [hiddenBundle, hidden],
    )

    await db.exec('set role anon')
    const cases = [
      ['published product', visible, true],
      ['unpublished product', hidden, false],
      ['bundle-only standalone product', bundleOnly, false],
      ['inactive product', inactive, false],
      ['published bundle with private component', publishedBundle, true],
      ['unpublished bundle', hiddenBundle, false],
      ['unknown UUID', '00000000-0000-4000-8000-000000000001', false],
    ]
    for (const [name, id, shouldReturn] of cases) {
      const { rows } = await db.query(
        'select * from public.public_availability(array[$1::uuid], current_date+1, current_date+1)',
        [id],
      )
      checked++
      const ok = shouldReturn
        ? rows.length === 1 && rows[0].product_id === id &&
          typeof rows[0].available === 'boolean' &&
          Object.keys(rows[0]).sort().join(',') === 'available,day,product_id'
        : rows.length === 0
      if (!ok) violations.push(name + ': unexpected anonymous availability response')
    }
  } catch (e) {
    violations.push('privacy regression probe failed: ' + String(e.message).split('\n')[0])
  } finally {
    try { await db.exec('reset role') } catch { /* an aborted transaction resets on rollback */ }
    try { await db.exec('rollback') } catch { /* transaction already finished */ }
  }
  return { checked, violations }
}

const viewAudit = await auditAnonViewReads(db)
const viewWriteAudit = !from ? await auditViewWrites(db) : { writable: [], notInvoker: [] }
const funcAudit = await auditAnonFunctionExecution(db)
const triggerAudit = await auditAnonTriggerExecution(db)
const definerAudit = await auditSecurityDefinerSearchPath(db)
const clashAudit = !from ? await auditClashTableIsolation(db) : { checked: 0, violations: [] }
const catalogueAudit = !from && failures.length === 0
  ? await auditPublicAvailabilityVisibility(db)
  : { checked: 0, violations: [] }

console.log(`\n${applied}/${files.length} applied, ${failures.length} failed`)

console.log(
  `\nview-leak gate: ${viewAudit.checked} public view(s) checked, ` +
    `${viewAudit.leaked.length} readable by anon`,
)
if (viewAudit.leaked.length) {
  console.log('\n  anon holds SELECT on views that must not be reachable without a session:')
  for (const v of viewAudit.leaked) console.log(`    ${v}`)
  console.log(
    '\n  Supabase grants every new table and view to anon by default\n' +
      '  (pglite-prelude.sql:49 reproduces it). A view that is meant to be read by a\n' +
      '  signed-in session therefore needs an explicit revoke, not merely a row\n' +
      '  predicate — and 0148 states that revoke for all views in public.',
  )
}

console.log(
  `view-write gate: ${viewWriteAudit.writable.length} view write grant(s) for anon/authenticated, ` +
    `${viewWriteAudit.notInvoker.length} required security_invoker view(s) missing the option`,
)
for (const h of viewWriteAudit.writable) console.log(`    writable: ${h}`)
for (const v of viewWriteAudit.notInvoker) console.log(`    not security_invoker: ${v}`)
if (viewWriteAudit.writable.length) {
  console.log(
    '\n  A view that is created or recreated must revoke insert, update, delete and\n' +
      '  truncate from anon, authenticated and public (see 0095 and 0292).',
  )
}

console.log(
  `function-leak gate: ${funcAudit.checked} public function(s) executable by anon, ` +
    `${funcAudit.leaked.length} unauthorized`,
)
if (funcAudit.leaked.length) {
  console.log('\n  anon holds EXECUTE on functions that must not be reachable without a session:')
  for (const fn of funcAudit.leaked) console.log(`    ${fn}`)
  console.log(
    '\n  Mutating and sensitive RPCs must have execute revoked from anon and public.\n' +
      '  Only authenticated users may execute business RPCs.',
  )
}

console.log(
  `trigger-rpc gate: ${triggerAudit.checked} public trigger function(s) checked, ` +
    `${triggerAudit.leaked.length} executable by anon`,
)
if (triggerAudit.leaked.length) {
  console.log('\n  anon holds EXECUTE on trigger functions (revoke from anon and public, see 0278):')
  for (const fn of triggerAudit.leaked) console.log(`    ${fn}`)
}

console.log(
  `definer-hygiene gate: ${definerAudit.checked} definer function(s) checked, ` +
    `${definerAudit.unpinned.length} without pinned search_path`,
)
if (definerAudit.unpinned.length) {
  console.log('\n  SECURITY DEFINER functions must pin search_path to prevent escalation:')
  for (const fn of definerAudit.unpinned) console.log(`    ${fn}`)
}

console.log(
  `clash/RLS gate: ${clashAudit.checked} staff-only table(s) checked, ${clashAudit.violations.length} violations`,
)
for (const violation of clashAudit.violations) console.log('  ' + violation)

console.log(
  `public-catalogue privacy gate: ${catalogueAudit.checked} anonymous cases checked, ` +
    `${catalogueAudit.violations.length} violations`,
)
for (const violation of catalogueAudit.violations) console.log('  ' + violation)

await db.close()

if (failures.length) {
  console.log('\nFailures:')
  for (const x of failures) console.log(`  ${x.f}\n     ${x.msg}`)
  process.exit(1)
}
if (viewAudit.leaked.length) {
  console.log('\nThe chain builds, and it still leaks views to anon. Both are reported; neither cancels the other.')
  process.exit(1)
}
if (viewAudit.checked === 0) {
  // A gate that passes because it examined nothing is not a gate. If the chain
  // ever produced zero views this would be a broken prelude, not a clean bill.
  console.log('\nNo public views exist, so the view leak gate proved nothing. Treat this as a failure.')
  process.exit(1)
}
if (viewWriteAudit.writable.length || viewWriteAudit.notInvoker.length) {
  console.log('\nThe chain builds, and a view still takes writes from an API role or lost security_invoker.')
  process.exit(1)
}
if (funcAudit.leaked.length) {
  console.log('\nThe chain builds, and it still leaks RPC functions to anon. Both are reported; neither cancels the other.')
  process.exit(1)
}
if (triggerAudit.leaked.length && !from) {
  console.log('\nThe chain builds, and anon can still execute trigger functions over RPC.')
  process.exit(1)
}
if (definerAudit.unpinned.length) {
  console.log('\nThe chain builds, and it still contains unpinned SECURITY DEFINER functions.')
  process.exit(1)
}
if (clashAudit.violations.length) {
  console.log('\nStaff-only clash and credit tables violate RLS or least-privilege ACL requirements.')
  process.exit(1)
}
if (catalogueAudit.violations.length) {
  console.log('\nAnonymous catalogue availability reveals unpublished items or the runtime probe failed.')
  process.exit(1)
}
const pgliteResult = {
  ...finishVerification(verificationStart, ROOT, !from),
  applied,
  total: files.length,
  failed: failures.length,
  views_checked: viewAudit.checked,
  views_leaked: viewAudit.leaked.length,
  view_write_grants: viewWriteAudit.writable.length,
  trigger_functions_checked: triggerAudit.checked,
  trigger_functions_anon_executable: triggerAudit.leaked.length,
  clash_tables_checked: clashAudit.checked,
  clash_acl_rls_violations: clashAudit.violations.length,
  catalogue_privacy_cases_checked: catalogueAudit.checked,
  catalogue_privacy_violations: catalogueAudit.violations.length,
  at: new Date().toISOString(),
}
writeFileSync(join(ROOT, '.pglite-result.json'), JSON.stringify(pgliteResult, null, 2))
console.log('The chain builds from scratch, no view is readable by anon, no unauthorized RPC is executable by anon, and all definer search_paths are pinned.')
