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
  new URL('../../../supabase/migrations/0284_payment_reminder_whatsapp_queue_isolation.sql', import.meta.url),
  'utf8',
)

describe('payment reminder queue isolation (0284)', () => {
  it('filters WhatsApp drafts before the bounded, locked batch', () => {
    expect(queueSql).toMatch(/where pr\.status = 'pending'\s+and pr\.channel = 'whatsapp_draft'[\s\S]*?and pr\.due_at <= now\(\)\s+order by pr\.due_at asc\s+limit p_limit\s+for update skip locked/i)
    expect(queueSql).toContain('revoke execute on function public.process_due_payment_reminders(integer) from public, anon, authenticated;')
    expect(queueSql).toContain('grant execute on function public.process_due_payment_reminders(integer) to service_role;')
    expect(queueSql).not.toMatch(/insert\s+into\s+public\.email_log\s*\(/i)
    expect(queueSql).not.toMatch(/set\s+status\s*=\s*'sent'/i)
  })
})

const eventsSql = readFileSync(
  new URL('../../../supabase/migrations/0319_client_message_events_hardening.sql', import.meta.url),
  'utf8',
)

describe('client message events hardening (0319)', () => {
  it('revokes direct execution of processor and trigger functions from authenticated callers', () => {
    expect(eventsSql).toContain('revoke execute on function public.process_due_client_message_events(integer) from public, anon, authenticated;')
    expect(eventsSql).toContain('grant execute on function public.process_due_client_message_events(integer) to service_role;')
    for (const fn of [
      'trg_client_message_events_prevent_delete_fn()',
      'trg_client_message_events_update_guard_fn()',
      'trg_booking_client_message_events_fn()',
      'trg_damage_finding_client_message_events_fn()',
      'trg_payment_reminders_prevent_delete_fn()',
      'trg_payment_reminders_update_guard_fn()',
      'trg_invoice_payment_reminder_settled_fn()',
      'trg_booking_payment_reminder_completion_fn()',
    ]) {
      expect(eventsSql).toContain(`revoke all on function public.${fn} from public, anon, authenticated;`)
    }
  })

  it('isolates WhatsApp drafts, removes mock_sent inserts, and reschedules On Rent reminders', () => {
    const eventsCodeOnly = eventsSql
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n')
    expect(eventsCodeOnly).toMatch(/where e\.status = 'pending'\s+and e\.channel = 'whatsapp_draft'[\s\S]*?and e\.due_at <= now\(\)\s+order by e\.due_at asc\s+limit p_limit\s+for update of e skip locked/i)
    expect(eventsCodeOnly).not.toMatch(/insert\s+into\s+public\.email_log\s*\(/i)
    expect(eventsCodeOnly).not.toMatch(/mock_sent/i)
    expect(eventsCodeOnly).toContain("if NEW.stage in ('Booked', 'Packed', 'On Rent') and NEW.cancelled_at is null and NEW.return_at is not null then")
    expect(eventsCodeOnly).toContain("and (v_can_view_money or e.event_type <> 'damage_charge')")
    expect(eventsCodeOnly).toContain('Skipped stale return reminder after scheduled return time')
  })
})
