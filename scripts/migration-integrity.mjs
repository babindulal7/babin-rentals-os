import { readdirSync, readFileSync } from 'node:fs'

const LEGACY_DUPLICATE_ALLOWLIST = new Set(['0188'])

export function auditMigrationIntegrity({ migrationDir, ledgerPath }) {
  const files = readdirSync(migrationDir)
    .filter((file) => file.endsWith('.sql'))
    .sort()

  const byPrefix = new Map()
  for (const file of files) {
    const match = file.match(/^(\d+)(?:_|$)/)
    if (!match) continue
    const prefix = match[1]
    const names = byPrefix.get(prefix) ?? []
    names.push(file)
    byPrefix.set(prefix, names)
  }

  const numericCollisions = []
  for (const [prefix, names] of byPrefix) {
    if (names.length > 1 && !LEGACY_DUPLICATE_ALLOWLIST.has(prefix)) {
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
  }
}

export function assertMigrationIntegrity({ migrationDir, ledgerPath }) {
  const audit = auditMigrationIntegrity({ migrationDir, ledgerPath })
  const failures = []

  if (audit.ledgerMissing) {
    failures.push(`migration ledger is missing: ${ledgerPath}`)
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
