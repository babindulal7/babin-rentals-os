import { describe, it, expect } from 'vitest'
import { renderEmailHtml } from '../templates'
import { escapeHtml, safeHttpsUrl, safeSenderEmail } from '../sanitize'

const XSS = '<img src=x onerror=alert(1)>'

const ALL_TEMPLATES = [
  'pickup_reminder',
  'pickup_receipt',
  'return_reminder',
  'late_return',
  'return_receipt',
  'damage_notice',
  'damage_charge',
  'payment_reminder',
  'morning_digest',
  'booking_confirmation',
  'quote_document',
  'invoice_document',
  'receipt_document',
  'rental_agreement',
  'test_template',
  'unknown_template',
]

describe('src/lib/email template sanitization and org footer (U-5 / U-6)', () => {
  it.each(ALL_TEMPLATES)('escapes untrusted text across %s', (template_id) => {
    const html = renderEmailHtml(
      {
        template_id,
        recipient_email: 'client@example.invalid',
        recipient_name: XSS,
        subject: XSS,
        data: {
          booking_no: XSS,
          quote_no: XSS,
          invoice_no: XSS,
          receipt_no: XSS,
          start_date: XSS,
          end_date: XSS,
          return_date: XSS,
          pickup_time: XSS,
          items_count: XSS,
          method: XSS,
          inspection_summary: XSS,
          charge_amount_display: XSS,
          outstanding_display: XSS,
          total_display: XSS,
          balance_display: XSS,
          statement_url: 'javascript:alert(1)',
          business_name: XSS,
          business_location: XSS,
          business_phone: XSS,
          sender_email: 'bad\r\nheader@example.invalid',
          role: XSS,
          target_date: XSS,
          bs_date: XSS,
          empty_message: XSS,
          can_view_money: true,
          has_scheduled_items: true,
          pickups: [{ booking_no: XSS, pickup_time: XSS, client_name: XSS, delivery_type: XSS }],
          returns: [{ booking_no: XSS, return_time: XSS, client_name: XSS }],
          overdue: [{ booking_no: XSS, days_overdue: XSS, client_name: XSS }],
          open_damage: [{ damage_type: XSS, severity: XSS, description: XSS, estimated_cost_paisa: 10000 }],
          shift_handovers: [{ shift_code: XSS, shift_date: XSS, from_user_name: XSS, notes: XSS }],
          payments_due: [{ invoice_no: XSS, client_name: XSS, outstanding_paisa: 10000 }],
        },
      },
      'en" onclick="alert(1)',
    )

    expect(html).not.toContain(XSS)
    expect(html).not.toContain('href="javascript:')
    expect(html).not.toContain('onclick="alert(1)')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).toContain('no-reply@babinrentals.com')
    expect(html).not.toContain('New Baneshwor')
    expect(html).not.toContain('+977-1-4780000')
  })

  it('uses approved org branding fields and escapes HTTPS query parameters', () => {
    const html = renderEmailHtml({
      template_id: 'payment_reminder',
      recipient_email: 'client@example.invalid',
      recipient_name: 'Sita',
      subject: 'Reminder',
      data: {
        booking_no: 'BK-1001',
        business_name: 'Babin Cinema Rentals',
        business_location: 'Boudha, Kathmandu',
        business_phone: '+977-9800000000',
        statement_url: 'https://app.babinrentals.com/statement?a=1&b=2',
      },
    })

    expect(html).toContain('<h1>Babin Cinema Rentals</h1>')
    expect(html).toContain('Babin Cinema Rentals · Boudha, Kathmandu · +977-9800000000')
    expect(html).toContain('href="https://app.babinrentals.com/statement?a=1&amp;b=2"')
  })

  it('rejects unsafe URLs and header-injection sender addresses', () => {
    expect(safeHttpsUrl('javascript:alert(1)')).toBeNull()
    expect(safeHttpsUrl('data:text/html,bad')).toBeNull()
    expect(safeHttpsUrl('http://example.invalid')).toBeNull()
    expect(safeHttpsUrl('https://user:pass@example.invalid')).toBeNull()
    expect(safeHttpsUrl('https://example.invalid/<bad>')).toBeNull()
    expect(safeSenderEmail('evil@example.invalid\r\nBcc: victim@example.invalid')).toBe('no-reply@babinrentals.com')
    expect(escapeHtml(`a&b<c>d"e'f`)).toBe('a&amp;b&lt;c&gt;d&quot;e&#39;f')
  })
})
