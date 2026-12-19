/**
 * bug-review #12 — a short network drop must not dead-letter offline work.
 *
 * Before the fix every replay error, including "TypeError: Failed to fetch"
 * with status 0 and a 5xx, counted toward MAX_RETRIES (5), so about two
 * minutes of flaky data on a 25-second sync interval marked the work failed
 * for good, and nothing could move it back. Permanent refusals (4xx, Postgres
 * constraint / permission errors) must still dead-letter.
 */
import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const api = vi.hoisted(() => ({
  actor: 'operator-a',
  environment: 'https://project-a.supabase.co',
  /** What every request answers with; `throws` makes the client reject. */
  reply: { error: null as { code?: string; message: string } | null, status: 200, throws: null as Error | null },
  updateRow: { id: 'client-1' } as { id: string } | null,
  calls: 0,
}))
vi.mock('../supabase', () => ({ supabase: { from: vi.fn() } }))
vi.mock('../monitoring', () => ({ captureError: vi.fn() }))
vi.mock('../offlineIdentity', async importOriginal => {
  const original = await importOriginal<typeof import('../offlineIdentity')>()
  const answer = async (data: unknown) => {
    api.calls++
    if (api.reply.throws) throw api.reply.throws
    return api.reply.error ? { data: null, error: api.reply.error, status: api.reply.status } : { data, error: null, status: 200 }
  }
  return {
    ownsOfflineWork: original.ownsOfflineWork,
    getOfflineQueueIdentity: async () => ({ actorId: api.actor, environment: api.environment }),
    getOfflineSession: async () => {
      const client = {
        from: () => ({
          select: () => ({ eq: () => ({ maybeSingle: () => answer({ updated_at: '2020-01-01T00:00:00.000Z', name: 'Original' }) }) }),
          update: () => {
            const query = { eq: () => query, select: () => ({ maybeSingle: () => answer(api.updateRow) }) }
            return query
          },
          insert: () => ({ select: () => ({ maybeSingle: () => answer({ id: 'row-1' }) }) }),
        }),
      } as unknown as SupabaseClient
      return { actorId: api.actor, environment: api.environment, client }
    },
  }
})

import {
  db, drainQueue, ensureMutationQueued, getRetryableFailedMutations, retryFailedMutations,
} from '../offlineQueue'

beforeEach(async () => {
  vi.stubGlobal('window', { addEventListener: vi.fn() })
  vi.stubGlobal('navigator', { onLine: true, locks: { request: vi.fn(async (_n, _o, run) => run({ name: 'babin-offline-replay' })) } })
  await db.mutations.clear(); await db.conflicts.clear(); await db.heldMutations.clear()
  Object.assign(api, {
    actor: 'operator-a', environment: 'https://project-a.supabase.co',
    reply: { error: null, status: 200, throws: null }, updateRow: { id: 'client-1' }, calls: 0,
  })
})
afterAll(async () => { await db.delete(); vi.unstubAllGlobals() })

async function queueUpdate(key = 'action-1') {
  await ensureMutationQueued('clients', 'update', { id: 'client-1', name: 'Revised' }, key)
  return (await db.mutations.toArray()).find(m => m.clientUuid === key)!
}

/** Drains `times` times, skipping the backoff wait between attempts. */
async function drainRepeatedly(times: number) {
  for (let i = 0; i < times; i++) {
    await db.mutations.toCollection().modify(m => { delete m.nextRetryAt })
    await drainQueue()
  }
}

describe('bug-review #12 — transient failures never use up the retry budget', () => {
  it.each([
    ['status 0 fetch failure', { error: { code: '', message: 'TypeError: Failed to fetch' }, status: 0, throws: null }],
    ['Safari "Load failed"', { error: { code: '', message: 'TypeError: Load failed' }, status: 0, throws: null }],
    ['server 503', { error: { code: '', message: 'Service Unavailable' }, status: 503, throws: null }],
    ['a rejected fetch', { error: null, status: 0, throws: new TypeError('Failed to fetch') }],
  ])('keeps work pending through ten %s replays', async (_label, reply) => {
    const work = await queueUpdate()
    api.reply = reply
    await drainRepeatedly(10)
    const after = await db.mutations.get(work.id!)
    expect(api.calls).toBeGreaterThanOrEqual(10)
    expect(after).toMatchObject({ status: 'pending', transientFailures: 10, payload: { name: 'Revised' } })
    expect(after?.retryCount ?? 0).toBe(0)
    expect(after?.nextRetryAt).toBeDefined()

    // Connection back: the same work replays and is confirmed.
    api.reply = { error: null, status: 200, throws: null }
    await drainRepeatedly(1)
    expect(await db.mutations.count()).toBe(0)
  })

  it('still dead-letters a permanent refusal after MAX_RETRIES', async () => {
    const work = await queueUpdate()
    api.reply = { error: { code: '42501', message: 'permission denied for table clients' }, status: 403, throws: null }
    await drainRepeatedly(5)
    expect(await db.mutations.get(work.id!)).toMatchObject({ status: 'failed', retryCount: 5 })
  })
})

describe('bug-review #12 — failed work can be sent again', () => {
  it('moves the operator\'s failed rows back to pending with a fresh budget and replays them', async () => {
    const work = await queueUpdate()
    api.reply = { error: { code: '42501', message: 'permission denied' }, status: 403, throws: null }
    await drainRepeatedly(5)
    expect((await getRetryableFailedMutations()).map(m => m.id)).toEqual([work.id])

    expect(await retryFailedMutations()).toBe(1)
    expect(await db.mutations.get(work.id!)).toMatchObject({ status: 'pending', retryCount: 0 })
    expect((await db.mutations.get(work.id!))?.error).toBeUndefined()

    api.reply = { error: null, status: 200, throws: null }
    await drainQueue()
    expect(await db.mutations.count()).toBe(0)
  })

  it('leaves held conflicts, deletes and another operator\'s work alone', async () => {
    const own = await queueUpdate('own')
    const conflicted = await queueUpdate('conflicted')
    await db.mutations.update(own.id!, { status: 'failed', retryCount: 5 })
    await db.mutations.update(conflicted.id!, { status: 'failed', retryCount: 5 })
    await db.conflicts.add({
      mutationId: conflicted.id!, clientUuid: 'conflicted', table: 'clients', recordId: 'client-1',
      localChanges: { name: 'Revised' }, remoteState: { name: 'Server' }, detectedAt: new Date().toISOString(), status: 'unresolved',
    })
    const deleteId = await db.mutations.add({
      actorId: 'operator-a', environment: api.environment, clientUuid: 'del', table: 'clients', action: 'delete',
      payload: { id: 'client-1' }, timestamp: new Date().toISOString(), status: 'failed', retryCount: 5,
    })
    const foreignId = await db.mutations.add({
      actorId: 'operator-b', environment: api.environment, clientUuid: 'foreign', table: 'clients', action: 'update',
      payload: { id: 'client-1', name: 'B' }, timestamp: new Date().toISOString(), status: 'failed', retryCount: 5,
    })

    expect(await retryFailedMutations()).toBe(1)
    expect((await db.mutations.get(own.id!))?.status).toBe('pending')
    expect((await db.mutations.get(conflicted.id!))?.status).toBe('failed')
    expect((await db.mutations.get(deleteId))?.status).toBe('failed')
    expect((await db.mutations.get(foreignId))?.status).toBe('failed')
  })
})
