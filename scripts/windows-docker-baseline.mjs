// Read-only inventory adapter; never starts or removes Docker resources.
import { execFileSync } from 'node:child_process'
const endpoint = 'npipe:////./pipe/dockerDesktopLinuxEngine'
const forbidden = ['DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH',
  'SUPABASE_ACCESS_TOKEN', 'SUPABASE_DB_PASSWORD', 'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_URL', 'VITE_SUPABASE_URL', 'DATABASE_URL', 'PGHOST', 'PGPASSWORD']

export function collectWindowsDockerBaseline({ env = process.env, platform = process.platform, exec = execFileSync } = {}) {
  if (platform !== 'win32' || env.GITHUB_ACTIONS !== 'true' ||
      env.RUNNER_ENVIRONMENT !== 'self-hosted' || env.RUNNER_OS !== 'Windows' || env.RUNNER_ARCH !== 'X64') {
    throw new Error('Expected self-hosted Windows X64 CI')
  }
  for (const name of forbidden) {
    if (env[name]) throw new Error('Unexpected environment override: ' + name)
  }
  function docker(args) {
    try {
      return exec('docker', args, { encoding: 'utf8', env, timeout: 15000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    } catch {
      throw new Error('Docker read-only probe failed')
    }
  }
  if (docker(['context', 'show']) !== 'desktop-linux' ||
      docker(['context', 'inspect', 'desktop-linux', '--format', '{{.Endpoints.docker.Host}}']) !== endpoint) {
    throw new Error('Unexpected Docker context or endpoint')
  }
  function local(args) { return docker(['--host', endpoint, ...args]) }
  if (local(['info', '--format', '{{.OSType}}']) !== 'linux') throw new Error('Expected local Linux daemon')
  const rows = [
    ['container', local(['ps', '-a', '--no-trunc', '--format', '{{.ID}}'])],
    ['volume', local(['volume', 'ls', '--format', '{{.Name}}'])],
    ['network', local(['network', 'ls', '--no-trunc', '--format', '{{.ID}}'])]
  ]
  const ids = rows.flatMap(([kind, raw]) => raw ? raw.split(/\r?\n/).map(id => {
    if (!(kind === 'volume' ? /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/ : /^[a-f0-9]{64}$/).test(id)) {
      throw new Error('Invalid Docker inventory')
    }
    return kind + ':' + id
  }) : [])
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate Docker inventory')
  return ids.sort()
}
