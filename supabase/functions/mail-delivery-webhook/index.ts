// Disabled by default; deploy only after schema review and staging approval.
import { Resend } from 'npm:resend@6.9.2'
import { createClient } from 'npm:@supabase/supabase-js@2.47.10'
import { handleDeliveryWebhook } from '../_shared/mailDeliveryWebhook.ts'

Deno.serve(async (request: Request) => {
  const enabled = Deno.env.get('MAIL_DELIVERY_WEBHOOK_ENABLED') === 'true'
  const secret = Deno.env.get('RESEND_WEBHOOK_SECRET')
  const apiKey = Deno.env.get('RESEND_API_KEY')
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!enabled || !secret || !apiKey || !url || !key) return new Response(null, {status:503})
  const resend = new Resend(apiKey)
  const db = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
  const aliases = (Deno.env.get('MAIL_INBOUND_ALIASES') ?? '').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean)
  const inboundEnabled = Deno.env.get('MAIL_INBOUND_ENABLED') === 'true'
  if (inboundEnabled && aliases.length === 0) return new Response(null, {status:503})
  return handleDeliveryWebhook(request, {
    ...(inboundEnabled ? { inbound: { aliases, record: async (event: import('../_shared/mailInboundEvent.ts').InboundEvent) => {
      const {data,error}=await db.rpc('record_mail_inbound_event',{
        p_event_id:event.eventId,p_provider_email_id:event.providerEmailId,
        p_alias:event.alias,p_sender_label:event.senderLabel,p_subject:event.subject,p_occurred_at:event.occurredAt,
      })
      if(error || (data!=='stored' && data!=='duplicate')) throw new Error('Inbound event storage unavailable')
      return data as 'stored' | 'duplicate'
    } } } : {}),
    verify: async (payload, headers) => resend.webhooks.verify({payload,headers,webhookSecret:secret}),
    record: async event => {
      const {data,error}=await db.rpc('record_mail_delivery_event',{
        p_event_id:event.eventId,p_provider_email_id:event.providerEmailId,
        p_recipient:event.recipient,p_status:event.status,p_occurred_at:event.occurredAt,
      })
      if(error || (data!=='stored' && data!=='duplicate' && data!=='quarantined')) {
        throw new Error('Delivery event storage unavailable')
      }
      return data
    },
  })
})
