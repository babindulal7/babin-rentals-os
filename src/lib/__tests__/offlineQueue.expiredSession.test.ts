/**
 * bug-review #14 — offline saving stopped about an hour into an offline
 * stretch: the access token expired, could not refresh without a network, and
 * `getSession()` returned null, so every save failed with
 * OFFLINE_IDENTITY_REQUIRED. The real identity module runs here; only the
 * auth client's answers are stubbed to what auth-js gives after a failed
 * offline refresh (no session, the expired one still in storage).
 */
import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ stored: null as string | null, freshUser: null as string | null }))
vi.mock('../supabase', () => ({
  IS_MOCK: false,
  supabase: {
    from: vi.fn(),
    auth: {
      storageKey: 'sb-project-a-auth-token',
      storage: { getItem: async () => auth.stored },
      getSession: async () => auth.freshUser
        ? { data: { session: { user: { id: auth.freshUser }, access_token: 'fresh' } }, error: null }
        : { data: { session: null }, error: new Error('TypeError: Failed to fetch') },
    },
  },
}))
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn(() => ({ from: vi.fn() })) }))
vi.mock('../monitoring', () => ({ captureError: vi.fn() }))

import { db, ensureMutationQueued, getPendingMutations } from '../offlineQueue'

const ENV = 'https://project-a.supabase.co'

beforeEach(async () => {
  vi.stubEnv('VITE_SUPABASE_URL', ENV)
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-anon-key')
  vi.stubGlobal('window', { addEventListener: vi.fn() })
  vi.stubGlobal('navigator', { onLine: false })
  await db.mutations.clear()
  auth.stored = JSON.stringify({ access_token: 'expired', refresh_token: 'refresh-1', expires_at: 1, user: { id: 'operator-a' } })
  auth.freshUser = null
})
afterAll(async () => { await db.delete(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('bug-review #14 — an expired token offline still queues work', () => {
  it('queues under the stored session\'s user and replays only for that user with a fresh token', async () => {
    await expect(ensureMutationQueued('clients', 'update', { id: 'c1', name: 'Revised' }, 'k1')).resolves.toBe('added')
    expect((await db.mutations.toArray())[0]).toMatchObject({ actorId: 'operator-a', environment: ENV, status: 'pending' })
    // No fresh token: nothing is offered for replay.
    expect(await getPendingMutations()).toEqual([])
    // Another account signs in: still not theirs.
    auth.freshUser = 'operator-b'
    expect(await getPendingMutations()).toEqual([])
    // The same operator refreshes: their work replays.
    auth.freshUser = 'operator-a'
    expect(await getPendingMutations()).toHaveLength(1)
  })

  it('still refuses after sign-out (no stored session)', async () => {
    auth.stored = null
    await expect(ensureMutationQueued('clients', 'update', { id: 'c1', name: 'Revised' }, 'k1'))
      .rejects.toMatchObject({ code: 'OFFLINE_IDENTITY_REQUIRED' })
    expect(await db.mutations.count()).toBe(0)
  })
})
