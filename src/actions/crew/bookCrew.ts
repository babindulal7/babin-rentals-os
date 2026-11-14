import { createAction, type ActionContext, type ActionConfig } from '../core'
import { EVENT_TYPES } from '../../events/eventBus'
import { supabase, newClientUuid } from '../../lib/supabase'
import { rentalDaysBetween } from '../../lib/rentalDays'
import { canAssignPricedCrew } from '../../lib/crewAssignment'

export type BookCrewInput = {
  bookingId?: string
  crewIds: string[]
  role?: string
  callTime?: string
  wrapTime?: string
  dailyRate?: number
  days?: number
  overtimeDays?: number
  notes?: string
  clientUuid?: string
  overtimeApprovedBy?: string
}
export type BookCrewResult = { success: boolean; count: number; assignmentIds: string[] }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function validate(input: BookCrewInput) {
  if (!Array.isArray(input.crewIds) || !input.crewIds.length || input.crewIds.some((id) => typeof id !== 'string' || !id.trim())) throw new Error('At least one crew ID must be selected.')
  if (input.days !== undefined && (!Number.isInteger(input.days) || input.days < 1)) throw new Error('Days must be a positive integer greater than or equal to 1.')
  if (input.overtimeDays !== undefined && (!Number.isFinite(input.overtimeDays) || input.overtimeDays < 0 || input.overtimeDays % 0.5 !== 0)) throw new Error('Overtime days must be a non-negative multiple of 0.5.')
  if (input.dailyRate !== undefined && (!Number.isFinite(input.dailyRate) || input.dailyRate < 0)) throw new Error('Daily rate must be a non-negative number.')
  if (!input.bookingId?.trim()) throw new Error('A target booking is required to assign crew.')
  if (new Set(input.crewIds.map((id) => id.trim())).size !== input.crewIds.length) throw new Error('Choose each crew member only once.')
  if (input.clientUuid !== undefined && !UUID.test(input.clientUuid)) throw new Error('A valid assignment request UUID is required.')
  if (input.overtimeDays !== undefined) {
    if (!Number.isFinite(input.overtimeDays) || input.overtimeDays < 0 || input.overtimeDays % 0.5 !== 0) {
      throw new Error('Overtime days must be a non-negative number in half-day (0.5) increments.')
    }
  }
  if (input.overtimeApprovedBy !== undefined && !UUID.test(input.overtimeApprovedBy)) {
    throw new Error('A valid user UUID is required for overtime approval.')
  }
}

async function assignmentKey(root: string, crewId: string, single: boolean) {
  if (single) return root
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${root}:${crewId}`)))
  digest[6] = (digest[6]! & 15) | 80
  digest[8] = (digest[8]! & 63) | 128
  const hex = Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export const bookCrewConfig: ActionConfig<BookCrewInput, BookCrewResult> = {
  name: 'BOOK_CREW', permissions: ['crew.assign'], implemented: true, validate,
  execute: async (input, ctx: ActionContext) => {
    validate(input)
    // UI is a subset of the existing staff RLS policy; priced assignments need
    // crew-pay access until a server-side rate-default action exists for the desk.
    if (!canAssignPricedCrew(ctx.role)) throw new Error('Priced crew assignments require an Owner, Admin, or Manager.')
    const rawBooking = input.bookingId!.trim()
    const { data: booking, error: bookingError } = await supabase.from('bookings')
      .select('id, booking_no, pickup_at, return_at, stage, cancelled_at, closed_at')
      .eq(UUID.test(rawBooking) ? 'id' : 'booking_no', rawBooking).maybeSingle()
    if (bookingError) throw new Error(`Could not load booking: ${bookingError.message}`)
    if (!booking) throw new Error(`Booking "${rawBooking}" not found.`)
    if (booking.cancelled_at || booking.closed_at || booking.stage === 'Closed') throw new Error('Crew cannot be assigned to a cancelled or closed booking.')
    const callTime = input.callTime || booking.pickup_at
    const wrapTime = input.wrapTime || booking.return_at
    if (!Number.isFinite(Date.parse(callTime)) || !Number.isFinite(Date.parse(wrapTime)) || Date.parse(wrapTime) <= Date.parse(callTime)) throw new Error('Wrap time must be after a valid call time.')
    const days = input.days ?? rentalDaysBetween(callTime, wrapTime)
    if (days === null) throw new Error('Enter a valid number of crew days.')
    const rootKey = input.clientUuid ?? newClientUuid()
    const cleanCrewIds = input.crewIds.map((id) => id.trim())
    const uuidCrewIds = cleanCrewIds.filter((id) => UUID.test(id))
    const codeCrewIds = cleanCrewIds.filter((id) => !UUID.test(id))

    const lookupPromises = []
    if (uuidCrewIds.length > 0) {
      lookupPromises.push(
        supabase
          .from('crew_profiles_v2_v')
          .select('id, crew_code, primary_role, full_name, daily_rate, is_active')
          .in('id', uuidCrewIds),
      )
    }
    if (codeCrewIds.length > 0) {
      lookupPromises.push(
        supabase
          .from('crew_profiles_v2_v')
          .select('id, crew_code, primary_role, full_name, daily_rate, is_active')
          .in('crew_code', codeCrewIds),
      )
    }

    const responses = await Promise.all(lookupPromises)
    for (const res of responses) {
      if (res.error) throw new Error(`Could not load crew member: ${res.error.message}`)
    }

    const foundMembers = responses.flatMap((r) => r.data ?? [])
    const memberMap = new Map<string, (typeof foundMembers)[0]>()
    for (const m of foundMembers) {
      if (m?.id) memberMap.set(m.id, m)
      if (m?.crew_code) memberMap.set(m.crew_code, m)
    }

    const overtimeDays = input.overtimeDays ?? 0
    // Approval/entry provenance must never come from a caller-supplied UUID.
    // This is an application-side guard only; authenticated DB write policies
    // must independently enforce actor identity before this is release-ready.
    if (overtimeDays > 0 && !UUID.test(ctx.userId)) {
      throw new Error('An authenticated user UUID is required to record crew overtime.')
    }
    if (input.overtimeApprovedBy !== undefined && input.overtimeApprovedBy !== ctx.userId) {
      throw new Error('Crew overtime approval must match the signed-in operator.')
    }
    const overtimeApprovedBy = overtimeDays > 0 ? ctx.userId : null
    const billableDays = days + overtimeDays

    const prepared = []
    for (const raw of input.crewIds) {
      const crewId = raw.trim()
      const member = memberMap.get(crewId)
      if (!member?.id || !member.is_active) throw new Error(`Crew member "${crewId}" is unavailable or inactive.`)
      const dailyRate = input.dailyRate ?? member.daily_rate
      if (dailyRate == null || !Number.isFinite(Number(dailyRate)) || Number(dailyRate) < 0) throw new Error('An available crew rate is required.')
      const lineTotal = Math.round(Number(dailyRate) * 100) * billableDays / 100
      if (!Number.isFinite(lineTotal)) throw new Error('Crew total is outside the supported range.')
      const clientUuid = await assignmentKey(rootKey, member.id, input.crewIds.length === 1)
      prepared.push({
        client_uuid: clientUuid,
        booking_id: booking.id,
        crew_id: member.id,
        role_on_shoot: input.role?.trim() || member.primary_role!,
        call_time: callTime,
        wrap_time: wrapTime,
        daily_rate: Math.round(Number(dailyRate) * 100) / 100,
        days,
        overtime_days: overtimeDays,
        overtime_approved_by: overtimeApprovedBy,
        line_total: lineTotal,
        notes: input.notes?.trim() || null,
        created_by: ctx.userId,
        updated_by: ctx.userId,
      })
    }

    // Atomic insert for the entire batch. Postgres executes multi-row insert in a single
    // transaction; if any row fails, partial crew assignments cannot be committed.
    let assignmentIds: string[] = []
    let insertedRows: Array<{ id: string }> | null = null
    let insertError: { code?: string; message: string } | null = null

    const initialInsert = await supabase
      .from('crew_assignments')
      .insert(prepared)
      .select('id')

    if (
      initialInsert.error &&
      (initialInsert.error.code === '42703' ||
        initialInsert.error.message.includes('overtime_days') ||
        initialInsert.error.message.includes('overtime_approved_by'))
    ) {
      const strippedPrepared = prepared.map(({ overtime_days: _ot, overtime_approved_by: _ap, ...rest }) => rest)
      const fallbackInsert = await supabase
        .from('crew_assignments')
        .insert(strippedPrepared)
        .select('id')
      insertedRows = fallbackInsert.data as Array<{ id: string }> | null
      insertError = fallbackInsert.error
    } else {
      insertedRows = initialInsert.data as Array<{ id: string }> | null
      insertError = initialInsert.error
    }

    if (insertError) {
      if (insertError.code !== '23505') throw new Error(`Crew assignment was not saved: ${insertError.message}`)
      const clientUuids = prepared.map((r) => r.client_uuid)
      let existingRows: unknown[] | null = null
      let readError: { message: string } | null = null

      const initialRead = await supabase
        .from('crew_assignments_v')
        .select('id, client_uuid, booking_id, crew_id, role_on_shoot, call_time, wrap_time, daily_rate, days, overtime_days, overtime_approved_by, notes')
        .in('client_uuid', clientUuids)

      if (initialRead.error && (initialRead.error.code === '42703' || initialRead.error.message.includes('overtime_days'))) {
        const fallbackRead = await supabase
          .from('crew_assignments_v')
          .select('id, client_uuid, booking_id, crew_id, role_on_shoot, call_time, wrap_time, daily_rate, days, notes')
          .in('client_uuid', clientUuids)
        existingRows = fallbackRead.data
        readError = fallbackRead.error
      } else {
        existingRows = initialRead.data
        readError = initialRead.error
      }

      if (readError || !existingRows || existingRows.length !== prepared.length) {
        throw new Error('Could not confirm the saved assignment. Retry with the same details.')
      }

      const existingMap = new Map((existingRows as Array<{ client_uuid: string; id: string; booking_id: string; crew_id: string; role_on_shoot: string; call_time: string | null; wrap_time: string | null; daily_rate: number | string | null; days: number; overtime_days?: number | null; overtime_approved_by?: string | null; notes: string | null }>).map((e) => [e.client_uuid, e]))
      for (const row of prepared) {
        const existing = existingMap.get(row.client_uuid)
        if (!existing?.id || existing.booking_id !== row.booking_id || existing.crew_id !== row.crew_id) {
          throw new Error('Could not confirm the saved assignment. Retry with the same details.')
        }
        if (
          existing.role_on_shoot !== row.role_on_shoot ||
          Date.parse(existing.call_time ?? '') !== Date.parse(row.call_time) ||
          Date.parse(existing.wrap_time ?? '') !== Date.parse(row.wrap_time) ||
          Number(existing.daily_rate) !== row.daily_rate ||
          existing.days !== row.days ||
          Number(existing.overtime_days ?? 0) !== (row.overtime_days ?? 0) ||
          (existing.overtime_approved_by ?? null) !== (row.overtime_approved_by ?? null) ||
          existing.notes !== row.notes
        ) {
          throw new Error('This request already saved different assignment details. Reload the booking before adding another assignment.')
        }
      }
      assignmentIds = prepared.map((r) => existingMap.get(r.client_uuid)!.id)
    } else {
      if (!insertedRows || insertedRows.length !== prepared.length) {
        throw new Error('Could not confirm the saved assignment. Retry with the same details.')
      }
      assignmentIds = (insertedRows as Array<{ id: string }>).map((d) => d.id)
    }
    return { result: { success: true, count: assignmentIds.length, assignmentIds }, events: [{
      type: EVENT_TYPES.CREW_ASSIGNED,
      payload: { bookingId: booking.id, bookingNo: booking.booking_no, crewIds: prepared.map((r) => r.crew_id), crewCount: prepared.length, role: input.role, days, overtimeDays, billableDays, timestamp: new Date().toISOString(), userId: ctx.userId },
    }] }
  },
}
export const bookCrew = createAction<BookCrewInput, BookCrewResult>(bookCrewConfig)
