import { describe, it, expect, vi, beforeEach } from 'vitest'

const orCalls: string[] = []
const inCalls: string[] = []

function makeChain(table: string) {
  const chain: Record<string, unknown> = {
    select: vi.fn().mockImplementation(() => chain),
    order: vi.fn().mockImplementation(() => chain),
    eq: vi.fn().mockImplementation(() => chain),
    is: vi.fn().mockImplementation(() => chain),
    in: vi.fn().mockImplementation((col: string, vals: unknown[]) => {
      inCalls.push(`${table}:${col}:${JSON.stringify(vals)}`)
      return chain
    }),
    ilike: vi.fn().mockImplementation(() => chain),
    limit: vi.fn().mockResolvedValue({ data: [], error: null, count: 0 }),
    or: vi.fn().mockImplementation((expr: string) => {
      orCalls.push(`${table}:${expr}`)
      return chain
    }),
    then: (resolve: (v: unknown) => void) => resolve({ data: [], error: null, count: 0 }),
  }
  return chain
}

vi.mock('../../supabase', () => ({
  IS_MOCK: false,
  supabase: {
    from: vi.fn((table: string) => makeChain(table)),
  },
}))

vi.mock('../bookings', () => ({
  listBookings: vi.fn(async () => ({ rows: [], total: 0 })),
}))

vi.mock('../clients', () => ({
  listClientRecords: vi.fn(async () => []),
}))

vi.mock('../inventory', () => ({
  listInventory: vi.fn(async () => ({ rows: [], total: 0 })),
}))

vi.mock('../finance', () => ({
  listInvoices: vi.fn(async () => ({ rows: [], total: 0 })),
}))

import { listDocuments } from '../documents'
import { listCases } from '../cases'
import { searchEntityLookup } from '../entityLookup'
import { searchItemForAvailability } from '../productAvailability'
import { searchRecords } from '../globalSearch'

const INJECTION_PAYLOAD = 'foo,id.neq.00000000-0000-0000-0000-000000000000'
const SPECIAL_CHARS_PAYLOAD = 'cam(1),*:"test"\\bar\u0000baz'
const DELIMITERS_ONLY_PAYLOAD = '(),.*:"\'\\\u0000\u001f'

describe('PostgREST .or() filter injection sanitization regressions', () => {
  beforeEach(() => {
    orCalls.length = 0
    inCalls.length = 0
  })

  it('listDocuments strips PostgREST delimiters from search terms', async () => {
    await listDocuments({ search: INJECTION_PAYLOAD })
    expect(orCalls.length).toBeGreaterThan(0)
    for (const call of orCalls) {
      expect(call).not.toContain(',id.neq.')
      expect(call).not.toContain('id.neq')
    }
  })

  it('listCases strips PostgREST delimiters from search terms', async () => {
    await listCases({ search: INJECTION_PAYLOAD })
    expect(orCalls.length).toBeGreaterThan(0)
    for (const call of orCalls) {
      expect(call).not.toContain(',id.neq.')
      expect(call).not.toContain('id.neq')
    }
  })

  it('searchEntityLookup strips PostgREST delimiters across units, bookings, and clients', async () => {
    await searchEntityLookup(INJECTION_PAYLOAD, 'all', 5)
    expect(orCalls.length).toBe(3)
    for (const call of orCalls) {
      expect(call).not.toContain(',id.neq.')
      expect(call).not.toContain('id.neq')
    }
  })

  it('searchItemForAvailability strips PostgREST delimiters from scan queries', async () => {
    await searchItemForAvailability(INJECTION_PAYLOAD)
    expect(orCalls.length).toBeGreaterThan(0)
    for (const call of orCalls) {
      expect(call).not.toContain(',id.neq.')
      expect(call).not.toContain('id.neq')
    }
  })

  it('searchRecords (globalSearch) strips PostgREST delimiters from .or() lookups', async () => {
    await searchRecords({ role: 'Owner', term: INJECTION_PAYLOAD, limit: 5 })
    expect(orCalls.length).toBeGreaterThan(0)
    for (const call of orCalls) {
      expect(call).not.toContain(',id.neq.')
      expect(call).not.toContain('id.neq')
    }
  })

  it('strips special characters and control/NUL bytes cleanly', async () => {
    await listDocuments({ search: SPECIAL_CHARS_PAYLOAD })
    await listCases({ search: SPECIAL_CHARS_PAYLOAD })
    await searchItemForAvailability(SPECIAL_CHARS_PAYLOAD)
    expect(orCalls.length).toBe(3)
    for (const call of orCalls) {
      expect(call).not.toContain('(')
      expect(call).not.toContain(')')
      expect(call).not.toContain('"')
      expect(call).not.toContain('\\')
      expect(call).not.toContain('\u0000')
    }
  })

  it('skips .or() queries completely when input contains only delimiters or control chars', async () => {
    await listDocuments({ search: DELIMITERS_ONLY_PAYLOAD })
    await listCases({ search: DELIMITERS_ONLY_PAYLOAD })
    await searchEntityLookup(DELIMITERS_ONLY_PAYLOAD, 'all', 5)
    await searchItemForAvailability(DELIMITERS_ONLY_PAYLOAD)
    expect(orCalls).toHaveLength(0)
  })

  it('preserves normal search terms and valid UUID searches', async () => {
    await listDocuments({ search: 'DOC-2026-0001' })
    await listCases({ search: 'Sony FX3' })
    await searchItemForAvailability('FX3-01')
    expect(orCalls.some((c) => c.includes('DOC-2026-0001'))).toBe(true)
    expect(orCalls.some((c) => c.includes('Sony FX3'))).toBe(true)
    expect(orCalls.some((c) => c.includes('FX3-01'))).toBe(true)
  })
})
