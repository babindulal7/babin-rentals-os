import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import {
  isValidQrToken,
  sanitizePublicQrResponse,
  type PublicEquipmentQrPayload,
} from '../lib/dualPurposeQr'

/**
 * Public Dual-Purpose QR Landing Page (`/e/:token`, QR-05, QR-07).
 * - Unauthenticated, mobile-first view for native iPhone / Android camera scans.
 * - Calls the allowlisted public RPC `resolve_public_qr_token` only; never exposes internal IDs,
 *   serial numbers, costs, margins, bookings, client records, storage locations, or staff data.
 */
export default function PublicEquipmentQrPage() {
  const { token = '' } = useParams<{ token: string }>()
  const [loading, setLoading] = useState(true)
  const [payload, setPayload] = useState<PublicEquipmentQrPayload | null>(null)
  const [copied, setCopied] = useState<'sku' | 'link' | null>(null)

  useEffect(() => {
    let active = true
    async function load() {
      if (!isValidQrToken(token)) {
        if (active) {
          setPayload(sanitizePublicQrResponse(null, token))
          setLoading(false)
        }
        return
      }
      setLoading(true)
      try {
        const { data, error } = await (
          supabase as unknown as {
            rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>
          }
        ).rpc('resolve_public_qr_token', { p_token: token })

        if (!active) return
        if (error) {
          setPayload(sanitizePublicQrResponse(null, token))
        } else {
          const row = Array.isArray(data) ? data[0] : data
          setPayload(sanitizePublicQrResponse(row as Record<string, unknown> | null, token))
        }
      } catch {
        if (active) setPayload(sanitizePublicQrResponse(null, token))
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [token])

  const copyValue = async (kind: 'sku' | 'link', value: string | null) => {
    if (!value || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(kind)
      setTimeout(() => setCopied(null), 1800)
    } catch {
      // Clipboard may be restricted on some mobile browsers
    }
  }

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 16px',
        background: '#f8fafc',
        color: '#0f172a',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <main
        style={{
          width: '100%',
          maxWidth: 440,
          background: '#ffffff',
          borderRadius: 16,
          border: '1px solid #e2e8f0',
          boxShadow: '0 8px 30px rgba(15, 23, 42, 0.06)',
          padding: 24,
        }}
      >
        <header style={{ marginBottom: 20, borderBottom: '1px solid #e2e8f0', paddingBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', color: '#475569' }}>
            BABIN RENTALS
          </div>
          <h1 style={{ fontSize: 20, fontWeight: 800, margin: '6px 0 0' }}>
            {loading
              ? 'Looking up equipment…'
              : payload?.status === 'resolved'
                ? payload.equipmentName || 'Babin Rentals Equipment'
                : payload?.status === 'internal_only'
                  ? 'Internal Operations Label'
                  : payload?.status === 'retired'
                    ? 'Retired Label'
                    : 'Equipment Not Found'}
          </h1>
        </header>

        {loading ? (
          <p style={{ color: '#475569', fontSize: 14 }}>Checking verified equipment record…</p>
        ) : payload?.status === 'resolved' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {payload.publicImageUrl && (
              <img
                src={payload.publicImageUrl}
                alt={payload.equipmentName || 'Equipment'}
                style={{
                  width: '100%',
                  maxHeight: 220,
                  objectFit: 'contain',
                  borderRadius: 10,
                  background: '#f1f5f9',
                }}
              />
            )}

            <div
              style={{
                padding: 14,
                borderRadius: 10,
                background: '#f1f5f9',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ fontSize: 12, color: '#475569', fontWeight: 600 }}>EQUIPMENT SKU</div>
              <div
                data-testid="public-qr-sku"
                style={{ fontSize: 20, fontWeight: 800, fontFamily: 'monospace', letterSpacing: '0.02em' }}
              >
                {payload.sku || '—'}
              </div>
              {(payload.brand || payload.category) && (
                <div style={{ fontSize: 13, color: '#475569' }}>
                  {[payload.brand, payload.category].filter(Boolean).join(' · ')}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {payload.sku && (
                <button
                  type="button"
                  onClick={() => void copyValue('sku', payload.sku)}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {copied === 'sku' ? 'SKU Copied' : 'Copy SKU'}
                </button>
              )}
              {payload.url && (
                <button
                  type="button"
                  onClick={() => void copyValue('link', payload.url)}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {copied === 'link' ? 'Link Copied' : 'Copy Link'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <p data-testid="public-qr-status-message" style={{ color: '#475569', fontSize: 14, lineHeight: 1.5 }}>
            {payload?.message}
          </p>
        )}

        <footer style={{ marginTop: 24, paddingTop: 16, borderTop: '1px solid #e2e8f0', fontSize: 13, color: '#475569' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span>Property of Babin Rentals</span>
            <a
              href="https://babinrentals.com"
              rel="noopener noreferrer"
              style={{ color: '#0f172a', fontWeight: 700, textDecoration: 'underline' }}
            >
              Visit babinrentals.com
            </a>
          </div>
        </footer>
      </main>
    </div>
  )
}
