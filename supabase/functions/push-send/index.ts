// T5-09 launch safety: no raw HTTP transport, mock-success counting or
// dispatch from caller-supplied events. Registration and preferences are separate.
// RULING 2026-12-20 (fix 4): browser CORS limited to ALLOWED_ORIGINS.
import { handlePushDispatchHold } from '../_shared/pushDispatchHold.ts'
import { parseAllowedOrigins } from '../_shared/cors.ts'
Deno.serve(req => handlePushDispatchHold(
  req,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',
  parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS')),
))
