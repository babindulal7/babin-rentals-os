/**
 * bug-review #13 — postgrest-js reports a dropped connection as status 0 with
 * a message like "TypeError: Failed to fetch" (Safari: "TypeError: Load
 * failed"). An exact `=== 'Failed to fetch'` check never matched, so writes
 * threw instead of queueing, and a retry minted a new client_uuid.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  ensureMutationQueued: vi.fn(),
  result: { data: null as unknown, error: null as null | { code: string; message: string }, status: 201 },
  sentKeys: [] as string[],
  from: vi.fn(),
}))

vi.mock('../offlineQueue', () => ({ ensureMutationQueued: mocks.ensureMutationQueued }))
vi.mock('../monitoring', () => ({ captureError: vi.fn() }))
vi.mock('../offlineIdentity', () => ({
  getOfflineSession: async () => ({ actorId: 'operator-a', environment: 'project-a' }),
  getOfflineQueueIdentity: async () => ({ actorId: 'operator-a', environment: 'project-a' }),
}))
vi.mock('../supabase', () => ({ IS_MOCK: false, supabase: { from: mocks.from } }))

import { idempotentInsert, safeUpdate } from '../dataAccess'
import { isNetworkFailure, isTransientFailure } from '../networkFailure'

const dropped = (message: string) => ({ data: null, error: { code: '', message }, status: 0 })

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('navigator', { onLine: true })
  mocks.sentKeys = []
  mocks.result = { data: null, error: null, status: 201 }
  mocks.ensureMutationQueued.mockResolvedValue('added')
  mocks.from.mockImplementation(() => ({
    insert: (row: { client_uuid: string }) => { mocks.sentKeys.push(row.client_uuid); return Promise.resolve(mocks.result) },
    update: () => ({ eq: () => Promise.resolve(mocks.result) }),
  }))
})

describe('network failure classification (bug-review #13)', () => {
  it.each(['TypeError: Failed to fetch', 'TypeError: Load failed', 'TypeError: NetworkError when attempting to fetch resource.'])(
    'queues an insert when the request failed with %s',
    async (message) => {
      mocks.result = dropped(message)
      const res = await idempotentInsert('clients', { name: 'Example' } as never, { returnRow: false })
      expect(res).toMatchObject({ queued: true, error: null })
      // The queued row carries the very key the failed request sent.
      expect(mocks.ensureMutationQueued).toHaveBeenCalledWith('clients', 'insert', expect.any(Object), mocks.sentKeys[0], expect.any(Object))
    },
  )

  it('queues an update on status 0 even with an unfamiliar message', async () => {
    mocks.result = { data: null, error: { code: '', message: 'FetchError: something odd' }, status: 0 }
    expect(await safeUpdate('clients', 'c-1', { name: 'X' } as never, 'act-1', { returnRow: false })).toMatchObject({ queued: true })
  })

  it('a permanent error still throws and is not queued', async () => {
    mocks.result = { data: null, error: { code: '42501', message: 'permission denied' }, status: 403 }
    await expect(idempotentInsert('clients', { name: 'Example' } as never, { returnRow: false })).rejects.toThrow('permission denied')
    expect(mocks.ensureMutationQueued).not.toHaveBeenCalled()
  })

  it('reuses one client_uuid when an unconfirmed custody insert is retried', async () => {
    mocks.result = dropped('TypeError: Failed to fetch')
    const payload = { booking_id: 'b-1', note: 'same action' }
    await expect(idempotentInsert('booking_notes' as never, payload as never, { returnRow: false, queueOnFailure: false })).rejects.toThrow(/could not be confirmed/)
    mocks.result = { data: null, error: null, status: 201 }
    await idempotentInsert('booking_notes' as never, payload as never, { returnRow: false, queueOnFailure: false })
    expect(mocks.sentKeys).toHaveLength(2)
    expect(mocks.sentKeys[1]).toBe(mocks.sentKeys[0])
    // Once the outcome is known, the next identical insert is a new action.
    await idempotentInsert('booking_notes' as never, payload as never, { returnRow: false, queueOnFailure: false })
    expect(mocks.sentKeys[2]).not.toBe(mocks.sentKeys[0])
  })

  it('classifies transient vs permanent failures', () => {
    expect(isNetworkFailure({ message: 'TypeError: Load failed' })).toBe(true)
    expect(isNetworkFailure({ message: 'x' }, 0)).toBe(true)
    expect(isNetworkFailure({ code: '23505', message: 'duplicate key' }, 409)).toBe(false)
    expect(isTransientFailure({ message: 'upstream' }, 503)).toBe(true)
    expect(isTransientFailure({ code: '23514', message: 'check violation' }, 400)).toBe(false)
  })
})
