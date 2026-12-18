import { escapeHtml } from '../_shared/renderMorningDigest.ts'

// Reject non-HTTPS, credential-bearing and control-character URLs; do not
// allow markup or email-header delimiters to reach URL attributes/headers.
export function safeHttpsUrl(value: unknown): string | null {
  if(typeof value !== 'string' || !value.trim() || /[\u0000-\u0020\u007f<>"\\]/.test(value)) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && url.hostname ? url.href : null
  } catch { return null }
}

export interface EmailPayloadData {
  template_id: string
  recipient_email: string
  recipient_name: string
  subject: string
  data: Record<string, unknown>
}

export function renderEmailHtml(payload: EmailPayloadData, language = 'en'): string {
  const { template_id, data } = payload
  const recipient_name = escapeHtml(payload.recipient_name)
  const subject = escapeHtml(payload.subject)
  const statementFallback = 'https://app.babinrentals.com/rentals/' + encodeURIComponent(String(data.booking_id ?? ''))
  const statementUrl = safeHttpsUrl(data.statement_url) || statementFallback
  const heroUrl = safeHttpsUrl(data.hero_image_url)
  const ctaUrl = safeHttpsUrl(data.cta_button_url) || 'https://book.babinrentals.com'
  const unsubscribeUrl = safeHttpsUrl(data.unsubscribe_url)
  const businessNameRaw =
    typeof data.business_name === 'string' && data.business_name.trim()
      ? data.business_name.trim()
      : 'Babin Rentals'
  const businessName = escapeHtml(businessNameRaw)
  const businessLocationRaw =
    typeof data.business_location === 'string' && data.business_location.trim()
      ? data.business_location.trim()
      : 'Kathmandu, Nepal'
  const businessPhoneRaw =
    typeof data.business_phone === 'string' && data.business_phone.trim()
      ? data.business_phone.trim()
      : ''
  const footerLine = escapeHtml(
    businessPhoneRaw
      ? `${businessNameRaw} · ${businessLocationRaw} · ${businessPhoneRaw}`
      : `${businessNameRaw} · ${businessLocationRaw} · babinrentals.com`,
  )
  const senderEmailRaw =
    typeof data.sender_email === 'string' && /^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/.test(data.sender_email.trim())
      ? data.sender_email.trim()
      : 'no-reply@babinrentals.com'
  const senderEmail = escapeHtml(senderEmailRaw)

  let mainBody = ''
  switch (template_id) {
    case 'pickup_reminder':
      mainBody = `
        <p>Dear ${recipient_name},</p>
        <p>This is a reminder that your rental gear for booking <strong>${escapeHtml(data.booking_no || '')}</strong> is ready for pickup.</p>
        <div style="background:#f4f5f7;padding:16px;border-radius:8px;margin:16px 0;">
          <p style="margin:4px 0;"><strong>Pickup Time:</strong> ${escapeHtml(data.start_date || 'As scheduled')}</p>
          <p style="margin:4px 0;"><strong>Return Scheduled:</strong> ${escapeHtml(data.end_date || 'As scheduled')}</p>
        </div>
        <p>Please remember to bring your valid government-issued ID for verification at handover.</p>
      `
      break

    case 'pickup_receipt':
      mainBody = `
        <p>Dear ${recipient_name},</p>
        <p>Your gear handover has been completed for booking <strong>${escapeHtml(data.booking_no || '')}</strong>.</p>
        <div style="background:#f4f5f7;padding:16px;border-radius:8px;margin:16px 0;">
          <p style="margin:4px 0;"><strong>Handover Completed:</strong> ${escapeHtml(data.start_date || 'Today')}</p>
          <p style="margin:4px 0;"><strong>Return Scheduled:</strong> ${escapeHtml(data.end_date || 'As scheduled')}</p>
        </div>
        <p>Please ensure all accessories and cables are returned together at the end of the rental period.</p>
      `
      break

    case 'return_reminder':
      mainBody = `
        <p>Dear ${recipient_name},</p>
        <p>This is a gentle reminder that booking <strong>${escapeHtml(data.booking_no || '')}</strong> is scheduled for return today.</p>
        <div style="background:#f4f5f7;padding:16px;border-radius:8px;margin:16px 0;">
          <p style="margin:4px 0;"><strong>Scheduled Return:</strong> ${escapeHtml(data.end_date || 'Today')}</p>
        </div>
        <p>Please return all items clean and complete to complete the return process smoothly.</p>
      `
      break

    case 'late_return':
      mainBody = `
        <p>Dear ${recipient_name},</p>
        <p style="color:#b91c1c;font-weight:600;">URGENT: Return Overdue</p>
        <p>The scheduled return window for booking <strong>${escapeHtml(data.booking_no || '')}</strong> has elapsed (grace period ended).</p>
        <p>Please bring the equipment to our Kathmandu store immediately or contact our coordination team.</p>
      `
      break

    case 'return_receipt':
      mainBody = `
        <p>Dear ${recipient_name},</p>
        <p>Your equipment return for booking <strong>${escapeHtml(data.booking_no || '')}</strong> has been processed.</p>
        <div style="background:#f4f5f7;padding:16px;border-radius:8px;margin:16px 0;">
          <p style="margin:4px 0;"><strong>Return Processed:</strong> ${escapeHtml(data.return_date || 'Today')}</p>
          <p style="margin:4px 0;"><strong>Condition Status:</strong> ${escapeHtml(data.inspection_summary || (data.has_flagged_items ? 'Returned with items flagged for review' : 'All items returned in good order'))}</p>
        </div>
        ${data.has_flagged_items ? '<p style="color:#b45309;">Flagged items are currently under review by our technical team. You will be notified once assessment is completed.</p>' : ''}
        <p>Thank you for choosing Babin Rentals.</p>
      `
      break

    case 'damage_notice':
      mainBody = `
        <p>Dear ${recipient_name},</p>
        <p>During the return inspection for booking <strong>${escapeHtml(data.booking_no || '')}</strong>, our technician identified an item requiring review.</p>
        <div style="background:#fef2f2;border:1px solid #fee2e2;padding:16px;border-radius:8px;margin:16px 0;">
          <p style="margin:4px 0;color:#991b1b;"><strong>Status:</strong> Under Technical Review</p>
          <p style="margin:4px 0;">Our workshop is assessing the equipment. No charges are applied until formal review is concluded.</p>
        </div>
        <p>We will contact you with any further updates once assessment completes.</p>
      `
      break

    case 'damage_charge':
      mainBody = `
        <p>Dear ${recipient_name},</p>
        <p>Following technical review of booking <strong>${escapeHtml(data.booking_no || '')}</strong>, the assessment for damaged/missing equipment has been finalized and approved.</p>
        <div style="background:#fef2f2;border:1px solid #fee2e2;padding:16px;border-radius:8px;margin:16px 0;">
          <p style="margin:4px 0;"><strong>Resolution:</strong> ${escapeHtml(data.description || data.damage_type || 'Approved Assessment')}</p>
          <p style="margin:4px 0;"><strong>Approved Charge:</strong> ${escapeHtml(data.charge_amount_display || (data.approved_amount ? `Rs ${data.approved_amount}` : 'Please contact store for invoice details.'))}</p>
        </div>
        <p>An updated invoice or statement reflecting this approved charge has been generated for your account.</p>
      `
      break

    case 'payment_reminder':
      mainBody = `
        <p>Dear ${recipient_name},</p>
        <p>This is a payment reminder regarding the outstanding balance on completed rental <strong>${escapeHtml(data.booking_no || '')}</strong>.</p>
        <div style="background:#fef2f2;border:1px solid #fee2e2;padding:16px;border-radius:8px;margin:16px 0;">
          <p style="margin:4px 0;color:#991b1b;font-size:16px;"><strong>Outstanding Balance:</strong> ${escapeHtml(data.outstanding_display || (data.outstanding_amount_display || (data.outstanding_amount ? `Rs ${data.outstanding_amount}` : 'Please contact store for invoice details.')))}</p>
          <p style="margin:4px 0;font-size:13px;color:#64748b;">Reminder #${(Number(data.sequence) || 0) + 1} · Please clear the balance at your earliest convenience.</p>
        </div>
        <p>Payment can be made via bank transfer, Fonepay / QR, or in person at our Kathmandu store.</p>
        <div style="margin:20px 0;">
          <a href="${escapeHtml(statementUrl)}" style="background:#1e293b;color:#ffffff;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600;display:inline-block;">View Statement</a>
        </div>
        <p>If you have already settled this balance, please disregard this reminder or send us your payment receipt so our accounts team can reconcile it immediately.</p>
      `
      break

    case 'test_template':
      mainBody = `
        <p>Hello ${recipient_name},</p>
        <p>This is a verified test email from the Babin Rentals notification service.</p>
        <p style="color:#15803d;">System health and SMTP dispatch are functioning normally.</p>
      `
      break

    case 'offer_campaign':
    case 'offer_test': {
      const heroImg = heroUrl
        ? `<div style="margin-bottom: 20px;"><img src="${escapeHtml(heroUrl)}" alt="Babin Rentals Special Offer" style="max-width: 100%; border-radius: 8px; display: block;" /></div>`
        : ''
      const bodyContent = data.body_markdown
        ? `<div style="white-space: pre-wrap; font-size: 15px; line-height: 1.6; color: #334155;">${escapeHtml(String(data.body_markdown))}</div>`
        : `<p>Dear ${recipient_name}, check out our latest equipment offer at Babin Rentals.</p>`
      const ctaBtn = `
        <div style="margin: 28px 0 16px 0;">
          <a href="${escapeHtml(ctaUrl)}" style="background: #0284c7; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 600; font-size: 15px; display: inline-block;">
            ${escapeHtml(data.cta_button_text || 'Book Gear Online')}
          </a>
        </div>
      `
      const unsubLink = unsubscribeUrl
        ? `<p style="margin-top: 24px; font-size: 12px; color: #94a3b8;">Don't want to receive promotional offers? <a href="${escapeHtml(unsubscribeUrl)}" style="color: #64748b; text-decoration: underline;">Unsubscribe from marketing emails</a>.</p>`
        : `<p style="margin-top: 24px; font-size: 12px; color: #94a3b8;">Marketing communication · Babin Rentals OS.</p>`
      mainBody = `
        ${heroImg}
        <h2 style="margin: 0 0 16px 0; font-size: 20px; font-weight: 700; color: #0f172a;">${subject}</h2>
        ${bodyContent}
        ${ctaBtn}
        ${unsubLink}
      `
      break
    }

    default:
      mainBody = `
        <p>Hello ${recipient_name},</p>
        <p>You have a new update regarding your rental account.</p>
      `
      break
  }

  return `
    <!DOCTYPE html>
    <html lang="${escapeHtml(language)}">
    <head>
      <meta charset="utf-8">
      <title>${subject}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; margin: 0; padding: 24px; background-color: #f8fafc; color: #1e293b; }
        .container { max-width: 580px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; }
        .header { background: #0f172a; padding: 24px; color: #ffffff; }
        .header h1 { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
        .header p { margin: 4px 0 0; font-size: 13px; color: #94a3b8; }
        .body { padding: 32px 24px; line-height: 1.6; font-size: 15px; }
        .footer { padding: 20px 24px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; line-height: 1.5; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>${businessName}</h1>
          <p>Professional Cinema & Audio Gear · Kathmandu, Nepal</p>
        </div>
        <div class="body">
          ${mainBody}
        </div>
        <div class="footer">
          <p style="margin: 0;">Sent automatically from <strong>${senderEmail}</strong>.</p>
          <p style="margin: 4px 0 0;">${footerLine}</p>
        </div>
      </div>
    </body>
    </html>
  `.trim()
}
