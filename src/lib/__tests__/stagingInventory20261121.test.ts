import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('T1-02 exact-head 21 Nov 2026 staging inventory (no database writes)', () => {
  const inventoryPath = join(process.cwd(), 'docs/verification/STAGING_SQL_INVENTORY_2026-11-21.json')
  const inventory = JSON.parse(readFileSync(inventoryPath, 'utf8')) as {
    migration_files: number
    source_main_commit: string
    current_live_ledger_rechecked: boolean
    target_staging_project_ref: string
    protected_production_project_ref: string
    must_not_run_automatically: string[]
    duplicate_numeric_prefix_exception: string[]
    source_drift_since_prior_snapshot: { added_files: string[]; changed_files: unknown[]; removed_files: string[] }
    files: Array<{ filename: string; git_blob_sha: string; bytes: number; live_exact_name_found: boolean; review_state: string }>
  }

  it('keeps the 21 Nov 2026 exact-head snapshot covering all 260 migrations', () => {
    expect(inventory.migration_files).toBe(260)
    expect(inventory.source_main_commit).toBe('3a8d90b9fa197d1a69326483a89140e404385b85')
    expect(inventory.target_staging_project_ref).toBe('klhmsrunqrdxjudyhnkm')
    expect(inventory.protected_production_project_ref).toBe('sxguwvgoserhdolewibb')
    expect(inventory.files).toHaveLength(260)
    expect(inventory.must_not_run_automatically).toEqual([
      '0012_seed_data.sql',
      '0047_seed_reference_corpus.sql',
      '0082_seed_operational_stage_corpus.sql',
    ])
    expect(inventory.duplicate_numeric_prefix_exception).toEqual([
      '0188_smart_reservation_holds.sql',
      '0188_staff_renting_gear.sql',
    ])
    expect(inventory.source_drift_since_prior_snapshot.added_files).toHaveLength(20)
    expect(inventory.source_drift_since_prior_snapshot.changed_files).toHaveLength(1)
    expect(inventory.source_drift_since_prior_snapshot.removed_files).toEqual([])
  })

  it('reports every migration added after this snapshot as blocked drift', () => {
    const localFiles = readdirSync(join(process.cwd(), 'supabase', 'migrations'))
      .filter(name => name.endsWith('.sql')).sort()
    const pinnedNames = new Set(inventory.files.map(file => file.filename))
    const addedFiles = localFiles.filter(name => !pinnedNames.has(name))
    expect(addedFiles.length).toBeGreaterThan(0)

    const child = spawnSync(process.execPath, ['scripts/staging-schema-preflight.mjs', '--inventory', 'STAGING_SQL_INVENTORY_2026-11-21.json'], {
      cwd: process.cwd(),
      encoding: 'utf8',
      timeout: 60000,
    })
    expect(child.error).toBeUndefined()
    expect(child.status).toBe(2)
    const result = JSON.parse(child.stdout) as {
      mode: string
      localFileCount: number
      pinnedFileCount: number
      sourceBaseline: string
      sourceIdentityVerified: boolean
      approvalToApplyStaging: boolean
      databaseConnected: boolean
      sqlExecuted: boolean
      errors: string[]
      status: string
      attention: string[]
    }
    expect(result.mode).toBe('READ_ONLY_PINNED_SOURCE_INTEGRITY')
    expect(result.sourceBaseline).toBe('3a8d90b9fa197d1a69326483a89140e404385b85')
    expect(result.localFileCount).toBe(localFiles.length)
    expect(result.pinnedFileCount).toBe(260)
    expect(result.approvalToApplyStaging).toBe(false)
    expect(result.databaseConnected).toBe(false)
    expect(result.sqlExecuted).toBe(false)
    expect(result.errors).toEqual([
      `migration file count differs from pinned inventory: local=${localFiles.length}, pinned=260`,
      ...addedFiles.map(name => `${name}: absent from pinned inventory`),
    ])
    expect(result.sourceIdentityVerified).toBe(false)
    expect(result.status).toBe('BLOCKED_SOURCE_DRIFT')
  })
})
