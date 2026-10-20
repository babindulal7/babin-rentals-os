import { supabase } from '../supabase'
import { rupees } from '../money'
import type { Paisa } from '../money'
import {
  damageTier,
  expenseTier,
  oldestFirst,
  sourcesFor,
  type ApprovalItem,
  type ApprovalSource,
} from '../approvals'
import type { SystemRole } from '../../types/database'

/**
 * # The approvals queue — the reads
 *
 * Three reads (`expenses`, `purchase_requests_v`, `damage_findings_v`), one per
 * source `lib/approvals` names, merged oldest-first. Each one **throws** on a
 * failed read — never an empty list, never seed (Law 16, RULING 2026-10-15) — so
 * the page can draw Error + Retry instead of a queue that looks empty because it
 * could not be read.
 *
 * ## Only the sources the role may act on
 *
 * `sourcesFor(role)` decides which reads are sent. A role that decides nothing
 * here sends nothing: the route guard already refuses it, and this is the second
 * lock (a request RLS would refuse is not a gate). Every role that survives sees
 * money, so no figure is masked — a money-blind caller never reaches this file.
 *
 * ## Why not reuse the screens' own reads
 *
 * `listExpenses` and `listPurchaseRequests` are paged or unfiltered lists with
 * the wrong shape for a queue; `getDamageFindings` swallows every error into
 * `[]` and selects `product_units.serial_number` and `users.name`, neither of
 * which exists (`serial_no` and `full_name`) — it can only have shown seed. This
 * module reads what it needs, by the columns the migrations name.
 *
 * ## Names
 *
 * `users` is read once by id for everyone who raised something. A name this
 * session cannot read is `null`, drawn as "Unknown" — never a blank cell that
 * looks like a rendering fault.
 */

/** Hard ceiling per source. A queue longer than this is itself the finding. */
const LIMIT = 200

async function readUserNames(ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const wanted = [...new Set(ids.filter((v): v is string => v !== null))]
  if (wanted.length === 0) return out

  const { data, error } = await supabase.from('users').select('id, full_name').in('id', wanted)
  if (error) throw new Error(`listPendingApprovals could not read who raised these: ${error.message}`)

  for (const row of (data ?? []) as unknown as Array<{ id: string; full_name: string | null }>) {
    if (row.full_name !== null) out.set(row.id, row.full_name)
  }
  return out
}

/* ── expenses ─────────────────────────────────────────────────────────────── */

interface RawExpense {
  id: string
  expense_no: string
  amount: number
  vendor_name: string
  description: string
  created_at: string
  created_by: string | null
  expense_categories: { name: string } | null
}

async function readExpenses(): Promise<RawExpense[]> {
  const { data, error } = await supabase
    .from('expenses')
    .select('id, expense_no, amount, vendor_name, description, created_at, created_by, expense_categories ( name )')
    .eq('status', 'Pending Approval')
    .order('created_at', { ascending: true })
    .limit(LIMIT)

  if (error) throw new Error(`listPendingApprovals could not read expenses: ${error.message}`)
  return (data ?? []) as unknown as RawExpense[]
}

/* ── purchase requests ────────────────────────────────────────────────────── */

interface RawPurchase {
  id: string
  pr_no: string
  product_id: string
  quantity: number
  total_estimated_cost: number | null
  reason_type: string
  urgency: string
  requested_by: string
  created_at: string
}

async function readPurchases(): Promise<{ rows: RawPurchase[]; products: Map<string, string> }> {
  const { data, error } = await supabase
    .from('purchase_requests_v')
    .select('id, pr_no, product_id, quantity, total_estimated_cost, reason_type, urgency, requested_by, created_at')
    .eq('status', 'Submitted')
    .order('created_at', { ascending: true })
    .limit(LIMIT)

  if (error) throw new Error(`listPendingApprovals could not read purchase requests: ${error.message}`)
  const rows = (data ?? []) as unknown as RawPurchase[]
  return { rows, products: await readProductNames(rows.map((r) => r.product_id)) }
}

/** `products_v`, never `products` — 0062 revokes the base table's SELECT. */
async function readProductNames(ids: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const wanted = [...new Set(ids)]
  if (wanted.length === 0) return out

  const { data, error } = await supabase.from('products_v').select('id, name').in('id', wanted)
  if (error) throw new Error(`listPendingApprovals could not read product names: ${error.message}`)

  for (const row of (data ?? []) as unknown as Array<{ id: string; name: string }>) out.set(row.id, row.name)
  return out
}

/* ── damage findings ──────────────────────────────────────────────────────── */

interface RawDamage {
  id: string
  unit_id: string
  damage_type: string
  description: string
  severity: string
  estimated_cost: number | null
  created_at: string
  created_by: string
}

async function readDamage(): Promise<{ rows: RawDamage[]; units: Map<string, string> }> {
  const { data, error } = await supabase
    .from('damage_findings_v')
    .select('id, unit_id, damage_type, description, severity, estimated_cost, created_at, created_by')
    .eq('approval_state', 'Pending Approval')
    .is('voided_at', null)
    .order('created_at', { ascending: true })
    .limit(LIMIT)

  if (error) throw new Error(`listPendingApprovals could not read damage findings: ${error.message}`)
  const rows = (data ?? []) as unknown as RawDamage[]
  return { rows, units: await readUnitLabels(rows.map((r) => r.unit_id)) }
}

/** "Sony FX3 · SN102" from `product_units_v` + `products_v` (the base tables are column-revoked). */
async function readUnitLabels(unitIds: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const wanted = [...new Set(unitIds)]
  if (wanted.length === 0) return out

  const { data, error } = await supabase.from('product_units_v').select('id, serial_no, product_id').in('id', wanted)
  if (error) throw new Error(`listPendingApprovals could not read the damaged units: ${error.message}`)

  const units = (data ?? []) as unknown as Array<{ id: string; serial_no: string | null; product_id: string }>
  const names = await readProductNames(units.map((u) => u.product_id))
  for (const u of units) {
    const name = names.get(u.product_id) ?? 'Unreadable product'
    out.set(u.id, u.serial_no ? `${name} · ${u.serial_no}` : name)
  }
  return out
}

/* ── the queue ────────────────────────────────────────────────────────────── */

const money = (v: number | null): Paisa | null => (v === null ? null : rupees(Number(v)))

/** Where each source's existing decision screen lives. */
export const APPROVAL_HREF: Record<ApprovalSource, string> = {
  expense: '/finance?tab=expenses',
  purchase: '/inventory/purchase-requests',
  damage: '/inventory?tab=maintenance',
}

export interface PendingApprovals {
  items: ApprovalItem[]
  /** The sources this role was shown (and so the only reads that were sent). */
  sources: ApprovalSource[]
}

/**
 * Everything pending that this role may act on, oldest first.
 *
 * Throws if any read fails. Returns `{ items: [], sources: [] }` — and sends no
 * request — for a role that decides nothing here.
 */
export async function listPendingApprovals(role: SystemRole): Promise<PendingApprovals> {
  const sources = sourcesFor(role)
  if (sources.length === 0) return { items: [], sources }

  const [expenses, purchases, damage] = await Promise.all([
    sources.includes('expense') ? readExpenses() : Promise.resolve([] as RawExpense[]),
    sources.includes('purchase') ? readPurchases() : Promise.resolve({ rows: [] as RawPurchase[], products: new Map<string, string>() }),
    sources.includes('damage') ? readDamage() : Promise.resolve({ rows: [] as RawDamage[], units: new Map<string, string>() }),
  ])

  const names = await readUserNames([
    ...expenses.map((r) => r.created_by),
    ...purchases.rows.map((r) => r.requested_by),
    ...damage.rows.map((r) => r.created_by),
  ])

  const items: ApprovalItem[] = []

  for (const r of expenses) {
    const amount = rupees(Number(r.amount))
    items.push({
      key: `expense:${r.id}`,
      source: 'expense',
      id: r.id,
      ref: r.expense_no,
      title: `${r.vendor_name} — ${r.description}`,
      detail: r.expense_categories?.name ?? 'Uncategorised',
      raisedBy: r.created_by === null ? null : names.get(r.created_by) ?? null,
      raisedById: r.created_by,
      raisedAtAd: r.created_at,
      amount,
      href: APPROVAL_HREF.expense,
      tier: expenseTier(amount),
    })
  }

  for (const r of purchases.rows) {
    items.push({
      key: `purchase:${r.id}`,
      source: 'purchase',
      id: r.id,
      ref: r.pr_no,
      title: `${r.quantity} × ${purchases.products.get(r.product_id) ?? 'Unreadable product'}`,
      detail: `${r.reason_type} · ${r.urgency}`,
      raisedBy: names.get(r.requested_by) ?? null,
      raisedById: r.requested_by,
      raisedAtAd: r.created_at,
      amount: money(r.total_estimated_cost),
      href: APPROVAL_HREF.purchase,
      tier: 'Manager',
    })
  }

  for (const r of damage.rows) {
    const amount = money(r.estimated_cost)
    items.push({
      key: `damage:${r.id}`,
      source: 'damage',
      id: r.id,
      ref: damage.units.get(r.unit_id) ?? 'Unreadable unit',
      title: `${r.damage_type} — ${r.description}`,
      detail: `Severity: ${r.severity}`,
      raisedBy: names.get(r.created_by) ?? null,
      raisedById: r.created_by,
      raisedAtAd: r.created_at,
      amount,
      href: APPROVAL_HREF.damage,
      tier: damageTier(amount),
    })
  }

  return { items: oldestFirst(items), sources }
}
