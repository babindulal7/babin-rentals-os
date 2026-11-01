// =============================================================================
// rider-link/token.ts — pure helpers for the rider-link Edge Function.
//
// Kept apart from index.ts (which imports from esm.sh and calls Deno.serve) so
// Vitest can import it under Node. Web Crypto only; no Deno or Node globals.
//
// RULING 2026-11-01 (R3): the raw rider token is minted HERE, in the Edge
// Function, from the platform CSPRNG — never in the browser. The database only
// ever sees the SHA-256 hash, so it cannot check entropy; the only place that
// can guarantee it is the code that mints the token.
// RULING 2026-11-01 (R4): everything the rider-facing actions say about a link
// that cannot be used is the one message below, whatever the real reason.
// =============================================================================

/** 128 bits, hex-encoded: 32 characters. Same shape the rider route has always taken. */
export const RIDER_TOKEN_BYTES = 16

/** The only wording a rider (or anyone holding a token) is ever shown for a refused link. */
export const RIDER_LINK_INVALID_MESSAGE = 'This delivery link is not valid or is no longer active.'

/** Used for 500s and configuration faults; the real error goes to the function log. */
export const RIDER_LINK_GENERIC_FAILURE = 'Something went wrong. Please try again.'

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/** Mint a fresh raw token. Throws if the runtime has no CSPRNG — there is no weaker fallback. */
export function generateRiderToken(): string {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('No cryptographically secure random source available')
  }
  const bytes = new Uint8Array(RIDER_TOKEN_BYTES)
  crypto.getRandomValues(bytes)
  return toHex(bytes)
}

export async function sha256Hex(message: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(message))
  return toHex(new Uint8Array(digest))
}
