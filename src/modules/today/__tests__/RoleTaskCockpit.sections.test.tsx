// @vitest-environment jsdom
/**
 * OS-BUG-03 (UI half) — an unavailable section says so, offers Retry, and leaves
 * every other card on the Today cockpit in place.
 */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import RoleTaskCockpit from '../RoleTaskCockpit'
import type { RoleTaskMetrics } from '../../../lib/queries/roleTasks'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const auth = vi.hoisted(() => ({ role: 'Owner' as string }))
const fetchMetrics = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/auth', () => ({ useAuth: () => ({ user: { id: 'u-1', name: 'Test Owner', role: auth.role }, logout: vi.fn() }) }))
vi.mock('../../../lib/queries/roleTasks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/queries/roleTasks')>()),
  fetchRoleTaskMetrics: (...a: unknown[]) => fetchMetrics(...a),
}))

const OWNER_BASE: RoleTaskMetrics['owner'] = {
  approvalsWaitingCount: 5,
  todayMoney: { collectedPaisa: 0 as never, owedPaisa: 0 as never, depositsHeldPaisa: 0 as never },
  lateCount: 1,
  blockedCount: 0,
  damagedCount: 0,
  lowStockCount: 3,
  businessPulse: { revenueTodayPaisa: 0 as never, fleetUtilizationPct: 50 },
}
const DECLINED_AT_ERROR = 'Could not load damage approvals: column damage_findings_v.declined_at does not exist'

describe('RoleTaskCockpit — sections fail independently (OS-BUG-03)', () => {
  let container: HTMLDivElement
  let root: Root
  beforeEach(() => {
    auth.role = 'Owner'
    fetchMetrics.mockReset()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })
  const mount = async () => {
    await act(async () => { root.render(<MemoryRouter><RoleTaskCockpit /></MemoryRouter>) })
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
  }
  const text = () => container.textContent ?? ''

  it('an unavailable approvals section is named, is not a number, and the other cards still render', async () => {
    fetchMetrics.mockResolvedValue({
      role: 'Owner',
      owner: { ...OWNER_BASE, approvalsWaitingCount: null },
      unavailable: { approvals: DECLINED_AT_ERROR },
    } satisfies RoleTaskMetrics)
    await mount()
    expect(text()).not.toContain('Task cockpit could not be loaded')
    expect(text()).toContain('declined_at does not exist')
    expect(text()).toMatch(/Approvals.*unavailable|unavailable.*Approvals/is)
    // Healthy neighbours remain: the late/blocked card and the low-stock card.
    expect(text()).toMatch(/Late|Blocked/i)
    expect(text()).toMatch(/Low stock/i)
    // And the approvals card does NOT show a count (not 0, not 5).
    const card = [...container.querySelectorAll('.task-cockpit-card')].find((c) => /approvals/i.test(c.textContent ?? ''))
    expect(card?.textContent).not.toMatch(/\b0\b|\b5\b/)
  })

  it('Retry reloads the cockpit and the section recovers', async () => {
    fetchMetrics
      .mockResolvedValueOnce({ role: 'Owner', owner: { ...OWNER_BASE, approvalsWaitingCount: null }, unavailable: { approvals: DECLINED_AT_ERROR } })
      .mockResolvedValueOnce({ role: 'Owner', owner: { ...OWNER_BASE, approvalsWaitingCount: 7 } })
    await mount()
    const retry = [...container.querySelectorAll('button')].find((b) => /retry/i.test(b.textContent ?? ''))
    expect(retry, 'a Retry control on the unavailable card').toBeTruthy()
    await act(async () => { retry!.click() })
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(fetchMetrics).toHaveBeenCalledTimes(2)
    expect(text()).toContain('7')
    expect(text()).not.toContain('declined_at does not exist')
  })

  it('a whole-cockpit failure still offers Retry', async () => {
    fetchMetrics.mockRejectedValueOnce(new Error('Network request failed')).mockResolvedValueOnce({ role: 'Owner', owner: OWNER_BASE })
    await mount()
    expect(text()).toContain('Network request failed')
    const retry = [...container.querySelectorAll('button')].find((b) => /retry/i.test(b.textContent ?? ''))
    expect(retry).toBeTruthy()
    await act(async () => { retry!.click() })
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(text()).not.toContain('Network request failed')
  })

  it('Manager: an unavailable approvals section does not hide the movements card', async () => {
    auth.role = 'Manager'
    fetchMetrics.mockResolvedValue({
      role: 'Manager',
      manager: { approvalsWaitingCount: null, lateCount: 1, blockedGearCount: 0, todayMovementsCount: 9 },
      unavailable: { approvals: DECLINED_AT_ERROR },
    } satisfies RoleTaskMetrics)
    await mount()
    expect(text()).toContain('declined_at does not exist')
    expect(text()).toMatch(/movements/i)
  })
})
