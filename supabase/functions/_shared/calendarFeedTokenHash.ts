// =============================================================================
// calendarFeedTokenHash.ts — the calendar-feed token hash, exactly as the DB
// stores it (bug-review 2026-12-15 #38).
//
// create_calendar_feed_token (0209, latest 0275) stores
//     md5(raw) || md5(raw || 'salt')          -- 64 hex chars
// The Edge Function used to send md5(raw) + md5(raw), which never matches, so
// every feed URL answered 404. It also asked WebCrypto for 'MD5', which the
// Deno runtime does not implement. This module is a small, dependency-free
// MD5 (RFC 1321) over the token's UTF-8 bytes, which is what Postgres md5()
// hashes for a text value in a UTF-8 database.
// =============================================================================

const S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
]

const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0)

/** Lower-case hex MD5 of a string's UTF-8 bytes. */
export function md5Hex(text: string): string {
  const input = new TextEncoder().encode(text)
  const bitLength = input.length * 8
  const paddedLength = (((input.length + 8) >> 6) + 1) << 6
  const bytes = new Uint8Array(paddedLength)
  bytes.set(input)
  bytes[input.length] = 0x80
  const view = new DataView(bytes.buffer)
  view.setUint32(paddedLength - 8, bitLength >>> 0, true)
  view.setUint32(paddedLength - 4, Math.floor(bitLength / 2 ** 32), true)

  let a0 = 0x67452301
  let b0 = 0xefcdab89
  let c0 = 0x98badcfe
  let d0 = 0x10325476

  for (let offset = 0; offset < paddedLength; offset += 64) {
    const M = Array.from({ length: 16 }, (_, j) => view.getUint32(offset + j * 4, true))
    let a = a0
    let b = b0
    let c = c0
    let d = d0
    for (let i = 0; i < 64; i++) {
      let f: number
      let g: number
      if (i < 16) {
        f = (b & c) | (~b & d)
        g = i
      } else if (i < 32) {
        f = (d & b) | (~d & c)
        g = (5 * i + 1) % 16
      } else if (i < 48) {
        f = b ^ c ^ d
        g = (3 * i + 5) % 16
      } else {
        f = c ^ (b | ~d)
        g = (7 * i) % 16
      }
      const sum = (a + f + (K[i] ?? 0) + (M[g] ?? 0)) >>> 0
      const shift = S[i] ?? 0
      a = d
      d = c
      c = b
      b = (b + ((sum << shift) | (sum >>> (32 - shift)))) >>> 0
    }
    a0 = (a0 + a) >>> 0
    b0 = (b0 + b) >>> 0
    c0 = (c0 + c) >>> 0
    d0 = (d0 + d) >>> 0
  }

  const out = new DataView(new ArrayBuffer(16))
  out.setUint32(0, a0, true)
  out.setUint32(4, b0, true)
  out.setUint32(8, c0, true)
  out.setUint32(12, d0, true)
  return Array.from(new Uint8Array(out.buffer), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** The stored calendar_feed_tokens.token_hash for a raw token: md5(raw) || md5(raw || 'salt'). */
export function calendarFeedTokenHash(rawToken: string): string {
  return md5Hex(rawToken) + md5Hex(rawToken + 'salt')
}
