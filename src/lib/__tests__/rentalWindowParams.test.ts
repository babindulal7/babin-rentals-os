import { describe, it, expect, vi } from 'vitest'

const { setParamsMock, search } = vi.hoisted(() => ({
  setParamsMock: vi.fn(),
  search: { value: 'from=2026-11-10&to=2026-11-10' },
}))

vi.mock('react', () => ({
  useMemo: <T,>(fn: () => T) => fn(),
}))

vi.mock('react-router-dom', () => ({
  useSearchParams: () => [new URLSearchParams(search.value), setParamsMock],
}))

import { dayValue, startOfDayUtc, addDaysUtc, useRentalWindowParams } from '../rentalWindowParams'
import { windowsOverlap } from '../availability'

describe('rentalWindowParams', () => {
  it('formats and advances UTC day strings', () => {
    expect(dayValue('2026-11-10T00:00:00.000Z')).toBe('2026-11-10')
    expect(startOfDayUtc('2026-11-10')).toBe('2026-11-10T00:00:00.000Z')
    expect(addDaysUtc('2026-11-10T00:00:00.000Z', 3)).toBe('2026-11-13T00:00:00.000Z')
  })

  it('enforces a minimum 1-day half-open window when URL to <= from and updates search params', () => {
    const onChange = vi.fn()
    const res = useRentalWindowParams(onChange)

    // Operational days (06:00 Kathmandu by default), not UTC midnight (bug-review #22).
    expect(res.window).toEqual({
      fromAd: '2026-11-10T06:00:00.000+05:45',
      toAd: '2026-11-11T06:00:00.000+05:45',
    })
    expect(res.search).toBe('?from=2026-11-10&to=2026-11-11')

    res.setWindow('to', '2026-11-14')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(setParamsMock).toHaveBeenCalledTimes(1)
  })

  it('a booking returning at the 06:00 day start does not block its return day (bug-review #22)', () => {
    search.value = 'from=2026-12-18&to=2026-12-19'
    const { window } = useRentalWindowParams()
    expect(dayValue(window.fromAd)).toBe('2026-12-18')
    expect(dayValue(window.toAd)).toBe('2026-12-19')
    const returnsAtDayStart = { fromAd: '2026-12-17T06:00:00+05:45', toAd: '2026-12-18T06:00:00+05:45' }
    expect(windowsOverlap(window, returnsAtDayStart, 'half-open')).toBe(false)
    const picksUpAtDayStart = { fromAd: '2026-12-18T06:00:00+05:45', toAd: '2026-12-19T06:00:00+05:45' }
    expect(windowsOverlap(window, picksUpAtDayStart, 'half-open')).toBe(true)
  })
})
