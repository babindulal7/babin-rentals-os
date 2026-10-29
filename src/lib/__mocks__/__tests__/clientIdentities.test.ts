import { afterEach, describe, expect, it, vi } from 'vitest'
import { createClientIdentityMock } from '../clientIdentities'
import { createMemoryBackend, createMockStorage } from '../storage'
import type { Row, Store } from '../engine'

const actorId = '00000000-0000-4000-8000-000000000001'
const clientId = '00000000-0000-4000-8000-000000000002'
const otherClientId = '00000000-0000-4000-8000-000000000003'
const fileId = '00000000-0000-4000-8000-000000000004'
const docKey = '00000000-0000-4000-8000-000000000005'
const roles = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver', 'Client'] as const

function setup(role: string = 'Owner') {
  const store: Store = {
    users: [{ id: actorId, primary_role: role, is_active: true, branch_id: 'A', client_id: clientId }],
    clients: [{ id: clientId, created_by: actorId }, { id: otherClientId }],
    bookings: [{ id: 'booking', client_id: clientId, branch_id: 'A' }],
  }
  const backend = createMemoryBackend()
  const identities = createClientIdentityMock({
    store, actor: () => actorId,
    commit: (table, row) => { (store[table] ??= []).push(row) },
    persist: vi.fn(), storageObject: (path) => backend.get(`client-identities/${path}`),
  })
  const storage = createMockStorage(backend, identities.objectAllowed)
  return { store, backend, identities, storage }
}

async function uploadProof(env: ReturnType<typeof setup>) {
  const path = `${clientId}/${actorId}/${fileId}.jpg`
  const up = await env.storage.from('client-identities').upload(path, 'private image', { contentType: 'image/jpeg' })
  expect(up.error).toBeNull()
  const object = await env.backend.get(`client-identities/${path}`)
  if (!object) throw new Error('Test upload did not persist')
  const input = { id: fileId, client_uuid: fileId, client_id: clientId, storage_path: path, content_type: 'image/jpeg', size_bytes: object.size, content_hash: object.contentHash }
  const registration = await env.identities.register(input)
  expect(registration).toEqual({ data: fileId, error: null })
  return { path, input }
}

async function addId(env: ReturnType<typeof setup>, extra: Row = {}) {
  await uploadProof(env)
  const row = env.identities.prepare('client_id_documents', { client_uuid: docKey, client_id: clientId, id_type: 'citizenship_card', id_number: '27-01-79-12345', evidence_file_id: fileId, expiry_date: null, ...extra })
  env.store['client_id_documents']?.push(row)
  env.identities.audit('client_id_documents', row, 'Create')
  return row
}

afterEach(() => { vi.useRealTimers() })

describe('T2-12 mock client identity capture', () => {
  it.each(roles)('limits %s capture to the database role set', async (role) => {
    const env = setup(role)
    const response = await env.storage.from('client-identities').upload(`${clientId}/${actorId}/${fileId}.jpg`, 'image', { contentType: 'image/jpeg' })
    expect(response.error === null).toBe(['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician'].includes(role))
  })

  it('keeps same-key retries idempotent and refuses mismatched content without replacing bytes', async () => {
    const env = setup()
    const { input, path } = await uploadProof(env)
    expect(await env.identities.register(input)).toEqual({ data: fileId, error: null })
    expect((await env.identities.register({ ...input, content_hash: '0'.repeat(64) })).error).not.toBeNull()
    const duplicate = await env.storage.from('client-identities').upload(path, 'changed', { contentType: 'image/jpeg' })
    expect(duplicate.error?.statusCode).toBe('409')
    expect(env.store['client_identity_files']).toHaveLength(1)
    expect(await (await env.storage.from('client-identities').download(path)).data?.text()).toBe('private image')
  })

  it('requires a registered same-client photo and government ID details', async () => {
    const env = setup()
    expect(() => env.identities.prepare('client_id_documents', { client_id: clientId, client_uuid: docKey, id_type: 'passport', id_number: 'P123' })).toThrow('uploaded ID photo')
    await uploadProof(env)
    expect(() => env.identities.prepare('client_id_documents', { client_id: otherClientId, client_uuid: docKey, id_type: 'passport', id_number: 'P123', evidence_file_id: fileId })).toThrow('belonging to this client')
    expect(() => env.identities.prepare('client_id_documents', { client_id: clientId, client_uuid: docKey, id_type: 'citizenship_card', id_number: 'P123', evidence_file_id: fileId, expiry_date: '2030-01-01' })).toThrow('no expiry')
  })

  it('applies Kathmandu midnight when marking an expiring document valid', async () => {
    const env = setup()
    await addId(env, { id_type: 'passport', expiry_date: '2026-10-28' })
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-28T19:00:00Z'))
    expect(env.identities.read('client_id_documents_v')?.[0]?.['is_valid']).toBe(false)
    expect(env.identities.validClient(clientId)).toBe(false)
  })

  it('deactivates a collector but refuses identity edits or reactivation', async () => {
    const env = setup()
    await uploadProof(env)
    const collector = env.identities.prepare('client_collectors', { client_id: clientId, client_uuid: docKey, name: 'Asha Rai', phone: '9801234567', evidence_file_id: fileId })
    expect(env.identities.deactivate(collector, { is_active: false })).toMatchObject({ is_active: false, updated_by: actorId })
    expect(() => env.identities.deactivate(collector, { is_active: false, name: 'Different person' })).toThrow('immutable')
    expect(() => env.identities.deactivate({ ...collector, is_active: false }, { is_active: true })).toThrow('immutable')
  })
})

describe('T2-12 mock privacy', () => {
  it('masks full numbers and photo paths after switching to Warehouse, including raw table reads', async () => {
    const env = setup()
    const doc = await addId(env)
    const path = `${clientId}/${actorId}/${fileId}.jpg`
    env.store['users']![0]!['primary_role'] = 'Warehouse'
    const view = env.identities.read('client_id_documents_v')?.[0]
    expect(view).toMatchObject({ id: doc['id'], id_number: '••••-••••', evidence_file_id: null, has_photo: true, is_valid: true })
    expect(JSON.stringify(env.identities.read('client_id_documents'))).not.toContain('27-01-79-12345')
    expect(env.identities.read('client_identity_files')).toEqual([])
    expect((await env.storage.from('client-identities').download(path)).error?.statusCode).toBe('403')
    expect((await env.storage.from('client-identities').createSignedUrl(path)).error?.statusCode).toBe('403')
    expect((await env.storage.from('client-identities').list()).data).toEqual([])
  })

  it('lets an owning client read its photo, keeps its ID masked, and denies captures', async () => {
    const env = setup()
    await addId(env)
    env.store['users']![0]!['primary_role'] = 'Client'
    expect(env.identities.read('client_id_documents_v')?.[0]).toMatchObject({ id_number: '••••-••••', evidence_file_id: fileId })
    expect((await env.storage.from('client-identities').download(`${clientId}/${actorId}/${fileId}.jpg`)).error).toBeNull()
    expect(env.identities.allowed(clientId, true)).toBe(false)
    expect(env.identities.allowed(otherClientId)).toBe(false)
  })

  it('denies cross-branch and inactive staff', async () => {
    const env = setup('Warehouse')
    expect(env.identities.allowed(otherClientId)).toBe(false)
    env.store['users']![0]!['branch_id'] = 'B'
    expect(env.identities.allowed(clientId)).toBe(false)
    env.store['users']![0]!['primary_role'] = 'Owner'
    env.store['users']![0]!['is_active'] = false
    expect(env.identities.allowed(clientId)).toBe(false)
  })

  it('writes audit records without ID numbers, file paths or image hashes', async () => {
    const env = setup()
    await addId(env, { notes: '27-01-79-12345' })
    const audit = JSON.stringify(env.store['audit_events'])
    expect(audit).not.toContain('27-01-79-12345')
    expect(audit).not.toContain('storage_path')
    expect(audit).not.toContain('content_hash')
    expect(audit).not.toContain('evidence_file_id')
  })
})
