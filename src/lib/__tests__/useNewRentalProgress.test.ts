import { beforeEach, describe, expect, it, vi } from 'vitest'

let currentState: unknown
vi.mock('react', () => ({
  useState: (init: unknown) => {
    currentState = typeof init === 'function' ? (init as () => unknown)() : init
    const setState = (updater: unknown) => {
      currentState = typeof updater === 'function' ? (updater as (prev: unknown) => unknown)(currentState) : updater
    }
    return [currentState, setState]
  },
  useRef: (init: unknown) => ({ current: init }),
  useCallback: (fn: unknown) => fn,
}))

import { useNewRentalProgress } from '../useNewRentalProgress'

describe('useNewRentalProgress', () => {
  beforeEach(() => {
    currentState = undefined
  })

  it('initializes sections as unvisited and incomplete, and toggles completion', () => {
    const onChange = vi.fn()
    const { progress, sectionRefs, handleToggle } = useNewRentalProgress(
      ['Client', 'Dates', 'Equipment'],
      onChange,
    )

    expect(progress).toEqual([
      { id: 'section-0', title: 'Client', visited: false, completed: false },
      { id: 'section-1', title: 'Dates', visited: false, completed: false },
      { id: 'section-2', title: 'Equipment', visited: false, completed: false },
    ])
    expect(sectionRefs.current).toBeInstanceOf(Map)

    handleToggle(1)
    expect(onChange).toHaveBeenCalledWith([
      { id: 'section-0', title: 'Client', visited: false, completed: false },
      { id: 'section-1', title: 'Dates', visited: true, completed: true },
      { id: 'section-2', title: 'Equipment', visited: false, completed: false },
    ])

    handleToggle(1)
    expect(onChange).toHaveBeenLastCalledWith([
      { id: 'section-0', title: 'Client', visited: false, completed: false },
      { id: 'section-1', title: 'Dates', visited: true, completed: false },
      { id: 'section-2', title: 'Equipment', visited: false, completed: false },
    ])
  })
})
