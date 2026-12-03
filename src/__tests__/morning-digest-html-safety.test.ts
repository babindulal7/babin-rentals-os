import { describe, it, expect } from 'vitest'
import { escapeHtml, renderDigestHtml } from '../../supabase/functions/_shared/renderMorningDigest'
describe('morning digest HTML safety', () => {
  const attack = '<img src=x onerror=alert(1)> & "quoted"'
  const digest = {
    target_date: '2026-12-01',
    can_view_money: true,
    has_scheduled_items: true,
    pickups: [{ booking_no: attack, client_name: attack, delivery_type: attack, pickup_time: attack }],
    returns: [{ booking_no: attack, client_name: attack }],
    overdue: [{ booking_no: attack, client_name: attack }],
    open_damage: [{ description: attack, damage_type: attack, estimated_cost_paisa: 123456789 }],
    shift_handovers: [{ notes: attack, from_user_name: attack }],
    payments_due: [{ client_name: attack, invoice_no: attack, outstanding_paisa: 123456789 }],
  }
  it('escapes all untrusted text including names, notes and recipient fields', () => {
    const html = renderDigestHtml(digest, attack, 'Owner')
    expect(html).not.toContain('<img src=x')
    expect(html).toContain(escapeHtml(attack))
    expect(html).toContain('Payments Due Today')
  })
  it('escapes empty-state messages and recipient roles', () => {
    const html = renderDigestHtml({ empty_message: attack, has_scheduled_items: false }, attack, attack)
    expect(html).not.toContain('<img src=x')
    expect(html).toContain(escapeHtml(attack))
  })
  it.each(['Warehouse','Technician','Driver','Client','unknown'])('fails closed on money fields for %s', role => {
    const html = renderDigestHtml(digest, 'Staff', role)
    expect(html).not.toContain('Payments Due Today')
    expect(html).not.toContain('Estimated: Rs')
  })
  it('does not treat a string false as money permission', () => {
    expect(renderDigestHtml({...digest, can_view_money:'false'},'Staff','Owner')).not.toContain('Payments Due Today')
  })
})
