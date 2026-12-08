// @vitest-environment jsdom
// @ts-expect-error test env flag
globalThis.IS_REACT_ACT_ENVIRONMENT = true
/* RULING 2026-12-04 (R-22.1 / R-22.8): the routing rule is saved to the database, and "saved" is shown only after it is. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ManagerApprovalRoutingCard } from '../ManagerApprovalRoutingCard'

const mocks = vi.hoisted(() => ({
  saveSettings: vi.fn(),
  role: 'Owner' as string,
}))

vi.mock('../../../../lib/supabase', () => ({ supabase: { from: () => ({}), rpc: vi.fn() } }))
vi.mock('../../../../lib/settingsSync', () => ({
  saveSettings: (patch: unknown) => mocks.saveSettings(patch),
}))
vi.mock('../../../../lib/auth', () => ({
  useAuth: () => ({ user: { role: mocks.role } }),
}))

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await act(async () => {})
}

describe('ManagerApprovalRoutingCard (R-22.1 / R-22.8)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    mocks.role = 'Owner'
    mocks.saveSettings.mockReset().mockResolvedValue(undefined)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  async function mount(): Promise<void> {
    await act(async () => {
      root.render(<ManagerApprovalRoutingCard />)
    })
    await flush()
  }

  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined

  it('saves the choice to the database through saveSettings, then reports it', async () => {
    await mount()
    await act(async () => {
      button('Route All to Owner')?.click()
    })
    await flush()
    expect(mocks.saveSettings).toHaveBeenCalledWith({ managerApprovalRouting: 'owner_only' })
    expect(container.textContent).toContain('Approvals routed strictly to Owner')
  })

  it('a refused save is shown inline and is not reported as saved', async () => {
    mocks.saveSettings.mockRejectedValue(new Error('Only Owner and Admin may change operational settings.'))
    await mount()
    await act(async () => {
      button('Route All to Owner')?.click()
    })
    await flush()
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Only Owner and Admin may change operational settings.')
    expect(container.textContent).not.toContain('Approvals routed strictly to Owner')
  })

  it('a role that cannot change the rule sees the choice disabled and nothing is saved', async () => {
    mocks.role = 'Manager'
    await mount()
    expect(button('Route All to Owner')?.disabled).toBe(true)
    expect(button('Standard Role Hierarchy')?.disabled).toBe(true)
    expect(mocks.saveSettings).not.toHaveBeenCalled()
  })
})
