/**
 * # Booking limits — CFG-04
 *
 * The owner's limits on how long and how far ahead a booking may be
 * (Settings › Operations rules). The DATABASE enforces them (migration 0295:
 * `booking_rules_problem()` and the triggers on `booking_requests` and
 * `bookings`). This file is the same rule in TypeScript so a staff screen can
 * refuse early with the same words, before anything is sent. It decides
 * nothing the server does not also decide.
 *
 * Every default is "off": 1 minimum day (Law 9 already requires one), 0 for the
 * maximum, the notice and the advance window.
 *
 * Not to be confused with `bookingRules.ts`, the device-only "Allow
 * overbooking" valve.
 */
import { getSetting } from './settingsStore'

export interface BookingLimits {
  minRentalDays: number
  maxRentalDays: number
  minNoticeHours: number
  maxAdvanceDays: number
  scope: 'Online requests only' | 'Online requests and staff bookings'
}

export interface BookingLimitProblem {
  code: 'min_days' | 'max_days' | 'min_notice' | 'max_advance'
  message: string
}

const whole = (v: unknown, fallback: number): number => {
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : fallback
}

/** The current limits from Settings. */
export function readBookingLimits(): BookingLimits {
  return {
    minRentalDays: Math.max(1, whole(getSetting('bookingMinRentalDays'), 1)),
    maxRentalDays: whole(getSetting('bookingMaxRentalDays'), 0),
    minNoticeHours: whole(getSetting('bookingMinNoticeHours'), 0),
    maxAdvanceDays: whole(getSetting('bookingMaxAdvanceDays'), 0),
    scope:
      getSetting('bookingRulesScope') === 'Online requests and staff bookings'
        ? 'Online requests and staff bookings'
        : 'Online requests only',
  }
}

/** Whether the limits apply to bookings staff create (not only online requests). */
export function bookingLimitsApplyToStaff(limits: BookingLimits = readBookingLimits()): boolean {
  return limits.scope === 'Online requests and staff bookings'
}

/**
 * The first limit a booking breaks, or null. Same order and words as the SQL.
 * `checkNotice` is false for staff bookings (0295: notice applies to online
 * requests only).
 */
export function bookingLimitProblem(
  rentalDays: number | null,
  pickupMs: number | null,
  nowMs: number,
  checkNotice: boolean,
  limits: BookingLimits = readBookingLimits(),
): BookingLimitProblem | null {
  if (rentalDays !== null && limits.minRentalDays > 1 && rentalDays < limits.minRentalDays) {
    return { code: 'min_days', message: `Bookings must be at least ${limits.minRentalDays} rental days.` }
  }
  if (rentalDays !== null && limits.maxRentalDays > 0 && rentalDays > limits.maxRentalDays) {
    return { code: 'max_days', message: `Bookings can be at most ${limits.maxRentalDays} rental days.` }
  }
  if (checkNotice && pickupMs !== null && limits.minNoticeHours > 0 && pickupMs < nowMs + limits.minNoticeHours * 3_600_000) {
    return { code: 'min_notice', message: `Pickup must be at least ${limits.minNoticeHours} hours from now.` }
  }
  if (pickupMs !== null && limits.maxAdvanceDays > 0 && pickupMs > nowMs + limits.maxAdvanceDays * 86_400_000) {
    return { code: 'max_advance', message: `Bookings can start at most ${limits.maxAdvanceDays} days ahead.` }
  }
  return null
}
