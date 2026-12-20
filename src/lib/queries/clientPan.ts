import { supabase } from '../supabase'

/** Client ids per request to client_directory_v. */
const PAN_BATCH = 100

/**
 * The PAN (VAT number) of a set of clients, read from `client_directory_v`.
 *
 * ## Why not an embed of `clients ( pan_vat )`
 *
 * 0324 (OS-02 close-out, R-1219.15) revokes SELECT on `clients.pan_vat` from the
 * API roles, so an embed of that column fails for every session, not only the
 * roles that should not see it. `client_directory_v` reads `clients_v`, which
 * shows the PAN to money-visible roles and null to the rest (PERMISSIONS W10).
 * Embedding a view by foreign key is not reliable, so the PAN is a second read.
 *
 * ## Why errors are thrown
 *
 * A VAT invoice printed without its buyer's PAN is a wrong document. A failed
 * read is reported to the caller rather than turned into a missing PAN.
 */
export async function fetchClientPanVatMap(clientIds: readonly string[]): Promise<Map<string, string | null>> {
  const ids = [...new Set(clientIds.filter((id) => typeof id === 'string' && id.length > 0))]
  const panByClient = new Map<string, string | null>()

  // A long register can name thousands of clients. Each request carries at most
  // PAN_BATCH ids, so the `in` filter stays well inside any URL length limit.
  for (let start = 0; start < ids.length; start += PAN_BATCH) {
    const batch = ids.slice(start, start + PAN_BATCH)
    const { data, error } = await supabase
      .from('client_directory_v')
      .select('id, pan_vat')
      .in('id', batch)

    if (error) throw new Error(`client PAN read failed: ${error.message}`)

    for (const row of (data ?? []) as Array<{ id: string; pan_vat: string | null }>) {
      panByClient.set(row.id, row.pan_vat ?? null)
    }
  }
  return panByClient
}
