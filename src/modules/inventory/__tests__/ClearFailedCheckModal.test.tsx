// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true
const clear = vi.hoisted(() => vi.fn())
vi.mock('../../../actions/inventory/clearFailedCheck', () => ({ clearFailedCheck: clear }))
vi.mock('../../../lib/auth', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'Manager' } }) }))
vi.mock('../../../lib/network', () => ({ useNetwork: () => true }))
vi.mock('../../../components/ui/Toast', () => ({ useToast: () => ({ showSuccessToast: vi.fn() }) }))
const { ClearFailedCheckModal } = await import('../modals/ClearFailedCheckModal')

let root: Root
beforeEach(() => { clear.mockReset(); root = createRoot(document.body.appendChild(document.createElement('div'))) })
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = '' })
const press = () => act(async () => { [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'Clear Failed Check')!.click() })

describe('ClearFailedCheckModal (R-1223.6, O-111)', () => {
  it('shows the failure, keeps a refusal on screen, and retries under the same key', async () => {
    const onCleared = vi.fn()
    clear.mockRejectedValueOnce(new Error('No answer came back'))
    act(() => root.render(<ClearFailedCheckModal unit={{ id: 'unit-1', assetTag: 'FX3-01' }} failure="Dead line" onClose={vi.fn()} onCleared={onCleared} />))
    expect(document.body.textContent).toContain('Dead line')
    await press()
    expect(document.body.querySelector('[role="alert"]')?.textContent).toContain('No answer came back')
    expect(onCleared).not.toHaveBeenCalled()
    await press()
    expect(onCleared).toHaveBeenCalledTimes(1)
    expect(clear.mock.calls[1]![0].clientUuid).toBe(clear.mock.calls[0]![0].clientUuid)
  })
})
