#!/usr/bin/env node
/**
 * Container, network and volume identity snapshots for the Windows disposable lane.
 *
 * Only resources labelled with this project's compose project are listed, and a
 * snapshot records names plus labels so cleanup can be verified by identity
 * instead of a partial-name match. There is no prune command in this file.
 *
 *   node scripts/windows/docker-snapshot.mjs --assert-empty   # before `supabase start`
 *   node scripts/windows/docker-snapshot.mjs --write baseline.json
 *   node scripts/windows/docker-snapshot.mjs --assert-empty --file after.json
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { checkResiduals, assertProjectOwned } from './disposable-guards.mjs'

const PROJECT = 'babin-rentals-os'
const LABEL = 'com.docker.compose.project=' + PROJECT

function docker(args) {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

export function takeSnapshot() {
  const entries = []
  for (const name of docker(['ps', '-a', '--filter', 'label=' + LABEL, '--format', '{{.Names}}'])) {
    entries.push({ kind: 'container', name, project: PROJECT })
  }
  for (const name of docker(['network', 'ls', '--filter', 'label=' + LABEL, '--format', '{{.Name}}'])) {
    entries.push({ kind: 'network', name, project: PROJECT })
  }
  for (const name of docker(['volume', 'ls', '--filter', 'label=' + LABEL, '--format', '{{.Name}}'])) {
    entries.push({ kind: 'volume', name, project: PROJECT })
  }
  return entries
}

function main(argv) {
  const flag = (name) => {
    const i = argv.indexOf(name)
    return i === -1 ? null : argv[i + 1] ?? null
  }
  try {
    const entries = takeSnapshot()
    if (argv.includes('--assert-empty') && entries.length > 0) {
      throw new Error(
        'SAFETY BLOCK: preexisting project resources found: ' +
          entries.map((entry) => entry.kind + ':' + entry.name).join(', ') +
          '. Stop them yourself; this lane never deletes unknown resources.',
      )
    }
    for (const entry of entries) assertProjectOwned(entry, PROJECT)
    const file = flag('--write') || flag('--file')
    if (file) writeFileSync(file, JSON.stringify(entries, null, 2))
    const compare = flag('--compare')
    if (compare) {
      const result = checkResiduals(JSON.parse(readFileSync(compare, 'utf8')), entries)
      console.log('Residual check clean (' + result.checked + ' resources checked).')
    }
    console.log('Project resources: ' + (entries.length === 0 ? 'none' : entries.map((e) => e.kind + ':' + e.name).join(', ')))
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'snapshot failed')
    process.exitCode = 1
  }
}

if (process.argv[1] && process.argv[1].endsWith('docker-snapshot.mjs')) main(process.argv.slice(2))
