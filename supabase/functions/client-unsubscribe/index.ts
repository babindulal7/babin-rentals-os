// =============================================================================
// client-unsubscribe/index.ts — public one-click marketing unsubscribe (K6)
//
// RULING 2026-12-20 (backend security patch, fix 3): split out of send-email so
// that send-email can keep verify_jwt = true. An unsubscribe link in an email
// is clicked with no session, so this function is deployed with verify_jwt =
// false (see supabase/config.toml). The raw token is the only credential; the
// database RPC process_client_unsubscribe checks its hash and performs every
// write. This function does nothing else.
//
// Accepts the token as ?token=<raw> (email link) or as a JSON body
// { "token": "<raw>" } (the in-app /unsubscribe page).
// =============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Public, token-gated, no cookies, no session. A wildcard origin is acceptable
// here; the response reveals only whether the token was accepted.
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  try {
    const url = new URL(req.url)
    let token: string | null = url.searchParams.get('token')

    if (req.method === 'POST') {
      let parsed: unknown
      try {
        parsed = await req.json()
      } catch {
        return json({ error: 'Invalid JSON' }, 400)
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return json({ error: 'Invalid request body' }, 400)
      }
      const bodyToken = (parsed as Record<string, unknown>).token
      if (typeof bodyToken === 'string' && bodyToken.trim().length > 0) {
        token = bodyToken
      }
    }

    if (!token || token.trim().length === 0) {
      return json({ error: 'Unsubscribe token is required' }, 400)
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    if (!supabaseUrl || !supabaseServiceKey) {
      return json({ error: 'Unsubscribe service unavailable' }, 503)
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey)
    const { data, error } = await adminClient.rpc('process_client_unsubscribe', {
      p_raw_token: token.trim(),
    })

    if (error) {
      // Log the code only. Never log the token or the raw database message.
      console.warn(`[client-unsubscribe] RPC refused: code=${(error as { code?: string }).code ?? 'unknown'}`)
      return json({ error: 'Unsubscribe request unavailable' }, 400)
    }

    const result = typeof data === 'object' && data !== null && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {}
    return json({ success: true, ...result }, 200)
  } catch {
    return json({ error: 'Unsubscribe request unavailable' }, 500)
  }
})
