import { describe, expect, it } from 'vitest'
import { BOOQABLE_FEED_MAX_AGE_MINUTES, classifyFeedFreshness } from '../queries/booqableFeed'

describe('INV-04 Booqable hold-feed 6-hour freshness threshold', () => {
  const now = new Date('2026-12-26T12:00:00+05:45')

  it('uses 360 minutes (6 hours) as the approved threshold', () => {
    expect(BOOQABLE_FEED_MAX_AGE_MINUTES).toBe(360)
  })

  it('marks 359.99 minutes as FRESH', () => {
    const lastSyncAt = new Date(now.getTime() - 359.99 * 60_000).toISOString()
    const res = classifyFeedFreshness({ lastSyncAt, lastError: null, now })
    expect(res.status).toBe('FRESH')
    expect(res.isStale).toBe(false)
    expect(res.warningMessage).toBeNull()
  })

  it('marks exactly 360.00 minutes as FRESH (inclusive boundary)', () => {
    const lastSyncAt = new Date(now.getTime() - 360 * 60_000).toISOString()
    const res = classifyFeedFreshness({ lastSyncAt, lastError: null, now })
    expect(res.status).toBe('FRESH')
    expect(res.isStale).toBe(false)
  })

  it('marks 360.01 minutes as STALE with explicit warning', () => {
    const lastSyncAt = new Date(now.getTime() - 360.01 * 60_000).toISOString()
    const res = classifyFeedFreshness({ lastSyncAt, lastError: null, now })
    expect(res.status).toBe('STALE')
    expect(res.isStale).toBe(true)
    expect(res.warningMessage).toContain('NOT verified live')
  })

  it('handles UTC vs Nepal (+05:45) timestamps identically', () => {
    const utcSync = '2026-12-26T00:14:00Z' // 05:59 NPT -> 361 min before 12:00 NPT
    const res = classifyFeedFreshness({ lastSyncAt: utcSync, lastError: null, now })
    expect(res.status).toBe('STALE')
    expect(res.ageMinutes).toBe(361)
  })

  it('fails safe to MISSING_SYNC_STATE when external holds exist without sync_state', () => {
    const res = classifyFeedFreshness({ lastSyncAt: null, lastError: null, hasExternalHolds: true, now })
    expect(res.status).toBe('MISSING_SYNC_STATE')
    expect(res.isStale).toBe(true)
    expect(res.parallelRunActive).toBe(true)
  })

  it('returns INACTIVE when no sync_state and no external holds exist', () => {
    const res = classifyFeedFreshness({ lastSyncAt: null, lastError: null, hasExternalHolds: false, now })
    expect(res.status).toBe('INACTIVE')
    expect(res.isStale).toBe(false)
  })

  it('fails safe to ERROR on sync errors or invalid timestamps', () => {
    expect(classifyFeedFreshness({ lastSyncAt: now.toISOString(), lastError: 'timeout', now }).status).toBe('ERROR')
    expect(classifyFeedFreshness({ lastSyncAt: 'not-a-date', lastError: null, now }).status).toBe('ERROR')
  })
})
