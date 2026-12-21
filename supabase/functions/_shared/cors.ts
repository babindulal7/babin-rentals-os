// =============================================================================
// _shared/cors.ts — origin allow-list for staff-facing Edge Functions
//
// RULING 2026-12-20: staff-facing functions (send-email, morning-digest,
// push-send) answer browser requests only from origins listed in the
// ALLOWED_ORIGINS secret (comma-separated, e.g.
// "https://ops.example.com,https://app.example.com"). Any other origin gets no
// Access-Control-Allow-Origin header, so the browser refuses to hand the
// response to the page. A wildcard "*" is never sent by these functions.
//
// Server-to-server callers (pg_net cron, webhooks) send no Origin header and
// are not affected by CORS at all. If ALLOWED_ORIGINS is unset, browser calls
// are refused until the secret is set: that is the deliberate fail-closed
// default. Revert: set ALLOWED_ORIGINS to "*" in the function secrets (not
// recommended; reopens the wildcard).
// =============================================================================

export const CORS_ALLOW_HEADERS = 'authorization, x-client-info, apikey, content-type'

export function parseAllowedOrigins(raw: string | null | undefined): string[] {
  if (!raw) return []
  return raw
    .split(',')
    .map(origin => origin.trim())
    .filter(origin => origin.length > 0)
}

// Pure function: no environment access, so offline tests can call it directly.
export function corsHeadersFor(
  origin: string | null,
  allowedOrigins: readonly string[],
): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS,
    'Vary': 'Origin',
  }
  if (origin !== null && allowedOrigins.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin
  }
  return headers
}

// Per-request wrapper for the Edge handlers. The caller passes the ALLOWED_ORIGINS
// secret (Deno.env.get('ALLOWED_ORIGINS')), so this shared module never references
// the Deno global and stays loadable by the offline tests under the web tsconfig.
export function requestCorsHeaders(req: Request, allowedOriginsSecret: string | null | undefined): Record<string, string> {
  return corsHeadersFor(req.headers.get('Origin'), parseAllowedOrigins(allowedOriginsSecret))
}
