/**
 * bug-review #27 — a second offline edit of the same record showed a false
 * conflict. Replaying edit 1 bumps the row's `updated_at` past edit 2's queue
 * time, so edit 2 looked stale, and "Keep server" threw away the operator's own
 * change. A real conflict (someone else's later edit) must still be held.
 */
import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const server = vi.hoisted(() => ({
  row: {} as Record<string, unknown>,
  clock: 0,
}))
vi.mock('../supabase', () => ({ supabase: { from: vi.fn() } }))
vi.mock('../monitoring', () => ({ captureError: vi.fn() }))
vi.mock('../offlineIdentity', async importOriginal => {
  const original = await importOriginal<typeof import('../offlineIdentity')>()
  const client = {
    from: () => ({
      select: (columns: string) => ({ eq: () => ({ maybeSingle: async () => {
        const out: Record<string, unknown> = {}
        for (const column of columns.split(',')) out[column] = server.row[column]
        return { data: out, error: null, status: 200 }
      } }) }),
      update: (patch: Record<string, unknown>) => ({ eq: () => ({ eq: (_column: string, revision: string) => ({ select: () => ({ maybeSingle: async () => {
        if (revision !== server.row['updated_at']) return { data: null, error: null, status: 200 }
        server.clock += 1000
        server.row = { ...server.row, ...patch, updated_at: new Date(server.clock).toISOString() }
        return { data: { id: 'b1', updated_at: server.row['updated_at'] }, error: null, status: 200 }
      } }) }) }) }),
    }),
  } as unknown as SupabaseClient
  return {
    ownsOfflineWork: original.ownsOfflineWork,
    getOfflineQueueIdentity: async () => ({ actorId: 'a', environment: 'e' }),
    getOfflineSession: async () => ({ actorId: 'a', environment: 'e', client }),
  }
})

import { db, drainQueue } from '../offlineQueue'

/** Someone else edits the row on the server at `at`. */
function otherUserEdits(at: string, patch: Record<string, unknown>) {
  server.clock = Date.parse(at)
  server.row = { ...server.row, ...patch, updated_at: at }
}

async function queue(key: string, at: string, payload: Record<string, unknown>) {
  await db.mutations.add({ actorId: 'a', environment: 'e', clientUuid: key, table: 'bookings', action: 'update', payload: { id: 'b1', ...payload }, timestamp: at, status: 'pending' })
}

beforeEach(async () => {
  vi.stubGlobal('window', { addEventListener: vi.fn() })
  vi.stubGlobal('navigator', { onLine: true, locks: { request: vi.fn(async (_n, _o, run) => run({ name: 'babin-offline-replay' })) } })
  await db.mutations.clear(); await db.conflicts.clear(); await db.replayReceipts.clear()
  server.row = { id: 'b1', updated_at: '2026-12-15T05:00:00.000Z', project: 'Old', notes: 'old' }
  server.clock = Date.parse('2026-12-15T09:00:00.000Z')
})
afterAll(async () => { await db.delete(); vi.unstubAllGlobals() })

describe('bug-review #27 — this device\'s own replay is not a conflict', () => {
  it('replays two offline edits of the same row without flagging a conflict', async () => {
    await queue('k1', '2026-12-15T06:00:00.000Z', { project: 'New' })
    await queue('k2', '2026-12-15T06:05:00.000Z', { notes: 'new notes' })
    await drainQueue()
    expect(await db.conflicts.count()).toBe(0)
    expect(server.row).toMatchObject({ project: 'New', notes: 'new notes' })
    expect(await db.mutations.count()).toBe(0)
    expect(await db.replayReceipts.count()).toBe(0) // pruned once nothing is queued for the row
  })

  it('replays a chain of three edits, including one that re-sets a field an earlier edit set', async () => {
    await queue('k1', '2026-12-15T06:00:00.000Z', { project: 'New' })
    await queue('k2', '2026-12-15T06:05:00.000Z', { notes: 'n2' })
    await queue('k3', '2026-12-15T06:10:00.000Z', { project: 'Newer', notes: 'n3' })
    await drainQueue()
    expect(await db.conflicts.count()).toBe(0)
    expect(server.row).toMatchObject({ project: 'Newer', notes: 'n3' })
  })

  it('still holds edit 2 when someone else changed its field before our own replay', async () => {
    await queue('k1', '2026-12-15T06:00:00.000Z', { project: 'New' })
    await queue('k2', '2026-12-15T06:05:00.000Z', { notes: 'mine' })
    // Their edit agrees with edit 1 (so edit 1 replays) but not with edit 2.
    otherUserEdits('2026-12-15T06:30:00.000Z', { project: 'New', notes: 'theirs' })
    server.clock = Date.parse('2026-12-15T09:00:00.000Z')
    await drainQueue()
    const conflicts = await db.conflicts.toArray()
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]).toMatchObject({ clientUuid: 'k2', localChanges: { notes: 'mine' }, remoteState: { notes: 'theirs' } })
    expect(server.row['notes']).toBe('theirs')
  })

  it('still holds edit 2 when someone else changed the row after our own replay', async () => {
    await queue('k1', '2026-12-15T06:00:00.000Z', { project: 'New' })
    await drainQueue()
    await queue('k2', '2026-12-15T06:05:00.000Z', { notes: 'mine' })
    otherUserEdits('2026-12-15T10:00:00.000Z', { notes: 'theirs' })
    await drainQueue()
    expect(await db.conflicts.count()).toBe(1)
    expect(server.row['notes']).toBe('theirs')
  })
})
