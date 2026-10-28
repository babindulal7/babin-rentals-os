// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DeliverySection } from '../DeliverySection'
import { rupees, type Paisa } from '../../../../lib/money'
import type { DeliveryZoneCode } from '../../../../lib/queries/deliveryZones'

;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

describe('DeliverySection delivery zones (T4-07, Ruling W48, L6)', () => {
  let container: HTMLDivElement | null = null
  let root: Root | null = null

  beforeEach(() => {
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

  const renderComponent = async (props: {
    clientPickup?: boolean
    deliveryType?: 'Client Pickup' | 'Babin Delivery'
    deliveryZone?: DeliveryZoneCode
    setDeliveryZone?: (zone: DeliveryZoneCode) => void
    setDeliveryChargePaisa?: (val: Paisa) => void
    canBookingMoney?: boolean
  } = {}) => {
    const defaultProps = {
      open: true,
      onToggle: vi.fn(),
      isPhone: false,
      clientPickup: props.clientPickup ?? false,
      deliveryType: props.deliveryType ?? 'Babin Delivery',
      setDeliveryType: vi.fn(),
      deliveryZone: props.deliveryZone ?? 'inside_ring_road',
      setDeliveryZone: props.setDeliveryZone ?? vi.fn(),
      vehicle: '',
      setVehicle: vi.fn(),
      numberPlate: '',
      setNumberPlate: vi.fn(),
      driverContact: '',
      setDriverContact: vi.fn(),
      pickupLocation: '',
      setPickupLocation: vi.fn(),
      returnLocation: '',
      setReturnLocation: vi.fn(),
      specialInstructions: '',
      setSpecialInstructions: vi.fn(),
      returnPickupType: 'Client Return' as const,
      setReturnPickupType: vi.fn(),
      returnPickupAddress: '',
      setReturnPickupAddress: vi.fn(),
      returnPickupTime: '18:00',
      setReturnPickupTime: vi.fn(),
      returnPickupChargePaisa: 0,
      setReturnPickupChargePaisa: vi.fn(),
      deliveryChargePaisa: rupees(3500) as Paisa,
      setDeliveryChargePaisa: props.setDeliveryChargePaisa ?? vi.fn(),
      fuelChargePaisa: rupees(0) as Paisa,
      setFuelChargePaisa: vi.fn(),
      transportPaisa: rupees(3500) as Paisa,
      canBookingMoney: props.canBookingMoney ?? true,
    }

    await act(async () => {
      root?.render(<DeliverySection {...defaultProps} />)
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
  }

  it('renders Delivery Zone select when deliveryType is Babin Delivery', async () => {
    await renderComponent({ deliveryType: 'Babin Delivery', clientPickup: false })

    expect(container?.textContent).toContain('Delivery Zone')
    const selects = Array.from(container?.querySelectorAll('select') ?? [])
    const zoneSelect = selects.find((s) => s.textContent?.includes('Inside Ring Road'))
    expect(zoneSelect).toBeDefined()
    expect(zoneSelect?.textContent).toContain('Inside Ring Road · Rs 3,500')
    expect(zoneSelect?.textContent).toContain('Outside Ring Road, inside valley · Rs 3,500')
    expect(zoneSelect?.textContent).toContain('Far valley (Bhaktapur, Godawari, edges) · Rs 3,500')
    expect(zoneSelect?.textContent).toContain('Outside valley (quoted per trip)')
  })

  it('hides zone select and shows warehouse pickup notice on Client Pickup', async () => {
    await renderComponent({ deliveryType: 'Client Pickup', clientPickup: true })

    expect(container?.textContent).toContain('Client Warehouse Pickup')
    expect(container?.textContent).not.toContain('Inside Ring Road')
  })

  it('changes zone and updates delivery fee on selection', async () => {
    const setZoneSpy = vi.fn()
    const setFeeSpy = vi.fn()

    await renderComponent({
      deliveryType: 'Babin Delivery',
      setDeliveryZone: setZoneSpy,
      setDeliveryChargePaisa: setFeeSpy,
    })

    const selects = Array.from(container?.querySelectorAll('select') ?? [])
    const zoneSelect = selects.find((s) => s.textContent?.includes('Inside Ring Road'))
    expect(zoneSelect).toBeDefined()

    await act(async () => {
      if (zoneSelect) {
        zoneSelect.value = 'outside_ring_road'
        zoneSelect.dispatchEvent(new Event('change', { bubbles: true }))
      }
    })

    expect(setZoneSpy).toHaveBeenCalledWith('outside_ring_road')
    expect(setFeeSpy).toHaveBeenCalledWith(350000)
  })

  it('hides monetary labels in zone select for money-blind roles (Law 6)', async () => {
    await renderComponent({
      deliveryType: 'Babin Delivery',
      canBookingMoney: false,
    })

    const selects = Array.from(container?.querySelectorAll('select') ?? [])
    const zoneSelect = selects.find((s) => s.textContent?.includes('Inside Ring Road'))
    expect(zoneSelect).toBeDefined()
    expect(zoneSelect?.textContent).toContain('Inside Ring Road')
    expect(zoneSelect?.textContent).not.toContain('Rs 3,500')
  })
})
