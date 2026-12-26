import { describe, it, expect } from 'vitest'
import {
  generateInvoicePdf,
  generateDocumentPdf,
  generateRentalAgreementPdf,
  generatePackingListPdf,
  generateReturnReportPdf,
  organizePackingListItems,
  formatAdWithBs,
  DEFAULT_RENTAL_AGREEMENT_TERMS,
  type InvoicePdfData,
  type PackingListPdfData,
  type ReturnReportPdfData,
  type RentalAgreementPdfData,
} from '../generatePdf'
import { rupees } from '../../money'

describe('generatePdf', () => {
  describe('generateDocumentPdf', () => {
    const quotation = {
      documentNo: 'quote-booking-uuid-q1',
      title: 'Quotation · BK-2026-0042',
      docType: 'Contract',
      clientName: 'Annapurna Pictures',
      bookingNo: 'BK-2026-0042',
      lines: [
        { description: 'RED KOMODO 6K', quantity: 1, rentalDays: 2, ratePaisa: rupees(9000), totalPaisa: rupees(18000) },
        { description: 'DZOFilm Vespid Prime Set', quantity: 1, rentalDays: 2, ratePaisa: rupees(6000), totalPaisa: rupees(12000) },
      ],
    }

    it('prints the itemised lines and the money summary for a quotation', () => {
      const text = new TextDecoder().decode(generateDocumentPdf({
        ...quotation,
        totals: { subtotalPaisa: rupees(30000), totalPaisa: rupees(33900), depositPaisa: rupees(35000) },
      }))

      expect(text).toContain('DESCRIPTION')
      expect(text).toContain('RED KOMODO 6K')
      expect(text).toContain('DZOFilm Vespid Prime Set')
      expect(text).toContain('Subtotal:')
      expect(text).toContain('Rs 30,000')
      expect(text).toContain('TOTAL AMOUNT:')
      expect(text).toContain('Rs 33,900')
      expect(text).toContain('Security Deposit')
      expect(text).toContain('Rs 35,000')
    })

    it('prints no line table and no money rows when the caller supplies neither', () => {
      const text = new TextDecoder().decode(generateDocumentPdf({ ...quotation, lines: [] }))

      expect(text).toContain('BK-2026-0042')
      expect(text).not.toContain('RED KOMODO 6K')
      expect(text).not.toContain('Subtotal:')
      expect(text).not.toContain('TOTAL AMOUNT:')
    })

    it('prints only the total when the subtotal is not known', () => {
      const text = new TextDecoder().decode(generateDocumentPdf({
        ...quotation,
        lines: [],
        totals: { totalPaisa: rupees(33900) },
      }))

      expect(text).toContain('TOTAL AMOUNT:')
      expect(text).toContain('Rs 33,900')
      expect(text).not.toContain('Subtotal:')
    })

    it('prints all 13 lines and the whole money breakdown on one or more pages', () => {
      const text = new TextDecoder().decode(generateDocumentPdf({
        ...quotation,
        lines: Array.from({ length: 13 }, (_, i) => ({
          description: `Gear Item #${i + 1}`,
          quantity: 1,
          rentalDays: 2,
          ratePaisa: rupees(1000),
          totalPaisa: rupees(2000),
        })),
        totals: {
          subtotalPaisa: rupees(26000),
          discountPaisa: rupees(2600),
          discountPercent: 10,
          taxablePaisa: rupees(23400),
          vatPercent: 13,
          vatPaisa: rupees(3042),
          totalPaisa: rupees(26442),
          depositPaisa: rupees(35000),
        },
      }))

      for (let i = 1; i <= 13; i += 1) expect(text).toContain(`Gear Item #${i}`)
      expect(text).not.toContain('more line(s)')
      expect(text).toContain('Subtotal:')
      expect(text).toContain('Discount \\(10%\\):')
      expect(text).toContain('Taxable Amount:')
      expect(text).toContain('VAT \\(13%\\):')
      expect(text).toContain('Security Deposit')
      expect(text).toContain('TOTAL AMOUNT:')
      expect(text).toContain('Rs 26,442')
    })

    it('prints every one of 41 lines and pages the table instead of truncating it', () => {
      const text = new TextDecoder().decode(generateDocumentPdf({
        ...quotation,
        lines: Array.from({ length: 41 }, (_, i) => ({
          description: `Gear Item #${i + 1}`,
          quantity: 1,
          rentalDays: 1,
          ratePaisa: rupees(1000),
          totalPaisa: rupees(1000),
        })),
        totals: { subtotalPaisa: rupees(41000), totalPaisa: rupees(41000) },
      }))

      for (let i = 1; i <= 41; i += 1) expect(text).toContain(`Gear Item #${i}`)
      expect(text).not.toContain('more line(s)')
      expect(text).toContain('Page 1 of 2')
      expect(text).toContain('Page 2 of 2')
    })

    it('wraps a long equipment name and prints all of it, without an ellipsis', () => {
      const longName =
        'ARRI Alexa 35 Camera Body with Super35 Production Camera and Electronic Viewfinder'
      const text = new TextDecoder().decode(generateDocumentPdf({
        ...quotation,
        lines: [{ description: longName, quantity: 1, rentalDays: 1, ratePaisa: rupees(1000), totalPaisa: rupees(1000) }],
      }))

      expect(text).not.toContain('...')
      expect(text).toContain('ARRI Alexa 35 Camera Body with Super35')
      expect(text).toContain('Production Camera and Electronic Viewfinder')
    })

    it('prints an unknown line amount as an em dash and never as Rs 0', () => {
      const text = new TextDecoder().decode(generateDocumentPdf({
        ...quotation,
        lines: [{ description: 'Untariffed Camera', quantity: 1, ratePaisa: null, totalPaisa: null }],
      }))

      expect(text).toContain('Untariffed Camera')
      expect(text).toContain('—')
      expect(text).not.toContain('Rs 0')
    })

    it('keeps a real zero distinct from an unknown amount', () => {
      const text = new TextDecoder().decode(generateDocumentPdf({
        ...quotation,
        lines: [{ description: 'Included Accessory', quantity: 1, rentalDays: 2, ratePaisa: rupees(0), totalPaisa: rupees(0) }],
        totals: { subtotalPaisa: rupees(0), totalPaisa: rupees(0) },
      }))

      expect(text).toContain('Rs 0')
      expect(text).not.toContain('Rs 0' + 'Rs 0')
    })

    it('does not invent a rental period or a VAT rate it was not given', () => {
      const text = new TextDecoder().decode(generateDocumentPdf({
        ...quotation,
        lines: [{ description: 'Gear Without Days', quantity: 1, ratePaisa: rupees(1000), totalPaisa: rupees(1000) }],
        totals: { vatPaisa: rupees(130), totalPaisa: rupees(1130) },
      }))

      expect(text).toContain('Gear Without Days')
      expect(text).toContain('VAT:')
      expect(text).not.toContain('13%')
    })
  })

  describe('generateInvoicePdf', () => {
    const basicInvoice: InvoicePdfData = {
      client: { name: 'Test Client' }, lines: [], subtotalPaisa: rupees(1000),
      taxablePaisa: rupees(1000), vatPaisa: rupees(130), totalPaisa: rupees(1130),
    }

    it('refuses an invoice without a saved business name instead of inventing one', () => {
      expect(() => generateInvoicePdf(basicInvoice)).toThrow(/organisation name/i)
    })

    it('refuses a VAT-bearing invoice without a saved VAT/PAN', () => {
      expect(() => generateInvoicePdf({ ...basicInvoice, company: { name: 'Recorded Rentals' } })).toThrow(/VAT\/PAN/i)
    })

    it('omits unset VAT/PAN and optional contacts when no VAT is charged', () => {
      const text = new TextDecoder().decode(generateInvoicePdf({ ...basicInvoice, vatPaisa: rupees(0), company: { name: 'Recorded Rentals' } }))
      expect(text).not.toContain('PAN/VAT:')
      expect(text).not.toContain('601234567')
      expect(text).not.toContain('Kathmandu, Nepal')
    })

    it('prints supplied business details without adding invented contact details or a tagline', () => {
      const text = new TextDecoder().decode(generateInvoicePdf({
        ...basicInvoice,
        company: { name: 'Recorded Rentals', panVat: '123456789', phone: '+977 9801234567', description: 'Saved business description' },
      }))
      expect(text).toContain('Recorded Rentals')
      expect(text).toContain('PAN/VAT: 123456789')
      expect(text).toContain('+977 9801234567')
      expect(text).toContain('Saved business description')
      expect(text).not.toContain('601234567')
      expect(text).not.toContain('4400000')
      expect(text).not.toContain('Kathmandu, Nepal')
      expect(text).not.toContain('Professional Camera, Lighting')
    })

    it('prints project name on invoice when provided (B52, T3-26)', () => {
      const bytes = generateInvoicePdf({
        ...basicInvoice,
        company: { name: 'Recorded Rentals' },
        vatPaisa: rupees(0),
        project: 'Kathmandu Diaries — music video',
      })
      const text = new TextDecoder().decode(bytes)
      expect(text).toContain('Project:')
      expect(text).toContain('Kathmandu Diaries')
    })

    it('produces valid PDF 1.4 binary bytes with standard structure', () => {
      const data: InvoicePdfData = {
        invoiceNo: 'INV-2026-0001',
        status: 'Sent',
        issueDateAd: '2026-09-18',
        dueDateAd: '2026-09-25',
        bookingNo: 'B-715',
        client: {
          name: 'Himalayan Films Pvt Ltd',
          phone: '+977-9800000000',
          email: 'production@himalayanfilms.com',
          panVat: '600123456',
        },
        company: {
          name: 'Babin Rentals Kathmandu',
          panVat: '123456789',
        },
        lines: [
          {
            description: 'RED KOMODO 6K Cinema Package',
            serialNo: 'SN-RED-KOM-001',
            quantity: 1,
            rentalDays: 3,
            ratePaisa: rupees(15000),
            totalPaisa: rupees(45000),
          },
          {
            description: 'Blazar Mantis Anamorphic 5-Lens Set',
            serialNo: 'SN-LENS-MANTIS-01',
            quantity: 1,
            rentalDays: 3,
            ratePaisa: rupees(12000),
            totalPaisa: rupees(36000),
          },
        ],
        subtotalPaisa: rupees(81000),
        discountPercent: 10,
        discountPaisa: rupees(8100),
        taxablePaisa: rupees(72900),
        vatPercent: 13,
        vatPaisa: rupees(9477),
        totalPaisa: rupees(82377),
        paidPaisa: rupees(30000),
        outstandingPaisa: rupees(52377),
        notes: 'Net 7 days. Return in clean condition.',
      }

      const bytes = generateInvoicePdf(data)

      expect(bytes).toBeInstanceOf(Uint8Array)
      expect(bytes.byteLength).toBeGreaterThan(500)

      const text = new TextDecoder().decode(bytes)

      // 1. PDF 1.4 Header
      expect(text.startsWith('%PDF-1.4\n')).toBe(true)

      // 2. Objects & Structure
      expect(text).toContain('/Type /Catalog')
      expect(text).toContain('/Type /Pages')
      expect(text).toContain('/Type /Page')
      expect(text).toContain('/MediaBox [0 0 595.28 841.89]') // A4
      expect(text).toContain('/BaseFont /Helvetica')
      expect(text).toContain('/BaseFont /Helvetica-Bold')
      expect(text).toContain('/BaseFont /Courier')

      // 3. Content assertions
      expect(text).toContain('Babin Rentals Kathmandu')
      expect(text).toContain('INV-2026-0001')
      expect(text).toContain('Himalayan Films Pvt Ltd')
      expect(text).toContain('RED KOMODO 6K')
      expect(text).toContain('SN-RED-KOM-001')
      expect(text).toContain('B-715')

      // 4. Cross-reference & Trailer byte-accuracy
      expect(text).toContain('xref\n0 ')
      expect(text).toContain('trailer\n<<')
      expect(text).toContain('/Root 1 0 R')
      expect(text).toContain('startxref\n')
      expect(text.trimEnd().endsWith('%%EOF')).toBe(true)

      // Assert that startxref byte offset in the file points directly to 'xref\n'
      const startXrefMatch = text.match(/startxref\s+(\d+)\s+%%EOF/)
      expect(startXrefMatch).not.toBeNull()
      const startXrefPos = Number(startXrefMatch![1])
      const xrefSlice = new TextDecoder().decode(bytes.slice(startXrefPos, startXrefPos + 4))
      expect(xrefSlice).toBe('xref')
    })

    it('handles zero VAT percent dynamically and prints every invoice line over multiple pages', () => {
      const overflowData: InvoicePdfData = {
        invoiceNo: 'INV-2026-0099',
        status: 'Sent',
        bookingNo: 'BK-999',
        client: { name: 'Large Project Crew' },
        company: { name: 'Recorded Rentals', panVat: '123456789' },
        lines: Array.from({ length: 40 }, (_, i) => ({
          description: `Gear Item #${i + 1}`,
          quantity: 1,
          rentalDays: 1,
          ratePaisa: rupees(1000),
          totalPaisa: rupees(1000),
        })),
        subtotalPaisa: rupees(15000),
        taxablePaisa: rupees(15000),
        vatPercent: 0,
        vatPaisa: rupees(0),
        totalPaisa: rupees(15000),
      }

      const bytes = generateInvoicePdf(overflowData)
      const text = new TextDecoder().decode(bytes)

      expect(text).toContain('VAT \\(0%\\):')
      expect(text).toContain('Gear Item #1')
      expect(text).toContain('Gear Item #40')
      expect(text).toContain('Page 1 of')
      expect(text).not.toContain('more items included in totals')
    })

    it('handles Draft invoices with no invoice_no cleanly', () => {
      const draftData: InvoicePdfData = {
        invoiceNo: null,
        status: 'Draft',
        bookingNo: 'B-720',
        client: { name: 'Everest Cine' },
        company: { name: 'Recorded Rentals', panVat: '123456789' },
        lines: [
          {
            description: 'Sony FX3 Cinema Camera',
            quantity: 1,
            totalPaisa: rupees(5000),
          },
        ],
        subtotalPaisa: rupees(5000),
        taxablePaisa: rupees(5000),
        vatPaisa: rupees(650),
        totalPaisa: rupees(5650),
      }

      const bytes = generateInvoicePdf(draftData)
      const text = new TextDecoder().decode(bytes)

      expect(text).toContain('DRAFT INVOICE')
      expect(text).toContain('DRAFT')
      expect(text).toContain('NO NUMBER')
      expect(text).toContain('Everest Cine')
      expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
    })
  })

  describe('generateDocumentPdf', () => {
    it('generates an A4 commercial document PDF', () => {
      const bytes = generateDocumentPdf({
        documentNo: 'DOC-2026-0099',
        title: 'Equipment Rental Agreement — Alpha Productions',
        docType: 'Rental Agreement',
        clientName: 'Alpha Productions',
        bookingNo: 'B-730',
        contentParagraphs: [
          'The customer agrees to maintain the equipment in good working order.',
          'Loss or damage will be charged at current replacement cost.',
        ],
      })

      expect(bytes).toBeInstanceOf(Uint8Array)
      const text = new TextDecoder().decode(bytes)

      expect(text.startsWith('%PDF-1.4\n')).toBe(true)
      expect(text).toContain('RENTAL AGREEMENT')
      expect(text).toContain('DOC-2026-0099')
      expect(text).toContain('Alpha Productions')
      expect(text).toContain('The customer agrees to maintain the equipment')
      expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
    })
  })

  describe('generatePackingListPdf (T2-08, 27 Jul hierarchy rule)', () => {
    it('organizes items parent-first with children nested underneath and loose items trailing', () => {
      const items = [
        { id: 'loose-1', name: 'Tripod 75mm', quantity: 1, parentLineId: null },
        { id: 'parent-1', name: 'RED V-Raptor Camera Package', quantity: 1, isParent: true, parentLineId: null },
        { id: 'child-1', name: 'RED V-Raptor Body', serialNo: 'RAP-001', quantity: 1, parentLineId: 'parent-1' },
        { id: 'child-2', name: 'DSMC3 RED Touch 7.0 Monitor', serialNo: 'MON-101', quantity: 1, parentLineId: 'parent-1' },
        { id: 'loose-2', name: 'Aputure 600d Light', quantity: 2, parentLineId: null },
      ]

      const organized = organizePackingListItems(items)

      expect(organized.map((i) => i.id)).toEqual([
        'parent-1',
        'child-1',
        'child-2',
        'loose-1',
        'loose-2',
      ])
      expect(organized[0]?.isParent).toBe(true)
      expect(organized[1]?.isChild).toBe(true)
      expect(organized[2]?.isChild).toBe(true)
      expect(organized[3]?.isChild).toBeUndefined()
    })

    it('generates a valid, money-blind A4 packing list PDF with hierarchical structure', () => {
      const data: PackingListPdfData = {
        bookingNo: 'BK-2026-0042',
        clientName: 'Annapurna Cinema Films',
        clientPhone: '+977-9801234567',
        project: 'High Altitude Documentary',
        pickupAtAd: '2026-11-01T04:00:00.000Z',
        returnAtAd: '2026-11-08T04:00:00.000Z',
        deliveryType: 'Van Delivery',
        packedBy: 'Babin Shrestha',
        company: { name: 'Babin Rentals Kathmandu' },
        items: [
          { id: 'pkg-1', name: 'Camera A Package', quantity: 1, isParent: true, location: 'Bay 1' },
          { id: 'unit-1', name: 'Sony FX3 Body', serialNo: 'SN-FX3-001', quantity: 1, parentLineId: 'pkg-1', location: 'Shelf A2' },
          { id: 'unit-2', name: 'Sony 24-70mm GM II', serialNo: 'SN-GM-024', quantity: 1, parentLineId: 'pkg-1', location: 'Shelf A3' },
          { id: 'tripod', name: 'Sachtler Flowtech 75 Tripod', serialNo: 'SN-TRIP-75', quantity: 1, location: 'Grip Rack' },
        ],
      }

      const bytes = generatePackingListPdf(data)
      expect(bytes).toBeInstanceOf(Uint8Array)

      const text = new TextDecoder().decode(bytes)

      // Standard PDF structure
      expect(text.startsWith('%PDF-1.4\n')).toBe(true)
      expect(text).toContain('PACKING LIST')
      expect(text).toContain('BK-2026-0042')
      expect(text).toContain('Annapurna Cinema Films')
      expect(text).toContain('Van Delivery')
      expect(text).toContain('[PACKAGE] Camera A Package')
      expect(text).toContain('Sony FX3 Body')
      expect(text).toContain('SN-FX3-001')
      expect(text).toContain('Sachtler Flowtech 75 Tripod')
      expect(text).toContain('Packed & Verified By')
      expect(text).toContain('Received By / Transport Driver')
      expect(text.trimEnd().endsWith('%%EOF')).toBe(true)

      // Strict money-blindness (Law 6)
      expect(text).not.toContain('Rs')
      expect(text).not.toContain('NPR')
      expect(text).not.toContain('paisa')
      expect(text).not.toContain('Deposit')
      expect(text).not.toContain('Subtotal')
      expect(text).not.toContain('Total:')
    })

    it('prints every line across A4 pages with booking identity, page numbers, and a scannable booking route', () => {
      const items = Array.from({ length: 40 }, (_, index) => ({
        id: `line-${index + 1}`,
        name: `Equipment line ${String(index + 1).padStart(2, '0')}`,
        assetCode: `ASSET-${String(index + 1).padStart(2, '0')}`,
        quantity: 1,
        location: `Shelf ${index + 1}`,
      }))

      const text = new TextDecoder().decode(generatePackingListPdf({
        bookingNo: 'BK-2026-0040',
        bookingUrl: 'https://rentals.example.test/rentals/BK-2026-0040',
        clientName: 'Forty Line Films',
        project: 'Full Manifest Test',
        pickupAtAd: '2026-11-04T04:15:00.000Z',
        items,
      }))

      expect(text).toContain('/Count 2')
      expect(text).toContain('Equipment line 01')
      expect(text).toContain('Equipment line 40')
      expect(text).toContain('ASSET-01')
      expect(text).toContain('ASSET-40')
      expect(text).toContain('Page 1 of 2')
      expect(text).toContain('Page 2 of 2')
      expect(text.match(/BK-2026-0040/g)?.length).toBeGreaterThanOrEqual(2)
      expect(text).toContain('QR booking route: https://rentals.example.test/rentals/BK-2026-0040')
      expect(text).not.toContain('more equipment lines')
      expect(text).not.toContain('NPR')
      expect(text).not.toContain('Subtotal')
    })
  })

  describe('generateReturnReportPdf (T2-08, Return report)', () => {
    it('generates a valid, money-blind A4 return report PDF with outcomes and evidence photo counts', () => {
      const data: ReturnReportPdfData = {
        bookingNo: 'BK-2026-0088',
        clientName: 'Mountaineer Media',
        clientPhone: '+977-9811223344',
        project: 'Expedition Shoot',
        pickupAtAd: '2026-10-10T04:00:00.000Z',
        expectedReturnAtAd: '2026-10-15T04:00:00.000Z',
        actualReturnAtAd: '2026-10-15T08:30:00.000Z',
        inspectedBy: 'Ramesh Karki',
        totalUnits: 4,
        returnedUnits: 3,
        missingUnits: 1,
        damagedUnits: 1,
        photosCount: 2,
        flags: ['Missing Item recorded', 'Front element scratch logged'],
        company: { name: 'Babin Rentals Kathmandu' },
        lines: [
          { id: 'l1', name: 'Sony FX6 Cinema Camera', serialNo: 'SN-FX6-001', quantity: 1, outcome: 'Received', problemRoute: 'Ready for Reset' },
          { id: 'l2', name: 'Sony 50mm f/1.2 GM', serialNo: 'SN-GM-050', quantity: 1, outcome: 'Damaged', problemRoute: 'Service / Repair' },
          { id: 'l3', name: 'V-Mount 98Wh Battery', serialNo: 'SN-BAT-098', quantity: 1, outcome: 'Missing', problemRoute: 'Missing Item Route' },
          { id: 'l4', name: 'Manfrotto 504HD Tripod', serialNo: 'SN-MAN-504', quantity: 1, outcome: 'Received', problemRoute: 'Ready for Reset' },
        ],
      }

      const bytes = generateReturnReportPdf(data)
      expect(bytes).toBeInstanceOf(Uint8Array)

      const text = new TextDecoder().decode(bytes)

      // Standard PDF structure
      expect(text.startsWith('%PDF-1.4\n')).toBe(true)
      expect(text).toContain('RETURN INSPECTION REPORT')
      expect(text).toContain('BK-2026-0088')
      expect(text).toContain('Mountaineer Media')
      expect(text).toContain('Total Items')
      expect(text).toContain('Returned Clean')
      expect(text).toContain('Missing Items')
      expect(text).toContain('Photos Captured')
      expect(text).toContain('Sony FX6 Cinema Camera')
      expect(text).toContain('Sony 50mm f/1.2 GM')
      expect(text).toContain('Damaged')
      expect(text).toContain('Missing')
      expect(text).toContain('Service / Repair')
      expect(text).toContain('Inspected By')
      expect(text).toContain('Returned By')
      expect(text.trimEnd().endsWith('%%EOF')).toBe(true)

      // Strict money-blindness (Law 6)
      expect(text).not.toContain('Rs')
      expect(text).not.toContain('NPR')
      expect(text).not.toContain('paisa')
      expect(text).not.toContain('Deposit')
      expect(text).not.toContain('Subtotal')
      expect(text).not.toContain('Total Amount')
    })

    it('prints all 40 return lines across numbered pages', () => {
      const lines = Array.from({ length: 40 }, (_, index) => ({
        id: `return-${index + 1}`,
        name: `Returned equipment ${String(index + 1).padStart(2, '0')}`,
        serialNo: `RET-${String(index + 1).padStart(2, '0')}`,
        quantity: 1,
        outcome: 'Received',
      }))
      const text = new TextDecoder().decode(generateReturnReportPdf({
        bookingNo: 'BK-RETURN-40',
        clientName: 'Return Test Films',
        totalUnits: 40,
        returnedUnits: 40,
        missingUnits: 0,
        damagedUnits: 0,
        photosCount: 0,
        lines,
      }))

      expect(text).toContain('Returned equipment 01')
      expect(text).toContain('Returned equipment 40')
      expect(text).toContain('Page 1 of 2')
      expect(text).toContain('Page 2 of 2')
      expect(text).not.toContain('more items verified')
    })
  })

  describe('generateInvoicePdf (Pro Forma - T3-27, B18, B55, Law 7)', () => {
    it('generates a pro forma invoice PDF with all required fields and no invoice number', () => {
      const proFormData: InvoicePdfData = {
        invoiceNo: null,
        documentTitle: 'PRO FORMA INVOICE — not a tax invoice',
        status: 'Pro Forma',
        isProForma: true,
        issueDateAd: '2026-11-10',
        dueDateAd: '2026-11-17',
        bookingNo: 'BK-2026-0777',
        project: 'Everest Commercial Shoot',
        client: {
          name: 'Himalayan Pictures Pvt Ltd',
          phone: '+977-9801234567',
          email: 'accounts@himalayan.com',
          panVat: '601234567',
        },
        company: {
          name: 'Babin Rentals Kathmandu',
          panVat: '109876543',
        },
        lines: [
          {
            description: 'ARRI Alexa Mini LF Package',
            quantity: 1,
            rentalDays: 3,
            ratePaisa: 5000000, // Rs 50,000
            totalPaisa: 15000000, // Rs 150,000
          },
          {
            description: 'Cooke S4/i Prime Set (5 lenses)',
            quantity: 1,
            rentalDays: 3,
            ratePaisa: 3000000, // Rs 30,000
            totalPaisa: 9000000, // Rs 90,000
          },
        ],
        subtotalPaisa: 24000000,
        discountPaisa: 0,
        taxablePaisa: 24000000,
        vatPercent: 13,
        vatPaisa: 3120000,
        totalPaisa: 27120000,
        paidPaisa: 0,
        outstandingPaisa: 27120000,
        advanceDuePaisa: 8136000, // ~30% advance
        validityDays: 7,
      }

      const bytes = generateInvoicePdf(proFormData)
      expect(bytes).toBeInstanceOf(Uint8Array)

      const text = new TextDecoder().decode(bytes)

      // 1. PDF structure
      expect(text.startsWith('%PDF-1.4\n')).toBe(true)
      expect(text.trimEnd().endsWith('%%EOF')).toBe(true)

      // 2. Pro Forma title (not a tax invoice)
      expect(text).toContain('PRO FORMA INVOICE')

      // 3. Names booking number instead of invoice number (Law 7)
      expect(text).toContain('BK-2026-0777')
      expect(text).not.toContain('INV-2026-')

      // 4. Project name printed (T3-26, B52)
      expect(text).toContain('Everest Commercial Shoot')

      // 5. Line items
      expect(text).toContain('ARRI Alexa Mini LF Package')
      expect(text).toContain('Cooke S4/i Prime Set')

      // 6. Estimated VAT
      expect(text).toContain('Estimated VAT \\(13%\\):')

      // 7. Advance Due
      expect(text).toContain('Advance Due:')

      // 8. Valid for 7 days
      expect(text).toContain('Valid for 7 days')
      expect(text).toContain('PRO FORMA ESTIMATE')
    })

    it('prints BS date beside AD date and Buyer PAN on Nepal invoices (T3-06)', () => {
      const data: InvoicePdfData = {
        invoiceNo: 'INV-2026-0042',
        status: 'Issued',
        issueDateAd: '2026-09-18',
        dueDateAd: '2026-09-25',
        bookingNo: 'BK-2026-0100',
        client: {
          name: 'Kathmandu Cine Services',
          panVat: '601234567',
        },
        company: {
          name: 'Babin Rentals Kathmandu',
          panVat: '123456789',
          address: 'Anamnagar, Kathmandu',
        },
        lines: [
          {
            description: 'Sony FX6 Cinema Camera',
            quantity: 1,
            rentalDays: 2,
            ratePaisa: rupees(8000),
            totalPaisa: rupees(16000),
          },
        ],
        subtotalPaisa: rupees(16000),
        taxablePaisa: rupees(16000),
        vatPercent: 13,
        vatPaisa: rupees(2080),
        totalPaisa: rupees(18080),
      }

      const bytes = generateInvoicePdf(data)
      const text = new TextDecoder().decode(bytes)

      // BS date beside AD date
      expect(text).toContain('18/9/2026 \\(2 Ashwin 2083 BS\\)')
      expect(text).toContain('25/9/2026 \\(9 Ashwin 2083 BS\\)')

      // Buyer PAN clearly printed
      expect(text).toContain('Buyer PAN: 601234567')

      // Business PAN
      expect(text).toContain('PAN/VAT: 123456789')
    })
  })

  describe('formatAdWithBs (T3-06)', () => {
    it('formats AD calendar date with BS date beside it', () => {
      const formatted = formatAdWithBs(new Date('2026-09-18T06:00:00Z'))
      expect(formatted).toBe('18/9/2026 (2 Ashwin 2083 BS)')
    })
  })

  describe('generateRentalAgreementPdf (T3-06, Ruling O-11, Handover T2-02)', () => {
    const agreementData: RentalAgreementPdfData = {
      agreementNo: 'AGR-BK-2026-0042',
      bookingNo: 'BK-2026-0042',
      project: 'Mountaineer Feature Film',
      issueDateAd: '2026-09-18',
      rentalStartAd: '2026-09-20',
      rentalEndAd: '2026-09-25',
      client: {
        name: 'Himalayan Visuals Pvt Ltd',
        phone: '+977-9801122334',
        email: 'ops@himalayanvisuals.com',
        address: 'Baluwatar, Kathmandu',
        panVat: '609876543',
        idNumber: 'CIT-27-01-72-12345',
      },
      company: {
        name: 'Babin Rentals Kathmandu',
        panVat: '123456789',
        address: 'Anamnagar, Kathmandu',
        phone: '+977-1-4400000',
      },
      equipment: [
        {
          description: 'ARRI Alexa Mini LF Package',
          serialNo: 'ALEXA-LF-007',
          quantity: 1,
        },
        {
          description: 'Master Grip Follow Focus System',
          serialNo: 'GRIP-FF-12',
          quantity: 1,
        },
      ],
      depositPaisa: rupees(50000),
      totalRentalPaisa: rupees(125000),
    }

    it('generates standard PDF 1.4 binary bytes for rental agreement', () => {
      const bytes = generateRentalAgreementPdf(agreementData)
      expect(bytes).toBeInstanceOf(Uint8Array)
      expect(bytes.byteLength).toBeGreaterThan(500)

      const text = new TextDecoder().decode(bytes)

      // PDF 1.4 header
      expect(text.startsWith('%PDF-1.4\n')).toBe(true)

      // Document title and agreement identity
      expect(text).toContain('RENTAL AGREEMENT')
      expect(text).toContain('AGR-BK-2026-0042')
      expect(text).toContain('SIGNED AT HANDOVER')

      // Client and rental details
      expect(text).toContain('Himalayan Visuals Pvt Ltd')
      expect(text).toContain('PAN: 609876543')
      expect(text).toContain('CIT-27-01-72-12345')
      expect(text).toContain('Mountaineer Feature Film')

      // Equipment schedule
      expect(text).toContain('ARRI Alexa Mini LF Package')
      expect(text).toContain('ALEXA-LF-007')

      // Security deposit notation per Law 5
      expect(text).toContain('Security Deposit: Rs 50,000')

      // Standard terms text (Ruling O-11)
      expect(DEFAULT_RENTAL_AGREEMENT_TERMS).toHaveLength(7)
      expect(text).toContain('TERMS & CONDITIONS OF HIRE \\(RULING O-11\\):')
      expect(text).toContain('exclusive property of Babin')
      expect(text).toContain('Rentals Kathmandu')
      expect(text).toContain('accepted in clean, sound, and fully operational condition at Handover \\(T2-02\\)')

      // Handover signature blocks
      expect(text).toContain('Authorized Signatory')
      expect(text).toContain('Hirer / Client Representative')
      expect(text).toContain('Sign-off at Handover')
    })
  })
})


describe('complete packing hierarchy', () => {
  it('prints every level of nested packages before loose equipment', () => {
    const result = organizePackingListItems([
      { id: 'leaf', name: 'Lens', quantity: 1, parentLineId: 'inner' },
      { id: 'loose', name: 'Tripod', quantity: 1 },
      { id: 'outer', name: 'Camera package', quantity: 1, isParent: true },
      { id: 'inner', name: 'Lens case', quantity: 1, parentLineId: 'outer', isParent: true },
    ])
    expect(result.map(item => item.id)).toEqual(['outer', 'inner', 'leaf', 'loose'])
    expect(result.find(item => item.id === 'leaf')?.isChild).toBe(true)
  })

  it('preserves every line once when parent relationships contain a cycle', () => {
    const result = organizePackingListItems([
      { id: 'a', name: 'Case A', quantity: 1, parentLineId: 'b' },
      { id: 'b', name: 'Case B', quantity: 1, parentLineId: 'a' },
    ])
    expect(result.map(item => item.id)).toEqual(['a', 'b'])
  })
})
