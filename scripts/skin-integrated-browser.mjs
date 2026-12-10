import { chromium, expect } from '@playwright/test'
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, lstatSync } from 'node:fs'
import assert from 'node:assert/strict'

const origin='http://127.0.0.1:4187', output='artifacts/skin-browser'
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
  let occupied=false
  try{await fetch(origin,{signal:AbortSignal.timeout(1000)});occupied=true}catch{}
  assert(!occupied,'loopback port already in use')
  setupStage='mock server startup'
  server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--mode','mock','--host','127.0.0.1','--port','4187','--strictPort'],{env,stdio:'ignore'})
  let ready=false
  for(let i=0;i<90;i++){
    assert(server.exitCode===null,'mock server exited')
    try{const res=await fetch(origin,{signal:AbortSignal.timeout(1000)});if(res.ok){ready=true;break}}catch{}
    await pause(1000)
  }
  assert(ready,'mock server not ready')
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
        if(url.hostname==='127.0.0.1'&&url.port==='4187')ws.connectToServer()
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
              const rect=el.getBoundingClientRect()
              const style=getComputedStyle(el)
              return {tag:el.tagName,classes:[...el.classList].filter(c=>/^(client|page|module|segmented|kpi|workspace|table|filter|btn|card)[-a-z0-9_]*$/i.test(c)).slice(0,4),right:Math.round(rect.right-boundary.right),left:Math.round(boundary.left-rect.left),width:Math.round(rect.width),scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,overflowX:style.overflowX}
            }).filter(x=>x.right>1||x.left>1).sort((a,b)=>Math.max(b.right,b.left)-Math.max(a.right,a.left)).slice(0,12)
          })
          result.checks.push({kind:'workspace overflow diagnostics',path,offenders})
        }
        assert(measured.workspaceOverflow!==null&&measured.workspaceOverflow<=1,'workspace horizontal overflow')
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
            const back=page.getByRole('link',{name:'Back to rentals',exact:true}).first()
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
