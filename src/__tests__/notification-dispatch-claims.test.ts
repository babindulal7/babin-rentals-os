import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import * as fs from 'node:fs'
import * as path from 'node:path'

describe('notification dispatch claims — isolated SQL candidate', () => {
  let db: PGlite
  const a = 'b0000000-0000-4000-8000-000000000801'
  const b = 'b0000000-0000-4000-8000-000000000802'
  beforeAll(async () => {
    db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
    const root = process.cwd()
    await db.exec(fs.readFileSync(path.join(root,'supabase/pglite-prelude.sql'),'utf8'))
    const dir = path.join(root,'supabase/migrations')
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(fs.readFileSync(path.join(dir,f),'utf8'))
    await db.exec(fs.readFileSync(path.join(root,'docs/security/notification-dispatch-claims-draft.sql'),'utf8'))
  },120_000)
  afterAll(async () => { await db?.close() })
  const claim = async (channel: string, event: string, recipient: string) => (await db.query<{ claimed: boolean }>('select public.claim_notification_dispatch($1,$2,$3) as claimed',[channel,event,recipient])).rows[0]?.claimed
  it('admits the first attempt only, including repeated requests and distinct recipients', async () => {
    try {
      await db.exec('set role service_role')
      expect(await claim('morning_digest','2026-12-01',a)).toBe(true)
      expect(await claim('morning_digest','2026-12-01',a)).toBe(false)
      expect(await claim('morning_digest','2026-12-01',b)).toBe(true)
      expect(await claim('morning_digest','2026-12-02',a)).toBe(true)
      expect(await claim('push','2026-12-01',a)).toBe(true)
      const calls = await Promise.all(Array.from({length:8},()=>claim('push','event-unique',b)))
      expect(calls.filter(Boolean)).toHaveLength(1)
      await expect(claim('unknown','event',a)).rejects.toThrow(/check constraint/i)
      await expect(claim('push','',a)).rejects.toThrow(/check constraint/i)
    } finally { await db.exec('reset role') }
  })
  it.each(['anon','authenticated'])('rejects claim RPC and direct ledger reads for %s', async role => {
    try {
      await db.exec('set role ' + role)
      await expect(claim('push','unauthorized',a)).rejects.toThrow(/permission denied/i)
      await expect(db.query('select * from public.notification_dispatch_claims')).rejects.toThrow(/permission denied/i)
    } finally { await db.exec('reset role') }
  })
  it('service cannot delete claims to enable an accidental replay', async () => {
    try {
      await db.exec('set role service_role')
      await expect(db.exec('delete from public.notification_dispatch_claims')).rejects.toThrow(/permission denied/i)
    } finally { await db.exec('reset role') }
  })
})
