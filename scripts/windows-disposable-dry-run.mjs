// Dry-run integration only. Never writes configuration, starts Docker or applies SQL.
import { disposableProjectId } from './windows-disposable-ownership.mjs'
import { selectWindowsMigrationTarget } from './windows-migration-target.mjs'
import { planDisposableCleanup } from './windows-disposable-cleanup-plan.mjs'

const moneyMask = '0062_law6_column_grants_arm_the_mask.sql'
export function prepareWindowsDisposable({ runId, attempt, config, migrations }) {
  const projectId = disposableProjectId(runId, attempt)
  if (typeof config !== 'string') throw new Error('Missing canonical Supabase config')
  const pattern = /^\s*project_id\s*=.*$/gm
  const declarations = config.match(pattern) || []
  if (declarations.length !== 1 || declarations[0].trim() !== 'project_id = "babin-rentals-os"') {
    throw new Error('Unexpected canonical project declaration')
  }
  // Match the canonical rebuild's full .sql inventory, not a four-digit naming assumption.
  // Still refuse traversal, path separators and unsafe Windows basenames.
  if (!Array.isArray(migrations)) throw new Error('Missing migration inventory')
  const invalid = migrations.filter(f => typeof f !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]*\.sql$/.test(f) || f.includes('..'))
  if (invalid.length) throw new Error('Invalid migration basenames: ' + invalid.map(f => JSON.stringify(f)).join(', '))
  if (new Set(migrations.map(f => f.toLowerCase())).size !== migrations.length || !migrations.includes(moneyMask)) {
    throw new Error('Duplicate migration names or missing money mask')
  }
  return {
    projectId, runId, attempt,
    config: config.replace(pattern, 'project_id = "' + projectId + '"'),
    migrations: [...migrations].sort(),
    requiredPorts: [4179, 54320, 54321, 54322, 54323, 54324, 54327, 54329, 8083, 4173, 5173],
    executionAuthorized: false
  }
}
export function verifyWindowsDisposableDryRun({ prepared, beforeIds, afterIds, resources, containers }) {
  const { projectId, runId, attempt } = prepared
  if (prepared.executionAuthorized !== false) throw new Error('Dry-run authorization boundary violated')
  const databaseId = selectWindowsMigrationTarget({ projectId, runId, attempt, beforeIds, containers })
  const cleanup = planDisposableCleanup({ runId, attempt, beforeIds, afterIds, resources })
  if (!cleanup.some(r => r.kind === 'container' && r.id === databaseId)) {
    throw new Error('Migration target absent from owned inventory')
  }
  return { databaseId, cleanup, executionAuthorized: false }
}
