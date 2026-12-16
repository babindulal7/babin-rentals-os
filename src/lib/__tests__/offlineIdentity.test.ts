import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ getSession: vi.fn(), createClient: vi.fn(), isMock: false, stored: new Map<string, string>() }))
vi.mock('../supabase', () => ({ get IS_MOCK() { return mocks.isMock }, supabase: { auth: {
  getSession: mocks.getSession,
  storageKey: 'sb-project-a-auth-token',
  storage: { getItem: async (key: string) => mocks.stored.get(key) ?? null },
} } }))
vi.mock('@supabase/supabase-js', () => ({ createClient: mocks.createClient }))
import { getOfflineQueueIdentity, getOfflineSession, ownsOfflineWork } from '../offlineIdentity'
beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL','https://project-a.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY','public-anon-key')
  vi.clearAllMocks()
  mocks.isMock = false
  mocks.stored.clear()
})
describe('offline replay credential boundary', () => {
  it('captures the submitting token rather than consulting the next session on request', async () => {
    const session = { user:{id:'operator-a'},access_token:'a-token' }
    mocks.getSession.mockResolvedValue({data:{session},error:null})
    mocks.createClient.mockReturnValue({from:vi.fn()})
    const result = await getOfflineSession()
    session.access_token = 'replaced-session-token'
    mocks.getSession.mockResolvedValue({data:{session:{user:{id:'operator-b'},access_token:'b-token'}},error:null})
    const options = mocks.createClient.mock.calls[0]?.[2] as {accessToken:()=>Promise<string>}
    expect(await options.accessToken()).toBe('a-token')
    expect(result).toMatchObject({actorId:'operator-a',environment:'https://project-a.supabase.co'})
    expect(ownsOfflineWork({actorId:'operator-b',environment:result!.environment},result!)).toBe(false)
  })
  it('refuses an absent session or session read failure', async () => {
    mocks.getSession.mockResolvedValue({data:{session:null},error:null})
    expect(await getOfflineSession()).toBeNull()
    mocks.getSession.mockResolvedValue({data:{session:{user:{id:'a'},access_token:'token'}},error:new Error('expired')})
    expect(await getOfflineSession()).toBeNull()
    expect(mocks.createClient).not.toHaveBeenCalled()
  })
  it('requires a captured access token for a live session', async () => {
    mocks.getSession.mockResolvedValue({data:{session:{user:{id:'a'}}},error:null})
    expect(await getOfflineSession()).toBeNull()
    expect(mocks.createClient).not.toHaveBeenCalled()
  })
  it('scopes explicit local mock sessions without inventing live credentials', async () => {
    mocks.isMock = true
    mocks.getSession.mockResolvedValue({data:{session:{user:{id:'mock-owner'}}},error:null})
    expect(await getOfflineSession()).toMatchObject({actorId:'mock-owner',environment:'mock'})
    expect(mocks.createClient).not.toHaveBeenCalled()
  })
})

/** auth-js after a failed offline refresh: no session, the expired one still stored. */
function expiredOffline(userId: string) {
  mocks.getSession.mockResolvedValue({ data: { session: null }, error: new Error('TypeError: Failed to fetch') })
  mocks.stored.set('sb-project-a-auth-token', JSON.stringify({
    access_token: 'expired-token', refresh_token: 'refresh-1', expires_at: 1, user: { id: userId },
  }))
}

describe('bug-review #14 — queueing survives an expired token offline', () => {
  it('labels new work with the stored session\'s user when getSession() has none', async () => {
    expiredOffline('operator-a')
    expect(await getOfflineQueueIdentity()).toEqual({ actorId: 'operator-a', environment: 'https://project-a.supabase.co' })
    // Replay still needs a fresh token: no credentials come from the stored session.
    expect(await getOfflineSession()).toBeNull()
    expect(mocks.createClient).not.toHaveBeenCalled()
  })
  it('prefers the live session while the token is fresh', async () => {
    mocks.stored.set('sb-project-a-auth-token', JSON.stringify({ refresh_token: 'r', user: { id: 'stale-user' } }))
    mocks.getSession.mockResolvedValue({ data: { session: { user: { id: 'operator-b' }, access_token: 'b-token' } }, error: null })
    mocks.createClient.mockReturnValue({ from: vi.fn() })
    expect(await getOfflineQueueIdentity()).toEqual({ actorId: 'operator-b', environment: 'https://project-a.supabase.co' })
  })
  it('refuses after sign-out, or a stored session without a refresh token or user', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null }, error: null })
    expect(await getOfflineQueueIdentity()).toBeNull()
    mocks.stored.set('sb-project-a-auth-token', JSON.stringify({ user: { id: 'a' } }))
    expect(await getOfflineQueueIdentity()).toBeNull()
    mocks.stored.set('sb-project-a-auth-token', JSON.stringify({ refresh_token: 'r', user: null }))
    expect(await getOfflineQueueIdentity()).toBeNull()
    mocks.stored.set('sb-project-a-auth-token', 'not json')
    expect(await getOfflineQueueIdentity()).toBeNull()
  })
  it('keeps account-switch protection: work labelled for A is not owned by B', async () => {
    expiredOffline('operator-a')
    const queued = await getOfflineQueueIdentity()
    mocks.getSession.mockResolvedValue({ data: { session: { user: { id: 'operator-b' }, access_token: 'b-token' } }, error: null })
    mocks.createClient.mockReturnValue({ from: vi.fn() })
    const replay = await getOfflineSession()
    expect(ownsOfflineWork(queued!, replay!)).toBe(false)
  })
})
