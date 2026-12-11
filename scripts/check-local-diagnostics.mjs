/**
 * Local operational diagnostics (ME-11) — DEVELOPMENT ONLY.
 *
 * Answers "why won't this checkout run?" without printing any secret VALUE:
 * it reports environment-variable NAMES that are present/missing, whether
 * the expected files exist, how many migrations are on disk, and whether
 * the standard package scripts are defined. Nothing here reads `.env.local`
 * contents, connects to any service, or exposes an endpoint.
 *
 * Usage:  node scripts/check-local-diagnostics.mjs [--strict]
 *   default   exit 0, warnings are printed for missing required names
 *   --strict  exit 1 when a required name is missing (CI/preflight use)
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const REQUIRED_ENV = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']

export const OPTIONAL_ENV = [
  'VITE_DATA_SOURCE',
  'VITE_DEV_AUTH_BYPASS',
  'VITE_DEV_AUDIT_LOG',
  'VITE_ENABLE_PROTOTYPE_CATALOGUE',
  'VITE_SENTRY_DSN',
  'VITE_APP_VERSION',
  'VITE_VAPID_PUBLIC_KEY',
  'VITE_GA4_ID',
  'VITE_META_PIXEL_ID',
]

const STANDARD_SCRIPTS = ['dev', 'test', 'typecheck', 'build']

export function collectDiagnostics({ env = process.env, root = join(dirname(fileURLToPath(import.meta.url)), '..') } = {}) {
  const named = (names) => ({
    present: names.filter((n) => typeof env[n] === 'string' && env[n].trim() !== ''),
    missing: names.filter((n) => !(typeof env[n] === 'string' && env[n].trim() !== '')),
  })

  let migrationCount = 0
  try {
    migrationCount = readdirSync(join(root, 'supabase', 'migrations')).filter((f) => f.endsWith('.sql')).length
  } catch {
    migrationCount = 0
  }

  let scriptNames = []
  try {
    scriptNames = Object.keys(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts ?? {})
  } catch {
    scriptNames = []
  }

  return {
    nodeVersion: process.version,
    envRequired: named(REQUIRED_ENV),
    envOptional: named(OPTIONAL_ENV),
    files: {
      envExample: existsSync(join(root, '.env.example')),
      envLocal: existsSync(join(root, '.env.local')),
      nodeModules: existsSync(join(root, 'node_modules')),
      packageJson: existsSync(join(root, 'package.json')),
    },
    migrationsOnDisk: migrationCount,
    scriptsPresent: STANDARD_SCRIPTS.filter((s) => scriptNames.includes(s)),
    scriptsMissing: STANDARD_SCRIPTS.filter((s) => !scriptNames.includes(s)),
  }
}

export function formatReport(d) {
  const lines = [
    'Babin Rentals OS — local diagnostics (names only, no values)',
    `node: ${d.nodeVersion}`,
    `env required present: ${d.envRequired.present.join(', ') || '(none)'}`,
    `env required MISSING: ${d.envRequired.missing.join(', ') || '(none)'}`,
    `env optional present: ${d.envOptional.present.join(', ') || '(none)'}`,
    `files: .env.example=${d.files.envExample} .env.local=${d.files.envLocal} node_modules=${d.files.nodeModules} package.json=${d.files.packageJson}`,
    `migrations on disk: ${d.migrationsOnDisk}`,
    `scripts present: ${d.scriptsPresent.join(', ') || '(none)'}`,
  ]
  if (d.scriptsMissing.length > 0) lines.push(`scripts MISSING: ${d.scriptsMissing.join(', ')}`)
  if (!d.files.envLocal) lines.push('hint: copy .env.example to .env.local, fill the two required names, then restart Vite.')
  if (!d.files.nodeModules) lines.push('hint: dependencies are not installed — run `npm ci` first.')
  return lines.join('\n')
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  const d = collectDiagnostics()
  console.log(formatReport(d))
  if (process.argv.includes('--strict') && d.envRequired.missing.length > 0) process.exit(1)
}
