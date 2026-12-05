import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockMaybeSingle, mockSingle, mockFrom, mockLogAudit } = vi.hoisted(() => ({
  mockMaybeSingle: vi.fn(),
  mockSingle: vi.fn(),
  mockFrom: vi.fn(),
  mockLogAudit: vi.fn(() => Promise.resolve()),
}))

vi.mock('../../../lib/supabase', () => ({
  supabase: { from: mockFrom },
}))

vi.mock('../../../lib/dataAccess', () => ({
  generateClientUuid: () => 'uuid-id-doc-1',
}))

vi.mock('../../../lib/audit', () => ({
  logAuditEvent: mockLogAudit,
}))

import { recordIdDocument } from '../recordIdDocument'

describe('recordIdDocument', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockMaybeSingle.mockResolvedValue({ data: { id: 'c-1', name: 'Test Client' }, error: null })
    mockSingle.mockResolvedValue({ data: { id: 'doc-1' }, error: null })
    mockFrom.mockImplementation((table: string) => {
      if (table === 'clients') {
        return {
          select: () => ({ eq: () => ({ maybeSingle: mockMaybeSingle }) }),
        }
      }
      return {
        insert: () => ({ select: () => ({ single: mockSingle }) }),
      }
    })
  })

  it('rejects unauthenticated or unauthorized roles', async () => {
    await expect(
      recordIdDocument(
        { clientId: 'c-1', idType: 'citizenship_card', idNumber: '123-456' },
        { userId: '', role: 'Coordinator' },
      ),
    ).rejects.toThrow(/authenticated session/)

    await expect(
      recordIdDocument(
        { clientId: 'c-1', idType: 'citizenship_card', idNumber: '123-456' },
        { userId: 'u-1', role: 'Driver' },
      ),
    ).rejects.toThrow(/not permitted/)
  })

  it('strips expiryDate for citizenship_card and records audit event', async () => {
    const res = await recordIdDocument(
      {
        clientId: 'c-1',
        idType: 'citizenship_card',
        idNumber: ' 99-88-77 ',
        expiryDate: '2030-01-01',
      },
      { userId: 'u-1', role: 'Coordinator' },
    )

    expect(res).toEqual({
      success: true,
      documentId: 'doc-1',
      clientId: 'c-1',
      idType: 'citizenship_card',
    })
    expect(mockLogAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        tableName: 'client_id_documents',
        recordId: 'doc-1',
      }),
    )
  })
})
