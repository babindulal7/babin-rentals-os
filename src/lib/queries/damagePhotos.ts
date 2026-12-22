import { supabase } from '../supabase'

/** One saved damage photo: a live image recorded as Damage and linked to a booking (Return or Reset). */
export interface DamagePhoto {
  fileId: string
  bookingId: string
  unitId: string | null
  serial: string | null
  storagePath: string
  savedAt: string
}

type OneOrMany<T> = T | T[] | null
interface ReferenceRow {
  booking_id: string | null
  item_id: string | null
  created_at: string
  unit: OneOrMany<{ serial_no: string | null }>
  file: OneOrMany<{ id: string; storage_path: string; category: string; media_type: string; removed_at: string | null }>
}
const one = <T,>(value: OneOrMany<T>): T | null => (Array.isArray(value) ? value[0] ?? null : value)

export const damagePhotoKey = (bookingId: string, unitId: string) => `${bookingId}|${unitId}`

async function readDamagePhotos(bookingIds: readonly string[]): Promise<DamagePhoto[]> {
  if (bookingIds.length === 0) return []
  const { data, error } = await supabase
    .from('evidence_references')
    .select('booking_id, item_id, created_at, unit:product_units(serial_no), file:evidence_files(id, storage_path, category, media_type, removed_at)')
    .in('booking_id', [...bookingIds])
    .is('removed_at', null)
    .order('created_at', { ascending: true })
  // A refused or broken read is never "no photos": a charge may rest on them.
  if (error || !Array.isArray(data)) throw new Error('Damage photos could not be loaded.')

  const seen = new Set<string>()
  const photos: DamagePhoto[] = []
  for (const row of data as unknown as ReferenceRow[]) {
    const file = one(row.file)
    if (!file || !row.booking_id || file.category !== 'Damage' || file.media_type !== 'Image' || file.removed_at !== null) continue
    const key = `${row.booking_id}|${row.item_id ?? ''}|${file.id}`
    if (seen.has(key)) continue
    seen.add(key)
    photos.push({
      fileId: file.id, bookingId: row.booking_id, unitId: row.item_id, serial: one(row.unit)?.serial_no ?? null,
      storagePath: file.storage_path, savedAt: row.created_at,
    })
  }
  return photos
}

export function fetchDamagePhotos(bookingId: string): Promise<DamagePhoto[]> {
  return readDamagePhotos([bookingId])
}

/** Saved photos per `damagePhotoKey(booking, unit)`. A pair with none is absent. */
export async function countDamagePhotos(bookingIds: readonly string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  for (const photo of await readDamagePhotos(bookingIds)) {
    if (!photo.unitId) continue
    const key = damagePhotoKey(photo.bookingId, photo.unitId)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}
