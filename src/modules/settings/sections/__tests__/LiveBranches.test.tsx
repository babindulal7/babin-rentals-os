// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { LiveBranchesPane } from '../LiveBranches'

const { listLiveBranches } = vi.hoisted(() => ({ listLiveBranches: vi.fn() }))
vi.mock('../../../../lib/queries/branches', () => ({ listLiveBranches }))

const branch = {
  id: 'b1', code: 'HQ', name: 'Real Branch', address: 'Real Road', phone: '123', isActive: true,
  warehouses: [{ id: 'w1', name: 'Real Store', code: 'W1', branchId: 'b1' }],
}

let root: Root | null = null
let container: HTMLDivElement
async function show(directory: boolean) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root!.render(<LiveBranchesPane directory={directory} />))
  return () => container.textContent ?? ''
}

afterEach(() => {
  act(() => root?.unmount())
  container.remove()
})

describe('LiveBranchesPane', () => {
  it('shows only stored facts and offers no Add Branch', async () => {
    listLiveBranches.mockResolvedValue([branch])
    const text = await show(true)
    expect(text()).toContain('Real Road')
    expect(text()).toContain('Real Store')
    expect(text()).not.toMatch(/revenue|utilization|add branch/i)
  })

  it('hides contact details from a role without the directory', async () => {
    listLiveBranches.mockResolvedValue([{ ...branch, address: '', phone: '' }])
    const text = await show(false)
    expect(text()).toContain('Real Store')
    expect(text()).not.toContain('Address')
  })

  it('shows the reason when the read fails', async () => {
    listLiveBranches.mockRejectedValue(new Error('Could not read the branches: refused'))
    const text = await show(true)
    expect(text()).toContain('refused')
  })
})
