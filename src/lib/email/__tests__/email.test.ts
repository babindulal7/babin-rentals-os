import { describe, it, expect, beforeEach } from 'vitest'
import {
  sendEmail,
  getMockEmailLogs,
  _resetMockEmailLogs,
} from '../client'
import { fetchEmailLogs } from '../../queries/emailLogs'
import { renderEmailHtml } from '../templates'

describe('Transactional email client & logging (T5-03)', () => {
  beforeEach(() => {
    _resetMockEmailLogs()
  })

  it('requires a templateId', async () => {
    // @ts-expect-error testing missing templateId
    await expect(sendEmail({})).rejects.toThrow('templateId is required')
  })

  it('dispatches email in mock mode and logs to mock email log', async () => {
    const result = await sendEmail({
      templateId: 'pickup_reminder',
      recipientEmail: 'client@example.com',
      entityType: 'booking',
      entityId: 'BK-0012',
    })

    expect(result.success).toBe(true)
    expect(result.status).toBe('mock_sent')
    expect(result.recipientEmail).toBe('client@example.com')
    expect(result.emailLogId).toBeDefined()

    const logs = getMockEmailLogs()
    expect(logs.length).toBe(1)
    expect(logs[0]?.templateId).toBe('pickup_reminder')
    expect(logs[0]?.recipientEmail).toBe('client@example.com')
    expect(logs[0]?.entityId).toBe('BK-0012')
    expect(logs[0]?.status).toBe('mock_sent')
  })

  it('fetches email logs with filtering and limit', async () => {
    await sendEmail({
      templateId: 'pickup_receipt',
      recipientUserId: '00000000-0000-4000-8000-00000000e001',
      recipientEmail: 'owner@babinrentals.com',
      entityId: 'BK-0001',
    })

    await sendEmail({
      templateId: 'damage_notice',
      recipientUserId: '00000000-0000-4000-8000-00000000c001',
      recipientEmail: 'client@example.com',
      entityId: 'BK-0002',
    })

    const allLogs = await fetchEmailLogs()
    expect(allLogs.length).toBe(2)

    const clientLogs = await fetchEmailLogs({
      recipientUserId: '00000000-0000-4000-8000-00000000c001',
    })
    expect(clientLogs.length).toBe(1)
    expect(clientLogs[0]?.templateId).toBe('damage_notice')

    const bookingLogs = await fetchEmailLogs({ entityId: 'BK-0001' })
    expect(bookingLogs.length).toBe(1)
    expect(bookingLogs[0]?.recipientEmail).toBe('owner@babinrentals.com')

    const limited = await fetchEmailLogs({ limit: 1 })
    expect(limited.length).toBe(1)
  })

  it('renders damage notice template with no money figures (Law 6, W23)', () => {
    const html = renderEmailHtml({
      template_id: 'damage_notice',
      recipient_email: 'client@example.com',
      recipient_name: 'Babin Client',
      subject: 'Equipment Condition Notice — BK-0010',
      data: {
        booking_no: 'BK-0010',
        status: 'Under Review',
      },
    })

    expect(html).toContain('Babin Rentals')
    expect(html).toContain('BK-0010')
    expect(html).toContain('Under Technical Review')
    expect(html).toContain('no-reply@babinrentals.com')
    // Law 6: no money amount in damage notice
    expect(html).not.toContain('Rs')
    expect(html).not.toContain('paisa')
  })

  it('renders pickup reminder and pickup receipt templates cleanly', () => {
    const pickupHtml = renderEmailHtml({
      template_id: 'pickup_reminder',
      recipient_email: 'client@example.com',
      recipient_name: 'Babin Client',
      subject: 'Pickup Reminder — BK-0015',
      data: {
        booking_no: 'BK-0015',
        start_date: '2026-11-01 10:00 NPT',
        end_date: '2026-11-03 18:00 NPT',
      },
    })

    expect(pickupHtml).toContain('BK-0015')
    expect(pickupHtml).toContain('Pickup Time:')
    expect(pickupHtml).toContain('2026-11-01')

    const receiptHtml = renderEmailHtml({
      template_id: 'pickup_receipt',
      recipient_email: 'client@example.com',
      recipient_name: 'Babin Client',
      subject: 'Pickup Receipt — BK-0015',
      data: {
        booking_no: 'BK-0015',
        start_date: '2026-11-01 10:00 NPT',
        end_date: '2026-11-03 18:00 NPT',
      },
    })

    expect(receiptHtml).toContain('Handover Completed')
  })
})
