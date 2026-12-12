import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import * as fs from 'node:fs'
import * as path from 'node:path'

/**
 * R-1212.11 — the database agrees with the Settings grid (0286, 0287, 0290).
 * Runs the whole migration chain in PGlite and signs in as each role.
 */
describe('Settings database locks — R-1212.11 (0286, 0287, 0290)', () => {
  let db: PGlite
  let branchId: string
  const ids = {
    Owner: 'c0000000-0000-4000-8000-000000001201',
    Manager: 'c0000000-0000-4000-8000-000000001202',
    Coordinator: 'c0000000-0000-4000-8000-000000001203',
    Accounts: 'c0000000-0000-4000-8000-000000001204',
    Warehouse: 'c0000000-0000-4000-8000-000000001205',
    Technician: 'c0000000-0000-4000-8000-000000001206',
  } as const
  type Role = keyof typeof ids
  const stranger = 'c0000000-0000-4000-8000-000000001299'

  beforeAll(async () => {
    db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
    const root = process.cwd()
    await db.exec(fs.readFileSync(path.join(root, 'supabase/pglite-prelude.sql'), 'utf8'))
    const dir = path.join(root, 'supabase/migrations')
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
      await db.exec(fs.readFileSync(path.join(dir, f), 'utf8'))
    }
    const branch = await db.query<{ id: string }>('select id from public.branches order by created_at limit 1')
    expect(branch.rows).toHaveLength(1)
    branchId = branch.rows[0]!.id
    await db.query(
      "update public.branches set address = 'Boudha', phone = '+977-1-4000000', email = 'desk@example.invalid', pan_vat_no = '600000001' where id = $1",
      [branchId],
    )
    let index = 0
    for (const [role, id] of Object.entries(ids)) {
      index += 1
      const email = 'lock-' + role.toLowerCase() + '@example.invalid'
      await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email])
      await db.query(
        'insert into public.users (id, client_uuid, full_name, email, employee_code, mobile, branch_id, primary_role, is_active) values ($1, gen_random_uuid(), $2, $3, $4, $5, $6, $7, true)',
        [id, role + ' lock fixture', email, 'EMP-LOCK-12' + index, '+977-98000012' + String(index).padStart(2, '0'), branchId, role],
      )
    }
    for (const [key, value] of [
      ['organisationName', 'Lock Test Rentals'],
      ['businessPhone', '+977 9800000000'],
      ['vatNumber', '600000001'],
      ['ownerWhatsappNumber', '+977 9811111111'],
      ['businessDescription', 'Lock test description'],
    ]) {
      await db.query(
        "insert into public.settings (key, value, scope) values ($1, to_jsonb($2::text), 'org') on conflict do nothing",
        [key, value],
      )
    }
  }, 180_000)
  afterAll(async () => { await db?.close() })

  async function as(id: string) {
    await db.exec('reset role')
    await db.query(
      "select set_config('app.current_user_id', '', false), set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', 'authenticated', false), set_config('request.jwt.claims', $2, false)",
      [id, JSON.stringify({ sub: id, role: 'authenticated', aal: 'aal2' })],
    )
    await db.exec('set role authenticated')
  }
  async function asRole(role: Role) { await as(ids[role]) }
  async function signOut() {
    await db.exec('reset role')
    await db.query("select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.role', '', false)")
  }

  describe('number_sequences (0286)', () => {
    it.each(['Owner', 'Manager', 'Accounts'] as Role[])('%s reads the registry', async (role) => {
      try {
        await asRole(role)
        const rows = await db.query('select sequence_key from public.number_sequences')
        expect(rows.rows.length).toBeGreaterThan(0)
      } finally { await signOut() }
    })

    it.each(['Coordinator', 'Warehouse', 'Technician'] as Role[])('%s reads no registry rows', async (role) => {
      try {
        await asRole(role)
        expect((await db.query('select sequence_key from public.number_sequences')).rows).toEqual([])
      } finally { await signOut() }
    })

    it.each(['Owner', 'Warehouse'] as Role[])('%s cannot change a counter directly', async (role) => {
      try {
        await asRole(role)
        await expect(db.query("update public.number_sequences set current_value = 1 where sequence_key = 'booking'"))
          .rejects.toThrow(/permission denied/i)
        await expect(db.query("insert into public.number_sequences (sequence_key, prefix, current_year, current_value, padding, include_year) values ('x', 'X-', 2026, 0, 1, false)"))
          .rejects.toThrow(/permission denied/i)
      } finally { await signOut() }
    })

    it('a floor role still mints numbers through next_document_number', async () => {
      const before = await db.query<{ v: string }>("select current_value::text as v from public.number_sequences where sequence_key = 'transfer'")
      try {
        await asRole('Warehouse')
        const minted = await db.query<{ n: string }>("select public.next_document_number('transfer') as n")
        expect(minted.rows[0]?.n).toMatch(/^TRF-\d+$/)
      } finally { await signOut() }
      const after = await db.query<{ v: string }>("select current_value::text as v from public.number_sequences where sequence_key = 'transfer'")
      expect(BigInt(after.rows[0]!.v)).toBe(BigInt(before.rows[0]!.v) + 1n)
    })

    it('a signed-in caller who is not staff is refused', async () => {
      try {
        await as(stranger)
        await expect(db.query("select public.next_document_number('transfer')")).rejects.toThrow(/only staff/i)
      } finally { await signOut() }
    })

    it('anon cannot execute or read', async () => {
      const r = await db.query<{ exec: boolean; sel: boolean }>(
        "select has_function_privilege('anon', 'public.next_document_number(text)', 'EXECUTE') as exec, has_table_privilege('anon', 'public.number_sequences', 'SELECT') as sel",
      )
      expect(r.rows[0]).toEqual({ exec: false, sel: false })
    })
  })

  describe('settings business details (0287)', () => {
    const read = async () => {
      const rows = await db.query<{ key: string }>("select key from public.settings where scope = 'org' and key in ('organisationName','businessPhone','vatNumber','ownerWhatsappNumber','businessDescription') order by key")
      return rows.rows.map(r => r.key)
    }

    it.each(['Owner', 'Manager', 'Coordinator', 'Accounts'] as Role[])('%s reads all five business details', async (role) => {
      try {
        await asRole(role)
        expect(await read()).toEqual(['businessDescription', 'businessPhone', 'organisationName', 'ownerWhatsappNumber', 'vatNumber'])
      } finally { await signOut() }
    })

    it.each(['Warehouse', 'Technician'] as Role[])('%s reads only the name and phone used in client messages', async (role) => {
      try {
        await asRole(role)
        expect(await read()).toEqual(['businessPhone', 'organisationName'])
      } finally { await signOut() }
    })
  })

  describe('branch contact details (0290)', () => {
    it.each(['Owner', 'Coordinator', 'Warehouse'] as Role[])('%s reads branch id and name but not contact columns', async (role) => {
      try {
        await asRole(role)
        const ok = await db.query<{ name: string }>('select id, name, branch_code, is_active from public.branches where id = $1', [branchId])
        expect(ok.rows).toHaveLength(1)
        for (const col of ['address', 'phone', 'email', 'pan_vat_no']) {
          await expect(db.query('select ' + col + ' from public.branches')).rejects.toThrow(/permission denied/i)
        }
      } finally { await signOut() }
    })

    it.each(['Owner', 'Manager'] as Role[])('%s opens the branch directory with contact details', async (role) => {
      try {
        await asRole(role)
        const rows = await db.query<{ id: string; address: string; pan_vat_no: string }>('select id, address, pan_vat_no from public.get_branch_directory()')
        expect(rows.rows.find(r => r.id === branchId)).toMatchObject({ address: 'Boudha', pan_vat_no: '600000001' })
      } finally { await signOut() }
    })

    it.each(['Coordinator', 'Accounts', 'Warehouse'] as Role[])('%s is refused the branch directory', async (role) => {
      try {
        await asRole(role)
        await expect(db.query('select * from public.get_branch_directory()')).rejects.toThrow(/branch directory/i)
      } finally { await signOut() }
    })

    it.each(['Coordinator', 'Accounts'] as Role[])('%s loads the invoice header contact', async (role) => {
      try {
        await asRole(role)
        const rows = await db.query('select address, phone, email from public.get_branch_invoice_contact($1)', [branchId])
        expect(rows.rows).toEqual([{ address: 'Boudha', phone: '+977-1-4000000', email: 'desk@example.invalid' }])
      } finally { await signOut() }
    })

    it.each(['Warehouse', 'Technician'] as Role[])('%s is refused the invoice header contact', async (role) => {
      try {
        await asRole(role)
        await expect(db.query('select * from public.get_branch_invoice_contact($1)', [branchId])).rejects.toThrow(/see money/i)
      } finally { await signOut() }
    })

    it('anon executes neither directory function', async () => {
      const r = await db.query<{ dir: boolean; inv: boolean }>(
        "select has_function_privilege('anon', 'public.get_branch_directory()', 'EXECUTE') as dir, has_function_privilege('anon', 'public.get_branch_invoice_contact(uuid)', 'EXECUTE') as inv",
      )
      expect(r.rows[0]).toEqual({ dir: false, inv: false })
    })
  })
})
