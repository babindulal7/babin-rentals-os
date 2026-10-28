// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../../components/ui/Toast'
import { DeliveryZonesControl } from '../DeliveryZonesControl'
import * as deliveryZonesLib from '../../../../lib/queries/deliveryZones'

const mockAuthUser = vi.hoisted(() => ({ id: 'usr-1', name: 'Babin Shrestha', role: 'Owner' }))
const mockCanViewMoney = vi.hoisted(() => ({ value: true }))

vi.mock('../../../../lib/auth', () => ({
  useAuth: () => ({ user: mockAuthUser, logout: vi.fn() }),
}))

vi.mock('../../../../lib/moneyVisibility', () => ({
  useCanViewMoney: () => mockCanViewMoney.value,
}))

vi.mock('../../../../lib/supabase', () => ({
  IS_MOCK: true,
  supabase: {},
}))


;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

describe('DeliveryZonesControl (Settings ▸ Operations)', () => {
  let container: HTMLDivElement | null = null
  let root: Root | null = null

  beforeEach(() => {
    deliveryZonesLib._resetMockDeliveryZones()
    mockAuthUser.role = 'Owner'
    mockCanViewMoney.value = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    vi.restoreAllMocks()
  })

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount()
      })
    }
    container?.remove()
    container = null
    root = null
  })

  const renderComponent = async () => {
    await act(async () => {
      root?.render(
        <ToastProvider>
          <DeliveryZonesControl />
        </ToastProvider>,
      )
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
  }

  it('renders 4 Kathmandu zones with fees for Owner/Manager', async () => {
    await renderComponent()

    expect(container?.textContent).toContain('Inside Ring Road')
    expect(container?.textContent).toContain('Outside Ring Road, inside the valley')
    expect(container?.textContent).toContain('Far valley (Bhaktapur town, Godawari, valley edges)')
    expect(container?.textContent).toContain('Outside the valley (quoted per trip)')

    // Standard fee Rs 3,500 rendered
    expect(container?.textContent).toContain('3,500')
    expect(container?.textContent).toContain('Quoted per trip')

    // Action column present for Owner
    const editBtns = Array.from(container?.querySelectorAll('button') ?? []).filter(
      (b) => b.textContent?.trim() === 'Edit',
    )
    expect(editBtns.length).toBe(3) // 3 valley zones editable, outside valley is per-trip
  })

  it('masks fees and hides edit controls for money-blind roles (Law 6)', async () => {
    mockAuthUser.role = 'Warehouse'
    mockCanViewMoney.value = false

    await renderComponent()

    expect(container?.textContent).toContain('Inside Ring Road')
    expect(container?.textContent).toContain('Hidden (Law 6)')
    expect(container?.textContent).not.toContain('3,500')

    const editBtns = Array.from(container?.querySelectorAll('button') ?? []).filter(
      (b) => b.textContent?.trim() === 'Edit',
    )
    expect(editBtns.length).toBe(0)
  })

  it('allows Owner to edit a valley zone fee and saves update', async () => {
    const updateSpy = vi.spyOn(deliveryZonesLib, 'updateDeliveryZone')

    await renderComponent()

    const firstEditBtn = Array.from(container?.querySelectorAll('button') ?? []).find(
      (b) => b.textContent?.trim() === 'Edit',
    )
    expect(firstEditBtn).toBeDefined()

    // Click Edit
    await act(async () => {
      firstEditBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    const input = container?.querySelector('input[type="number"]') as HTMLInputElement
    expect(input).not.toBeNull()

    // Type 4200
    await act(async () => {
      const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
      nativeSetter?.call(input, '4200')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })

    const saveBtn = Array.from(container?.querySelectorAll('button') ?? []).find(
      (b) => b.textContent?.trim() === 'Save',
    )
    expect(saveBtn).toBeDefined()

    await act(async () => {
      saveBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(updateSpy).toHaveBeenCalledWith('inside_ring_road', 420000)
  })
})
