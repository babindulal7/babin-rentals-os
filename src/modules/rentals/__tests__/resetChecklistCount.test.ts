import { describe, expect, it } from 'vitest'
import { rowChecklistComplete, rowTickCount } from '../resetChecklistCount'

const ROW = [
  'Clean exterior body',
  'Check accessories',
  'Put in case and close',
  'Reset configuration — settings, storage, presets to house defaults',
] as const
const EXTRA = ['Clean sensor', 'Clean lens', 'Clean mount'] as const

describe('reset row checklist (RC-17)', () => {
  it('a unit with its reset task unticked is not complete, even at the row total', () => {
    const ticks = [...EXTRA, ROW[0]]
    expect(ticks.length).toBe(ROW.length)
    expect(rowChecklistComplete(ticks, ROW)).toBe(false)
  })

  it('every row task, reset included, is required', () => {
    expect(rowChecklistComplete([ROW[0], ROW[1], ROW[2], ...EXTRA], ROW)).toBe(false)
    expect(rowChecklistComplete([...ROW, EXTRA[0]], ROW)).toBe(true)
  })

  it('counts only row tasks for the progress figure', () => {
    expect(rowTickCount([...EXTRA, ROW[0], ROW[1]], ROW)).toBe(2)
    expect(rowTickCount([...EXTRA, ...ROW], ROW)).toBe(ROW.length)
    expect(rowTickCount([], ROW)).toBe(0)
  })
})
