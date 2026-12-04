// Local file generation ONLY. Never links to, applies to, or contacts a database.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
const root = process.cwd()
const names = [
  'push-rpc-least-privilege-draft.sql',
  'push-subscription-ownership-draft.sql',
  'notification-dispatch-claims-draft.sql',
  'expired-push-device-draft.sql',
  'morning-digest-access-draft.sql',
]
const args = process.argv.slice(2)
if (args.length && (args.length !== 1 || args[0] !== '--generate')) throw new Error('Usage: node scripts/prepare-notification-migration.mjs [--generate]')
const body = ['-- Consolidated notification security; reviewed local candidate only.', 'begin;', ...names.map(name => {
  const sql = readFileSync(resolve(root,'docs/security',name),'utf8')
  if (!sql.trim()) throw new Error('Empty SQL draft: ' + name)
  return '-- Source: docs/security/' + name + '\n' + sql.trim()
}), 'commit;'].join('\n\n') + '\n'
console.log('Draft SHA256: ' + createHash('sha256').update(body).digest('hex'))
if (!args.length) {
  console.log('Preview only. No files or databases changed.')
  process.exit(0)
}
const git = spawnSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'})
if (git.status !== 0 || git.stdout.trim()) throw new Error('A clean Git checkout is required')
const dir = resolve(root,'supabase/migrations')
const before = new Set(readdirSync(dir))
if ([...before].some(name => name.endsWith('_notification_security_consolidated.sql'))) throw new Error('Consolidated migration already exists; review it instead of generating another')
function cli(...fixedArgs) {
  // npx --no-install uses the repository-pinned installed CLI. All arguments are constants.
  const cmd = process.platform === 'win32' ? 'cmd.exe' : 'npx'
  const argv = process.platform === 'win32' ? ['/d','/s','/c','npx --no-install supabase ' + fixedArgs.join(' ')] : ['--no-install','supabase',...fixedArgs]
  const run = spawnSync(cmd,argv,{cwd:root,stdio:'inherit'})
  if (run.status !== 0) throw new Error('Local Supabase CLI failed; inspect checkout before retrying')
}
cli('--version')
cli('migration','new','--help')
cli('migration','new','notification_security_consolidated')
const created = readdirSync(dir).filter(name => !before.has(name))
if (created.length !== 1 || !/^\d+_notification_security_consolidated\.sql$/.test(created[0])) throw new Error('Unexpected CLI output; inspect generated files manually')
const target = resolve(dir,created[0])
if (readFileSync(target,'utf8').trim()) throw new Error('CLI-generated migration is not empty')
writeFileSync(target,body,'utf8')
console.log('Prepared: ' + target)
console.log('STOP: reconcile migration ledger and tests, then review. Nothing applied.')
