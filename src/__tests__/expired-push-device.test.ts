import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import * as fs from 'node:fs'
import * as path from 'node:path'

describe('expired push subscription — isolated service guard', () => {
  let db: PGlite
  const id = 'b0000000-0000-4000-8000-000000000901'
  const other = 'b0000000-0000-4000-8000-000000000902'
  const old = '2026-12-01T00:00:00.123456Z'
  const renewed = '2026-12-01T00:00:01.234567Z'
  beforeAll(async () => {
    db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
    const root = process.cwd()
    await db.exec(fs.readFileSync(path.join(root,'supabase/pglite-prelude.sql'),'utf8'))
    const dir = path.join(root,'supabase/migrations')
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(fs.readFileSync(path.join(dir,f),'utf8'))
    await db.exec(fs.readFileSync(path.join(root,'docs/security/push-subscription-ownership-draft.sql'),'utf8'))
    await db.exec(fs.readFileSync(path.join(root,'docs/security/expired-push-device-draft.sql'),'utf8'))
    const users = await db.query<{ id: string }>('select id from public.users order by id limit 1')
    expect(users.rows).toHaveLength(1)
    for (const sid of [id,other]) await db.query(
      'insert into public.push_subscriptions(id,user_id,endpoint,p256dh,auth,updated_at) values ($1,$2,$3,$4,$5,$6::timestamptz)',
      [sid,users.rows[0]!.id,'https://example.invalid/' + sid,'synthetic-key','synthetic-auth',old]
    )
  },120_000)
  afterAll(async () => { await db?.close() })
  const deactivate = async (sid: string, version: string, status: number) => (await db.query<{ changed: boolean }>('select public.deactivate_expired_push_subscription($1,$2,$3) as changed',[sid,version,status])).rows[0]?.changed
  it('only trusted service can deactivate an exact observed version for terminal failures', async () => {
    try {
      await db.exec('set role service_role')
      expect(await deactivate(id,old,429)).toBe(false)
      expect(await deactivate(id,old,500)).toBe(false)
      expect(await deactivate(id,old,410)).toBe(true)
      expect(await deactivate(id,old,410)).toBe(false)
    } finally { await db.exec('reset role') }
    const rows = await db.query<{ is_active: boolean }>('select is_active from public.push_subscriptions where id=$1',[id])
    expect(rows.rows[0]?.is_active).toBe(false)
  })
  it('a delayed provider response cannot deactivate a renewed subscription', async () => {
    await db.query('update public.push_subscriptions set updated_at=$2::timestamptz where id=$1',[other,renewed])
    try {
      await db.exec('set role service_role')
      expect(await deactivate(other,old,404)).toBe(false)
    } finally { await db.exec('reset role') }
    const rows = await db.query<{ is_active: boolean }>('select is_active from public.push_subscriptions where id=$1',[other])
    expect(rows.rows[0]?.is_active).toBe(true)
  })
  it.each(['anon','authenticated'])('denies direct deactivation RPC for %s', async role => {
    try {
      await db.exec('set role ' + role)
      await expect(deactivate(other,renewed,410)).rejects.toThrow(/permission denied/i)
    } finally { await db.exec('reset role') }
  })
})
