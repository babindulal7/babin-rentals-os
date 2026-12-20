import { supabase } from './supabase'
import { getItemCardData, type ItemCardData } from './queries/inventory'
import {
  buildPublicQrUrl,
  parseDualPurposeQrInput,
  type QrEntityType,
} from './dualPurposeQr'
export { BarcodeBurstDetector, useBarcodeBurst, type BarcodeBurstConfig } from './barcodeBurst'

export type { ItemCardData }

/**
 * Resolves full item card details for a scanned barcode, QR, or asset code (T2-14, W91).
 */
export async function lookupItemCard(
  rawCode: string,
  opts: { withMoney?: boolean } = {},
): Promise<ItemCardData | null> {
  return getItemCardData(rawCode, opts)
}

export type ScanLookupResult =
  | {
      status: 'unit_matched'
      code: string
      label: string
      unitId: string
      serialNo: string | null
      assetTag: string | null
      productName: string
      unitStatus: string
      entityType?: QrEntityType
      sku?: string | null
      qrUrl?: string | null
    }
  | {
      status: 'product_matched'
      code: string
      label: string
      productId: string
      assetCode: string
      productName: string
      entityType?: QrEntityType
      sku?: string | null
      qrUrl?: string | null
    }
  | {
      status: 'booking_matched'
      code: string
      label: string
      bookingId: string
      bookingNo: string
      stage: string
    }
  | {
      status: 'unknown_code'
      code: string
      message: string
      qrUrl?: string | null
    }
  | {
      status: 'query_failed'
      code: string
      error: string
    }

const ZERO_UUID = '00000000-0000-0000-0000-000000000000'
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function sanitizePostgrestParam(value: string): string {
  // Strip characters that break PostgREST .or() filter structure
  return value.replace(/[\r\n,()"\\]/g, '')
}

async function lookupLocalStore(code: string): Promise<ScanLookupResult | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return null
  try {
    const { localStore } = await import('./localStore')
    // 1. Check products in local Dexie store (by asset_tag, serial_no, or id)
    const localProd = await localStore.products
      .where('asset_tag')
      .equalsIgnoreCase(code)
      .or('serial_no')
      .equalsIgnoreCase(code)
      .or('id')
      .equals(code)
      .first()

    if (localProd) {
      return {
        status: 'product_matched',
        code,
        label: `${localProd.name}${localProd.asset_tag ? ` · ${localProd.asset_tag}` : ''}`,
        productId: localProd.id,
        assetCode: localProd.asset_tag ?? localProd.id,
        productName: localProd.name,
      }
    }

    // 2. Check bookings in local Dexie store (by booking_no or id)
    const localBooking = await localStore.bookings
      .where('booking_no')
      .equalsIgnoreCase(code)
      .or('id')
      .equals(code)
      .first()

    if (localBooking) {
      return {
        status: 'booking_matched',
        code,
        label: `Booking ${localBooking.booking_no} (${localBooking.stage})`,
        bookingId: localBooking.id,
        bookingNo: localBooking.booking_no,
        stage: localBooking.stage,
      }
    }

    return null
  } catch {
    return null
  }
}

type QrTokenMapping = { entity_type: string; entity_id: string; status: string }

/**
 * Reads the staff-only qr_tokens map (0302). Any read failure (table not yet applied,
 * mock data source) returns null so the scan falls back to the legacy qr_code match.
 */
// Review F-09 (21 Dec 2026): a failed read is reported, not treated as "no label". Only a missing
// table (0302 not applied) or no row falls back to the legacy match.
const QR_TOKENS_TABLE_MISSING = /does not exist|could not find the table|PGRST205|42P01/i

async function lookupQrTokenMapping(token: string): Promise<QrTokenMapping | { failed: string } | null> {
  try {
    const { data, error } = await supabase
      .from('qr_tokens')
      .select('entity_type, entity_id, status')
      .eq('token', token)
      .maybeSingle()
    if (error) {
      const text = `${error.message ?? ''} ${(error as { code?: string }).code ?? ''}`
      return QR_TOKENS_TABLE_MISSING.test(text) ? null : { failed: error.message || 'The label lookup failed.' }
    }
    if (!data) return null
    const row = data as Partial<QrTokenMapping>
    if (
      typeof row.entity_type !== 'string' ||
      typeof row.entity_id !== 'string' ||
      !UUID_REGEX.test(row.entity_id) ||
      typeof row.status !== 'string'
    ) {
      return null
    }
    return { entity_type: row.entity_type, entity_id: row.entity_id, status: row.status }
  } catch (err) {
    return { failed: err instanceof Error ? err.message : 'The label lookup failed.' }
  }
}

/**
 * Resolves a scanned barcode, QR code, or serial number against the inventory
 * and bookings database with an honest, strict contract (AUD-002).
 */
export async function resolveScannedCode(rawCode: string): Promise<ScanLookupResult> {
  const raw = (rawCode || '').trim()
  if (!raw) {
    return {
      status: 'unknown_code',
      code: raw,
      message: 'Empty barcode string provided.',
    }
  }

  const parsedQr = parseDualPurposeQrInput(raw)
  if (!parsedQr.valid) {
    return {
      status: 'unknown_code',
      code: raw,
      message: parsedQr.error,
      ...(parsedQr.url ? { qrUrl: parsedQr.url } : {}),
    }
  }

  const code = parsedQr.kind === 'dual_purpose_token' ? parsedQr.token : parsedQr.sku
  const scannedQrUrl = parsedQr.kind === 'dual_purpose_token' || parsedQr.kind === 'legacy_url' ? parsedQr.url : null

  const sanitizedCode = sanitizePostgrestParam(code)
  if (!sanitizedCode) {
    return {
      status: 'unknown_code',
      code: raw,
      message: `Invalid or unparseable barcode "${raw}".`,
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const localMatch = await lookupLocalStore(code)
    if (localMatch) return localMatch
    return {
      status: 'unknown_code',
      code: raw,
      ...(scannedQrUrl ? { qrUrl: scannedQrUrl } : {}),
      message:
        parsedQr.kind === 'dual_purpose_token'
          ? `Offline: decoded QR link (${scannedQrUrl}), but this token is not cached locally. Reconnect to resolve.`
          : `Unknown code "${code}" — offline, and no cached equipment or booking matches.`,
    }
  }

  const isUuid = UUID_REGEX.test(code)
  const uuidParam = isUuid ? code : ZERO_UUID

  try {
    // 0. A printed /e/<token> label is registered in qr_tokens (0302), not on the unit row.
    //    Resolve it to the entity it names first; legacy qr_code tokens still fall through.
    let tokenUnitId: string | null = null
    let tokenProductId: string | null = null
    if (parsedQr.kind === 'dual_purpose_token') {
      const mapped = await lookupQrTokenMapping(code)
      if (mapped && 'failed' in mapped) {
        return {
          status: 'query_failed',
          code: raw,
          error: `Could not check this label: ${mapped.failed}. Try again.`,
        }
      }
      if (mapped) {
        if (mapped.status === 'retired') {
          return {
            status: 'unknown_code',
            code: raw,
            ...(scannedQrUrl ? { qrUrl: scannedQrUrl } : {}),
            message: 'This QR label has been retired and no longer points to any equipment. Print a new label.',
          }
        }
        if (mapped.entity_type === 'equipment_unit') tokenUnitId = mapped.entity_id
        else if (mapped.entity_type === 'equipment_product') tokenProductId = mapped.entity_id
        else {
          return {
            status: 'unknown_code',
            code: raw,
            ...(scannedQrUrl ? { qrUrl: scannedQrUrl } : {}),
            message: `This QR label marks a ${mapped.entity_type}, not a piece of equipment or a booking.`,
          }
        }
      }
    }

    // 1. Check serialized physical units in product_units_v (including opaque qr_code tokens)
    const unitFilter = tokenUnitId
      ? `id.eq.${tokenUnitId}`
      : parsedQr.kind === 'dual_purpose_token'
        ? `qr_code.eq.${sanitizedCode},asset_tag.eq.${sanitizedCode},barcode.eq.${sanitizedCode}`
        : `barcode.eq.${sanitizedCode},serial_no.eq.${sanitizedCode},asset_tag.eq.${sanitizedCode},qr_code.eq.${sanitizedCode},id.eq.${uuidParam}`

    const { data: unit, error: unitError } = tokenProductId
      ? { data: null, error: null }
      : await supabase
      .from('product_units_v')
      .select(`
        id,
        serial_no,
        asset_tag,
        barcode,
        qr_code,
        status,
        condition,
        product:products_v (
          id,
          name,
          brand,
          model,
          asset_code
        )
      `)
      .or(unitFilter)
      .maybeSingle()

    if (unitError && unitError.code !== 'PGRST116') {
      return {
        status: 'query_failed',
        code: raw,
        error: unitError.message,
      }
    }

    if (unit) {
      const p = (unit as unknown as { product?: { brand?: string; model?: string; name?: string; asset_code?: string } }).product
      const brandStr = p?.brand ? `${p.brand} ` : ''
      const nameStr = p?.model || p?.name || 'Unit'
      const label = `${brandStr}${nameStr}`.trim()
      const sku = unit.asset_tag ?? unit.barcode ?? p?.asset_code ?? null
      const qrUrl = scannedQrUrl || (unit.qr_code ? buildPublicQrUrl(unit.qr_code) : null)

      return {
        status: 'unit_matched',
        code: raw,
        label,
        unitId: unit.id,
        serialNo: unit.serial_no ?? null,
        assetTag: unit.asset_tag ?? null,
        productName: p?.name || label,
        unitStatus: unit.status,
        entityType: 'equipment_unit',
        sku,
        qrUrl,
      }
    }

    // 2. Check catalog products in products_v (bulk or model-level barcode)
    const { data: prod, error: prodError } = await supabase
      .from('products_v')
      .select('id, name, brand, model, asset_code')
      .or(tokenProductId ? `id.eq.${tokenProductId}` : `asset_code.eq.${sanitizedCode},id.eq.${uuidParam}`)
      .maybeSingle()

    if (prodError && prodError.code !== 'PGRST116') {
      return {
        status: 'query_failed',
        code,
        error: prodError.message,
      }
    }

    if (prod) {
      const brandStr = prod.brand ? `${prod.brand} ` : ''
      const nameStr = prod.model || prod.name
      const label = `${brandStr}${nameStr}`.trim()

      return {
        status: 'product_matched',
        code,
        label,
        productId: prod.id,
        assetCode: prod.asset_code,
        productName: prod.name,
        ...(tokenProductId
          ? { entityType: 'equipment_product' as const, sku: prod.asset_code ?? null, qrUrl: scannedQrUrl }
          : {}),
      }
    }

    if (tokenUnitId || tokenProductId) {
      return {
        status: 'unknown_code',
        code: raw,
        ...(scannedQrUrl ? { qrUrl: scannedQrUrl } : {}),
        message: 'This QR label is registered, but the equipment it points to is not visible to you or no longer exists.',
      }
    }

    // 3. Check bookings by booking_no or UUID
    const { data: booking, error: bookingError } = await supabase
      .from('bookings')
      .select('id, booking_no, stage')
      .or(`booking_no.eq.${sanitizedCode},id.eq.${uuidParam}`)
      .maybeSingle()

    if (bookingError && bookingError.code !== 'PGRST116') {
      return {
        status: 'query_failed',
        code,
        error: bookingError.message,
      }
    }

    if (booking) {
      return {
        status: 'booking_matched',
        code,
        label: `Booking ${booking.booking_no} (${booking.stage})`,
        bookingId: booking.id,
        bookingNo: booking.booking_no,
        stage: booking.stage,
      }
    }

    // 4. Honest: Not found
    return {
      status: 'unknown_code',
      code,
      message: `Unknown code "${code}" — no unit or booking matches.`,
    }
  } catch (err: unknown) {
    const localMatch = await lookupLocalStore(code)
    if (localMatch) return localMatch

    const errorMsg = err instanceof Error ? err.message : String(err)
    return {
      status: 'query_failed',
      code,
      error: errorMsg,
    }
  }
}
