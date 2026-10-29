import type { PgError, Row, Store } from './engine'
import type { StoredObject } from './storage'

// T2-12's local mimic. Hosted privacy/custody proof remains the real Postgres gate.
const WRITERS = new Set(['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician'])
const MANAGERS = new Set(['Owner', 'Admin', 'Manager'])
const TYPES = new Set(['citizenship_card', 'passport', 'driving_licence', 'pan_card', 'voter_id', 'other'])
const FORMATS: Readonly<Record<string, string>> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const BASE_TABLES = new Set(['client_identity_files', 'client_id_documents', 'client_collectors'])
const IDENTITY_TABLES = new Set([...BASE_TABLES, 'client_id_documents_v', 'client_collectors_v'])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface IdentityContext {
  store: Store
  actor: () => string | undefined
  commit: (table: string, row: Row, at: string) => void
  persist: () => void
  storageObject: (path: string) => Promise<StoredObject | undefined>
}

const without = (row: Row, fields: string[]): Row => Object.fromEntries(Object.entries(row).filter(([key]) => !fields.includes(key)))
const text = (value: unknown): string => typeof value === 'string' ? value.trim() : ''
const errorResult = (error: unknown): { data: null; error: PgError } => ({ data: null, error: { code: '42501', message: error instanceof Error ? error.message : String(error) } })

export function createClientIdentityMock(context: IdentityContext) {
  const { store } = context
  for (const table of BASE_TABLES) store[table] ??= []
  const user = (): Row | undefined => store['users']?.find((row) => row['id'] === context.actor() && row['is_active'] === true && row['deactivated_at'] == null)
  const role = (): string => text(user()?.['primary_role'])
  const ownClient = (): unknown => user()?.['client_id'] ?? store['portal_users']?.find((row) =>
    row['auth_user_id'] === context.actor() && row['status'] === 'Active')?.['client_id']

  function allowed(clientId: unknown, write = false): boolean {
    const actor = context.actor()
    const current = user()
    if (!actor || !current || typeof clientId !== 'string') return false
    const currentRole = role()
    if (currentRole === 'Client') return !write && ownClient() === clientId
    if (write && !WRITERS.has(currentRole)) return false
    if (!store['clients']?.some((row) => row['id'] === clientId)) return false
    if (currentRole === 'Owner' || currentRole === 'Admin') return true
    if (currentRole === 'Driver') {
      // RULING 2026-10-28: D4's trip contacts never open an identity archive.
      return false
    }
    if (['Manager', 'Coordinator'].includes(currentRole) && store['clients']?.some((row) => row['id'] === clientId && row['created_by'] === actor && row['deactivated_at'] == null)) return true
    return (store['bookings'] ?? []).some((booking) => {
      if (booking['client_id'] !== clientId || !current['branch_id'] || booking['branch_id'] !== current['branch_id'] || booking['archived_at'] != null) return false
      if (currentRole !== 'Warehouse' && currentRole !== 'Technician') return true
      const grants = (store['operations_grants'] ?? []).filter((grant) => grant['user_id'] === actor && grant['operation'] === 'handover')
      return grants.length === 0 || grants.some((grant) => grant['revoked_at'] == null && grant['branch_id'] === booking['branch_id'])
    })
  }

  const photoAllowed = (clientId: unknown): boolean => allowed(clientId) && (MANAGERS.has(role()) || (role() === 'Client' && clientId === ownClient()))
  const registeredPhoto = (document: Row): boolean => Boolean(store['client_identity_files']?.some((file) => file['id'] === document['evidence_file_id'] && file['client_id'] === document['client_id']))
  const valid = (document: Row): boolean => {
    const today = new Date(Date.now() + 345 * 60_000).toISOString().slice(0, 10)
    return registeredPhoto(document) && Boolean(text(document['id_number'])) && (document['expiry_date'] == null || (typeof document['expiry_date'] === 'string' && document['expiry_date'] >= today))
  }

  function read(table: string): Row[] | null {
    if (!IDENTITY_TABLES.has(table)) return null
    const base = table.replace(/_v$/, '')
    const rows = (store[base] ?? []).filter((row) => allowed(row['client_id']))
    if (base === 'client_identity_files') return rows.filter((row) => photoAllowed(row['client_id']))
    if (!table.endsWith('_v')) return rows.map((row) => without(row, ['id_number', 'evidence_file_id', 'notes']))
    return rows.map((row) => ({
      ...row,
      id_number: row['id_number'] == null ? null : MANAGERS.has(role()) ? row['id_number'] : '••••-••••',
      evidence_file_id: photoAllowed(row['client_id']) ? row['evidence_file_id'] : null,
      notes: MANAGERS.has(role()) ? row['notes'] ?? null : null,
      has_photo: registeredPhoto(row),
      ...(base === 'client_id_documents' ? { is_valid: valid(row) } : {}),
    }))
  }

  function audit(table: string, row: Row, action: 'Create' | 'Update'): void {
    const now = new Date().toISOString()
    context.commit('audit_events', {
      id: crypto.randomUUID(), client_uuid: crypto.randomUUID(), event_class: 'status change', category: 'Administration', module: 'Clients', action,
      severity: 'Informational', status: 'Success', table_name: table, record_id: row['id'], actor_id: context.actor(), actor_role: role(), created_at: now,
      new_values: without(row, ['id_number', 'evidence_file_id', 'storage_path', 'content_hash', 'notes']),
    }, now)
  }

  function prepare(table: string, incoming: Row): Row {
    if (!BASE_TABLES.has(table) || table === 'client_identity_files') throw new Error('Identity file records must be registered after uploading the photo.')
    if (!allowed(incoming['client_id'], true)) throw new Error('Client identity is outside your permitted scope.')
    if (!UUID.test(text(incoming['client_uuid']))) throw new Error('A valid identity request key is required.')
    if (!registeredPhoto(incoming)) throw new Error('An uploaded ID photo belonging to this client is required.')
    const now = new Date().toISOString()
    const row: Row = { ...incoming, id: incoming['id'] ?? crypto.randomUUID(), created_by: context.actor(), created_at: now, updated_by: context.actor(), updated_at: now }
    if (table === 'client_id_documents') {
      if (!TYPES.has(text(row['id_type'])) || !text(row['id_number'])) throw new Error('A valid ID type and number are required.')
      if (row['id_type'] === 'citizenship_card' && row['expiry_date'] != null) throw new Error('Citizenship cards have no expiry date.')
      if (row['expiry_date'] != null && !/^\d{4}-\d{2}-\d{2}$/.test(text(row['expiry_date']))) throw new Error('Use a valid expiry date.')
      row['verified_at'] = now
      row['verified_by'] = context.actor()
      row['notes'] ??= null
    } else {
      if (!text(row['name']) || !text(row['phone'])) throw new Error('Collector name and phone are required.')
      row['is_active'] = true
      row['role_title'] ??= null
      row['id_type'] ??= null
      row['id_number'] ??= null
    }
    return row
  }

  function deactivate(row: Row, patch: Row): Row {
    if (!allowed(row['client_id'], true) || row['is_active'] !== true || patch['is_active'] !== false || Object.keys(patch).some((key) => key !== 'is_active')) {
      throw new Error('Identity records are immutable. Only an active collector can be deactivated.')
    }
    return { is_active: false, updated_by: context.actor(), updated_at: new Date().toISOString() }
  }

  function objectAllowed(path: string, upload: boolean): boolean {
    const [clientId, actorId, filename, extra] = path.split('/')
    if (!clientId || !actorId || !filename || extra !== undefined || !UUID.test(clientId)) return false
    if (upload) return allowed(clientId, true) && actorId === context.actor() && /^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(filename)
    return photoAllowed(clientId) && Boolean(store['client_identity_files']?.some((file) => file['storage_path'] === path && file['client_id'] === clientId))
  }

  async function register(input: Record<string, unknown>): Promise<{ data: string | null; error: PgError | null }> {
    try {
      const id = text(input['id'])
      const clientId = text(input['client_id'])
      const path = text(input['storage_path'])
      const hash = text(input['content_hash'])
      const type = text(input['content_type'])
      const size = input['size_bytes']
      const expected = `${clientId}/${context.actor()}/${id}.${FORMATS[type] ?? ''}`
      if (!UUID.test(id) || input['client_uuid'] !== id || path !== expected || !/^[a-f0-9]{64}$/.test(hash) || !FORMATS[type] || !Number.isSafeInteger(size) || Number(size) <= 0 || Number(size) > 3 * 1024 * 1024 || !objectAllowed(path, true)) {
        throw new Error('Identity photo registration is invalid or outside your permitted scope.')
      }
      const photo = await context.storageObject(path)
      if (!photo || photo.contentHash !== hash || photo.size !== size || photo.mimeType !== type) throw new Error('The uploaded private ID photo could not be verified.')
      const existing = store['client_identity_files']?.find((row) => row['id'] === id || row['client_uuid'] === id || row['storage_path'] === path)
      if (existing) {
        if (existing['id'] !== id || existing['client_uuid'] !== id || existing['client_id'] !== clientId || existing['created_by'] !== context.actor() || existing['storage_path'] !== path || existing['content_hash'] !== hash || existing['content_type'] !== type || existing['size_bytes'] !== size) throw new Error('This retry ID was already used for a different identity photo.')
        return { data: id, error: null }
      }
      const now = new Date().toISOString()
      const row = { ...input, created_by: context.actor(), created_at: now }
      context.commit('client_identity_files', row, now)
      audit('client_identity_files', row, 'Create')
      context.persist()
      return { data: id, error: null }
    } catch (error) { return errorResult(error) }
  }

  return { read, allowed, prepare, deactivate, audit, objectAllowed, register,
    safeReturned: (row: Row): Row => without(row, ['id_number', 'evidence_file_id', 'notes', 'storage_path', 'content_hash']),
    handles: (table: string): boolean => IDENTITY_TABLES.has(table),
    validClient: (clientId: unknown): boolean => allowed(clientId) && (store['client_id_documents'] ?? []).some((row) => row['client_id'] === clientId && valid(row)),
  }
}
