// Synthetic component-only browser acceptance. Never load a real backend.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { chromium } from '@playwright/test'

const root=process.cwd()
const file=p=>resolve(root,p).replaceAll('\\','/')
const fixture=JSON.parse(readFileSync(file('src/lib/__tests__/fixtures/stickerRoundTrip.v1.json'),'utf8'))
const unit=fixture.unit_export.units[0]
const initial={id:'job-1',unit_id:unit.unit_id,asset_tag:unit.asset_tag,attempt:1,state:'requested',revision:1,requested_by:'manager',requested_code:'M1',assigned_to:null,assigned_code:null,local_job_id:null,updated_at:fixture.history_receipt.events[0].reported_at}
const mockId='virtual:sticker-test-mock', uiId='virtual:sticker-test-ui', entryId='virtual:sticker-test-entry'
const mock=[
 "let actor={id:'staff',role:'Warehouse'}",
 "let current="+JSON.stringify(initial),
 "const long={...current,id:'long-tag',asset_tag:'X'.repeat(118),state:'claimed',assigned_to:'other',assigned_code:'W2'}",
 "export const calls=[]",
 "export const useAuth=()=>({user:actor,loading:false,isLocked:false})",
 "export const switchActor=()=>{actor={id:'other',role:'Driver'}}",
 "export const supabase={from(table){const chain={select:()=>chain,eq:()=>chain,order:()=>chain,limit:async()=>({error:null,data:table==='sticker_print_jobs'?[current,long]:[]})};return chain},async rpc(name,{p_payload:p}){calls.push({name,p});if(name!=='sticker_print_record'||p.expected_actor!=='staff'||p.job_id!==current.id||p.expected_revision!==current.revision)throw Error('Unexpected synthetic command');current={...current,state:p.action,revision:current.revision+1,assigned_to:'staff',assigned_code:'W1',local_job_id:p.source?.source_job_id??current.local_job_id};return {error:null,data:{}}}}",
 "export async function listInventory(){throw Error('Unexpected inventory read')}",
 "export async function listUnits(){throw Error('Unexpected unit read')}",
 "export async function listInventoryCategories(){return []}",
 "export function recordExport(){throw Error('Unexpected export')}"
].join('\n')
const entry=[
 "import React from 'react'",
 "import {createRoot} from 'react-dom/client'",
 "import {CentralStickerQueue} from "+JSON.stringify(file('src/modules/inventory/components/CentralStickerQueue.tsx')),
 "import {calls,switchActor} from "+JSON.stringify(mockId),
 ...['theme.css','preset-black-light.css','ui-v2.css','responsive.css'].map(p=>'import '+JSON.stringify(file('src/styles/'+p))),
 "const root=createRoot(document.getElementById('root'))",
 "const render=()=>root.render(React.createElement(CentralStickerQueue))",
 "window.fixture={calls,switchRole:()=>{switchActor();render()}}",
 "render()"
].join('\n')
const result=await build({
 root,configFile:false,envFile:false,publicDir:false,
 define:{'import.meta.env.VITE_STICKER_CENTRAL_HISTORY':'"true"'},
 plugins:[{
  name:'synthetic-sticker-only',enforce:'pre',
  async resolveId(source,importer){
   if([entryId,mockId,uiId].includes(source))return '\0'+source
   if(!importer)return null
   // Match resolved module identity, not the import spelling (e.g. ./inventory
   // inside unitLabelExport). Keep the bundle inspection as a separate fail-closed gate.
   const resolved=await this.resolve(source,importer,{skipSelf:true})
   if(!resolved)return null
   const clean=resolved.id.replaceAll('\\','/').split('?')[0]
   const targets=['src/lib/auth','src/lib/supabase','src/lib/queries/inventory','src/lib/exportAudit']
   if(targets.some(p=>['','.ts','.tsx','.js','.jsx','/index.ts','/index.tsx','/index.js','/index.jsx'].some(ext=>clean===file(p)+ext)))return '\0'+mockId
   if(clean===file('src/components/ui/Page.tsx'))return '\0'+uiId
   return resolved
  },
  load(id){
   if(id==='\0'+entryId)return entry
   if(id==='\0'+mockId)return mock
   if(id==='\0'+uiId)return 'export {Button} from '+JSON.stringify(file('src/components/ui/Button.tsx'))+';export {Card} from '+JSON.stringify(file('src/components/ui/Card.tsx'))+';'
   return null
  },
  generateBundle(){
   for(const id of this.getModuleIds()){
    const clean=id.replaceAll('\\','/').split('?')[0]
    if(/\/src\/lib\/(?:auth(?:\/|\.tsx?$)|supabase\.ts$|queries\/inventory\.ts$|exportAudit\.ts$)/.test(clean)||clean.includes('/node_modules/@supabase/'))throw Error('Real backend module in synthetic bundle: '+clean.replace(file('')+'/',''))
   }
  }
 },react()],
 build:{write:false,cssCodeSplit:false,minify:false,assetsInlineLimit:1000000,rollupOptions:{input:entryId,output:{inlineDynamicImports:true,entryFileNames:'fixture.js',assetFileNames:'[name][extname]'}}}
})
const outputs=(Array.isArray(result)?result:[result]).flatMap(r=>r.output)
const files=new Map(outputs.map(o=>['/'+o.fileName,{body:o.type==='chunk'?o.code:o.source,type:o.fileName.endsWith('.css')?'text/css':o.fileName.endsWith('.js')?'text/javascript':'application/octet-stream'}]))
const css=outputs.filter(o=>o.fileName.endsWith('.css')).map(o=>'<link rel="stylesheet" href="/'+o.fileName+'">').join('')
const html='<!doctype html><html lang="en" data-theme="light"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Synthetic queue acceptance</title>'+css+'<body style="margin:0"><main id="root" style="box-sizing:border-box;padding:12px;width:100%;min-width:0"></main><script type="module" src="/fixture.js"></script></body></html>'
const server=createServer((req,res)=>{
 if(req.method!=='GET'){res.writeHead(405).end();return}
 const f=req.url==='/'?{body:html,type:'text/html'}:files.get(req.url)
 if(!f){res.writeHead(404).end();return}
 res.writeHead(200,{'Content-Type':f.type,'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'none'; object-src 'none'; frame-src 'none'"}).end(f.body)
})
let browser
try{
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)})
 const origin='http://127.0.0.1:'+server.address().port
 // Existing browser only: no installation or hosted runner dispatch.
 try{browser=await chromium.launch({headless:true})}catch{browser=await chromium.launch({headless:true,channel:'chrome'})}
 for(const width of [375,820,1440]){
  const context=await browser.newContext({viewport:{width,height:1000},serviceWorkers:'block'})
  const external=[]
  await context.route('**/*',route=>{
   const url=new URL(route.request().url())
   if(url.origin===origin&&route.request().method()==='GET')return route.continue()
   external.push(url.origin);return route.abort()
  })
  const page=await context.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(origin)
  await page.getByRole('heading',{name:'Central print queue'}).waitFor()
  await page.getByText('X'.repeat(118),{exact:true}).waitFor()
  const checkLayout=async()=>{
   const m=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,actions:[...document.querySelectorAll('#root button')].filter(e=>e.getClientRects().length).map(e=>({label:e.textContent.trim(),height:e.getBoundingClientRect().height,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right}))}))
   assert.ok(m.scroll<=width+1,'Horizontal overflow '+JSON.stringify(m))
   for(const a of m.actions)assert.ok(a.height>=43.5&&a.left>=-1&&a.right<=width+1,'Clipped/small action '+JSON.stringify(a))
   return m.actions.length
  }
  const before=await checkLayout()
  const row=page.locator('li').filter({hasText:unit.asset_tag}).first()
  await row.getByRole('button',{name:'Claim for myself'}).click()
  await row.getByRole('button',{name:'Download claimed unit'}).waitFor()
  await row.getByRole('button',{name:'Select for receipt review'}).click()
  await page.locator('input[type=file]').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...fixture.history_receipt,events:fixture.history_receipt.events.slice(0,2)}))})
  const confirm=page.getByRole('button',{name:'I checked this outcome — record'})
  await confirm.waitFor()
  assert.equal(await page.evaluate(()=>window.fixture.calls.length),1,'Preview must not write')
  const after=await checkLayout()
  await confirm.click()
  await page.getByText('Physical outcome is operator-attested.',{exact:false}).waitFor()
  assert.equal(await page.evaluate(()=>window.fixture.calls[1].p.action),'submitted')
  assert.equal(await page.evaluate(()=>window.fixture.calls[1].p.source.unit_id),unit.unit_id)
  await page.evaluate(()=>window.fixture.switchRole())
  await page.getByRole('heading',{name:'Central print queue'}).waitFor({state:'detached'})
  assert.deepEqual(errors,[])
  assert.deepEqual(external,[])
  console.log('STICKER BROWSER PASS '+JSON.stringify({width,buttonsBefore:before,buttonsAfter:after,claim:true,previewNoWrite:true,manualReceipt:true,roleClear:true,externalRequests:0}))
  await context.close()
 }
 console.log('STICKER BROWSER 3/3 PASS — synthetic Chromium component only; not full app, RLS or physical device acceptance.')
}finally{
 if(browser)await browser.close()
 await new Promise(ok=>server.close(ok))
}
