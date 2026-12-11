import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

let db: PGlite
const key = 'a'.repeat(64)
const other = 'b'.repeat(64)
const consume = async (scope: string, hash = key) => {
  const { rows } = await db.query<{ allowed: boolean }>(
    'select public.consume_online_rate_limit($1,$2) as allowed', [scope, hash])
  return rows[0]!.allowed
}
const asRole = async (role: 'service_role' | 'anon' | 'authenticated', fn: () => Promise<unknown>) => {
  await db.exec('set role ' + role)
  try { return await fn() } finally { await db.exec('reset role') }
}

describe('T7-09 durable rate limit review draft (disposable only)', () => {
  beforeEach(async () => {
    db = await PGlite.create()
    await db.exec('create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;')
    await db.exec(readFileSync('docs/security/online-rate-limits-draft.sql', 'utf8'))
  })
  afterEach(async () => { await db?.close() })

  it.each([['otp_email',5], ['otp_ip',20], ['submit_account',10], ['pay_request',5]] as const)(
    'enforces the approved %s ceiling across calls', async (scope, ceiling) => {
      await asRole('service_role', async () => {
        for (let n = 0; n < ceiling; n++) expect(await consume(scope)).toBe(true)
        expect(await consume(scope)).toBe(false)
        expect(await consume(scope, other)).toBe(true)
      })
    })

  it('uses a rolling window, independent scopes and a database clock', async () => {
    await db.query("insert into public.online_rate_limits(scope,subject_hash,accepted_at) values ('otp_email',$1,array_fill(clock_timestamp()-interval '61 minutes',array[5]))",[key])
    await asRole('service_role', async () => {
      expect(await consume('otp_email')).toBe(true)
      for (let n = 0; n < 4; n++) expect(await consume('otp_email')).toBe(true)
      expect(await consume('otp_email')).toBe(false)
      expect(await consume('otp_ip')).toBe(true)
    })
  })

  it.each(['anon','authenticated'] as const)('denies %s both RPC and table access', async role => {
    await asRole(role, async () => {
      await expect(consume('otp_email')).rejects.toMatchObject({code:'42501'})
      await expect(db.query('select * from public.online_rate_limits')).rejects.toMatchObject({code:'42501'})
      await expect(db.query("insert into public.online_rate_limits(scope,subject_hash) values ('otp_email',$1)",[key])).rejects.toMatchObject({code:'42501'})
    })
  })

  it('rejects invalid scope and raw subject input', async () => {
    await asRole('service_role', async () => {
      await expect(consume('unknown')).rejects.toMatchObject({code:'22023'})
      await expect(consume('otp_email','synthetic@example.invalid')).rejects.toMatchObject({code:'22023'})
    })
  })
})
