// Read-only configuration/provenance review. No SQL, Docker or outbound requests.
import { readFileSync,readdirSync } from 'node:fs'
import { dirname,resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const read=p=>readFileSync(resolve(root,p),'utf8')
const hash=p=>execFileSync('git',['hash-object','--path='+p,'--',resolve(root,p)],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
const source='supabase/config.toml',draft='docs/runbooks/windows-disposable-config.review.toml'
// Owner approval recorded in 13cd7c6e (2026-12-11, option a'): loopback-only network, fewer listeners.
// 47e19111 is the merged profile: PR #581's inert changes plus this branch's stricter
// loopback-only DB restrictions and fewer listeners. It supersedes 00a10a77.
if(hash(source)!=='c32d9339506f33882ec4a7debc688a644c22edfd'||hash(draft)!=='47e19111dba60c1e55cdf64f1596279822e75457')throw new Error('Unreviewed configuration content change')
function assignments(text) {
 const map=new Map();let section=''
 for(const line of text.split(/\r?\n/)) {
   const l=line.trim()
   if(!l||l.startsWith('#'))continue
   if(/^\[[a-z0-9_.-]+\]$/.test(l)){section=l.slice(1,-1);continue}
   const m=l.match(/^([a-z][a-z0-9_]*)\s*=\s*(.+)$/)
   if(!m)throw new Error('Unsupported config syntax; manual review required')
   const key=section+'.'+m[1]
   if(map.has(key))throw new Error('Duplicate config assignment')
   map.set(key,m[2])
 }
 return map
}
const old=assignments(read(source)), next=assignments(read(draft))
const changes=new Map([
 ['db.seed.enabled','false'],['db.seed.sql_paths','[]'],['studio.enabled','false'],['edge_runtime.enabled','false'],['storage.s3_protocol.enabled','false'],
 ['studio.openai_api_key','""'],['auth.sms.twilio.auth_token','""'],['auth.external.apple.secret','""'],
 ['experimental.s3_host','""'],['experimental.s3_region','""'],['experimental.s3_access_key','""'],['experimental.s3_secret_key','""'],
 ['functions.send-email.verify_jwt',undefined],['functions.morning-digest.verify_jwt',undefined],['functions.push-send.verify_jwt',undefined],
 // Stricter than 00a10a77: loopback-only database network restrictions and fewer listeners.
 ['db.network_restrictions.enabled','true'],['db.network_restrictions.allowed_cidrs','["127.0.0.1/32"]'],['db.network_restrictions.allowed_cidrs_v6','["::1/128"]'],
 ['realtime.enabled','false'],['local_smtp.enabled','false'],['storage.vector.enabled','false'],['experimental.pgdelta.enabled','false'],
])
for(const k of new Set([...old.keys(),...next.keys()])) {
 const a=old.get(k),b=next.get(k)
 if(changes.has(k)){if(a===b||b!==changes.get(k))throw new Error('Expected profile change missing or different')}
 else if(a!==b)throw new Error('Unexpected profile change')
}
// Only the services the acceptance plan needs must stay on. realtime and local_smtp
// are deliberately off in the merged profile, so they must not be required here.
for(const key of ['api.enabled','auth.enabled','storage.enabled'])if(next.get(key)!=='true')throw new Error('Required local service disabled')
for(const key of ['realtime.enabled','local_smtp.enabled','storage.vector.enabled','experimental.pgdelta.enabled'])if(next.get(key)!=='false')throw new Error('Reduced-listener profile not applied')
if(next.get('db.migrations.enabled')!=='false'||[...next.values()].some(v=>v.includes('env(')))throw new Error('Migration/provider isolation mismatch')
console.log(JSON.stringify({profileStaticDiff:'PASS',reviewedChanges:changes.size,cliCompatibilityVerified:false,egressIsolationVerified:false,activationApproved:false}))
const seeds=['0012_seed_data.sql','0047_seed_reference_corpus.sql']
// Phone patterns cover international (+977) and local ten-digit Nepali mobile forms, so local-format contacts are not undercounted.
const patterns={email:/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,phone:/\+977[- ]?[0-9][0-9 -]{6,}[0-9]|(?<![\d+])9[78]\d{8}(?!\d)/g}
const collect=(sql,re)=>new Set((sql.match(re)??[]).map(x=>x.toLowerCase()))
const seedContacts=new Map()
for(const name of seeds){
 const sql=read('supabase/migrations/'+name)
 const email=collect(sql,patterns.email),phone=collect(sql,patterns.phone)
 seedContacts.set(name,{email,phone})
 console.log(JSON.stringify({seed:name,distinctEmailPatterns:email.size,distinctPhonePatterns:phone.size,nonReservedEmailPatterns:[...email].filter(e=>!/@(?:example\.(?:com|net|org)|[^@]+\.(?:invalid|test|example))$/i.test(e)).length}))
}
const dependent=[]
for(const name of readdirSync(resolve(root,'supabase/migrations')).filter(x=>x.endsWith('.sql')).sort()){
 if(seeds.includes(name))continue
 const sql=read('supabase/migrations/'+name)
 const email=collect(sql,patterns.email),phone=collect(sql,patterns.phone)
 const matches=[]
 for(const [seed,values] of seedContacts){
  const emails=[...email].filter(x=>values.email.has(x)).length
  const phones=[...phone].filter(x=>values.phone.has(x)).length
  if(emails||phones)matches.push({seed,emails,phones})
 }
 if(matches.length)dependent.push({migration:name,matches})
}
console.log(JSON.stringify({crossMigrationContactPatternMatches:dependent,scope:'exact contact pattern overlap only; not full privacy review',seedPrivacyApproved:false,sqlExecuted:false}))
