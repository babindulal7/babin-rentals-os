// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DomainEvents } from '../../../events/eventBus'
import { LogMaintenanceModal } from '../modals/LogMaintenanceModal'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const auth = vi.hoisted(() => ({
  user: { id: 'user-1', name: 'Floor Operator', role: 'Owner' } as { id: string; name: string; role: string } | null,
}))

const maintenanceAction = vi.hoisted(() => ({
  run: vi.fn(async (_input: unknown, _context: unknown) => ({ success: true, id: 'maintenance-1', recordNo: 'MNT-2026-0001' })),
}))

vi.mock('../../../lib/auth', () => ({ useAuth: () => ({ user: auth.user }) }))
vi.mock('../../../lib/moneyVisibility', () => ({ useCanViewMoney: () => true }))
vi.mock('../../../actions/maintenance/createMaintenanceJob', () => ({
  createMaintenanceJob: (input: unknown, context: unknown) => maintenanceAction.run(input, context),
}))

describe('LogMaintenanceModal — failed maintenance writes', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    auth.user = { id: 'user-1', name: 'Floor Operator', role: 'Owner' }
    maintenanceAction.run.mockReset()
    maintenanceAction.run.mockResolvedValue({ success: true, id: 'maintenance-1', recordNo: 'MNT-2026-0001' })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
  })

  it('shows the write error and leaves the modal open without emitting success', async () => {
    maintenanceAction.run.mockRejectedValueOnce(new Error('Maintenance insert denied'))
    const onSuccess = vi.fn()
    const onClose = vi.fn()
    const emit = vi.spyOn(DomainEvents, 'emit').mockResolvedValue(undefined)

    await act(async () => {
      root.render(
        <LogMaintenanceModal
          isOpen
          onClose={onClose}
          onSuccess={onSuccess}
          initialEquipment="Cinema Camera"
          initialSerial="SN-CAM-01"
        />,
      )
    })
    await act(async () => {
      [...document.querySelectorAll('button')].find((button) => button.textContent?.includes('Schedule Job'))?.click()
    })

    expect(container.textContent).toContain('Maintenance insert denied')
    expect(maintenanceAction.run).toHaveBeenCalledTimes(1)
    expect(emit).not.toHaveBeenCalled()
    expect(onSuccess).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('requires a signed-in user before attempting the write', async () => {
    auth.user = null
    const onSuccess = vi.fn()
    const onClose = vi.fn()

    await act(async () => {
      root.render(
        <LogMaintenanceModal
          isOpen
          onClose={onClose}
          onSuccess={onSuccess}
          initialEquipment="Cinema Camera"
          initialSerial="SN-CAM-01"
        />,
      )
    })
    await act(async () => {
      [...document.querySelectorAll('button')].find((button) => button.textContent?.includes('Schedule Job'))?.click()
    })

    expect(container.textContent).toContain('Please sign in to log a maintenance job.')
    expect(maintenanceAction.run).not.toHaveBeenCalled()
    expect(onSuccess).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })
})
