// @vitest-environment jsdom
/**
 * Audit Settings and Activity Log refuse the roles their entry refuses (8 Dec 2026).
 *
 * Before this change Audit Settings had no restriction at all, and Activity Log drew an
 * empty log to a role RLS refuses, which reads as "nothing happened". Both now show the
 * restricted state, with the same reason the Audit Log screen gives.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import type { ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import type { SystemRole } from '../../../types/database'
import AuditSettings from '../AuditSettings'
import ActivityLog from '../ActivityLog'
import { AUDIT_RESTRICTED_REASON } from '../../../lib/queries/audit'

const spies = vi.hoisted(() => ({
  role: 'Owner' as SystemRole,
  summary: vi.fn(async () => undefined),
  activity: vi.fn(async () => ({ rows: [], total: 0 })),
}))

vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({ user: { id: 'USR-TEST', name: 'Tester', role: spies.role, isSharedDevice: false } }),
}))

vi.mock('../../../lib/device', async (orig) => ({
  ...(await orig<typeof import('../../../lib/device')>()),
  useViewport: () => 'desktop',
  useCapability: () => ({ coarsePointer: false, hasHover: true, standalone: false, reducedMotion: false }),
}))

vi.mock('../../../lib/queries/audit', async (orig) => ({
  ...(await orig<typeof import('../../../lib/queries/audit')>()),
  getAuditSettingsSummary: spies.summary,
}))

vi.mock('../../../lib/queries/activity', async (orig) => ({
  ...(await orig<typeof import('../../../lib/queries/activity')>()),
  listActivityEvents: spies.activity,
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

let container: HTMLDivElement
let root: Root

async function mount(node: ReactElement) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(<MemoryRouter>{node}</MemoryRouter>)
  })
}

const text = () => container.textContent ?? ''
const REASON_OPENING = AUDIT_RESTRICTED_REASON.split('.')[0] ?? ''

beforeEach(() => {
  spies.summary.mockClear()
  spies.activity.mockClear()
})

afterEach(async () => {
  await act(async () => root?.unmount())
  container?.remove()
})

describe('Audit Settings — restricted for roles the audit log refuses', () => {
  it('Warehouse gets the restricted state, no figures, and the summary is not read', async () => {
    spies.role = 'Warehouse'
    await mount(<AuditSettings />)
    expect(text()).toContain('Access restricted')
    expect(text()).toContain(REASON_OPENING)
    expect(text()).not.toContain('Create Audit Rule')
    expect(spies.summary).not.toHaveBeenCalled()
  })

  it('Owner gets the page', async () => {
    spies.role = 'Owner'
    await mount(<AuditSettings />)
    expect(text()).toContain('Create Audit Rule')
    expect(text()).not.toContain('Access restricted')
  })
})

describe('Activity Log — restricted, not an empty log, for roles the audit log refuses', () => {
  it('Warehouse sees the restricted state', async () => {
    spies.role = 'Warehouse'
    await mount(<ActivityLog />)
    expect(text()).toContain('Access restricted')
    expect(text()).toContain(REASON_OPENING)
  })

  it('Owner does not see the restricted state', async () => {
    spies.role = 'Owner'
    await mount(<ActivityLog />)
    expect(text()).not.toContain('Access restricted')
  })
})
