import { describe, it, expect } from 'vitest'
import { pngDataUrlToBlob, MAX_SIGNATURE_IMAGE_BYTES } from '../signatureImage'

const MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

function pngDataUrl(extra = 8, magic: number[] = MAGIC): string {
  const bytes = new Uint8Array(magic.length + extra).fill(7)
  magic.forEach((b, i) => { bytes[i] = b })
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return `data:image/png;base64,${btoa(s)}`
}

describe('pngDataUrlToBlob', () => {
  it('decodes a genuine PNG data URL into an image/png blob of the right size', () => {
    const blob = pngDataUrlToBlob(pngDataUrl(24))
    expect(blob).not.toBeNull()
    expect(blob?.type).toBe('image/png')
    expect(blob?.size).toBe(MAGIC.length + 24)
  })

  it('refuses anything that is not a PNG data URL', () => {
    expect(pngDataUrlToBlob(undefined)).toBeNull()
    expect(pngDataUrlToBlob(null)).toBeNull()
    expect(pngDataUrlToBlob('')).toBeNull()
    expect(pngDataUrlToBlob('https://example.com/sig.png')).toBeNull()
    expect(pngDataUrlToBlob('data:image/jpeg;base64,AAAA')).toBeNull()
  })

  it('refuses bad base64 and bytes that are not a PNG', () => {
    expect(pngDataUrlToBlob('data:image/png;base64,***not base64***')).toBeNull()
    expect(pngDataUrlToBlob(pngDataUrl(16, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0]))).toBeNull()
  })

  it('refuses an image over the size cap, and one too short to be a PNG', () => {
    expect(pngDataUrlToBlob(pngDataUrl(MAX_SIGNATURE_IMAGE_BYTES))).toBeNull()
    expect(pngDataUrlToBlob(`data:image/png;base64,${btoa('abc')}`)).toBeNull()
  })
})
