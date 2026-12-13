// @vitest-environment jsdom
/**
 * FREEBUFF 2026-12-13 regression for the Manager Approval routing card.
 *
 * The card used to write `localStorage` (`writeSettings`) and report success.
 * The routing is a shared business setting, so the other devices never saw it
 * and the green line lied. These tests pin the two halves of the contract:
 * the save goes through `saveSettings`, and a refused save says so and shows
 * no success.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ManagerApprovalRoutingCard } from '../sections/ManagerApprovalRoutingCard'

const { saveSettingsMock } = vi.hoisted(() => ({ saveSettingsMock: vi.fn() }))

vi.mock('../../../lib/settingsSync', () => ({ saveSettings: saveSettingsMock }))

vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({ user: { id: 'u-owner', name: 'Babin Shrestha', role: 'Owner' }, loading: false }),
}))

function buttonWithText(host: HTMLElement, text: string): HTMLButtonElement {
  const found = Array.from(host.querySelectorAll('button')).find((b) => (b.textContent ?? '').includes(text))
  if (!found) throw new Error(`No button containing ${JSON.stringify(text)}`)
  return found as HTMLButtonElement
}

describe('ManagerApprovalRoutingCard', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    localStorage.clear()
    saveSettingsMock.mockReset()
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  it('saves the shared setting through saveSettings and says so only then', async () => {
    saveSettingsMock.mockResolvedValue(undefined)
    await act(async () => {
      root.render(<ManagerApprovalRoutingCard />)
    })

    await act(async () => {
      buttonWithText(host, 'Route All to Owner').click()
    })

    expect(saveSettingsMock).toHaveBeenCalledTimes(1)
    expect(saveSettingsMock).toHaveBeenCalledWith({ managerApprovalRouting: 'owner_only' })
    expect(host.textContent).toContain('Approvals routed strictly to Owner')
  })

  it('shows the refusal inline and never a success line when the save fails', async () => {
    saveSettingsMock.mockRejectedValue(new Error('Only the Owner may change this setting.'))
    await act(async () => {
      root.render(<ManagerApprovalRoutingCard />)
    })

    await act(async () => {
      buttonWithText(host, 'Route All to Owner').click()
    })

    expect(saveSettingsMock).toHaveBeenCalledTimes(1)
    expect(host.textContent).toContain('Only the Owner may change this setting.')
    expect(host.textContent).not.toContain('Approvals routed strictly to Owner')
  })
})
