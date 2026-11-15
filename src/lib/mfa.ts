/** T1-17 / B40: a verified authenticator may re-admit this device for 30 days. */
export const MFA_TRUST_WINDOW_SECONDS = 30 * 24 * 60 * 60

type AuthenticationMethod = string | { method: string; timestamp: number }

/**
 * Supabase includes Auth Method Reference (AMR) entries in the access token.
 * Only a timestamped TOTP entry proves when the second factor was presented.
 * RFC-8176 string-only entries deliberately fail closed because they cannot
 * prove the 30-day freshness required by B40.
 */
export function hasFreshTotp(
  methods: AuthenticationMethod[] | null | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!methods) return false
  return methods.some((entry) => {
    if (typeof entry === 'string') return false
    if (entry.method !== 'totp' && entry.method !== 'mfa/totp') return false
    return Number.isFinite(entry.timestamp)
      && entry.timestamp <= nowSeconds
      && nowSeconds - entry.timestamp <= MFA_TRUST_WINDOW_SECONDS
  })
}
