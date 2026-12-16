import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { IS_MOCK, supabase } from './supabase'

export interface OfflineIdentity {
  actorId: string
  environment: string
}
export interface OfflineSession extends OfflineIdentity {
  client: SupabaseClient
}

/**
 * The ONE environment identity every outbox row is stamped and checked with:
 * `'mock'` for the local corpus, otherwise the normalised Supabase project URL.
 * Every writer (dataAccess, floor scans) and every reader (`ownsOfflineWork`)
 * must go through this helper — bug-review #2 was floor scans stamping the
 * literal `'live'`, which never equals the URL, so they were held forever.
 * Returns null when no project is configured or the URL is unreadable.
 */
export function offlineEnvironment(): string | null {
  if (IS_MOCK) return 'mock'
  const url = import.meta.env['VITE_SUPABASE_URL']
  if (!url) return null
  try {
    return new URL(url).href.replace(/\/+$/, '')
  } catch {
    return null
  }
}

/** Credentials stay in memory; only actor/project identifiers enter IndexedDB.
 * Replay uses a captured token so an account switch during a request cannot
 * cause pending work to be submitted with the next operator's credentials.
 */
export async function getOfflineSession(): Promise<OfflineSession | null> {
  const { data, error } = await supabase.auth.getSession()
  const session = data.session
  if (error || !session?.user.id) return null
  if (IS_MOCK) return { actorId: session.user.id, environment: 'mock', client: supabase }
  if (!session.access_token) return null
  const accessToken = session.access_token
  const actorId = session.user.id
  const url = import.meta.env['VITE_SUPABASE_URL']
  const key = import.meta.env['VITE_SUPABASE_ANON_KEY']
  const environment = offlineEnvironment()
  if (!url || !key || !environment) return null
  return {
    actorId,
    environment,
    client: createClient(url, key, { accessToken: async () => accessToken }),
  }
}

/** The part of the auth client this file reads: its own storage and key. */
interface StoredAuthAccess {
  storage?: { getItem(key: string): unknown }
  storageKey?: unknown
}

/**
 * The user id of the session the auth client keeps on this device, read
 * without refreshing it. auth-js leaves an expired session in storage when the
 * refresh fails for lack of a network, and removes it on sign-out or when the
 * server refuses the refresh token — so a stored session with a refresh token
 * means "still signed in here, token just expired".
 */
async function readStoredSessionUserId(): Promise<string | null> {
  try {
    const auth = supabase.auth as unknown as StoredAuthAccess
    if (!auth.storage || typeof auth.storageKey !== 'string' || !auth.storageKey) return null
    const raw = await auth.storage.getItem(auth.storageKey)
    const stored: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!stored || typeof stored !== 'object') return null
    const session = stored as { refresh_token?: unknown; user?: { id?: unknown } | null }
    if (typeof session.refresh_token !== 'string' || !session.refresh_token) return null
    const id = session.user?.id
    return typeof id === 'string' && id ? id : null
  } catch {
    return null
  }
}

/**
 * Who a NEW queued row is stamped with (bug-review #14). Identical to
 * `getOfflineSession()` while the token is fresh. Once the one-hour access
 * token expires and cannot refresh offline, `getSession()` returns null; the
 * device is still signed in, so the actor comes from the stored session's user
 * id. This identity only labels work — it carries no credentials. Replay still
 * goes through `getOfflineSession()` and needs a fresh token for the SAME actor
 * (`ownsOfflineWork`), so an account switch still holds the earlier user's work.
 */
export async function getOfflineQueueIdentity(): Promise<OfflineIdentity | null> {
  const live = await getOfflineSession()
  if (live) return { actorId: live.actorId, environment: live.environment }
  if (IS_MOCK) return null
  const environment = offlineEnvironment()
  if (!environment) return null
  const actorId = await readStoredSessionUserId()
  return actorId ? { actorId, environment } : null
}

export function ownsOfflineWork(work: Partial<OfflineIdentity>, identity: OfflineIdentity): boolean {
  return work.actorId === identity.actorId && work.environment === identity.environment
}
