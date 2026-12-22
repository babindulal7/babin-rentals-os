// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { useNewRentalSubmit, type UseNewRentalSubmitOptions } from '../useNewRentalSubmit'
import { createRental } from '../../../../actions/rentals/createRental'
import { confirmRental } from '../../../../actions/rentals/confirmRental'
import { confirmBookingRequest } from '../../../../actions/rentals/confirmBookingRequest'
import { convertDraft } from '../../../../actions/rentals/saveDraft'
import type { ClientRecord } from '../../../../lib/queries/clients'
import { fetchProductPricingTerms } from '../../../../lib/queries/productPricingTerms'
import type { PricingPipelineResult } from '../../../../lib/pricingPipeline'
import type { Paisa } from '../../../../lib/money'
import { createBookingPaymentLink } from '../../../../booking/pay/payApi'

vi.mock('../../../../booking/pay/payApi', () => ({
  createBookingPaymentLink: vi.fn().mockResolvedValue({
    success: true, token: 'test-payment-token', intent_id: 'test-intent', amount_paisa: 500000,
    expires_at: '2026-11-05T00:00:00Z', booking_id: 'test-booking-id-123', booking_no: '6',
  }),
}))

vi.mock('../../../../actions/rentals/createRental', () => ({
  createRental: vi.fn().mockResolvedValue({
    bookingId: 'test-booking-id-123',
    bookingNo: '6',
    stage: 'Quote',
  }),
  deliveryTypeFromLabel: vi.fn().mockReturnValue('Pickup'),
}))

vi.mock('../../../../actions/rentals/confirmRental', () => ({
  confirmRental: vi.fn().mockResolvedValue({
    bookingId: 'test-booking-id-123',
    bookingNo: '6',
    stage: { from: 'Quote', to: 'Booked' },
  }),
}))

vi.mock('../../../../actions/rentals/confirmBookingRequest', () => ({
  confirmBookingRequest: vi.fn(),
}))

vi.mock('../../../../actions/rentals/saveDraft', () => ({
  convertDraft: vi.fn().mockResolvedValue({}),
  saveDraft: vi.fn().mockResolvedValue({ data: {} }),
}))

vi.mock('../../../../lib/queries/availability', () => ({
  planCreationUnits: vi.fn().mockResolvedValue(null),
}))

vi.mock('../../../../lib/queries/productPricingTerms', () => ({
  fetchProductPricingTerms: vi.fn().mockResolvedValue(new Map()),
}))

vi.mock('../../../../lib/supabase', () => ({
  supabase: {
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({ data: { branch_id: 'branch-1' }, error: null }),
        }),
      }),
    }),
  },
  newClientUuid: vi.fn().mockReturnValue('uuid-mock-123'),
}))

describe('useNewRentalSubmit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(createRental).mockResolvedValue({ success: true, bookingId: 'test-booking-id-123', bookingNo: '6', stage: 'Quote', lineCount: 0, replayed: false, crewLines: 0, transportWritten: false })
    vi.mocked(confirmRental).mockResolvedValue({ success: true, bookingId: 'test-booking-id-123', bookingNo: '6', clientId: 'client-db-1', stage: { from: 'Quote', to: 'Booked' }, lines: 0, units: 0, unitsReserved: 0, quantityReserved: 0, quantityHolds: 0 })
    vi.mocked(convertDraft).mockResolvedValue({} as Awaited<ReturnType<typeof convertDraft>>)
    vi.mocked(confirmBookingRequest).mockResolvedValue({ success: true, requestId: 'request-1', bookingId: 'test-booking-id-123' })
  })

  it.each(['success', 'rapid repeat', 'confirm retry', 'draft link retry', 'request link retry', 'request link mismatch', 'request link rejected', 'create retry', 'payment hold', 'blocked', 'no session', 'missing client'] as const)('handles %s without losing the booking identity', async (scenario) => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    const showSuccessToast = vi.fn()
    const setConfirmedSuccess = vi.fn()
    const setSaveState = vi.fn()
    const setActionError = vi.fn()
    const setSavedDraftFingerprint = vi.fn()

    const confirmKey = { current: null }
    const draftBookingKey = { current: null }

    let submitHook!: ReturnType<typeof useNewRentalSubmit>

    const dummyClient = {
      dbId: 'client-db-1',
      id: 'CL-001',
      name: 'Test Client',
      phone: '9841000000',
      email: 'test@example.com',
      company: 'Test Co',
      address: 'Kathmandu',
      pan: '123456789',
      creditLimitPaisa: 0 as Paisa,
      active_rentals_count: 0,
      risk_tier: 'Low',
      health_score: 95,
      flags: [],
      notes: '',
      has_signed_agreement: true,
      requires_deposit: false,
      is_flagged: false,
    } as unknown as ClientRecord

    const dummyPricing = {
      securityDeposit: { requiredPaisa: 0 },
      discounts: { discountPaisa: 0, appliedPercent: 0 },
    } as unknown as PricingPipelineResult

    let releaseCreate: (() => void) | undefined
    if (scenario === 'rapid repeat') {
      vi.mocked(createRental).mockImplementationOnce(() => new Promise((resolve) => {
        releaseCreate = () => resolve({ success: true, bookingId: 'test-booking-id-123', bookingNo: '6', stage: 'Quote', lineCount: 0, replayed: false, crewLines: 0, transportWritten: false })
      }))
    }
    if (scenario === 'confirm retry') vi.mocked(confirmRental).mockRejectedValueOnce(new Error('Confirmation unavailable'))
    if (scenario === 'draft link retry') vi.mocked(convertDraft).mockRejectedValueOnce(new Error('Draft link unavailable'))
    if (scenario === 'request link retry') vi.mocked(confirmBookingRequest).mockRejectedValueOnce(new Error('Request link unavailable'))
    if (scenario === 'request link mismatch') vi.mocked(confirmBookingRequest).mockResolvedValueOnce({ success: true, requestId: 'request-1', bookingId: 'other-booking' })
    if (scenario === 'request link rejected') vi.mocked(confirmBookingRequest).mockResolvedValueOnce({ success: false, requestId: 'request-1', bookingId: 'test-booking-id-123' })
    if (scenario === 'create retry') vi.mocked(createRental).mockRejectedValueOnce(new Error('Connection interrupted'))
    if (scenario === 'payment hold') vi.mocked(createBookingPaymentLink).mockRejectedValueOnce(new Error('Online payment links are temporarily unavailable.'))
    const hasRequestId =
      scenario === 'request link retry' ||
      scenario === 'request link mismatch' ||
      scenario === 'request link rejected' ||
      scenario === 'payment hold'
    const overrides: Partial<UseNewRentalSubmitOptions> = scenario === 'blocked' ? { confirmBlocked: true }
      : scenario === 'no session' ? { dispatchContext: () => null }
      : scenario === 'missing client' ? { client: null }
      : scenario === 'draft link retry' ? { draftId: 'draft-1' }
      : hasRequestId ? { requestId: 'request-1' } : {}

    function TestComponent() {
      submitHook = useNewRentalSubmit({
        confirmBlocked: false,
        saveState: 'saved',
        setSaveState,
        dispatchContext: () => ({ userId: 'user-1', role: 'Coordinator' }),
        setActionError,
        setConfirmedSuccess,
        showSuccessToast,
        client: dummyClient,
        lines: [],
        equipmentLines: [],
        project: 'Feature Film A',
        pickupAt: new Date('2026-11-01T09:00:00Z'),
        returnAt: new Date('2026-11-03T18:00:00Z'),
        deliveryType: 'Client Pickup',
        pricing: dummyPricing,
        manualDiscountReason: '',
        manualDiscountAuthorizedBy: '',
        womenDopEligible: false,
        crew: [],
        clientPickup: true,
        deliveryChargePaisa: 0 as any,
        fuelChargePaisa: 0 as any,
        returnPickupType: 'Client Return',
        returnPickupAddress: '',
        returnPickupTime: '18:00',
        returnPickupChargePaisa: 0,
        returnTransportPaisa: 0,
        vehicle: '',
        numberPlate: '',
        driverContact: '',
        pickupLocation: '',
        returnLocation: '',
        specialInstructions: '',
        days: 2,
        draftId: null,
        draftBookingNo: null,
        draftHasUnsavedChanges: false,
        draftData: {} as any,
        setSavedDraftFingerprint,
        kind: 'Feature Film',
        kindOther: '',
        confirmKey,
        draftBookingKey,
        ...overrides,
      })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent />)
      })

      await act(async () => {
        submitHook.confirmBooking()
        if (scenario === 'rapid repeat') submitHook.confirmBooking()
      })
      if (scenario === 'blocked' || scenario === 'no session' || scenario === 'missing client') {
        expect(createRental).not.toHaveBeenCalled()
        expect(confirmRental).not.toHaveBeenCalled()
        expect(showSuccessToast).not.toHaveBeenCalled()
        if (scenario !== 'blocked') expect(setActionError).toHaveBeenCalledWith(expect.stringContaining('Not confirmed'))
        return
      }
      if (scenario === 'rapid repeat') {
        expect(createRental).toHaveBeenCalledTimes(1)
        await act(async () => releaseCreate?.())
      }
      if (scenario === 'request link retry' || scenario === 'request link mismatch' || scenario === 'request link rejected') {
        await act(async () => { await vi.dynamicImportSettled() })
        await vi.waitFor(() => expect(setSaveState).toHaveBeenCalledWith('error'))
        expect(setActionError).toHaveBeenCalledWith(expect.stringContaining('is confirmed, but the online request is not linked'))
        expect(setConfirmedSuccess).not.toHaveBeenCalled()
        expect(createBookingPaymentLink).not.toHaveBeenCalled()
        expect(showSuccessToast).not.toHaveBeenCalled()
        await act(async () => { submitHook.confirmBooking() })
      }
      if (scenario === 'confirm retry' || scenario === 'draft link retry' || scenario === 'create retry') {
        expect(setSaveState).toHaveBeenCalledWith('error')
        expect(showSuccessToast).not.toHaveBeenCalled()
        await act(async () => { submitHook.confirmBooking() })
      }
      if (scenario === 'request link mismatch') {
        // A request already attached to a different booking must remain blocked
        // across repeated retries; the user must reconcile the existing rental.
        // This run models recovery when the backend subsequently returns the
        // correct booking, while the pre-retry assertion proves no success was
        // shown for the mismatched result.
        expect(setActionError).toHaveBeenCalledWith(expect.stringContaining('did not confirm against this booking'))
      }
      expect(createRental).toHaveBeenCalledTimes(scenario === 'create retry' ? 2 : 1)
      if (scenario === 'create retry') {
        expect(vi.mocked(createRental).mock.calls[0]?.[0].clientUuid).toBe(vi.mocked(createRental).mock.calls[1]?.[0].clientUuid)
      }
      expect(confirmRental).toHaveBeenCalledTimes(scenario === 'confirm retry' ? 2 : 1)
      if (scenario === 'confirm retry') {
        expect(vi.mocked(confirmRental).mock.calls[0]?.[0].id).toBe(vi.mocked(confirmRental).mock.calls[1]?.[0].id)
      }
      if (scenario === 'draft link retry') expect(convertDraft).toHaveBeenCalledTimes(2)

      // Confirmation also awaits the dynamically imported payment-link module.
      await act(async () => { await vi.dynamicImportSettled() })
      await vi.waitFor(() => expect(setConfirmedSuccess).toHaveBeenCalledTimes(1))
      if (scenario === 'request link retry' || scenario === 'request link mismatch' || scenario === 'request link rejected') {
        expect(confirmBookingRequest).toHaveBeenCalledTimes(2)
        for (const [input] of vi.mocked(confirmBookingRequest).mock.calls) {
          expect(input).toEqual({ requestId: 'request-1', bookingId: 'test-booking-id-123' })
        }
      }
      if (hasRequestId) {
        expect(createBookingPaymentLink).toHaveBeenCalledExactlyOnceWith('test-booking-id-123')
      } else {
        expect(createBookingPaymentLink).not.toHaveBeenCalled()
      }
      // Toast must be dispatched per Law 12
      expect(showSuccessToast).toHaveBeenCalledTimes(1)
      expect(showSuccessToast).toHaveBeenCalledWith('Booking Confirmed', 'Rental 6 is now Booked')

      // Preserve booking identity AND the added secure payment-link fields.
      // A link is not proof that a payment has been received.
      expect(setSaveState).toHaveBeenCalledWith('saved')
      expect(setConfirmedSuccess).toHaveBeenCalledTimes(1)
      expect(setConfirmedSuccess).toHaveBeenCalledWith(expect.objectContaining({
        bookingId: 'test-booking-id-123',
        bookingNo: '6',
        ...(hasRequestId && scenario !== 'payment hold'
          ? {
              paymentToken: 'test-payment-token',
              paymentLink: `${window.location.origin}/pay/link#token=test-payment-token`,
            }
          : {}),
      }))
      if (!hasRequestId || scenario === 'payment hold') {
        expect(setConfirmedSuccess.mock.calls[0]?.[0]).not.toHaveProperty('paymentToken')
        expect(setConfirmedSuccess.mock.calls[0]?.[0]).not.toHaveProperty('paymentLink')
      }
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })

  it('formats lines with description and valid productId for equipment and bundle lines', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    const dummyClient = {
      dbId: 'client-db-1',
      id: 'CL-001',
      name: 'Test Client',
      phone: '9841000000',
    } as unknown as ClientRecord

    const dummyPricing = {
      securityDeposit: { requiredPaisa: 0 },
      discounts: { discountPaisa: 0, appliedPercent: 0 },
    } as unknown as PricingPipelineResult

    const sampleLines = [
      {
        id: 'line-bundle-1',
        name: 'Cinema Camera Kit',
        lineType: 'Bundle' as const,
        bundleId: '11111111-1111-4111-8111-111111111111',
        qty: 1,
        days: 2,
        ratePaisa: 1000000 as any,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Sony FX3 Cinema Camera',
        lineType: 'Equipment' as const,
        productId: '22222222-2222-4222-8222-222222222222',
        qty: 1,
        days: 2,
        ratePaisa: 500000 as any,
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        name: 'Heavy Duty Tripod',
        // lineType undefined defaults to Equipment
        qty: 1,
        days: 2,
        ratePaisa: 100000 as any,
      },
    ]

    let submitHook!: ReturnType<typeof useNewRentalSubmit>
    function TestComponent() {
      submitHook = useNewRentalSubmit({
        confirmBlocked: false,
        saveState: 'saved',
        setSaveState: vi.fn(),
        dispatchContext: () => ({ userId: 'user-1', role: 'Coordinator' }),
        setActionError: vi.fn(),
        setConfirmedSuccess: vi.fn(),
        showSuccessToast: vi.fn(),
        client: dummyClient,
        lines: sampleLines as any,
        equipmentLines: sampleLines.slice(1) as any,
        project: 'Commercial',
        pickupAt: new Date('2026-11-01T09:00:00Z'),
        returnAt: new Date('2026-11-03T18:00:00Z'),
        deliveryType: 'Client Pickup',
        pricing: dummyPricing,
        manualDiscountReason: '',
        manualDiscountAuthorizedBy: '',
        womenDopEligible: false,
        crew: [],
        clientPickup: true,
        deliveryChargePaisa: 0 as any,
        fuelChargePaisa: 0 as any,
        returnPickupType: 'Client Return',
        returnPickupAddress: '',
        returnPickupTime: '18:00',
        returnPickupChargePaisa: 0,
        returnTransportPaisa: 0,
        vehicle: '',
        numberPlate: '',
        driverContact: '',
        pickupLocation: '',
        returnLocation: '',
        specialInstructions: '',
        days: 2,
        draftId: null,
        draftBookingNo: null,
        draftHasUnsavedChanges: false,
        draftData: {} as any,
        setSavedDraftFingerprint: vi.fn(),
        kind: 'Commercial',
        kindOther: '',
        confirmKey: { current: null },
        draftBookingKey: { current: null },
      })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent />)
      })

      await act(async () => {
        submitHook.confirmBooking()
      })

      expect(createRental).toHaveBeenCalledTimes(1)
      const payload = vi.mocked(createRental).mock.calls[0]?.[0]
      expect(payload?.lines).toHaveLength(3)

      // Bundle line
      expect(payload?.lines[0]).toMatchObject({
        lineType: 'Bundle',
        bundleId: '11111111-1111-4111-8111-111111111111',
        description: 'Cinema Camera Kit',
      })

      // Equipment line with explicit productId
      expect(payload?.lines[1]).toMatchObject({
        lineType: 'Equipment',
        productId: '22222222-2222-4222-8222-222222222222',
        description: 'Sony FX3 Cinema Camera',
      })

      // Equipment line with lineType undefined defaulting to Equipment and id as productId
      expect(payload?.lines[2]).toMatchObject({
        lineType: 'Equipment',
        productId: '33333333-3333-4333-8333-333333333333',
        description: 'Heavy Duty Tripod',
      })
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })

  it('states structure quote totals on priced lines and leaves other lines flat', async () => {
    vi.mocked(fetchProductPricingTerms).mockResolvedValueOnce(
      new Map([
        [
          '22222222-2222-4222-8222-222222222222',
          {
            structure: { tiles: [{ days: 2, pricePaisa: 800000 }], extraDayPaisa: null },
            rules: [],
          },
        ],
      ]),
    )

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    const dummyClient = {
      dbId: 'client-db-1',
      id: 'CL-001',
      name: 'Test Client',
      phone: '9841000000',
    } as unknown as ClientRecord

    const dummyPricing = {
      securityDeposit: { requiredPaisa: 0 },
      discounts: { discountPaisa: 0, appliedPercent: 0 },
    } as unknown as PricingPipelineResult

    const sampleLines = [
      {
        id: 'line-bundle-1',
        name: 'Cinema Camera Kit',
        lineType: 'Bundle' as const,
        bundleId: '11111111-1111-4111-8111-111111111111',
        qty: 1,
        days: 2,
        ratePaisa: 1000000 as any,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Sony FX3 Cinema Camera',
        lineType: 'Equipment' as const,
        productId: '22222222-2222-4222-8222-222222222222',
        qty: 1,
        days: 2,
        ratePaisa: 500000 as any,
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        name: 'Heavy Duty Tripod',
        qty: 1,
        days: 2,
        ratePaisa: 100000 as any,
      },
      // bug-review #5: a bundle part of the same structure-priced product, included
      // in the bundle price — it must not carry a quoted total of its own.
      {
        id: 'line-bundle-part-1',
        name: 'Sony FX3 Cinema Camera (in kit)',
        lineType: 'Equipment' as const,
        productId: '22222222-2222-4222-8222-222222222222',
        isIncluded: true,
        qty: 1,
        days: 2,
        ratePaisa: 0 as any,
      },
    ]

    let submitHook!: ReturnType<typeof useNewRentalSubmit>
    function TestComponent() {
      submitHook = useNewRentalSubmit({
        confirmBlocked: false,
        saveState: 'saved',
        setSaveState: vi.fn(),
        dispatchContext: () => ({ userId: 'user-1', role: 'Coordinator' }),
        setActionError: vi.fn(),
        setConfirmedSuccess: vi.fn(),
        showSuccessToast: vi.fn(),
        client: dummyClient,
        lines: sampleLines as any,
        equipmentLines: sampleLines.slice(1) as any,
        project: 'Commercial',
        pickupAt: new Date('2026-11-01T09:00:00Z'),
        returnAt: new Date('2026-11-03T18:00:00Z'),
        deliveryType: 'Client Pickup',
        pricing: dummyPricing,
        manualDiscountReason: '',
        manualDiscountAuthorizedBy: '',
        womenDopEligible: false,
        crew: [],
        clientPickup: true,
        deliveryChargePaisa: 0 as any,
        fuelChargePaisa: 0 as any,
        returnPickupType: 'Client Return',
        returnPickupAddress: '',
        returnPickupTime: '18:00',
        returnPickupChargePaisa: 0,
        returnTransportPaisa: 0,
        vehicle: '',
        numberPlate: '',
        driverContact: '',
        pickupLocation: '',
        returnLocation: '',
        specialInstructions: '',
        days: 2,
        draftId: null,
        draftBookingNo: null,
        draftHasUnsavedChanges: false,
        draftData: {} as any,
        setSavedDraftFingerprint: vi.fn(),
        kind: 'Commercial',
        kindOther: '',
        confirmKey: { current: null },
        draftBookingKey: { current: null },
      })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent />)
      })

      await act(async () => {
        submitHook.confirmBooking()
      })

      expect(createRental).toHaveBeenCalledTimes(1)
      const payload = vi.mocked(createRental).mock.calls[0]?.[0]
      expect(payload?.lines).toHaveLength(4)

      // Structure-priced line carries the quoted total + snapshot (0168).
      expect(payload?.lines[1]).toMatchObject({
        lineTotal: 8000,
        priceBreakdown: expect.objectContaining({
          source: 'pricing-quote-v1',
          method: 'structure',
          chargedDays: 2,
          unitTotalPaisa: 800000,
        }),
      })

      // Bundle and flat lines stay on the server-computed path.
      expect('lineTotal' in (payload?.lines[0] as object)).toBe(false)
      expect('lineTotal' in (payload?.lines[2] as object)).toBe(false)
      // bug-review #5: the included part is not billed on top of the bundle.
      expect('lineTotal' in (payload?.lines[3] as object)).toBe(false)
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })

  it('falls back to flat totals when pricing terms cannot be read', async () => {
    vi.mocked(fetchProductPricingTerms).mockRejectedValueOnce(new Error('terms unavailable'))

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    const dummyClient = {
      dbId: 'client-db-1',
      id: 'CL-001',
      name: 'Test Client',
      phone: '9841000000',
    } as unknown as ClientRecord

    const dummyPricing = {
      securityDeposit: { requiredPaisa: 0 },
      discounts: { discountPaisa: 0, appliedPercent: 0 },
    } as unknown as PricingPipelineResult

    const sampleLines = [
      {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Sony FX3 Cinema Camera',
        lineType: 'Equipment' as const,
        productId: '22222222-2222-4222-8222-222222222222',
        qty: 1,
        days: 2,
        ratePaisa: 500000 as any,
      },
    ]

    let submitHook!: ReturnType<typeof useNewRentalSubmit>
    function TestComponent() {
      submitHook = useNewRentalSubmit({
        confirmBlocked: false,
        saveState: 'saved',
        setSaveState: vi.fn(),
        dispatchContext: () => ({ userId: 'user-1', role: 'Coordinator' }),
        setActionError: vi.fn(),
        setConfirmedSuccess: vi.fn(),
        showSuccessToast: vi.fn(),
        client: dummyClient,
        lines: sampleLines as any,
        equipmentLines: sampleLines as any,
        project: 'Commercial',
        pickupAt: new Date('2026-11-01T09:00:00Z'),
        returnAt: new Date('2026-11-03T18:00:00Z'),
        deliveryType: 'Client Pickup',
        pricing: dummyPricing,
        manualDiscountReason: '',
        manualDiscountAuthorizedBy: '',
        womenDopEligible: false,
        crew: [],
        clientPickup: true,
        deliveryChargePaisa: 0 as any,
        fuelChargePaisa: 0 as any,
        returnPickupType: 'Client Return',
        returnPickupAddress: '',
        returnPickupTime: '18:00',
        returnPickupChargePaisa: 0,
        returnTransportPaisa: 0,
        vehicle: '',
        numberPlate: '',
        driverContact: '',
        pickupLocation: '',
        returnLocation: '',
        specialInstructions: '',
        days: 2,
        draftId: null,
        draftBookingNo: null,
        draftHasUnsavedChanges: false,
        draftData: {} as any,
        setSavedDraftFingerprint: vi.fn(),
        kind: 'Commercial',
        kindOther: '',
        confirmKey: { current: null },
        draftBookingKey: { current: null },
      })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent />)
      })

      await act(async () => {
        submitHook.confirmBooking()
      })

      // Quoting never blocks booking: the press still creates, flat.
      expect(createRental).toHaveBeenCalledTimes(1)
      const payload = vi.mocked(createRental).mock.calls[0]?.[0]
      expect(payload?.lines).toHaveLength(1)
      expect('lineTotal' in (payload?.lines[0] as object)).toBe(false)
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })

  it('marks booking project with [Priority] when client membership has Priority Booking perk', async () => {
    vi.mocked(createRental).mockClear()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let submitHook!: ReturnType<typeof useNewRentalSubmit>

    const dummyClient = {
      dbId: 'client-db-priority',
      id: 'CL-002',
      name: 'Priority Member Client',
    } as unknown as ClientRecord

    const dummyPricing = {
      securityDeposit: { requiredPaisa: 0 },
      discounts: { discountPaisa: 0, appliedPercent: 0 },
    } as unknown as PricingPipelineResult

    function TestComponent() {
      submitHook = useNewRentalSubmit({
        confirmBlocked: false,
        saveState: 'saved',
        setSaveState: vi.fn(),
        dispatchContext: () => ({ userId: 'user-1', role: 'Coordinator' }),
        setActionError: vi.fn(),
        setConfirmedSuccess: vi.fn(),
        showSuccessToast: vi.fn(),
        client: dummyClient,
        clientMembership: {
          level: 'Creator',
          label: 'Creator Pass',
          individualDiscountPct: 15,
          bundleDiscountPct: 7,
          monthlyBookingLimit: 4,
          simultaneousRentalLimit: 2,
          perks: ['Priority Booking'],
          status: 'Active',
          benefitsActive: true,
        },
        lines: [],
        equipmentLines: [],
        project: 'Documentary Kathmandu',
        pickupAt: new Date('2026-11-01T09:00:00Z'),
        returnAt: new Date('2026-11-03T18:00:00Z'),
        deliveryType: 'Client Pickup',
        pricing: dummyPricing,
        manualDiscountReason: '',
        manualDiscountAuthorizedBy: '',
        womenDopEligible: false,
        crew: [],
        clientPickup: true,
        deliveryChargePaisa: 0 as Paisa,
        fuelChargePaisa: 0 as Paisa,
        returnPickupType: 'Client Return',
        returnPickupAddress: '',
        returnPickupTime: '18:00',
        returnPickupChargePaisa: 0,
        returnTransportPaisa: 0,
        vehicle: '',
        numberPlate: '',
        driverContact: '',
        pickupLocation: '',
        returnLocation: '',
        specialInstructions: '',
        days: 2,
        draftId: null,
        draftBookingNo: null,
        draftHasUnsavedChanges: false,
        draftData: {} as any,
        setSavedDraftFingerprint: vi.fn(),
        kind: 'Commercial',
        kindOther: '',
        confirmKey: { current: null },
        draftBookingKey: { current: null },
      })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent />)
      })

      await act(async () => {
        submitHook.confirmBooking()
      })

      expect(createRental).toHaveBeenCalledTimes(1)
      const payload = vi.mocked(createRental).mock.calls[0]?.[0]
      expect(payload?.project).toBe('[Priority] Documentary Kathmandu')
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })
})
