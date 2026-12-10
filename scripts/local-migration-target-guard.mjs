// Pure checks shared by the local migration entry point and dependency-free tests.
// An approved endpoint is not proof of disposable ownership; that is a separate gate.
export function requireLocalDockerEnvironment(env) {
  if (env.DOCKER_HOST || env.DOCKER_CONTEXT) {
    throw new Error('SAFETY BLOCK: Docker environment overrides refused')
  }
}

export function requireLocalDockerEndpoint(endpoint) {
  const value = endpoint.trim()
  if (value === 'unix:///var/run/docker.sock' ||
      /^unix:\/\/\/Users\/[^/]+\/\.docker\/run\/docker\.sock$/.test(value) ||
      value === 'npipe:////./pipe/dockerDesktopLinuxEngine') return value
  throw new Error('SAFETY BLOCK: Docker endpoint is not an approved local socket')
}

export function requireMigrationContainer(list) {
  const candidates = list.split(/\r?\n/).map(row => row.trim()).filter(Boolean)
    .map(row => row.split('\t')).filter(([, name]) => name?.startsWith('supabase_db_'))
  if (candidates.length !== 1 || candidates[0][1] !== 'supabase_db_babin-rentals-os' ||
      !/^[a-f0-9]{64}$/.test(candidates[0][0])) {
    throw new Error('SAFETY BLOCK: expected exactly one running canonical Supabase DB container')
  }
  return candidates[0][0]
}
