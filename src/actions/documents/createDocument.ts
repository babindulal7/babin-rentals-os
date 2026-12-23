import { createAction, type ActionContext, type ActionConfig } from '../core';
import { EVENT_TYPES } from '../../events/eventBus';
import { idempotentInsert, generateClientUuid } from '../../lib/dataAccess';
import { supabase } from '../../lib/supabase';
import { generateAndStoreDocumentPdf } from '../../lib/documentStorage';
import { buildQuotationPdfData } from '../../lib/quotationPdf';
import type { DocumentLifecycleStatus, DocumentType } from '../../types/database';

export type CreateDocumentInput = {
  title: string;
  docType?: string | undefined;
  relatedBookingId?: string | undefined;
  clientId?: string | undefined;
  documentNo?: string | undefined;
  fileUrl?: string | undefined;
  fileSizeBytes?: number | undefined;
  status?: string | undefined;
  clientUuid?: string | undefined;
};

export type CreateDocumentResult = {
  success: boolean;
  documentId: string;
  documentNo: string;
};

const VALID_DOC_TYPES = new Set<DocumentType>([
  'Quotation',
  'Rental Agreement',
  'Packing List',
  'Delivery Note',
  'Return Report',
  'Inspection Report',
  'Damage Report',
  'Tax Invoice',
  'Receipt',
  'Credit Note',
  'Debit Note',
  'Job Card',
  'Service Report',
  'Incident Report',
  'Insurance Claim',
  'Call Sheet',
  'Pro Forma',
]);

export const createDocumentConfig: ActionConfig<CreateDocumentInput, CreateDocumentResult> = {
  name: 'CREATE_DOCUMENT',
  permissions: ['document.create'],
  implemented: true,

  validate: (input) => {
    if (!input.title || !input.title.trim()) {
      throw new Error('Document title is required.');
    }
  },

  execute: async (input, ctx: ActionContext) => {
    let resolvedBookingId: string | null = null;
    let resolvedClientId: string | null = input.clientId || null;

    // 1. Resolve booking if relatedBookingId provided
    if (input.relatedBookingId && input.relatedBookingId.trim()) {
      const bRef = input.relatedBookingId.trim();
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bRef);
      const bQuery = supabase
        .from('bookings')
        .select('id, client_id, booking_no');

      const { data: booking } = isUuid
        ? await bQuery.eq('id', bRef).maybeSingle()
        : await bQuery.eq('booking_no', bRef).maybeSingle();

      if (booking) {
        resolvedBookingId = booking.id;
        if (!resolvedClientId && booking.client_id) {
          resolvedClientId = booking.client_id;
        }
      } else {
        // Assume UUID if passed
        resolvedBookingId = bRef;
      }
    }

    // 2. Generate document_no if not provided
    let documentNo = input.documentNo?.trim();
    if (!documentNo) {
      const { data: minted, error: numberError } = await supabase.rpc('next_document_number', { p_sequence_key: 'document' });
      if (numberError || !minted) {
        throw new Error(`No document number could be taken, so nothing was saved: ${numberError?.message ?? 'no number returned'}`);
      }
      documentNo = String(minted);
    }

    // 3. Resolve document type
    let docType: DocumentType = 'Quotation';
    if (input.docType && input.docType.trim()) {
      const trimmed = input.docType.trim();
      if (VALID_DOC_TYPES.has(trimmed as DocumentType)) {
        docType = trimmed as DocumentType;
      } else if (trimmed.toLowerCase().includes('agreement')) {
        docType = 'Rental Agreement';
      } else if (trimmed.toLowerCase().includes('quote')) {
        docType = 'Quotation';
      } else if (trimmed.toLowerCase().includes('pro forma') || trimmed.toLowerCase().includes('proforma')) {
        docType = 'Pro Forma';
      } else if (trimmed.toLowerCase().includes('invoice')) {
        docType = 'Tax Invoice';
      }
    }

    const actionUuid = input.clientUuid || generateClientUuid();
    let resolvedFileUrl = input.fileUrl?.trim();
    let resolvedSizeBytes = input.fileSizeBytes || null;

    // Generate and upload PDF to Supabase Storage if fileUrl is not provided
    if (!resolvedFileUrl) {
      /*
       * A quotation that names a booking is rendered from the SAME authorized
       * snapshot the Download button uses — every equipment line, the booking
       * discount, VAT and the refundable deposit. If that snapshot cannot be
       * read honestly the action refuses here, before any file is stored, so a
       * half-filled PDF is never written into the document register.
       *
       * A quotation with no booking has nothing to itemise; it keeps the plain
       * document path, which now prints `—` instead of `0` for an unknown value.
       */
      const quotationData =
        resolvedBookingId && (docType === 'Quotation' || docType === 'Pro Forma')
          ? await buildQuotationPdfData(resolvedBookingId, { role: ctx.role, docType })
          : undefined;
      const stored = await generateAndStoreDocumentPdf({
          documentNo,
          title: input.title,
          docType,
          bookingNo: input.relatedBookingId?.trim() || undefined,
          ...(quotationData ? { documentData: quotationData } : {}),
        });
      if (!stored.signedUrl || !stored.storagePath) throw new Error('Stored document access was not confirmed.');
      // Persist the stable private object path, never an expiring bearer token.
      resolvedFileUrl = stored.storagePath;
      resolvedSizeBytes = stored.fileSizeBytes;
    }

    const lifecycleStatus = (input.status || 'Draft') as DocumentLifecycleStatus;

    const docRow = {
      client_uuid: actionUuid,
      document_no: documentNo,
      document_type: docType,
      booking_id: resolvedBookingId,
      client_id: resolvedClientId,
      lifecycle_status: lifecycleStatus,
      file_url: resolvedFileUrl,
      file_size_bytes: resolvedSizeBytes,
      generated_by: ctx.userId,
      created_by: ctx.userId,
    };

    const inserted = await idempotentInsert('document_registry', docRow, { queueOnFailure: false, returningColumns: 'id, document_no' });
    const saved = inserted.data as { id?: string; document_no?: string } | null;
    const insertedId = saved?.id;
    if (!insertedId) throw new Error('The document registry save was not confirmed.');
    // A retry finds the document already saved: its number is the one it was saved with.
    documentNo = saved?.document_no ?? documentNo;

    // 4. Link to booking_documents if booking is attached
    if (resolvedBookingId) {
      let bookingDocType: 'Quote' | 'Rental Agreement' | 'Packing List' | 'Delivery Note' | 'Invoice' | 'Pro Forma' | 'Receipt' | 'Inspection Report' | 'Damage Report' = 'Quote';
      if (docType === 'Rental Agreement') bookingDocType = 'Rental Agreement';
      else if (docType === 'Packing List') bookingDocType = 'Packing List';
      else if (docType === 'Delivery Note') bookingDocType = 'Delivery Note';
      else if (docType === 'Tax Invoice') bookingDocType = 'Invoice';
      else if (docType === 'Pro Forma') bookingDocType = 'Pro Forma';
      else if (docType === 'Receipt') bookingDocType = 'Receipt';
      else if (docType === 'Inspection Report') bookingDocType = 'Inspection Report';
      else if (docType === 'Damage Report') bookingDocType = 'Damage Report';

      await idempotentInsert('booking_documents', {
        client_uuid: generateClientUuid(),
        booking_id: resolvedBookingId,
        document_id: insertedId,
        doc_type: bookingDocType,
        origin: 'Generated',
        created_by: ctx.userId,
      });
    }

    const events = [
      {
        type: EVENT_TYPES.DOCUMENT_CREATED,
        payload: {
          documentId: insertedId,
          documentNo,
          title: input.title.trim(),
          docType,
          relatedBookingId: resolvedBookingId || input.relatedBookingId,
          timestamp: new Date().toISOString(),
          userId: ctx.userId,
        },
      },
    ];

    return {
      result: {
        success: true,
        documentId: insertedId,
        documentNo,
      },
      events,
    };
  },
};

export const createDocument = createAction<CreateDocumentInput, CreateDocumentResult>(createDocumentConfig);
