import { describe, it, expect } from 'vitest'
import { SYSTEM_SUMMARY } from '../settings'
import { APP_VERSION } from '../nav'

/**
 * RC-17 F-RC17-24: Settings > System Summary must not show fixed figures as live facts.
 * No reader backs these rows yet, so each one states that it is not measured.
 */
const UNMEASURED_LABELS = [
  'Database',
  'Storage used',
  'Backup status',
  'Last backup',
  'Next scheduled backup',
  'Environment',
]

function rowFor(label: string) {
  return SYSTEM_SUMMARY.find((row) => row.label === label)
}

describe('System Summary does not present unmeasured figures as live facts', () => {
  it('marks the six fixed system rows as Not measured', () => {
    for (const label of UNMEASURED_LABELS) {
      expect(rowFor(label), label).toEqual({ label, value: 'Not measured', tone: 'default' })
    }
  })

  it('keeps the System version row sourced from APP_VERSION and the Not tracked yet row', () => {
    expect(rowFor('System version')?.value).toBe(APP_VERSION.split(' ').pop())
    expect(rowFor('Active sessions')?.value).toBe('Not tracked yet')
  })
})
