import { describe, it, expect } from 'vitest'
import { captureError, installGlobalErrorHandlers } from '../monitoring'

describe('captureError', () => {
  it('returns void and never throws when DSN is unset', () => {
    expect(() => captureError(new Error('Test error'))).not.toThrow()
    expect(() => captureError('A raw string refusal')).not.toThrow()
    expect(() => captureError(null)).not.toThrow()
    expect(() => captureError(undefined)).not.toThrow()
  })

  it('safely handles circular context objects without throwing', () => {
    const circular: Record<string, unknown> = { key: 'value' }
    circular['self'] = circular

    expect(() => captureError(new Error('Circular test'), circular)).not.toThrow()
  })

  it('safely handles Supabase error objects with code and message', () => {
    const pgrstError = {
      code: '23P01',
      message: 'conflicting key value violates exclusion constraint "inventory_reservations_no_double_booking"',
      details: 'Key (unit_id, rental_window)=(...) overlaps.',
      hint: null,
    }
    expect(() => captureError(pgrstError, { table: 'inventory_reservations' })).not.toThrow()
  })
})

describe('installGlobalErrorHandlers', () => {
  it('never throws and honors no-op policy when DSN is unset', () => {
    expect(() => installGlobalErrorHandlers()).not.toThrow()
    // Repeated call should safely no-op
    expect(() => installGlobalErrorHandlers()).not.toThrow()
  })
})
