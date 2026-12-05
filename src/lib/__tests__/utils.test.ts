import { describe, expect, it } from 'vitest'
import { cn } from '../utils'

describe('cn (lib/utils)', () => {
  it('combines classes via clsx', () => {
    expect(cn('px-2', ['py-1', { hidden: false, block: true }], undefined)).toBe('px-2 py-1 block')
  })
})
