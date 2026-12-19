import { describe, it, expect, vi } from 'vitest'

vi.mock('../supabase', async () => {
  const { mockSupabase } = await import('../__mocks__/client')
  return {
    supabase: mockSupabase,
    IS_MOCK: true,
    loadMockClient: vi.fn(),
  }
})

import {
  buildPublicQrUrl,
  isValidQrToken,
  parseDualPurposeQrInput,
  sanitizePublicQrResponse,
} from '../dualPurposeQr'
import { resolveScannedCode } from '../scannerLookup'

describe('QR-01 / QR-05 / QR-06: Dual-purpose QR parsing & security', () => {
  it('accepts canonical dual-purpose HTTPS URLs and legacy shop links', () => {
    const dual = parseDualPurposeQrInput('https://babinrentals.com/e/7Kp4mN9xQ2aB')
    expect(dual.valid).toBe(true)
    if (dual.valid && dual.kind === 'dual_purpose_token') {
      expect(dual.token).toBe('7Kp4mN9xQ2aB')
      expect(dual.url).toBe('https://babinrentals.com/e/7Kp4mN9xQ2aB')
    }

    const legacy = parseDualPurposeQrInput('https://babinrentals.com/products/sony-fx3?sku=CAM-FX3-01')
    expect(legacy.valid).toBe(true)
    if (legacy.valid && legacy.kind === 'legacy_url') {
      expect(legacy.sku).toBe('CAM-FX3-01')
    }

    const rawSku = parseDualPurposeQrInput('CAM-FX3-01')
    expect(rawSku.valid).toBe(true)
    if (rawSku.valid && rawSku.kind === 'legacy_sku') {
      expect(rawSku.sku).toBe('CAM-FX3-01')
    }
  })

  it('rejects hostile lookalike origins, unsafe schemes, credentials, and malformed tokens', () => {
    const blocked = [
      'https://babinrentals.com.evil.com/e/7Kp4mN9xQ2aB',
      'https://evil.example/e/7Kp4mN9xQ2aB',
      'http://babinrentals.com/e/7Kp4mN9xQ2aB',
      'javascript:alert(1)',
      'data:text/html,hi',
      'https://user:pass@babinrentals.com/e/7Kp4mN9xQ2aB',
      'https://babinrentals.com/e/short',
      'https://babinrentals.com/e/bad!token',
      'https://babinrentals.com/admin/settings',
    ]
    for (const raw of blocked) {
      const parsed = parseDualPurposeQrInput(raw)
      expect(parsed.valid, raw).toBe(false)
    }
  })

  it('resolveScannedCode blocks hostile origins without hitting the database', async () => {
    const res = await resolveScannedCode('https://babinrentals.com.evil.com/e/7Kp4mN9xQ2aB')
    expect(res.status).toBe('unknown_code')
    if (res.status === 'unknown_code') {
      expect(res.message).toContain('Rejected unapproved origin')
    }
  })

  it('resolveScannedCode preserves decoded URL when offline and token is not cached', async () => {
    const originalOnLine = navigator.onLine
    try {
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
      const res = await resolveScannedCode('https://babinrentals.com/e/7Kp4mN9xQ2aB')
      expect(res.status).toBe('unknown_code')
      if (res.status === 'unknown_code') {
        expect(res.qrUrl).toBe('https://babinrentals.com/e/7Kp4mN9xQ2aB')
        expect(res.message).toContain('Offline')
      }
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: originalOnLine, configurable: true })
    }
  })

  it('sanitizePublicQrResponse strictly allowlists public fields and hides internal-only locations', () => {
    const safe = sanitizePublicQrResponse(
      {
        status: 'resolved',
        entity_type: 'equipment_unit',
        sku: 'CAM-FX3-01',
        equipment_name: 'Sony FX3',
        brand: 'Sony',
        category: 'Camera',
        public_image_url: 'https://babinrentals.com/img/fx3.jpg',
        // Restricted fields that must never survive sanitization
        id: 'secret-uuid',
        serial_no: 'SN-9999',
        cost_price: 4500,
        storage_location: 'Vault B Shelf 3',
      },
      '7Kp4mN9xQ2aB',
    )
    expect(safe.status).toBe('resolved')
    expect(safe.sku).toBe('CAM-FX3-01')
    expect(safe.equipmentName).toBe('Sony FX3')
    expect(JSON.stringify(safe)).not.toContain('secret-uuid')
    expect(JSON.stringify(safe)).not.toContain('SN-9999')
    expect(JSON.stringify(safe)).not.toContain('Vault B')

    const rack = sanitizePublicQrResponse(
      {
        status: 'resolved',
        entity_type: 'rack',
        sku: 'RACK-A2',
        equipment_name: 'Vault Rack A2',
      },
      '4Hn8wT5vK6dE',
    )
    expect(rack.status).toBe('internal_only')
    expect(rack.sku).toBeNull()
    expect(rack.equipmentName).toBeNull()
  })

  it('validates tokens and builds canonical URLs', () => {
    expect(isValidQrToken('7Kp4mN9xQ2aB')).toBe(true)
    expect(isValidQrToken('bad!')).toBe(false)
    expect(buildPublicQrUrl('7Kp4mN9xQ2aB')).toBe('https://babinrentals.com/e/7Kp4mN9xQ2aB')
  })
})
