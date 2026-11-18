// @vitest-environment jsdom
/**
 * T2-20: Floor adds consumables at Pack and Handover (B35, B14).
 *
 * Requirements:
 * 1. On Pack and Handover, "Add Consumables" button opens modal with consumable products.
 * 2. Warehouse/Technician see no prices in the DOM (Law 6 money blindness).
 * 3. Adding calls addConsumableLine with bookingId, productId, qty, and floor note.
 * 4. Desk role sees pricing information.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ToastProvider } from '../../../components/ui/Toast'
import PackingWorkspace from '../PackingWorkspace'
import HandoverWorkspace from '../HandoverWorkspace'
import { AddConsumableModal } from '../booking/AddConsumableModal'
import * as addConsumableLineModule from '../../../actions/rentals/addConsumableLine'
import { loadMockClient, getSupabaseClientAsync } from '../../../lib/supabase'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

beforeAll(async () => {
  await loadMockClient()
})

const B_TEST_ID = '22222222-2222-4222-8222-222222222222'

let mockUser = {
  id: 'u-warehouse-1',
  name: 'Warehouse User',
  email: 'wh@babinrentals.com',
  role: 'Warehouse',
  isSharedDevice: false,
}

vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({
    user: mockUser,
    loading: false,
    isLocked: false,
  }),
}))

vi.mock('../../../lib/queries/bookings', () => ({
  fetchFloorBooking: async (ref: string) => ({
    id: B_TEST_ID,
    bookingNo: ref,
    stage: ref.includes('handover') ? 'Packed' : 'Booked',
    clientName: 'Production House Nepal',
    project: 'Music Video',
    pickupAtAd: '2026-07-16T00:15:00.000Z',
    returnAtAd: '2026-07-19T00:15:00.000Z',
    actualReturnAtAd: null,
    deliveryType: 'Client Pickup',
    isCancelled: false,
    isClosed: false,
    linesPresence: 'present',
    lines: [
      {
        id: 'l-cam-1',
        qty: 1,
        lineType: 'Equipment',
        description: 'Sony FX3 Camera',
        productId: 'prod-cam-1',
        productName: 'Sony FX3 Camera',
        trackingMode: 'Serialised',
        parentLineId: null,
        sortOrder: 1,
        unitsPresence: 'present',
        units: [
          {
            id: 'bu-1',
            assetId: 'unit-1',
            serial: 'FX3-001',
            assetTag: 'TAG-FX3-1',
            unitState: 'Ready',
            isRequired: true,
            packed: false,
            damaged: false,
            location: 'Rack 1 · Shelf A',
          },
        ],
      },
    ],
  }),
}))

vi.mock('../../../lib/queries/collateral', () => ({
  hasHeldCollateral: async () => false,
}))

describe('T2-20 Floor adds consumables at Pack and Handover', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    mockUser = {
      id: 'u-warehouse-1',
      name: 'Warehouse User',
      email: 'wh@babinrentals.com',
      role: 'Warehouse',
      isSharedDevice: false,
    }
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    vi.restoreAllMocks()
  })

  it('PackingWorkspace offers "Add Consumables" button to floor staff', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/rentals/BK-9001/pack']}>
            <Routes>
              <Route path="/rentals/:bookingNo/pack" element={<PackingWorkspace />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>,
      )
    })

    const buttons = Array.from(container.querySelectorAll('button'))
    const addConsumableBtn = buttons.find((b) => b.textContent?.includes('Add Consumables'))
    expect(addConsumableBtn).toBeTruthy()
  })

  it('HandoverWorkspace offers "Add Consumables" button to floor staff', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/rentals/BK-9001-handover/handover']}>
            <Routes>
              <Route path="/rentals/:bookingNo/handover" element={<HandoverWorkspace />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>,
      )
    })

    const buttons = Array.from(container.querySelectorAll('button'))
    const addConsumableBtn = buttons.find((b) => b.textContent?.includes('Add Consumables'))
    expect(addConsumableBtn).toBeTruthy()
  })

  it('AddConsumableModal hides all pricing from Warehouse role (Law 6 money-blindness)', async () => {
    const client = await getSupabaseClientAsync()
    const selectedColumns = vi.fn()
    vi.spyOn(client, 'from').mockImplementation(((table: string) => {
      if (table === 'products_v') {
        return {
          select: (columns: string) => (selectedColumns(columns), {
            eq: () => ({
              eq: () => ({
                order: () =>
                  Promise.resolve({
                    data: [
                      {
                        id: 'p-gaffer-1',
                        name: 'Gaffer Tape 2in Black',
                        asset_code: 'GAFF-BLK',
                        unit_sale_price: 15.0,
                        total_quantity: 45,
                      },
                    ],
                    error: null,
                  }),
              }),
            }),
          }),
        } as any
      }
      return (client as any).from(table)
    }) as any)

    await act(async () => {
      root.render(
        <ToastProvider>
          <AddConsumableModal
            isOpen={true}
            onClose={() => {}}
            bookingId={B_TEST_ID}
            userId={mockUser.id}
            userRole="Warehouse"
            defaultNote="Added by Warehouse User at Pack"
          />
        </ToastProvider>,
      )
    })

    const text = document.body.textContent ?? ''
    expect(selectedColumns).toHaveBeenCalledWith('id, name, asset_code, total_quantity')
    // Must contain product name and stock quantity
    expect(text).toContain('Gaffer Tape 2in Black')
    expect(text).toContain('Available in stock: 45')

    // Must NOT contain rupees, paisa or currency labels
    expect(text).not.toContain('Rs.')
    expect(text).not.toContain('NPR')
    expect(text).not.toContain('Pricing (1-time unit sale)')
    expect(text).not.toContain('Line Total')
  })

  it('AddConsumableModal reveals pricing to Owner / desk role', async () => {
    const client = await getSupabaseClientAsync()
    vi.spyOn(client, 'from').mockImplementation(((table: string) => {
      if (table === 'products_v') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () =>
                  Promise.resolve({
                    data: [
                      {
                        id: 'p-gaffer-1',
                        name: 'Gaffer Tape 2in Black',
                        asset_code: 'GAFF-BLK',
                        unit_sale_price: 15.0,
                        total_quantity: 45,
                      },
                    ],
                    error: null,
                  }),
              }),
            }),
          }),
        } as any
      }
      return (client as any).from(table)
    }) as any)

    await act(async () => {
      root.render(
        <ToastProvider>
          <AddConsumableModal
            isOpen={true}
            onClose={() => {}}
            bookingId={B_TEST_ID}
            userId="u-owner-1"
            userRole="Owner"
            defaultNote="Added by Owner"
          />
        </ToastProvider>,
      )
    })

    const text = document.body.textContent ?? ''
    expect(text).toContain('Gaffer Tape 2in Black')
    expect(text).toContain('Pricing (1-time unit sale)')
    expect(text).toContain('Line Total')
  })

  it('asks before discarding a changed quantity', async () => {
    const onClose = vi.fn()
    await act(async () => {
      root.render(<ToastProvider><AddConsumableModal isOpen onClose={onClose} bookingId={B_TEST_ID} userId={mockUser.id} userRole="Warehouse" /></ToastProvider>)
    })
    const button = (label: string) => Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.trim() === label)!
    await act(async () => { document.body.querySelector<HTMLButtonElement>('[aria-label="Increase quantity"]')!.click() })
    await act(async () => { button('Cancel').click() })
    expect(document.body.textContent).toContain('Discard this consumable?')
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => { button('Keep editing').click() })
    expect((document.body.querySelector('#consumable-qty-input') as HTMLInputElement).value).toBe('2')
    await act(async () => { button('Cancel').click() })
    await act(async () => { button('Discard').click() })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not offer an offline write or claim it was queued', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const action = vi.spyOn(addConsumableLineModule, 'addConsumableLine')
    await act(async () => { root.render(<ToastProvider><AddConsumableModal isOpen onClose={() => {}} bookingId={B_TEST_ID} userId={mockUser.id} userRole="Warehouse" /></ToastProvider>) })
    expect(document.body.textContent).toContain('You are offline. Reconnect before adding this consumable; it has not been saved.')
    const submit = Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Add Consumable')!
    expect(submit.disabled).toBe(true)
    await act(async () => { submit.click() })
    expect(action).not.toHaveBeenCalled()
  })

  it('does not claim success when the action returns no confirmed line', async () => {
    const client = await getSupabaseClientAsync()
    vi.spyOn(client, 'from').mockImplementation((() => ({
      select: () => ({ eq: () => ({ eq: () => ({ order: async () => ({ data: [{ id: 'p-gaffer-1', name: 'Tape', asset_code: 'TAPE', total_quantity: 10 }], error: null }) }) }) }),
    })) as any)
    vi.spyOn(addConsumableLineModule, 'addConsumableLine').mockResolvedValue({
      success: true, lineId: '', bookingId: B_TEST_ID, productId: 'p-gaffer-1', productName: 'Tape', qty: 1, unitPrice: null, lineTotal: null,
    })
    const onClose = vi.fn()
    await act(async () => { root.render(<ToastProvider><AddConsumableModal isOpen onClose={onClose} bookingId={B_TEST_ID} userId={mockUser.id} userRole="Warehouse" /></ToastProvider>) })
    const submit = Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Add Consumable')!
    await act(async () => { submit.click() })
    expect(onClose).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Could not confirm the addition')
    expect(document.body.textContent).not.toContain('Consumable added')
  })

  it('retries an unconfirmed addition with the same locked inputs and UUID', async () => {
    const client = await getSupabaseClientAsync()
    vi.spyOn(client, 'from').mockImplementation((() => ({
      select: () => ({ eq: () => ({ eq: () => ({ order: async () => ({ data: [{ id: 'p-gaffer-1', name: 'Tape', asset_code: 'TAPE', total_quantity: 10 }], error: null }) }) }) }),
    })) as any)
    const action = vi.spyOn(addConsumableLineModule, 'addConsumableLine')
      .mockRejectedValueOnce(new Error('response lost'))
      .mockResolvedValueOnce({ success: true, lineId: '44444444-4444-4444-8444-444444444444', bookingId: B_TEST_ID, productId: 'p-gaffer-1', productName: 'Tape', qty: 2, unitPrice: null, lineTotal: null })
    const onClose = vi.fn()
    await act(async () => { root.render(<ToastProvider><AddConsumableModal isOpen onClose={onClose} bookingId={B_TEST_ID} userId={mockUser.id} userRole="Warehouse" /></ToastProvider>) })
    const increase = document.body.querySelector<HTMLButtonElement>('[aria-label="Increase quantity"]')!
    const submit = () => Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Add Consumable')!
    await act(async () => { increase.click() })
    await act(async () => { submit().click() })
    expect(increase.disabled).toBe(true)
    expect(document.body.textContent).toContain('check the booking before adding it again')
    await act(async () => { submit().click() })
    expect(action).toHaveBeenCalledTimes(2)
    expect(action.mock.calls[1]![0]).toEqual(action.mock.calls[0]![0])
    expect(action.mock.calls[0]![0].qty).toBe(2)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Submitting AddConsumableModal calls addConsumableLine action with floor note', async () => {
    const client = await getSupabaseClientAsync()
    vi.spyOn(client, 'from').mockImplementation(((table: string) => {
      if (table === 'products_v') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () =>
                  Promise.resolve({
                    data: [
                      {
                        id: 'p-gaffer-1',
                        name: 'Gaffer Tape 2in Black',
                        asset_code: 'GAFF-BLK',
                        unit_sale_price: 15.0,
                        total_quantity: 45,
                      },
                    ],
                    error: null,
                  }),
              }),
            }),
          }),
        } as any
      }
      return (client as any).from(table)
    }) as any)

    const addActionSpy = vi.spyOn(addConsumableLineModule, 'addConsumableLine').mockResolvedValue({
      success: true,
      lineId: '44444444-4444-4444-8444-444444444444',
      bookingId: B_TEST_ID,
      productId: 'p-gaffer-1',
      productName: 'Gaffer Tape 2in Black',
      qty: 2,
      unitPrice: null, // masked for floor role
      lineTotal: null,
    })

    const onAdded = vi.fn()
    const onClose = vi.fn()

    await act(async () => {
      root.render(
        <ToastProvider>
          <AddConsumableModal
            isOpen={true}
            onClose={onClose}
            bookingId={B_TEST_ID}
            userId={mockUser.id}
            userRole="Warehouse"
            onAdded={onAdded}
            defaultNote="Added by Warehouse User at Pack"
          />
        </ToastProvider>,
      )
    })

    // Increase quantity to 2
    const incBtn = Array.from(document.body.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === 'Increase quantity')
    expect(incBtn).toBeTruthy()
    await act(async () => {
      incBtn!.click()
    })

    // Submit
    const submitBtn = Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.includes('Add Consumable'))
    expect(submitBtn).toBeTruthy()
    await act(async () => {
      submitBtn!.click()
    })

    expect(addActionSpy).toHaveBeenCalledTimes(1)
    const callArg = addActionSpy.mock.calls[0]![0]
    expect(callArg.bookingId).toBe(B_TEST_ID)
    expect(callArg.productId).toBe('p-gaffer-1')
    expect(callArg.qty).toBe(2)
    expect(callArg.lineNote).toBe('Added by Warehouse User at Pack')
    expect(onAdded).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
