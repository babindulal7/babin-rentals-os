import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import * as fs from 'node:fs'
import * as path from 'node:path'
describe('push subscription ownership — isolated review draft', () => {
  let db: PGlite
  let first: string
  let second: string
  const endpoint = 'https://push.example.invalid/ownership-test'
  beforeAll(async () => {
    db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
    const root = process.cwd()
    await db.exec(fs.readFileSync(path.join(root, 'supabase/pglite-prelude.sql'), 'utf8'))
    const dir = path.join(root, 'supabase/migrations')
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
      await db.exec(fs.readFileSync(path.join(dir, f), 'utf8'))
    }
    await db.exec(fs.readFileSync(path.join(root, 'docs/security/push-subscription-ownership-draft.sql'), 'utf8'))
    const users = await db.query<{ id: string }>("select id from public.users where is_active = true and primary_role::text in ('Warehouse', 'Technician', 'Driver') order by id limit 2")
    first = users.rows[0]!.id
    second = users.rows[1]!.id
    expect(first).not.toBe(second)
  }, 120_000)
  afterAll(async () => { await db?.close() })
  async function asUser(id: string) {
    await db.exec('reset role')
    await db.query("select set_config('app.current_user_id', $1, false), set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', 'authenticated', false), set_config('request.jwt.claims', $2, false)", [id, JSON.stringify({ sub: id, role: 'authenticated', aal: 'aal1' })])
    await db.exec('set role authenticated')
  }
  const register = () => db.query<{ user_id: string }>("select (public.register_push_subscription(gen_random_uuid(), $1, 'synthetic-key', 'synthetic-auth', null, null)).user_id", [endpoint])
  it('allows same-owner renewal but denies another account and direct table access', async () => {
    try {
      await asUser(first)
      expect((await register()).rows[0]?.user_id).toBe(first)
      expect((await register()).rows[0]?.user_id).toBe(first)
      await asUser(second)
      await expect(register()).rejects.toThrow(/cannot be registered/i)
      await expect(db.query('select auth from public.push_subscriptions')).rejects.toThrow(/permission denied/i)
      await expect(db.query('update public.push_subscriptions set is_active = false')).rejects.toThrow(/permission denied/i)
    } finally { await db.exec('reset role') }
    const row = await db.query<{ user_id: string; is_active: boolean }>('select user_id, is_active from public.push_subscriptions where endpoint = $1', [endpoint])
    expect(row.rows[0]).toEqual({ user_id: first, is_active: true })
  })
  it('preserves authenticated device RPCs and masked view access', async () => {
    const g = await db.query("select has_table_privilege('authenticated','public.push_subscriptions_v','SELECT') as view_access, has_function_privilege('authenticated','public.register_push_subscription(uuid,text,text,text,text,text)','EXECUTE') as register, has_function_privilege('authenticated','public.unregister_push_subscription(text)','EXECUTE') as unregister, has_table_privilege('authenticated','public.push_subscriptions','SELECT') as raw_access")
    expect(g.rows[0]).toEqual({ view_access: true, register: true, unregister: true, raw_access: false })
  })
})
