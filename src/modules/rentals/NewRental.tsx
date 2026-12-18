import { RecordActions } from '../../components/ui/RecordWorkspace'
import type { QuoteSnapshot } from '../../lib/queries/quoteEditor'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import Icon from '../../components/ui/Icon'
import { Card, Rail } from '../../components/ui/Page'
import { Button } from '../../components/ui/Button'
import { OverflowMenu, type OverflowMenuItem } from '../../components/ui/OverflowMenu'
import { WorkspaceHeaderRightActions, WorkspaceHeaderSecondaryActions, WorkspaceHeaderMoreActions } from '../../components/shell/WorkspacePortal'
import { useOptionalWorkspace } from '../../lib/workspaceContext'
import { PageShell } from '../../components/ui/PageShell'
import './rentals.css'
import './new-rental-flow.css'
import { EmptyState, LoadingSkeleton } from '../../components/ui/StateViews'
import { useToast } from '../../components/ui/Toast'
import { useViewport } from '../../lib/device'
import { useNetwork } from '../../lib/network'
import { formatAd } from '../../lib/bs'
import { dayStartMinutesFrom } from '../../lib/operationalDay'
import { getSetting } from '../../lib/settingsStore'
import { isProjectType } from '../../lib/projectTypes'
import { fetchLastProjectType, fetchRecentClientProjects } from '../../lib/queries/bookings'
import { fetchBookingRequestDetails, type BookingRequestWithLines } from '../../lib/queries/bookingRequests'
import { formatMoney, rupees } from '../../lib/money'
import type { Paisa } from '../../lib/money'
import type { RentalDraftData } from '../../actions/rentals/saveDraft'
import { calculateDraftTotal } from '../../lib/rentalDraftPricing'
import type { InvStatus } from '../../lib/queries/inventory'
import { equipmentConflicts, type ConflictCheckLine } from './booking/itemCatalogue'
import type { CrewRole } from '../../lib/queries/crew'
import { useAuth } from '../../lib/auth'
import type { ActionContext } from '../../actions/core'
import { gateContext, canViewMoneyField } from '../../lib/fieldGating'
import {
  BookingClientSection,
  BookingDatesSection,
  BookingEquipmentSection,
  BookingModals,
  BookingSummaryCard,
  CrewAndTransportSection,
  RentalPricingSection,
  confirmWriteRefusals,
  deriveRentalAlertsAndNotices,
  lineAmountPaisa,
  useNewRentalCatalogue,
  useNewRentalDraft,
  useNewRentalSubmit,
  useNewRentalTiming,
  useNewRentalLogistics,
  useNewRentalPricing,
  useNewRentalClient,
  useNewRentalNavigation,
  useNewRentalRebook,
  type ApplyRebookMode,
  type BlockingNotice,
  type ConfirmWriteState,
  type Line,
  type CrewLine,
} from './booking'
import type { PromoCodeDefinition } from '../../lib/pricingPipeline'
import { buildRebookPrefill, formatRebookCopyOptions, type RebookPrefill } from '../../lib/rebook'
import { RebookDialog } from './actions/RebookDialog'
import { Modal } from '../../components/ui/Modal'
import { BookingConflictModal } from './booking/BookingConflictModal'
import { CounterSaleModal } from '../sales/CounterSaleModal'
import type { LineEvaluationResult, FreeDateWindow } from '../../lib/availabilityEvaluation'
import { newClientUuid } from '../../lib/supabase'
import { useNewRentalProductDeposits } from './booking/useNewRentalProductDeposits'
import { useNewRentalPricingTerms } from './booking/useNewRentalPricingTerms'
export type { Line, CrewLine, BlockingNotice, ConfirmWriteState }
export { lineAmountPaisa, confirmWriteRefusals }

import {
  readVatRatePercent,
  readStaffDiscountPercent,
  bookingInstant,
  bookingDays,
  returnDateWithin,
} from './booking/newRentalUtils'
import { bookingLimitProblem, bookingLimitsApplyToStaff, readBookingLimits } from '../../lib/bookingLimits'
import { currentRentalDayStartMinutes } from '../../lib/rentalDayStart'

export const SECTIONS = [
  'Client',
  'Rental period',
  'Equipment, Bundles & Services',
  'Crew',
  'Delivery',
  'Pricing & Terms',
] as const

/**
 * Law 12 — **the** inline error line for this page, lifted out of the block-reason
 * paragraph below so a failed dispatch can reuse the affordance that already
 * exists instead of a second one being invented for it. Toasts on this codebase
 * are success-only (`useToast()` exposes `showSuccessToast` and nothing else),
 * so an error has exactly one place to go and it is here.
 */
const inlineErrorStyle = {
  margin: 0,
  display: 'flex',
  alignItems: 'flex-start',
  gap: 7,
  fontSize: 'var(--t-meta)',
  fontWeight: 600,
  color: 'var(--danger-text)',
  lineHeight: 1.4,
} as const

export interface NewRentalProps {
  editBookingId?: string

  embedded?: boolean
  onDone?: () => void
}

export default function NewRental({ onDone, editBookingId }: NewRentalProps = {}) {
  const navigate = useNavigate()
  const location = useLocation()
  const doExit = useCallback(() => {
    if (onDone) {
      onDone()
    } else {
      if (editBookingId) {
        const params = new URLSearchParams(location.search)
        params.delete('action')
        navigate(`${location.pathname}${params.size ? `?${params}` : ''}`)
      } else navigate('/rentals')
    }
  }, [onDone, navigate, editBookingId, location.pathname, location.search])
  const viewport = useViewport()
  const workspace = useOptionalWorkspace()
  const isDesktop = viewport === 'desktop'
  const isPhone = viewport === 'phone'
  const online = useNetwork()
  const { showSuccessToast } = useToast()
  // Law 6 / P0-3, BUG_SWEEP_REGISTER_v1.0; mirrors BookingDetail — gated money is
  // never built into the DOM: 'booking' covers booking/payment money (Coordinator
  // included), 'asset-finance' covers crew pay (Coordinator excluded, HIS v2.1 §4.1
  // "no crew pay"), 'client-balance' covers the client's credit/outstanding figures.
  const { user } = useAuth()
  const role = user?.role ?? 'Client'
  const gctx = useMemo(() => gateContext(role), [role])
  const canBookingMoney = canViewMoneyField(gctx, 'booking')
  const canCrewMoney = canViewMoneyField(gctx, 'asset-finance')
  const canClientBalance = canViewMoneyField(gctx, 'client-balance')
  // Essential sections stay open; optional logistics can collapse without remounting fields.
  // RULINGS-2026-10-07: essentials and pricing open, optional logistics collapsed.
  const [open, setOpen] = useState<boolean[]>([true, true, true, false, false, true])
  const toggle = useCallback((idx: number) => setOpen((prev) => prev.map((v, i) => (i === idx ? !v : v))), [])
  const [activeSection, setActiveSection] = useState<'client-dates' | 'equipment' | 'crew-delivery' | 'pricing' | 'review'>('client-dates')

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const sectionMap: Record<string, 'client-dates' | 'equipment' | 'crew-delivery' | 'pricing' | 'review'> = {
      'section-0': 'client-dates',
      'section-1': 'client-dates',
      'section-2': 'equipment',
      'section-3': 'crew-delivery',
      'section-5': 'pricing',
      'rail-booking-summary': 'review',
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting)
        if (visible.length > 0) {
          const topVisible = visible.reduce((prev, curr) => (curr.intersectionRatio > prev.intersectionRatio ? curr : prev))
          const target = sectionMap[topVisible.target.id]
          if (target) setActiveSection(target)
        }
      },
      {
        rootMargin: '-10% 0px -45% 0px',
        threshold: [0.1, 0.25, 0.5],
      }
    )

    Object.keys(sectionMap).forEach((id) => {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    })

    return () => observer.disconnect()
  }, [])

  const workflowRef = useRef<HTMLDivElement>(null)


  const quoteBridge = (location.state as { quote?: { lines?: Array<{ label: string; qty: number; days: number; ratePaisa: number }>; discountPct?: number } } | null)?.quote
  const [searchParams, setSearchParams] = useSearchParams()

  /* ── Timing & Rental Period (Kathmandu business day defaults) ───────────── */
  const {
    pickup,
    setPickup,
    ret,
    setRet,
    pickupTime,
    setPickupTime,
    returnTime,
    setReturnTime,
    pickupAt,
    returnAt,
    days,
    dayWord,
    bookingWindow,
    pickupBs,
    applyShootPreset,
  } = useNewRentalTiming({ searchParams })

  /* ── Live Catalogue & Pool Loader (useNewRentalCatalogue) ──────────────── */
  const {
    clientPool,
    setClientPool,
    clientsAreLive,
    liveCrew,
    poolError,
    availabilitySource,
    liveEquipment,
    liveBundleResults,
  } = useNewRentalCatalogue({
    canBookingMoney,
    pickupAt,
    returnAt,
    bookingWindow,
  })

  const [quoteSnapshot, setQuoteSnapshot] = useState<QuoteSnapshot | null>(null)

  /* ── CFG-04: the owner's booking limits, shown under the dates before Confirm ──
     Same check `createRental` runs and the database enforces (0296); shown
     early so the refusal is never a surprise at the end. Staff bookings skip the
     notice rule (0296). The fix moves the return date only. */
  const dayStartMin = quoteSnapshot?.rental_day_start ?? currentRentalDayStartMinutes()
  const limitProblem = useMemo(() => {
    const limits = readBookingLimits()
    if (!bookingLimitsApplyToStaff(limits) || days === 0 || !pickupAt) return null
    const problem = bookingLimitProblem(days, pickupAt.getTime(), Date.now(), false, limits)
    if (!problem) return null
    const target =
      problem.code === 'min_days' ? { min: limits.minRentalDays } : problem.code === 'max_days' ? { max: limits.maxRentalDays } : null
    const fixed = target ? returnDateWithin(pickup, pickupTime, ret, returnTime, target, dayStartMin) : null
    return {
      message: problem.message,
      ...(fixed
        ? { fix: { label: `Return ${formatAd(bookingInstant(fixed, returnTime) ?? new Date(fixed))}`, onFix: () => setRet(fixed) } }
        : {}),
    }
  }, [days, pickupAt, pickup, pickupTime, ret, returnTime, dayStartMin, setRet])

  /* ── Logistics (Transport & Crew assignments) ─────────────────────────── */
  const {
    deliveryType,
    setDeliveryType,
    deliveryChargePaisa,
    setDeliveryChargePaisa,
    fuelChargePaisa,
    setFuelChargePaisa,
    vehicle,
    setVehicle,
    numberPlate,
    setNumberPlate,
    driverContact,
    setDriverContact,
    pickupLocation,
    setPickupLocation,
    returnLocation,
    setReturnLocation,
    specialInstructions,
    setSpecialInstructions,
    returnPickupType,
    setReturnPickupType,
    returnPickupAddress,
    setReturnPickupAddress,
    returnPickupTime,
    setReturnPickupTime,
    returnPickupChargePaisa,
    setReturnPickupChargePaisa,
    crew,
    setCrew,
    addCrew,
    removeCrew,
    handleUpdateCrew,
    clientPickup,
    quoteFuelPaisa,
    returnTransportPaisa,
    transportDetails,
    handleUpdateTransport,
  } = useNewRentalLogistics({ liveCrew, quoteSnapshot })

  /**
   * The Government ID / PAN box, seeded from the selected client's `pan`
   * (`clients.pan_vat`, read by `queries/clients.ts`).
   */
  const [govId, setGovId] = useState('')

  const {
    selectedClientId,
    setSelectedClientId,
    client,
    quickViewOpen,
    setQuickViewOpen,
    historyOpen,
    setHistoryOpen,
    addClientOpen,
    clientFieldRef,
    clientFieldTouched,
    setClientFieldTouched,
    suppressClientListOnFocus,
    openAddClient,
    closeAddClient,
    selectClient,
    onClientCreated,
    health,
    clientMembership,
    monthlyBookingsCount,
    memberDiscountRemoved,
    toggleMemberDiscount,
  } = useNewRentalClient({
    searchParams,
    clientPool,
    setClientPool,
    setGovId,
    showSuccessToast,
  })

  const [staffDiscountPercent] = useState(() => readStaffDiscountPercent())
  const [staffDiscountRemoved, setStaffDiscountRemoved] = useState(false)
  const isStaffClient = Boolean(client?.isStaff)

  useEffect(() => {
    setStaffDiscountRemoved(false)
  }, [client?.id])

  /* §5 draft-email — the "Send Quote" split button was removed (NR-12).
     The modal is kept for future wiring when an email backend exists.
     Currently disabled; leaving the state avoids a breaking refactor of the
     DraftEmailModal call site below. */
  const [emailDraftDoc, setEmailDraftDoc] = useState<string | null>(null)

  /* A new booking starts EMPTY (see the note further down). These used to be
     demo literals — a named project, a kind, and a July 2026 window — which
     made every fresh draft look priced and dated before anyone touched it. */
  const [project, setProject] = useState('')
  const [showCounterSale, setShowCounterSale] = useState(false)
  const [shootLocation, setShootLocation] = useState('')
  const [recentProjects, setRecentProjects] = useState<{ projectNames: string[]; shootLocations: string[] }>({
    projectNames: [],
    shootLocations: [],
  })
  const [kind, setKind] = useState('')
  /** Custom description, only meaningful while `kind` is 'Other' (spec §7). */
  const [kindOther, setKindOther] = useState('')

  /**
   * Project Type defaults to the client's most recent typed booking (ruled
   * 8 Oct 2026, RULINGS-2026-10-08.md). It only fills an empty field, or one
   * still holding the previous client's default — never a type staff chose,
   * and never on an edit or restored draft, which arrive with their own type.
   */
  const prefilledKind = useRef<string | null>(null)
  const kindNow = useRef(kind)
  kindNow.current = kind
  const clientDbId = client?.dbId ?? null
  useEffect(() => {
    if (editBookingId) return
    const replaceable = () => kindNow.current === '' || kindNow.current === prefilledKind.current
    if (!clientDbId) {
      if (prefilledKind.current !== null && kindNow.current === prefilledKind.current) setKind('')
      prefilledKind.current = null
      setRecentProjects({ projectNames: [], shootLocations: [] })
      return
    }
    let cancelled = false
    void fetchRecentClientProjects(clientDbId).then((rec) => {
      if (!cancelled) setRecentProjects(rec)
    })
    void fetchLastProjectType(clientDbId).then((last) => {
      if (cancelled || !replaceable()) return
      const next = last && isProjectType(last.projectType) ? last.projectType : ''
      setKind(next)
      if (next === 'Other') setKindOther(last?.projectTypeOther ?? '')
      prefilledKind.current = next || null
    })
    return () => {
      cancelled = true
    }
  }, [clientDbId, editBookingId])

  /* `seedLine` lived here and built the three pre-picked demo rows. Both are
     gone: it had no other caller, and a helper whose only job was to
     manufacture unsaveable lines is not worth keeping for a future that would
     not want it. `AddItemPanel`'s `onAdd` is the only way a line arrives now. */
  /*
   * A new booking starts EMPTY.
   *
   * It used to open with three items pre-picked from `EQUIPMENT_CATALOGUE`.
   * That was demo scaffolding, and once this screen started writing for real it
   * became actively wrong: those rows carry product NAMES for ids, so every
   * booking would have opened pre-loaded with three lines that can never be
   * saved, and an operator who did not notice would meet the refusal at the
   * end instead of the start. Nothing is lost — the operator adds what the job
   * actually needs, which is what the panel below is for.
   */
  const [lines, setLines] = useState<Line[]>(() => {
    if (quoteBridge?.lines && quoteBridge.lines.length > 0) {
      return quoteBridge.lines.map((ql, idx) => ({
        id: `quote-${idx + 1}-${Date.now()}`,
        name: ql.label || 'Quoted Item',
        serial: '',
        category: 'Equipment',
        lineType: 'Manual item',
        qty: Math.max(1, ql.qty || 1),
        days: Math.max(1, ql.days || 1),
        daysOverridden: true,
        ratePaisa: (ql.ratePaisa || 0) as Paisa,
        discountPct: 0,
        location: 'Main Warehouse',
        committedTo: '—',
      }))
    }
    return []
  })
  /* 0, not the worked example's 7 — a discount is something someone grants. */
  const [discountPct, setDiscountPct] = useState(() => quoteBridge?.discountPct ?? 0)
  /* `discountReason` / `approver` / `discountPopoverOpen` left with the
     discount gate (31 Aug 2026 — D3, Babin: "don't put any gate on discount"). */
  /**
   * The VAT rate, read from Settings ▸ Financial once per mount. The literal
   * `VAT_PCT = 13` this page used to carry is deleted — see `readVatRatePercent`.
   */
  const [vatRatePercent, setVatRatePercent] = useState<number>(readVatRatePercent)
  /** 01_NEW_RENTAL §1.1 rail — `VAT {rate}%  [on ▢]`. On is the default. */
  const [vatOn, setVatOn] = useState(true)
  const [advancePaisa, setAdvancePaisa] = useState<Paisa>(rupees(0) as Paisa)
  const [womenDopEligible, setWomenDopEligible] = useState(false)
  const [manualDiscountReason, setManualDiscountReason] = useState('')
  const [manualDiscountAuthorizedBy, setManualDiscountAuthorizedBy] = useState('')
  const [promoCodeInput, setPromoCodeInput] = useState('')
  const [promoCodeApplied, setPromoCodeApplied] = useState<PromoCodeDefinition | null>(null)
  const [promoNotice, setPromoNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null)

  const [manualDepositOverride, setManualDepositOverride] = useState(false)
  const [savedDepositPaisa, setSavedDepositPaisa] = useState<Paisa | null>(null)
  const [manualDepositAmount, setManualDepositAmount] = useState<string>('')
  const [depositOverrideReason, setDepositOverrideReason] = useState('')
  const [depositAuthorizedBy, setDepositAuthorizedBy] = useState('')

  const [confirmedSuccess, setConfirmedSuccess] = useState<{ bookingId: string; bookingNo: string; paymentLink?: string | undefined; paymentToken?: string | undefined } | null>(null)
  const [validationAttempted, setValidationAttempted] = useState(false)

  /**
   * NR-19, second half — the booking's length reaches the lines it already has.
   *
   * A line's Days is stamped once, by `AddItemPanel`, from the `days` prop this
   * page passes it. Change the window afterwards and every line already on the
   * booking kept the old number: the Days column, the line amounts, the
   * Equipment Subtotal and — the part that matters — `booking_lines.days` in
   * `confirmBooking`'s payload were all measured over a window that is no
   * longer the booking's. Nothing on screen said so, because the header's Days
   * figure updated and the lines' did not.
   *
   * Only lines nobody has edited move: `daysOverridden` (set by the Days
   * stepper) marks a per-line decision, and re-stamping over it would be the
   * same defect pointing the other way. `days === 0` is the invalid-window
   * gate, not a length — nothing is re-stamped from it.
   */
  useEffect(() => {
    if (days === 0) return
    setLines((prev) => {
      let changed = false
      const next = prev.map((l) => {
        if (l.serviceBasis === 'Flat' || l.daysOverridden === true || l.days === days) return l
        changed = true
        return { ...l, days }
      })
      return changed ? next : prev
    })
  }, [days])

  /* Online booking request prefill (T7-04 / T7-15) */
  const requestId = searchParams.get('request_id') || searchParams.get('requestId') || undefined
  const [onlineRequest, setOnlineRequest] = useState<BookingRequestWithLines | null>(null)

  useEffect(() => {
    if (!requestId) return
    let active = true
    fetchBookingRequestDetails(requestId)
      .then((req) => {
        if (!active || !req) return
        setOnlineRequest(req)

        if (req.start_date) setPickup(req.start_date)
        if (req.end_date) setRet(req.end_date)
        if (req.project_name) setProject(req.project_name)
        if (req.shoot_location) setShootLocation(req.shoot_location)

        if (req.fulfillment_type === 'delivery') {
          setDeliveryType('Babin Delivery')
          if (req.delivery_address) setPickupLocation(req.delivery_address)
          if (req.delivery_zone_id) handleUpdateTransport({ deliveryZone: req.delivery_zone_id })
        } else {
          setDeliveryType('Client Pickup')
        }

        if (req.lines && req.lines.length > 0) {
          const mappedLines: Line[] = req.lines.map((l, idx) => {
            const eq = liveEquipment?.find((e) => e.id === l.product_id)
            return {
              id: `req-line-${l.id || idx}-${Date.now()}`,
              productId: l.product_id || undefined,
              name: eq?.name || l.product_name || 'Equipment',
              serial: '',
              category: eq?.category || 'Cameras',
              lineType: 'Equipment',
              qty: Math.max(1, l.quantity || 1),
              days: Math.max(1, days || 1),
              daysOverridden: false,
              ratePaisa: (l.daily_rate_paisa || eq?.ratePaisa || 0) as Paisa,
              discountPct: 0,
              location: 'Main Warehouse',
              committedTo: '—',
            }
          })
          setLines(mappedLines)
        }
      })
      .catch((err) => {
        console.warn('[NewRental] Could not load booking request details:', err)
      })

    return () => {
      active = false
    }
  }, [requestId, liveEquipment, days, setPickup, setRet, setDeliveryType, setPickupLocation, handleUpdateTransport])

  useEffect(() => {
    if (!onlineRequest || selectedClientId || clientPool.length === 0) return
    const match = clientPool.find(
      (c) =>
        (c.name && onlineRequest.client_name && c.name.toLowerCase() === onlineRequest.client_name.toLowerCase()) ||
        (c.phone && onlineRequest.client_phone && c.phone === onlineRequest.client_phone) ||
        (c.email && onlineRequest.client_email && c.email.toLowerCase() === onlineRequest.client_email.toLowerCase())
    )
    if (match) {
      setSelectedClientId(match.id)
    }
  }, [onlineRequest, clientPool, selectedClientId, setSelectedClientId])

  /* C6 — what the products on this booking ask as a deposit. Read once per set of products. */
  const { terms: productDepositTerms, error: productDepositError } = useNewRentalProductDeposits(lines)
  /* bug-review #5 — pricing structures/rulesets, so the on-screen total runs the submit's quote. */
  const pricingTerms = useNewRentalPricingTerms(lines, canBookingMoney)

  /* ── §10.1 canonical calculation order — via calculatePricingPipeline (Task 6) ── */
  const {
    equipmentLines,
    pricing,
    breakdown,
    depositRequiredPaisa,
    depositReceivedPaisa,
    depositPendingPaisa,
    pricingHints,
    isStudentBundle,
  } = useNewRentalPricing({
    lines,
    crew,
    days,
    pickup,
    ret,
    pickupAt,
    clientPickup,
    deliveryChargePaisa,
    quoteFuelPaisa,
    returnTransportPaisa,
    discountPct,
    manualDiscountReason,
    manualDiscountAuthorizedBy,
    womenDopEligible,
    promoCodeApplied,
    vatOn,
    vatRatePercent,
    savedDepositPaisa,
    productDepositTerms,
    manualDepositOverride,
    manualDepositAmount,
    depositOverrideReason,
    depositAuthorizedBy,
    isStaffClient,
    staffDiscountPercent,
    staffDiscountRemoved,
    clientMembership,
    memberDiscountRemoved,
    pricingTerms,
    returnAt,
  })

  /* ── §12 alerts. Critical blocks Confirm; Warning blocks Handover. ─────── */
  /**
   * §03 / §8.5 — a real conflict, for the booking's own dates.
   *
   * ⛔ This was `lines.filter((l) => l.status !== 'In Stock')`. The comment
   * above it claimed it read "the unit's own status/booking, not a fabricated
   * one", and for a live line that was exactly backwards: `status` was
   * synthesised by `equipmentResultsFrom` from a count of where the product's
   * units sit **at this instant**, so a Critical fired — blocking Confirm — for
   * a booking three weeks out whose gear happens to be on a shoot today.
   *
   * `equipmentConflicts` asks the engine instead: fewer units free across the
   * booking's window than the booking wants. That is not a new rule. It is the
   * refusal `confirmRental` already makes downstream — `planAssignment` then
   * `AssignmentIncompleteError` unless every line is covered
   * (`confirmRental.ts:435-436`) — surfaced here instead of after two round
   * trips.
   */
  const conflictSummary = useMemo(
    () => equipmentConflicts(equipmentLines as readonly ConflictCheckLine[], availabilitySource),
    [equipmentLines, availabilitySource],
  )
  const conflictLines = conflictSummary.conflicts

  const [conflictModalOpen, setConflictModalOpen] = useState(false)

  const conflictsList = useMemo<readonly LineEvaluationResult[]>(() => {
    if (conflictSummary.state !== 'ready' || conflictLines.length === 0 || !liveEquipment) return []

    return conflictLines.map((conflict) => {
      const matchingLine = lines.find(
        (l) => l.productId === conflict.productId || l.id === conflict.productId || l.name === conflict.name,
      )
      const lineId = matchingLine?.id ?? conflict.productId

      const altUnits: { unitId: string; assetTag: string }[] = []

      // Compatible substitutes from liveEquipment in the same category where unitsFree > 0
      const currentProduct = liveEquipment.find((e) => e.id === conflict.productId)
      const compatibleSubstitutes: { productId: string; name: string }[] = []
      if (currentProduct) {
        for (const eq of liveEquipment) {
          if (eq.id !== currentProduct.id && eq.category === currentProduct.category) {
            const avail = availabilitySource.state === 'ready' ? availabilitySource.byProduct.get(eq.id) : undefined
            if (avail && avail.unitsFree > 0) {
              compatibleSubstitutes.push({
                productId: eq.id,
                name: eq.name,
              })
              if (compatibleSubstitutes.length >= 3) break
            }
          }
        }
      }

      // Free date windows: suggest shifting forward by 1 day
      const freeDateWindows: FreeDateWindow[] = []
      if (pickupAt && returnAt) {
        const pDate = new Date(pickupAt)
        const rDate = new Date(returnAt)
        const spanMs = rDate.getTime() - pDate.getTime()
        const nextPickup = new Date(pDate.getTime() + 86400000)
        const nextReturn = new Date(nextPickup.getTime() + spanMs)
        freeDateWindows.push({
          fromIso: nextPickup.toISOString(),
          toIso: nextReturn.toISOString(),
        })
      }

      return {
        lineId,
        productId: conflict.productId,
        productName: conflict.name,
        requestedQty: conflict.needed,
        availableQty: conflict.free,
        status: 'conflict' as const,
        conflictingBookingNo: conflict.heldBy[0],
        conflictingReason: conflict.text,
        suggestedSolutions: {
          alternativeUnits: altUnits,
          compatibleSubstitutes,
          freeDateWindows,
          canReduceQuantity: conflict.free > 0,
          canSubRent: true,
        },
      }
    })
  }, [conflictSummary, conflictLines, lines, liveEquipment, availabilitySource, pickupAt, returnAt])
  /**
   * Law 10 as amended 31 Aug 2026, through the engine rather than a
   * re-derivation on the page. The gate is GONE (D3, Babin: "don't put any
   * gate on discount") — `validateDiscount` now refuses only a negative
   * percent (a price rise) and >100% (a negative price), and no chip or
   * clamp on this page can produce either. The verdict still gates Confirm
   * so the arithmetic refusals surface if state is ever set another way.
   */
  const { blockingNotices, advisories, confirmBlocked } = useMemo(
    () =>
      deriveRentalAlertsAndNotices({
        conflictLines,
        availabilitySource,
        client,
        govId: client?.pan ?? '',
        kind,
        discountPct,
        crew,
        canBookingMoney,
        depositRequiredPaisa,
        depositReceivedPaisa,
        depositPendingPaisa,
        outstandingPaisa: breakdown.outstanding as Paisa,
        days,
        clientsAreLive,
        lines,
        equipmentLines,
        pricing,
        clientMembership,
        monthlyBookingsCount,
      }),
    [
      conflictLines,
      availabilitySource,
      client,
      kind,
      discountPct,
      crew,
      canBookingMoney,
      depositRequiredPaisa,
      depositReceivedPaisa,
      depositPendingPaisa,
      breakdown.outstanding,
      days,
      clientsAreLive,
      lines,
      equipmentLines,
      pricing,
      clientMembership,
      monthlyBookingsCount,
    ],
  )

  /**
   * The last dispatch failure, shown in the page's own inline error line.
   * Law 12 — errors are inline and persistent; there is no error toast to reach
   * for, and one is not invented here. Cleared when a dispatch is re-attempted.
   */
  const [actionError, setActionError] = useState<string | null>(null)

  /**
   * Both writes on this page refuse to run without a signed-in session.
   *
   * They previously dispatched `{ userId: 'USR-001', role: 'Manager' }` — a
   * staff id that exists nowhere in this repo, and a role asserted about
   * whoever happened to be at the keyboard. `RecordPaymentModal.tsx` records the
   * same pair being removed from the payment path. (Its comment adds that
   * business-9 retired `Manager`; per `types/database.ts:80` migration 0017
   * restored it, so the string is a valid `SystemRole` today — but a *fabricated*
   * one is the defect either way, valid or not.)
   *
   * Same refusal shape as `today/MovementList.tsx`'s `runMovementAction`: no
   * session, no dispatch, and no substitute identity.
   */
  const dispatchContext = useCallback((): ActionContext | null => {
    if (!user) return null
    // `isOnline` is passed because this screen already knows it and `lib/rbac`'s
    // offline degradation refuses several approvals offline. Omitting it lets
    // `ActionContext` default to online — the fail-open direction.
    return { userId: user.id, role: user.role, isOnline: online }
  }, [user, online])

  /* Every field a saved or locally-kept draft carries, in one place. The server
     loader and the local restore both call it, so they cannot drift apart. */
  const applyDraftFields = useCallback((data: RentalDraftData) => {
    setSelectedClientId(data.selectedClientId)
    setProject(data.projectName ?? data.project)
    if (data.shootLocation) setShootLocation(data.shootLocation)
    /* Legacy drafts stored free-text `kind`; only allow-listed values
       survive the restore — anything else would fail validation on save. */
    setKind(isProjectType(data.kind) ? data.kind : '')
    setKindOther(data.kindOther ?? '')
    setGovId(data.govId)
    setPickup(data.pickup)
    setPickupTime(data.pickupTime)
    setRet(data.returnDate)
    setReturnTime(data.returnTime)
    setDeliveryType(data.deliveryType)
    setPickupLocation(data.pickupLocation)
    setReturnLocation(data.returnLocation)
    setSpecialInstructions(data.specialInstructions)
    setLines(
      data.lines.map((line) => ({
        ...line,
        ratePaisa: line.ratePaisa as Paisa,
        status: line.status as InvStatus | undefined,
      })),
    )
    setCrew(
      data.crew.map((member) => ({
        ...member,
        role: member.role as CrewRole,
        dayRatePaisa: member.dayRatePaisa as Paisa,
        overtimeDays: Number(member.overtimeDays ?? 0),
        accommodationPaisa: member.accommodationPaisa as Paisa,
        mealsPaisa: member.mealsPaisa as Paisa,
      })),
    )
    setDeliveryChargePaisa(data.deliveryChargePaisa as Paisa)
    setFuelChargePaisa(data.fuelChargePaisa as Paisa)
    setVehicle(data.vehicle)
    setNumberPlate(data.numberPlate)
    setDriverContact(data.driverContact)
    setReturnPickupType(data.returnPickupType ?? 'Client Return')
    setReturnPickupAddress(data.returnPickupAddress ?? '')
    setReturnPickupTime(data.returnPickupTime ?? '18:00')
    if (typeof data.returnPickupChargePaisa === 'number') {
      setReturnPickupChargePaisa(data.returnPickupChargePaisa)
    }
    setDiscountPct(data.discountPct)
    setVatOn(data.vatOn)
    setVatRatePercent(data.vatRatePercent)
    setAdvancePaisa(data.advancePaisa as Paisa)
  }, [
    setCrew, setDeliveryChargePaisa, setDeliveryType, setDriverContact, setFuelChargePaisa, setNumberPlate, setPickup, setPickupLocation, setPickupTime, setRet, setReturnLocation, setReturnPickupAddress, setReturnPickupChargePaisa, setReturnPickupTime, setReturnPickupType, setReturnTime, setSelectedClientId, setSpecialInstructions, setVehicle,
  ])

  const [exitPrompt, setExitPrompt] = useState<'unsaved-new' | 'unsaved-edits' | null>(null)
  const [reloadPrompt, setReloadPrompt] = useState(false)

  const {
    saveState,
    setSaveState,
    draftId,
    draftBookingNo,
    draftLoading,
    draftLoadError,
    setSavedDraftFingerprint,
    cancelIntent,
    setCancelIntent,
    quoteLoading,
    setQuoteReload,
    quoteDirty,
    confirmKey,
    draftBookingKey,
    draftData,
    draftHasUnsavedChanges,
    handleExit,
    localDraftOffer,
    restoreLocalDraft,
    discardLocalDraft,
    exitAndForget,
    retryLoadDraft,
    saveQuote,
    saveDraft,
    discardDraft,
    cancelDraftBooking,
  } = useNewRentalDraft({
    searchParams,
    setSearchParams,
    editBookingId,
    user,
    client,
    clientPool,
    setSelectedClientId,
    requiredDepositPaisa: pricing.securityDeposit.requiredPaisa,
    dispatchContext,
    showSuccessToast,
    setActionError,
    doExit,
    setExitPrompt,
    confirmedSuccess,
    quoteSnapshot,
    setQuoteSnapshot,
    selectedClientId,
    project,
    shootLocation,
    kind,
    kindOther,
    govId,
    pickup,
    pickupTime,
    returnDate: ret,
    returnTime,
    deliveryType,
    pickupLocation,
    returnLocation,
    specialInstructions,
    lines,
    crew,
    deliveryChargePaisa,
    fuelChargePaisa,
    vehicle,
    numberPlate,
    driverContact,
    returnPickupType,
    returnPickupAddress,
    returnPickupTime,
    returnPickupChargePaisa,
    discountPct,
    vatOn,
    vatRatePercent,
    advancePaisa,
    applyDraftFields,
    setSavedDepositPaisa,
    setManualDepositOverride,
    setManualDepositAmount,
    setDepositOverrideReason,
    setDepositAuthorizedBy,
  })

  const { confirmBooking, saveAsQuote, quoteSaved, setQuoteSaved } = useNewRentalSubmit({
    editBookingId,
    parentBookingId: searchParams.get('parentBookingId') || undefined,
    requestId,
    confirmBlocked,
    saveState,
    setSaveState,
    dispatchContext,
    setActionError,
    setConfirmedSuccess,
    showSuccessToast,
    client,
    clientMembership,
    lines,
    equipmentLines,
    project,
    projectName: project,
    shootLocation,
    pickupAt,
    returnAt,
    deliveryType,
    deliveryZone: transportDetails.deliveryZone,
    outsourcedVehicle: transportDetails.outsourcedVehicle
      ? { vendor: transportDetails.outsourcedVendor ?? '', note: transportDetails.outsourcedNote ?? '' }
      : null,
    pricing,
    manualDiscountReason,
    manualDiscountAuthorizedBy,
    womenDopEligible,
    crew,
    clientPickup,
    deliveryChargePaisa,
    fuelChargePaisa,
    returnPickupType,
    returnPickupAddress,
    returnPickupTime,
    returnPickupChargePaisa,
    returnTransportPaisa,
    vehicle,
    numberPlate,
    driverContact,
    pickupLocation,
    returnLocation,
    specialInstructions,
    days,
    draftId,
    draftBookingNo,
    draftHasUnsavedChanges,
    draftData,
    setSavedDraftFingerprint,
    kind,
    kindOther,
    confirmKey,
    draftBookingKey,
  })

  /* ── T3-01 · Re-book ───────────────────────────────────────────────────
   * D9's prefill lands through individual setters, NOT applyDraftFields:
   * dates stay at the L1 default (the engine emits none), govId keeps its
   * client-PAN seeding, and project/kind keep their own machinery (kind
   * auto-fills from the client's last booking). 'append' serves the in-form
   * "Copy a past booking" chip; 'fresh' serves the ?rebook= deep link. */
  const applyRebookPrefill = useCallback(
    (prefill: RebookPrefill, mode: ApplyRebookMode) => {
      if (prefill.clientId) setSelectedClientId(prefill.clientId)
      const mapped = prefill.lines.map((l) => ({ ...l }) as Line)
      setLines((prev) => (mode === 'fresh' ? mapped : [...prev, ...mapped]))
      if (prefill.crew.length > 0) {
        const crewMapped: CrewLine[] = prefill.crew.map((c) => ({
          crewId: c.crewMemberId ?? `crew-${Math.random().toString(36).slice(2, 9)}`,
          crewMemberId: c.crewMemberId ?? undefined,
          name: c.name,
          role: c.role as CrewRole,
          phone: c.phone,
          dayRatePaisa: c.dayRatePaisa,
          overtimeDays: c.dayRatePaisa > 0 ? c.overtimePaisa / c.dayRatePaisa : 0,
          accommodationPaisa: c.accommodationPaisa,
          mealsPaisa: c.mealsPaisa,
        }))
        setCrew((prev) => (mode === 'fresh' ? crewMapped : [...prev, ...crewMapped]))
      }
      if (prefill.delivery) {
        setDeliveryType(prefill.delivery.deliveryType)
        setDeliveryChargePaisa(prefill.delivery.deliveryChargePaisa)
        setFuelChargePaisa(prefill.delivery.fuelChargePaisa)
        setVehicle(prefill.delivery.vehicle)
        setNumberPlate(prefill.delivery.numberPlate)
        setDriverContact(prefill.delivery.driverContact)
        setSpecialInstructions(prefill.delivery.specialInstructions)
      }
      if (prefill.discountPct !== null) setDiscountPct(prefill.discountPct)
    },
    [
      setSelectedClientId,
      setLines,
      setCrew,
      setDeliveryType,
      setDeliveryChargePaisa,
      setFuelChargePaisa,
      setVehicle,
      setNumberPlate,
      setDriverContact,
      setSpecialInstructions,
      setDiscountPct,
    ],
  )

  const { notice: rebookNotice, dismissNotice: dismissRebookNotice } = useNewRentalRebook({
    searchParams,
    setSearchParams,
    editBookingId,
    role: user?.role ?? null,
    setActionError,
    apply: applyRebookPrefill,
  })

  /* The in-form copy flow (W8): pick which of this client's past bookings to
   * copy, then the D9 chooser, then the prefill is APPENDED to the form. */
  const [copyPickerOpen, setCopyPickerOpen] = useState(false)
  const [copyRebookNo, setCopyRebookNo] = useState<string | null>(null)
  const openCopyPicker = useCallback(() => {
    if (!client) return
    setCopyPickerOpen(true)
  }, [client])

  /* Client history's Re-book (D9: "on the client's history") opens the same
   * chooser and navigates to a FRESH prefilled form. */
  const [historyRebookNo, setHistoryRebookNo] = useState<string | null>(null)

  const { jumpToSection, runNoticeAction } = useNewRentalNavigation({
    client,
    navigate,
    setQuickViewOpen,
    setOpen,
    sections: SECTIONS,
    editBookingId,
    saveDraft,
    saveQuote,
    confirmBooking,
    confirmBlocked,
    saveState,
    onValidationAttempt: () => setValidationAttempted(true),
    firstBlockingAction: blockingNotices[0]?.action,
  })

  const bundleCount = useMemo(() => new Set(lines.map((l) => l.bundleCode).filter(Boolean)).size, [lines])
  const totalUnits = lines.reduce((s, l) => s + l.qty, 0)
  /* NR-12: documentTiles was removed — document storage/generation is unwired
   * and documents are intentionally outside the creation checklist until a booking persists. */

  /**
   * 01_NEW_RENTAL §1.1 — Right Rail Booking Summary (Bento 2.0 Consolidated Card).
   * Equipment / Services / Crew / Delivery / Discounts / VAT / Total / Law 5 Deposits.
   */
  const bookingSummaryCard = (
    <BookingSummaryCard
      client={client}
      pickupAt={pickupAt}
      pickupTime={pickupTime}
      returnAt={returnAt}
      returnTime={returnTime}
      totalUnits={totalUnits}
      days={days}
      dayWord={dayWord}
      canBookingMoney={canBookingMoney}
      pricing={pricing}
      blockingNotices={blockingNotices}
      advisories={advisories}
      validationAttempted={validationAttempted}
      runNoticeAction={runNoticeAction}
    />
  )


  const triggerShake = (element: HTMLElement | null) => {
    if (!element) return
    element.classList.remove('validation-shake')
    void element.offsetWidth
    element.classList.add('validation-shake')
    setTimeout(() => {
      element.classList.remove('validation-shake')
    }, 500)
  }

  // Header and fallback action bars invoke the same existing save/confirm guards.
  // Moving controls does not change when a booking can be confirmed or saved.
  const handlePrimaryAction = () => {
    if (editBookingId) { void saveQuote(); return }
    setValidationAttempted(true)
    if (!confirmBlocked) { void confirmBooking(); return }
    const firstNotice = blockingNotices[0]
    if (firstNotice?.action) {
      if (firstNotice.action === 'Open Equipment' && conflictLines.length > 0) {
        setConflictModalOpen(true)
      }
      runNoticeAction(firstNotice.action)
      setTimeout(() => {
        let targetId = 'section-0'
        if (firstNotice.action === 'Open Equipment') targetId = 'section-2'
        else if (firstNotice.action === 'Open Dates') targetId = 'section-1'
        else if (firstNotice.action === 'Open Crew') targetId = 'section-3'
        else if (firstNotice.action === 'Open Pricing' || firstNotice.action === 'Fix Discount') targetId = 'section-5'
        else if (firstNotice.action === 'Receive Payment' || firstNotice.action === 'Receive Deposit') targetId = 'rail-booking-summary'
        const el = document.getElementById(targetId)
        triggerShake(el)
      }, 100)
    } else {
      jumpToSection('rail-booking-summary')
      setTimeout(() => {
        const el = document.getElementById('rail-booking-summary')
        triggerShake(el)
      }, 100)
    }
  }
  const handleCancelAction = () => {
    if (editBookingId) {
      if (!quoteDirty) doExit()
      else setExitPrompt('unsaved-edits')
    } else handleExit()
  }
  /* W5: "Save as quote and Confirm are both one tap." Same guards, same
     honesty — a blocked press tells staff what to fix rather than doing
     nothing. The hook stops at the Quote stage; nothing here invents a gate. */
  const handleSaveAsQuote = () => {
    if (editBookingId) return
    setValidationAttempted(true)
    if (!confirmBlocked) {
      void saveAsQuote()
      return
    }
    const firstNotice = blockingNotices[0]
    if (firstNotice?.action) runNoticeAction(firstNotice.action)
    else jumpToSection('rail-booking-summary')
  }
  const actionBusy = saveState === 'saving'
  const actionLabel = editBookingId ? 'Save changes' : 'Confirm Booking'
  const secondaryHeaderActions: OverflowMenuItem[] = [
    ...(!editBookingId && !isDesktop ? [{
      label: 'Save draft', icon: 'file' as const,
      onClick: () => { if (!actionBusy) void saveDraft() },
      ...(actionBusy ? { unavailable: 'Saving is in progress' } : {}),
    }] : []),
    /* W5 — a quote is one tap on every width, never hidden behind the
       draft's overflow when Confirm is a visible primary. */
    ...(!editBookingId && !isDesktop ? [{
      label: 'Save as quote', icon: 'file' as const,
      onClick: handleSaveAsQuote,
      ...(actionBusy ? { unavailable: 'Saving is in progress' } : {}),
    }] : []),
    { label: 'Review booking', icon: 'checklist', onClick: () => jumpToSection('rail-booking-summary') },
    { label: 'Counter Sale', icon: 'package' as const, onClick: () => setShowCounterSale(true) },
    { label: editBookingId ? 'Cancel editing' : 'Back to Rentals', icon: 'chevron_left', onClick: handleCancelAction, ...(actionBusy ? { unavailable: 'Wait until saving finishes' } : {}) },
  ]

  if (draftLoading || quoteLoading) {
    return (
      <div style={{ padding: 'var(--sp-xl)', maxWidth: 1000, margin: '40px auto' }}>
        <LoadingSkeleton type="card" label="Loading draft booking…" />
      </div>
    )
  }

  if(editBookingId && !quoteSnapshot && !quoteLoading) return <Card title="Booking not loaded"><p role="alert">{actionError}</p><Button onClick={()=>setQuoteReload(v=>v+1)}>Retry</Button><Button onClick={doExit}>Back to booking</Button></Card>

  if (draftLoadError) {
    return (
      <div style={{ padding: 'var(--sp-xl)', maxWidth: 600, margin: '40px auto' }}>
        <Card style={{ padding: 'var(--sp-lg)', textAlign: 'center' }}>
          <EmptyState
            kind="no-results"
            title="Couldn't load this draft"
            description={draftLoadError}
            actionLabel="Back to Rentals"
            onAction={doExit}
          />
          <div style={{ marginTop: 'var(--sp-md)', display: 'flex', gap: 10, justifyContent: 'center' }}>
            <Button variant="secondary" onClick={retryLoadDraft}>
              Retry
            </Button>
          </div>
        </Card>
      </div>
    )
  }

  return (
    <PageShell
      width="full"
      className="new-rental-shell"
    >
      {/* The existing fixed-height app header owns the page title and actions.
          No nested PageHeader or second action/footer bar in the real shell. */}
      {workspace && (
        <>
          {!editBookingId && isDesktop && (
            <WorkspaceHeaderSecondaryActions>
              <Button variant="outline" disabled={actionBusy} onClick={() => void saveDraft()}>
                Save draft
              </Button>
              <Button
                variant="outline"
                disabled={actionBusy}
                onClick={handleSaveAsQuote}
                title={
                  confirmBlocked
                    ? `Cannot save yet:\n• ${blockingNotices.map((n) => n.text).join('\n• ')}`
                    : 'Save this booking as a Quote at the current rates'
                }
              >
                Save as quote
              </Button>
            </WorkspaceHeaderSecondaryActions>
          )}
          <WorkspaceHeaderMoreActions>
            <OverflowMenu items={secondaryHeaderActions} ariaLabel="More rental actions" />
          </WorkspaceHeaderMoreActions>
          <WorkspaceHeaderRightActions>
            <Button
              variant="primary"
              className={`new-rental-header-primary ${confirmBlocked && !editBookingId ? 'new-rental-header-primary--incomplete' : ''}`}
              disabled={actionBusy || Boolean(editBookingId && !quoteDirty)}
              aria-label={actionBusy ? 'Saving booking' : actionLabel}
              title={
                confirmBlocked && !editBookingId
                  ? `Cannot confirm yet:\n• ${blockingNotices.map((n) => n.text).join('\n• ')}`
                  : actionLabel
              }
              onClick={handlePrimaryAction}
            >
              <Icon name="check" size={17} />
              <span>{actionBusy ? 'Saving…' : actionLabel}</span>
            </Button>
          </WorkspaceHeaderRightActions>
        </>
      )}
      {/* RULING 2026-10-08: direct section access on one continuous form. */}
      <nav className="new-rental-jumpbar" aria-label="Rental sections">
        <button
          type="button"
          className={activeSection === 'client-dates' ? 'is-active' : ''}
          data-active={activeSection === 'client-dates'}
          aria-current={activeSection === 'client-dates' ? 'step' : undefined}
          onClick={() => jumpToSection('section-0')}
        >
          <Icon name="user" size={17} />Client &amp; dates
        </button>
        <button
          type="button"
          className={activeSection === 'equipment' ? 'is-active' : ''}
          data-active={activeSection === 'equipment'}
          aria-current={activeSection === 'equipment' ? 'step' : undefined}
          onClick={() => jumpToSection('section-2')}
        >
          <Icon name="box" size={17} />Equipment
        </button>
        <button
          type="button"
          className={activeSection === 'crew-delivery' ? 'is-active' : ''}
          data-active={activeSection === 'crew-delivery'}
          aria-current={activeSection === 'crew-delivery' ? 'step' : undefined}
          onClick={() => { setOpen((prev) => prev.map((v, i) => i === 3 || i === 4 || v)); jumpToSection('section-3') }}
        >
          <Icon name="truck" size={17} />Crew &amp; delivery
        </button>
        {canBookingMoney && (
          <button
            type="button"
            className={activeSection === 'pricing' ? 'is-active' : ''}
            data-active={activeSection === 'pricing'}
            aria-current={activeSection === 'pricing' ? 'step' : undefined}
            onClick={() => jumpToSection('section-5')}
          >
            <Icon name="receipt" size={17} />Pricing
          </button>
        )}
        <button
          type="button"
          className={activeSection === 'review' ? 'is-active' : ''}
          data-active={activeSection === 'review'}
          aria-current={activeSection === 'review' ? 'step' : undefined}
          onClick={() => jumpToSection('rail-booking-summary')}
          aria-label={`Review booking${blockingNotices.length ? `, ${blockingNotices.length} outstanding checks` : ''}`}
        >
          {blockingNotices.length > 0 && !editBookingId ? (
            <>
              <Icon name="alert_circle" size={17} />
              <span>Review</span>
              <span className="new-rental-jumpbar__pill new-rental-jumpbar__pill--warning">
                {blockingNotices.length} remaining
              </span>
            </>
          ) : (
            <>
              <Icon name="check" size={17} />
              <span>Review</span>
              <span className="new-rental-jumpbar__pill new-rental-jumpbar__pill--ready">
                Ready
              </span>
            </>
          )}
        </button>
        <span className="new-rental-jumpbar__meta" role="status">
          {actionBusy ? 'Saving…' : saveState === 'error' ? 'Not saved' : draftBookingNo ? `Draft #${draftBookingNo}${draftHasUnsavedChanges ? ' · Unsaved changes' : ' · Saved'}` : '* Required to confirm'}
        </span>
      </nav>
      {localDraftOffer && !editBookingId && !requestId && (() => {
        const d = localDraftOffer.data
        const clientName = d.clientName || clientPool.find((c) => c.id === d.selectedClientId)?.name || 'Unnamed client'
        const itemCount = (d.lines ?? []).reduce((acc, l) => acc + (l.qty || 1), 0)
        const total = canBookingMoney ? ` · ${formatMoney(calculateDraftTotal(d))}` : ''
        const metaText = `${clientName} · ${itemCount} ${itemCount === 1 ? 'item' : 'items'}${total}`

        return (
          <div
            role="region"
            aria-label="Unsaved booking found on this device"
            className="new-rental-draft-notice"
          >
            <div className="new-rental-draft-notice__content">
              <Icon name="timer" size={16} style={{ flexShrink: 0 }} />
              <span>
                Unsaved draft from {formatAd(new Date(localDraftOffer.savedAt))} was kept on this device ({metaText}).
              </span>
            </div>
            <div className="new-rental-draft-notice__actions">
              <Button
                variant="outline"
                size="sm"
                className="new-rental-draft-notice__restore-btn"
                onClick={restoreLocalDraft}
              >
                Restore it
              </Button>
              <Button variant="ghost" size="sm" onClick={discardLocalDraft}>
                Discard
              </Button>
            </div>
          </div>
        )
      })()}
      {onlineRequest && (
        <div
          role="region"
          aria-label="Reviewing online booking request"
          style={{
            margin: '0 0 16px',
            padding: '12px 16px',
            background: 'rgba(99, 102, 241, 0.1)',
            border: '1px solid var(--brand-primary, #6366f1)',
            borderRadius: 'var(--r-card, 8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon name="mail" size={20} style={{ color: 'var(--brand-primary, #6366f1)', flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text)' }}>
                Reviewing Online Request #{onlineRequest.request_number}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text2)' }}>
                Client: <strong>{onlineRequest.client_name}</strong> ({onlineRequest.client_phone} · {onlineRequest.client_email})
                {onlineRequest.isOverdue45Min && (
                  <span style={{ color: 'var(--danger)', marginLeft: 8, fontWeight: 700 }}>
                    ⚠️ Response overdue (&gt;45m)
                  </span>
                )}
              </div>
            </div>
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text2)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>Fulfillment: <strong>{onlineRequest.fulfillment_type === 'delivery' ? 'Babin Delivery' : 'Client Pickup'}</strong></span>
            {onlineRequest.advance_due_paisa && canBookingMoney && (
              <span style={{ padding: '2px 8px', borderRadius: 4, background: 'var(--card)', border: '1px solid var(--border)', fontWeight: 600 }}>
                Est. Advance: {formatMoney(onlineRequest.advance_due_paisa as Paisa)}
              </span>
            )}
          </div>
        </div>
      )}
      {productDepositError && canBookingMoney && (
        <p role="status" style={inlineErrorStyle}>
          <Icon name="error" size={14} style={{ flexShrink: 0, marginTop: 1 }} />
          The deposit set on each product could not be read, so the recommended security deposit is the standard rule
          only. Check it before confirming.
        </p>
      )}
      {/* Errors are inline and persistent, never a toast and never an alert(). */}
      {actionError && (
        <p role="status" style={inlineErrorStyle}>
          <Icon name="error" size={14} style={{ flexShrink: 0, marginTop: 1 }} />
          {actionError}
          {editBookingId && (
            <Button
              onClick={() => {
                if (!quoteDirty) setQuoteReload((v) => v + 1)
                else setReloadPrompt(true)
              }}
            >
              Reload latest booking
            </Button>
          )}
        </p>
      )}

      {/* T3-01: the D9 banner — what was copied, and what was left out. It
          repeats nothing the form does not show; the unavailable list is the
          one fact staff cannot see anywhere else. Dismissed, not eternal. */}
      {rebookNotice && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
            margin: '0 0 var(--sp-md)',
            padding: '10px 12px',
            borderRadius: 'var(--r-btn)',
            background: 'var(--st-in-bg)',
            color: 'var(--st-in-fg)',
            fontSize: 'var(--t-meta)',
            lineHeight: 1.5,
          }}
        >
          <Icon name="refresh" size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span style={{ flex: 1 }}>
            Re-booked from <strong>{rebookNotice.sourceBookingNo}</strong> — client, products and
            quantities copied at today's rates. Nothing is written until you save.
            {rebookNotice.unavailable.length > 0 && (
              <>
                {' '}
                Left out as not available any more:{' '}
                <strong>{rebookNotice.unavailable.map((u) => u.name).join(', ')}</strong>.
              </>
            )}
          </span>
          <Button variant="ghost" aria-label="Dismiss re-book notice" onClick={dismissRebookNotice}>
            Dismiss
          </Button>
        </div>
      )}

      {/* Global Inventory Stock Contention Banner */}
      {conflictLines.length > 0 && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--sp-md)',
            padding: '8px 14px',
            borderRadius: 'var(--r-card)',
            background: 'var(--st-danger-bg)',
            color: 'var(--st-danger-fg)',
            border: '1px solid var(--st-danger-fg)',
            marginBottom: 'var(--sp-md)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--t-meta)' }}>
            <Icon name="alert_triangle" size={16} style={{ flexShrink: 0 }} />
            <span>{conflictLines.length} equipment conflict{conflictLines.length > 1 ? 's' : ''}</span>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Button
              variant="outline"
              onClick={() => setConflictModalOpen(true)}
              style={{
                whiteSpace: 'nowrap',
                borderColor: 'currentColor',
                color: 'inherit',
                padding: '0 10px',
                fontSize: 'var(--t-meta)',
                fontWeight: 600,
              }}
            >
              Resolve Conflicts
            </Button>
            <Button
              variant="ghost"
              onClick={() => jumpToSection('section-2')}
              style={{
                whiteSpace: 'nowrap',
                color: 'inherit',
                padding: '0 8px',
                fontSize: 'var(--t-meta)',
              }}
            >
              Review
            </Button>
          </div>
        </div>
      )}

      <div
        className="new-rental-workspace"
        ref={workflowRef}
        style={{
          display: 'grid',
          gridTemplateColumns: isDesktop ? 'minmax(0, 68fr) minmax(320px, 32fr)' : 'minmax(0, 1fr)',
          gap: 'var(--sp-md)',
          alignItems: 'start',
        }}
      >
        <div className="new-rental-canvas" style={{ minWidth: 0 }}>
          <div className="new-rental-stage new-rental-stage--setup">
            <BookingClientSection
              open={open[0] ?? true}
              onToggle={() => toggle(0)}
              client={client}
              clientMembership={clientMembership}
              clientPool={clientPool}
              selectedClientId={selectedClientId}
              clientFieldTouched={clientFieldTouched}
              setClientFieldTouched={setClientFieldTouched}
              addClientOpen={addClientOpen}
              selectClient={selectClient}
              openAddClient={openAddClient}
              quickViewOpen={quickViewOpen}
              setQuickViewOpen={setQuickViewOpen}
              health={health}
              days={days}
              dayWord={dayWord}
              canClientBalance={canClientBalance}
              canBookingMoney={canBookingMoney}
              gctx={gctx}
              user={user}
              onOpenHistory={() => setHistoryOpen(true)}
              suppressClientListOnFocus={suppressClientListOnFocus}
              clientFieldRef={clientFieldRef}
              navigate={navigate}
              isPhone={isPhone}
              project={project}
              setProject={setProject}
              shootLocation={shootLocation}
              setShootLocation={setShootLocation}
              recentProjectNames={recentProjects.projectNames}
              recentShootLocations={recentProjects.shootLocations}
              kind={kind}
              setKind={setKind}
              kindOther={kindOther}
              setKindOther={setKindOther}
              govId={govId}
              setGovId={setGovId}
              title={SECTIONS[0]}
            />

          {/* 01_NEW_RENTAL §1.1 DATES box — `Out ▾  Return ▾   Days: 2`, with
              BS above AD on both. Split out of Client & Schedule because the
              wireframe draws it as its own box at all three widths, and on a
              phone as its own accordion. */}
          <BookingDatesSection
            open={open[1] ?? true}
            onToggle={() => toggle(1)}
            days={days}
            dayWord={dayWord}
            pickup={pickup}
            pickupBs={pickupBs}
            pickupTime={pickupTime}
            ret={ret}
            returnTime={returnTime}
            pricingHints={pricingHints}
            rentalDayStartMinutes={quoteSnapshot?.rental_day_start ?? dayStartMinutesFrom(getSetting('operationalDayStart'))}
            onPickupChange={setPickup}
            onPickupTimeChange={setPickupTime}
            onReturnChange={setRet}
            onReturnTimeChange={setReturnTime}
            onPresetDatesPick={(out, retDate) => {
              setPickup(out)
              setRet(retDate)
            }}
            onApplyShootPreset={applyShootPreset}
            limitProblem={limitProblem}
          />



        </div>

        <div className="new-rental-stage new-rental-stage--equipment">
          <BookingEquipmentSection
            open={open[2] ?? true}
            onToggle={() => toggle(2)}
            title={SECTIONS[2]}
            lines={lines}
            setLines={setLines}
            totalUnits={totalUnits}
            bundleCount={bundleCount}
            days={days}
            liveEquipment={liveEquipment}
            availabilitySource={availabilitySource}
            liveBundleResults={liveBundleResults}
            liveCrew={liveCrew}
            existingCrewIds={crew.map((c) => c.crewId)}
            bookingWindow={bookingWindow}
            poolError={poolError}
            conflictSummary={conflictSummary}
            deliveryType={deliveryType}
            deliveryChargePaisa={deliveryChargePaisa}
            onSelectTransport={(type) => {
              setDeliveryType(type)
              setOpen((prev) => prev.map((v, j) => (j === 4 ? true : v)))
            }}
            onAddCrew={(crewId) => {
              addCrew(crewId)
              setOpen((prev) => prev.map((v, j) => (j === 3 ? true : v)))
            }}
            canBookingMoney={canBookingMoney}
            gateContext={gctx}
            user={user}
            navigate={navigate}
            pricing={pricing}
            isPhone={isPhone}
            /* W8: the chip appears once a client is chosen — "copy a past
               booking" is client-scoped in the form. */
            {...(client && !editBookingId ? { onCopyPastBooking: openCopyPicker } : {})}
          />
        </div>

        <div className="new-rental-stage new-rental-stage--logistics">
          <CrewAndTransportSection
            crew={crew}
            transport={transportDetails}
            onUpdateCrew={handleUpdateCrew}
            onRemoveCrew={removeCrew}
            onClearCrew={() => setCrew([])}
            onAddCrew={addCrew}
            onUpdateTransport={handleUpdateTransport}
            canCrewMoney={canCrewMoney}
            canBookingMoney={canBookingMoney}
            days={days}
            liveCrew={liveCrew}
            isPhone={isPhone}
            openCrew={open[3] ?? false}
            onToggleCrew={() => toggle(3)}
            openDelivery={open[4] ?? false}
            onToggleDelivery={() => toggle(4)}
            crewTitle={SECTIONS[3]}
          />
        </div>


        <div className="new-rental-stage new-rental-stage--pricing">
          {/* Kept deliberately. `WIREFRAME_RULINGS_2026-08-12.md` §1 names
              "New Rental's Pricing & Payments" among the sections that survive
              because no spec removes them in prose — the rail summarises this
              section, it does not replace it. */}
          {/* Part C — Pricing & Terms Simplification */}
          {canBookingMoney && (
            <RentalPricingSection
              open={open[5] ?? true}
              onToggle={() => toggle(5)}
              isDesktop={isDesktop}
              pricing={pricing}
              canCrewMoney={canCrewMoney}
              vatOn={vatOn}
              setVatOn={setVatOn}
              vatRatePercent={vatRatePercent}
              discountPct={discountPct}
              setDiscountPct={setDiscountPct}
              manualDiscountReason={manualDiscountReason}
              setManualDiscountReason={setManualDiscountReason}
              manualDiscountAuthorizedBy={manualDiscountAuthorizedBy}
              setManualDiscountAuthorizedBy={setManualDiscountAuthorizedBy}
              womenDopEligible={womenDopEligible}
              setWomenDopEligible={setWomenDopEligible}
              isStaffClient={isStaffClient}
              staffDiscountPercent={staffDiscountPercent}
              staffDiscountRemoved={staffDiscountRemoved}
              onToggleStaffDiscount={setStaffDiscountRemoved}
              isStudentBundle={isStudentBundle}
              promoCodeInput={promoCodeInput}
              setPromoCodeInput={setPromoCodeInput}
              promoCodeApplied={promoCodeApplied}
              setPromoCodeApplied={setPromoCodeApplied}
              promoNotice={promoNotice}
              setPromoNotice={setPromoNotice}
              pickupAt={pickupAt}
              manualDepositOverride={manualDepositOverride}
              setManualDepositOverride={setManualDepositOverride}
              manualDepositAmount={manualDepositAmount}
              setManualDepositAmount={setManualDepositAmount}
              depositOverrideReason={depositOverrideReason}
              setDepositOverrideReason={setDepositOverrideReason}
              depositAuthorizedBy={depositAuthorizedBy}
              setDepositAuthorizedBy={setDepositAuthorizedBy}
              clientMembership={clientMembership}
              memberDiscountRemoved={memberDiscountRemoved}
              onToggleMemberDiscount={toggleMemberDiscount}
              title={SECTIONS[5]}
            />
          )}

        </div>

        </div>

        {/* Desktop summary scrolls above the action footer. Below 1280 it
            reflows after pricing, with all notices still reachable. */}
        {isDesktop && (
          <div className="new-rental-summary-rail">
            <Rail>
              {bookingSummaryCard}
            </Rail>
          </div>
        )}
      </div>

      {!isDesktop && (
        <div className="new-rental-inline-summary" style={{ marginTop: 'var(--sp-md)' }}>
          {bookingSummaryCard}
        </div>
      )}

      {/* Isolated previews without the application shell keep their local actions.
          In the real app there is exactly one action cluster, in the top header. */}
      {!workspace && (
        <RecordActions
          busy={actionBusy}
          dirty={editBookingId ? quoteDirty : true}
          statusText={saveState === 'error' ? 'Not saved' : editBookingId ? undefined : draftHasUnsavedChanges ? 'Unsaved changes' : draftId ? 'Draft saved' : 'New booking'}
          label={actionLabel}
          onSave={handlePrimaryAction}
          onCancel={handleCancelAction}
          extra={<>
            {canBookingMoney && <div className="new-rental-footer-total"><span>Rental total</span><strong>{formatMoney(pricing.rentalTotalPaisa)}</strong></div>}
            {isPhone && <Button variant="ghost" aria-label="Review rental summary" onClick={() => document.getElementById('rail-booking-summary')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Summary</Button>}
            {!editBookingId && <Button variant="outline" onClick={() => void saveDraft()} disabled={actionBusy}>Save draft</Button>}
            {!editBookingId && <Button variant="outline" onClick={handleSaveAsQuote} disabled={actionBusy}>Save as quote</Button>}
            {!editBookingId && <Button variant="outline" onClick={() => setShowCounterSale(true)}>Counter sale</Button>}
          </>}
        />
      )}
      {/* ── Disclosures & Workflow Modals ── */}
      <BookingModals
        client={client}
        quickViewOpen={quickViewOpen}
        setQuickViewOpen={setQuickViewOpen}
        historyOpen={historyOpen}
        setHistoryOpen={setHistoryOpen}
        canClientBalance={canClientBalance}
        navigate={navigate}
        addClientOpen={addClientOpen}
        closeAddClient={closeAddClient}
        onClientCreated={onClientCreated}
        clientPool={clientPool}
        onUseExistingClient={selectClient}
        emailDraftDoc={emailDraftDoc}
        setEmailDraftDoc={setEmailDraftDoc}
        cancelIntent={cancelIntent}
        setCancelIntent={setCancelIntent}
        discardDraft={discardDraft}
        cancelDraftBooking={cancelDraftBooking}
        exitPrompt={exitPrompt}
        setExitPrompt={setExitPrompt}
        doExit={exitAndForget}
        reloadPrompt={reloadPrompt}
        setReloadPrompt={setReloadPrompt}
        onReloadQuote={() => setQuoteReload((v) => v + 1)}
        confirmedSuccess={confirmedSuccess}
        setConfirmedSuccess={setConfirmedSuccess}
        quoteSaved={quoteSaved}
        setQuoteSaved={setQuoteSaved}
        {...(!editBookingId ? { onRebookBooking: (bookingNo) => setHistoryRebookNo(bookingNo) } : {})}
      />

      {/* ── T3-01 modals ── */}
      {/* The copy picker: this client's own booking numbers, exactly as the
          history drawer lists them — no invented detail, per that drawer's
          own honesty rule. Picking one opens the D9 chooser below. */}
      <Modal
        isOpen={copyPickerOpen}
        onClose={() => setCopyPickerOpen(false)}
        title="Copy a past booking"
        subtitle={client ? `${client.name} · ${client.id}` : undefined}
        size="sm"
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
            <Button variant="secondary" onClick={() => setCopyPickerOpen(false)}>
              Cancel
            </Button>
          </div>
        }
      >
        {client && client.activeBookings.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {client.activeBookings.map((bookingNo) => (
              <Button
                key={bookingNo}
                variant="outline"
                icon="refresh"
                onClick={() => {
                  setCopyPickerOpen(false)
                  setCopyRebookNo(bookingNo)
                }}
                style={{ justifyContent: 'flex-start' }}
              >
                {bookingNo}
              </Button>
            ))}
          </div>
        ) : (
          <p style={{ margin: 0, fontSize: 'var(--t-ui)', color: 'var(--text2)' }}>
            This client has no recorded bookings to copy.
          </p>
        )}
      </Modal>

      {/* In-form copy (W8): the chooser, then the prefill is APPENDED to the
          current form — still nothing written until staff save. */}
      <RebookDialog
        isOpen={copyRebookNo !== null}
        onClose={() => setCopyRebookNo(null)}
        bookingNo={copyRebookNo ?? ''}
        confirmLabel="Add to this booking"
        onConfirm={(options, facts) => {
          const bookingNo = copyRebookNo
          setCopyRebookNo(null)
          if (!bookingNo) return
          const prefill = buildRebookPrefill(
            facts.source,
            facts.products,
            facts.bundles,
            options,
            newClientUuid,
          )
          applyRebookPrefill(prefill, 'append')
        }}
      />

      {/* Client history's Re-book (D9): fresh prefilled form. The unsaved
          local draft survives the navigation — New Rental restores it on the
          next fresh open — so nothing staff typed is silently lost. */}
      <RebookDialog
        isOpen={historyRebookNo !== null}
        onClose={() => setHistoryRebookNo(null)}
        bookingNo={historyRebookNo ?? ''}
        confirmLabel="Open in New Rental"
        onConfirm={(options) => {
          const bookingNo = historyRebookNo
          setHistoryRebookNo(null)
          if (!bookingNo) return
          const copy = formatRebookCopyOptions(options)
          navigate(
            `/rentals?action=new&rebook=${encodeURIComponent(bookingNo)}` +
            (copy ? `&copy=${encodeURIComponent(copy)}` : ''),
          )
        }}
      />

      <BookingConflictModal
        isOpen={conflictModalOpen}
        onClose={() => setConflictModalOpen(false)}
        bookingNo={undefined}
        rentalWindow={
          pickupAt && returnAt
            ? { fromAd: pickupAt.toISOString(), toAd: returnAt.toISOString() }
            : undefined
        }
        conflicts={conflictsList}
        onKeepDraft={() => setConflictModalOpen(false)}
        onReassignUnit={(lineId, unitId) => {
          setLines((prev) =>
            prev.map((l) => (l.id === lineId ? { ...l, serial: unitId } : l))
          )
          setConflictModalOpen(false)
        }}
        onSelectSubstitute={(lineId, substituteProductId) => {
          const substitute = liveEquipment?.find((e) => e.id === substituteProductId)
          if (substitute) {
            setLines((prev) =>
              prev.map((l) => {
                if (l.id !== lineId) return l
                return {
                  ...l,
                  productId: substitute.id,
                  name: substitute.name,
                  category: substitute.category ?? l.category,
                  ratePaisa: substitute.ratePaisa ?? l.ratePaisa,
                  serial: '',
                }
              })
            )
          }
          setConflictModalOpen(false)
        }}
        onAdjustDates={(w) => {
          setPickup(w.fromIso.slice(0, 10))
          setRet(w.toIso.slice(0, 10))
          setConflictModalOpen(false)
        }}
        onRemoveItem={(lineId) => {
          setLines((prev) => prev.filter((l) => l.id !== lineId))
          setConflictModalOpen(false)
        }}
        onSubRent={(lineId) => {
          setLines((prev) =>
            prev.map((l) =>
              l.id === lineId
                ? {
                    ...l,
                    lineType: 'Sub-rental' as const,
                    lineNote: l.lineNote ? `${l.lineNote} (Sub-rental requested)` : 'Sub-rental requested',
                  }
                : l
            )
          )
          setConflictModalOpen(false)
        }}
      />
      {showCounterSale && (
        <CounterSaleModal
          isOpen={showCounterSale}
          onClose={() => setShowCounterSale(false)}
          onSuccess={() => setShowCounterSale(false)}
        />
      )}
    </PageShell>
  )
}

export { NewRental, bookingDays, bookingInstant }
