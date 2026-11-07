// Local mock-only Chromium evidence. No production requests or data writes.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { setMaxListeners } from 'node:events'

const origin = 'http://127.0.0.1:3042'
const warehouse = process.argv.includes('--warehouse')
const out = path.resolve('docs/verification/booking-form-2026-11-06', warehouse ? 'warehouse' : '.')
fs.mkdirSync(out, { recursive: true })
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js','preview','--outDir','artifacts/booking-form-mock-dist','--host','127.0.0.1','--port','3042','--strictPort'], {
  env: {...process.env,VITE_DATA_SOURCE:'mock'}, windowsHide:true,
  stdio:['ignore',fs.openSync(path.join(out,'vite.log'),'w'),fs.openSync(path.join(out,'vite-errors.log'),'w')],
})
server.on('error', error => console.error('Vite startup error:', error))
server.on('exit', code => console.log('Vite exited:', code))
let ready=false
for(let attempt=0;attempt<960;attempt++){
  try{ const response=await fetch(origin);if(response.ok){ready=true;break} }catch{}
  if(attempt%80===0)console.log('Waiting for local mock Vite…')
  await new Promise(resolve=>setTimeout(resolve,250))
}
if(!ready){server.kill();throw new Error('Local mock Vite did not start')}
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--renderer-process-limit=2', '--remote-debugging-port=19492', '--no-first-run', '--no-default-browser-check', '--disable-gpu',
  `--user-data-dir=${path.join(os.tmpdir(), `babin-booking-${Date.now()}`)}`, 'about:blank',
], { windowsHide: true, stdio: ['ignore', 'ignore', fs.openSync(path.join(out,'chromium.log'),'w')] })
chrome.on('error', error => console.error(error))
let socket
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
try {
  let target
  for (let i = 0; i < 180 && !target; i++) {
    try { target = (await (await fetch('http://127.0.0.1:19492/json/list')).json()).find(t => t.type === 'page') } catch {}
    if (!target) await delay(250)
  }
  if (!target) throw new Error('Headless Chromium did not start')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  setMaxListeners(100, socket)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let id = 0
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const current = ++id
    const timer = setTimeout(() => { socket.removeEventListener('message', handler); reject(new Error(`Timed out: ${method} ${String(params.expression ?? params.url ?? '').slice(0,120)}`)) }, 120000)
    const handler = event => {
      const msg = JSON.parse(event.data)
      if (msg.id !== current) return
      clearTimeout(timer); socket.removeEventListener('message', handler)
      if (msg.error) reject(new Error(JSON.stringify(msg.error))); else resolve(msg.result)
    }
    socket.addEventListener('message', handler)
    socket.send(JSON.stringify({ id: current, method, params }))
  })
  const evaluate = async expression => {
    const r = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails))
    return r.result?.value
  }
  await command('Page.enable')
  await command('Runtime.enable')
  socket.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.method==='Runtime.exceptionThrown')console.log('BROWSER_EXCEPTION',JSON.stringify(message.params));})
  // Hard navigation between test cases discards only this isolated browser's drafts.
  socket.addEventListener('message', event => {
    if (JSON.parse(event.data).method === 'Page.javascriptDialogOpening') void command('Page.handleJavaScriptDialog',{accept:true})
  })
  await command('Emulation.setDeviceMetricsOverride', { width:1440, height:1000, deviceScaleFactor:1, mobile:false })
  await command('Network.enable')
  await command('Log.enable')
  socket.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.method==='Log.entryAdded')console.log('BROWSER_LOG',JSON.stringify(message.params));if(message.method==='Network.responseReceived'&&message.params.response.status>=400)console.log('HTTP_ERROR',message.params.response.status,message.params.response.url);})
  // Only the isolated Vite origin and inline/local resources may load.
  await command('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
  socket.addEventListener('message', event => {
    const msg = JSON.parse(event.data)
    if (msg.method !== 'Fetch.requestPaused') return
    const { requestId, request } = msg.params
    const allowed = request.url.startsWith(origin) || /^(data:|blob:|about:)/.test(request.url)
    void command(allowed ? 'Fetch.continueRequest' : 'Fetch.failRequest', allowed ? { requestId } : { requestId, errorReason: 'BlockedByClient' })
  })
  await command('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('babin-onboarding-completed','true');localStorage.setItem('br-theme-mode','light');" })
  const navigate = async route => {
    console.log('Opening',route)
    await command('Page.navigate', { url: origin + route })
    for (let i = 0; i < 600; i++) {
      if (await evaluate("document.readyState === 'complete' && !!document.querySelector('header,.auth-mock-btn')")) break
      await delay(200)
    }
    console.log('Page loaded', route, await evaluate('document.fonts.status'))
    await delay(1500)
    for (let i = 0; i < 600; i++) {
      const loading = await evaluate("/Loading (new rental|booking|draft booking|booking form|equipment form|record|saved|rentals|clients|inventory)|Loading[….]{1,3}/i.test(document.body.innerText)")
      if (!loading) break
      await delay(200)
    }
  }
  const checks=[]
  const capture=async(name,width)=>{
    await command('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768})
    await delay(700)
    const state=await evaluate(`({title:document.title,text:document.body.innerText.slice(0,1600),moneyVisible:/Rs[ .]|NPR/.test(document.body.innerText),pageWidth:document.documentElement.scrollWidth,viewport:innerWidth,sections:[...document.querySelectorAll('nav[aria-label="Rental sections"] button')].map(b=>b.innerText),form:!!document.querySelector('fieldset[aria-label="Saved booking form"]'),disabled:!!document.querySelector('fieldset[aria-label="Saved booking form"]:disabled'),fields:document.querySelectorAll('.booking-form-fields input').length})`)
    if(/Loading new rental|Loading booking form|Loading draft booking/.test(state.text))throw new Error('Page has not finished loading: '+name)
    checks.push({name,width,...state})
    fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify(checks,null,2))
    const shot=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})
    fs.writeFileSync(path.join(out,`${name}-${width}.png`),Buffer.from(shot.data,'base64'))
  }
  await navigate('/login')
  if(!await evaluate("!!document.querySelector('.auth-mock-btn')")){ console.log(await evaluate('document.body.innerText')); const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'login-failure.png'),Buffer.from(shot.data,'base64'));throw new Error('No mock sign-in; refusing non-mock QA') }
  await evaluate(warehouse ? "[...document.querySelectorAll('.auth-mock-btn')].find(b=>b.title==='Sign in as Warehouse').click()" : "document.querySelector('.auth-mock-btn').click()")
  await delay(1200)
  await navigate('/rentals')
  const records=await evaluate(`([...document.querySelectorAll('tbody tr')].map(row=>({text:row.innerText,href:row.querySelector('a[href^="/rentals/"]')?.getAttribute('href')}))).filter(row=>row.href)`)
  fs.writeFileSync(path.join(out,'records.json'),JSON.stringify(records,null,2))
  if(!warehouse)for(const width of [375,820,1440]) {await navigate('/rentals?action=new');await capture('new',width)}
  for(const [name,status] of (warehouse ? [['confirmed','Booked']] : [['confirmed','Booked'],['quote','Quote']])){
    await navigate('/rentals')
    await evaluate(`(()=>{const b=[...document.querySelectorAll('[role="tab"]')].find(b=>b.innerText.trim().startsWith('${status==='Booked'?'Upcoming':'Quote'}'));if(!b)throw new Error('Rental view missing');b.click()})()`)
    await delay(2500)
    const filtered=await evaluate(`([...document.querySelectorAll('tbody tr')].map(row=>({text:row.innerText,href:row.querySelector('a[href^="/rentals/"]')?.getAttribute('href')}))).filter(row=>row.href)`)
    const record=filtered.find(row=>row.text.toLowerCase().includes(status.toLowerCase()))
    if(!record){checks.push({name,error:'No '+status+' row in visible mock listing'});continue}
    await navigate(record.href)
    for(const width of [375,820,1440])await capture(name,width)
    const edit=await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Edit booking'&&!b.disabled);if(b){b.click();return true}return false})()`)
    if(edit){await delay(1500);await capture(name+'-edit',1440);await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Cancel editing');b?.click()})()`);await delay(500)}
  }
  if(!warehouse){
  await navigate('/rentals?action=new')
  await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Save draft');if(!b)throw new Error('Save draft missing');b.click()})()`)
  await delay(1600)
  const draftRoute=await evaluate('location.pathname+location.search')
  if(!draftRoute.includes('draft='))throw new Error('Draft save returned no durable ID')
  await navigate(draftRoute)
  await capture('draft',375)
  await capture('draft',1440)
  const unlocked=await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Edit draft');b?.click();return !!b})()`)
  if(!unlocked)throw new Error('Saved draft has no Edit action')
  await delay(500)
  await capture('draft-edit',1440)
  }
  fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify(checks,null,2))
  console.log(JSON.stringify(checks.map(({text,...rest})=>rest),null,2))
  if(checks.some(check=>check.pageWidth>check.viewport+1))throw new Error('Horizontal page overflow found')
  if(warehouse && checks.some(check=>check.moneyVisible))throw new Error('Money visible to Warehouse')
} finally { if(socket)socket.close();chrome.kill();server.kill() }
