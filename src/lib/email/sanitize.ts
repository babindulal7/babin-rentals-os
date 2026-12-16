/**
 * Dependency-free HTML & URL sanitization helpers for email rendering.
 * Keeps `src/lib/email/templates.ts` strictly inside `tsconfig.json` `include: ["src"]`
 * while matching the escaping and HTTPS rules in `supabase/functions/send-email/renderEmailHtml.ts`.
 */

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char)
}

function hasDisallowedUrlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code <= 0x20 || code === 0x7f) return true
    const ch = value[i]
    if (ch === '<' || ch === '>' || ch === '"' || ch === '\\') return true
  }
  return false
}

// Reject non-HTTPS, credential-bearing, markup-bearing, and control-character URLs.
export function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim() || hasDisallowedUrlChar(value)) {
    return null
  }
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && url.hostname ? url.href : null
  } catch {
    return null
  }
}

const SIMPLE_EMAIL_RE = /^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/

export function safeSenderEmail(value: unknown, fallback = 'no-reply@babinrentals.com'): string {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (SIMPLE_EMAIL_RE.test(trimmed)) return trimmed
  }
  return fallback
}
