import { describe, expect, it } from 'vitest'
import { rentalColumnWidth, rentalTableMinWidth, RENTAL_ACTION_WIDTH, RENTAL_SELECTION_WIDTH } from './rentalTableLayout'

describe('rental table geometry', () => {
  const core = ['Booking ID', 'Created Date', 'Client / Project', 'Project Type', 'Status']
  it('reserves accessible selection and row action budgets', () => {
    expect(RENTAL_ACTION_WIDTH).toBe(184)
    expect(RENTAL_SELECTION_WIDTH).toBe(60)
    expect(rentalTableMinWidth(core)).toBe(886)
  })
  it('gives spare width to client identity', () => {
    expect(rentalColumnWidth('Client / Project')).toBeUndefined()
    expect(rentalColumnWidth('Pickup')).toBe(156)
  })
  it('reclaims optional column widths', () => {
    const full = [...core, 'Items', 'Pickup', 'Return', 'Total Amount']
    expect(rentalTableMinWidth(full)).toBe(1390)
    expect(rentalTableMinWidth(full.filter(c => c !== 'Total Amount'))).toBe(1270)
    expect(rentalTableMinWidth(full.filter(c => c !== 'Items' && c !== 'Return'))).toBe(1162)
  })
  it('bounds future columns', () => {
    expect(rentalColumnWidth('Future column')).toBe(100)
    expect(rentalTableMinWidth([...core, 'Future column'])).toBe(986)
  })
})
