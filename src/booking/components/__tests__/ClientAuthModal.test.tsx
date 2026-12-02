// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ClientAuthModal } from '../ClientAuthModal'
import { requestClientOtp } from '../../lib/clientAuthApi'

vi.mock('../../lib/clientAuthApi', () => ({
  requestClientOtp: vi.fn(),
  verifyClientOtp: vi.fn(),
}))

function Harness() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Sign in</button>
      <ClientAuthModal isOpen={open} onClose={() => setOpen(false)} onSuccess={() => {}} />
    </>
  )
}

describe('Client sign-in dialog', () => {
  let mount: HTMLElement
  let root: Root

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    mount = document.body.appendChild(document.createElement('div'))
    root = createRoot(mount)
  })

  afterEach(() => {
    act(() => root.unmount())
    mount.remove()
    vi.resetAllMocks()
    vi.unstubAllGlobals()
  })

  async function open() {
    await act(async () => root.render(<Harness />))
    const trigger = mount.querySelector('button')!
    trigger.focus()
    await act(async () => trigger.click())
    return trigger
  }

  it('labels the dialog and restores focus to Sign in on Escape', async () => {
    const signIn = await open()
    const dialog = document.querySelector<HTMLElement>('[role=dialog]')!
    const email = document.getElementById('auth-email-input')!
    const titleId = dialog.getAttribute('aria-labelledby')
    expect(titleId && document.getElementById(titleId)?.textContent).toBe('Client Sign In')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    email.focus()

    await act(async () => {
      email.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.querySelector('[role=dialog]')).toBeNull()
    await vi.waitFor(() => expect(document.activeElement).toBe(signIn))
  })

  it('moves focus to the verification field after a successful code request', async () => {
    vi.mocked(requestClientOtp).mockResolvedValue({ success: true, message: 'Code requested' })
    await open()
    const email = document.getElementById('auth-email-input') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(email, 'synthetic@example.invalid')
      email.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      email.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    expect(document.activeElement).toBe(document.getElementById('auth-otp-input'))
    expect(requestClientOtp).toHaveBeenCalledWith('synthetic@example.invalid')
  })
})
