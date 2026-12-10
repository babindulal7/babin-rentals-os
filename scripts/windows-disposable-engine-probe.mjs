// Read-only diagnostic: fixed local pipe, no raw Docker output or credentials logged.
import { spawnSync } from 'node:child_process'
const pipe='npipe:////./pipe/dockerDesktopLinuxEngine'
if(process.platform!=='win32'||process.env.RUNNER_NAME!=='BABIN-WIN-01'||process.env.DOCKER_HOST||process.env.DOCKER_CONTEXT||process.env.DOCKER_CONFIG)throw new Error('Unexpected runner or Docker override')
// Minimal child environment: no inherited DOCKER_*, credentials, tokens or user profile.
const childEnv=Object.fromEntries(['PATH','SYSTEMROOT'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
const run=(args)=>spawnSync('docker',args,{encoding:'utf8',windowsHide:true,shell:false,timeout:15000,env:childEnv})
const c=run(['context','show']),e=run(['context','inspect','desktop-linux','--format','{{.Endpoints.docker.Host}}'])
if(c.status!==0||c.stdout.trim()!=='desktop-linux'||e.status!==0||e.stdout.trim()!==pipe)throw new Error('Unexpected local context or endpoint')
const r=run(['--host',pipe,'info','--format','{{.OSType}}'])
const out=(r.stdout??'').trim()
const category=out==='linux'?'linux':out==='windows'?'windows':out===''?'empty':'unexpected-output'
console.log(JSON.stringify({probe:'node-native',exit:r.status,category,outputLength:out.length,stderrPresent:Boolean(r.stderr?.trim()),spawnError:Boolean(r.error)}))
if(r.status!==0||category!=='linux')process.exitCode=1
