// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

function makeMockAudioContext() {
  const osc = {
    type: 'sine',
    frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  }
  const gain = {
    gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
  }
  const ctx = {
    state: 'running' as AudioContextState,
    currentTime: 0,
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    createOscillator: vi.fn(() => osc),
    createGain: vi.fn(() => gain),
  }
  return { ctx, osc, gain }
}

describe('sound engine', () => {
  beforeEach(() => {
    vi.resetModules()
    localStorage.clear()
  })

  it('persists enabled state to localStorage and respects mute', async () => {
    const { ctx } = makeMockAudioContext()
    const Ctor = vi.fn(() => ctx)
    ;(window as unknown as { AudioContext?: unknown }).AudioContext = Ctor

    const { sound } = await import('../sound')
    expect(sound.isEnabled()).toBe(true)

    sound.setEnabled(false)
    expect(sound.isEnabled()).toBe(false)
    expect(localStorage.getItem('babin_sound_enabled')).toBe('false')

    sound.playScan()
    expect(Ctor).not.toHaveBeenCalled()

    sound.setEnabled(true)
    sound.playScan()
    sound.playSuccess()
    sound.playError()
    sound.playClick()
    expect(Ctor).toHaveBeenCalledTimes(1)
    expect(ctx.createOscillator).toHaveBeenCalledTimes(6) // 1 + 3 + 1 + 1
  })
})
