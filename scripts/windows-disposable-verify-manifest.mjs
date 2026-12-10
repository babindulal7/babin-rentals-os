// Read-only Git inventory verification; no SQL execution and no Docker access.
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname,resolve } from 'node:path'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const manifest=JSON.parse(readFileSync(resolve(root,'docs/runbooks/windows-disposable-migration-manifest.json'),'utf8'))
const git=(args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']})
function inventory(ref){
 return git(['ls-tree','-r','-z',ref,'--','supabase/migrations']).split('\0').filter(Boolean).map(line=>{
   const m=line.match(/^100(?:644|755) blob ([a-f0-9]{40})\t(supabase\/migrations\/[^/\r\n]+\.sql)$/)
   if(!m)throw new Error('Unexpected migration tree entry')
   return {path:m[2],blob:m[1]}
 }).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)
}
if(manifest.schema!==1||manifest.includeHeldBack!==true||manifest.count!==280||!/^[a-f0-9]{40}$/.test(manifest.sourceCommit)||!Array.isArray(manifest.migrations)||manifest.migrations.length!==manifest.count)throw new Error('Invalid reviewed manifest')
const actual=inventory('HEAD')
if(JSON.stringify(actual)!==JSON.stringify(manifest.migrations))throw new Error('Migration inventory drift; reviewed manifest must be reconciled')
if(!actual.some(r=>r.path==='supabase/migrations/0062_law6_column_grants_arm_the_mask.sql'))throw new Error('Money mask migration missing')
console.log(JSON.stringify({manifest:'PASS',count:actual.length,includeHeldBack:true,head:git(['rev-parse','HEAD']).trim(),sourceCommit:manifest.sourceCommit,sqlExecuted:false}))
