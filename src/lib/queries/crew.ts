import { IS_MOCK, supabase } from '../supabase'
import { toBs, formatBs } from '../bs'
import { rupees } from '../money'
import type { ListFilters } from './listQuery'
import type { ListQueryResult } from './useList'
import {
  CREW_DATA,
  CREW_ROSTER,
  OPEN_ROLE_REQUESTS,
  FEE_PER_CREW_DAY_PAISA,
  CREW_EXPENSES_THIS_MONTH_PAISA,
  ROSTER_CHIPS,
  detectConflicts,
  conflictedAssignmentIds,
  detectTravelWarnings,
  rosterSummary,
  rosterChipCounts,
  matchesRosterChip,
  payoutLedger,
  crewDaysBooked,
  fillRate,
  searchRoster,
  type CrewRole,
  type AssignmentStatus,
  type PayoutStatus,
  type RosterState,
  type CrewAssignment,
  type CrewMember,
  type OpenRoleRequest,
  type RosterChip,
} from '../../data/crew'
import { crewGlance, crewDetailGroups } from '../../data/crewIntel'

export {
  CREW_DATA,
  CREW_ROSTER,
  OPEN_ROLE_REQUESTS,
  FEE_PER_CREW_DAY_PAISA,
  CREW_EXPENSES_THIS_MONTH_PAISA,
  ROSTER_CHIPS,
  detectConflicts,
  conflictedAssignmentIds,
  detectTravelWarnings,
  rosterSummary,
  rosterChipCounts,
  matchesRosterChip,
  payoutLedger,
  crewDaysBooked,
  fillRate,
  crewGlance,
  crewDetailGroups,
  searchRoster,
}

export type {
  CrewRole,
  AssignmentStatus,
  PayoutStatus,
  RosterState,
  CrewAssignment,
  CrewMember,
  OpenRoleRequest,
  RosterChip,
}

interface CrewBookingDbRow {
  id: string
  crew_booking_no: string
  production_id: string | null
  booking_id: string | null
  crew_member_id: string | null
  position: string
  day_rate: number | null
  days: number
  overtime_days?: number | null
  overtime_approved_by?: string | null
  start_date: string
  end_date: string
  location: string | null
  state: string
  payout_state: string
  tds_rate_percent?: number | null
  tds_amount?: number | null
  net_payout?: number | null
  payout_notes?: string | null
  paid_at?: string | null
  paid_by?: string | null
  cancelled_at: string | null
  created_at: string
}

interface CrewMemberDbRow {
  id: string
  full_name: string
  position: string
  phone: string | null
  engagement_type: string
  day_rate: number | null
  deactivated_at: string | null
}

const CREW_BOOKINGS_COLUMNS =
  'id, crew_booking_no, production_id, booking_id, crew_member_id, position, day_rate, days, start_date, end_date, location, state, payout_state, tds_rate_percent, tds_amount, net_payout, payout_notes, paid_at, paid_by, cancelled_at, created_at'

const PRE_0199_CREW_BOOKINGS_COLUMNS =
  'id, crew_booking_no, production_id, booking_id, crew_member_id, position, day_rate, days, start_date, end_date, location, state, payout_state, cancelled_at, created_at'

function missingCrewBookingTdsColumns(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false
  const msg = (error.message || '').toLowerCase()
  return (
    msg.includes('tds_rate_percent') ||
    msg.includes('tds_amount') ||
    msg.includes('net_payout') ||
    msg.includes('payout_notes') ||
    msg.includes('paid_at') ||
    msg.includes('paid_by') ||
    error.code === '42703' ||
    error.code === 'PGRST204'
  )
}

export async function listCrewAssignments(_filters?: ListFilters): Promise<ListQueryResult<CrewAssignment>> {
  try {
    let bookingRows: unknown[] | null = null
    let bookingErr: { message: string; code?: string } | null = null

    const initialBookingRes = await supabase
      .from('crew_bookings_v')
      .select(CREW_BOOKINGS_COLUMNS)
      .order('start_date', { ascending: false })

    if (initialBookingRes.error && missingCrewBookingTdsColumns(initialBookingRes.error)) {
      const fallbackBookingRes = await supabase
        .from('crew_bookings_v')
        .select(PRE_0199_CREW_BOOKINGS_COLUMNS)
        .order('start_date', { ascending: false })
      bookingRows = fallbackBookingRes.data
      bookingErr = fallbackBookingRes.error
    } else {
      bookingRows = initialBookingRes.data
      bookingErr = initialBookingRes.error
    }

    if (bookingErr) throw new Error(bookingErr.message)
    if (!bookingRows || bookingRows.length === 0) {
      return {
        rows: IS_MOCK ? [...CREW_DATA] : [],
        total: IS_MOCK ? CREW_DATA.length : 0,
      }
    }

    const { data: memberRows, error: memberError } = await supabase
      .from('crew_members_v')
      .select('id, full_name, position, phone, engagement_type, day_rate, deactivated_at')
    if (memberError) throw new Error(memberError.message)

    const memberMap = new Map<string, CrewMemberDbRow>()
    if (memberRows) {
      for (const m of memberRows as unknown as CrewMemberDbRow[]) {
        memberMap.set(m.id, m)
      }
    }

    const rows: CrewAssignment[] = (bookingRows as unknown as CrewBookingDbRow[]).map((b) => {
      const member = b.crew_member_id ? memberMap.get(b.crew_member_id) : undefined
      const dayRate = b.day_rate ?? member?.day_rate ?? 0
      const days = b.days || 1
      const overtimeDays = Number(b.overtime_days ?? 0)
      const billableDays = days + overtimeDays
      const isInternal = member?.engagement_type === 'Permanent' || member?.engagement_type === 'Retainer'

      let status: AssignmentStatus = 'Draft'
      if (b.state === 'Confirmed') status = 'Confirmed'
      else if (b.state === 'Tentative') status = 'Tentative'
      else if (b.state === 'Completed') status = 'Completed'

      let payoutStatus: PayoutStatus = 'Not due'
      if (b.payout_state === 'Due') payoutStatus = 'Due'
      else if (b.payout_state === 'Paid') payoutStatus = 'Paid'

      return {
        id: b.crew_booking_no,
        crewId: b.crew_member_id || 'CR-UNKNOWN',
        name: member?.full_name || 'Unassigned Crew',
        role: (b.position || member?.position || 'Grip') as CrewRole,
        phone: member?.phone || '',
        production: '',
        linkedBooking: b.booking_id ?? '',
        location: b.location || '',
        startDateBs: toBs(new Date(b.start_date)) ? formatBs(toBs(new Date(b.start_date))!) : 'BS unavailable',
        endDateBs: toBs(new Date(b.end_date)) ? formatBs(toBs(new Date(b.end_date))!) : 'BS unavailable',
        startDateAd: b.start_date,
        endDateAd: b.end_date,
        days,
        overtimeDays: overtimeDays > 0 ? overtimeDays : undefined,
        overtimeApprovedBy: b.overtime_approved_by ?? null,
        dayRatePaisa: rupees(dayRate),
        totalCostPaisa: rupees(dayRate * billableDays),
        status,
        cancelled: Boolean(b.cancelled_at),
        payoutStatus,
        isInternalStaff: isInternal,
        tdsRatePercent: b.tds_rate_percent != null ? Number(b.tds_rate_percent) : null,
        tdsAmountPaisa: b.tds_amount != null ? rupees(Number(b.tds_amount)) : null,
        netPayoutPaisa: b.net_payout != null ? rupees(Number(b.net_payout)) : null,
        paidAt: b.paid_at ?? null,
        paidBy: b.paid_by ?? null,
        payoutNotes: b.payout_notes ?? null,
      }
    })

    return {
      rows,
      total: rows.length,
    }
  } catch (error) {
    throw error instanceof Error ? error : new Error('Crew assignments could not be loaded.')
  }
}

/**
 * The crew a booking may pick from: the live roster, or in mock mode only the
 * seed roster.
 *
 * New Rental fell back to `CREW_ROSTER`, the seeded people in `data/crew.ts`,
 * whenever the live read came back empty or failed. On the live project that
 * offered made-up crew, with made-up day rates, to a real booking. Live mode
 * now gets an empty list and says so, the way `CrewBooking` already did
 * (`IS_MOCK ? CREW_ROSTER : []`). From OpenCode's `33de1a0`, ported 13 Oct 2026.
 */
export function crewPool(live: readonly CrewMember[] | null | undefined): readonly CrewMember[] {
  if (live && live.length > 0) return live
  return IS_MOCK ? CREW_ROSTER : []
}

export async function listCrewMembers(_filters?: ListFilters): Promise<ListQueryResult<CrewMember>> {
  try {
    const { data: memberRows, error } = await supabase
      .from('crew_members_v')
      .select('id, full_name, position, phone, day_rate, deactivated_at')

    if (error) throw new Error(error.message)
    if (!memberRows || memberRows.length === 0) {
      return {
        rows: IS_MOCK ? [...CREW_ROSTER] : [],
        total: IS_MOCK ? CREW_ROSTER.length : 0,
      }
    }

    const rows: CrewMember[] = (memberRows as unknown as CrewMemberDbRow[]).map((m) => ({
      id: m.id,
      name: m.full_name,
      role: (m.position || 'Grip') as CrewRole,
      phone: m.phone || '',
      state: m.deactivated_at ? 'Off Duty' : 'Available',
      dayRatePaisa: rupees(m.day_rate ?? 0),
    }))

    return {
      rows,
      total: rows.length,
    }
  } catch (error) {
    throw error instanceof Error ? error : new Error('Crew roster could not be loaded.')
  }
}
