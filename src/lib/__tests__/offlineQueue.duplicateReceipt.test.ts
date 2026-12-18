/**
 * bug-review #28 — a replayed insert that already landed was never confirmed.
 * The duplicate receipt compared whole payloads with JSON.stringify, so the
 * server's own spelling (`+00:00` for `Z`, its jsonb key order, numerics) or a
 * Law 6 column grant that refuses the read-back dead-lettered work that was
 * in fact saved. A row that is not the same work must still be preserved.
 */
import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const api = vi.hoisted(() => ({
  stored: null as Record<string, unknown> | null,
  /** Columns this role may not read; selecting any of them refuses the whole read (42501). */
  hidden: [] as string[],
  reads: [] as string[],
}))
vi.mock('../supabase', () => ({ supabase: { from: vi.fn() } }))
vi.mock('../monitoring', () => ({ captureError: vi.fn() }))
vi.mock('../offlineIdentity', async importOriginal => {
  const original = await importOriginal<typeof import('../offlineIdentity')>()
  const client = {
    from: () => ({
      insert: () => ({ select: () => ({ maybeSingle: async () => ({
        data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "scan_events_client_uuid_key"' }, status: 409,
      }) }) }),
      select: (columns: string) => ({ eq: () => ({ maybeSingle: async () => {
        api.reads.push(columns)
        const wanted = columns.split(',')
        if (wanted.some(c => api.hidden.includes(c))) {
          return { data: null, error: { code: '42501', message: 'permission denied for table scan_events' }, status: 403 }
        }
        if (!api.stored) return { data: null, error: null, status: 200 }
        return { data: Object.fromEntries(wanted.map(c => [c, api.stored![c]])), error: null, status: 200 }
      } }) }),
    }),
  } as unknown as SupabaseClient
  return {
    ownsOfflineWork: original.ownsOfflineWork,
    getOfflineQueueIdentity: async () => ({ actorId: 'operator-a', environment: 'e' }),
    getOfflineSession: async () => ({ actorId: 'operator-a', environment: 'e', client }),
  }
})

import { db, drainQueue, enqueueMutation, sameStoredValue } from '../offlineQueue'

const payload = {
  client_uuid: 'scan-1',
  scanned_at: '2026-12-15T06:00:00.000Z',
  meta: { zone: 'A', shelf: 2 },
  qty: 2,
  note: 'lens case',
}

beforeEach(async () => {
  vi.stubGlobal('window', { addEventListener: vi.fn() })
  vi.stubGlobal('navigator', { onLine: true, locks: { request: vi.fn(async (_n, _o, run) => run({ name: 'babin-offline-replay' })) } })
  await db.mutations.clear()
  Object.assign(api, { stored: null, hidden: [], reads: [] })
})
afterAll(async () => { await db.delete(); vi.unstubAllGlobals() })

describe('bug-review #28 — the duplicate receipt compares meaning, not spelling', () => {
  it('confirms the landed row although the server spells timestamps and jsonb its own way', async () => {
    api.stored = {
      id: 'row-1', client_uuid: 'scan-1', scanned_at: '2026-12-15T06:00:00.000000+00:00',
      meta: { shelf: 2, zone: 'A' }, qty: '2', note: 'lens case', created_by: 'operator-a',
    }
    await enqueueMutation('scan_events', 'insert', payload, 'scan-1')
    await drainQueue()
    expect(await db.mutations.count()).toBe(0)
  })

  it('confirms by key and actor when a column grant refuses the payload read-back', async () => {
    api.stored = { id: 'row-1', created_by: 'operator-a', ...payload }
    api.hidden = ['note']
    await enqueueMutation('scan_events', 'insert', payload, 'scan-1')
    await drainQueue()
    expect(api.reads.at(-1)).toBe('id,client_uuid,created_by')
    expect(await db.mutations.count()).toBe(0)
  })

  it('preserves the work when the row under the key was made by someone else', async () => {
    api.stored = { id: 'row-1', created_by: 'operator-b', ...payload }
    api.hidden = ['note']
    await enqueueMutation('scan_events', 'insert', payload, 'scan-1')
    await drainQueue()
    expect(await db.mutations.toArray()).toEqual([expect.objectContaining({ clientUuid: 'scan-1', error: expect.stringContaining('not confirmed') })])
  })

  it('preserves the work when the stored row really differs', async () => {
    api.stored = { id: 'row-1', ...payload, note: 'someone else\'s scan', scanned_at: '2026-12-15T06:00:01+00:00' }
    await enqueueMutation('scan_events', 'insert', payload, 'scan-1')
    await drainQueue()
    expect(await db.mutations.count()).toBe(1)
  })
})

describe('sameStoredValue', () => {
  it.each([
    ['2026-12-15T06:00:00+00:00', '2026-12-15T06:00:00.000Z', true],
    ['2026-12-15 11:45:00+05:45', '2026-12-15T06:00:00Z', true],
    ['2026-12-15T06:00:01+00:00', '2026-12-15T06:00:00Z', false],
    [{ b: 1, a: [1, { y: 2, x: 1 }] }, { a: [1, { x: 1, y: 2 }], b: 1 }, true],
    [{ a: 1 }, { a: 1, b: 2 }, false],
    ['150000', 150000, true],
    ['', 0, false],
    ['Lens', 'lens', false],
    [null, null, true],
    [null, 'x', false],
  ])('%j vs %j → %s', (stored, sent, expected) => {
    expect(sameStoredValue(stored, sent)).toBe(expected)
  })
})
