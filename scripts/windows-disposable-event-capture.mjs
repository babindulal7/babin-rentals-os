// Read-only, bounded Docker event capture. Never authorizes startup or cleanup.
// A live CLI subprocess has no verified subscription acknowledgement in this lane.
import { spawn } from 'node:child_process'
import { StringDecoder } from 'node:string_decoder'
const PIPE='npipe:////./pipe/dockerDesktopLinuxEngine'
const TYPES=new Set(['container','network','volume','daemon'])
const LABEL='com.supabase.cli.project'
export function buildEventCommand({platform,runner,endpoint,env,durationMs,now=Date.now()}) {
  if(platform!=='win32'||runner!=='BABIN-WIN-01'||endpoint!==PIPE||!env||env.DOCKER_HOST||env.DOCKER_CONTEXT||env.DOCKER_CONFIG) throw new Error('Approved local Windows target required')
  if(!Number.isSafeInteger(durationMs)||durationMs<1000||durationMs>180000||!Number.isSafeInteger(now)||now<0) throw new Error('Invalid bounded capture window')
  return ['--host',PIPE,'events','--format','json','--until',new Date(now+durationMs).toISOString()]
}
export function createEventBuffer({maxEvents=10000,maxLineBytes=65536,maxBytes=8*1024*1024}={}) {
  const decoder=new StringDecoder('utf8')
  let pending='',bytes=0,lines=0,closed=false,invalid=false
  const events=[]
  function fail() {invalid=true;throw new Error('Docker event capture invalid or incomplete')}
  function parse(line) {
    if(!line.trim())return
    if(++lines>maxEvents||Buffer.byteLength(line)>maxLineBytes)fail()
    let e
    try {e=JSON.parse(line)} catch {fail()}
    if(!e||typeof e.Type!=='string'||typeof e.Action!=='string')fail()
    if(!TYPES.has(e.Type))return
    if(e.Type==='daemon')fail()
    if(!e.Actor||typeof e.Actor.ID!=='string'||!e.Actor.ID)fail()
    // Conservative millisecond precision; never claim nanosecond precision from JSON numbers.
    if(!Number.isSafeInteger(e.time)||e.time<0||!Number.isFinite(e.timeNano)||Math.abs(Math.floor(e.timeNano/1e9)-e.time)>1)fail()
    const timeMs=Math.floor(e.timeNano/1e6)
    if(!Number.isSafeInteger(timeMs))fail()
    const a=e.Actor.Attributes??{}
    const attributes={}
    for(const key of ['name',LABEL])if(typeof a[key]==='string')attributes[key]=a[key]
    events.push({Type:e.Type,Action:e.Action,Actor:{ID:e.Actor.ID,Attributes:attributes},timeMs})
  }
  return {
    push(chunk) {
      if(closed||invalid)fail()
      const data=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk)
      bytes+=data.length
      if(bytes>maxBytes)fail()
      pending+=decoder.write(data)
      let i
      while((i=pending.indexOf('\n'))>=0){const line=pending.slice(0,i);pending=pending.slice(i+1);parse(line)}
      if(Buffer.byteLength(pending)>maxLineBytes)fail()
    },
    finish() {
      if(closed||invalid)fail()
      closed=true
      pending+=decoder.end()
      if(pending.trim())fail() // Refuse truncated final line.
      return structuredClone(events)
    },
  }
}
export async function captureReadOnlyEvents({verifyTarget,assertHeld,context,spawnProcess=spawn}={}) {
  if(typeof verifyTarget!=='function'||typeof assertHeld!=='function')throw new Error('Reviewed local target and lock adapters required')
  await assertHeld();await verifyTarget()
  const args=buildEventCommand(context)
  const buffer=createEventBuffer()
  return new Promise((resolve,reject)=>{
    // Native process only; no shell, no retry/reconnect or retrospective backfill.
    const child=spawnProcess('docker',args,{shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']})
    let failed=false
    const timer=setTimeout(()=>abort(),context.durationMs+10000)
    function abort() {if(failed)return;failed=true;clearTimeout(timer);child.kill();reject(new Error('Docker event capture failed; no creation evidence authorized'))}
    child.stdout.on('data',chunk=>{try{buffer.push(chunk)}catch{abort()}})
    child.stderr.on('data',()=>abort())
    child.on('error',abort)
    child.on('close',async code=>{
      if(failed)return
      clearTimeout(timer)
      if(code!==0){abort();return}
      try {
        const events=buffer.finish()
        await assertHeld();await verifyTarget()
        // A clean process exit is not evidence of an uninterrupted subscription.
        resolve({events,streamContinuous:false,reason:'subscription_readiness_not_independently_verified'})
      }catch{abort()}
    })
  })
}
