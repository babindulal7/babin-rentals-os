import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import * as fs from 'node:fs'
import * as path from 'node:path'

describe('push dispatch RPC least privilege — isolated proposed grant repair', () => {
  let db: PGlite
  const signature = 'public.get_push_notifications_for_event(text,jsonb)'
  beforeAll(async () => {
    db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
    await db.exec(fs.readFileSync(path.join(process.cwd(), 'supabase/pglite-prelude.sql'), 'utf8'))
    const dir = path.join(process.cwd(), 'supabase/migrations')
    for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
      await db.exec(fs.readFileSync(path.join(dir, file), 'utf8'))
    }
    // Review draft is exercised ONLY in this ephemeral database.
    await db.exec(fs.readFileSync(path.join(process.cwd(), 'docs/security/push-rpc-least-privilege-draft.sql'), 'utf8'))
  }, 120_000)
  afterAll(async () => { await db?.close() })

  it.each(['anon', 'authenticated'])('removes effective EXECUTE from %s', async role => {
    const result = await db.query<{ allowed: boolean }>(
      "select has_function_privilege($1, $2, 'EXECUTE') as allowed", [role, signature]
    )
    expect(result.rows[0]?.allowed).toBe(false)
  })
  it.each(['anon', 'authenticated'])('rejects actual SQL invocation under %s', async role => {
    try {
      await db.exec('set role ' + role)
      await expect(db.query("select * from public.get_push_notifications_for_event('late_return', '{}'::jsonb)"))
        .rejects.toThrow(/permission denied/i)
    } finally {
      await db.exec('reset role')
    }
  })
  it('preserves trusted service execution and authenticated device management', async () => {
    const result = await db.query<{ dispatch: boolean; register: boolean; unregister: boolean; view_access: boolean }>(
      "select has_function_privilege('service_role', $1, 'EXECUTE') as dispatch, has_function_privilege('authenticated', 'public.register_push_subscription(uuid,text,text,text,text,text)', 'EXECUTE') as register, has_function_privilege('authenticated', 'public.unregister_push_subscription(text)', 'EXECUTE') as unregister, has_table_privilege('authenticated', 'public.push_subscriptions_v', 'SELECT') as view_access",
      [signature]
    )
    expect(result.rows[0]).toEqual({ dispatch: true, register: true, unregister: true, view_access: true })
  })
})
