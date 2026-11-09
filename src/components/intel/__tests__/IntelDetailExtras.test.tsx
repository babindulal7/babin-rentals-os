// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { IntelDetailExtras } from '../IntelDetailExtras'

vi.mock('../../../lib/queries/intelExtras', () => ({ loadIntelExtras: vi.fn().mockResolvedValue({ notes: [], fields: [] }) }))
;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

it('explains what is needed before saving a note or adding a field', async () => {
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<IntelDetailExtras entityType="client" entityId="c1" context="client-list" gateContext={{ role: 'Owner' }} actionContext={{ userId: 'u1', role: 'Owner' }} />))
    const save = Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Save note')!
    expect(save.disabled).toBe(true)
    expect(host.querySelector(`#${save.getAttribute('aria-describedby')}`)?.textContent).toContain('Enter a note')
    const note = host.querySelector<HTMLTextAreaElement>('textarea')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(note, 'Ready')
      note.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(save.disabled).toBe(false)
    expect(save.hasAttribute('aria-describedby')).toBe(false)
    await act(async () => Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Configure field')!.click())
    const add = Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Add field')!
    expect(add.disabled).toBe(true)
    expect(host.querySelector(`#${add.getAttribute('aria-describedby')}`)?.textContent).toContain('field key and label')
  } finally { await act(async () => root.unmount()); host.remove() }
})
