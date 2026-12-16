import { describe, expect, it } from 'vitest'
import { matchesSettingsSearch } from './settingsSearch'

const shared = [{ title: 'Business identity', fields: [{ label: 'Organisation name' }, { label: 'VAT number' }] }]
const money = [{ title: 'Financial policies', fields: [{ label: 'VAT rate' }, { label: 'Payment terms' }] }]

describe('settings search metadata', () => {
  it('matches labels and section-qualified multiword queries', () => {
    expect(matchesSettingsSearch('  VAT RATE ', ['Business'], [...shared, ...money])).toBe(true)
    expect(matchesSettingsSearch('financial payment', ['Business'], [...shared, ...money])).toBe(true)
    expect(matchesSettingsSearch('name', ['Business'], shared)).toBe(true)
  })
  it('never indexes an omitted financial section', () => {
    expect(matchesSettingsSearch('VAT rate', ['Business'], shared)).toBe(false)
    expect(matchesSettingsSearch('payment terms', ['Business'], shared)).toBe(false)
  })
  it('does not index destination or custom controls or values', () => {
    const fields = [{ label: 'Restricted route', dest: { kind: 'route' } }, { label: 'Custom security', custom: true }, { label: 'Timezone', value: 'secret-value' }]
    expect(matchesSettingsSearch('restricted route', [], [{ title: 'System', fields }])).toBe(false)
    expect(matchesSettingsSearch('custom security', [], [{ title: 'System', fields }])).toBe(false)
    expect(matchesSettingsSearch('secret-value', [], [{ title: 'System', fields }])).toBe(false)
  })
  it('preserves empty and ordinary tab searches', () => {
    expect(matchesSettingsSearch(' ', ['System'], [])).toBe(true)
    expect(matchesSettingsSearch('SYSTEM', ['System'], [])).toBe(true)
    expect(matchesSettingsSearch('nothing', ['System'], [])).toBe(false)
  })
})
