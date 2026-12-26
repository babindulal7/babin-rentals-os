// @vitest-environment node
/**
 * Regression suite for 0380_sole_owner_purchase_self_approval.sql (RC24 / DEC-UAT2-4).
 * Exercises the real migration chain in PGlite (zero hosted DB access):
 *   - NPR 49,999.99 sole-Owner self-approval -> REFUSED
 *   - NPR 50,000.00 and 50,000.01 sole-Owner self-approval -> ALLOWED
 *   - Understated total_estimated_cost with qty * estimated_unit_cost >= 50,000 -> ALLOWED for sole Owner
 *   - O-98 owner_decision_required preserved when lowered from 60,000 to 30,000 -> sole Owner ALLOWED, Manager REFUSED
 *   - 2 active Owners at NPR 50,000.00 -> self-approval REFUSED
 *   - Manager self-approval at any amount -> REFUSED
 *   - Admin approval at any amount -> REFUSED
 *   - Inline rollback 0380_revert.sql drops helper and restores strict 0350 blocking
 */
import { readdirSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { expect, it } from 'vitest'

const MIGRATIONS = new URL('../../../supabase/migrations/', import.meta.url)
const ROLLBACKS = new URL('../../../supabase/rollbacks/', import.meta.url)
const PRELUDE = new URL('../../../supabase/pglite-prelude.sql', import.meta.url)

async function applyFile(db: PGlite, file: string, dir: URL = MIGRATIONS): Promise<void> {
  await db.exec(readFileSync(new URL(file, dir), 'utf8').replace(/\r\n/g, '\n'))
}

async function asRole<T>(db: PGlite, userId: string, role: string, fn: () => Promise<T>): Promise<T> {
  await db.exec('begin')
  try {
    await db.exec(`
      set local role authenticated;
      select set_config('request.jwt.claims', '${JSON.stringify({ sub: userId, role: 'authenticated', user_role: role })}', true);
      select set_config('app.current_user_id', '${userId}', true);
    `)
    const result = await fn()
    await db.exec('commit')
    return result
  } catch (err) {
    await db.exec('rollback')
    throw err
  }
}

it('0380 enforces NPR 50,000 rupee boundary, qty*unit, O-98, locked sole-Owner count, and clean inline revert', async () => {
  const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
  try {
    await db.exec(readFileSync(PRELUDE, 'utf8'))
    const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
    for (const f of files) {
      await applyFile(db, f)
    }

    // Reuse seeded branch & product when present; otherwise insert minimal valid rows.
    const branchId = (await db.query<{ id: string }>(
      `select id from public.branches limit 1`,
    )).rows[0]?.id ?? (await db.query<{ id: string }>(
      `insert into public.branches (client_uuid, branch_code, name, address, phone, is_active)
       values ($1, 'UAT0380', 'UAT 0380 Branch', 'Kathmandu', '0000000000', true) returning id`,
      [randomUUID()],
    )).rows[0]!.id

    const productId = (await db.query<{ id: string }>(
      `select id from public.products limit 1`,
    )).rows[0]?.id ?? (() => { throw new Error('Expected seeded product in PGlite migration chain') })()

    const makeUser = async (code: string, role: string): Promise<string> => {
      const id = randomUUID()
      const email = `${code.toLowerCase()}@babinrentals.test`
      await db.query(
        `insert into auth.users (id, email) values ($1, $2)`,
        [id, email],
      )
      await db.query(
        `insert into public.users (id, client_uuid, employee_code, full_name, email, mobile, primary_role, branch_id, is_active)
         values ($1, $2, $3, $4, $5, $6, $7::system_role, $8, true)`,
        [id, randomUUID(), code, `${role} ${code}`, email, `9800000${code.slice(-1)}00`, role, branchId],
      )
      return id
    }

    const owner1 = await makeUser('OWN1', 'Owner')
    const owner2 = await makeUser('OWN2', 'Owner')
    const manager = await makeUser('MGR1', 'Manager')
    const admin = await makeUser('ADM1', 'Admin')

    // Deactivate all Owners except owner1 so exactly 1 active Owner exists (satisfies 0101 last-owner guard).
    await db.query(`update public.users set is_active = false where primary_role = 'Owner' and id <> $1`, [owner1])

    const makePr = async (actor: string, role: string, qty: number, unitCost: number, totalCost: number): Promise<string> => {
      return asRole(db, actor, role, async () => {
        const res = await db.query<{ id: string }>(
          `insert into public.purchase_requests
             (client_uuid, pr_no, product_id, quantity, estimated_unit_cost, total_estimated_cost, status, requested_by, created_by, updated_by)
           values ($1, $2, $3, $4, $5, $6, 'Submitted', $7, $7, $7)
           returning id`,
          [randomUUID(), `PR0380-${randomUUID().slice(0, 8)}`, productId, qty, unitCost, totalCost, actor],
        )
        return res.rows[0]!.id
      })
    }

    const approve = async (actor: string, role: string, prId: string) =>
      asRole(db, actor, role, () =>
        db.query(`update public.purchase_requests set status = 'Approved' where id = $1`, [prId]),
      )

    const expectApprovedBy = async (prId: string, expectedApprover: string) => {
      const row = (await db.query<{ status: string; approved_by: string | null }>(
        `select status::text as status, approved_by::text as approved_by from public.purchase_requests where id = $1`,
        [prId],
      )).rows[0]
      expect(row).toEqual({ status: 'Approved', approved_by: expectedApprover })
    }

    // 1. NPR 49,999.99 sole-Owner self-approval -> REFUSED
    const pr49999 = await makePr(owner1, 'Owner', 1, 49999.99, 49999.99)
    await expect(approve(owner1, 'Owner', pr49999)).rejects.toThrow(/gate\.purchase\.self_approval/)

    // 2. NPR 50,000.00 sole-Owner self-approval -> ALLOWED (proves rupee threshold, not 5,000,000!)
    const pr50000 = await makePr(owner1, 'Owner', 1, 50000.00, 50000.00)
    await approve(owner1, 'Owner', pr50000)
    await expectApprovedBy(pr50000, owner1)

    // 3. NPR 50,000.01 sole-Owner self-approval -> ALLOWED
    const pr50001 = await makePr(owner1, 'Owner', 1, 50000.01, 50000.01)
    await approve(owner1, 'Owner', pr50001)
    await expectApprovedBy(pr50001, owner1)

    // 4. qty * unit_cost = 2 * 25,000 = 50,000 with understated total_estimated_cost = 100 -> ALLOWED for sole Owner
    const prQty = await makePr(owner1, 'Owner', 2, 25000.00, 100.00)
    await approve(owner1, 'Owner', prQty)
    await expectApprovedBy(prQty, owner1)

    // 5. O-98: priced at 60,000, lowered to 30,000 -> owner_decision_required stays true -> sole Owner ALLOWED, Manager REFUSED
    const prO98 = await makePr(owner1, 'Owner', 1, 60000.00, 60000.00)
    await asRole(db, owner1, 'Owner', () =>
      db.query(`update public.purchase_requests set estimated_unit_cost = 30000, total_estimated_cost = 30000 where id = $1`, [prO98]),
    )
    await expect(approve(manager, 'Manager', prO98)).rejects.toThrow(/gate\.purchase\.owner_threshold/)
    await approve(owner1, 'Owner', prO98)
    await expectApprovedBy(prO98, owner1)

    // 6. Manager self-approval at 10,000 -> REFUSED
    const prMgr = await makePr(manager, 'Manager', 1, 10000.00, 10000.00)
    await expect(approve(manager, 'Manager', prMgr)).rejects.toThrow(/gate\.purchase\.self_approval/)

    // 7. Admin approval at 10,000 -> REFUSED with specific authorization error
    const prAdm = await makePr(owner1, 'Owner', 1, 10000.00, 10000.00)
    await expect(approve(admin, 'Admin', prAdm)).rejects.toThrow(/gate\.purchase\.approval_rank/)

    // 8. Activate second Owner -> sole-Owner self-approval at 50,000.00 is NOW REFUSED
    await db.query(`update public.users set is_active = true where id = $1`, [owner2])
    const prTwoOwners = await makePr(owner1, 'Owner', 1, 50000.00, 50000.00)
    await expect(approve(owner1, 'Owner', prTwoOwners)).rejects.toThrow(/gate\.purchase\.self_approval/)

    // 9. Inline revert restores strict 0350 blocking even with 1 active Owner and drops count_active_owners_locked()
    await db.query(`update public.users set is_active = false where id = $1`, [owner2])
    await applyFile(db, '0380_revert.sql', ROLLBACKS)
    const helperExists = (await db.query<{ c: string }>(
      `select count(*)::text as c from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'count_active_owners_locked'`,
    )).rows[0]!.c
    expect(helperExists).toBe('0')

    const prAfterRevert = await makePr(owner1, 'Owner', 1, 50000.00, 50000.00)
    await expect(approve(owner1, 'Owner', prAfterRevert)).rejects.toThrow(/gate\.purchase\.self_approval/)
  } finally {
    await db.close()
  }
}, 900_000)
