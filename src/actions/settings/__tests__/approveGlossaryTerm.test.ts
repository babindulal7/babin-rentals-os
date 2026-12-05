import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  supabase: { rpc: mockRpc },
}))

import { GLOSSARY_TERMS } from '../../../lib/glossaryStore'
import { approveGlossaryTerm } from '../approveGlossaryTerm'

const VALID_UUID = '33333333-3333-4333-8333-333333333333'

describe('approveGlossaryTerm', () => {
  const sampleTerm = GLOSSARY_TERMS[0]!

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rejects unknown termKey and unauthorized roles', async () => {
    await expect(
      approveGlossaryTerm(
        { clientUuid: VALID_UUID, termKey: 'nonexistent.term.key', nepali: 'परीक्षण', expectedRevision: 0 },
        { userId: 'u-1', role: 'Owner' },
      ),
    ).rejects.toThrow(/existing glossary term/)

    await expect(
      approveGlossaryTerm(
        { clientUuid: VALID_UUID, termKey: sampleTerm.id, nepali: sampleTerm.ne, expectedRevision: 0 },
        { userId: 'u-1', role: 'Driver' },
      ),
    ).rejects.toThrow(/cannot perform/i)
  })

  it('calls approve_glossary_term RPC and returns verified revision', async () => {
    const revision = {
      term_key: sampleTerm.id,
      original_nepali: sampleTerm.ne,
      nepali: sampleTerm.ne,
      revision: 1,
    }
    mockRpc.mockResolvedValue({ data: revision, error: null })

    const out = await approveGlossaryTerm(
      {
        clientUuid: VALID_UUID,
        termKey: sampleTerm.id,
        nepali: sampleTerm.ne,
        expectedRevision: 0,
      },
      { userId: 'u-1', role: 'Owner' },
    )

    expect(mockRpc).toHaveBeenCalledWith('approve_glossary_term', {
      p_client_uuid: VALID_UUID,
      p_term_key: sampleTerm.id,
      p_nepali: sampleTerm.ne.trim(),
      p_expected_revision: 0,
    })
    expect(out).toEqual(revision)
  })
})
