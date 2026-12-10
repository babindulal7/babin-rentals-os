// Read-only draft Docker adapter. No start, stop, remove, prune or context switch.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'

const PIPE = 'npipe:////./pipe/dockerDesktopLinuxEngine'
const PROJECT_LABEL = 'com.supabase.cli.project'
const ID = /^[a-f0-9]{64}$/
const NAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/
const listArgs = {
  container:['container','ls','-a','--no-trunc','--format','{{.ID}}'],
  network:['network','ls','--no-trunc','--format','{{.ID}}'],
  volume:['volume','ls','--format','{{.Name}}'],
}
const fields = {
  container:'[{{json .Id}},{{json .Name}},{{json .Created}},{{json (index .Config.Labels "com.supabase.cli.project")}}]',
  network:'[{{json .Id}},{{json .Name}},{{json .Created}},{{json (index .Labels "com.supabase.cli.project")}}]',
  volume:'[{{json .Name}},{{json .Name}},{{json .CreatedAt}},{{json (index .Labels "com.supabase.cli.project")}}]',
}

// Minimal child environment: no inherited DOCKER_*, credentials, tokens or user profile.
export function minimalDockerEnv(source=process.env) {
  const out={}
  for(const key of ['PATH','SYSTEMROOT']) if(source[key]) out[key]=source[key]
  return out
}

function defaultRun(args) {
  // Never log native stdout/stderr, which can contain local metadata.
  try {
    return execFileSync('docker', args, {encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:15000,maxBuffer:2*1024*1024,env:minimalDockerEnv(),shell:false,windowsHide:true})
  } catch { throw new Error('Read-only Docker command failed') }
}

export function createReadOnlyDockerAdapter({run=defaultRun,env=process.env,platform=process.platform}={}) {
  function verifyTarget() {
    if(platform!=='win32' || env.DOCKER_HOST || env.DOCKER_CONTEXT || env.DOCKER_CONFIG) throw new Error('Windows local context required')
    if(run(['context','show']).trim()!=='desktop-linux') throw new Error('Unexpected Docker context')
    if(run(['context','inspect','desktop-linux','--format','{{.Endpoints.docker.Host}}']).trim()!==PIPE) throw new Error('Unexpected Docker endpoint')
    if(run(['--host',PIPE,'info','--format','{{.OSType}}']).trim()!=='linux') throw new Error('Linux engine unavailable')
  }
  function snapshot() {
    verifyTarget()
    const rows=[]
    for(const kind of ['container','network','volume']) {
      const identifiers=run(['--host',PIPE,...listArgs[kind]]).split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
      if(new Set(identifiers).size!==identifiers.length) throw new Error('Duplicate Docker inventory identifier')
      for(const id of identifiers) {
        if(!(kind==='volume'?NAME:ID).test(id)) throw new Error('Malformed Docker inventory identifier')
        const record=JSON.parse(run(['--host',PIPE,kind,'inspect','--format',fields[kind],id]).trim())
        if(!Array.isArray(record)||record.length!==4) throw new Error('Incomplete Docker inspection')
        const [actual,rawName,createdAt,label]=record
        const name=kind==='container' && typeof rawName==='string'?rawName.replace(/^\//,''):rawName
        if(actual!==id || typeof name!=='string'||!NAME.test(name)||typeof createdAt!=='string'||!createdAt || (label!==null&&typeof label!=='string')) throw new Error('Unstable Docker resource identity')
        const project=label??''
        // Volume fingerprints detect some drift but are NOT immutable creation
        // receipts and must never authorize a volume deletion.
        const identity=kind==='volume'?'snapshot-only:'+createHash('sha256').update(JSON.stringify([name,createdAt,project])).digest('hex'):actual
        rows.push({kind,name,identity,createdAt,project})
      }
    }
    verifyTarget()
    return rows
  }
  return {verifyTarget,snapshot}
}
export { PROJECT_LABEL }
