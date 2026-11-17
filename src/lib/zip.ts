/**
 * # Pure-TypeScript STORE-Mode ZIP Generator — Babin Rentals OS
 *
 * Synthesizes standard, valid PKZip archives with zero runtime dependencies.
 * Uses STORE mode (compression method 0) and computes standard CRC-32 checksums.
 * Fully compatible with Windows Explorer, macOS Archive Utility, and Linux unzip.
 */

export interface ZipEntry {
  /** Relative filename in the archive (e.g. "sales_vat_register_2083_06.csv") */
  name: string
  /** Content as raw bytes or string */
  data: Uint8Array | string
  /** Optional file timestamp (defaults to current time) */
  date?: Date | undefined
}

// Precomputed CRC-32 Table
const CRC_TABLE = new Uint32Array(256)
for (let i = 0; i < 256; i++) {
  let c = i
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
  }
  CRC_TABLE[i] = c
}

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i] ?? 0
    crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function toDosDateTime(d: Date): { dosDate: number; dosTime: number } {
  const year = Math.max(1980, d.getFullYear())
  const month = d.getMonth() + 1
  const day = d.getDate()
  const hours = d.getHours()
  const minutes = d.getMinutes()
  const seconds = d.getSeconds()

  const dosDate = ((year - 1980) << 9) | (month << 5) | day
  const dosTime = (hours << 11) | (minutes << 5) | (seconds >> 1)

  return { dosDate, dosTime }
}

const encoder = new TextEncoder()

/**
 * Creates a valid PKZip archive containing the provided entries in STORE mode.
 */
export function createZipArchive(entries: ZipEntry[]): Uint8Array {
  interface ProcessedEntry {
    nameBytes: Uint8Array
    dataBytes: Uint8Array
    crc: number
    dosDate: number
    dosTime: number
    localHeaderOffset: number
  }

  const processed: ProcessedEntry[] = []
  let totalLocalSize = 0

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name)
    const dataBytes =
      typeof entry.data === 'string' ? encoder.encode(entry.data) : entry.data
    const crc = crc32(dataBytes)
    const { dosDate, dosTime } = toDosDateTime(entry.date ?? new Date())

    const localHeaderOffset = totalLocalSize
    // 30 bytes fixed header + filename + data
    const localSize = 30 + nameBytes.length + dataBytes.length
    totalLocalSize += localSize

    processed.push({
      nameBytes,
      dataBytes,
      crc,
      dosDate,
      dosTime,
      localHeaderOffset,
    })
  }

  let centralDirSize = 0
  for (const p of processed) {
    // 46 bytes fixed central directory header + filename
    centralDirSize += 46 + p.nameBytes.length
  }

  // End of Central Directory record is 22 bytes
  const totalArchiveSize = totalLocalSize + centralDirSize + 22
  const out = new Uint8Array(totalArchiveSize)
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength)

  let cursor = 0

  // 1. Write Local File Headers + File Data
  for (const p of processed) {
    // Local file header signature: 0x04034b50
    view.setUint32(cursor, 0x04034b50, true)
    // Version needed to extract: 20 (2.0)
    view.setUint16(cursor + 4, 20, true)
    // General purpose bit flag: 0x0800 (UTF-8 filename encoding)
    view.setUint16(cursor + 6, 0x0800, true)
    // Compression method: 0 (STORE)
    view.setUint16(cursor + 8, 0, true)
    // Last mod file time
    view.setUint16(cursor + 10, p.dosTime, true)
    // Last mod file date
    view.setUint16(cursor + 12, p.dosDate, true)
    // CRC-32
    view.setUint32(cursor + 14, p.crc, true)
    // Compressed size
    view.setUint32(cursor + 18, p.dataBytes.length, true)
    // Uncompressed size
    view.setUint32(cursor + 22, p.dataBytes.length, true)
    // Filename length
    view.setUint16(cursor + 26, p.nameBytes.length, true)
    // Extra field length
    view.setUint16(cursor + 28, 0, true)

    cursor += 30

    // Filename
    out.set(p.nameBytes, cursor)
    cursor += p.nameBytes.length

    // Data
    out.set(p.dataBytes, cursor)
    cursor += p.dataBytes.length
  }

  const centralDirStart = cursor

  // 2. Write Central Directory Headers
  for (const p of processed) {
    // Central directory header signature: 0x02014b50
    view.setUint32(cursor, 0x02014b50, true)
    // Version made by: 20
    view.setUint16(cursor + 4, 20, true)
    // Version needed to extract: 20
    view.setUint16(cursor + 6, 20, true)
    // General purpose bit flag: 0x0800 (UTF-8)
    view.setUint16(cursor + 8, 0x0800, true)
    // Compression method: 0
    view.setUint16(cursor + 10, 0, true)
    // Last mod file time
    view.setUint16(cursor + 12, p.dosTime, true)
    // Last mod file date
    view.setUint16(cursor + 14, p.dosDate, true)
    // CRC-32
    view.setUint32(cursor + 16, p.crc, true)
    // Compressed size
    view.setUint32(cursor + 20, p.dataBytes.length, true)
    // Uncompressed size
    view.setUint32(cursor + 24, p.dataBytes.length, true)
    // Filename length
    view.setUint16(cursor + 28, p.nameBytes.length, true)
    // Extra field length
    view.setUint16(cursor + 30, 0, true)
    // File comment length
    view.setUint16(cursor + 32, 0, true)
    // Disk number start
    view.setUint16(cursor + 34, 0, true)
    // Internal file attributes
    view.setUint16(cursor + 36, 0, true)
    // External file attributes (standard file: 0x81a40000 -> rw-r--r--)
    view.setUint32(cursor + 38, 0x81a40000, true)
    // Relative offset of local header
    view.setUint32(cursor + 42, p.localHeaderOffset, true)

    cursor += 46

    // Filename
    out.set(p.nameBytes, cursor)
    cursor += p.nameBytes.length
  }

  // 3. Write End of Central Directory Record (EOCD)
  // EOCD signature: 0x06054b50
  view.setUint32(cursor, 0x06054b50, true)
  // Number of this disk: 0
  view.setUint16(cursor + 4, 0, true)
  // Disk with central directory: 0
  view.setUint16(cursor + 6, 0, true)
  // Total entries on this disk
  view.setUint16(cursor + 8, processed.length, true)
  // Total entries in central directory
  view.setUint16(cursor + 10, processed.length, true)
  // Size of central directory
  view.setUint32(cursor + 12, centralDirSize, true)
  // Offset of central directory start
  view.setUint32(cursor + 16, centralDirStart, true)
  // ZIP comment length: 0
  view.setUint16(cursor + 20, 0, true)

  return out
}

/**
 * Triggers a client-side download of the ZIP archive in the browser.
 */
export function downloadZip(archive: Uint8Array, filename: string): void {
  const blob = new Blob([archive as unknown as BlobPart], { type: 'application/zip' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
