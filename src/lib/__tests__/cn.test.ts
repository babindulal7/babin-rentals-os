import { describe, expect, it } from 'vitest'
import { cn } from '../cn'

describe('cn (lib/cn)', () => {
  it('joins string and number class names', () => {
    expect(cn('btn', 'btn-primary', 2)).toBe('btn btn-primary 2')
  })

  it('ignores falsy values', () => {
    expect(cn('a', false, null, undefined, '', 0, 'b')).toBe('a b')
  })

  it('flattens nested arrays', () => {
    expect(cn(['a', ['b', null]], 'c')).toBe('a b c')
  })

  it('includes object keys whose values are truthy', () => {
    expect(cn('base', { active: true, disabled: false, empty: null, missing: undefined })).toBe('base active')
  })
})
