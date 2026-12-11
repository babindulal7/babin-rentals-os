import assert from 'node:assert/strict'
import { test } from 'node:test'
import { collectDiagnostics, formatReport } from './check-local-diagnostics.mjs'

test('reports env NAMES present/missing and never prints a value', () => {
  const secret = 'https://synthetic-secret.example.supabase.co'
  const d = collectDiagnostics({
    env: { VITE_SUPABASE_URL: secret, VITE_SENTRY_DSN: 'synthetic-dsn-value' },
    root: process.cwd(),
  })
  assert.deepEqual(d.envRequired.present, ['VITE_SUPABASE_URL'])
  assert.deepEqual(d.envRequired.missing, ['VITE_SUPABASE_ANON_KEY'])
  assert.deepEqual(d.envOptional.present, ['VITE_SENTRY_DSN'])
  const report = formatReport(d)
  assert.ok(!report.includes(secret), 'report must not contain the URL value')
  assert.ok(!report.includes('synthetic-dsn-value'), 'report must not contain any value')
  assert.match(report, /VITE_SUPABASE_ANON_KEY/)
})

test('blank values count as missing', () => {
  const d = collectDiagnostics({ env: { VITE_SUPABASE_URL: '  ', VITE_SUPABASE_ANON_KEY: '' }, root: process.cwd() })
  assert.deepEqual(d.envRequired.missing, ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'])
})

test('sees this repository layout', () => {
  const d = collectDiagnostics({ env: {}, root: process.cwd() })
  assert.equal(d.files.packageJson, true)
  assert.equal(d.files.envExample, true)
  assert.ok(d.migrationsOnDisk > 0)
  assert.deepEqual(d.scriptsMissing, [])
})
