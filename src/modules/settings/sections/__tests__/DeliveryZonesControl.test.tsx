// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { ActionContext } from '../../../../actions/core'
import type { DeliveryZoneRow } from '../../../../actions/deliveryZones/listDeliveryZones'

(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const TEST_USER = { id: 'user-coordinator-1', role: 'Coordinator' as ActionContext['role'] }

const showSuccessToast = vi.hoisted(() => vi.fn())
const listDeliveryZones = vi.hoisted(() => vi.fn())
const createDeliveryZone = vi.hoisted(() => vi.fn())
const updateDeliveryZone = vi.hoisted(() => vi.fn())
const deactivateDeliveryZone = vi.hoisted(() => vi.fn())

vi.mock('../../../../lib/auth', () => ({ useAuth: () => ({ user: TEST_USER }) }))
vi.mock('../../../../lib/supabase', () => ({ supabase: {}, IS_MOCK: false }))

vi.mock('../../../../lib/rbac', () => ({ canManageSettings: () => true }))

vi.mock('../../../../components/ui/Toast', () => ({
  useToast: () => ({ showSuccessToast }),
}))

vi.mock('../../../../actions/deliveryZones/listDeliveryZones', () => ({ listDeliveryZones }))
vi.mock('../../../../actions/deliveryZones/createDeliveryZone', () => ({ createDeliveryZone }))
vi.mock('../../../../actions/deliveryZones/updateDeliveryZone', () => ({ updateDeliveryZone }))
vi.mock('../../../../actions/deliveryZones/deactivateDeliveryZone', () => ({ deactivateDeliveryZone }))

// Mock the dialog by its real contract (isOpen via conditional render, confirm verb,
// inline description) so tests click the same verbs a real user clicks.
vi.mock('../../../../components/ui/ConfirmDialog', () => ({
  ConfirmDialog: (props: { title: string; description?: React.ReactNode; onConfirm: (reason?: string) => void; onClose: () => void; confirmLabel?: string }) => (
    <div data-testid="confirm-dialog">
      <div>{props.title}</div>
      {props.description != null && <div>{props.description}</div>}
      <button onClick={props.onClose}>Cancel</button>
      <button onClick={() => props.onConfirm()}>{props.confirmLabel ?? 'Confirm'}</button>
    </div>
  ),
}))

const { DeliveryZonesControl } = await import('../DeliveryZonesControl')

let container: HTMLDivElement
let root: Root

const zoneRow = (overrides: Partial<DeliveryZoneRow> = {}): DeliveryZoneRow => ({
  id: 'zone-1',
  name: 'Ring Road',
  description: 'Inside Ring Road',
  fee_paisa: 350000,
  is_active: true,
  created_at: '2026-10-01T00:00:00.000Z',
  updated_at: '2026-10-01T00:00:00.000Z',
  ...overrides,
})

async function mount() {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(<DeliveryZonesControl />)
  })
  await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
}

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 40)) })
const button = (label: string) => [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
const click = async (el: Element | undefined | null) => {
  await act(async () => { el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })) })
}
const textInput = (placeholder: string) =>
  container.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`)
const feeInput = () => container.querySelector<HTMLInputElement>('input[type="number"]')
async function type(el: HTMLInputElement, value: string) {
  await act(async () => {
    const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!
    proto.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(() => {
  showSuccessToast.mockReset()
  listDeliveryZones.mockReset()
  createDeliveryZone.mockReset()
  updateDeliveryZone.mockReset()
  deactivateDeliveryZone.mockReset()
  listDeliveryZones.mockResolvedValue({ zones: [] })
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

describe('DeliveryZonesControl', () => {
  it('renders loading state while the zone query is in flight', async () => {
    listDeliveryZones.mockImplementation(() => new Promise(() => {}))
    await mount()
    expect(container.textContent).toContain('Loading delivery zones.')
    expect(container.textContent).not.toContain('No delivery zones yet')
  })

  it('shows empty state when no zones exist', async () => {
    await mount()
    expect(container.textContent).toContain('No delivery zones yet')
  })

  it('displays zones in a list with money and status', async () => {
    listDeliveryZones.mockResolvedValue({
      zones: [
        zoneRow(),
        zoneRow({ id: 'zone-2', name: 'Outside Valley', description: 'Outside Kathmandu Valley', fee_paisa: 0, is_active: false }),
      ],
    })
    await mount()
    expect(container.textContent).toContain('Ring Road')
    expect(container.textContent).toContain('Outside Valley')
    expect(container.textContent).toContain('Active')
    expect(container.textContent).toContain('Inactive')
  })

  it('opens create modal when the Add zone button is clicked', async () => {
    await mount()
    expect(container.textContent).toContain('No delivery zones yet')
    await click(button('Add zone'))
    await flush()
    expect(container.textContent).toContain('Create delivery zone')
  })

  it('creates a new zone together with the signed-in actor context', async () => {
    let created = false
    listDeliveryZones.mockImplementation(async () => ({ zones: created ? [zoneRow({ id: 'new-zone', name: 'New Zone', description: 'Test' })] : [] }))
    createDeliveryZone.mockImplementation(async () => {
      created = true
      return { zoneId: 'new-zone' }
    })

    await mount()
    expect(container.textContent).toContain('No delivery zones yet')
    await click(button('Add zone'))
    await flush()

    const name = textInput('e.g., Ring Road, Boudha, Outside Valley')
    const fee = feeInput()
    if (!name || !fee) throw new Error('create form fields missing')
    await type(name, 'New Zone')
    await type(fee, '350000')
    // Only the success path with a create: the list keeps its stub through the reload.
    await flush()
    await click(button('Create zone'))
    await flush()

    expect(createDeliveryZone).toHaveBeenCalledWith(
      { name: 'New Zone', description: '', feePaisa: 350000 },
      expect.objectContaining({ userId: TEST_USER.id, role: 'Coordinator' })
    )
  })

  it('closes the create dialog on success without an error', async () => {
    createDeliveryZone.mockResolvedValue({ zoneId: 'new-zone' })
    await mount()
    await click(button('Add zone'))
    await flush()

    const name = textInput('e.g., Ring Road, Boudha, Outside Valley')
    if (!name) throw new Error('create form missing')
    await type(name, 'New Zone')
    await click(button('Create zone'))
    await flush()

    expect(container.querySelector('[data-testid="confirm-dialog"]')).toBeNull()
    expect(container.textContent).not.toContain('Zone name cannot be empty')
  })

  it('opens edit modal when Edit is clicked with the zone prefilled', async () => {
    listDeliveryZones.mockResolvedValue({ zones: [zoneRow()] })
    await mount()
    expect(container.textContent).toContain('Ring Road')

    await click(button('Edit'))
    await flush()
    expect(container.textContent).toContain('Edit "Ring Road"')
    const name = textInput('e.g., Ring Road, Boudha, Outside Valley')
    expect(name).not.toBeNull()
    expect(name!.value).toBe('Ring Road')
  })

  it('updates the zone through Save changes with the actor context', async () => {
    listDeliveryZones.mockResolvedValue({ zones: [zoneRow()] })
    updateDeliveryZone.mockResolvedValue({ zoneId: 'zone-1' })

    await mount()
    await click(button('Edit'))
    await flush()

    const fee = feeInput()
    if (!fee) throw new Error('fee input missing')
    await type(fee, '400000')
    await click(button('Save changes'))
    await flush()

    expect(updateDeliveryZone).toHaveBeenCalledWith(
      expect.objectContaining({ zoneId: 'zone-1', feePaisa: 400000 }),
      expect.objectContaining({ userId: TEST_USER.id, role: 'Coordinator' })
    )
  })

  it('deactivates a zone through the danger confirmation', async () => {
    let deactivated = false
    listDeliveryZones.mockImplementation(async () => ({ zones: [zoneRow({ is_active: !deactivated })] }))
    deactivateDeliveryZone.mockImplementation(async () => {
      deactivated = true
      return { deactivated: true }
    })

    await mount()
    await click(button('Deactivate'))
    await flush()
    expect(container.textContent).toContain('Deactivate "Ring Road"?')

    await click(button('Deactivate zone'))
    await flush()
    expect(deactivateDeliveryZone).toHaveBeenCalledWith(
      { zoneId: 'zone-1' },
      expect.objectContaining({ userId: TEST_USER.id, role: 'Coordinator' })
    )
  })

  it('keeps the deactivate dialog open with an inline error on failure — errors never toast', async () => {
    listDeliveryZones.mockResolvedValue({ zones: [zoneRow()] })
    deactivateDeliveryZone.mockRejectedValue(new Error('Deactivation rejected by permissions'))

    await mount()
    await click(button('Deactivate'))
    await flush()
    await click(button('Deactivate zone'))
    await flush()

    expect(container.textContent).toContain('Deactivation rejected by permissions')
    expect(container.querySelector('[data-testid="confirm-dialog"]')).not.toBeNull()
    expect(showSuccessToast).not.toHaveBeenCalled()
    expect(deactivateDeliveryZone).toHaveBeenCalledTimes(1)
  })

  it('shows error when zone name is empty', async () => {
    createDeliveryZone.mockReset()
    await mount()
    await click(button('Add zone'))
    await flush()

    await click(button('Create zone'))
    await flush()
    expect(container.textContent).toContain('Zone name cannot be empty')
    expect(createDeliveryZone).not.toHaveBeenCalled()
  })

  it('shows error when fee is negative', async () => {
    await mount()
    await click(button('Add zone'))
    await flush()

    const name = textInput('e.g., Ring Road, Boudha, Outside Valley')
    const fee = feeInput()
    if (!name || !fee) throw new Error('create form missing')
    await type(name, 'Test Zone')
    await type(fee, '-100')
    await click(button('Create zone'))
    await flush()

    expect(container.textContent).toContain('Zone fee cannot be negative')
    expect(createDeliveryZone).not.toHaveBeenCalled()
  })
})
