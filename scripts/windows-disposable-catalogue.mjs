// Review-only database catalogue acceptance, using an injected local query adapter.
// This checks schema/ACL invariants, not behavioral RLS or concurrency acceptance.
import { ALLOWED_ANON_VIEWS } from './allowed-anon-views.mjs'
const ID=/^[a-f0-9]{64}$/
export const RPCS=[
 ['public.build_email_payload(text,uuid,text)',true],
 ['public.record_email_send(text,text,uuid,text,text,text,text,text,jsonb)',true],
 ['public.process_due_payment_reminders(integer)',true],
 ['public.process_client_unsubscribe(text)',true],
 ['public.allocate_payment_intent(uuid,text,jsonb)',true],
 ['public.create_payment_intent(text,uuid,uuid,text)',false],
 ['public.create_booking_payment_link(text,uuid)',false],
]
export const TRIGGERS=[
 ['public.sign_in_events','trg_sign_in_events_immutable'],
 ['public.booking_stage_transitions','trg_00_guard_cancelled_booking_transition'],
 ['public.operation_sessions','trg_00_guard_cancelled_handover_completion'],
 ['public.booking_line_units','trg_00_guard_cancelled_serial_pickup'],
]
const VIEW_SQL="select c.relname as name from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('v','m') and has_table_privilege('anon',c.oid,'SELECT') order by c.relname"
const RPC_SQL="select p.oid is not null as present, has_function_privilege('anon',p.oid,'EXECUTE') as anon, has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated, has_function_privilege('service_role',p.oid,'EXECUTE') as service from (select to_regprocedure($1) as oid) p"
const TRIGGER_SQL="select t.tgenabled as enabled from pg_trigger t where t.tgrelid=to_regclass($1) and t.tgname=$2 and not t.tgisinternal"
const PARTNER_SQL="select c.oid is not null as present,has_table_privilege('anon',c.oid,'SELECT') as anon,has_table_privilege('authenticated',c.oid,'SELECT') as authenticated from (select to_regclass('public.partner_stock_read_v') as oid) c"
export async function verifyDisposableCatalogue({assertHeld,verifyOwnedDatabase,query}={}) {
 if([assertHeld,verifyOwnedDatabase,query].some(v=>typeof v!=='function'))throw new Error('Reviewed local query adapter required')
 await assertHeld()
 const id=await verifyOwnedDatabase()
 if(!ID.test(id))throw new Error('Owned database ID missing')
 async function read(sql,args=[]){
   await assertHeld()
   if(await verifyOwnedDatabase()!==id)throw new Error('Owned database identity changed')
   const rows=await query({containerId:id,sql,args})
   if(!Array.isArray(rows))throw new Error('Unexpected query receipt')
   return rows
 }
 const views=(await read(VIEW_SQL)).map(r=>r.name)
 if(new Set(views).size!==views.length||views.length!==ALLOWED_ANON_VIEWS.size||views.some(v=>!ALLOWED_ANON_VIEWS.has(v)))throw new Error('Anonymous view allowlist mismatch')
 for(const [signature,service] of RPCS){
   const rows=await read(RPC_SQL,[signature])
   if(rows.length!==1||rows[0].present!==true||rows[0].anon!==false||rows[0].authenticated!==false||rows[0].service!==service)throw new Error('RPC privilege mismatch: '+signature)
 }
 for(const [table,trigger] of TRIGGERS){
   const rows=await read(TRIGGER_SQL,[table,trigger])
   if(rows.length!==1||!['O','A'].includes(rows[0].enabled))throw new Error('Trigger absent or disabled: '+trigger)
 }
 const partner=await read(PARTNER_SQL)
 if(partner.length!==1||partner[0].present!==true||partner[0].anon!==false||partner[0].authenticated!==true)throw new Error('Partner stock projection ACL mismatch')
 return {catalogue:'PASS',views:views.length,rpcs:RPCS.length,triggers:TRIGGERS.length,partnerProjection:true,behavioralAcceptance:false}
}
