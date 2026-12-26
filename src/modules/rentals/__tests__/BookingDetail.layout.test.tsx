// @vitest-environment jsdom
/**
 * # Booking Detail — §4.2's layout, at all three widths, over QUERIED data
 *
 * Rewritten 21 Aug 2026 with the live conversion: the page no longer renders
 * `data/booking.ts`'s seeded B-715 — it reads `listBookings` /
 * `fetchFloorBooking` / `listInvoices` / `listPayments`, so this suite mocks
 * those four at the module seam (the same seam the screen imports through,
 * Law 2) and pins the same laws the old suite pinned:
 *
 *  1. the **six-step stepper**, read from `lib/workflow.ts`'s canonical order;
 *  2. **money blocks OMITTED, not greyed**, for a money-blind role — Law 6 —
 *     including the sticky bar, which is entirely money;
 *  3. the **sticky bottom bar** below 1280 and the **`[Items][Money][Docs]`
 *     segmented control** on phone;
 *  4. Law 5 stated where it can be broken: the deposit never enters
 *     Outstanding;
 *  5. the header arrangement — `[Operations ▾]`, the `[⋮]` overflow, and Save
 *     draft disabled WITH its reason.
 *
 * Environment pragma per `vitest.config.ts`, which keeps the suite on `node`.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ToastProvider } from '../../../components/ui/Toast'
import { getSetting } from '../../../lib/settingsStore'

const pdfCalls = vi.hoisted(() => ({ packing: [] as Record<string, unknown>[] }))
vi.mock('../../../lib/pdf/exportPdf', () => ({
  exportPackingListPdf: async (data: Record<string, unknown>) => {
    pdfCalls.packing.push(data)
    return { blob: new Blob(['pick-list']), bytes: new Uint8Array([1]) }
  },
  openPdfForPrint: vi.fn(),
}))

let role = 'Owner'
vi.mock('../../../lib/moneyVisibility', () => ({ useCanViewMoney: () => role !== 'Warehouse' }))
vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({
    user: { id: 'u-1', name: 'Babin Shrestha', role, isSharedDevice: false },
    loading: false,
    isLocked: false,
  }),
}))

// R-1219.4: the Rental Intelligence switch. Only that key is overridden; every other setting keeps its real value.
const pilot = vi.hoisted(() => ({ on: false }))
vi.mock('../../../lib/settingsStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/settingsStore')>()
  return {
    ...actual,
    getSetting: (key: import('../../../lib/settingsStore').SettingKey) =>
      key === 'rentalIntelligenceEnabled' ? (pilot.on ? 'On' : 'Off') : actual.getSetting(key),
  }
})

// Layout tests must not leave a real contact request running past jsdom teardown.
vi.mock('../../../lib/queries/clients', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/queries/clients')>()
  return { ...actual, getClient: async () => null }
})

/* BookingOperationsMenu (rendered inside BookingDetail) calls useOperationsWorkspace.
   Mock the context so tests don't need a real provider (which renders OperationsShell). */
vi.mock('../../operations/OperationsWorkspaceContext', () => ({
  OperationsWorkspaceProvider: ({ children }: { children: unknown }) => children,
  useOperationsWorkspace: () => ({ openOperations: vi.fn(), closeOperations: vi.fn() }),
}))

/*
 * The query seam. Every figure below is what the DATABASE would answer —
 * paisa at the module boundary, exactly the row shapes the real modules
 * return — so the assertions are about rendering, not about arithmetic this
 * suite invented. `listBookings` answers only for B-715, so an unknown number
 * genuinely matches nothing (the identity test lives in the sibling suite).
 */
vi.mock('../../../lib/queries/bookings', () => {
  const BOOKING_ROW = {
    id: '11111111-1111-4111-8111-111111111111',
    bookingNo: 'B-715',
    clientId: 'c-1',
    clientName: 'Himalayan Films Pvt. Ltd.',
    project: 'Film Shoot',
    stage: 'Booked',
    pickupAtAd: '2026-07-16T00:15:00.000Z',
    returnAtAd: '2026-07-19T00:15:00.000Z',
    actualReturnAtAd: null,
    deliveryType: 'Client Pickup',
    pickupLocation: 'Kathmandu Main',
    returnLocation: 'Kathmandu Main',
    quoteExpiresAtAd: null,
    createdAtAd: '2026-07-09T00:00:00.000Z',
    itemCount: 18,
    depositRequired: 5_000_000,
    isCancelled: false,
    isClosed: false,
  }
  return {
    listBookings: async (opts: { chips?: { booking_no?: readonly string[] } }) => ({
      rows: opts.chips?.booking_no?.includes('B-715') ? [BOOKING_ROW] : [],
      total: null,
    }),
    fetchFloorBooking: async (ref: string) =>
      ref === 'B-715'
        ? {
            id: BOOKING_ROW.id,
            bookingNo: 'B-715',
            stage: 'Booked',
            clientName: BOOKING_ROW.clientName,
            project: BOOKING_ROW.project,
            pickupAtAd: BOOKING_ROW.pickupAtAd,
            returnAtAd: BOOKING_ROW.returnAtAd,
            actualReturnAtAd: null,
            deliveryType: 'Client Pickup',
            isCancelled: false,
            isClosed: false,
            linesPresence: 'present',
            lines: [
              {
                id: 'l-1',
                qty: 1,
                lineType: 'Equipment',
                description: 'Sony FX3',
                productId: 'p-1',
                productName: 'Sony FX3',
                trackingMode: 'Serialised',
                parentLineId: null,
                sortOrder: 1,
                unitsPresence: 'present',
                units: [
                  {
                    id: 'u-1',
                    assetId: 'a-1',
                    serial: 'SN102',
                    assetTag: 'EQ000001-U01',
                    unitState: 'Ready',
                    isRequired: true,
                    packed: true,
                    damaged: false,
                    location: 'A2-01',
                  },
                ],
              },
              {
                id: 'l-2',
                qty: 3,
                lineType: 'Sub-rental',
                description: 'NISI Athena Prime Set',
                productId: null,
                productName: null,
                trackingMode: null,
                parentLineId: null,
                sortOrder: 2,
                unitsPresence: 'present',
                units: [],
              },
            ],
          }
        : null,
    isSubRentalBooking: (lines: readonly { lineType?: string; subRental?: boolean }[] = []) =>
      lines.some((l) => l.lineType === 'Sub-Rented' || l.lineType === 'Sub-rental' || Boolean(l.subRental)),
    isSubRentedLine: (line: { lineType?: string; subRental?: boolean }) =>
      line.lineType === 'Sub-Rented' || line.lineType === 'Sub-rental' || Boolean(line.subRental),
    paymentGlance: () => [],
    paymentDetailGroups: () => [],
  }
})

/* The page's third query seam (31 Aug, the Notes wave) — mocked like the two
   above so no mount reaches the real supabase client: vitest loads .env.local,
   whose VITE_DATA_SOURCE=live would otherwise send booking_notes reads over
   the wire mid-suite. Empty rows: these assertions are about layout, and the
   NotesCard's own behaviour is pinned by addBookingNote.test.ts + the browser. */
vi.mock('../../../lib/queries/bookingNotes', () => ({
  notesForBooking: (bookingId: string) => ({
    chips: { booking_id: [bookingId] },
    sort: { column: 'created_at', ascending: false },
  }),
  listBookingNotes: async () => ({ rows: [] }),
}))

vi.mock('../../../lib/queries/finance', () => {
  const INVOICE = {
    id: 'inv-1',
    invoiceNo: 'INV-901',
    bookingId: '11111111-1111-4111-8111-111111111111',
    bookingNo: 'B-715',
    clientId: 'c-1',
    clientName: 'Himalayan Films Pvt. Ltd.',
    status: 'Sent',
    issueDateAd: '2026-07-16',
    dueDateAd: '2026-07-31',
    currency: 'NPR',
    subtotal: 13_275_000,
    discountAmount: 929_300,
    discountPercent: 7,
    taxableAmount: 12_345_700,
    vatRate: 0.13,
    vatAmount: 1_604_900,
    totalAmount: 13_950_600,
    paidAmount: 1_500_000,
    outstandingAmount: 12_450_600,
    isVoid: false,
    voidedAtAd: null,
    voidReason: null,
    creditNoteNo: null,
    notes: null,
    createdAtAd: '2026-07-16T00:15:00.000Z',
  }
  const PAYMENT = {
    id: 'pay-1',
    paymentNo: 'PAY-2026-0001',
    bookingId: '11111111-1111-4111-8111-111111111111',
    bookingNo: 'B-715',
    invoiceId: 'inv-1',
    invoiceNo: 'INV-901',
    clientId: 'c-1',
    clientName: 'Himalayan Films Pvt. Ltd.',
    amount: 1_500_000,
    paymentType: 'Advance Payment',
    status: 'Received',
    paymentDateAd: '2026-07-10T04:00:00.000Z',
    channelGroup: null,
    bankName: null,
    transactionRef: 'TXN-9948123',
    notes: null,
    receivedById: 'u-9',
    createdAtAd: '2026-07-10T04:00:00.000Z',
  }
  return {
    listInvoices: async () => ({ rows: [INVOICE], total: null }),
    listPayments: async () => ({ rows: [PAYMENT], total: null }),
    invoicesForBooking: (bookingId: string) => ({ chips: { booking_id: [bookingId] } }),
    paymentsForBooking: (bookingId: string) => ({ chips: { booking_id: [bookingId] } }),
  }
})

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

const { default: BookingDetail } = await import('../BookingDetail')

let container: HTMLDivElement
let root: Root

async function mount(width: number, as = 'Owner') {
  role = as
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/rentals/B-715']}>
        <ToastProvider>
          <Routes>
            <Route path="/rentals/:bookingNo" element={<BookingDetail />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    )
  })
  // The reads are CHAINED: the head row must land before the invoice/payment
  // fetch effects even fire (they key on the booking's uuid). Each flush lets
  // one round of promise → setState → effect settle.
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

afterEach(async () => {
  if (root) await act(async () => root.unmount())
  container?.remove()
  role = 'Owner'
  pdfCalls.packing.length = 0
})

const text = () => container.textContent ?? ''
const allButtons = () => [...container.querySelectorAll('button')]
const button = (label: string) => allButtons().find((b) => b.textContent?.trim() === label)

/** §4.2's bottom bar — bottom-anchored sticky; every sticky rail is top-anchored. */
const stickyBars = () =>
  [...container.querySelectorAll('div')].filter((d) => d.style.position === 'sticky' && d.style.bottom !== '')

describe('§4.2 — the six-step stepper, from the QUERIED stage', () => {
  it('names all six canonical stages, in order, as a real list', async () => {
    await mount(1280)
    const steps = container.querySelector('ol[aria-label="Booking stages"]')
    expect(steps).not.toBeNull()
    const labels = [...(steps?.querySelectorAll('li') ?? [])].map((li) =>
      (li.firstElementChild?.nextElementSibling?.textContent ?? '').trim(),
    )
    expect(labels).toEqual(['Quote', 'Booked', 'Packed', 'On Rent', 'Returned', 'Closed'])
  })

  it('marks exactly one step as current, and it is the booking’s own stage', async () => {
    await mount(1280)
    const current = [...container.querySelectorAll('li[aria-current="step"]')]
    expect(current).toHaveLength(1)
    expect(current[0]?.textContent).toContain('Booked')
  })

  it('carries an icon in every node, so the fill is never the only signal (Law 11)', async () => {
    await mount(1280)
    const nodes = [...container.querySelectorAll('ol[aria-label="Booking stages"] li svg')]
    expect(nodes).toHaveLength(6)
  })

  it('becomes the dot row on phone, with the position stated in words', async () => {
    await mount(420)
    expect(container.querySelector('ol[aria-label="Booking stages"]')).toBeNull()
    expect(text()).toContain('Step 2 of 6 — Booked')
  })
})

/* PLAN.md Phase 9, from main's Phase 9 work (ported 13 Oct 2026): the header
   says how old the page is, once BOTH of its reads have landed. */
describe('Phase 9 — the age badge', () => {
  it('reads "Updated Just now" once the booking and its lines have loaded', async () => {
    await mount(1280)
    expect(text()).toContain('Updated Just now')
    expect(text()).not.toContain('No cache')
  })

  // RULING 2026-10-16: on a phone fresh data keeps only the refresh button, so the words
  // stop taking the record title's width; Stale and Offline still say so in words.
  it('on a phone, keeps the refresh button but drops the fresh-data words', async () => {
    await mount(420)
    expect(text()).not.toContain('Updated Just now')
    expect(container.querySelector('button[aria-label="Refresh data"]')).not.toBeNull()
  })
})

describe('§4.2 — the phone segmented control', () => {
  it('is absent above 768, where every section renders at once', async () => {
    await mount(1280)
    expect(container.querySelector('[role="tablist"]')).toBeNull()
    expect(text()).toContain('Client & Schedule')
    expect(text()).toContain('Pricing & Payments')
    expect(text()).toContain('Documents')
  })

  it('offers [Items][Money][Docs] on phone, showing one at a time', async () => {
    await mount(420)
    const tabs = [...(container.querySelector('[role="tablist"]')?.querySelectorAll('[role="tab"]') ?? [])].map((t) =>
      t.textContent?.trim(),
    )
    expect(tabs).toEqual(['Items', 'Money', 'Docs'])
    // Items is the opening segment — witnessed by Block 2's heading, which
    // appears in no other segment.
    expect(text()).toContain('Equipment, Bundles & Services')
    expect(text()).not.toContain('No documents available for this rental yet.')
  })

  it('switches the page when a segment is picked', async () => {
    await mount(420)
    const docs = [...container.querySelectorAll('[role="tab"]')].find((t) => t.textContent?.trim() === 'Docs')
    await act(async () => {
      docs?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(text()).toContain('No documents available for this rental yet.')
    expect(text()).not.toContain('Equipment, Bundles & Services')
  })
})

describe('audit — payments have one action and no obstructing bottom bar', () => {
  it('has no bar on desktop, where the rail itself is on screen', async () => {
    await mount(1280)
    expect(button('Record Payment')).toBeDefined() // Block 4's own button
    expect(stickyBars()).toHaveLength(0)
  })

  it('keeps the invoice total and one payment action in the body at tablet', async () => {
    await mount(1000)
    const sticky = stickyBars()
    expect(sticky).toHaveLength(0)
    expect(text()).toContain('Rental Total')
    // formatMoney(13,950,600 paisa) — the invoice's own column, not a figure
    // the screen computed.
    expect(text()).toContain('1,39,506')
    // Deduplicated in Card 1 (RULING 2026-11-10: G-1) — exactly one payment action in Quick Actions
    expect(allButtons().filter((b) => b.textContent?.trim() === 'Record Payment')).toHaveLength(1)
  })

  it('keeps the phone free of an obstructing payment bar', async () => {
    await mount(420)
    const sticky = stickyBars()
    expect(sticky).toHaveLength(0)
  })
})

describe('Law 6 — money blocks are OMITTED for money-blind roles, not greyed', () => {
  it('renders NOT ONE rupee figure anywhere on the page', async () => {
    await mount(1280, 'Warehouse')
    // Matching the CURRENCY rather than a list of labels is what makes this
    // catch the next leak too — it found three real ones on 12 Aug.
    expect(text()).not.toMatch(/Rs\s?[\d,]/)
  })

  it('drops the whole Pricing & Payments block, omitted rather than greyed', async () => {
    await mount(1280, 'Warehouse')
    expect(text()).not.toContain('Pricing & Payments')
    // 'Rental Total' lives only inside money surfaces. ('Outstanding' alone is
    // not asserted — the unconditional FooterNote states Law 5 in words for
    // every role, which is a sentence, not a figure.)
    expect(text()).not.toContain('Rental Total')
    expect(button('Record Payment')).toBeUndefined()
    expect(button('Receive Payment')).toBeUndefined()
  })

  it('drops the Money SEGMENT on phone, rather than offering an empty tab', async () => {
    await mount(420, 'Warehouse')
    const tabs = [...container.querySelectorAll('[role="tab"]')].map((t) => t.textContent?.trim())
    expect(tabs).toEqual(['Items', 'Docs'])
  })

  it('drops the sticky bar entirely below 1280 — every part of it is money', async () => {
    await mount(1000, 'Warehouse')
    expect(stickyBars()).toHaveLength(0)
  })

  it('still shows the stepper and the item list, which are not money', async () => {
    await mount(1280, 'Warehouse')
    expect(container.querySelector('ol[aria-label="Booking stages"]')).not.toBeNull()
    expect(text()).toContain('Equipment, Bundles & Services')
    expect(text()).toContain('Sony FX3')
  })
})

describe('Law 5 — the deposit is a liability and says so where it could be misread', () => {
  it('states it beside the deposit ledger', async () => {
    await mount(1280)
    expect(text()).toContain('never reduces Outstanding')
  })
})

describe('Law 16 — unwired surfaces do not invent booking data', () => {
  it('keeps only the activity gap and never invents an alert', async () => {
    await mount(1280)
    expect(text()).toContain('No activity recorded yet.')
    // And none of the seed's invented content survives.
    expect(text()).not.toContain('only 2 left this week')
    expect(text()).not.toContain('Draft created')
  })
})

describe('§4.2 header — [Operations ▾] and [⋮], with dead controls removed', () => {
  it('keeps Operations as its own control', async () => {
    await mount(1280)
    // RULING 2026-10-15: the 44px icon at every width; its accessible name is still "Operations".
    expect(allButtons().find((b) => b.getAttribute('aria-label') === 'Operations')).toBeDefined()
  })

  it('moves Extend, Assign Crew and Sub-Rental into the overflow rather than dropping them', async () => {
    await mount(1280)
    const more = allButtons().find((b) => b.getAttribute('aria-label') === 'More booking actions')
    expect(more).toBeDefined()
    expect(more?.getAttribute('aria-expanded')).toBe('false')

    await act(async () => {
      more?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    const items = [...document.querySelectorAll('[role="menuitem"]')].map((i) => i.textContent?.trim())
    /* All remaining rows lead to a real action. The former Save draft entry
       had no persistence path and was removed rather than masquerading as a
       disabled action. RULING 2026-10-15: the booking's own rows lead the one
       More, ahead of the rental groups; its Cancel is the rental group's. */
    expect(items.slice(0, 6)).toEqual([
      'Print pick list',
      'Print booking',
      'Message client',
      'Extend rental',
      'Assign crew',
      'Create sub-rental',
    ])
    expect(items).toContain('Cancel Rental')
    expect(items).not.toContain('Cancel booking')
    expect(items).not.toContain('Save draft')
  })

  it('prints the money-blind pick list from Booking Detail with its booking route and asset code', async () => {
    await mount(1280, 'Warehouse')
    const more = allButtons().find((b) => b.getAttribute('aria-label') === 'More booking actions')
    await act(async () => {
      more?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    const printPickList = [...document.querySelectorAll('[role="menuitem"]')].find(
      (item) => item.textContent?.trim() === 'Print pick list',
    )
    expect(printPickList).toBeDefined()
    await act(async () => {
      printPickList?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await Promise.resolve()
    })

    expect(pdfCalls.packing).toHaveLength(1)
    expect(pdfCalls.packing[0]).toMatchObject({
      bookingNo: 'B-715',
      clientName: 'Himalayan Films Pvt. Ltd.',
    })
    expect(pdfCalls.packing[0]?.bookingUrl).toContain('/rentals/B-715')
    expect(pdfCalls.packing[0]?.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ assetCode: 'EQ000001-U01', serialNo: 'SN102' })]),
    )
    expect(JSON.stringify(pdfCalls.packing[0])).not.toMatch(/price|rate|total|deposit|paisa/i)
  })
})

/*
 * RULING 2026-10-15 (Booking Detail header): the header holds the title, the
 * search and ONE primary. Operations stays as the booking's floor door, and
 * every other control lives in ONE More. The old desktop cluster (stage badge,
 * WhatsApp, More ▾, Operations ▾, Print booking and a second ⋮) was 610px and
 * squeezed "902 · Annapurna Media Pvt. Ltd." to 37px at 1280 with the sidebar
 * open. This suite fails on that cluster.
 */
describe('15 Oct header rule — the stage action, Operations and ONE More, at every width', () => {
  /** What a screen reader announces for each header control, in order. */
  const headerControls = () =>
    [...(container.querySelector('.page-actions')?.querySelectorAll('button') ?? [])].map(
      (b) => b.getAttribute('aria-label') ?? b.textContent?.trim() ?? '',
    )

  for (const width of [420, 1024, 1280, 1440]) {
    it(`renders exactly Operations, More and the stage action at ${width}px`, async () => {
      await mount(width)
      expect(headerControls()).toEqual(['Operations', 'More booking actions', 'Start Packing'])
    })
  }

  it('leaves the stage to the stepper rather than repeating it as a header badge', async () => {
    await mount(1280)
    expect(container.querySelector('.page-actions')?.textContent?.toLowerCase()).not.toContain('booked')
    expect(container.querySelector('li[aria-current="step"]')?.textContent).toContain('Booked')
  })

  it.each([['Coordinator', true], ['Warehouse', false]])('offers Extend rental to the desk roles only: %s', async (as, offered) => {
    await mount(1280, as as string)
    const more = allButtons().find((b) => b.getAttribute('aria-label') === 'More booking actions')
    await act(async () => {
      more?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    const items = [...document.querySelectorAll('[role="menuitem"]')].map((i) => i.textContent?.trim() ?? '')
    expect(items.includes('Extend rental')).toBe(offered)
  })

  it('keeps every moved action one menu away, with one Cancel', async () => {
    await mount(1280)
    const more = allButtons().find((b) => b.getAttribute('aria-label') === 'More booking actions')
    await act(async () => {
      more?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    const items = [...document.querySelectorAll('[role="menuitem"]')].map((i) => i.textContent?.trim() ?? '')
    for (const label of ['Print pick list', 'Print booking', 'Message client', 'Extend rental', 'Assign crew', 'Create sub-rental']) {
      expect(items, `${label} should be in More`).toContain(label)
    }
    expect(items.filter((i) => i.startsWith('Cancel'))).toEqual(['Cancel Rental'])
  })
})

/*
 * RULING 2026-10-16 (phone header): at 375px the header held back 44, the title, Operations 44,
 * More 44, the stage action, Search 44 and the avatar 44. "Receive Overdue Return" (182px)
 * overflowed it by 37px and left the title 0px. On a phone the stage action is an icon over one
 * word (its full name stays the accessible name and tooltip), and Search moves into the More.
 * Measured in the mock at 375 and 390; jsdom has no layout, so this pins the structure.
 */
describe('16 Oct phone header — a one-word stage action and Search in the More', () => {
  const stageAction = () =>
    [...(container.querySelector('.page-actions')?.querySelectorAll('button') ?? [])].find(
      (b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === 'Start Packing',
    )
  const openMore = async () => {
    const more = allButtons().find((b) => b.getAttribute('aria-label') === 'More booking actions')
    await act(async () => {
      more?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    return [...document.querySelectorAll('[role="menuitem"]')]
  }

  for (const width of [375, 390]) {
    it(`shows the stage action as one word, still named in full, at ${width}px`, async () => {
      await mount(width)
      const action = stageAction()
      expect(action).toBeDefined()
      expect(action?.querySelector('.ui-button__label')?.textContent).toBe('Pack')
      expect(action?.getAttribute('title')).toBe('Start Packing')
      // Law 15: the stacked form keeps the 44px floor.
      expect(action?.style.minHeight).toBe('44px')
    })

    it(`puts Search in the More, where it opens the command palette, at ${width}px`, async () => {
      await mount(width)
      const opened = vi.fn()
      window.addEventListener('open-command-palette', opened)
      const search = (await openMore()).find((i) => i.textContent?.trim() === 'Search')
      expect(search).toBeDefined()
      await act(async () => {
        search?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      })
      window.removeEventListener('open-command-palette', opened)
      expect(opened).toHaveBeenCalledTimes(1)
    })
  }

  for (const width of [768, 1280]) {
    it(`keeps the full label and no Search row at ${width}px`, async () => {
      await mount(width)
      expect(stageAction()?.textContent?.trim()).toBe('Start Packing')
      expect(stageAction()?.hasAttribute('aria-label')).toBe(false)
      const items = (await openMore()).map((i) => i.textContent?.trim())
      expect(items).not.toContain('Search')
    })
  }
})

/**
 * Law 17 on the READ path — PLAN.md §6.1, "the word customer appears nowhere
 * in the UI".
 *
 * The mocked booking above already carries the real stored value,
 * `deliveryType: 'Customer Pickup'` — that is the `delivery_type` enum member
 * (`0001_enums.sql:34`), and **all 246 live bookings carry it**. The write path
 * mapped label → enum from the start (`createRental.ts:100`); the inverse was
 * never written, so the raw enum rendered straight into the DOM here.
 *
 * This asserts the rendered text, which is the only thing Law 17 governs. The
 * three older Law-17 tests assert over static label constants and structurally
 * cannot catch a value that arrives from the database.
 */
describe('Law 17 — a stored delivery type never reaches the DOM raw', () => {
  it('renders "Client Pickup" for the stored delivery type', async () => {
    await mount(1440)
    expect(text()).toContain('Client Pickup')
  })

  it('never renders the banned word, at any width', async () => {
    for (const width of [390, 1024, 1440]) {
      await mount(width)
      expect(text().toLowerCase()).not.toContain('customer')
    }
  })
})

/* R-1219.4 restores the gate that R-1218.4 and R-1219.1 rule: the item shows only when the switch is On and
   the role is one of the four pilot roles. Each role gets a fresh mount. Every read first asserts that the More
   menu opened (Print booking is unconditional), so an empty menu cannot pass a negative check. */
describe('Rental Intelligence pilot menu gate (R-1219.4)', () => {
  afterEach(() => {
    pilot.on = false
  })

  async function moreItemsAs(as: string): Promise<string[]> {
    if (root) await act(async () => root.unmount())
    container?.remove()
    await mount(1280, as)
    const more = allButtons().find((b) => b.getAttribute('aria-label') === 'More booking actions')
    expect(more, `More booking actions is present for ${as}`).toBeDefined()
    await act(async () => {
      more?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    const items = [...document.querySelectorAll('[role="menuitem"]')].map((i) => i.textContent?.trim() ?? '')
    expect(items, `the More menu opened for ${as}`).toContain('Print booking')
    return items
  }

  it('hides the item from Owner while the switch is Off, the shipped default', async () => {
    pilot.on = false
    expect(getSetting('rentalIntelligenceEnabled')).toBe('Off')
    expect(await moreItemsAs('Owner')).not.toContain('Rental Intelligence')
  })

  it('shows the item, once On, to Owner, Admin, Manager and Coordinator', async () => {
    pilot.on = true
    expect(getSetting('rentalIntelligenceEnabled')).toBe('On')
    for (const as of ['Owner', 'Admin', 'Manager', 'Coordinator']) {
      expect(await moreItemsAs(as), as).toContain('Rental Intelligence')
    }
  })

  it('never shows the item to Accounts, Warehouse, Technician, Driver or Client, even when On', async () => {
    pilot.on = true
    expect(getSetting('rentalIntelligenceEnabled')).toBe('On')
    for (const as of ['Accounts', 'Warehouse', 'Technician', 'Driver', 'Client']) {
      expect(await moreItemsAs(as), as).not.toContain('Rental Intelligence')
    }
  })
})
