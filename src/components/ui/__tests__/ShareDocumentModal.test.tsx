// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ShareDocumentModal } from '../ShareDocumentModal'
import { ToastProvider } from '../Toast'
import { rupees } from '../../../lib/money'
import { PRICED_DOC_RESTRICTED_REASON, NO_EMAIL_REASON } from '../../../lib/shareDocument'
import { NO_PHONE_REASON } from '../../../lib/whatsapp'
import type { SystemRole } from '../../../types/database'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const mockUser = { role: 'Owner' as SystemRole, id: 'u1', email: 'owner@babinrentals.com', fullName: 'Babin' }

vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({ user: mockUser }),
}))

describe('ShareDocumentModal (T3-16)', () => {
  let host: HTMLDivElement
  let root: Root

  const baseDoc = {
    docType: 'quote' as const,
    documentNo: 'QT-2026-0010',
    bookingId: 'bk-10',
    bookingNo: 'BK-2026-0010',
    entityId: 'bk-10',
    clientName: 'Himalayan Films',
    clientPhone: '9841000000',
    clientEmail: 'info@himalayan.np',
    pickupDate: '2026-09-12T06:00:00.000Z',
    returnDate: '2026-09-14T06:00:00.000Z',
    itemCount: 3,
    totalAmount: rupees(22600),
  }

  beforeEach(() => {
    mockUser.role = 'Owner'
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    host.remove()
  })

  it('renders all 4 share channels for Owner on a Quote', () => {
    act(() => {
      root.render(
        <ToastProvider>
          <ShareDocumentModal isOpen={true} onClose={() => {}} doc={baseDoc} />
        </ToastProvider>,
      )
    })

    const buttons = Array.from(document.body.querySelectorAll('button')).map((b) => b.textContent || '')
    expect(buttons.some((t) => t.includes('WhatsApp'))).toBe(true)
    expect(buttons.some((t) => t.includes('Email'))).toBe(true)
    expect(buttons.some((t) => t.includes('Print (A4)'))).toBe(true)
    expect(buttons.some((t) => t.includes('Copy text'))).toBe(true)
    expect(document.body.textContent).toContain('Rs 22,600')
  })

  it('places Email first for booking_confirmation (W20)', () => {
    act(() => {
      root.render(
        <ToastProvider>
          <ShareDocumentModal
            isOpen={true}
            onClose={() => {}}
            doc={{ ...baseDoc, docType: 'booking_confirmation' }}
          />
        </ToastProvider>,
      )
    })

    const buttons = Array.from(document.body.querySelectorAll('button')).filter((b) =>
      ['Email', 'WhatsApp', 'Print (A4)', 'Copy text'].some((lbl) => b.textContent?.includes(lbl)),
    )
    expect(buttons[0]?.textContent).toContain('Email')
    expect(buttons[1]?.textContent).toContain('WhatsApp')
  })

  it('blocks Warehouse from sharing priced documents (Law 6)', () => {
    mockUser.role = 'Warehouse'
    act(() => {
      root.render(
        <ToastProvider>
          <ShareDocumentModal isOpen={true} onClose={() => {}} doc={baseDoc} />
        </ToastProvider>,
      )
    })

    const alert = document.body.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain(PRICED_DOC_RESTRICTED_REASON)
    const buttons = Array.from(document.body.querySelectorAll('button')).map((b) => b.textContent || '')
    expect(buttons.some((t) => t.includes('WhatsApp'))).toBe(false)
    expect(buttons.some((t) => t.includes('Email'))).toBe(false)
    expect(document.body.textContent).not.toContain('22,600')
  })

  it('disables WhatsApp and Email with inline reasons when contacts are missing (Law 12)', () => {
    act(() => {
      root.render(
        <ToastProvider>
          <ShareDocumentModal
            isOpen={true}
            onClose={() => {}}
            doc={{ ...baseDoc, clientPhone: null, clientEmail: null }}
          />
        </ToastProvider>,
      )
    })

    const buttons = Array.from(document.body.querySelectorAll('button'))
    const waBtn = buttons.find((b) => b.textContent?.includes('WhatsApp'))
    const emailBtn = buttons.find((b) => b.textContent?.includes('Email'))
    expect(waBtn?.disabled).toBe(true)
    expect(emailBtn?.disabled).toBe(true)
    expect(document.body.textContent).toContain(NO_PHONE_REASON)
    expect(document.body.textContent).toContain(NO_EMAIL_REASON)
  })

  it('triggers Print (A4) cleanly', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {})
    act(() => {
      root.render(
        <ToastProvider>
          <ShareDocumentModal isOpen={true} onClose={() => {}} doc={baseDoc} />
        </ToastProvider>,
      )
    })

    const printBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Print (A4)'),
    )
    expect(printBtn).toBeTruthy()
    act(() => {
      printBtn?.click()
    })
    expect(printSpy).toHaveBeenCalledTimes(1)
    printSpy.mockRestore()
  })
})
