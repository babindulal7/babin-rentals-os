import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { fetchClientIdentityPhotoUrl, uploadClientIdentityPhoto } from '../clientIdentityStorage'

const mocks = vi.hoisted(() => ({ upload: vi.fn(), rpc: vi.fn(), from: vi.fn(), signed: vi.fn() }))
vi.mock('../supabase', () => ({
  supabase: { rpc: mocks.rpc, from: mocks.from, storage: { from: () => ({ upload: mocks.upload, createSignedUrl: mocks.signed }) } },
}))
vi.mock('../dataAccess', () => ({ generateClientUuid: () => '00000000-0000-4000-8000-000000000003' }))

const clientId = '00000000-0000-4000-8000-000000000001'
const userId = '00000000-0000-4000-8000-000000000002'
const clientUuid = '00000000-0000-4000-8000-000000000003'
const path = `${clientId}/${userId}/${clientUuid}.jpg`
const file = new Blob(['photo bytes'], { type: 'image/jpeg' })

beforeEach(() => {
  vi.resetAllMocks()
  mocks.upload.mockResolvedValue({ data: { path }, error: null })
  mocks.rpc.mockResolvedValue({ data: clientUuid, error: null })
})
afterEach(() => vi.unstubAllGlobals())

describe('private client identity photos', () => {
  it('registers the uploaded image with a client-scoped path and stable retry key', async () => {
    expect(await uploadClientIdentityPhoto({ file, clientId, userId, clientUuid })).toEqual({ id: clientUuid })
    expect(mocks.upload).toHaveBeenCalledWith(path, file, { upsert: false, contentType: 'image/jpeg' })
    expect(mocks.rpc).toHaveBeenCalledWith('register_client_identity_file', {
      p_input: expect.objectContaining({ id: clientUuid, client_uuid: clientUuid, client_id: clientId, storage_path: path, content_hash: expect.stringMatching(/^[0-9a-f]{64}$/) }),
    })
    expect(mocks.signed).not.toHaveBeenCalled()
  })

  it('reconciles a duplicate upload through the same metadata key without replacing bytes', async () => {
    mocks.upload.mockResolvedValue({ data: null, error: { statusCode: '409', message: 'Duplicate' } })
    await expect(uploadClientIdentityPhoto({ file, clientId, userId, clientUuid })).resolves.toEqual({ id: clientUuid })
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
  })

  it('does not register a failed upload', async () => {
    mocks.upload.mockResolvedValue({ data: null, error: { statusCode: '403', message: 'Denied' } })
    await expect(uploadClientIdentityPhoto({ file, clientId, userId, clientUuid })).rejects.toThrow('upload failed')
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('refuses an unconfirmed registration instead of reporting a photo saved', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'Hash differs' } })
    await expect(uploadClientIdentityPhoto({ file, clientId, userId, clientUuid })).rejects.toThrow('could not be registered')
  })

  it('refuses offline writes before storage or metadata is touched', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    await expect(uploadClientIdentityPhoto({ file, clientId, userId, clientUuid })).rejects.toThrow('Connect')
    expect(mocks.upload).not.toHaveBeenCalled()
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('rejects oversized and unsupported images before uploading', async () => {
    await expect(uploadClientIdentityPhoto({ file: new Blob(['x'], { type: 'application/pdf' }), clientId, userId })).rejects.toThrow('JPEG')
    await expect(uploadClientIdentityPhoto({ file: new Blob([new Uint8Array(3 * 1024 * 1024 + 1)], { type: 'image/jpeg' }), clientId, userId })).rejects.toThrow('3 MB')
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it('never asks storage for a photo when the metadata read is denied', async () => {
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { message: 'denied' } }) }
    mocks.from.mockReturnValue(query)
    await expect(fetchClientIdentityPhotoUrl(clientUuid)).rejects.toThrow('unavailable for your account')
    expect(mocks.signed).not.toHaveBeenCalled()
  })
})
