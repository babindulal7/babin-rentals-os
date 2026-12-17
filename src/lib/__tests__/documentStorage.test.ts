import { describe, it, expect, vi, beforeEach } from 'vitest'
import { supabase } from '../supabase'
import {
  buildPdfByteArray,
  generateDocumentPdfBlob,
  uploadDocumentToStorage,
  generateAndStoreDocumentPdf,
  getDocumentSignedUrl,
  downloadDocumentFromStorage,
} from '../documentStorage'

// Mock supabase for tests
vi.mock('../supabase', () => ({
  supabase: {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'operator-1' } }, error: null }) },
    storage: {
      from: vi.fn(() => ({
        upload: vi.fn().mockResolvedValue({ data: { path: 'test/path.pdf' }, error: null }),
        createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: 'https://example.com/signed-url' }, error: null }),
        download: vi.fn().mockResolvedValue({ data: new Blob(['test']), error: null }),
        getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'https://example.com/public' } }),
      })),
    },
    from: vi.fn(() => ({
      update: vi.fn().mockResolvedValue({ error: null }),
      eq: vi.fn().mockReturnThis(),
    })),
  },
  IS_MOCK: false,
}))

describe('AUD-010: Document Storage & PDF Generation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. buildPdfByteArray & generateDocumentPdfBlob', () => {
    it('produces a valid binary PDF byte array with standard PDF structure', () => {
      const bytes = buildPdfByteArray([
        '### BABIN RENTALS OS',
        '## TAX INVOICE: INV-2026-0001',
        '---',
        'Document No: INV-2026-0001',
        'Client: Himalayan Films',
        'Total: NPR 45,000',
      ])

      expect(bytes).toBeInstanceOf(Uint8Array)
      expect(bytes.byteLength).toBeGreaterThan(150)

      const text = new TextDecoder().decode(bytes)
      expect(text.startsWith('%PDF-1.4\n')).toBe(true)
      expect(text.includes('/Type /Catalog')).toBe(true)
      expect(text.includes('/Type /Page')).toBe(true)
      expect(text.includes('/Font')).toBe(true)
      expect(text.includes('Helvetica')).toBe(true)
      expect(text.includes('stream')).toBe(true)
      expect(text.includes('endstream')).toBe(true)
      expect(text.includes('xref')).toBe(true)
      expect(text.includes('trailer')).toBe(true)
      expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
    })

    it('normalizes multi-byte unicode and special characters to single-byte ASCII', () => {
      const bytes = buildPdfByteArray([
        '### BABIN RENTALS OS — Cinema Gear',
        'Title: “Special” ‘Package’ • 100% Guaranteed',
        'Rate: रू 50,000 / ₹ 50,000',
        'Notes: Cafés & Crème — Kathmandu',
      ])

      const text = new TextDecoder().decode(bytes)
      expect(text).toContain('"Special"')
      expect(text).toContain("'Package'")
      expect(text).toContain('NPR 50,000')
      expect(text).toContain('Cafes & Creme')
      // All bytes in the stream must be valid single-byte ASCII printable characters or newlines
      for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i]!
        expect(b < 128).toBe(true)
      }
    })

    it('generates a typed PDF blob with correct MIME type', async () => {
      const blob = generateDocumentPdfBlob({
        documentNo: 'INV-2026-0042',
        title: 'Commercial Film Production Invoice',
        docType: 'Tax Invoice',
        party: 'Vision Production',
        bookingNo: 'B-715',
        lines: [
          { description: 'ARRI Alexa Mini LF Package', qty: 1, rate: 45000, total: 45000 },
          { description: 'NiSi Athena Prime Set', qty: 1, rate: 9000, total: 9000 },
        ],
        totalAmount: '54,000',
      })

      expect(blob).toBeInstanceOf(Blob)
      expect(blob.type).toBe('application/pdf')
      expect(blob.size).toBeGreaterThan(200)

      const text = await blob.text()
      expect(text).toContain('BABIN RENTALS OS')
      expect(text).toContain('INV-2026-0042')
      expect(text).toContain('TAX INVOICE')
      expect(text).toContain('ARRI Alexa Mini LF Package')
    })

    it('prints an unknown line amount as a dash, never as 0', async () => {
      const blob = generateDocumentPdfBlob({
        documentNo: 'Q-2026-0001',
        title: 'Quotation',
        docType: 'Quotation',
        lines: [{ description: 'Untariffed Camera', qty: 1 }],
      })

      const text = await blob.text()
      expect(text).toContain('Untariffed Camera')
      expect(text).not.toContain('  0 ')
    })
  })

  describe('2. uploadDocumentToStorage & signed URLs', () => {
    it('uploads a document to documents bucket and returns signed storage URL', async () => {
      const res = await uploadDocumentToStorage({
        docType: 'Quotation',
        documentNo: 'Q-2026-0881',
        content: 'Sample quotation binary payload',
      })

      expect(res.documentNo).toBe('Q-2026-0881')
      expect(res.docType).toBe('Quotation')
      expect(res.storagePath).toMatch(/^staff\/operator-1\/Q-2026-0881_.+\.pdf$/)
      expect(res.signedUrl).toBeDefined()
      expect(typeof res.signedUrl).toBe('string')
      expect(res.fileSizeBytes).toBeGreaterThan(0)

      // Verify file is retrievable from storage
      const download = await downloadDocumentFromStorage(res.storagePath)
      expect(download.error).toBeNull()
      expect(download.data).toBeDefined()
    })

    it('uses immutable versions rather than overwriting an earlier document', async () => {
      const payload = {
        docType: 'Rental Agreement',
        documentNo: 'RA-2026-0999',
        content: 'Original agreement terms',
      }

      const first = await uploadDocumentToStorage(payload)
      expect(first.storagePath).toMatch(/^staff\/operator-1\/RA-2026-0999_.+\.pdf$/)

      // Second call does not throw
      const second = await uploadDocumentToStorage(payload)
      expect(second.storagePath).not.toBe(first.storagePath)
      expect(second.signedUrl).toBeDefined()
    })
  })

  describe('3. generateAndStoreDocumentPdf end-to-end', () => {
    it('generates PDF and stores in Supabase Storage with signed URL in one call', async () => {
      const res = await generateAndStoreDocumentPdf({
        documentNo: 'INV-2026-1055',
        title: 'Equipment Rental Invoice — Everest Cine',
        docType: 'Tax Invoice',
        party: 'Everest Cine',
        bookingNo: 'B-720',
        totalAmount: '124,500',
        lines: [
          { description: 'Sony FX6 Cinema Camera', qty: 2, rate: 8000, total: 16000 },
          { description: 'Blazar Mantis Anamorphic Set', qty: 1, rate: 14000, total: 14000 },
        ],
      })

      expect(res.documentNo).toBe('INV-2026-1055')
      expect(res.docType).toBe('Tax Invoice')
      expect(res.storagePath).toMatch(/^staff\/operator-1\/INV-2026-1055_.+\.pdf$/)
      expect(res.fileSizeBytes).toBeGreaterThan(200)
      expect(res.signedUrl).toBeDefined()

      // Verify signed URL resolution
      const freshSignedUrl = await getDocumentSignedUrl(res.storagePath)
      expect(freshSignedUrl).toBeDefined()
      expect(typeof freshSignedUrl).toBe('string')
    })
  })
})

describe('SEC-01 secure document upload failures', () => {
  it('refuses uploads without a verified signed-in account', async () => {
    vi.mocked(supabase.auth.getUser).mockResolvedValueOnce({data:{user:null},error:null} as never)
    await expect(uploadDocumentToStorage({docType:'Quotation',documentNo:'Q-1',content:'bytes'})).rejects.toThrow('Sign in')
  })
  it('never creates buckets or treats upload errors as stored documents', async () => {
    vi.mocked(supabase.storage.from).mockReturnValueOnce({upload:vi.fn().mockResolvedValue({error:new Error('Forbidden')})} as never)
    await expect(uploadDocumentToStorage({docType:'Quotation',documentNo:'Q-1',content:'bytes'})).rejects.toThrow('Forbidden')
  })
  it('does not invent a viewing URL when signing fails', async () => {
    vi.mocked(supabase.storage.from).mockReturnValueOnce({
      upload:vi.fn().mockResolvedValue({error:null}),
      createSignedUrl:vi.fn().mockResolvedValue({data:null,error:new Error('Forbidden')}),
    } as never)
    await expect(uploadDocumentToStorage({docType:'Quotation',documentNo:'Q-1',content:'bytes'})).rejects.toThrow('secure viewing could not be confirmed')
  })
})
