import test from 'node:test'
import assert from 'node:assert/strict'
import { createReadOnlyDockerAdapter } from './windows-disposable-docker-readonly.mjs'
const id='a'.repeat(64), net='b'.repeat(64), pipe='npipe:////./pipe/dockerDesktopLinuxEngine'
function mock(overrides={}) {
  const commands=[]
  const run=args=>{
    commands.push(args)
    if(args[0]==='context') return args[1]==='show'?'desktop-linux':(overrides.endpoint??pipe)
    if(args[0]!=='--host'||args[1]!==pipe) throw new Error('Unexpected command')
    if(args[2]==='info') return 'linux'
    if(args[3]==='ls') return {container:overrides.container??id,network:net,volume:'local_data'}[args[2]]
    if(args[3]==='inspect') return JSON.stringify({container:[overrides.actual??id,'/supabase_db_babin-rentals-os','created','babin-rentals-os'],network:[net,'bridge','created',null],volume:['local_data','local_data','created',null]}[args[2]])
    throw new Error('Mutation or unknown command')
  }
  return {adapter:createReadOnlyDockerAdapter({run,env:overrides.env??{},platform:overrides.platform??'win32'}),commands}
}
test('reads only fixed local endpoint and normalizes metadata',()=>{
  const {adapter,commands}=mock()
  const rows=adapter.snapshot()
  assert.equal(rows.length,3)
  assert.equal(rows[0].name,'supabase_db_babin-rentals-os')
  assert.equal(rows[0].project,'babin-rentals-os')
  assert.match(rows[2].identity,/^snapshot-only:/)
  assert.ok(commands.every(a=>a[0]==='context'||(a[2]==='info'||['ls','inspect'].includes(a[3]))))
})
test('refuses environment override',()=>assert.throws(()=>mock({env:{DOCKER_HOST:'remote'}}).adapter.snapshot(),/local context/))
test('refuses Docker config override',()=>assert.throws(()=>mock({env:{DOCKER_CONFIG:'alternate'}}).adapter.snapshot(),/local context/))
test('refuses non-Windows',()=>assert.throws(()=>mock({platform:'linux'}).adapter.snapshot(),/local context/))
test('refuses wrong endpoint',()=>assert.throws(()=>mock({endpoint:'remote'}).adapter.snapshot(),/endpoint/))
test('refuses malformed list identifier',()=>assert.throws(()=>mock({container:'--force'}).adapter.snapshot(),/Malformed/))
test('refuses changed inspection identity',()=>assert.throws(()=>mock({actual:'c'.repeat(64)}).adapter.snapshot(),/Unstable/))
test('refuses duplicate inventory',()=>assert.throws(()=>mock({container:id+'\n'+id}).adapter.snapshot(),/Duplicate/))
