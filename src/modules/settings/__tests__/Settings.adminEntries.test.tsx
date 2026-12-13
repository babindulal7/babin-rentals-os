// @vitest-environment jsdom
/**
 * Settings — the audit log entry and the administration links follow the role (8 Dec 2026).
 *
 * The rows are unit-tested in adminEntryLinks.test.ts. This file mounts the page to check
 * what a person actually sees: the header action and the System tab, for three roles.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../components/ui/Toast'
import type { SystemRole } from '../../../types/database'
import type { PinStatus } from '../../../lib/auth'
import type { StaffDirectoryResult } from '../../../lib/queries/staff'

const state = vi.hoisted(() => ({
  role: 'Owner' as SystemRole,
  pin: (() => Promise.resolve({ hasPin: false })) as () => Promise<PinStatus>,
  staff: (() => Promise.resolve({ kind: 'ok', rows: [] })) as () => Promise<StaffDirectoryResult>,
}))

vi.mock('../../../lib/settingsSync', async () => {
  const store = await import('../../../lib/settingsStore')
  return {
    hydrateSharedSettings: () => Promise.resolve(),
    saveSettings: async (p: Parameters<typeof store.writeSettings>[0]) => store.writeSettings(p),
    resetSharedSettings: () => Promise.resolve(),
  }
})

vi.mock('../../../lib/moneyVisibility', async () => {
  const rbac = await import('../../../lib/rbac')
  return { useCanViewMoney: () => rbac.canViewMoney(state.role) }
})

const staffPinStatus = vi.fn(() => state.pin())
vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({
    user: { id: 'u-1', name: 'Babin Shrestha', role: state.role, isSharedDevice: false },
    loading: false,
    isLocked: false,
    staffPinStatus,
    setStaffPin: () => Promise.resolve({ error: null }),
    revokeOwnStaffPin: () => Promise.resolve({ error: null }),
    verifyStaffPin: () => Promise.resolve({ ok: false, reason: 'no_pin' }),
    requestPasswordReset: () => Promise.resolve({ error: null }),
  }),
}))

const fetchStaffDirectory = vi.fn(() => state.staff())
vi.mock('../../../lib/queries/staff', () => ({
  fetchStaffDirectory: () => fetchStaffDirectory(),
  revokeStaffPinFor: () => Promise.resolve({ error: null }),
  recordPasswordResetRequest: () => Promise.resolve({ error: null }),
  setStaffRole: () => Promise.resolve({ error: null }),
  setStaffActive: () => Promise.resolve({ error: null }),
}))

window.matchMedia = ((q: string) => ({
  matches: false,
  media: q,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const { default: Settings } = await import('../Settings')

let container: HTMLDivElement
let root: Root

async function mount(search = '') {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[`/settings${search}`]}>
        <ToastProvider>
          <Settings />
        </ToastProvider>
      </MemoryRouter>,
    )
  })
}

/** True when some element's own text is exactly `label` (the deepest such element, so a parent row does not count). */
const hasText = (label: string): boolean =>
  [...container.querySelectorAll('*')].some(
    (el) => el.textContent?.trim() === label && ![...el.children].some((c) => c.textContent?.trim() === label),
  )

const ADMIN_LINKS = ['Audit Log', 'Activity Log', 'Audit Settings', 'Numbering Sequences', 'Backup & Restore', 'Audit trail']

beforeEach(() => {
  fetchStaffDirectory.mockClear()
})

afterEach(async () => {
  await act(async () => root?.unmount())
  container?.remove()
})

describe('Settings — admin entry points follow the role (PERMISSIONS §3 Tools — Admin)', () => {
  it('Owner sees the audit log action in the header and every administration link on System', async () => {
    state.role = 'Owner'
    await mount('?tab=system')
    for (const label of ADMIN_LINKS) expect(hasText(label), label).toBe(true)
  })

  it('Warehouse sees no audit log action and none of the gated links, but keeps Documents', async () => {
    state.role = 'Warehouse'
    await mount('?tab=system')
    expect(hasText('View audit log')).toBe(false)
    for (const label of ADMIN_LINKS) expect(hasText(label), label).toBe(false)
    expect(hasText('Documents')).toBe(true)
    // R-1212.12: People is hidden for Warehouse, so the row that only opens it goes too (useVisible).
    expect(hasText('Data access levels')).toBe(false)
  })

  it('Accounts sees Numbering Sequences only; the audit links stay hidden as the database refuses them', async () => {
    state.role = 'Accounts'
    await mount('?tab=system')
    expect(hasText('View audit log')).toBe(false)
    expect(hasText('Numbering Sequences')).toBe(true)
    for (const label of ['Audit Log', 'Activity Log', 'Audit Settings', 'Backup & Restore', 'Audit trail']) {
      expect(hasText(label), label).toBe(false)
    }
  })
})
