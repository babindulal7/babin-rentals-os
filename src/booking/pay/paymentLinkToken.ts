/**
 * Payment-link token handling (RC-16, R-1221.10).
 *
 * A payment link carries its token in the URL fragment: `/pay/link#token=<token>`. Browsers never send
 * a fragment to a server, so the token stays out of host and proxy access logs, out of Referer
 * headers and out of third-party requests made by the page. A token in the query string or the path
 * is not read here: the page treats such a link as out of date, and the request that carried it has
 * already reached the host.
 */

/** Reads the token from a location hash such as `#token=abc`. Returns '' when there is none. */
export function readPaymentTokenFromFragment(hash: string): string {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash
  return (new URLSearchParams(raw).get('token') ?? '').trim()
}

/** True when a query string still carries a token from a link made before this change. */
export function hasLegacyQueryToken(search: string): boolean {
  return new URLSearchParams(search).has('token')
}

/** The link a client receives. The token sits in the fragment, never in the query string. */
export function paymentLinkUrl(origin: string, token: string): string {
  return `${origin}/pay/link#token=${encodeURIComponent(token)}`
}
