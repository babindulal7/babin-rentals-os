import { readdirSync, readFileSync } from 'node:fs'

const LEGACY_DUPLICATE_ALLOWLIST = new Map([
  ['0188', [
    '0188_smart_reservation_holds.sql',
    '0188_staff_renting_gear.sql',
  ]],
])

export function auditMigrationIntegrity({ migrationDir, ledgerPath }) {
  const files = readdirSync(migrationDir)
    .filter((file) => file.endsWith('.sql'))
    .sort()

  const byPrefix = new Map()
  const invalidFilenames = []
  for (const file of files) {
    const match = file.match(/^(\d+)_.+\.sql$/)
    if (!match) {
      invalidFilenames.push(file)
      continue
    }
    const prefix = match[1]
    const names = byPrefix.get(prefix) ?? []
    names.push(file)
    byPrefix.set(prefix, names)
  }

  const numericCollisions = []
  for (const [prefix, names] of byPrefix) {
    const allowedNames = LEGACY_DUPLICATE_ALLOWLIST.get(prefix)
    const isExactLegacyPair = allowedNames
      && names.length === allowedNames.length
      && allowedNames.every((name, index) => name === names[index])
    if (names.length > 1 && !isExactLegacyPair) {
      numericCollisions.push({ prefix, files: names })
    }
  }

  let ledgerRows = 0
  let ledgerMissing = false
  try {
    const ledger = readFileSync(ledgerPath, 'utf8')
    for (const line of ledger.split(/\r?\n/)) {
      const match = line.match(/^\s*\|\s*(\d{4})\s*\|/)
      if (!match) continue
      ledgerRows++
    }
  } catch {
    ledgerMissing = true
  }

  return {
    migrationCount: files.length,
    ledgerRows,
    ledgerMissing,
    numericCollisions,
    invalidFilenames,
  }
}

export function assertMigrationIntegrity({ migrationDir, ledgerPath }) {
  const audit = auditMigrationIntegrity({ migrationDir, ledgerPath })
  const failures = []

  if (audit.ledgerMissing) {
    failures.push(`migration ledger is missing: ${ledgerPath}`)
  }
  for (const file of audit.invalidFilenames) {
    failures.push(`invalid migration filename (expected numeric prefix and name): ${file}`)
  }
  for (const collision of audit.numericCollisions) {
    failures.push(`duplicate migration prefix ${collision.prefix}: ${collision.files.join(', ')}`)
  }

  if (failures.length) {
    const error = new Error(`Migration integrity audit failed:\n- ${failures.join('\n- ')}`)
    error.audit = audit
    throw error
  }
  return audit
}
