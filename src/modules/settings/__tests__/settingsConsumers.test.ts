/**
 * CFG-01 F-7 / §4.1 — a Settings row may offer an editable control only for a
 * key that some screen, engine or query actually reads. A key nothing reads
 * must render read-only with its reason (`readOnlyWhy`), so the owner is never
 * shown a control that saves a value nothing obeys (Law 16).
 *
 * "Reads" is checked in source: the key name appears in a non-test file
 * outside the Settings screen and the registry itself. Helpers that read a key
 * (for example `readManagerApprovalRouting`) live in the registry file, so
 * their consumers are listed explicitly below.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SETTING_SPECS, type SettingKey } from '../../../lib/settingsStore'
import { FINANCIAL_SECTIONS, ORGANISATION_SECTIONS, SYSTEM_SECTIONS } from '../sections'

const ROOT = process.cwd()
const SKIP_DIRS = new Set(['__tests__', '__mocks__', 'node_modules'])

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) {
      if (!SKIP_DIRS.has(name)) sourceFiles(p, out)
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      out.push(p)
    }
  }
  return out
}

/** Keys read through a registry helper rather than by name at the call site. */
const HELPER_READ: Partial<Record<SettingKey, string>> = {
  crewPayoutTdsPercent: 'getCrewPayoutTdsPercent',
  managerApprovalsToOwner: 'readManagerApprovalRouting',
}

const files = sourceFiles(join(ROOT, 'src'))
  .filter((p) => !p.includes(join('src', 'modules', 'settings')))
  .filter((p) => !p.endsWith(join('src', 'lib', 'settingsStore.ts')))
  .filter((p) => !p.endsWith(join('src', 'lib', 'settingsSync.ts')))
const corpus = files.map((p) => readFileSync(p, 'utf8')).join('\n')

function isRead(key: SettingKey): boolean {
  const helper = HELPER_READ[key]
  return new RegExp(`\\b${key}\\b`).test(corpus) || (helper !== undefined && new RegExp(`\\b${helper}\\(`).test(corpus))
}

const rows = [...ORGANISATION_SECTIONS, ...SYSTEM_SECTIONS, ...FINANCIAL_SECTIONS].flatMap((s) => s.fields)

describe('Settings never offers a control for a key nothing reads', () => {
  const keyed = rows.filter((f) => f.settingKey !== undefined)
  it('finds the registry-backed rows', () => {
    expect(keyed.length).toBeGreaterThan(10)
  })
  it.each(keyed.map((f) => [f.label, f.settingKey as SettingKey] as const))('%s (%s)', (_label, key) => {
    const row = keyed.find((f) => f.settingKey === key)
    if (!isRead(key)) expect(row?.readOnlyWhy, `${key} is read by nothing; mark the row readOnlyWhy`).toBeTruthy()
  })
  it('every registry key still exists in the registry', () => {
    for (const f of keyed) expect(SETTING_SPECS[f.settingKey as SettingKey]).toBeDefined()
  })
})
