// @vitest-environment jsdom
// Regression test (recovered guard, archived #509 / T3-13 via #575 GLM lane):
// a draft containing a Sub-rental line refuses Save draft and Save quote with
// an inline reason, and never builds a persistence call. Sub-rental supplier
// details cannot be round-tripped through the draft store, so saving one would
// silently drop the supplier facts.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

const persistRentalDraft = vi.hoisted(() => vi.fn(async () => ({ success: true })))
const updateRentalQuote = vi.hoisted(() => vi.fn(async () => ({ success: true })))

vi.mock('../../../actions/rentals/saveDraft', () => ({
  saveDraft: persistRentalDraft,
  fetchRentalDraft: vi.fn(),
  convertDraft: vi.fn(),
  cancelDraft: vi.fn(),
}))
vi.mock('../../../actions/rentals/updateRentalQuote', () => ({
  prepareQuoteSave: vi.fn(),
  updateRentalQuote,
}))
vi.mock('../../../actions/rentals/changeBooking', () => ({
  changeBooking: vi.fn(),
  prepareBookingChange: vi.fn(),
}))
vi.mock('../../../actions/clients/updateClient', () => ({ updateClient: vi.fn() }))
vi.mock('../../../lib/queries/quoteEditor', () => ({
  quoteToDraft: vi.fn(),
  readBookingForChange: vi.fn(),
}))
vi.mock('../../../lib/supabase', () => ({
  IS_MOCK: false,
  newClientUuid: () => crypto.randomUUID(),
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) },
}))
vi.mock('../../../components/ui/RecordWorkspace', () => ({
  useUnsavedRecord: () => ({ setUnsavedRecord: vi.fn(), clearUnsavedRecord: vi.fn() }),
}))

import { useNewRentalDraft } from '../useNewRentalDraft'
import type { Line } from '../RentalLineItemsTree'
import { rupees } from '../../../../lib/money'

const USER = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', isSharedDevice: false }

function makeOptions(lines: Line[], quoteSnapshot: unknown = null) {
  return {
    searchParams: new URLSearchParams(),
    setSearchParams: vi.fn(),
    editBookingId: undefined,
    user: USER,
    client: null,
    clientPool: [],
    setSelectedClientId: vi.fn(),
    requiredDepositPaisa: rupees(0),
    dispatchContext: () => ({ userId: USER.id, role: 'Coordinator' as const, actionUuid: crypto.randomUUID() }),
    showSuccessToast: vi.fn(),
    setActionError: vi.fn(),
    doExit: vi.fn(),
    setExitPrompt: vi.fn(),
    confirmedSuccess: null,
    quoteSnapshot: quoteSnapshot as never,
    setQuoteSnapshot: vi.fn(),
    selectedClientId: null,
    project: 'Test',
    shootLocation: '',
    kind: 'Film / Cinema',
    kindOther: '',
    govId: '',
    pickup: '2026-12-20',
    pickupTime: '09:00',
    returnDate: '2026-12-25',
    returnTime: '18:00',
    deliveryType: 'Client Pickup' as const,
    pickupLocation: 'Kathmandu',
    returnLocation: 'Kathmandu',
    specialInstructions: '',
    lines,
    crew: [],
    deliveryChargePaisa: rupees(0),
    fuelChargePaisa: rupees(0),
    vehicle: '',
    numberPlate: '',
    driverContact: '',
    returnPickupType: 'Client Return' as const,
    returnPickupAddress: '',
    returnPickupTime: '',
    returnPickupChargePaisa: 0,
    discountPct: 0,
    vatOn: true,
    vatRatePercent: 13,
    advancePaisa: rupees(0),
    applyDraftFields: vi.fn(),
    setSavedDepositPaisa: vi.fn(),
    setManualDepositOverride: vi.fn(),
    setManualDepositAmount: vi.fn(),
    setDepositOverrideReason: vi.fn(),
    setDepositAuthorizedBy: vi.fn(),
  }
}

const SUB_RENTAL_LINE = {
  id: 'subrental-1',
  clientUuid: 'subrental-1-cu',
  lineType: 'Sub-rental',
  name: 'Generator from partner',
  qty: 1,
  days: 2,
  ratePaisa: 500000,
  discountPct: 0,
  committedTo: null,
  serial: null,
  location: null,
} as unknown as Line

let container: HTMLDivElement | null = null
let root: Root | null = null
let errors: string[] = []
let api: ReturnType<typeof useNewRentalDraft> | null = null

function Harness(props: { lines: Line[]; quoteSnapshot?: unknown }) {
  const [actionErrors, setActionError] = useState<string[]>([])
  api = useNewRentalDraft({ ...makeOptions(props.lines, props.quoteSnapshot), setActionError: (msg: string | null) => {
    setActionError((prev) => (msg === null ? prev : [...prev, msg]))
  } })
  errors = actionErrors
  return null
}

async function mount(lines: Line[], quoteSnapshot?: unknown) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root!.render(<Harness lines={lines} quoteSnapshot={quoteSnapshot} />)
  })
}

afterEach(async () => {
  await act(async () => root?.unmount())
  container?.remove()
  container = null
  root = null
  errors = []
  persistRentalDraft.mockClear()
  updateRentalQuote.mockClear()
})

describe('useNewRentalDraft sub-rental save guard (T3-13, #575 recovery)', () => {
  it('Save draft refuses with an inline reason and never persists', async () => {
    await mount([SUB_RENTAL_LINE])
    await act(async () => {
      api!.saveDraft()
      await Promise.resolve()
    })
    expect(errors.some((e) => e.includes('Sub-rental details cannot be saved from this screen yet'))).toBe(true)
    expect(persistRentalDraft).not.toHaveBeenCalled()
  })

  it('Save quote refuses with an inline reason and never calls the quote RPC', async () => {
    // A snapshot must exist for saveQuote to reach the guard; its content is
    // irrelevant because the refusal happens before any snapshot read.
    const fakeSnapshot = { bookingId: 'x', lines: [] } as unknown
    await mount([SUB_RENTAL_LINE], fakeSnapshot)
    await act(async () => {
      await api!.saveQuote()
    })
    expect(errors.some((e) => e.includes('supplier details cannot be saved from this screen'))).toBe(true)
    expect(updateRentalQuote).not.toHaveBeenCalled()
  })
})
