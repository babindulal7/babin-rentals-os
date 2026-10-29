import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchClientCollectors, fetchClientIdDocument } from '../queries/clients'

const mocks = vi.hoisted(() => ({ from: vi.fn(), document: vi.fn(), collectors: vi.fn(), eq: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: { from: mocks.from } }))

beforeEach(() => {
  vi.clearAllMocks()
  const doc = { select: vi.fn().mockReturnThis(), eq: mocks.eq, order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: mocks.document }
  mocks.eq.mockReturnValue(doc)
  mocks.from.mockImplementation((table: string) => {
    if (table === 'client_id_documents_v') return doc
    const collectors = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: mocks.collectors }
    return collectors
  })
})

describe('client identity query boundary', () => {
  it('asks the database for valid persisted IDs and preserves its masked number', async () => {
    mocks.document.mockResolvedValue({ data: {
      id: 'id-1', client_uuid: 'key', client_id: 'client-1', id_type: 'citizenship_card',
      id_number: '••••-••••', evidence_file_id: null, has_photo: true,
      expiry_date: null, verified_at: '2026-10-28', verified_by: 'staff', notes: null, created_at: '2026-10-28',
    }, error: null })
    const result = await fetchClientIdDocument('client-1')
    expect(mocks.eq).toHaveBeenCalledWith('is_valid', true)
    expect(result?.idNumber).toBe('••••-••••')
    expect(result?.evidenceFileId).toBeNull()
    expect(result?.hasPhoto).toBe(true)
    expect(mocks.from).toHaveBeenCalledWith('client_id_documents_v')
  })

  it('keeps ID read failures distinct from a first-time client with no document', async () => {
    mocks.document.mockResolvedValue({ data: null, error: { message: 'connection lost' } })
    await expect(fetchClientIdDocument('client-1')).rejects.toThrow('could not be checked')
    mocks.document.mockResolvedValue({ data: null, error: null })
    await expect(fetchClientIdDocument('client-1')).resolves.toBeNull()
  })

  it('keeps collector read failures distinct from an empty collector list', async () => {
    mocks.collectors.mockResolvedValue({ data: null, error: { message: 'connection lost' } })
    await expect(fetchClientCollectors('client-1')).rejects.toThrow('could not be loaded')
    mocks.collectors.mockResolvedValue({ data: [], error: null })
    await expect(fetchClientCollectors('client-1')).resolves.toEqual([])
  })
})
