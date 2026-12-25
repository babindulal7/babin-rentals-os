/**
 * Crew TDS Report Query (Ruling D25 / Task T8-08 / O-5)
 *
 * Produces monthly aggregated TDS reports for the accountant showing:
 *  - Monthly schedule (AD & BS months)
 *  - Gross crew payouts
 *  - TDS recorded (stored on paid payouts) and TDS estimated (staff or freelance rate), kept apart (R-1222.15)
 *  - Net payable / paid
 *
 * Money roles only (PERMISSIONS §5 / Law 6).
 */

import { type Paisa } from '../money'
import { toBs, kathmanduCivil, BS_MONTHS, formatAdMonth } from '../bs'
import { getCrewPayoutTdsPercent, getCrewPayoutTdsPercentStaff } from '../settingsStore'
import { listCrewAssignments } from './crew'
import type { ReportFilterOptions } from './reportSupport'

export interface CrewTdsMonthlyRow {
  monthKey: string
  monthAd: string
  monthBs: string
  payoutCount: number
  grossPayouts: Paisa
  /** Recorded + estimated (kept for existing exports). Use the split below to show withholding. */
  tdsWithheld: Paisa | null
  /** RULING 2026-12-22 R-1222.15: TDS saved on paid payouts — the only figure that is evidence. */
  tdsRecorded: Paisa
  /** Forecast at the configured staff/freelance rate. null when no rate applied to any row. */
  tdsEstimated: Paisa | null
  netPaid: Paisa | null
  rateStatus: string
}

export interface CrewTdsItem {
  id: string
  crewBookingNo: string
  crewMemberName: string
  position: string
  phone: string
  panNumber: string
  startDateAd: string
  endDateAd: string
  startDateBs: string
  endDateBs: string
  days: number
  grossPayout: Paisa
  tdsRatePercent: number | null
  tdsAmount: Paisa | null
  // Only true for a paid assignment whose TDS amount was saved in the ledger.
  // A configured-rate calculation is a forecast, never evidence of withholding.
  tdsIsRecorded?: boolean
  /** RULING 2026-12-22 R-1222.15: which estimate rate applies (internal staff vs freelance). */
  isInternalStaff?: boolean
  netPayout: Paisa | null
  payoutStatus: string
  paidAt: string | null
  notes: string | null
}

export interface CrewTdsReportMetrics {
  totalGross: Paisa
  totalTds: Paisa | null
  /** RULING 2026-12-22 R-1222.15: recorded and estimated shown separately. */
  totalTdsRecorded: Paisa
  totalTdsEstimated: Paisa | null
  totalNet: Paisa | null
  /** Freelance estimate rate (crewPayoutTdsPercent). */
  configuredRate: number | null
  /** Internal-staff estimate rate (crewPayoutTdsPercentStaff). */
  configuredStaffRate: number | null
  payoutCount: number
  paidCount: number
  pendingCount: number
}

export interface CrewTdsReportData {
  metrics: CrewTdsReportMetrics
  monthlySchedule: CrewTdsMonthlyRow[]
  payouts: CrewTdsItem[]
}

export async function getCrewTdsReport(
  options?: ReportFilterOptions & { requireComplete?: boolean },
): Promise<CrewTdsReportData> {
  const configuredRate = getCrewPayoutTdsPercent()
  const configuredStaffRate = getCrewPayoutTdsPercentStaff()
  // Ordinary dashboard reads remain unchanged. For an accountant archive,
  // every page must be read and validated before constructing tax totals.
  const allAssignments = options?.requireComplete
    ? [] as Awaited<ReturnType<typeof listCrewAssignments>>['rows']
    : (await listCrewAssignments()).rows
  if (options?.requireComplete) {
    const pageSize = 400
    const maxPages = 125
    const seenIds = new Set<string>()
    for (let page = 0; page < maxPages; page++) {
      const { rows } = await listCrewAssignments({
        range: { from: page * pageSize, to: (page + 1) * pageSize - 1 },
      })
      for (const assignment of rows) {
        if (!assignment.id || seenIds.has(assignment.id)) {
          throw new Error('Crew assignment ledger changed during pagination; accountant export refused.')
        }
        seenIds.add(assignment.id)
        allAssignments.push(assignment)
      }
      if (rows.length < pageSize) break
      if (page === maxPages - 1) {
        throw new Error('Crew assignment ledger exceeds verified export limit.')
      }
    }
  }

  // Filter cancelled rows (they owe nobody anything per Law 3)
  let live = allAssignments.filter((a) => !a.cancelled)

  // Monthly accountant packs recognise actually paid crew in the Nepal day
  // of the recorded payout; the shoot start day is only an estimate period for
  // unpaid work. Otherwise a July shoot paid in August would be falsely shown
  // as July withholding. Preserve original start-date filters for UI reports.
  if (options?.requireComplete) {
    live = live.filter((a) => {
      let day = a.startDateAd
      if (a.payoutStatus === 'Paid') {
        if (!a.paidAt) {
          throw new Error('Paid crew assignment has no payout timestamp; accountant export refused.')
        }
        const date = new Date(a.paidAt)
        if (Number.isNaN(date.getTime())) {
          throw new Error('Invalid paid crew timestamp; accountant export refused.')
        }
        day = new Date(kathmanduCivil(date)).toISOString().slice(0, 10)
      }
      return (!options.from || day >= options.from) && (!options.to || day <= options.to)
    })
  } else {
    if (options?.from) live = live.filter((a) => a.startDateAd >= options.from!)
    if (options?.to) live = live.filter((a) => a.startDateAd <= options.to!)
  }

  const monthlyMap = new Map<string, {
    monthAd: string
    monthBs: string
    payoutCount: number
    gross: number
    tds: number
    hasTds: boolean
    recorded: number
    estimated: number
    hasEstimate: boolean
  }>()

  let totalGross = 0
  let totalTds = 0
  let totalRecorded = 0
  let totalEstimated = 0
  let hasAnyEstimate = false
  let hasAnyTds = false
  let paidCount = 0
  let pendingCount = 0

  const items: CrewTdsItem[] = []

  for (const a of live) {
    const gross = a.totalCostPaisa as number
    totalGross += gross

    let itemTdsRate: number | null = null
    let itemTdsAmount: Paisa | null = null
    let itemNetPayout: Paisa | null = null
    let itemRecorded = false
    // RULING 2026-12-22 R-1222.15: the estimate rate follows the crew member's type
    // (O-5: 1.5% internal staff, 15% freelance). A blank staff rate never falls back to the
    // freelance one: that row shows "rate not set" instead of a wrong estimate.
    const estimateRate = a.isInternalStaff ? configuredStaffRate : configuredRate

    if (a.payoutStatus === 'Paid') paidCount++
    else pendingCount++

    if (a.payoutStatus === 'Paid' && a.tdsAmountPaisa != null) {
      itemTdsAmount = a.tdsAmountPaisa
      itemTdsRate = a.tdsRatePercent ?? null
      itemNetPayout = a.netPayoutPaisa ?? ((gross - (itemTdsAmount as number)) as Paisa)
      itemRecorded = true
      totalRecorded += itemTdsAmount as number
    } else if (estimateRate !== null) {
      itemTdsRate = estimateRate
      itemTdsAmount = Math.round(gross * (estimateRate / 100)) as Paisa
      itemNetPayout = (gross - (itemTdsAmount as number)) as Paisa
      totalEstimated += itemTdsAmount as number
      hasAnyEstimate = true
    }
    if (itemTdsAmount !== null) {
      totalTds += itemTdsAmount as number
      hasAnyTds = true
    }

    // Determine month keys
    const d = new Date(a.startDateAd)
    const validDate = !Number.isNaN(d.getTime())
    const monthKey = validDate ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : 'unknown'
    const monthAd = validDate ? formatAdMonth(d) : 'Unknown'
    const bs = validDate ? toBs(d) : null
    const monthBs = bs ? `${BS_MONTHS[bs.month - 1] ?? ''} ${bs.year}` : 'BS unavailable'

    if (!monthlyMap.has(monthKey)) {
      monthlyMap.set(monthKey, {
        monthAd,
        monthBs,
        payoutCount: 0,
        gross: 0,
        tds: 0,
        hasTds: false,
        recorded: 0,
        estimated: 0,
        hasEstimate: false,
      })
    }
    const bucket = monthlyMap.get(monthKey)!
    bucket.payoutCount++
    bucket.gross += gross
    if (itemTdsAmount !== null) {
      bucket.tds += itemTdsAmount as number
      bucket.hasTds = true
      if (itemRecorded) bucket.recorded += itemTdsAmount as number
      else {
        bucket.estimated += itemTdsAmount as number
        bucket.hasEstimate = true
      }
    }

    items.push({
      id: a.id,
      crewBookingNo: a.id,
      crewMemberName: a.name,
      position: a.role,
      phone: a.phone,
      panNumber: 'N/A', // crew_members_v pan_status / pan documents
      startDateAd: a.startDateAd,
      endDateAd: a.endDateAd,
      startDateBs: a.startDateBs,
      endDateBs: a.endDateBs,
      days: a.days,
      grossPayout: a.totalCostPaisa,
      tdsRatePercent: itemTdsRate,
      tdsAmount: itemTdsAmount,
      tdsIsRecorded: itemRecorded,
      isInternalStaff: a.isInternalStaff,
      netPayout: itemNetPayout,
      payoutStatus: a.payoutStatus,
      paidAt: a.paidAt ?? null,
      notes: a.payoutNotes ?? null,
    })
  }

  // Build monthly schedule sorted descending
  const monthlySchedule: CrewTdsMonthlyRow[] = [...monthlyMap.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([monthKey, m]) => {
      const grossPaisa = m.gross as Paisa
      const tdsPaisa = m.hasTds ? (m.tds as Paisa) : null
      const netPaisa = tdsPaisa !== null ? ((m.gross - m.tds) as Paisa) : null
      const rateStatus = rateStatusOf(configuredRate, configuredStaffRate)

      return {
        monthKey,
        monthAd: m.monthAd,
        monthBs: m.monthBs,
        payoutCount: m.payoutCount,
        grossPayouts: grossPaisa,
        tdsWithheld: tdsPaisa,
        tdsRecorded: m.recorded as Paisa,
        tdsEstimated: m.hasEstimate ? (m.estimated as Paisa) : null,
        netPaid: netPaisa,
        rateStatus,
      }
    })

  const totalGrossPaisa = totalGross as Paisa
  const totalTdsPaisa = hasAnyTds ? (totalTds as Paisa) : null
  const totalNetPaisa = totalTdsPaisa !== null ? ((totalGross - totalTds) as Paisa) : null

  return {
    metrics: {
      totalGross: totalGrossPaisa,
      totalTds: totalTdsPaisa,
      totalTdsRecorded: totalRecorded as Paisa,
      totalTdsEstimated: hasAnyEstimate ? (totalEstimated as Paisa) : null,
      totalNet: totalNetPaisa,
      configuredRate,
      configuredStaffRate,
      payoutCount: live.length,
      paidCount,
      pendingCount,
    },
    monthlySchedule,
    payouts: items,
  }
}

/** RULING 2026-12-22 R-1222.15: both estimate rates, each "not set" until the accountant confirms. */
export function rateStatusOf(freelance: number | null, staff: number | null): string {
  const f = freelance !== null ? `${freelance}%` : 'not set'
  const st = staff !== null ? `${staff}%` : 'not set'
  if (freelance === null && staff === null) return 'TDS: rate not set'
  return `Freelance ${f} · Staff ${st}`
}
