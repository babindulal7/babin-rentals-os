// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'
import { SmartHoverTabs } from '../SmartHoverShell'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

it('uses one tab stop and supports arrows, wrapping, Home and End', async () => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  function Tabs() {
    const [active, setActive] = useState('info')
    return <SmartHoverTabs tabs={[{ id: 'info', label: 'Info' }, { id: 'history', label: 'History', count: 2 }, { id: 'notes', label: 'Notes' }]} active={active} onChange={setActive} />
  }
  try {
    await act(async () => root.render(<Tabs />))
    const tabs = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
    expect(tabs.map(tab => tab.tabIndex)).toEqual([0, -1, -1])
    await act(async () => tabs[0]!.focus())
    for (const [key, index] of [['ArrowLeft', 2], ['ArrowRight', 0], ['End', 2], ['Home', 0], ['ArrowRight', 1]] as const) {
      await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })))
      expect(document.activeElement).toBe(tabs[index])
      expect(tabs[index]!.getAttribute('aria-selected')).toBe('true')
      expect(tabs.filter(tab => tab.tabIndex === 0)).toHaveLength(1)
    }
    expect(tabs[1]!.getAttribute('aria-label')).toBe('History (2)')
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})
