import { chromium, expect } from '@playwright/test'
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, lstatSync } from 'node:fs'
import assert from 'node:assert/strict'
import { reserveLoopbackPort, waitForMockChild } from './skin-mock-loopback.mjs'

let origin
const output='artifacts/skin-browser'
const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
const cases=[], sizes=[[320,568],[390,844],[768,1024],[1024,768],[1280,800],[1440,900],[1920,1080]]
const routes=['/today','/rentals','/operations','/inventory','/clients','/settings']
let server,browser,fatal=false,setupStage='dotenv preflight'
mkdirSync(output,{recursive:true})
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
try {
  // Vite loads the tracked synthetic mock configuration in --mode mock.
  // Reject all local overrides (including dangling symlinks); permit only the
  // independently inspected placeholder-only blob, never an arbitrary dotenv.
  for(const name of ['.env','.env.local','.env.mock.local']){
    let present=true
    try{lstatSync(name)}catch(error){if(error.code==='ENOENT')present=false;else throw error}
    assert(!present,'unexpected dotenv override')
  }
  const mockBlob='35c55f4667700d9f52318723c4fa4c369760e6b2'
  assert(lstatSync('.env.mock').isFile(),'mock dotenv must be a regular file')
  assert.equal(execFileSync('git',['rev-parse','HEAD:.env.mock'],{encoding:'utf8'}).trim(),mockBlob)
  assert.equal(execFileSync('git',['hash-object','--no-filters','.env.mock'],{encoding:'utf8'}).trim(),mockBlob)
  setupStage='loopback port check'
  const env=Object.fromEntries(['PATH','HOME','TMPDIR','TEMP','TMP','SystemRoot','USERPROFILE'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
  Object.assign(env,{VITE_DATA_SOURCE:'mock',VITE_MOCK_SEEDED:'true',VITE_SUPABASE_URL:'',VITE_SUPABASE_ANON_KEY:'',CI:'true'})
  // Reserve a free loopback port, rather than assuming a shared runner's fixed
  // port is idle. If another process wins the release/bind race, Vite's strict
  // port and child IPC identity check fail closed before any HTTP request.
  const port=await reserveLoopbackPort()
  origin='http://127.0.0.1:'+port
  setupStage='mock server startup'
  const childCode=`
    import { createServer } from 'vite'
    const port=Number(process.argv[1])
    const app=await createServer({mode:'mock',server:{host:'127.0.0.1',port,strictPort:true}})
    await app.listen()
    const address=app.httpServer?.address()
    if(!address||typeof address!=='object'||address.address!=='127.0.0.1'||address.port!==port){
      await app.close()
      process.exit(1)
    }
    process.send({mockLoopbackReady:port})
  `
  server=spawn(process.execPath,['--input-type=module','-e',childCode,String(port)],{env,stdio:['ignore','ignore','ignore','ipc']})
  await waitForMockChild(server,port)
  assert(server.exitCode===null,'mock server exited')
  const ready=await fetch(origin,{signal:AbortSignal.timeout(5000),redirect:'error'})
  assert(ready.ok,'mock server not ready')
  setupStage='browser launch'
  browser=await chromium.launch({headless:true})
  setupStage='browser matrix'
  for(const [width,height] of sizes)for(const theme of ['light','dark'])for(const density of ['compact','comfortable']){
    const result={width,height,theme,density,status:'PASS',checks:[],blockedExternal:0}
    const context=await browser.newContext({viewport:{width,height},colorScheme:theme,serviceWorkers:'block',hasTouch:width<1280})
    let stage='setup'
    try{
      await context.addInitScript(({theme,density})=>{
        localStorage.setItem('br-theme-mode',theme)
        localStorage.setItem('br-display-density',density)
        localStorage.setItem('babin-onboarding-completed','true')
      },{theme,density})
      await context.route('**/*',route=>{
        const url=new URL(route.request().url())
        if(url.origin===origin&&['GET','HEAD'].includes(route.request().method()))return route.continue()
        result.blockedExternal++;return route.abort()
      })
      await context.routeWebSocket('**/*',ws=>{
        const url=new URL(ws.url())
        if(url.hostname==='127.0.0.1'&&url.port===new URL(origin).port)ws.connectToServer()
        else{result.blockedExternal++;ws.close()}
      })
      const page=await context.newPage()
      page.setDefaultTimeout(20000)
      const errors=[]
      page.on('pageerror',()=>errors.push('uncaught browser exception'))
      stage='mock login'
      await page.goto(origin+'/login')
      await page.getByTitle('Sign in as Owner',{exact:true}).click()
      await page.locator('#main-content').waitFor({state:'visible'})
      const mock=page.locator('[aria-label*="Mock mode"],[aria-label="Mock Mode Active"]')
      await mock.first().waitFor({state:'visible'})
      for(const path of routes){
        stage='route '+path
        await page.goto(origin+path)
        await page.locator('#main-content').waitFor({state:'visible'})
        await mock.first().waitFor({state:'visible'})
        if(path==='/rentals')await page.locator('.rentals-v2').waitFor({state:'visible'})
        if(path==='/clients')await page.locator('.client-directory .module-filter-bar').waitFor({state:'visible'})
        await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
        const measured=await page.evaluate(()=>{
          const main=document.getElementById('main-content')
          return {theme:document.documentElement.dataset.theme,density:document.documentElement.dataset.density,rootOverflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),workspaceOverflow:main?Math.max(0,main.scrollWidth-main.clientWidth):null}
        })
        assert.equal(new URL(page.url()).pathname,path)
        assert.equal(measured.theme,theme)
        assert.equal(measured.density,density)
        result.checks.push({kind:'route geometry',path,...measured})
        assert(measured.rootOverflow<=1,'document horizontal overflow')
        if(measured.workspaceOverflow>1){
          const offenders=await page.evaluate(()=>{
            const main=document.getElementById('main-content')
            const boundary=main.getBoundingClientRect()
            return [...main.querySelectorAll('*')].map(el=>{
              let locallyClipped=false
              for(let parent=el.parentElement;parent&&parent!==main;parent=parent.parentElement){
                if(['auto','scroll','hidden','clip'].includes(getComputedStyle(parent).overflowX)){
                  locallyClipped=true
                  break
                }
              }
              const rect=el.getBoundingClientRect()
              const style=getComputedStyle(el)
              return {locallyClipped,tag:el.tagName,classes:[...el.classList].filter(c=>/^(client|page|module|segmented|kpi|workspace|table|filter|btn|card)[-a-z0-9_]*$/i.test(c)).slice(0,4),right:Math.round(rect.right-boundary.right),left:Math.round(boundary.left-rect.left),width:Math.round(rect.width),scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,overflowX:style.overflowX}
            }).filter(x=>x.right>1||x.left>1).sort((a,b)=>Number(a.locallyClipped)-Number(b.locallyClipped)||Math.max(b.right,b.left)-Math.max(a.right,a.left)).slice(0,12)
          })
          result.checks.push({kind:'workspace overflow diagnostics',path,offenders})
        }
        assert(measured.workspaceOverflow!==null&&measured.workspaceOverflow<=1,'workspace horizontal overflow')
        if(path==='/inventory'&&width<768&&theme==='light'&&density==='comfortable'){
          stage='inventory card selection'
          const all=page.getByRole('checkbox',{name:'Select every model on this page',exact:true})
          const models=page.getByRole('checkbox',{name:/^Select model /})
          const bulk=page.getByRole('region',{name:'Bulk actions for selected items'})
          const print=bulk.getByRole('button',{name:'Print Thermal Tag',exact:true})
          await expect(all).toBeVisible()
          await expect(models.first()).toBeVisible()
          assert(await models.count()>=2,'inventory mock needs at least two models')
          const label=await models.first().locator('..').boundingBox()
          assert(label&&label.width>=43.5&&label.height>=43.5,'inventory selection hit target below 44px')
          await models.first().click()
          await expect(models.first()).toBeChecked()
          await expect(print).toBeEnabled()
          await models.first().click()
          await expect(models.first()).not.toBeChecked()
          await expect(bulk).toBeHidden()
          await all.click()
          await expect(all).toBeChecked()
          await expect(models.first()).toBeChecked()
          await expect(models.nth(1)).toBeChecked()
          await expect(print).toBeDisabled()
          await all.click()
          await expect(all).not.toBeChecked()
          await expect(bulk).toBeHidden()
          result.checks.push({kind:'inventory card selection and single-tag guard',status:'PASS'})
        }
        if(path==='/rentals'){
          stage='rental filter open/close'
          await page.locator('button[aria-controls="rentals-filters"]:visible').first().click()
          const drawer=page.locator('#rentals-filters')
          await drawer.waitFor({state:'visible'})
          // Visibility begins before the slide-in animation settles. Require the
          // actual geometry to converge, rather than sampling a moving panel.
          await expect.poll(async()=>{
            const box=await drawer.boundingBox()
            return Boolean(box&&box.x>=-1&&box.x+box.width<=width+1)
          },{timeout:3000,message:'drawer outside viewport after animation'}).toBe(true)
          assert.equal(await drawer.getAttribute('aria-modal'),width<768?'true':null)
          await drawer.getByRole('button',{name:'Close filters',exact:true}).click()
          await drawer.waitFor({state:'hidden'})
          result.checks.push({kind:'filter open/close',status:'PASS'})
          if((width===390||width===1024)&&theme==='light'&&density==='comfortable'){
            stage='booking Back: Cards tab'
            const cards=page.getByRole('tablist',{name:'List view',exact:true}).getByRole('tab',{name:'Cards',exact:true})
            await cards.click()
            await expect(cards).toHaveAttribute('aria-selected','true')
            const start=new URL(page.url())
            stage='booking Back: booking identifier'
            const booking=page.locator('.rentals-v2 a[data-intel-identifier][href^="/rentals/"]:visible').first()
            await booking.waitFor({state:'visible'})
            const destination=await booking.getAttribute('href')
            assert(destination&&/^\/rentals\/[^/?#]+(?:\?.*)?$/.test(destination)&&!destination.startsWith('/rentals/new'))
            stage='booking Back: detail navigation'
            await booking.click()
            await expect.poll(()=>new URL(page.url()).pathname,{timeout:10000}).toBe(new URL(destination,origin).pathname)
            stage='booking Back: visible return link'
            const back=page.getByRole('button',{name:'Back to rentals',exact:true})
            await expect(back).toBeVisible({timeout:20000})
            stage='booking Back: restore list route'
            await back.click()
            await page.locator('.rentals-v2').waitFor({state:'visible'})
            assert.equal(new URL(page.url()).pathname+new URL(page.url()).search,start.pathname+start.search)
            stage='booking Back: restore Cards selection'
            await expect(cards).toHaveAttribute('aria-selected','true')
            result.checks.push({kind:'booking Back URL/view',status:'PASS'})
          }
        }
      }
      // Exercise the actual local worker and stacked panel at phone, tablet and desktop widths.
      // Only synthetic, empty snapshots; all existing loopback network guards remain in force.
      if([390,768,1440].includes(width)&&theme==='light'&&density==='comfortable'){
        stage='migration center: owner layout'
        await page.goto(origin+'/settings?tab=system')
        const csv=page.locator('input[accept=".csv,text/csv"]')
        const json=page.getByLabel('OS reconciliation snapshot (JSON)',{exact:true})
        const evidence=page.getByLabel('Optional reconciliation evidence (JSON, local preview only, 1 MB maximum)',{exact:true})
        await expect(csv).toBeVisible()
        await expect(json).toBeVisible()
        await expect(evidence).toBeVisible()
        await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
        const geometry=await csv.evaluate(el=>{
          const main=document.getElementById('main-content')
          const field=el.closest('.settings-field-row')
          const bounds=main.getBoundingClientRect()
          return {root:document.documentElement.scrollWidth-innerWidth,workspace:main.scrollWidth-main.clientWidth,field:field.scrollWidth-field.clientWidth,
            offenders:[...main.querySelectorAll('.settings-field-row, .settings-field-row *')].map(node=>{
              const rect=node.getBoundingClientRect()
              return {tag:node.tagName,width:Math.round(rect.width),right:Math.round(rect.right-bounds.right),left:Math.round(bounds.left-rect.left),overflow:Math.max(0,node.scrollWidth-node.clientWidth)}
            }).filter(x=>x.right>1||x.left>1||x.overflow>1).sort((a,b)=>Math.max(b.right,b.left,b.overflow)-Math.max(a.right,a.left,a.overflow)).slice(0,12)}
        })
        result.checks.push({kind:'migration layout geometry',...geometry})
        assert(geometry.root<=1&&geometry.workspace<=1&&geometry.field<=1,'migration workspace horizontal overflow')
        stage='migration center: worker report and clear'
        const headers={
          Equipment_Catalog:'Product ID,Name,SKU,Product Type,Tracking Type,Archived,Base Price NPR (provisional)',
          Customers_Secure:'Customer ID,Name,Archived',
          Stock_Items:'Stock Item ID,Product ID,Identifier,Status,Archived',
          Orders:'Order ID,Order #,Status,Starts at (ISO),Stops at (ISO),Customer ID',
          Rental_Plannings:'Planning ID,Order ID,Item ID,Planning Type,Quantity,Status,Reserved From (ISO),Reserved Till (ISO)'
        }
        const stamp=new Date(Date.now()-60000).toISOString()
        const sync='Dataset,Last success (NPT),Rows,Status\n'+Object.keys(headers).map(k=>k+','+stamp+',0,OK').join('\n')
        const files=Object.entries({...headers,Sync_Status:sync}).map(([name,content])=>({name:name+'.csv',mimeType:'text/csv',buffer:Buffer.from(content)}))
        await csv.setInputFiles(files)
        await json.setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({asOf:stamp,environment:'disposable',products:[],bundles:[],clients:[],units:[],bookings:[],refs:[],holds:[]}))})
        await evidence.setInputFiles({name:'synthetic-evidence.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({feedHealthy:true,observedAt:Date.parse(stamp),event:{externalId:'synthetic-order',revision:1,digest:'a'.repeat(64)},mappings:[{externalId:'synthetic-order',localId:'synthetic-local'}],receipts:[],osChangedSinceBaseline:false}))})
        await page.getByRole('button',{name:'Run read-only reconciliation',exact:true}).click()
        await expect(page.getByText('Import locked.',{exact:true})).toBeVisible()
        await expect(page.getByText('0 blockers · 0 review items',{exact:true})).toBeVisible()
        await expect(page.getByText('Local evidence preview: review',{exact:true})).toBeVisible()
        await page.getByRole('button',{name:'Clear files and report',exact:true}).click()
        await expect(page.getByText('No reconciliation yet.',{exact:true})).toBeVisible()
        assert.equal(await csv.evaluate(el=>el.files.length),0)
        assert.equal(await json.evaluate(el=>el.files.length),0)
        assert.equal(await evidence.evaluate(el=>el.files.length),0)
        result.checks.push({kind:'migration worker, import lock and responsive layout',status:'PASS'})
      }
      // Read-only floor acceptance, using one real mock queue row per job.
      // Never call Confirm, scan, upload, sign or change an equipment state.
      if([390,768,1024,1440].includes(width)&&((theme==='light'&&density==='comfortable')||(theme==='dark'&&density==='compact'))){
        const jobs=[['Pack','Packing'],['Handover','Handover'],['Return','Return & Inspection'],['Reset','Cleaning & Reset']]
        for(const [job,label] of jobs){
          stage='floor '+job+': queue'
          await page.goto(origin+'/operations?day=custom')
          await page.locator('#main-content').waitFor({state:'visible'})
          await page.locator('#operations-queue-tab-'+job).click()
          const opener=page.locator('#main-content').getByRole('button',{name:job,exact:true}).first()
          await expect(opener).toBeVisible({timeout:20000})
          stage='floor '+job+': open workspace'
          await opener.click()
          const surface=width>=1280?page.locator('.operations-shell__panel'):page.getByRole('dialog',{name:/^Operations ·/})
          await expect(surface).toBeVisible()
          const stages=surface.getByRole('navigation',{name:'Operation stage'})
          await expect(stages.locator('[aria-current="step"]')).toHaveAccessibleName(new RegExp('^'+label+' ·'))
          await expect(surface.locator('.floor-layout-container')).toBeVisible({timeout:20000})
          stage='floor '+job+': stage gates'
          await expect(stages.getByRole('button')).toHaveCount(4)
          const locked=stages.locator('[data-state="locked"]')
          for(let i=0;i<await locked.count();i++)await expect(locked.nth(i)).toBeDisabled()
          const footer=surface.locator('.operations-shell__footer')
          await expect(footer).toHaveCount(1)
          const confirm=footer.getByRole('button',{name:/^Confirm /})
          await expect(confirm).toBeVisible()
          stage='floor '+job+': geometry'
          await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
          const rect=await confirm.boundingBox()
          const stageRects=await stages.getByRole('button').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {width:r.width,height:r.height}}))
          const workspace=await surface.locator('.floor-layout-container').evaluate(el=>{
            const grid=el.querySelector('.operation-workspace-grid')
            return {width:el.clientWidth,gridColumns:grid?getComputedStyle(grid).gridTemplateColumns:null}
          })
          result.checks.push({kind:'floor geometry',job,confirm:rect,stageRects,workspace})
          assert(rect&&rect.height>=55.5&&rect.x>=-1&&rect.x+rect.width<=width+1&&rect.y>=-1&&rect.y+rect.height<=height+1,'confirmation outside viewport')
          assert(stageRects.every(r=>r.width>=43.5&&r.height>=43.5),'undersized stage control')
          if(workspace.gridColumns&&workspace.width<1160)assert.equal(workspace.gridColumns.trim().split(/\s+/).length,1,'narrow workspace must stack rail')
          stage='floor '+job+': close without custody write'
          if(width>=1280)await surface.getByRole('button',{name:'Close panel (Esc)',exact:true}).click()
          else await surface.locator('button[aria-label="Close"]').first().click()
          await expect(surface).toHaveCount(0)
          await expect(opener).toBeVisible()
          result.checks.push({kind:'floor read-only open/close',job,status:'PASS'})
        }
      }
      stage='uncaught browser errors'
      assert.equal(errors.length,0)
    }catch(error){
      result.status='FAIL';result.failedAt=stage
      // No raw page text, URL, or credentials; only test failure category.
      result.failureKind=error instanceof Error ? error.name : 'UnknownError'
      if(stage==='rental filter open/close')result.failureCheck='drawer animation geometry, modality or close'
      if(stage.startsWith('booking Back:'))result.failureCheck='booking route, Back link or restored list context'
    }
    finally{await context.close();cases.push(result);console.log(JSON.stringify(result))}
  }
}catch{fatal=true;console.error('Mock browser setup or runner failed at '+setupStage+'; no acceptance claim.')}
finally{
  if(browser)await browser.close()
  if(server){server.kill();await pause(500)}
  const passed=cases.filter(x=>x.status==='PASS').length
  writeFileSync(output+'/results.json',JSON.stringify({head,mode:'loopback mock only',expected:28,passed,failed:cases.length-passed,fatal,failedSetup:fatal?setupStage:null,cases},null,2))
  console.log('Browser matrix '+passed+'/28 PASS')
  if(fatal||cases.length!==28||passed!==28)process.exitCode=1
}
