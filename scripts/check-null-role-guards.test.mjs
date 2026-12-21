/**
 * node --test scripts/check-null-role-guards.test.mjs
 *
 * Regression for bug-review 2026-12-15 #34: the analysis behind
 * check-null-role-guards.mjs must catch the two real bugs it exists for, using
 * their real pre-fix bodies from the migration chain:
 *   - 0209's create_calendar_feed_token (NULL-unsafe `v_role not in (`, fixed by 0275);
 *   - 0218's process_due_client_message_events (definer, granted to
 *     authenticated, no caller check; bug-review #1, fixed by 0305).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { analyse, findNullUnsafeRoleGuards, hasCallerCheck } from './null-role-guards.mjs'

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'migrations')

/** Body of the first `create or replace function public.<name>(` in a migration, up to its closing `$$;`. */
function bodyOf(file, name) {
  const sql = readFileSync(join(MIGRATIONS, file), 'utf8')
  const start = sql.search(new RegExp(`create or replace function public\\.${name}\\(`, 'i'))
  assert.ok(start >= 0, `${name} not found in ${file}`)
  const end = sql.indexOf('$$;', start)
  return sql.slice(start, end + 3)
}

const row = (signature, src, extra = {}) => ({
  signature,
  src,
  definer: true,
  authenticatedCanExecute: true,
  returnsTrigger: false,
  ...extra,
})

test('flags the pre-0275 NULL-unsafe role guard of create_calendar_feed_token (0209)', () => {
  const found = findNullUnsafeRoleGuards(bodyOf('0209_calendar_feed_tokens.sql', 'create_calendar_feed_token'))
  assert.ok(found.length > 0, 'the 0209 guard must be reported')
  assert.equal(found[0].variable, 'v_role')
})

test('accepts NULL-safe guards', () => {
  const safe = [
    "begin if coalesce(v_role, '') not in ('Owner') then raise exception 'no'; end if; end",
    "begin if v_role is null or v_role not in ('Owner') then raise exception 'no'; end if; end",
    "begin select primary_role into v_role from users where id = auth.uid(); if not found or v_role not in ('Owner') then raise exception 'no'; end if; end",
    "declare v_role system_role := auth_user_role(); begin if v_role not in ('Owner') then raise exception 'no'; end if; end",
    "begin -- v_role not in ('Owner') only in a comment\n return 1; end",
  ]
  for (const src of safe) assert.deepEqual(findNullUnsafeRoleGuards(src), [], src)
})

test('flags NULL-unsafe <> and != comparisons on a role read from users', () => {
  const src = "begin select u.primary_role into v_caller_role from users u where u.id = auth.uid(); if v_caller_role <> 'Owner' then raise exception 'no'; end if; end"
  assert.equal(findNullUnsafeRoleGuards(src).length, 1)
})

test('flags the pre-0305 process_due_client_message_events (bug-review #1, 0218)', () => {
  const src = bodyOf('0218_client_message_events.sql', 'process_due_client_message_events')
  assert.equal(hasCallerCheck(src), false)
  const result = analyse([row('process_due_client_message_events(integer)', src)])
  assert.deepEqual(result.unguarded.map((f) => f.signature), ['process_due_client_message_events(integer)'])
})

test('recognizes the request_jwt_role helper used by payment_creation_allowed (0320)', () => {
  const src = bodyOf('0320_sweep_2026_12_18_fixes.sql', 'payment_creation_allowed')
  assert.equal(hasCallerCheck(src), true)
  const result = analyse([row('payment_creation_allowed()', src)])
  assert.deepEqual(result.unguarded, [])
})

test('does not flag a definer RPC that checks its caller, a revoked one, or a trigger function', () => {
  const unguarded = "begin update t set x = 1; end"
  const result = analyse([
    row('guarded()', "begin if not auth_is_staff() then raise exception 'no'; end if; update t set x = 1; end"),
    row('jwt_role()', "declare r text := coalesce(nullif(public.request_jwt_role(), ''), current_user); begin return r = 'service_role'; end"),
    row('revoked()', unguarded, { authenticatedCanExecute: false }),
    row('invoker()', unguarded, { definer: false }),
    row('trg()', unguarded, { returnsTrigger: true }),
  ])
  assert.deepEqual(result.unguarded, [])
})

test('an overload that forwards to a guarded same-named function is guarded', () => {
  const result = analyse([
    row('cancel_booking(jsonb)', "begin v_role := auth_user_role(); end"),
    row('cancel_booking(uuid,text)', "begin return public.cancel_booking(jsonb_build_object('id', p_id)); end"),
  ])
  assert.deepEqual(result.unguarded, [])
})

test('the allow-list passes listed functions and reports stale entries', () => {
  const result = analyse(
    [row('public_thing()', 'begin return 1; end'), row('now_guarded()', 'begin perform auth_user_id(); end')],
    { 'public_thing()': 'public by design', 'now_guarded()': 'old reason', 'gone()': 'old reason' },
  )
  assert.deepEqual(result.unguarded, [])
  assert.deepEqual(result.staleAllow, ['gone()', 'now_guarded()'])
})
