import { describe, it, expect, vi, beforeEach } from 'vitest'
import { recordIdDocument } from '../recordIdDocument'
import { createClientCollector, deactivateClientCollector } from '../manageCollector'
import { supabase } from '../../../lib/supabase'
import { logAuditEvent } from '../../../lib/audit'
import type { SystemRole } from '../../../types/database'

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
  newClientUuid: () => '00000000-0000-4000-8000-000000000001',
}))

vi.mock('../../../lib/audit', () => ({
  logAuditEvent: vi.fn().mockResolvedValue({ id: 'audit-1' }),
}))

describe('T2-12: Client ID on File and Authorized Collectors', () => {
  const CLIENT_ID = 'client-uuid-123'
  const USER_ID = 'user-uuid-456'

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('recordIdDocument (W50, W51)', () => {
    it('records a citizenship card with null expiry (W51: citizenship does not expire)', async () => {
      const mockInsert = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: { id: 'doc-uuid-1' },
            error: null,
          }),
        }),
      })

      vi.mocked(supabase.from).mockImplementation((table: string): any => {
        if (table === 'clients') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: CLIENT_ID, name: 'Sagarmatha Pictures' },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'client_id_documents') {
          return { insert: mockInsert }
        }
        return {}
      })

      const res = await recordIdDocument(
        {
          clientId: CLIENT_ID,
          idType: 'citizenship_card',
          idNumber: '27-01-79-12345',
          expiryDate: '2030-01-01', // Should be ignored because citizenship cards do not expire (W51)
          notes: 'Verified with original card',
        },
        // RULING 2026-12-20: O-72 (a). Warehouse may no longer record an ID document; Manager is used for this success path.
        { userId: USER_ID, role: 'Manager' },
      )

      expect(res.success).toBe(true)
      expect(res.documentId).toBe('doc-uuid-1')
      expect(res.idType).toBe('citizenship_card')

      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          client_id: CLIENT_ID,
          id_type: 'citizenship_card',
          id_number: '27-01-79-12345',
          expiry_date: null, // Null enforced per W51
          created_by: USER_ID,
        }),
      )
    })

    it('records a passport with its expiry date', async () => {
      const mockInsert = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: { id: 'doc-uuid-2' },
            error: null,
          }),
        }),
      })

      vi.mocked(supabase.from).mockImplementation((table: string): any => {
        if (table === 'clients') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: CLIENT_ID, name: 'Babin Dulal' },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'client_id_documents') {
          return { insert: mockInsert }
        }
        return {}
      })

      const res = await recordIdDocument(
        {
          clientId: CLIENT_ID,
          idType: 'passport',
          idNumber: 'PA1234567',
          expiryDate: '2029-05-15',
        },
        { userId: USER_ID, role: 'Coordinator' },
      )

      expect(res.success).toBe(true)
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          id_type: 'passport',
          id_number: 'PA1234567',
          expiry_date: '2029-05-15',
        }),
      )
    })

    it('refuses when ID number is missing', async () => {
      await expect(
        recordIdDocument(
          {
            clientId: CLIENT_ID,
            idType: 'citizenship_card',
            idNumber: '   ',
          },
          // RULING 2026-12-20: O-72 (a). Manager reaches the ID-number validation; Warehouse is refused earlier by the role gate.
          { userId: USER_ID, role: 'Manager' },
        ),
      ).rejects.toThrow('An ID document number is required.')
    })

    it('refuses for unauthenticated role', async () => {
      await expect(
        recordIdDocument(
          {
            clientId: CLIENT_ID,
            idType: 'citizenship_card',
            idNumber: '12345',
          },
          { userId: '', role: null as any },
        ),
      ).rejects.toThrow('an active authenticated session is required')
    })

    // RULING 2026-12-19 (R-1219.11, O-72): the floor does not record an ID document; collectors are a separate verb.
    it('refuses the floor: Warehouse and Technician do not record an ID document', async () => {
      for (const role of ['Warehouse', 'Technician'] as const) {
        await expect(
          recordIdDocument(
            { clientId: CLIENT_ID, idType: 'citizenship_card', idNumber: '12345' },
            { userId: USER_ID, role },
          ),
        ).rejects.toThrow('Not recorded — your role is not permitted to record a client ID document.')
      }
    })
  })

  // RULING 2026-12-20: O-72 (a). Only Owner, Admin, Manager and Coordinator may record a client ID document.
  // Warehouse, Technician and Driver are refused before any read or write. Accounts and Client are refused too.
  describe('recordIdDocument role gate (O-72 (a))', () => {
    const ID_NUMBER = '27-01-79-12345'
    const FIXED_REFUSAL = 'Not recorded — your role is not permitted to record a client ID document.'
    const PERMITTED_ROLES: SystemRole[] = ['Owner', 'Admin', 'Manager', 'Coordinator']
    const REFUSED_ROLES: SystemRole[] = ['Warehouse', 'Technician', 'Driver', 'Accounts', 'Client']

    function mockRecordPath() {
      const mockInsert = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: { id: 'doc-uuid-gate' },
            error: null,
          }),
        }),
      })

      vi.mocked(supabase.from).mockImplementation((table: string): any => {
        if (table === 'clients') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: CLIENT_ID, name: 'Gate Test Client' },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'client_id_documents') {
          return { insert: mockInsert }
        }
        return {}
      })

      return mockInsert
    }

    it.each(PERMITTED_ROLES)('allows %s to record a client ID document', async (role) => {
      const mockInsert = mockRecordPath()

      const res = await recordIdDocument(
        { clientId: CLIENT_ID, idType: 'passport', idNumber: ID_NUMBER, expiryDate: '2029-05-15' },
        { userId: USER_ID, role },
      )

      expect(res.success).toBe(true)
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({ created_by: USER_ID, id_type: 'passport' }),
      )
    })

    it.each(REFUSED_ROLES)('refuses %s before any read or write', async (role) => {
      const mockInsert = mockRecordPath()

      const err = await recordIdDocument(
        { clientId: CLIENT_ID, idType: 'citizenship_card', idNumber: ID_NUMBER },
        { userId: USER_ID, role },
      ).catch((e: unknown) => e)

      expect(err).toBeInstanceOf(Error)
      expect((err as Error).message).toBe(FIXED_REFUSAL)
      expect(supabase.from).not.toHaveBeenCalled()
      expect(mockInsert).not.toHaveBeenCalled()
      expect(logAuditEvent).not.toHaveBeenCalled()
    })
  })

  describe('createClientCollector (W28, W34)', () => {
    it('adds an authorized collector with name, phone, and role title', async () => {
      const mockInsert = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: { id: 'col-uuid-1' },
            error: null,
          }),
        }),
      })

      vi.mocked(supabase.from).mockImplementation((table: string): any => {
        if (table === 'clients') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: CLIENT_ID, name: 'Kathmandu Films' },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'client_collectors') {
          return { insert: mockInsert }
        }
        return {}
      })

      const res = await createClientCollector(
        {
          clientId: CLIENT_ID,
          name: 'Ram Thapa',
          phone: '+9779801234567',
          roleTitle: '1st AC',
          idType: 'driving_licence',
          idNumber: 'DL-998877',
        },
        { userId: USER_ID, role: 'Warehouse' },
      )

      expect(res.success).toBe(true)
      expect(res.collectorId).toBe('col-uuid-1')
      expect(res.name).toBe('Ram Thapa')

      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          client_id: CLIENT_ID,
          name: 'Ram Thapa',
          phone: '+9779801234567',
          role_title: '1st AC',
          id_type: 'driving_licence',
          id_number: 'DL-998877',
          is_active: true,
          created_by: USER_ID,
        }),
      )
    })

    it('refuses when collector name is missing', async () => {
      await expect(
        createClientCollector(
          {
            clientId: CLIENT_ID,
            name: '',
            phone: '+9779801234567',
          },
          { userId: USER_ID, role: 'Warehouse' },
        ),
      ).rejects.toThrow('Collector name is required.')
    })

    it('deactivates an authorized collector cleanly', async () => {
      const mockEq = vi.fn().mockResolvedValue({ error: null })
      const mockUpdate = vi.fn().mockReturnValue({ eq: mockEq })

      vi.mocked(supabase.from).mockImplementation((table: string): any => {
        if (table === 'client_collectors') {
          return { update: mockUpdate }
        }
        return {}
      })

      const res = await deactivateClientCollector('col-uuid-1', {
        userId: USER_ID,
        role: 'Manager',
      })

      expect(res.success).toBe(true)
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ is_active: false }),
      )
    })
  })
})
