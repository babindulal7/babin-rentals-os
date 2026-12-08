/* RULING 2026-12-04 (R-12-04-C): the client's money list (MONEY_SETTING_KEYS) must equal the database's
   settings_is_money_key() list. The database is the gate; this keeps the screen from offering a money key. */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { MONEY_SETTING_KEYS } from '../settingsStore'

const HERE = dirname(fileURLToPath(import.meta.url))
const LATEST_MONEY_LIST = join(HERE, '..', '..', '..', 'supabase', 'migrations', '0249_late_night_delivery_is_money_setting.sql')

function databaseMoneyKeys(): string[] {
  const sql = readFileSync(LATEST_MONEY_LIST, 'utf8')
  const block = sql.match(/select\s+p_key\s+in\s*\(([\s\S]*?)\)\s*;/)
  if (!block || !block[1]) throw new Error('settings_is_money_key() list not found in 0249')
  return [...block[1].matchAll(/'([A-Za-z][A-Za-z0-9]*)'/g)].map((m) => m[1] ?? '')
}

describe('money settings list (R-12-04-C, Law 6)', () => {
  it('the client list equals the database list in settings_is_money_key() (0249)', () => {
    expect([...MONEY_SETTING_KEYS].sort()).toEqual(databaseMoneyKeys().sort())
  })

  it('the list has the eight money keys', () => {
    expect(MONEY_SETTING_KEYS).toHaveLength(8)
  })
})
