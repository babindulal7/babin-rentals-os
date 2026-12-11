import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const sql = readFileSync(
  new URL('../../../supabase/migrations/0270_email_rpc_least_privilege_and_disable_mock_payment_sends.sql', import.meta.url),
  'utf8',
)

describe('email RPC least-privilege migration (0270)', () => {
  it('requires server role for all privileged email RPCs', () => {
    const signatures = [
      'build_email_payload(text, uuid, text)',
      'record_email_send(text, text, uuid, text, text, text, text, text, jsonb)',
      'process_due_payment_reminders(integer)',
      'process_client_unsubscribe(text)',
    ]
    for (const signature of signatures) {
      expect(sql).toContain(`revoke execute on function public.${signature} from public, anon, authenticated;`)
      expect(sql).toContain(`grant execute on function public.${signature} to service_role;`)
    }
  })

  it('leaves due email reminders pending for a real provider worker', () => {
    expect(sql).toContain("elsif r.channel = 'email' then")
    expect(sql).toContain("until a separate, verified Resend outbox worker is approved")
    expect(sql).not.toMatch(/insert\s+into\s+public\.email_log\s*\(/i)
    expect(sql).not.toMatch(/set\s+status\s*=\s*'sent'/i)
    expect(sql).toContain("if r.channel = 'whatsapp_draft' then")
  })
})

const queueSql = readFileSync(
  new URL('../../../supabase/migrations/0283_payment_reminder_whatsapp_queue_isolation.sql', import.meta.url),
  'utf8',
)

describe('payment reminder queue isolation (0283)', () => {
  it('filters WhatsApp drafts before the bounded, locked batch', () => {
    expect(queueSql).toMatch(/where pr\.status = 'pending'\s+and pr\.channel = 'whatsapp_draft'[\s\S]*?and pr\.due_at <= now\(\)\s+order by pr\.due_at asc\s+limit p_limit\s+for update skip locked/i)
    expect(queueSql).toContain('revoke execute on function public.process_due_payment_reminders(integer) from public, anon, authenticated;')
    expect(queueSql).toContain('grant execute on function public.process_due_payment_reminders(integer) to service_role;')
    expect(queueSql).not.toMatch(/insert\s+into\s+public\.email_log\s*\(/i)
    expect(queueSql).not.toMatch(/set\s+status\s*=\s*'sent'/i)
  })
})
