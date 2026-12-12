import { afterEach, describe, expect, it, vi } from 'vitest'

// RULING 2026-12-12: the unfinished screens show in mock mode only.
describe('SHOW_UNFINISHED_SCREENS', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('is false on the live app', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_DATA_SOURCE', 'supabase')
    vi.stubEnv('MODE', 'production')
    const { SHOW_UNFINISHED_SCREENS } = await import('../liveHiddenScreens')
    expect(SHOW_UNFINISHED_SCREENS).toBe(false)
  })

  it('is true in mock mode', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_DATA_SOURCE', 'mock')
    const { SHOW_UNFINISHED_SCREENS } = await import('../liveHiddenScreens')
    expect(SHOW_UNFINISHED_SCREENS).toBe(true)
  })
})
