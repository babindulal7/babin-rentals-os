// T5-09 launch safety: no raw HTTP transport, mock-success counting or
// dispatch from caller-supplied events. Registration and preferences are separate.
import { handlePushDispatchHold } from '../_shared/pushDispatchHold.ts'
Deno.serve(req => handlePushDispatchHold(req, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''))
