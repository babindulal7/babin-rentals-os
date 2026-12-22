/**
 * RULING 2026-12-22 (R-1222.6): the Evidence page and the booking photo steps are
 * retired. Old links must land on the booking, and nothing may link to the page.
 * Damage photos, signatures, ID photos, delivery proof and bill photos stay.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FIELD_SECTIONS } from '../modules/settings/sections'

const SRC = join(process.cwd(), 'src')
const read = (path: string) => readFileSync(join(SRC, path), 'utf8')
const screens = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__') && !/\.test\./.test(f))

describe('the retired Evidence page', () => {
  it('sends an old /evidence link to its booking', () => {
    expect(read('App.tsx')).toMatch(/path="\/rentals\/:bookingNo\/evidence"\s+element=\{<EvidenceRetiredRedirect \/>\}/)
    expect(existsSync(join(SRC, 'modules/rentals/EvidenceWorkspace.tsx'))).toBe(false)
  })

  it('is linked from no screen', () => {
    const linking = screens.filter((f) => /\/evidence`/.test(read(f).replace(/^\s*(\*|\/\/).*$/gm, '')))
    expect(linking).toEqual([])
  })

  it('leaves no photo-count setting that would do nothing', () => {
    const keys = Object.values(FIELD_SECTIONS).flat().flatMap((s) => (s?.fields ?? []).map((f) => f.settingKey))
    expect(keys).not.toContain('packingPhotosRequired')
  })
})

describe('what stays', () => {
  it('keeps every other feature that saves a photo or a signature', () => {
    for (const f of [
      'modules/rentals/modals/SignOnGlassModal.tsx',
      'modules/clients/modals/AddClientIdModal.tsx',
      'modules/clients/modals/AddCollectorModal.tsx',
      'modules/operations/DeliveryWorkspace.tsx',
      'modules/rentals/ResetWorkspace.tsx',
      'modules/operations/OperationEvidenceStatus.tsx',
    ]) expect(read(f), f).toContain('uploadEvidencePhoto(')
  })
})
