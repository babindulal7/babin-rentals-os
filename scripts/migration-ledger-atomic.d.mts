// Type declarations for scripts/migration-ledger-atomic.mjs (RC22). The runtime is the .mjs file.

export interface MigrationFile {
  file: string
  stem: string
  text: string
}

export interface ManifestDrift {
  file: string
  reason: string
}

export interface Runner {
  exec: (sql: string) => Promise<unknown>
  query: (sql: string) => Promise<Array<Record<string, unknown>>>
}

export const MANIFEST_FILE: string
export const LEDGER_DDL: string

export function sha256(text: string): string
export function listMigrations(dir: string): MigrationFile[]
export function buildManifest(files: MigrationFile[]): string
export function parseManifest(text: string): Map<string, string>
export function checkManifest(files: MigrationFile[], manifestText: string): ManifestDrift[]
export function stripTopLevelTransaction(text: string): { body: string; hadMarkers: boolean }
export function atomicApplySql(file: MigrationFile): string
export function applyPending(
  runner: Runner,
  files: MigrationFile[],
): Promise<{ applied: string[]; skipped: string[] }>
