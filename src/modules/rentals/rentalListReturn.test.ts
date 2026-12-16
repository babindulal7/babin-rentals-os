import { describe, expect, it } from 'vitest'
import { readRentalList, rememberRentalList, rentalReturnKey } from './rentalListReturn'

describe('rental list return snapshots', () => {
  const example = { path: '/rentals?quick=Overdue&page=2&per=20', view: 'Timeline' as const, hiddenColumns: ['Items'], scrollTop: 620, scrollLeft: 120 }
  it('preserves the original list path, presentation and scroll', () => {
    rememberRentalList('owner:a', 'entry1', example)
    expect(readRentalList('owner:a', 'entry1')).toEqual(example)
    expect(readRentalList('owner:a', 'entry2')).toBeUndefined()
  })
  it('does not read a different user or role', () => {
    rememberRentalList('owner:a', 'entry1', example)
    expect(readRentalList('warehouse:a', 'entry1')).toBeUndefined()
    expect(readRentalList('owner:b', 'entry1')).toBeUndefined()
    expect(readRentalList('', 'entry1')).toBeUndefined()
  })
  it('rejects invalid routes and state markers', () => {
    rememberRentalList('owner:a', 'external', { ...example, path: '//outside.example' })
    rememberRentalList('owner:a', 'detail', { ...example, path: '/rentals/123' })
    expect(readRentalList('owner:a', 'external')).toBeUndefined()
    expect(readRentalList('owner:a', 'detail')).toBeUndefined()
    expect(rentalReturnKey({ rentalListReturnKey: 123 })).toBeUndefined()
    expect(rentalReturnKey(null)).toBeUndefined()
    expect(rentalReturnKey({ rentalListReturnKey: 'entry1' })).toBe('entry1')
  })
  it('bounds the memory and copies column selections', () => {
    const cols = ['Items']
    rememberRentalList('owner:c', 'old', { ...example, hiddenColumns: cols })
    cols.push('Return')
    expect(readRentalList('owner:c', 'old')?.hiddenColumns).toEqual(['Items'])
    for (let i = 0; i < 20; i++) rememberRentalList('owner:c', String(i), example)
    expect(readRentalList('owner:c', 'old')).toBeUndefined()
    expect(readRentalList('owner:c', '19')).toEqual(example)
  })
})
