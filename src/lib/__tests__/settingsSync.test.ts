import { describe, it, expect, vi, beforeEach } from 'vitest'

const { fromMock, rpcMock, captureErrorMock, applyRemoteSettingsMock, writeSettingsMock, saveUserLanguageMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  rpcMock: vi.fn(),
  captureErrorMock: vi.fn(),
  applyRemoteSettingsMock: vi.fn(),
  writeSettingsMock: vi.fn(),
  saveUserLanguageMock: vi.fn(),
}))

vi.mock('../supabase', () => ({
  newClientUuid: () => 'uuid-1',
  supabase: {
    from: fromMock,
    rpc: rpcMock,
  },
}))

vi.mock('../monitoring', () => ({
  captureError: captureErrorMock,
}))

vi.mock('../languagePreferences', () => ({
  saveUserLanguage: saveUserLanguageMock,
}))

vi.mock('../settingsStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../settingsStore')>()
  return {
    ...actual,
    applyRemoteSettings: applyRemoteSettingsMock,
    writeSettings: writeSettingsMock,
  }
})

import { SettingsConflictError, hydrateSharedSettings, saveSettings } from '../settingsSync'

describe('settingsSync', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('hydrates remote settings and logs captureError on failure without throwing', async () => {
    fromMock.mockReturnValueOnce({
      select: async () => ({ data: [{ key: 'organisationName', value: 'Babin', scope: 'org', location_id: null }], error: null }),
    })
    await hydrateSharedSettings()
    expect(applyRemoteSettingsMock).toHaveBeenCalledTimes(1)

    fromMock.mockReturnValueOnce({
      select: async () => ({ data: null, error: { message: 'offline' } }),
    })
    await hydrateSharedSettings()
    expect(captureErrorMock).toHaveBeenCalledTimes(1)
  })

  it('writes shared settings via RPC and unwraps GATE prefixes on refusal', async () => {
    rpcMock.mockResolvedValueOnce({ error: null })
    await saveSettings({ organisationName: 'Babin Studio' })
    expect(rpcMock).toHaveBeenCalledWith(
      'set_setting',
      expect.objectContaining({ p_key: 'organisationName', p_value: 'Babin Studio' }),
    )

    rpcMock.mockResolvedValueOnce({ error: { message: 'GATE:P3|Only Owner may change this.' } })
    await expect(saveSettings({ organisationName: 'X' })).rejects.toThrow('Only Owner may change this.')
  })
})

// CFG-03 (0296): a save says which revision it replaces; a stale save is refused, not an overwrite.
describe('settingsSync revisions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('reads revisions when the database has them, and falls back when the column is missing', async () => {
    fromMock.mockReturnValueOnce({
      select: async () => ({ data: [{ key: 'organisationName', value: 'Babin', scope: 'org', location_id: null, revision: 4 }], error: null }),
    })
    await hydrateSharedSettings()
    expect(applyRemoteSettingsMock).toHaveBeenLastCalledWith(expect.any(Array), { revisions: true })

    fromMock
      .mockReturnValueOnce({ select: async () => ({ data: null, error: { code: '42703', message: 'column settings.revision does not exist' } }) })
      .mockReturnValueOnce({ select: async () => ({ data: [], error: null }) })
    await hydrateSharedSettings()
    expect(applyRemoteSettingsMock).toHaveBeenLastCalledWith([])
    expect(captureErrorMock).not.toHaveBeenCalled()
  })

  it('sends no revision and no reason before revisions are known (database without 0296)', async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: null })
    await saveSettings({ organisationName: 'Babin Studio' }, { reason: 'rebrand' })
    const args = rpcMock.mock.calls[0]![1] as Record<string, unknown>
    expect(args).not.toHaveProperty('p_expected_revision')
    expect(args).not.toHaveProperty('p_reason')
  })

  it('turns a stale refusal into SettingsConflictError and re-reads the values', async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: 'GATE:gate.settings.stale|This setting was changed by Asha at 13 Dec 14:02 (Kathmandu time). Reload Settings to see the new value, then try again.' },
    })
    fromMock.mockReturnValueOnce({ select: async () => ({ data: [], error: null }) })
    const err = await saveSettings({ organisationName: 'X' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(SettingsConflictError)
    expect((err as Error).message).toMatch(/changed by Asha/)
    expect(fromMock).toHaveBeenCalledWith('settings')
  })
})
