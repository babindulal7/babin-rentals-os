// @vitest-environment jsdom
/**
 * OS-BUG-02 — the global New Client dialog.
 *
 * Reported: "This client carries no idempotency key, so a retry could create a
 * second client with the same phone. Nothing was sent." The dialog called the
 * create action without the request key `createClient.validate` insists on, so
 * EVERY save was refused before anything was sent. Every test here runs the real
 * action's `validate` (only the network write is stubbed), so a missing key or a
 * mis-named field fails the way it fails in the browser.
 *
 * Synthetic data only: invented names, a number in the documented test range.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../Toast'
import { QuickCreateDialog } from '../QuickCreateDialog'
import { createClientConfig } from '../../../../actions/clients/createClient'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const calls: Array<Record<string, unknown>> = []
let outcome: Array<'ok' | Error> = []
let hold: Promise<void> | null = null

vi.mock('../../../../lib/auth', () => ({
  useAuth: () => ({ user: { id: 'user-1', name: 'Test Staff', role: 'Manager', isSharedDevice: false }, logout: vi.fn() }),
}))
vi.mock('../../../../lib/queries/clients', () => ({ findClientsByPhoneTail: vi.fn(async () => []) }))
vi.mock('../../../../actions/clients/createClient', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../../actions/clients/createClient')>()
  return {
    ...real,
    // The REAL validate runs; only the database write is replaced.
    createClient: vi.fn(async (input: Record<string, unknown>) => {
      real.createClientConfig.validate(input as never)
      calls.push(input)
      if (hold) await hold
      const next = outcome.shift() ?? 'ok'
      if (next !== 'ok') throw next
      return { clientId: 'db-id-1', clientCode: 'CL-1', name: String(input['name']), phone: String(input['phone']) }
    }),
  }
})

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

describe('QuickCreateDialog — New Client (OS-BUG-02)', () => {
  let container: HTMLDivElement
  let root: Root
  const onSuccess = vi.fn()
  const onClose = vi.fn()

  beforeEach(() => {
    calls.length = 0
    outcome = []
    hold = null
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
    vi.clearAllMocks()
  })

  const mount = () =>
    act(async () => {
      root.render(
        <MemoryRouter>
          <ToastProvider>
            <QuickCreateDialog isOpen actionId="client.new" onSuccess={onSuccess} onClose={onClose} />
          </ToastProvider>
        </MemoryRouter>,
      )
    })

  const type = async (el: Element | null, value: string) => {
    if (!el) throw new Error('field missing')
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    await act(async () => {
      Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  const byId = (id: string) => document.getElementById(id)
  const submit = () =>
    act(async () => {
      document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
  const click = (label: string | RegExp) =>
    act(async () => {
      const b = [...document.querySelectorAll('button')].find((x) => (typeof label === 'string' ? x.textContent?.trim() === label : label.test(x.textContent ?? '')))
      if (!b) throw new Error(`button ${String(label)} missing`)
      b.click()
    })
  const fillIndividual = async () => {
    await type(byId('client-name-input'), 'Test Person One')
    await type(byId('client-phone-input'), '9801234567')
  }

  it('sends one valid request key and every field the form collected, under the names the action reads', async () => {
    await mount()
    await click('Add PAN, email, address & notes')
    await fillIndividual()
    const extra = [...document.querySelectorAll('input, textarea')]
    await type(extra.find((e) => (e as HTMLInputElement).placeholder === '9-digit PAN') ?? null, '123456789')
    await type(extra.find((e) => (e as HTMLInputElement).type === 'email') ?? null, 'test.person@example.test')
    await type(extra.find((e) => (e as HTMLInputElement).placeholder?.startsWith('e.g. New Baneshwor')) ?? null, 'Test Street, Test City')
    await type(extra.find((e) => e.tagName === 'TEXTAREA') ?? null, 'synthetic note')
    await submit()

    expect(calls).toHaveLength(1)
    const sent = calls[0]!
    expect(String(sent['clientUuid'])).toMatch(UUID)
    expect(sent).toMatchObject({
      name: 'Test Person One',
      phone: '+9779801234567',
      clientType: 'Individual',
      email: 'test.person@example.test',
      panVat: '123456789',
      addressLine: 'Test Street, Test City',
      notes: 'synthetic note',
    })
    // Names the action does not read are never sent: they would be silently dropped.
    expect(sent).not.toHaveProperty('typeParent')
    expect(sent).not.toHaveProperty('panNumber')
    expect(sent).not.toHaveProperty('address')
    expect(onSuccess).toHaveBeenCalledTimes(1)
  })

  it('an Organisation states its organisation type (the database requires the pairing)', async () => {
    await mount()
    await click('Organisation')
    await type(byId('client-name-input'), 'Test Studio Pvt')
    await type(byId('client-phone-input'), '9801234568')
    await submit()
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ clientType: 'Organisation' })
    expect(String(calls[0]!['orgSubtype']).length).toBeGreaterThan(0)
    expect(onSuccess).toHaveBeenCalledTimes(1)
  })

  it('a failed save keeps the input, shows the cause apart from the phone field, and the retry reuses the SAME key', async () => {
    outcome = [new Error('Could not allocate a client code, so nothing was saved: connection reset')]
    await mount()
    await fillIndividual()
    await submit()
    expect(onSuccess).not.toHaveBeenCalled()
    expect((byId('client-name-input') as HTMLInputElement).value).toBe('Test Person One')
    expect((byId('client-phone-input') as HTMLInputElement).value).toBe('9801234567')
    const alert = document.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('connection reset')
    // An infrastructure failure must not be dressed up as a phone-number error.
    const phoneField = byId('client-phone-input')!.parentElement!.parentElement!
    expect(phoneField.contains(alert)).toBe(false)

    await submit()
    expect(calls).toHaveLength(2)
    expect(calls[1]!['clientUuid']).toBe(calls[0]!['clientUuid'])
    expect(onSuccess).toHaveBeenCalledTimes(1)
  })

  it('changing the client between attempts is a new intent and mints a new key', async () => {
    outcome = [new Error('boom')]
    await mount()
    await fillIndividual()
    await submit()
    await type(byId('client-phone-input'), '9801234569')
    await submit()
    expect(calls).toHaveLength(2)
    expect(calls[1]!['clientUuid']).not.toBe(calls[0]!['clientUuid'])
  })

  it('a double press while the first save is in flight sends one request', async () => {
    let release!: () => void
    hold = new Promise<void>((r) => { release = r })
    await mount()
    await fillIndividual()
    await submit()
    await submit()
    expect(calls).toHaveLength(1)
    release()
    await act(async () => { await Promise.resolve() })
    expect(calls).toHaveLength(1)
    expect(onSuccess).toHaveBeenCalledTimes(1)
  })

  it('typing is not wiped by a re-render of the dialog (no contextData supplied)', async () => {
    await mount()
    await type(byId('client-name-input'), 'Test Person One')
    await type(byId('client-phone-input'), '9801234567')
    await type(byId('client-name-input'), 'Test Person One B')
    expect((byId('client-phone-input') as HTMLInputElement).value).toBe('9801234567')
  })

  it('a malformed PAN is refused inline before anything is sent', async () => {
    await mount()
    await click('Add PAN, email, address & notes')
    await fillIndividual()
    await type([...document.querySelectorAll('input')].find((e) => e.placeholder === '9-digit PAN') ?? null, '12345')
    await submit()
    expect(calls).toHaveLength(0)
    expect(document.body.textContent).toContain('PAN/VAT must be exactly nine digits')
  })

  it('keeps the action contract the dialog depends on: validate refuses a missing key', () => {
    expect(() => createClientConfig.validate({ name: 'x', phone: '+9779801234567' } as never)).toThrow(/idempotency key/i)
  })
})
