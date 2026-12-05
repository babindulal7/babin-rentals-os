import { isServiceBearer, parsePushRequest } from './notificationGuards.ts'

export const pushHoldCors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (status: number, error: string) => new Response(JSON.stringify({ success: false, error }), {
  status, headers: { ...pushHoldCors, 'Content-Type': 'application/json' },
})

// No lookup, endpoint access, or provider call. Release only when an
// authoritative event outbox and encrypted transport have passed acceptance.
export async function handlePushDispatchHold(req: Request, serviceKey: string): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: pushHoldCors })
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json(401, 'Missing Authorization header')
  if (!serviceKey) return json(503, 'Notification service unavailable')
  if (!isServiceBearer(authHeader, serviceKey)) return json(403, 'Forbidden')
  if (req.method !== 'POST') return json(405, 'Method not allowed')
  if (!parsePushRequest(await req.json().catch(() => null))) return json(400, 'Invalid notification request')
  return json(503, 'Push dispatch unavailable pending transport verification')
}
