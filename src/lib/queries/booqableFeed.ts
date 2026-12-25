/**
 * booqableFeed.ts — INV-04 (Owner policy approved 2026-12-26).
 *
 * Booqable hold-feed freshness inspection against the approved 6-hour (360-minute)
 * threshold. Never silently presents stale, missing, errored, or unavailable
 * availability as verified live availability.
 */

import { supabase } from '../supabase'

export const BOOQABLE_FEED_MAX_AGE_MINUTES = 360 // 6 hours (INV-04)

export type BooqableFeedStatusCode =
  | 'FRESH'
  | 'STALE'
  | 'ERROR'
  | 'MISSING_SYNC_STATE'
  | 'INACTIVE'
  | 'UNAVAILABLE'

export interface BooqableFeedStatus {
  parallelRunActive: boolean
  isStale: boolean
  status: BooqableFeedStatusCode
  lastSyncAt: string | null
  ageMinutes: number | null
  maxAgeMinutes: number
  lastError: string | null
  warningMessage: string | null
}

/**
 * Pure threshold classifier (exact boundary: ageMinutes === 360 is FRESH; > 360 is STALE).
 * Handles UTC / Nepal (+05:45) timestamps via epoch milliseconds.
 */
export function classifyFeedFreshness(params: {
  lastSyncAt: string | null
  lastError: string | null
  hasExternalHolds?: boolean
  now?: Date
  maxAgeMinutes?: number
}): BooqableFeedStatus {
  const maxAgeMinutes =
    params.maxAgeMinutes !== undefined && params.maxAgeMinutes > 0
      ? params.maxAgeMinutes
      : BOOQABLE_FEED_MAX_AGE_MINUTES
  const nowMs = (params.now ?? new Date()).getTime()
  const trimmedError = params.lastError?.trim() || null

  if (trimmedError) {
    return {
      parallelRunActive: true,
      isStale: true,
      status: 'ERROR',
      lastSyncAt: params.lastSyncAt,
      ageMinutes: null,
      maxAgeMinutes,
      lastError: trimmedError,
      warningMessage: `Booqable hold feed error: availability cannot be verified live (${trimmedError}).`,
    }
  }

  if (params.lastSyncAt === null) {
    if (params.hasExternalHolds) {
      return {
        parallelRunActive: true,
        isStale: true,
        status: 'MISSING_SYNC_STATE',
        lastSyncAt: null,
        ageMinutes: null,
        maxAgeMinutes,
        lastError: 'sync_state row missing while external holds exist',
        warningMessage: 'Booqable hold feed sync status is missing while external holds exist. Availability is NOT verified live.',
      }
    }
    return {
      parallelRunActive: false,
      isStale: false,
      status: 'INACTIVE',
      lastSyncAt: null,
      ageMinutes: null,
      maxAgeMinutes,
      lastError: null,
      warningMessage: null,
    }
  }

  const syncMs = Date.parse(params.lastSyncAt)
  if (Number.isNaN(syncMs)) {
    return {
      parallelRunActive: true,
      isStale: true,
      status: 'ERROR',
      lastSyncAt: params.lastSyncAt,
      ageMinutes: null,
      maxAgeMinutes,
      lastError: 'Unparseable last_sync_at timestamp',
      warningMessage: 'Booqable hold feed timestamp is invalid. Availability is NOT verified live.',
    }
  }

  const ageMinutes = Math.round(((nowMs - syncMs) / 60_000) * 100) / 100
  const isStale = ageMinutes > maxAgeMinutes

  return {
    parallelRunActive: true,
    isStale,
    status: isStale ? 'STALE' : 'FRESH',
    lastSyncAt: params.lastSyncAt,
    ageMinutes,
    maxAgeMinutes,
    lastError: null,
    warningMessage: isStale
      ? `Booqable hold feed is stale (${ageMinutes} min old; limit ${maxAgeMinutes} min / 6h). Availability is NOT verified live.`
      : null,
  }
}

/**
 * Fetches server-side Booqable feed freshness from `booqable_feed_status(360)`.
 * Fails safe to `UNAVAILABLE` (isStale: true) on any RPC error so stale data is never
 * presented as verified live availability.
 */
export async function fetchBooqableFeedStatus(
  maxAgeMinutes: number = BOOQABLE_FEED_MAX_AGE_MINUTES,
): Promise<BooqableFeedStatus> {
  try {
    const { data, error } = await supabase.rpc('booqable_feed_status', {
      p_max_age_minutes: maxAgeMinutes,
    })
    if (error || !data || typeof data !== 'object') {
      return {
        parallelRunActive: true,
        isStale: true,
        status: 'UNAVAILABLE',
        lastSyncAt: null,
        ageMinutes: null,
        maxAgeMinutes,
        lastError: error?.message ?? 'Empty response from booqable_feed_status',
        warningMessage: 'Unable to check Booqable hold-feed freshness. Availability is NOT verified live.',
      }
    }
    const raw = data as {
      parallel_run_active?: boolean
      is_stale?: boolean
      status?: string
      last_sync_at?: string | null
      age_minutes?: number | null
      max_age_minutes?: number
      last_error?: string | null
    }
    const status = (raw.status ?? 'UNAVAILABLE') as BooqableFeedStatusCode
    const isStale = raw.is_stale === true || status === 'STALE' || status === 'ERROR' || status === 'MISSING_SYNC_STATE' || status === 'UNAVAILABLE'
    const age = typeof raw.age_minutes === 'number' ? raw.age_minutes : null
    let warningMessage: string | null = null
    if (isStale) {
      if (status === 'MISSING_SYNC_STATE') {
        warningMessage = 'Booqable hold feed sync status is missing while external holds exist. Availability is NOT verified live.'
      } else if (status === 'ERROR') {
        warningMessage = `Booqable hold feed error: availability cannot be verified live (${raw.last_error ?? 'unknown error'}).`
      } else if (status === 'STALE') {
        warningMessage = `Booqable hold feed is stale (${age ?? 'unknown'} min old; limit ${maxAgeMinutes} min / 6h). Availability is NOT verified live.`
      } else {
        warningMessage = 'Unable to verify Booqable hold-feed freshness. Availability is NOT verified live.'
      }
    }
    return {
      parallelRunActive: raw.parallel_run_active === true,
      isStale,
      status,
      lastSyncAt: raw.last_sync_at ?? null,
      ageMinutes: age,
      maxAgeMinutes: raw.max_age_minutes ?? maxAgeMinutes,
      lastError: raw.last_error ?? null,
      warningMessage,
    }
  } catch (err) {
    return {
      parallelRunActive: true,
      isStale: true,
      status: 'UNAVAILABLE',
      lastSyncAt: null,
      ageMinutes: null,
      maxAgeMinutes,
      lastError: err instanceof Error ? err.message : String(err),
      warningMessage: 'Unable to check Booqable hold-feed freshness. Availability is NOT verified live.',
    }
  }
}
