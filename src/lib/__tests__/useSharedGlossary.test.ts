// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const cleanups: Array<() => void> = []
const {
  mockSubscribe,
  mockOn,
  mockChannel,
  mockRemoveChannel,
  mockReadGlossaryRevisions,
  mockApply,
  mockMerge,
} = vi.hoisted(() => {
  const mockSubscribe = vi.fn((cb: (status: string) => void) => {
    cb('SUBSCRIBED')
    return { id: 'sub' }
  })
  const mockOn = vi.fn(() => ({ subscribe: mockSubscribe }))
  const mockChannel = vi.fn(() => ({ on: mockOn }))
  const mockRemoveChannel = vi.fn(() => Promise.resolve())
  const mockReadGlossaryRevisions = vi.fn(() => Promise.resolve([]))
  const mockApply = vi.fn()
  const mockMerge = vi.fn()
  return {
    mockSubscribe,
    mockOn,
    mockChannel,
    mockRemoveChannel,
    mockReadGlossaryRevisions,
    mockApply,
    mockMerge,
  }
})

vi.mock('react', () => ({
  useEffect: (fn: () => void | (() => void)) => {
    const c = fn()
    if (typeof c === 'function') cleanups.push(c)
  },
}))

vi.mock('../supabase', () => ({
  supabase: {
    channel: mockChannel,
    removeChannel: mockRemoveChannel,
  },
}))

vi.mock('../glossarySync', () => ({
  readGlossaryRevisions: mockReadGlossaryRevisions,
}))

vi.mock('../glossaryStore', () => ({
  applyGlossaryRevisions: mockApply,
  mergeGlossaryRevisions: mockMerge,
}))

import { useSharedGlossary } from '../useSharedGlossary'

describe('useSharedGlossary', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    cleanups.length = 0
  })

  it('skips subscription when userId is null or role is Client', () => {
    useSharedGlossary(null, 'Owner')
    useSharedGlossary('u-1', 'Client')
    expect(mockApply).toHaveBeenCalledWith([])
    expect(mockChannel).not.toHaveBeenCalled()
  })

  it('subscribes for staff users and cleans up on unmount', async () => {
    useSharedGlossary('u-1', 'Manager')
    await Promise.resolve()
    expect(mockChannel).toHaveBeenCalledWith('approved-glossary-u-1')
    expect(mockOn).toHaveBeenCalled()
    expect(mockSubscribe).toHaveBeenCalled()
    expect(mockReadGlossaryRevisions).toHaveBeenCalled()
    expect(mockMerge).toHaveBeenCalled()

    cleanups.forEach((c) => c())
    expect(mockRemoveChannel).toHaveBeenCalled()
  })
})
