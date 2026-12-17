#!/usr/bin/env node
/**
 * The throwaway Supabase stack behind the disposable browser suite on the owner's Mac.
 *
 * RULING 2026-12-18 (R-1218.1): the suite runs on the owner's Mac, not on a paid
 * GitHub runner. That Mac has no Docker, so the stack runs as ordinary processes
 * through the Supabase CLI's native runtime: no containers, no admin password and
 * nothing installed outside ~/.babin-ci.
 *
 *   node scripts/disposable-stack.mjs start       write a temporary config, start the stack
 *   node scripts/disposable-stack.mjs check       refuse it if another computer could reach it
 *   node scripts/disposable-stack.mjs prepare-db  apply every migration, then the anonymous-view gate
 *   node scripts/disposable-stack.mjs destroy     delete the stack and its data
 *
 * Every command passes the fail-closed gate in disposable-runner-guard.mjs first. The
 * repository's own supabase/config.toml is read and never changed, and no command can
 * reach a hosted project: the CLI gets a separate, unlinked work folder, an environment
 * without any SUPABASE_* setting of the host, and no access to the Mac's Keychain.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ALLOWED_ANON_VIEWS } from './allowed-anon-views.mjs'
import { assertDisposableRunnerEnv, requireDisposableStatus } from './disposable-runner-guard.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
/** One folder on the Mac holds the CLI, its downloads and the stack. Deleting it removes everything. */
const TOOLS = join(homedir(), '.babin-ci')
const STACK_HOME = join(TOOLS, 'supabase')

/** Copied from the real config unchanged, so sign-in, API and storage rules match the app's own. */
const COPIED = ['api', 'db', 'realtime', 'storage', 'storage.s3_protocol', 'auth', 'auth.rate_limit', 'auth.email', 'auth.mfa', 'auth.mfa.totp']
const TURNED_OFF = ['studio', 'edge_runtime', 'analytics', 'local_smtp']

function readSections(toml) {
  const sections = new Map([['', []]])
  let name = ''
  for (const line of toml.replace(/\r\n/g, '\n').split('\n')) {
    const header = /^\s*\[([A-Za-z0-9_.]+)\]\s*(?:#.*)?$/.exec(line)
    if (header) {
      name = header[1]
      if (sections.has(name)) throw new Error(`supabase/config.toml repeats [${name}]`)
      sections.set(name, [])
    } else if (line.trim() !== '' && !line.trim().startsWith('#')) {
      sections.get(name).push(line.trimEnd())
    }
  }
  return sections
}

export function buildDisposableConfig(repoToml, { apiPort, dbPort }) {
  const sections = readSections(repoToml)
  const out = ['# Temporary: written by scripts/disposable-stack.mjs for one test run.', 'project_id = "babin-disposable"']
  for (const name of COPIED) {
    let lines = sections.get(name)
    if (!lines) throw new Error(`supabase/config.toml has no [${name}]; the disposable stack would not match it`)
    if (name === 'api' || name === 'db') {
      if (lines.filter((l) => /^port\s*=/.test(l)).length !== 1) throw new Error(`Expected exactly one ${name} port in supabase/config.toml`)
      lines = lines.filter((l) => !/^shadow_port\s*=/.test(l)).map((l) => (/^port\s*=/.test(l) ? `port = ${name === 'api' ? apiPort : dbPort}` : l))
    }
    out.push('', `[${name}]`, ...lines)
  }
  for (const name of TURNED_OFF) out.push('', `[${name}]`, 'enabled = false')
  out.push('', '[experimental.stack]', 'enabled = true', '')
  return out.join('\n')
}

/**
 * The host's SUPABASE_* values override config and could name a hosted project, so none is passed on.
 * SUPABASE_NO_KEYRING keeps the CLI away from a Supabase login saved in the Keychain; asking for it
 * would also wait forever on a prompt that nobody is there to answer.
 */
export function cleanCliEnv(env, stackHome) {
  const clean = Object.fromEntries(Object.entries(env).filter(([key]) => !key.startsWith('SUPABASE_')))
  return { ...clean, SUPABASE_HOME: stackHome, SUPABASE_EXPERIMENTAL_STACK_ENABLED: '1', SUPABASE_NO_KEYRING: '1', SUPABASE_TELEMETRY_DISABLED: '1' }
}

/** `lsof -nP -iTCP -sTCP:LISTEN` lines whose address is not this computer only. */
export function listenersOutsideLoopback(lsofText) {
  const found = []
  for (const line of lsofText.split('\n')) {
    const match = /^(\S+)\s+\d+\s.*\sTCP\s+(\S+)\s+\(LISTEN\)\s*$/.exec(line)
    if (match && !/^(127\.0\.0\.1|\[::1\]|localhost):\d+$/.test(match[2])) found.push(`${match[1]} ${match[2]}`)
  }
  return found
}

/** Addresses only. The same JSON carries keys and the database password, which must not reach a log. */
export function summariseStart(started) {
  const endpoints = Object.entries(started.endpoints ?? {}).map(([name, e]) => `  ${name} ${e.address}:${e.port}`)
  return [`Runtime: ${started.runtime}`, ...endpoints].join('\n')
}

export const redact = (text) => String(text ?? '')
  .replace(/sb_(secret|publishable|service)_[\w-]+/g, 'sb_$1_[hidden]')
  .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[hidden token]')
  .replace(/(postgres(?:ql)?:\/\/)[^@\s"']+@/g, '$1[hidden]@')

const workDir = () => {
  if (!process.env.RUNNER_TEMP) throw new Error('RUNNER_TEMP is required')
  return join(process.env.RUNNER_TEMP, 'babin-disposable')
}

function cliPath() {
  const path = process.env.SUPABASE_CLI
  if (!path || !path.startsWith(TOOLS + '/') || !existsSync(path)) throw new Error('The verified Supabase CLI under ~/.babin-ci is required')
  return path
}

/** Runs the CLI and returns its output. `minutes` is a hard limit: a stuck CLI is killed, never waited for. */
async function runCli(args, { minutes = 1, live = false } = {}) {
  const child = spawn(cliPath(), ['--workdir', workDir(), ...args], { env: cleanCliEnv(process.env, STACK_HOME), stdio: ['ignore', 'pipe', 'pipe'] })
  const output = { stdout: '', stderr: '' }
  for (const stream of ['stdout', 'stderr']) child[stream].setEncoding('utf8').on('data', (text) => { output[stream] += text })
  const began = Date.now()
  const ticker = live && setInterval(() => console.log(`  still working, ${Math.round((Date.now() - began) / 60_000)} min`), 60_000)
  let late = false
  const limit = setTimeout(() => { late = true; child.kill('SIGKILL') }, minutes * 60_000)
  const code = await new Promise((resolve, reject) => child.on('error', reject).on('close', resolve)).finally(() => { clearInterval(ticker); clearTimeout(limit) })
  if (code !== 0) {
    for (const stream of ['stderr', 'stdout']) console.error(redact(output[stream]).trim().split('\n').slice(-60).join('\n'))
    throw new Error(`supabase ${args.slice(0, 2).join(' ')} ${late ? `was stopped after ${minutes} min` : 'failed with exit code ' + code}`)
  }
  return output.stdout
}

const lastJson = (text) => {
  const line = text.trim().split('\n').findLast((l) => l.startsWith('{'))
  return JSON.parse(line ?? text)
}

export async function readDisposableStatus(runner) {
  const raw = runner.mode === 'self-hosted-macos'
    ? lastJson(await runCli(['stack', 'status', '--stack', runner.stack, '--output-format', 'json']))
    : JSON.parse(execFileSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))
  return requireDisposableStatus(runner, raw)
}

async function start(runner) {
  const dir = join(workDir(), 'supabase')
  rmSync(workDir(), { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  mkdirSync(STACK_HOME, { recursive: true })
  writeFileSync(join(dir, 'config.toml'), buildDisposableConfig(readFileSync(join(ROOT, 'supabase', 'config.toml'), 'utf8'), runner))
  // --eager starts every service now and turns off the idle stop, so a slow first request never looks like an app fault.
  const started = lastJson(await runCli(['stack', 'start', '--runtime', 'native', '--stack', runner.stack, '--eager', '--output-format', 'json'], { minutes: 20, live: true }))
  console.log(summariseStart(started))
  requireDisposableStatus(runner, started)
  console.log('Started a native throwaway stack on the guarded ports.')
}

function check(runner) {
  const processes = execFileSync('ps', ['-axo', 'pid=,comm='], { encoding: 'utf8' }).split('\n')
  const pids = processes.map((l) => /^\s*(\d+)\s+(.+)$/.exec(l)).filter((m) => m && m[2].startsWith(TOOLS + '/')).map((m) => m[1])
  if (pids.length === 0) throw new Error('No stack process found under ~/.babin-ci, so its addresses cannot be checked')
  const lsof = spawnSync('lsof', ['-nP', '-a', '-p', pids.join(','), '-iTCP', '-sTCP:LISTEN'], { encoding: 'utf8' }).stdout
  for (const port of [runner.apiPort, runner.dbPort]) {
    if (!lsof.includes(`:${port} (LISTEN)`)) throw new Error(`The stack is not listening on port ${port}`)
  }
  const open = listenersOutsideLoopback(lsof)
  if (open.length > 0) throw new Error('Reachable from other computers: ' + open.join(', '))
  console.log(`${pids.length} stack processes, every port on this computer only.`)
}

const ANON_VIEWS = `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('v', 'm') and has_table_privilege('anon', c.oid, 'SELECT') order by c.relname`

async function prepareDatabase(runner) {
  const { default: pg } = await import('pg')
  const { dbUrl } = await readDisposableStatus(runner)
  // A new session per file, like the psql call each file was written for, so no SET leaks into the next one.
  const query = async (sql) => {
    const client = new pg.Client({ connectionString: dbUrl })
    await client.connect()
    try { return await client.query(sql) } finally { await client.end() }
  }
  const { rows } = await query("select to_regclass('public.users') is null as fresh")
  if (rows[0]?.fresh !== true) throw new Error('This database already has the app schema; only a fresh throwaway one is accepted')

  // Older migrations contain RLS probes that assume the legacy Supabase default table grants.
  await query('alter default privileges in schema public grant all on tables to anon, authenticated, service_role')
  const dir = join(ROOT, 'supabase', 'migrations')
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
  for (const [i, file] of files.entries()) {
    try {
      await query(readFileSync(join(dir, file), 'utf8'))
    } catch (error) {
      throw new Error(`Migration ${file} failed after ${i} applied: ${error.code ?? ''} ${redact(error.message)}`, { cause: error })
    }
  }
  console.log(`${files.length} migrations applied, 0 failed.`)

  // Remove those historical defaults, then hold anonymous view access to the shared allowlist.
  await query('alter default privileges in schema public revoke all on tables from anon, authenticated, service_role')
  const actual = (await query(ANON_VIEWS)).rows.map((r) => r.relname)
  const unexpected = actual.filter((v) => !ALLOWED_ANON_VIEWS.has(v))
  const missing = [...ALLOWED_ANON_VIEWS].filter((v) => !actual.includes(v))
  if (unexpected.length || missing.length) throw new Error(`Anonymous view access differs from the allowlist. Unexpected: ${unexpected.join(', ') || 'none'}. Missing: ${missing.join(', ') || 'none'}.`)
  console.log('Approved anonymous catalogue views only: ' + actual.join(', '))
}

async function destroy(runner) {
  if (!existsSync(join(workDir(), 'supabase', 'config.toml'))) return console.log('No throwaway stack was created.')
  await runCli(['stack', 'destroy', '--stack', runner.stack, '--yes'], { minutes: 5 })
  rmSync(workDir(), { recursive: true, force: true })
  console.log(`Deleted ${runner.stack} and its data.`)
  const size = spawnSync('du', ['-sh', TOOLS], { encoding: 'utf8' }).stdout.split('\t')[0].trim()
  console.log(`Kept for the next run: ${size || 'unknown size'} of downloads in ~/.babin-ci`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const commands = { start, check, 'prepare-db': prepareDatabase, destroy }
  const command = commands[process.argv[2]]
  try {
    const runner = assertDisposableRunnerEnv(process.env)
    if (runner.mode !== 'self-hosted-macos') throw new Error('This script manages the Mac stack only')
    if (!command) throw new Error('Use one of: ' + Object.keys(commands).join(', '))
    await command(runner)
  } catch (error) {
    console.error(redact(error.message))
    process.exitCode = 1
  }
}
