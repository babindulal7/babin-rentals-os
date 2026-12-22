import { isServiceBearer, parsePushRequest } from './notificationGuards.ts'
import { corsHeadersFor } from './cors.ts'

// RULING 2026-12-20 (fix 4): browser CORS is answered only for origins in the
// ALLOWED_ORIGINS allow-list. The caller passes that list in; with no list (the
// default, and what tests use) no cross-origin browser response is exposed.
// Server-to-server dispatch callers send no Origin and are unaffected.
export async function handlePushDispatchHold(
  req: Request,
  serviceKey: string,
  allowedOrigins: readonly string[] = [],
): Promise<Response> {
  const cors = corsHeadersFor(req.headers.get('Origin'), allowedOrigins)
  const json = (status: number, error: string) => new Response(JSON.stringify({ success: false, error }), {
    status, headers: { ...cors, 'Content-Type': 'application/json' },
  })
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json(401, 'Missing Authorization header')
  if (!serviceKey) return json(503, 'Notification service unavailable')
  if (!isServiceBearer(authHeader, serviceKey)) return json(403, 'Forbidden')
  if (req.method !== 'POST') return json(405, 'Method not allowed')
  if (!parsePushRequest(await req.json().catch(() => null))) return json(400, 'Invalid notification request')
  return json(503, 'Push dispatch unavailable pending transport verification')
}
