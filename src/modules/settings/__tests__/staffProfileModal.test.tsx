// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

const load = vi.hoisted(() => vi.fn())
const save = vi.hoisted(() => vi.fn())
vi.mock('../../../lib/queries/staffProfile', async (real) => ({
  ...(await real<typeof import('../../../lib/queries/staffProfile')>()),
  fetchStaffProfile: load,
  saveStaffProfile: save,
}))
vi.mock('../../../components/ui/Toast', () => ({ useToast: () => ({ showSuccessToast: vi.fn() }) }))

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true
window.matchMedia = ((q: string) => ({ matches: false, media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia

const { StaffProfileModal } = await import('../sections/StaffProfileModal')

const profile = {
  userId: 'u-9', fullName: 'Ramesh Thapa', mobile: '9800000001', employeeCode: 'BR-009', department: 'Warehouse',
  role: 'Warehouse', branchId: 'b-1', jobTitle: 'Floor lead', reportingManagerId: null,
  weeklyHolidays: [6], workingSchedule: { sun: { start: '09:00', end: '17:00' } },
}
const loaded = { kind: 'ok', profile, branches: [{ id: 'b-1', name: 'Boudha' }], history: [{ id: 'h1', at: '2026-12-20T05:00:00Z', summary: 'Role changed from Driver to Warehouse' }] }

describe('StaffProfileModal', () => {
  let container: HTMLDivElement
  let root: Root
  const onSaved = vi.fn(), onClose = vi.fn()
  beforeEach(() => {
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
    load.mockReset().mockResolvedValue(loaded); save.mockReset().mockResolvedValue({ error: null }); onSaved.mockReset(); onClose.mockReset()
  })
  afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = '' })

  const open = async () => {
    await act(async () => root.render(<StaffProfileModal userId="u-9" managers={[{ id: 'u-1', name: 'Babin Dulal' }]} onClose={onClose} onSaved={onSaved} />))
    await act(async () => {})
  }
  const field = (label: string) => [...document.querySelectorAll('label')].find(l => l.textContent?.trim().startsWith(label))!
  const input = (label: string) => document.getElementById(field(label).htmlFor) as HTMLInputElement
  const type = (el: HTMLInputElement, value: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const press = (text: string) => act(async () => [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === text)!.click())

  it('shows the stored profile, the role and the change history', async () => {
    await open()
    expect(input('Full name').value).toBe('Ramesh Thapa')
    expect(input('Mobile').value).toBe('9800000001')
    expect(document.body.textContent).toContain('Permissions follow the role: Warehouse')
    expect(document.body.textContent).toContain('Role changed from Driver to Warehouse')
  })

  it('saves every field through the one write function, keeping the stored hours', async () => {
    await open()
    type(input('Mobile'), '9811111111')
    await press('Save profile')
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0]?.[0]).toMatchObject({ userId: 'u-9', mobile: '9811111111', fullName: 'Ramesh Thapa', weeklyHolidays: [6], workingSchedule: profile.workingSchedule })
    expect(save.mock.calls[0]?.[0].clientUuid).toBeTruthy()
    expect(onSaved).toHaveBeenCalled()
  })

  it('keeps the form open with the database reason when the save is refused, and retries with the same key', async () => {
    save.mockResolvedValue({ error: 'Employee code BR-001 is already used by another staff row.' })
    await open()
    await press('Save profile')
    await press('Save profile')
    expect(document.body.textContent).toContain('already used by another staff row')
    expect(onSaved).not.toHaveBeenCalled()
    expect(save.mock.calls[0]?.[0].clientUuid).toBe(save.mock.calls[1]?.[0].clientUuid)
  })

  it('shows a load failure with a retry instead of an empty form', async () => {
    load.mockResolvedValueOnce({ kind: 'error', message: 'Could not reach the server.' })
    await open()
    expect(document.body.textContent).toContain('Could not reach the server.')
    expect(document.querySelector('input')).toBeNull()
    await press('Retry')
    await act(async () => {})
    expect(input('Full name').value).toBe('Ramesh Thapa')
  })
})
