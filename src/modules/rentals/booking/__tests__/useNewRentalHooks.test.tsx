// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import {
  useNewRentalTiming,
  type UseNewRentalTimingResult,
} from '../useNewRentalTiming'
import {
  useNewRentalLogistics,
  type UseNewRentalLogisticsResult,
} from '../useNewRentalLogistics'
import {
  useNewRentalPricing,
  type UseNewRentalPricingResult,
} from '../useNewRentalPricing'
import { rupees, type Paisa } from '../../../../lib/money'
import type { CrewMember } from '../../../../lib/queries/crew'
import type { Line } from '../RentalLineItemsTree'
import { calculateDraftTotal } from '../../../../lib/rentalDraftPricing'

describe('useNewRentalTiming', () => {
  it('initializes from searchParams or defaults and computes booking window', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let timingResult!: UseNewRentalTimingResult

    function TestComponent() {
      const params = new URLSearchParams('from=2026-11-01&to=2026-11-04')
      timingResult = useNewRentalTiming({ searchParams: params })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent />)
      })

      expect(timingResult.pickup).toBe('2026-11-01')
      expect(timingResult.ret).toBe('2026-11-04')
      // L1 (RULINGS-2026-10-26-workflow.md): the rental day runs 06:00 → 06:00, so both default times are 06:00.
      expect(timingResult.pickupTime).toBe('06:00')
      expect(timingResult.returnTime).toBe('06:00')
      expect(timingResult.days).toBeGreaterThanOrEqual(1)
      expect(timingResult.dayWord).toBe('days')
      expect(timingResult.bookingWindow.pickupAd).not.toBeNull()
      expect(timingResult.bookingWindow.returnAd).not.toBeNull()
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })

  it('updates dates and times on shoot presets', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let timingResult!: UseNewRentalTimingResult

    function TestComponent() {
      const params = new URLSearchParams('from=2026-10-10&to=2026-10-12')
      timingResult = useNewRentalTiming({ searchParams: params })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent />)
      })

      await act(async () => {
        timingResult.applyShootPreset('1-day')
      })
      expect(timingResult.pickup).toBe('2026-10-10')
      expect(timingResult.ret).toBe('2026-10-10')
      expect(timingResult.pickupTime).toBe('07:00')
      expect(timingResult.returnTime).toBe('20:00')

      await act(async () => {
        timingResult.applyShootPreset('3-day')
      })
      expect(timingResult.pickup).toBe('2026-10-10')
      expect(timingResult.ret).toBe('2026-10-12')
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })
})

describe('useNewRentalTiming weekend preset (bug-review #20)', () => {
  async function applyWeekend(from: string): Promise<UseNewRentalTimingResult> {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let timingResult!: UseNewRentalTimingResult
    function TestComponent() {
      timingResult = useNewRentalTiming({ searchParams: new URLSearchParams(`from=${from}`) })
      return null
    }
    try {
      await act(async () => { root.render(<TestComponent />) })
      await act(async () => { timingResult.applyShootPreset('weekend') })
      return timingResult
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  }

  it('bills the 3 rental days its label promises: Friday 14:00 → Monday at day start', async () => {
    const r = await applyWeekend('2026-12-15') // a Tuesday
    expect(r.pickup).toBe('2026-12-18')
    expect(r.pickupTime).toBe('14:00')
    expect(r.ret).toBe('2026-12-21')
    expect(r.returnTime).toBe('06:00')
    expect(r.days).toBe(3)
  })

  it('finds Friday from the civil date, whatever zone the device clock is in', async () => {
    const previous = process.env.TZ
    // UTC+14: 12:00 UTC is already the next local day, so a local-zone weekday is off by one.
    process.env.TZ = 'Pacific/Kiritimati'
    try {
      const r = await applyWeekend('2026-12-17') // a Thursday
      expect(r.pickup).toBe('2026-12-18')
      expect(r.ret).toBe('2026-12-21')
    } finally {
      if (previous === undefined) delete process.env.TZ
      else process.env.TZ = previous
    }
  })
})

describe('useNewRentalLogistics', () => {
  const dummyCrew: CrewMember[] = [
    {
      id: 'cr-1',
      name: 'Prakash Shrestha',
      role: 'Gaffer',
      phone: '9841000000',
      state: 'Available',
      dayRatePaisa: rupees(8000),
    },
  ]

  it('manages crew roster additions, removals, and updates', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let logisticsResult!: UseNewRentalLogisticsResult

    function TestComponent() {
      logisticsResult = useNewRentalLogistics({ liveCrew: dummyCrew })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent />)
      })

      expect(logisticsResult.crew).toHaveLength(0)

      await act(async () => {
        logisticsResult.addCrew('cr-1')
      })
      expect(logisticsResult.crew).toHaveLength(1)
      expect(logisticsResult.crew[0]?.name).toBe('Prakash Shrestha')
      expect(logisticsResult.crew[0]?.dayRatePaisa).toBe(rupees(8000))

      await act(async () => {
        logisticsResult.handleUpdateCrew('cr-1', { overtimeDays: 0.5 })
      })
      expect(logisticsResult.crew[0]?.overtimeDays).toBe(0.5)

      await act(async () => {
        logisticsResult.removeCrew('cr-1')
      })
      expect(logisticsResult.crew).toHaveLength(0)
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })

  it('enforces Client Pickup delivery charge zeroing and updates transport details', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let logisticsResult!: UseNewRentalLogisticsResult

    function TestComponent() {
      logisticsResult = useNewRentalLogistics({ liveCrew: dummyCrew })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent />)
      })

      expect(logisticsResult.deliveryType).toBe('Client Pickup')
      expect(logisticsResult.clientPickup).toBe(true)

      await act(async () => {
        logisticsResult.handleUpdateTransport({
          deliveryType: 'Babin Delivery',
          deliveryChargePaisa: rupees(2500),
          vehicle: 'Van 1',
        })
      })

      expect(logisticsResult.deliveryType).toBe('Babin Delivery')
      expect(logisticsResult.clientPickup).toBe(false)
      expect(logisticsResult.deliveryChargePaisa).toBe(rupees(2500))
      expect(logisticsResult.vehicle).toBe('Van 1')
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })
})

describe('useNewRentalPricing', () => {
  const sampleLines: Line[] = [
    {
      id: 'l-1',
      name: 'Sony FX3',
      serial: 'FX3-001',
      category: 'Camera',
      lineType: 'Equipment',
      qty: 1,
      days: 2,
      ratePaisa: rupees(5000),
      discountPct: 0,
      location: 'Main Warehouse',
      committedTo: '—',
    },
  ]

  it('prices a structure-priced line on screen with the submit\'s quote, and never an included part (bug-review #5)', async () => {
    const PRODUCT = '22222222-2222-4222-8222-222222222222'
    const lines: Line[] = [
      { ...sampleLines[0]!, productId: PRODUCT, ratePaisa: rupees(5000) },
      { ...sampleLines[0]!, id: 'l-part', productId: PRODUCT, isIncluded: true, ratePaisa: rupees(0) },
    ]
    const pricingTerms = new Map([
      [PRODUCT, { structure: { tiles: [{ days: 2, pricePaisa: rupees(8000) as number }], extraDayPaisa: null }, rules: [] }],
    ])
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let pricingResult!: UseNewRentalPricingResult
    function TestComponent() {
      pricingResult = useNewRentalPricing({
        lines,
        crew: [],
        days: 2,
        pickup: '2026-10-10',
        ret: '2026-10-12',
        pickupAt: new Date('2026-10-10T03:15:00Z'),
        returnAt: new Date('2026-10-12T03:15:00Z'),
        pricingTerms,
        clientPickup: true,
        deliveryChargePaisa: 0 as Paisa,
        quoteFuelPaisa: 0 as Paisa,
        returnTransportPaisa: 0,
        discountPct: 0,
        manualDiscountReason: '',
        manualDiscountAuthorizedBy: '',
        womenDopEligible: false,
        promoCodeApplied: null,
        vatOn: false,
        vatRatePercent: 13,
        savedDepositPaisa: null,
        manualDepositOverride: false,
        manualDepositAmount: '',
        depositOverrideReason: '',
        depositAuthorizedBy: '',
      })
      return null
    }
    try {
      await act(async () => {
        root.render(<TestComponent />)
      })
      // The 2-day tile (Rs 8,000), not 2 × Rs 5,000 — the figure the submit stores.
      expect(pricingResult.equipmentPaisa).toBe(rupees(8000))
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })

  it('derives pricing breakdown and isolates deposit per Law 5', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let pricingResult!: UseNewRentalPricingResult

    function TestComponent() {
      pricingResult = useNewRentalPricing({
        lines: sampleLines,
        crew: [],
        days: 2,
        pickup: '2026-10-10',
        ret: '2026-10-12',
        pickupAt: new Date('2026-10-10T09:00:00Z'),
        clientPickup: true,
        deliveryChargePaisa: 0 as Paisa,
        quoteFuelPaisa: 0 as Paisa,
        returnTransportPaisa: 0,
        discountPct: 0,
        manualDiscountReason: '',
        manualDiscountAuthorizedBy: '',
        womenDopEligible: false,
        promoCodeApplied: null,
        vatOn: true,
        vatRatePercent: 13,
        savedDepositPaisa: null,
        manualDepositOverride: false,
        manualDepositAmount: '',
        depositOverrideReason: '',
        depositAuthorizedBy: '',
      })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent />)
      })

      // 1 item * 2 days * Rs 5,000 = Rs 10,000
      expect(pricingResult.equipmentPaisa).toBe(rupees(10000))
      expect(pricingResult.breakdown.subtotal).toBe(rupees(10000))
      expect(pricingResult.breakdown.vat).toBe(rupees(1300))
      expect(pricingResult.breakdown.rentalTotal).toBe(rupees(11300))

      // Deposit is liability (Law 5): isolated, not in rentalTotal or outstanding
      expect(pricingResult.depositRequiredPaisa).toBeGreaterThan(0)
      expect(pricingResult.breakdown.rentalTotal).not.toBe(
        pricingResult.breakdown.rentalTotal + pricingResult.depositRequiredPaisa,
      )
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })

  /* FREEBUFF 2026-12-13 regression: a standalone accessory is a priced line.
     It used to be filtered out of every bucket, so it added Rs 0 to the total. */
  it('charges a standalone accessory line, not just equipment', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let pricingResult!: UseNewRentalPricingResult

    const accessoryLines: Line[] = [
      ...sampleLines,
      {
        id: 'l-2',
        name: 'Pelican 1510 Case',
        serial: 'CASE-001',
        category: 'Accessory',
        lineType: 'Accessory',
        qty: 1,
        days: 2,
        ratePaisa: rupees(1000),
        discountPct: 0,
        location: 'Main Warehouse',
        committedTo: '—',
      },
      {
        id: 'l-3',
        name: 'Included Battery',
        serial: '',
        category: 'Power',
        lineType: 'Accessory',
        qty: 1,
        days: 2,
        ratePaisa: rupees(500),
        discountPct: 0,
        location: 'Main Warehouse',
        committedTo: '—',
        isIncluded: true,
      },
    ]

    function TestComponent() {
      pricingResult = useNewRentalPricing({
        lines: accessoryLines,
        crew: [],
        days: 2,
        pickup: '2026-10-10',
        ret: '2026-10-12',
        pickupAt: new Date('2026-10-10T09:00:00Z'),
        clientPickup: true,
        deliveryChargePaisa: 0 as Paisa,
        quoteFuelPaisa: 0 as Paisa,
        returnTransportPaisa: 0,
        discountPct: 0,
        manualDiscountReason: '',
        manualDiscountAuthorizedBy: '',
        womenDopEligible: false,
        promoCodeApplied: null,
        vatOn: false,
        vatRatePercent: 13,
        savedDepositPaisa: null,
        manualDepositOverride: false,
        manualDepositAmount: '',
        depositOverrideReason: '',
        depositAuthorizedBy: '',
      })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent />)
      })

      // Equipment Rs 10,000 + accessory Rs 2,000; the included line adds nothing.
      expect(pricingResult.equipmentPaisa).toBe(rupees(12000))
      expect(pricingResult.breakdown.subtotal).toBe(rupees(12000))
      expect(pricingResult.breakdown.rentalTotal).toBe(rupees(12000))
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })

  /* FREEBUFF 2026-12-13 verification: the accessory amount must reach VAT, the
     manual discount and the recommended deposit, not only the equipment bucket. */
  it('carries a standalone accessory through VAT, manual discount and deposit', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let pricingResult!: UseNewRentalPricingResult

    const accessoryLines: Line[] = [
      ...sampleLines,
      {
        id: 'l-2',
        name: 'Pelican 1510 Case',
        serial: 'CASE-001',
        category: 'Accessory',
        lineType: 'Accessory',
        qty: 1,
        days: 2,
        ratePaisa: rupees(1000),
        discountPct: 0,
        location: 'Main Warehouse',
        committedTo: '—',
      },
    ]

    function TestComponent() {
      pricingResult = useNewRentalPricing({
        lines: accessoryLines,
        crew: [],
        days: 2,
        pickup: '2026-10-10',
        ret: '2026-10-12',
        pickupAt: new Date('2026-10-10T09:00:00Z'),
        clientPickup: true,
        deliveryChargePaisa: 0 as Paisa,
        quoteFuelPaisa: 0 as Paisa,
        returnTransportPaisa: 0,
        discountPct: 10,
        manualDiscountReason: 'Repeat client',
        manualDiscountAuthorizedBy: 'Owner',
        womenDopEligible: false,
        promoCodeApplied: null,
        vatOn: true,
        vatRatePercent: 13,
        savedDepositPaisa: null,
        manualDepositOverride: false,
        manualDepositAmount: '',
        depositOverrideReason: '',
        depositAuthorizedBy: '',
      })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent />)
      })

      // Equipment Rs 10,000 + accessory Rs 2,000 = Rs 12,000 taxed base.
      expect(pricingResult.equipmentPaisa).toBe(rupees(12000))
      // 10% manual discount on the full gross: Rs 1,200.
      expect(pricingResult.breakdown.discount).toBe(rupees(1200))
      expect(pricingResult.breakdown.taxable).toBe(rupees(10800))
      // 13% VAT on the discounted total: Rs 1,404.
      expect(pricingResult.breakdown.vat).toBe(rupees(1404))
      expect(pricingResult.breakdown.rentalTotal).toBe(rupees(12204))
      // Deposit is the flat gear rule (min Rs 5,000, else 100% of gear), so the
      // accessory raises it from Rs 10,000 to Rs 12,000.
      expect(pricingResult.depositRequiredPaisa).toBe(rupees(12000))
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })

  it('automatically applies member plan discounts and updates totals', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let pricingResult!: UseNewRentalPricingResult

    const mockMembership = {
      level: 'Creator' as const,
      label: 'Creator Pass',
      individualDiscountPct: 15,
      bundleDiscountPct: 7,
      monthlyBookingLimit: 4,
      simultaneousRentalLimit: 2,
      perks: ['Priority Booking'],
      status: 'Active' as const,
      benefitsActive: true,
    }

    function TestComponent({ discountRemoved }: { discountRemoved: boolean }) {
      pricingResult = useNewRentalPricing({
        lines: sampleLines,
        crew: [],
        days: 2,
        pickup: '2026-10-10',
        ret: '2026-10-12',
        pickupAt: new Date('2026-10-10T09:00:00Z'),
        clientPickup: true,
        deliveryChargePaisa: 0 as Paisa,
        quoteFuelPaisa: 0 as Paisa,
        returnTransportPaisa: 0,
        discountPct: 0,
        manualDiscountReason: '',
        manualDiscountAuthorizedBy: '',
        womenDopEligible: false,
        promoCodeApplied: null,
        vatOn: true,
        vatRatePercent: 13,
        savedDepositPaisa: null,
        manualDepositOverride: false,
        manualDepositAmount: '',
        depositOverrideReason: '',
        depositAuthorizedBy: '',
        clientMembership: mockMembership,
        memberDiscountRemoved: discountRemoved,
      })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent discountRemoved={false} />)
      })

      // Subtotal Rs 10,000, 15% Creator member discount = Rs 1,500 discount
      // Taxable Rs 8,500, 13% VAT = Rs 1,105, Rental Total = Rs 9,605
      expect(pricingResult.pricing.discounts.appliedPercent).toBe(15)
      expect(pricingResult.breakdown.discount).toBe(rupees(1500))
      expect(pricingResult.breakdown.taxable).toBe(rupees(8500))
      expect(pricingResult.breakdown.vat).toBe(rupees(1105))
      expect(pricingResult.breakdown.rentalTotal).toBe(rupees(9605))

      // When staff removes member discount (Law 10)
      await act(async () => {
        root.render(<TestComponent discountRemoved={true} />)
      })

      expect(pricingResult.pricing.discounts.appliedPercent).toBe(0)
      expect(pricingResult.breakdown.discount).toBe(rupees(0))
      expect(pricingResult.breakdown.rentalTotal).toBe(rupees(11300))
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })
  /* F-RC17-13 (RC-17.5): the duration chips divided the rental total by a day
     count recounted from the date-only strings, which is 2 for a 1-day hire, so
     "1 day" showed half the total. They divide by the day count that priced the
     lines (`days`) instead. */
  it('prices the duration chips on the day count that priced the lines (F-RC17-13)', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let pricingResult!: UseNewRentalPricingResult
    const oneDayLines: Line[] = [
      {
        id: 'l-1',
        name: 'Sony FX3',
        serial: 'FX3-001',
        category: 'Camera',
        lineType: 'Equipment',
        qty: 1,
        days: 1,
        ratePaisa: rupees(9040),
        discountPct: 0,
        location: 'Main Warehouse',
        committedTo: '—',
      },
    ]

    function TestComponent() {
      pricingResult = useNewRentalPricing({
        lines: oneDayLines,
        crew: [],
        days: 1,
        pickup: '2026-12-24',
        ret: '2026-12-25',
        pickupAt: new Date('2026-12-24T00:15:00Z'),
        clientPickup: true,
        deliveryChargePaisa: 0 as Paisa,
        quoteFuelPaisa: 0 as Paisa,
        returnTransportPaisa: 0,
        discountPct: 0,
        manualDiscountReason: '',
        manualDiscountAuthorizedBy: '',
        womenDopEligible: false,
        promoCodeApplied: null,
        vatOn: false,
        vatRatePercent: 13,
        savedDepositPaisa: null,
        manualDepositOverride: false,
        manualDepositAmount: '',
        depositOverrideReason: '',
        depositAuthorizedBy: '',
      })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent />)
      })
      // A 1-day hire totalling Rs 9,040: the chips scale that total by 1, 3 and 7 days.
      expect(pricingResult.breakdown.rentalTotal).toBe(rupees(9040))
      expect(pricingResult.pricingHints[1]).toBe(904000)
      expect(pricingResult.pricingHints[3]).toBe(2712000)
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })

  it('bills Accessory lines as equipment, like the saved draft and the invoice (bug-review #3)', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let pricingResult!: UseNewRentalPricingResult
    const lines: Line[] = [
      ...sampleLines,
      {
        id: 'l-acc',
        name: 'SDI cable',
        serial: '',
        category: 'Cables',
        lineType: 'Accessory',
        qty: 1,
        days: 2,
        ratePaisa: rupees(1000),
        discountPct: 0,
        location: 'Main Warehouse',
        committedTo: '—',
      },
      {
        id: 'l-inc',
        name: 'Included part',
        serial: '',
        category: 'Cables',
        lineType: 'Accessory',
        isIncluded: true,
        qty: 1,
        days: 2,
        ratePaisa: rupees(700),
        discountPct: 0,
        location: 'Main Warehouse',
        committedTo: '—',
      },
    ]

    function TestComponent() {
      pricingResult = useNewRentalPricing({
        lines,
        crew: [],
        days: 2,
        pickup: '2026-10-10',
        ret: '2026-10-12',
        pickupAt: new Date('2026-10-10T09:00:00Z'),
        clientPickup: true,
        deliveryChargePaisa: 0 as Paisa,
        quoteFuelPaisa: 0 as Paisa,
        returnTransportPaisa: 0,
        discountPct: 0,
        manualDiscountReason: '',
        manualDiscountAuthorizedBy: '',
        womenDopEligible: false,
        promoCodeApplied: null,
        vatOn: true,
        vatRatePercent: 13,
        savedDepositPaisa: null,
        manualDepositOverride: false,
        manualDepositAmount: '',
        depositOverrideReason: '',
        depositAuthorizedBy: '',
      })
      return null
    }

    try {
      await act(async () => {
        root.render(<TestComponent />)
      })
      // Rs 5,000 × 2 + Rs 1,000 × 2 = Rs 12,000; the included part adds nothing.
      expect(pricingResult.equipmentPaisa).toBe(rupees(12000))
      expect(pricingResult.breakdown.rentalTotal).toBe(rupees(13560))
      expect(pricingResult.breakdown.rentalTotal).toBe(
        calculateDraftTotal({
          lines,
          crew: [],
          deliveryType: 'Client Pickup',
          deliveryChargePaisa: 0,
          fuelChargePaisa: 0,
          discountPct: 0,
          vatOn: true,
          vatRatePercent: 13,
          pickup: '2026-10-10',
          pickupTime: '09:00',
          returnDate: '2026-10-12',
          returnTime: '09:00',
        } as unknown as Parameters<typeof calculateDraftTotal>[0]),
      )
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    }
  })
})
