// @vitest-environment jsdom
/**
 * Sign-on-glass wording and name default — OP-5, 26 Oct 2026.
 *
 * The consent line used to say the signature was a "legally binding certification" and that
 * "IP telemetry and sign-on-glass credentials are permanently associated with booking N".
 * Only the signer's name and the time are stored (the drawn image is saved separately and
 * best-effort), nothing writes an IP, and whether a signature has legal effect is not for
 * this screen to assert. The receiver's name also defaulted to the client COMPANY.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { SignOnGlassModal } from '../modals/SignOnGlassModal'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

// jsdom has no canvas; the modal only needs getContext to return something falsy-safe.
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext

let container: HTMLDivElement
let root: Root

async function open(props: Partial<React.ComponentProps<typeof SignOnGlassModal>> = {}) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(
      <SignOnGlassModal
        isOpen
        onClose={vi.fn()}
        role="receiver"
        defaultName=""
        bookingNo="B-715"
        clientName="Sagarmatha Pictures Pvt. Ltd."
        deliveryType="Customer Pickup"
        onSignComplete={vi.fn()}
        {...props}
      />,
    )
  })
}

const nameInput = () => document.body.querySelector<HTMLInputElement>('input[aria-label="Signer Legal Full Name"]')
const dialogText = () => document.body.querySelector('[role="dialog"]')?.textContent ?? ''

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})
beforeEach(() => { document.body.innerHTML = '' })

describe('SignOnGlassModal — the consent line says only what is true', () => {
  it('claims no legal effect, no IP capture and no permanent credential association', async () => {
    await open()
    const text = dialogText()
    expect(text).not.toMatch(/legally binding/i)
    expect(text).not.toMatch(/IP telemetry/i)
    expect(text).not.toMatch(/permanently associated/i)
    expect(text).not.toMatch(/digitally certified/i)
  })

  it('states what is recorded: the signer name and the time, against this booking', async () => {
    await open({ bookingNo: 'B-715' })
    expect(dialogText()).toContain('Your name and the time of signing are recorded against booking B-715.')
  })
})

describe('SignOnGlassModal — the signer is a person, never the company or a role label', () => {
  it('leaves the receiver blank rather than defaulting to the client company', async () => {
    await open({ role: 'receiver', defaultName: '', clientName: 'Sagarmatha Pictures Pvt. Ltd.' })
    expect(nameInput()?.value).toBe('')
  })

  it('leaves the returning person blank rather than defaulting to the client company', async () => {
    await open({ role: 'returning', defaultName: '', clientName: 'Sagarmatha Pictures Pvt. Ltd.' })
    expect(nameInput()?.value).toBe('')
  })

  it('leaves warehouse staff blank rather than inventing "Warehouse Staff" when no operator name is known', async () => {
    await open({ role: 'warehouse', defaultName: '' })
    expect(nameInput()?.value).toBe('')
  })

  it('still uses a real name the caller passes, such as the signed-in operator', async () => {
    await open({ role: 'warehouse', defaultName: 'Ram Thapa' })
    expect(nameInput()?.value).toBe('Ram Thapa')
  })

  it('refuses to accept with no name, inline, and does not report a signature', async () => {
    const onSignComplete = vi.fn()
    await open({ role: 'receiver', defaultName: '', onSignComplete })
    const accept = [...document.body.querySelectorAll('button')].find((b) => /Accept/.test(b.textContent ?? ''))
    await act(async () => { accept?.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    expect(dialogText()).toContain('Please enter the signer legal name.')
    expect(onSignComplete).not.toHaveBeenCalled()
  })
})
