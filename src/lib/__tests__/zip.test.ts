import { describe, it, expect } from 'vitest'
import { crc32, createZipArchive } from '../zip'

describe('zip engine', () => {
  it('computes standard CRC-32 checksums accurately', () => {
    // Standard test vector: "123456789" -> 0xcbf43926
    const data = new TextEncoder().encode('123456789')
    expect(crc32(data)).toBe(0xcbf43926)

    // Empty vector -> 0x00000000
    expect(crc32(new Uint8Array(0))).toBe(0)
  })

  it('creates a valid STORE-mode ZIP archive with multiple files', () => {
    const entries = [
      {
        name: 'test.txt',
        data: 'Hello Babin Rentals!',
      },
      {
        name: 'subfolder/data.csv',
        data: 'a,b,c\n1,2,3',
      },
    ]

    const zip = createZipArchive(entries)
    expect(zip.length).toBeGreaterThan(100)

    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)

    // Check first local header signature (PK\x03\x04 = 0x04034b50)
    expect(view.getUint32(0, true)).toBe(0x04034b50)

    // Check that End of Central Directory signature (PK\x05\x06 = 0x06054b50) exists near the end
    const eocdOffset = zip.length - 22
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50)

    // EOCD entries count should be 2
    expect(view.getUint16(eocdOffset + 8, true)).toBe(2)
    expect(view.getUint16(eocdOffset + 10, true)).toBe(2)
  })
})
