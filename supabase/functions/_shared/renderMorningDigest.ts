// All interpolated text from staff, bookings and database rows must be escaped.
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char] ?? char))
}

export function renderDigestHtml(digest: Record<string, unknown>, recipientName: string, recipientRole: string): string {
  const targetDate = escapeHtml(digest.target_date ?? '')
  const bsDate = escapeHtml(digest.bs_date ?? '')
  const canViewMoney = digest.can_view_money === true && ['owner', 'admin', 'manager', 'coordinator', 'accounts'].includes(recipientRole.toLowerCase())
  const emptyMessage = escapeHtml(digest.empty_message ?? 'Nothing scheduled today')
  const hasScheduledItems = Boolean(digest.has_scheduled_items)

  const pickups = Array.isArray(digest.pickups) ? (digest.pickups as Array<Record<string, unknown>>) : []
  const returns = Array.isArray(digest.returns) ? (digest.returns as Array<Record<string, unknown>>) : []
  const overdue = Array.isArray(digest.overdue) ? (digest.overdue as Array<Record<string, unknown>>) : []
  const openDamage = Array.isArray(digest.open_damage) ? (digest.open_damage as Array<Record<string, unknown>>) : []
  const shiftHandovers = Array.isArray(digest.shift_handovers) ? (digest.shift_handovers as Array<Record<string, unknown>>) : []
  const paymentsDue = Array.isArray(digest.payments_due) ? (digest.payments_due as Array<Record<string, unknown>>) : []

  const pickupsList = pickups.length > 0
    ? `<ul style="margin:8px 0;padding-left:20px;font-size:14px;line-height:1.6;">${pickups
        .map((p) => `<li><strong>${escapeHtml(p.booking_no ?? '')}</strong> — ${escapeHtml(p.pickup_time ?? '06:00')} · ${escapeHtml(p.client_name ?? 'Client')} (${escapeHtml(p.delivery_type ?? 'Pickup')})</li>`)
        .join('')}</ul>`
    : `<p style="margin:4px 0;color:#64748b;font-size:14px;font-style:italic;">None scheduled</p>`

  const returnsList = returns.length > 0
    ? `<ul style="margin:8px 0;padding-left:20px;font-size:14px;line-height:1.6;">${returns
        .map((r) => `<li><strong>${escapeHtml(r.booking_no ?? '')}</strong> — ${escapeHtml(r.return_time ?? '20:00')} · ${escapeHtml(r.client_name ?? 'Client')}</li>`)
        .join('')}</ul>`
    : `<p style="margin:4px 0;color:#64748b;font-size:14px;font-style:italic;">None scheduled</p>`

  const overdueList = overdue.length > 0
    ? `<ul style="margin:8px 0;padding-left:20px;font-size:14px;line-height:1.6;color:#b91c1c;">${overdue
        .map((o) => `<li><strong>${escapeHtml(o.booking_no ?? '')}</strong> — ${escapeHtml(o.days_overdue ?? 1)} day(s) overdue · ${escapeHtml(o.client_name ?? 'Client')}</li>`)
        .join('')}</ul>`
    : `<p style="margin:4px 0;color:#64748b;font-size:14px;font-style:italic;">None overdue</p>`

  const damageList = openDamage.length > 0
    ? `<ul style="margin:8px 0;padding-left:20px;font-size:14px;line-height:1.6;">${openDamage
        .map((d) => {
          const paisa = typeof d.estimated_cost_paisa === 'number' ? d.estimated_cost_paisa : null
          const costStr = canViewMoney && paisa != null ? ` · Estimated: Rs ${(paisa / 100).toLocaleString()}` : ''
          return `<li><strong>${escapeHtml(d.damage_type ?? 'Damage')}</strong> (${escapeHtml(d.severity ?? 'Notice')}) — ${escapeHtml(d.description ?? '')}${costStr}</li>`
        })
        .join('')}</ul>`
    : `<p style="margin:4px 0;color:#64748b;font-size:14px;font-style:italic;">None open</p>`

  const handoversList = shiftHandovers.length > 0
    ? `<ul style="margin:8px 0;padding-left:20px;font-size:14px;line-height:1.6;">${shiftHandovers
        .map((h) => `<li><strong>Shift ${escapeHtml(h.shift_code ?? 'A')}</strong> from ${escapeHtml(h.from_user_name ?? 'Staff')}: ${escapeHtml(h.notes ?? 'Pending acknowledgement')}</li>`)
        .join('')}</ul>`
    : `<p style="margin:4px 0;color:#64748b;font-size:14px;font-style:italic;">None pending</p>`

  const paymentsBlock = canViewMoney
    ? `
      <div style="margin-top:20px;">
        <h3 style="margin:0 0 8px;font-size:15px;color:#0f172a;border-bottom:1px solid #e2e8f0;padding-bottom:4px;">Payments Due Today (${paymentsDue.length})</h3>
        ${paymentsDue.length > 0
          ? `<ul style="margin:8px 0;padding-left:20px;font-size:14px;line-height:1.6;">${paymentsDue
              .map((pm) => {
                const paisa = typeof pm.outstanding_paisa === 'number' ? pm.outstanding_paisa : 0
                return `<li><strong>${escapeHtml(pm.invoice_no ?? '')}</strong> — ${escapeHtml(pm.client_name ?? 'Client')}: Rs ${(paisa / 100).toLocaleString()} (Due: ${escapeHtml(pm.due_date ?? '')})</li>`
              })
              .join('')}</ul>`
          : `<p style="margin:4px 0;color:#64748b;font-size:14px;font-style:italic;">None due today</p>`}
      </div>
    `
    : ''

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <title>Babin Rentals — Morning Digest</title>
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
          <h1>Babin Rentals</h1>
          <p>Morning Operational Digest · Kathmandu, Nepal</p>
        </div>
        <div class="body">
          <p>Good morning, ${escapeHtml(recipientName)}${recipientRole ? ` (${escapeHtml(recipientRole)})` : ''}.</p>
          <p style="margin-top:4px;color:#64748b;font-size:14px;">Operational Day: <strong>${bsDate ? `${bsDate} · ` : ''}${targetDate}</strong> (06:00 → 06:00 NPT)</p>

          ${!hasScheduledItems
            ? `<div style="background:#f8fafc;border:1px dashed #cbd5e1;padding:24px;border-radius:8px;text-align:center;margin:20px 0;">
                <p style="margin:0;font-size:16px;font-weight:600;color:#475569;">${emptyMessage}</p>
                <p style="margin:6px 0 0;font-size:13px;color:#94a3b8;">No movements, overdue returns, open damage, or pending shift handovers scheduled for today.</p>
              </div>`
            : `
              <div style="margin-top:20px;">
                <h3 style="margin:0 0 8px;font-size:15px;color:#0f172a;border-bottom:1px solid #e2e8f0;padding-bottom:4px;">Today's Pickups (${pickups.length})</h3>
                ${pickupsList}
              </div>

              <div style="margin-top:20px;">
                <h3 style="margin:0 0 8px;font-size:15px;color:#0f172a;border-bottom:1px solid #e2e8f0;padding-bottom:4px;">Today's Returns (${returns.length})</h3>
                ${returnsList}
              </div>

              <div style="margin-top:20px;">
                <h3 style="margin:0 0 8px;font-size:15px;color:#b91c1c;border-bottom:1px solid #fecaca;padding-bottom:4px;">Overdue Returns (${overdue.length})</h3>
                ${overdueList}
              </div>

              <div style="margin-top:20px;">
                <h3 style="margin:0 0 8px;font-size:15px;color:#0f172a;border-bottom:1px solid #e2e8f0;padding-bottom:4px;">Open Damage Cases (${openDamage.length})</h3>
                ${damageList}
              </div>

              <div style="margin-top:20px;">
                <h3 style="margin:0 0 8px;font-size:15px;color:#0f172a;border-bottom:1px solid #e2e8f0;padding-bottom:4px;">Pending Shift Handovers (${shiftHandovers.length})</h3>
                ${handoversList}
              </div>

              ${paymentsBlock}
            `}
        </div>
        <div class="footer">
          <p style="margin: 0;">Sent automatically from <strong>no-reply@babinrentals.com</strong>.</p>
          <p style="margin: 4px 0 0;">Babin Rentals OS · Kathmandu, Nepal</p>
        </div>
      </div>
    </body>
    </html>
  `.trim()
}
