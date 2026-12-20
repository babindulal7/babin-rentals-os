// @vitest-environment node
/**
 * The batch-2 staging bundle is what Babin pastes into the SQL editor. Every section must be
 * the migration file byte for byte (after normalising line endings and trailing whitespace).
 * A section that drifts from its migration is applied with the wrong rules: on 19 Dec 2026
 * the 0293 section lacked the rentalIntelligenceEnabled key, which set_setting() refuses.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const BUNDLE = new URL('../../../docs/live/batch-2/STAGING_BUNDLE_2026-12-18.sql', import.meta.url)
const MIGRATIONS = new URL('../../../supabase/migrations/', import.meta.url)

function normalise(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\s+$/, '')
}

const bundle = normalise(readFileSync(BUNDLE, 'utf8'))
const sections = [...bundle.matchAll(/^-- SECTION (\d{4}): (\S+\.sql)$/gm)].map((m) => ({
  number: m[1] ?? '',
  file: m[2] ?? '',
}))

describe('the batch-2 staging bundle carries each migration verbatim', () => {
  it('has a section for each of the eight batch-2 files (0291 and 0302 held out, O-60 and O-59)', () => {
    expect(sections.map((s) => s.number)).toEqual(['0293', '0294', '0296', '0297', '0298', '0300', '0301', '0303'])
    expect(bundle).not.toMatch(/^-- SECTION 0291:/m)
    expect(bundle).not.toMatch(/^-- SECTION 0302:/m)
  })

  for (const { number, file } of sections) {
    it(`SECTION ${number} is ${file} exactly`, () => {
      const migration = normalise(readFileSync(new URL(file, MIGRATIONS), 'utf8'))
      expect(bundle.includes(migration), `bundle SECTION ${number} differs from supabase/migrations/${file}`).toBe(true)
    })
  }
})
