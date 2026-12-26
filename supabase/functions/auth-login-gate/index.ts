// =============================================================================
// auth-login-gate/index.ts — Server-Side Login Lockout Boundary (DEC-UAT2-8)
//
// UAT23-01 / UAT23-02: Resolves browser/service-role RPC mismatch by executing
// `check_login_lockout` and `record_login_attempt` server-side with
// SUPABASE_SERVICE_ROLE_KEY before/after GoTrue `/auth/v1/token?grant_type=password`.
//
// Security properties:
//   - Service role key stays strictly in Edge Function secrets (never browser).
//   - Uniform 401/429 responses (zero account enumeration).
//   - Never logs email, password, or session tokens.
// =============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  try {
    const body = await req.json().catch(() => ({}))
    const email = typeof body?.email === 'string' ? body.email.trim() : ''
    const password = typeof body?.password === 'string' ? body.password : ''

    if (!email || !password) {
      return json({ error: 'Invalid login credentials' }, 400)
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''

    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
      return json({ error: 'Authentication service is misconfigured.' }, 500)
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey)

    const { data: lockState, error: lockErr } = await adminClient.rpc('check_login_lockout', {
      p_email: email,
    })
    if (lockErr) {
      return json({ error: 'Authentication service unavailable.' }, 503)
    }
    if (lockState && typeof lockState === 'object' && (lockState as { locked?: boolean }).locked) {
      return json(
        {
          error: 'Too many failed sign-in attempts. Please wait 30 minutes before trying again.',
          locked: true,
          retry_after_seconds: (lockState as { retry_after_seconds?: number }).retry_after_seconds ?? 1800,
        },
        429,
      )
    }

    const authResp = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({ email, password }),
    })

    const authPayload = await authResp.json().catch(() => ({}))
    const isSuccess = authResp.ok && Boolean(authPayload?.access_token && authPayload?.refresh_token)

    const { data: attemptState, error: attemptErr } = await adminClient.rpc('record_login_attempt', {
      p_email: email,
      p_success: isSuccess,
    })
    if (attemptErr) {
      return json({ error: 'Authentication service unavailable.' }, 503)
    }

    if (!isSuccess) {
      if (attemptState && typeof attemptState === 'object' && (attemptState as { locked?: boolean }).locked) {
        return json(
          {
            error: 'Too many failed sign-in attempts. Please wait 30 minutes before trying again.',
            locked: true,
            retry_after_seconds: (attemptState as { retry_after_seconds?: number }).retry_after_seconds ?? 1800,
          },
          429,
        )
      }
      return json({ error: 'Invalid login credentials' }, 401)
    }

    return json({
      access_token: authPayload.access_token,
      refresh_token: authPayload.refresh_token,
      expires_in: authPayload.expires_in,
      token_type: authPayload.token_type,
      user: authPayload.user,
    })
  } catch {
    return json({ error: 'Authentication service unavailable.' }, 503)
  }
})
