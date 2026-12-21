// =============================================================================
// src/lib/queries/roleTasks.ts — Role-Specific Task & Cockpit Metrics (T5-11)
//
// Rulings & Specs:
//   - W61: The first screen depends on the role:
//       Warehouse/Technician — today's pack, handover, return and reset queue (returns before 06:00 first, W31)
//       Coordinator — online requests, quotes waiting, today's pickups/returns, late
//       Accounts — payments due, who owes, closing
//       Manager — approvals, late/blocked, today's movements
//       Owner (W79) — approvals waiting, today's money (collected, owed, deposits held), late/blocked/damaged, business pulse
//   - W31: Returns arrive early morning, before 6 AM — highlighted and sorted first.
//   - W79: Owner's first screen: approvals waiting, today's money, late/blocked/damaged, business pulse.
//   - Law 6: Zero monetary figures exposed to floor roles (Warehouse, Technician, Driver, Client).
//   - Law 5: Deposits are liabilities, never in revenue.
// =============================================================================

import { supabase } from '../supabase'
import { canViewMoney } from '../rbac'
import type { SystemRole } from '../../types/database'
import { rupees, type Paisa } from '../money'
import { fetchApprovals } from './approvals'
import { businessNowAd, kathmanduMinutes, businessDayAd } from '../../data/today'
import { fetchDailyClosing } from './closing'
import { getIssuedRevenueTrend } from './reportRevenueTrend'
import { getBusinessToday } from '../bs'
import { endOfCalendarDay } from './dayBounds'
import {
  listBookings,
  overdue,
  operationalToday,
  operationQueue,
  todaysIncoming,
  todaysOutgoing,
  type BookingListOptions,
} from './bookings'

/*
 * OS-BUG-04: `null` means "no live source" or "the read failed" — never a stand-in number. The cockpit
 * shows "—" and says so. Only mock mode (the demo build) carries sample figures.
 */
export interface WarehouseTechnicianTasks {
  packCount: number | null
  handoverCount: number | null
  returnCount: number | null
  /** Returns scheduled or arrived before 06:00 NPT (W31). `null`: nothing measures it yet. */
  earlyMorningReturnCount: number | null
  /** `null`: the Reset & QC queue has no agreed count query yet. */
  resetCount: number | null
  lowStockCount?: number
  items: {
    urgentPacks: Array<{ id: string; entityNumber: string; clientName: string; timeAd: string }>
    urgentReturns: Array<{ id: string; entityNumber: string; clientName: string; timeAd: string; isBeforeSixAm: boolean }>
  }
}

export interface CoordinatorTasks {
  onlineRequestsCount: number | null
  quotesWaitingCount: number | null
  todayPickupsCount: number | null
  todayReturnsCount: number | null
  lateReturnsCount: number | null
  atRiskCount?: number
}

export interface AccountsTasks {
  paymentsDueCount: number | null
  paymentsDuePaisa: Paisa | null
  whoOwesCount: number | null
  totalOwedPaisa: Paisa | null
  /** `null`: not read from the server-side daily-closing record. */
  isDailyClosingSigned: boolean | null
}

export interface ManagerTasks {
  /** `null` when the approvals read failed: unavailable is not zero. See `RoleTaskMetrics.unavailable`. */
  approvalsWaitingCount: number | null
  lateCount: number | null
  blockedGearCount: number | null
  todayMovementsCount: number | null
  lowStockCount?: number
  atRiskCount?: number
}

export interface OwnerTasks {
  /** `null` when the approvals read failed: unavailable is not zero. See `RoleTaskMetrics.unavailable`. */
  approvalsWaitingCount: number | null
  todayMoney: {
    collectedPaisa: Paisa
    owedPaisa: Paisa
    depositsHeldPaisa: Paisa
  } | null
  lateCount: number | null
  blockedCount: number | null
  damagedCount: number | null
  lowStockCount?: number
  atRiskCount?: number
  businessPulse: {
    revenueTodayPaisa: Paisa
    /** `null`: this cockpit has no live utilization definition. */
    fleetUtilizationPct: number | null
  } | null
}

export interface DriverTasks {
  scheduledDeliveriesCount: number | null
  pendingPickupsCount: number | null
  activeDropOffsCount: number | null
}

export interface ClientTasks {
  activeRentalsCount: number | null
  pendingRequestsCount: number | null
  quotesToConfirmCount: number | null
}

/** A cockpit section that reads its own data and can fail on its own. */
export type CockpitSection = 'approvals' | 'queues' | 'coordinator' | 'bookings' | 'atRisk' | 'lowStock' | 'financial' | 'fleet'

export interface RoleTaskMetrics {
  role: SystemRole
  /**
   * OS-BUG-03: a section whose read failed, with the reason. One failed read no longer throws
   * the whole cockpit away, and a failed read is never turned into a count (0 or otherwise):
   * the card says "unavailable" and offers Retry.
   */
  unavailable?: Partial<Record<CockpitSection, string>>
  warehouse?: WarehouseTechnicianTasks
  coordinator?: CoordinatorTasks
  accounts?: AccountsTasks
  manager?: ManagerTasks
  owner?: OwnerTasks
  driver?: DriverTasks
  client?: ClientTasks
}

/** Check if a time string (ISO, HH:MM, or time with timezone) is before 06:00 NPT (360 minutes from midnight) per W31 */
export function isBeforeSixAmNpt(timeStr: string): boolean {
  try {
    if (!timeStr) return false

    // Direct HH:MM format check (e.g., "05:15", "05:45")
    const timeMatch = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
    if (timeMatch && timeMatch[1] && timeMatch[2]) {
      const hours = parseInt(timeMatch[1], 10)
      const minutes = parseInt(timeMatch[2], 10)
      return hours * 60 + minutes < 360
    }

    // Full ISO instant string
    const mins = kathmanduMinutes(timeStr)
    return mins < 360
  } catch {
    return false
  }
}

const reasonOf = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : typeof (error as { message?: unknown } | null)?.message === 'string' ? (error as { message: string }).message : fallback

/** Existing role-scoped booking readers supply real counts; a missing count or failed read stays unavailable. */
/**
 * A floor queue bounded the way `OperationsQueues` bounds its default Today list, which each card opens:
 * no lower bound (unfinished work carries over), up to the end of the Nepal calendar day.
 */
function floorQueueToday(queue: Parameters<typeof operationQueue>[0]) {
  const filters = operationQueue(queue)
  const column = filters.sort?.column ?? 'pickup_at'
  return { ...filters, dateRange: { column, toAd: endOfCalendarDay(getBusinessToday().toISOString()) } }
}

async function countBookings(filters: BookingListOptions): Promise<number | null> {
  const result = await listBookings({ ...filters, headOnly: true })
  return result.total ?? null
}

async function countPendingOnlineRequests(): Promise<number | null> {
  const { count, error } = await supabase
    .from('booking_requests_v')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending')
  if (error) throw error
  return count ?? null
}

async function readTaskCount(
  read: () => Promise<number | null>,
  fallback: string,
): Promise<{ count: number } | { reason: string }> {
  try {
    const count = await read()
    return count === null ? { reason: fallback } : { count }
  } catch (error) {
    return { reason: reasonOf(error, fallback) }
  }
}

/** The pending approvals count, or the reason it could not be read. Never a stand-in number. */
async function readApprovalsWaiting(): Promise<{ count: number } | { reason: string }> {
  try {
    return { count: (await fetchApprovals({ status: 'Pending' })).length }
  } catch (error) {
    return { reason: reasonOf(error, 'Approvals could not be read.') }
  }
}

/** Low-stock alerts via the RPC. PostgREST returns `{ error }` rather than throwing, so check it. */
async function readLowStock(): Promise<{ count: number } | { reason: string }> {
  try {
    const { data, error } = await supabase.rpc('get_low_stock_alerts')
    if (error) return { reason: reasonOf(error, 'Low-stock alerts could not be read.') }
    if (!Array.isArray(data)) return { reason: 'Low-stock alerts returned no confirmed list.' }
    return { count: data.length }
  } catch (error) {
    return { reason: reasonOf(error, 'Low-stock alerts could not be read.') }
  }
}

/** Open at-risk bookings. `{ count: null, error }` is a failed read, not "none at risk". */
async function readAtRisk(): Promise<{ count: number } | { reason: string }> {
  try {
    const { count, error } = await supabase
      .from('booking_at_risk')
      .select('id', { count: 'exact', head: true })
      .is('resolved_at', null)
    if (error) return { reason: reasonOf(error, 'At-risk bookings could not be read.') }
    if (count === null || count === undefined) return { reason: 'At-risk bookings returned no count.' }
    return { count }
  } catch (error) {
    return { reason: reasonOf(error, 'At-risk bookings could not be read.') }
  }
}

/** Fetch task metrics tailored to the user's role (W61, W79, W31) */
export async function fetchRoleTaskMetrics(role: SystemRole, _userId?: string): Promise<RoleTaskMetrics> {
  const isMock = import.meta.env.VITE_DATA_SOURCE === 'mock' || !supabase
  const todayAd = businessDayAd()
  const operationDayAd = operationalToday()

  const metrics: RoleTaskMetrics = { role }
  const unavailable: Partial<Record<CockpitSection, string>> = {}

  // 1. Warehouse & Technician tasks (Law 6: no money)
  if (role === 'Warehouse' || role === 'Technician') {
    if (isMock) {
      metrics.warehouse = {
        packCount: 6,
        handoverCount: 4,
        returnCount: 7,
        earlyMorningReturnCount: 3, // W31: 3 early returns before 6 AM
        resetCount: 5,
        lowStockCount: 2,
        items: {
          urgentPacks: [
            { id: 'b-101', entityNumber: 'BK-2026-0891', clientName: 'Kathmandu Cine Hub', timeAd: `${todayAd}T07:30:00Z` },
            { id: 'b-102', entityNumber: 'BK-2026-0892', clientName: 'Patan Arts Film', timeAd: `${todayAd}T08:00:00Z` },
          ],
          urgentReturns: [
            { id: 'b-201', entityNumber: 'BK-2026-0880', clientName: 'Apex Media', timeAd: `${todayAd}T05:15:00Z`, isBeforeSixAm: true },
            { id: 'b-202', entityNumber: 'BK-2026-0881', clientName: 'Pokhara Visuals', timeAd: `${todayAd}T05:45:00Z`, isBeforeSixAm: true },
            { id: 'b-203', entityNumber: 'BK-2026-0882', clientName: 'Everest Ads', timeAd: `${todayAd}T05:55:00Z`, isBeforeSixAm: true },
            { id: 'b-204', entityNumber: 'BK-2026-0885', clientName: 'Sita Films', timeAd: `${todayAd}T10:00:00Z`, isBeforeSixAm: false },
          ],
        },
      }
    } else {
      const [pack, handover, returns, reset] = await Promise.all([
        readTaskCount(() => countBookings(floorQueueToday('packing')), 'The packing queue returned no count.'),
        readTaskCount(() => countBookings(floorQueueToday('handover')), 'The handover queue returned no count.'),
        readTaskCount(() => countBookings(floorQueueToday('return')), 'The return queue returned no count.'),
        readTaskCount(() => countBookings(floorQueueToday('reset')), 'The reset queue returned no count.'),
      ])
      const lowStock = await readLowStock()
      if ('reason' in lowStock) unavailable.lowStock = lowStock.reason
      const queueReasons = [pack, handover, returns, reset]
        .filter((result): result is { reason: string } => 'reason' in result)
        .map((result) => result.reason)
      if (queueReasons.length > 0) unavailable.queues = queueReasons.join(' ')
      metrics.warehouse = {
        packCount: 'count' in pack ? pack.count : null,
        handoverCount: 'count' in handover ? handover.count : null,
        returnCount: 'count' in returns ? returns.count : null,
        earlyMorningReturnCount: null,
        resetCount: 'count' in reset ? reset.count : null,
        ...('count' in lowStock ? { lowStockCount: lowStock.count } : {}),
        items: { urgentPacks: [], urgentReturns: [] },
      }
    }
  }

  // At-risk bookings feed the Coordinator, Manager and Owner cards only.
  let atRiskCount: number | undefined
  if (!isMock && (role === 'Coordinator' || role === 'Manager' || role === 'Owner' || role === 'Admin')) {
    const atRisk = await readAtRisk()
    if ('reason' in atRisk) unavailable.atRisk = atRisk.reason
    else atRiskCount = atRisk.count
  } else if (isMock) {
    atRiskCount = 0
  }

  // 2. Coordinator tasks
  if (role === 'Coordinator') {
    if (isMock) {
      metrics.coordinator = {
        onlineRequestsCount: 3,
        quotesWaitingCount: 5,
        todayPickupsCount: 14,
        todayReturnsCount: 7,
        lateReturnsCount: 2,
        ...(atRiskCount === undefined ? {} : { atRiskCount }),
      }
    } else {
      const [onlineRequests, quotes, pickups, returns, late] = await Promise.all([
        readTaskCount(countPendingOnlineRequests, 'Online requests returned no count.'),
        readTaskCount(() => countBookings({ chips: { stage: ['Quote'] }, presence: { cancelled_at: false } }), 'Quote count was not returned.'),
        readTaskCount(() => countBookings(todaysOutgoing(operationDayAd)), 'Pickup count was not returned.'),
        readTaskCount(() => countBookings(todaysIncoming(operationDayAd)), 'Return count was not returned.'),
        readTaskCount(() => countBookings(overdue(businessNowAd())), 'Overdue count was not returned.'),
      ])
      const reasons = [onlineRequests, quotes, pickups, returns, late]
        .filter((result): result is { reason: string } => 'reason' in result)
        .map((result) => result.reason)
      if (reasons.length > 0) unavailable.coordinator = reasons.join(' ')
      metrics.coordinator = {
        onlineRequestsCount: 'count' in onlineRequests ? onlineRequests.count : null,
        quotesWaitingCount: 'count' in quotes ? quotes.count : null,
        todayPickupsCount: 'count' in pickups ? pickups.count : null,
        todayReturnsCount: 'count' in returns ? returns.count : null,
        lateReturnsCount: 'count' in late ? late.count : null,
        ...(atRiskCount === undefined ? {} : { atRiskCount }),
      }
    }
  }

  // 3. Accounts tasks (Law 6 safe: Accounts has money access)
  if (role === 'Accounts' && canViewMoney(role)) {
    if (isMock) {
      metrics.accounts = {
          paymentsDueCount: 4,
          paymentsDuePaisa: rupees(45000),
          whoOwesCount: 6,
          totalOwedPaisa: rupees(182000),
          isDailyClosingSigned: false, // daily sign-off waiting (L33) — demo sample
        }
    } else {
      try {
        const closing = await fetchDailyClosing(todayAd)
        metrics.accounts = {
          paymentsDueCount: closing.receivablesInvoiceCount,
          paymentsDuePaisa: closing.receivablesTotal,
          whoOwesCount: closing.clientsOwingCount,
          totalOwedPaisa: closing.receivablesTotal,
          isDailyClosingSigned: null,
        }
      } catch (error) {
        unavailable.financial = reasonOf(error, 'The outstanding invoice summary could not be read.')
        metrics.accounts = {
          paymentsDueCount: null,
          paymentsDuePaisa: null,
          whoOwesCount: null,
          totalOwedPaisa: null,
          isDailyClosingSigned: null,
        }
      }
    }
  }

  // 4. Manager tasks
  if (role === 'Manager') {
    const approvals = await readApprovalsWaiting()
    if ('reason' in approvals) unavailable.approvals = approvals.reason
    const [late, outgoing, incoming] = isMock
      ? [{ count: 2 }, { count: 10 }, { count: 11 }]
      : await Promise.all([
          readTaskCount(() => countBookings(overdue(businessNowAd())), 'Overdue booking count was not returned.'),
          readTaskCount(() => countBookings(todaysOutgoing(operationDayAd)), 'Pickup count was not returned.'),
          readTaskCount(() => countBookings(todaysIncoming(operationDayAd)), 'Return count was not returned.'),
        ])
    const bookingReasons = [late, outgoing, incoming]
      .filter((result): result is { reason: string } => 'reason' in result)
      .map((result) => result.reason)
    if (bookingReasons.length > 0) unavailable.bookings = bookingReasons.join(' ')
    let lowStockCount: number | undefined = 2
    if (!isMock) {
      const lowStock = await readLowStock()
      if ('reason' in lowStock) {
        unavailable.lowStock = lowStock.reason
        lowStockCount = undefined
      } else lowStockCount = lowStock.count
    }
    metrics.manager = {
      approvalsWaitingCount: 'count' in approvals ? approvals.count : null,
      lateCount: 'count' in late ? late.count : null,
      blockedGearCount: isMock ? 4 : null,
      todayMovementsCount: 'count' in outgoing && 'count' in incoming ? outgoing.count + incoming.count : null,
      ...(lowStockCount === undefined ? {} : { lowStockCount }),
      ...(atRiskCount === undefined ? {} : { atRiskCount }),
    }
  }

  // 5. Owner & Admin tasks (W79)
  if (role === 'Owner' || role === 'Admin') {
    const approvals = await readApprovalsWaiting()
    if ('reason' in approvals) unavailable.approvals = approvals.reason
    let lowStockCount: number | undefined = 2
    if (!isMock) {
      const lowStock = await readLowStock()
      if ('reason' in lowStock) {
        unavailable.lowStock = lowStock.reason
        lowStockCount = undefined
      } else lowStockCount = lowStock.count
    }
    let todayMoney: OwnerTasks['todayMoney'] = null
    let revenueTodayPaisa: Paisa | null = null
    let lateCount: number | null = isMock ? 2 : null
    if (isMock) {
      todayMoney = {
        collectedPaisa: rupees(142500),
        owedPaisa: rupees(182000),
        depositsHeldPaisa: rupees(65000), // Law 5 liability — demo sample
      }
      revenueTodayPaisa = rupees(185000)
    } else {
      const [closingResult, revenueResult, overdueResult] = await Promise.allSettled([
        fetchDailyClosing(todayAd),
        getIssuedRevenueTrend(todayAd, todayAd),
        countBookings(overdue(businessNowAd())),
      ])
      const financialErrors: string[] = []
      if (closingResult.status === 'fulfilled') {
        todayMoney = {
          collectedPaisa: closingResult.value.collected.total,
          owedPaisa: closingResult.value.receivablesTotal,
          depositsHeldPaisa: closingResult.value.depositsHeld,
        }
      } else {
        financialErrors.push(reasonOf(closingResult.reason, 'The daily financial summary could not be read.'))
      }
      if (revenueResult.status === 'fulfilled') revenueTodayPaisa = revenueResult.value.totalPaisa
      else financialErrors.push(reasonOf(revenueResult.reason, 'Issued revenue could not be read.'))
      if (overdueResult.status === 'fulfilled') lateCount = overdueResult.value
      else unavailable.fleet = reasonOf(overdueResult.reason, 'The overdue booking count could not be read.')
      if (overdueResult.status === 'fulfilled' && overdueResult.value === null) unavailable.fleet = 'The overdue booking count was not returned.'
      if (financialErrors.length > 0) unavailable.financial = financialErrors.join(' ')
    }

    metrics.owner = {
      approvalsWaitingCount: 'count' in approvals ? approvals.count : null,
      todayMoney,
      lateCount,
      blockedCount: isMock ? 3 : null,
      damagedCount: isMock ? 1 : null,
      ...(lowStockCount === undefined ? {} : { lowStockCount }),
      ...(atRiskCount === undefined ? {} : { atRiskCount }),
      businessPulse: revenueTodayPaisa === null
        ? null
        : { revenueTodayPaisa, fleetUtilizationPct: isMock ? 84 : null },
    }
  }

  // 6. Driver tasks
  if (role === 'Driver') {
    metrics.driver = isMock
      ? { scheduledDeliveriesCount: 4, pendingPickupsCount: 2, activeDropOffsCount: 2 }
      : { scheduledDeliveriesCount: null, pendingPickupsCount: null, activeDropOffsCount: null }
  }

  // 7. Client tasks
  if (role === 'Client') {
    metrics.client = isMock
      ? { activeRentalsCount: 1, pendingRequestsCount: 1, quotesToConfirmCount: 1 }
      : { activeRentalsCount: null, pendingRequestsCount: null, quotesToConfirmCount: null }
  }

  if (Object.keys(unavailable).length > 0) metrics.unavailable = unavailable
  return metrics
}
