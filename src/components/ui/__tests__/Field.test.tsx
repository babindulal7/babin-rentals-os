// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { Field } from '../Field'
;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

function mount(node: React.ReactNode) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(node))
}

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('Field wiring', () => {
  it('points the label at the control and keeps a caller-chosen id', () => {
    mount(
      <Field label="Brand" id="record-brand">
        {(control) => <input {...control} />}
      </Field>,
    )
    const input = host.querySelector('input')!
    expect(input.id).toBe('record-brand')
    expect(host.querySelector('label')!.getAttribute('for')).toBe('record-brand')
    expect(host.querySelector('label')!.textContent).toBe('Brand')
  })

  it('a valid optional control gets an id and nothing that claims it is invalid or required', () => {
    mount(<Field label="Model">{(control) => <input {...control} />}</Field>)
    const input = host.querySelector('input')!
    expect(input.id).not.toBe('')
    expect(input.hasAttribute('aria-invalid')).toBe(false)
    expect(input.hasAttribute('aria-describedby')).toBe(false)
    expect(input.hasAttribute('aria-required')).toBe(false)
    expect(host.querySelector('[role="alert"]')).toBeNull()
  })

  it('an error marks the control invalid, describes it, and renders outside the label', () => {
    mount(
      <Field label="Brand" required error="Brand is required" id="record-brand">
        {(control) => <input {...control} />}
      </Field>,
    )
    const input = host.querySelector('input')!
    const alert = host.querySelector('[role="alert"]')!
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(input.getAttribute('aria-describedby')).toBe('record-brand-error')
    expect(alert.id).toBe('record-brand-error')
    expect(alert.textContent).toContain('Brand is required')
    // The accessible NAME must stay the caption — the message is a description.
    expect(host.querySelector('label')!.contains(alert)).toBe(false)
    expect(host.querySelector('label')!.textContent).toBe('Brand*')
    expect(host.querySelector('.ui-field')!.hasAttribute('data-invalid')).toBe(true)
  })

  it('shows the hint beside an error and describes the control with both, error first', () => {
    mount(
      <Field label="Phone" error="Enter a 10-digit mobile number" hint="Nepali mobile, 98XXXXXXXX" id="record-phone">
        {(control) => <input {...control} />}
      </Field>,
    )
    const input = host.querySelector('input')!
    expect(input.getAttribute('aria-describedby')).toBe('record-phone-error record-phone-hint')
    expect(host.querySelector('#record-phone-hint')!.textContent).toBe('Nepali mobile, 98XXXXXXXX')
  })

  it('required adds a hidden asterisk and aria-required on the control', () => {
    mount(
      <Field label="Category" required>
        {(control) => <select {...control} />}
      </Field>,
    )
    expect(host.querySelector('select')!.getAttribute('aria-required')).toBe('true')
    expect(host.querySelector('label span[aria-hidden="true"]')!.textContent).toBe('*')
  })
})

describe('Field structure variants', () => {
  it('group names a role=group from the caption and renders no <label>', () => {
    mount(
      <Field label="Tags" group id="bundle-tags">
        <button type="button">+ Add tag</button>
      </Field>,
    )
    const group = host.querySelector('[role="group"]')!
    const caption = host.querySelector('#bundle-tags-label')!
    expect(group.getAttribute('aria-labelledby')).toBe('bundle-tags-label')
    expect(caption.textContent).toBe('Tags')
    expect(host.querySelector('label')).toBeNull()
  })

  it('inline puts the control before its label on one row', () => {
    mount(
      <Field label="Rentable" orientation="inline" id="record-rental_enabled">
        {(control) => <input {...control} type="checkbox" />}
      </Field>,
    )
    const checkbox = host.querySelector('input')!
    const label = host.querySelector('label')!
    expect(checkbox.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(label.getAttribute('for')).toBe('record-rental_enabled')
  })

  it('labelAside renders beside the caption, not inside the label', () => {
    mount(
      <Field label="Description" labelAside="12 / 1000">
        {(control) => <textarea {...control} />}
      </Field>,
    )
    expect(host.textContent).toContain('12 / 1000')
    expect(host.querySelector('label')!.textContent).toBe('Description')
  })

  it('plain children render as given', () => {
    mount(
      <Field label="Name" id="plain">
        <input id="plain" />
      </Field>,
    )
    expect(host.querySelector('label')!.getAttribute('for')).toBe('plain')
    expect(host.querySelectorAll('input')).toHaveLength(1)
  })
})
