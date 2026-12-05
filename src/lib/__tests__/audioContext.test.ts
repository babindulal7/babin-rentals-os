// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { audioContextClass } from '../audioContext'

describe('audioContextClass', () => {
  const win = window as typeof window & {
    AudioContext?: typeof AudioContext
    webkitAudioContext?: typeof AudioContext
  }
  const origAudioContext = win.AudioContext
  const origWebkit = win.webkitAudioContext

  afterEach(() => {
    if (origAudioContext === undefined) delete win.AudioContext
    else win.AudioContext = origAudioContext
    if (origWebkit === undefined) delete win.webkitAudioContext
    else win.webkitAudioContext = origWebkit
  })

  it('returns standard AudioContext when available', () => {
    const FakeAudio = function () {} as unknown as typeof AudioContext
    const FakeWebkit = function () {} as unknown as typeof AudioContext
    win.AudioContext = FakeAudio
    win.webkitAudioContext = FakeWebkit
    expect(audioContextClass()).toBe(FakeAudio)
  })

  it('falls back to webkitAudioContext when AudioContext is absent', () => {
    const FakeWebkit = function () {} as unknown as typeof AudioContext
    delete win.AudioContext
    win.webkitAudioContext = FakeWebkit
    expect(audioContextClass()).toBe(FakeWebkit)
  })

  it('returns undefined when neither constructor exists', () => {
    delete win.AudioContext
    delete win.webkitAudioContext
    expect(audioContextClass()).toBeUndefined()
  })
})
