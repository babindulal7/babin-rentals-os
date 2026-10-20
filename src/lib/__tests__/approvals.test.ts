import { describe, it, expect } from 'vitest'
import { rupees } from '../money'
import {
  OVERDUE_AFTER_HOURS,
  ageLabel,
  damageTier,
  decidesInRow,
  expenseStanding,
  expenseTier,
  hoursSince,
  isOverdue,
  oldestFirst,
  sourcesFor,
  standingFor,
  summarize,
  type ApprovalItem,
} from '../approvals'
import { canApproveExpense, canViewApprovalsQueue } from '../rbac'
import type { SystemRole } from '../../types/database'

const ROLES: SystemRole[] = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver', 'Client']

const item = (over: Partial<ApprovalItem> = {}): ApprovalItem => ({
  key: 'expense:e1',
  source: 'expense',
  id: 'e1',
  ref: 'EXP-1',
  title: 'Vendor — thing',
  detail: 'Fuel',
  raisedBy: 'Sita',
  raisedById: 'u-sita',
  raisedAtAd: '2026-10-19T00:00:00Z',
  amount: rupees(1000),
  href: '/finance?tab=expenses',
  tier: 'Manager',
  ...over,
})

describe('rbac — who may open the queue and decide an expense', () => {
  it('the queue opens for exactly Owner · Admin · Manager · Accounts', () => {
    expect(ROLES.filter(canViewApprovalsQueue)).toEqual(['Owner', 'Admin', 'Manager', 'Accounts'])
  })

  it('Manager-tier expenses: Owner · Admin · Manager · Accounts; Owner-tier: Owner alone', () => {
    expect(ROLES.filter((r) => canApproveExpense(r, 'Manager'))).toEqual(['Owner', 'Admin', 'Manager', 'Accounts'])
    expect(ROLES.filter((r) => canApproveExpense(r, 'Owner'))).toEqual(['Owner'])
  })

  it('a spend commitment is never decided offline', () => {
    for (const r of ROLES) expect(canApproveExpense(r, 'Manager', false)).toBe(false)
  })

  it('no money-blind role can open the queue (Law 6)', () => {
    for (const r of ['Warehouse', 'Technician', 'Driver', 'Client'] as const) expect(canViewApprovalsQueue(r)).toBe(false)
  })
})

describe('sourcesFor — a role is shown only what it can act on', () => {
  it('Owner and Manager see all three; Admin and Accounts see expenses only; the rest see nothing', () => {
    expect(sourcesFor('Owner')).toEqual(['expense', 'purchase', 'damage'])
    expect(sourcesFor('Manager')).toEqual(['expense', 'purchase', 'damage'])
    expect(sourcesFor('Admin')).toEqual(['expense'])
    expect(sourcesFor('Accounts')).toEqual(['expense'])
    for (const r of ['Coordinator', 'Warehouse', 'Technician', 'Driver', 'Client'] as const) expect(sourcesFor(r)).toEqual([])
  })
})

describe('tiers — the Rs 25,000 line, inclusive at the top', () => {
  it('an expense of Rs 24,999.99 is a Manager call; exactly Rs 25,000 is the Owner’s', () => {
    expect(expenseTier(rupees(24999.99))).toBe('Manager')
    expect(expenseTier(rupees(25000))).toBe('Owner')
    expect(expenseTier(rupees(300000))).toBe('Owner')
  })

  it('a damage finding with no figure yet is a Manager call — the Manager enters it at approval', () => {
    expect(damageTier(null)).toBe('Manager')
    expect(damageTier(rupees(25000))).toBe('Owner')
  })
})

describe('standingFor — never your own, then role and tier, never offline', () => {
  it('yours when the role fits and you did not raise it', () => {
    expect(standingFor(item(), { role: 'Manager', userId: 'u-m' }).kind).toBe('yours')
  })

  it('never your own — not even the Owner, at any rung', () => {
    const s = standingFor(item({ raisedById: 'u-own' }), { role: 'Owner', userId: 'u-own' })
    expect(s).toEqual({ kind: 'others', reason: 'You raised this, so someone else has to approve it.' })
  })

  it('an Owner-tier expense is waiting on others for a Manager, and yours for the Owner', () => {
    const big = item({ tier: 'Owner', amount: rupees(25000) })
    const asManager = standingFor(big, { role: 'Manager', userId: 'u-m' })
    expect(asManager.kind).toBe('others')
    expect(asManager.kind === 'others' && asManager.reason).toMatch(/Owner/)
    expect(standingFor(big, { role: 'Owner', userId: 'u-o' }).kind).toBe('yours')
  })

  it('a purchase request is the Owner’s or a Manager’s — Admin and Accounts are not offered it', () => {
    const pr = item({ source: 'purchase', key: 'purchase:p1', tier: 'Manager' })
    expect(standingFor(pr, { role: 'Manager', userId: 'x' }).kind).toBe('yours')
    expect(standingFor(pr, { role: 'Owner', userId: 'x' }).kind).toBe('yours')
    expect(standingFor(pr, { role: 'Admin', userId: 'x' }).kind).toBe('others')
    expect(standingFor(pr, { role: 'Accounts', userId: 'x' }).kind).toBe('others')
  })

  it('a damage charge follows canApproveDamage: Manager below the line, Owner at or above it', () => {
    const small = item({ source: 'damage', key: 'damage:d1', tier: 'Manager' })
    const large = item({ source: 'damage', key: 'damage:d2', tier: 'Owner' })
    expect(standingFor(small, { role: 'Manager', userId: 'x' }).kind).toBe('yours')
    expect(standingFor(large, { role: 'Manager', userId: 'x' }).kind).toBe('others')
    expect(standingFor(large, { role: 'Owner', userId: 'x' }).kind).toBe('yours')
  })

  it('offline outranks everything and says why', () => {
    const s = standingFor(item(), { role: 'Owner', userId: 'u-o' }, false)
    expect(s).toEqual({ kind: 'others', reason: 'You are offline. Approvals need a connection.' })
  })

  it('an item with no recorded author blocks nobody as "own"', () => {
    expect(standingFor(item({ raisedById: null }), { role: 'Manager', userId: 'u-m' }).kind).toBe('yours')
  })

  it('expenseStanding answers exactly as the queue does for the same expense', () => {
    const e = { amount: rupees(25000), createdBy: 'u-x' }
    expect(expenseStanding(e, { role: 'Manager', userId: 'u-m' }).kind).toBe('others')
    expect(expenseStanding(e, { role: 'Owner', userId: 'u-o' }).kind).toBe('yours')
    expect(expenseStanding({ amount: rupees(100), createdBy: 'u-m' }, { role: 'Manager', userId: 'u-m' }).kind).toBe('others')
  })
})

describe('decisions in the row', () => {
  it('only expenses are decided from the row; damage and purchases open their own screen', () => {
    expect(decidesInRow('expense')).toBe(true)
    expect(decidesInRow('purchase')).toBe(false)
    expect(decidesInRow('damage')).toBe(false)
  })
})

describe('waiting time — display only, 24 h ⭐', () => {
  const raised = '2026-10-18T00:00:00Z'
  const at = (h: number) => new Date(Date.parse(raised) + h * 3_600_000)

  it('the overdue line is exactly 24 hours', () => {
    expect(OVERDUE_AFTER_HOURS).toBe(24)
    expect(isOverdue(item({ raisedAtAd: raised }), at(23.99))).toBe(false)
    expect(isOverdue(item({ raisedAtAd: raised }), at(24))).toBe(true)
  })

  it('an unreadable or future timestamp is 0 hours, never negative or NaN', () => {
    expect(hoursSince('not a date', new Date())).toBe(0)
    expect(hoursSince('2099-01-01T00:00:00Z', new Date('2026-10-20T00:00:00Z'))).toBe(0)
  })

  it('reads in hours, then days', () => {
    expect(ageLabel(raised, at(0.5))).toBe('under 1 h')
    expect(ageLabel(raised, at(5))).toBe('5 h')
    expect(ageLabel(raised, at(47))).toBe('47 h')
    expect(ageLabel(raised, at(72))).toBe('3 d')
  })
})

describe('summarize and ordering', () => {
  const now = new Date('2026-10-20T00:00:00Z')
  const actor = { role: 'Manager' as const, userId: 'u-m' }
  const items = [
    item({ key: 'a', raisedAtAd: '2026-10-19T12:00:00Z' }), // yours, fresh
    item({ key: 'b', raisedAtAd: '2026-10-17T00:00:00Z' }), // yours, overdue
    item({ key: 'c', raisedAtAd: '2026-10-19T20:00:00Z', raisedById: 'u-m' }), // own
    item({ key: 'd', raisedAtAd: '2026-10-19T22:00:00Z', tier: 'Owner' }), // above
  ]

  it('splits what is yours from what waits on someone else, and counts overdue', () => {
    expect(summarize(items, actor, now)).toEqual({ waitingForYou: 2, waitingOnOthers: 2, overdue: 1 })
  })

  it('offline, nothing is yours', () => {
    expect(summarize(items, actor, now, false).waitingForYou).toBe(0)
  })

  it('oldest first, stable on a tie, and does not mutate its input', () => {
    const before = items.map((i) => i.key)
    const sorted = oldestFirst([...items, item({ key: 'a2', raisedAtAd: '2026-10-19T12:00:00Z' })])
    expect(sorted.map((i) => i.key)).toEqual(['b', 'a', 'a2', 'c', 'd'])
    expect(items.map((i) => i.key)).toEqual(before)
  })
})
