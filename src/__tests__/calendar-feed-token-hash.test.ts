import { createHash, randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { describe, expect, it } from 'vitest'
import { calendarFeedTokenHash, md5Hex } from '../../supabase/functions/_shared/calendarFeedTokenHash'
import calendarFeedSource from '../../supabase/functions/calendar-feed/index.ts?raw'

/**
 * bug-review 2026-12-15 #38: the calendar-feed Edge Function hashed the token
 * as md5(raw) + md5(raw), but create_calendar_feed_token stores
 * md5(raw) || md5(raw || 'salt'), so no feed URL ever matched.
 */
describe('calendar feed token hash (bug-review #38)', () => {
  it('md5Hex matches the RFC 1321 test vectors and node:crypto', () => {
    expect(md5Hex('')).toBe('d41d8cd98f00b204e9800998ecf8427e')
    expect(md5Hex('abc')).toBe('900150983cd24fb0d6963f7d28e17f72')
    expect(md5Hex('message digest')).toBe('f96b697d7cb7938d525a2f31aaf161d0')
    expect(md5Hex('12345678901234567890123456789012345678901234567890123456789012345678901234567890')).toBe(
      '57edf4a22be3c955ac49da2e2107b67a',
    )
    for (const text of ['a'.repeat(55), 'b'.repeat(56), 'c'.repeat(64), 'नेपाल ₹ ✓', randomUUID()]) {
      expect(md5Hex(text)).toBe(createHash('md5').update(text, 'utf8').digest('hex'))
    }
  })

  it('equals the stored hash Postgres computes in create_calendar_feed_token', async () => {
    const db = await PGlite.create()
    try {
      for (let i = 0; i < 5; i++) {
        // Same shape as create_calendar_feed_token's raw token: 32 hex chars.
        const raw = randomUUID().replace(/-/g, '').slice(0, 32)
        const stored = (await db.query<{ h: string }>(`select md5($1) || md5($1 || 'salt') as h`, [raw])).rows[0]?.h
        expect(calendarFeedTokenHash(raw)).toBe(stored)
        expect(calendarFeedTokenHash(raw)).toHaveLength(64)
      }
    } finally {
      await db.close()
    }
  })

  it('the calendar-feed function hashes with calendarFeedTokenHash, not md5 twice', () => {
    expect(calendarFeedSource).toContain('calendarFeedTokenHash(rawToken.trim())')
    expect(calendarFeedSource).not.toMatch(/md5Hash\s*\+\s*md5Hash/)
    expect(calendarFeedSource).not.toMatch(/digest\(\s*'MD5'/)
  })
})
