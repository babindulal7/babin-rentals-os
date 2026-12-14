// Shared dual-purpose QR identity, origin validation, and public allowlist contract (QR-01, QR-02, QR-05, QR-06, QR-07).
// Matches Babin Sticker Studio's src/utils/qrIdentity.js contract.

export const DEFAULT_QR_BASE_URL = 'https://babinrentals.com'
export const DEFAULT_QR_ROUTE_PREFIX = '/e/'
export const QR_TOKEN_REGEX = /^[A-Za-z0-9]{8,24}$/

export type QrEntityType =
  | 'equipment_unit'
  | 'equipment_product'
  | 'rack'
  | 'shelf'
  | 'case'
  | 'location'

export const INTERNAL_ONLY_QR_ENTITY_TYPES: ReadonlySet<QrEntityType> = new Set([
  'rack',
  'shelf',
  'location',
])

export type ParsedQrScan =
  | { valid: true; kind: 'dual_purpose_token'; token: string; url: string; raw: string }
  | { valid: true; kind: 'legacy_url'; sku: string; url: string; raw: string }
  | { valid: true; kind: 'legacy_sku'; sku: string; raw: string }
  | {
      valid: false
      kind:
        | 'empty'
        | 'unsafe_scheme'
        | 'malformed_url'
        | 'unsafe_url'
        | 'hostile_origin'
        | 'malformed_token'
        | 'unsupported_route'
      raw: string
      url?: string
      error: string
    }

export interface PublicEquipmentQrPayload {
  status: 'resolved' | 'retired' | 'unknown' | 'internal_only' | 'invalid'
  entityType: QrEntityType | null
  sku: string | null
  equipmentName: string | null
  brand: string | null
  category: string | null
  publicImageUrl: string | null
  url: string | null
  message: string
}

function stripControlChars(raw: string): string {
  return Array.from(String(raw ?? ''))
    .filter((ch) => {
      const code = ch.charCodeAt(0)
      return code >= 0x20 && code !== 0x7f
    })
    .join('')
    .trim()
}

export function isValidQrToken(token: unknown): token is string {
  return typeof token === 'string' && QR_TOKEN_REGEX.test(token)
}

export function getApprovedQrBaseUrl(): string {
  const configured =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_QR_BASE_URL
  const candidate = stripControlChars(configured || DEFAULT_QR_BASE_URL)
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
      return parsed.origin.toLowerCase()
    }
  } catch {
    // Fall back to canonical default
  }
  return DEFAULT_QR_BASE_URL
}

export function buildPublicQrUrl(token: string, baseUrl = getApprovedQrBaseUrl()): string | null {
  if (!isValidQrToken(token)) return null
  try {
    const parsed = new URL(baseUrl)
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      return null
    }
    return `${parsed.origin.toLowerCase()}${DEFAULT_QR_ROUTE_PREFIX}${token}`
  } catch {
    return null
  }
}

/**
 * Parses and strictly validates an incoming QR URL or legacy barcode/SKU scan.
 * Rejects lookalike origins, unsafe schemes, embedded credentials, and malformed tokens.
 */
export function parseDualPurposeQrInput(
  rawInput: string,
  opts: {
    approvedBaseUrl?: string
    allowLocalhost?: boolean
    allowLegacyShopLinks?: boolean
  } = {},
): ParsedQrScan {
  const cleaned = stripControlChars(rawInput)
  if (!cleaned) {
    return { valid: false, kind: 'empty', raw: String(rawInput ?? ''), error: 'Empty scan input.' }
  }

  const approvedBaseUrl = (opts.approvedBaseUrl || getApprovedQrBaseUrl()).toLowerCase()
  const allowLocalhost = opts.allowLocalhost === true
  const allowLegacyShopLinks = opts.allowLegacyShopLinks !== false

  const schemeMatch = cleaned.match(/^([a-z][a-z0-9+.-]*):/i)
  if (schemeMatch?.[1]) {
    const scheme = schemeMatch[1].toLowerCase()
    if (scheme !== 'https' && scheme !== 'http') {
      return {
        valid: false,
        kind: 'unsafe_scheme',
        raw: cleaned,
        error: `Blocked unsafe URL scheme "${scheme}:".`,
      }
    }

    let parsed: URL
    try {
      parsed = new URL(cleaned)
    } catch {
      return { valid: false, kind: 'malformed_url', raw: cleaned, error: 'Malformed QR URL.' }
    }

    if (parsed.username || parsed.password) {
      return { valid: false, kind: 'unsafe_url', raw: cleaned, error: 'Blocked URL containing credentials.' }
    }

    const isLocalHttp = allowLocalhost && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    if (parsed.protocol !== 'https:' && !isLocalHttp) {
      return { valid: false, kind: 'unsafe_scheme', raw: cleaned, error: 'Blocked non-HTTPS QR URL.' }
    }

    let approvedOrigin: URL
    try {
      approvedOrigin = new URL(approvedBaseUrl)
    } catch {
      approvedOrigin = new URL(DEFAULT_QR_BASE_URL)
    }

    const exactOriginMatch = parsed.origin.toLowerCase() === approvedOrigin.origin.toLowerCase()
    const legacyWwwMatch =
      allowLegacyShopLinks &&
      parsed.protocol === approvedOrigin.protocol &&
      parsed.port === approvedOrigin.port &&
      parsed.hostname.toLowerCase().replace(/^www\./, '') === approvedOrigin.hostname.toLowerCase().replace(/^www\./, '')

    if (!exactOriginMatch && !legacyWwwMatch) {
      return {
        valid: false,
        kind: 'hostile_origin',
        raw: cleaned,
        url: parsed.toString(),
        error: `Rejected unapproved origin "${parsed.origin}".`,
      }
    }

    if (parsed.pathname.startsWith(DEFAULT_QR_ROUTE_PREFIX)) {
      if (!exactOriginMatch) {
        return {
          valid: false,
          kind: 'hostile_origin',
          raw: cleaned,
          url: parsed.toString(),
          error: `Rejected non-canonical origin "${parsed.origin}" for token route.`,
        }
      }
      const token = parsed.pathname.slice(DEFAULT_QR_ROUTE_PREFIX.length).replace(/\/$/, '')
      if (!token || token.includes('/') || !isValidQrToken(token)) {
        return {
          valid: false,
          kind: 'malformed_token',
          raw: cleaned,
          url: parsed.toString(),
          error: 'Malformed QR token.',
        }
      }
      return {
        valid: true,
        kind: 'dual_purpose_token',
        token,
        url: `${approvedOrigin.origin.toLowerCase()}${DEFAULT_QR_ROUTE_PREFIX}${token}`,
        raw: cleaned,
      }
    }

    if (allowLegacyShopLinks) {
      const skuParam = parsed.searchParams.get('sku')
      if (skuParam && /^\/products\/[^/]+\/?$/i.test(parsed.pathname)) {
        return {
          valid: true,
          kind: 'legacy_url',
          sku: stripControlChars(skuParam),
          url: parsed.toString(),
          raw: cleaned,
        }
      }
      const itemMatch = parsed.pathname.match(/^\/items\/([^/]+)\/?$/i)
      if (itemMatch?.[1]) {
        return {
          valid: true,
          kind: 'legacy_url',
          sku: stripControlChars(decodeURIComponent(itemMatch[1])),
          url: parsed.toString(),
          raw: cleaned,
        }
      }
    }

    return {
      valid: false,
      kind: 'unsupported_route',
      raw: cleaned,
      url: parsed.toString(),
      error: `Unrecognized QR route "${parsed.pathname}".`,
    }
  }

  return {
    valid: true,
    kind: 'legacy_sku',
    sku: cleaned,
    raw: cleaned,
  }
}

/**
 * Enforces the strict public allowlist on any RPC response for `/e/:token` (QR-05, QR-07).
 * Strips all non-allowlisted fields and protects internal-only entities (rack/shelf/location).
 */
export function sanitizePublicQrResponse(
  row: Record<string, unknown> | null | undefined,
  token: string,
  baseUrl = getApprovedQrBaseUrl(),
): PublicEquipmentQrPayload {
  const url = buildPublicQrUrl(token, baseUrl)
  if (!isValidQrToken(token)) {
    return {
      status: 'invalid',
      entityType: null,
      sku: null,
      equipmentName: null,
      brand: null,
      category: null,
      publicImageUrl: null,
      url: null,
      message: 'This QR code is malformed or invalid.',
    }
  }
  if (!row || row.status === 'unknown') {
    return {
      status: 'unknown',
      entityType: null,
      sku: null,
      equipmentName: null,
      brand: null,
      category: null,
      publicImageUrl: null,
      url,
      message: 'We could not find active equipment matching this QR code.',
    }
  }
  if (row.status === 'retired') {
    return {
      status: 'retired',
      entityType: null,
      sku: null,
      equipmentName: null,
      brand: null,
      category: null,
      publicImageUrl: null,
      url,
      message: 'This equipment label has been retired. Contact Babin Rentals if you found this item.',
    }
  }

  const rawEntity = typeof row.entity_type === 'string' ? (row.entity_type as QrEntityType) : 'equipment_unit'
  if (row.status === 'internal_only' || INTERNAL_ONLY_QR_ENTITY_TYPES.has(rawEntity)) {
    return {
      status: 'internal_only',
      entityType: rawEntity,
      sku: null,
      equipmentName: null,
      brand: null,
      category: null,
      publicImageUrl: null,
      url,
      message: 'This is an internal Babin Rentals operational label.',
    }
  }

  const rawImage = typeof row.public_image_url === 'string' ? row.public_image_url.trim() : ''
  const safeImage = /^https:\/\//i.test(rawImage) ? rawImage : null

  return {
    status: 'resolved',
    entityType: rawEntity,
    sku: typeof row.sku === 'string' && row.sku.trim() ? row.sku.trim() : null,
    equipmentName: typeof row.equipment_name === 'string' && row.equipment_name.trim() ? row.equipment_name.trim() : null,
    brand: typeof row.brand === 'string' && row.brand.trim() ? row.brand.trim() : null,
    category: typeof row.category === 'string' && row.category.trim() ? row.category.trim() : null,
    publicImageUrl: safeImage,
    url,
    message: 'Verified Babin Rentals equipment.',
  }
}
