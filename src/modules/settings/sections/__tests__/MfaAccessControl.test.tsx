// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SystemRole } from '../../../../types/database'
import { MfaAccessControl } from '../MfaAccessControl'

const state = vi.hoisted(() => ({
  userId: 'owner',
  role: 'Owner' as SystemRole,
  rows: [] as Array<{
    userId: string
    name: string
    role: SystemRole
    factorId: string | null
    enrolledAt: string | null
    resetAt: string | null
  }>,
}))
const reset = vi.hoisted(() => vi.fn(async () => {}))

vi.mock('../../../../lib/auth', () => ({
  useAuth: () => ({
    user: { id: state.userId, name: 'Signed in staff', role: state.role, isSharedDevice: false },
    mfa: { required: false, needsEnrollment: false },
  }),
}))
vi.mock('../../../../lib/supabase', () => ({ IS_MOCK: false }))
vi.mock('../../../../lib/queries/mfa', () => ({ listStaffMfaState: () => Promise.resolve(state.rows) }))
vi.mock('../../../../actions/auth/resetStaffMfa', () => ({ resetStaffMfa: reset }))

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const enrollment = (userId: string, name: string, role: SystemRole) => ({
  userId,
  name,
  role,
  factorId: `factor-${userId}`,
  enrolledAt: '2026-11-01T00:00:00.000Z',
  resetAt: null,
})

let host: HTMLDivElement
let root: Root

async function renderControl() {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root.render(<MfaAccessControl />) })
}

function buttons(label: string): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll('button')).filter((button) => button.textContent?.trim() === label)
}

describe('MfaAccessControl', () => {
  beforeEach(() => {
    state.userId = 'owner'
    state.role = 'Owner'
    state.rows = []
    reset.mockClear()
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    host?.remove()
    document.body.innerHTML = ''
  })

  it('shows the real roster and lets an Owner reset another staff factor', async () => {
    state.rows = [
      enrollment('owner', 'Babin Dulal', 'Owner'),
      enrollment('coord', 'Kiran Rai', 'Coordinator'),
    ]
    await renderControl()

    expect(document.body.textContent).toContain('Babin Dulal · Owner')
    expect(document.body.textContent).toContain('Kiran Rai · Coordinator')
    expect(document.body.textContent?.match(/On since/g)).toHaveLength(2)
    expect(buttons('Reset authenticator')).toHaveLength(1)

    await act(async () => buttons('Reset authenticator')[0]!.click())
    expect(document.body.textContent).toContain('Reset authenticator?')
    await act(async () => buttons('Reset authenticator').at(-1)!.click())
    expect(reset).toHaveBeenCalledWith({ userId: 'coord', factorId: 'factor-coord' })
  })

  it('does not offer an Admin a reset above the Manager ceiling', async () => {
    state.userId = 'admin'
    state.role = 'Admin'
    state.rows = [
      enrollment('owner', 'Babin Dulal', 'Owner'),
      enrollment('admin', 'Asha Shah', 'Admin'),
      enrollment('manager', 'Mina Gurung', 'Manager'),
    ]
    await renderControl()

    expect(buttons('Reset authenticator')).toHaveLength(1)
  })
})
