/**
 * A drawn signature leaves the sign-on-glass canvas as `canvas.toDataURL('image/png')`.
 * Evidence storage takes a `Blob`, so this is the one place that decodes it — and
 * refuses anything that is not a small, genuine PNG, so a malformed or oversized
 * string never reaches storage as "evidence".
 *
 * Pure: no DOM, no network, no storage. `atob` and `Blob` exist in browsers, jsdom
 * and Node 18+.
 */
const PNG_PREFIX = 'data:image/png;base64,'

/** A full-width canvas signature is a few KB; half a megabyte is already implausible. */
export const MAX_SIGNATURE_IMAGE_BYTES = 512 * 1024

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

export function pngDataUrlToBlob(dataUrl: string | null | undefined): Blob | null {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith(PNG_PREFIX)) return null
  let binary: string
  try {
    binary = atob(dataUrl.slice(PNG_PREFIX.length))
  } catch {
    return null
  }
  if (binary.length < PNG_MAGIC.length || binary.length > MAX_SIGNATURE_IMAGE_BYTES) return null
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  if (!PNG_MAGIC.every((b, i) => bytes[i] === b)) return null
  return new Blob([bytes], { type: 'image/png' })
}
