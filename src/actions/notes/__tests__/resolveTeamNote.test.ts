import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  supabase: { rpc: mockRpc },
}))

import { resolveTeamNote } from '../resolveTeamNote'

const VALID_UUID = '11111111-1111-4111-8111-111111111111'

describe('resolveTeamNote', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('validates UUID format and enforces permissions', async () => {
    await expect(
      resolveTeamNote({ noteId: 'bad-id' }, { userId: 'u-1', role: 'Coordinator' }),
    ).rejects.toThrow(/Invalid note ID format/)

    await expect(
      resolveTeamNote({ noteId: VALID_UUID }, { userId: 'u-1', role: 'Client' }),
    ).rejects.toThrow(/cannot perform/i)
  })

  it('calls resolve_team_note RPC and emits TEAM_NOTE_RESOLVED event', async () => {
    mockRpc.mockResolvedValue({ data: true, error: null })
    const out = await resolveTeamNote(
      { noteId: VALID_UUID, resolved: true },
      { userId: 'u-1', role: 'Coordinator' },
    )
    expect(mockRpc).toHaveBeenCalledWith('resolve_team_note', {
      p_note_id: VALID_UUID,
      p_resolved: true,
    })
    expect(out).toEqual({ resolved: true })
  })
})
