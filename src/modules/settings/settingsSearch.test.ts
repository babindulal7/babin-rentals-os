import { describe, expect, it } from 'vitest'
import { matchesSettingsSearch, matchesVisibleSettingsSearch } from './settingsSearch'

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


describe('role-scoped settings search metadata', () => {
  const sections = [{ title: 'Controls', fields: [
    { label: 'Language preference', allowed: ['Warehouse', 'Manager', 'Owner'] },
    { label: 'Sensitive numbering', allowed: ['Manager', 'Owner'] },
    { label: 'Owner-only policy', allowed: ['Owner'] },
  ] }]
  const search = (q: string, role: string | undefined, restricted = false) =>
    matchesVisibleSettingsSearch(q, 'System', ['Private summary'], sections, restricted,
      field => role !== undefined && field.allowed.includes(role))
  it('retains only role-visible metadata for Warehouse, Manager and Owner', () => {
    expect(search('language preference', 'Warehouse')).toBe(true)
    expect(search('sensitive numbering', 'Warehouse')).toBe(false)
    expect(search('sensitive numbering', 'Manager')).toBe(true)
    expect(search('owner-only policy', 'Manager')).toBe(false)
    expect(search('owner-only policy', 'Owner')).toBe(true)
    expect(search('owner-only policy', undefined)).toBe(false)
  })
  it('matches only the public tab name when the tab itself is restricted', () => {
    expect(search('system', 'Warehouse', true)).toBe(true)
    expect(search('private summary', 'Warehouse', true)).toBe(false)
    expect(search('language preference', 'Warehouse', true)).toBe(false)
    expect(search('controls', 'Warehouse', true)).toBe(false)
  })
})
