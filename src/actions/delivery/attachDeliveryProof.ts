import { createAction } from '../core';
import type { ActionContext } from '../core';

export type AttachDeliveryProofInput = {
  jobId: string;
  requestKey: string;
  photoPath?: string;
  signaturePath?: string;
};

export type AttachDeliveryProofOutput = {
  jobId: string;
};

export const attachDeliveryProof = createAction<AttachDeliveryProofInput, AttachDeliveryProofOutput>({
  name: 'attachDeliveryProof',
  permissions: ['delivery.proof'],
  implemented: true,
  validate: (input) => {
    if (!input.jobId) {
      throw new Error('Job ID is required');
    }
    if (!input.requestKey) {
      throw new Error('Request key is required for idempotency');
    }
    if (!input.photoPath && !input.signaturePath) {
      throw new Error('At least one proof artifact (photo or signature) must be provided');
    }
  },
  execute: async (input, ctx) => {
    const { supabase } = await import('../../lib/supabase');

    const fingerprint = md5(JSON.stringify([
      input.requestKey,
      input.photoPath ?? '',
      input.signaturePath ?? '',
    ]));

    const { data, error } = await supabase.rpc('delivery_attach_proof', {
      p_job_id: input.jobId,
      p_request_key: input.requestKey,
      p_photo_path: input.photoPath,
      p_signature_path: input.signaturePath,
      p_fingerprint: fingerprint,
    });

    if (error) {
      throw new Error(`Failed to attach proof: ${error.message}`);
    }

    return {
      result: { jobId: data as string },
      events: [],
    };
  },
});

// Simple MD5 for fingerprint (browser-compatible)
async function md5(str: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Secure hashing is unavailable; proof was not attached');
  }
  const hash = await crypto.subtle.digest('MD5', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join('');
}