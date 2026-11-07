// Local mock-only Chromium evidence. No production requests or data writes.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { setMaxListeners } from 'node:events'

const origin = 'http://127.0.0.1:3028'
const out = path.resolve('docs/verification/intel-cards')
fs.mkdirSync(out, { recursive: true })
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--remote-debugging-port=19487', '--no-first-run', '--no-default-browser-check', '--disable-gpu',
  `--user-data-dir=${path.join(os.tmpdir(), `babin-premium-${Date.now()}`)}`, 'about:blank',
], { windowsHide: true, stdio: ['ignore', 'ignore', fs.openSync(path.join(out,'chromium.log'),'w')] })
chrome.on('error', error => console.error(error))
let socket
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
try {
  let target
  for (let i = 0; i < 180 && !target; i++) {
    try { target = (await (await fetch('http://127.0.0.1:19487/json/list')).json()).find(t => t.type === 'page') } catch {}
    if (!target) await delay(250)
  }
  if (!target) throw new Error('Headless Chromium did not start')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  setMaxListeners(100, socket)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let id = 0
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const current = ++id
    const timer = setTimeout(() => { socket.removeEventListener('message', handler); reject(new Error(`Timed out: ${method}`)) }, 120000)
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
  // Hard navigation between test cases discards only this isolated browser's drafts.
  socket.addEventListener('message', event => {
    if (JSON.parse(event.data).method === 'Page.javascriptDialogOpening') void command('Page.handleJavaScriptDialog',{accept:true})
  })
  await command('Emulation.setDeviceMetricsOverride', { width:1440, height:1000, deviceScaleFactor:1, mobile:false })
  await command('Network.enable')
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
    await command('Page.navigate', { url: origin + route })
    for (let i = 0; i < 100; i++) {
      if (await evaluate("document.readyState === 'complete' && !!document.querySelector('header,.auth-mock-btn')")) break
      await delay(200)
    }
    await evaluate('document.fonts.ready.then(() => true)')
    await delay(1500)
    for (let i = 0; i < 80; i++) {
      const loading = await evaluate("/Loading (equipment form|record|saved|rentals|clients|inventory)|Loading[….]{1,3}/i.test(document.body.innerText)")
      if (!loading) break
      await delay(200)
    }
  }
  await navigate('/login')
  if (!await evaluate("!!document.querySelector('.auth-mock-btn')")) {
    console.log(await evaluate('document.body.innerText.slice(0,1200)'))
    throw new Error('Mock sign-in missing: refusing non-mock verification')
  }
  await evaluate("document.querySelector('.auth-mock-btn').click()")
  await delay(1500)
  const results = []
  for (const { width, theme } of process.argv.includes('--touch-only') ? [] : [{ width:375, theme:'light' }, { width:820, theme:'light' }, { width:1440, theme:'light' }, { width:820, theme:'dark' }]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    for (const route of ['/clients', '/inventory', '/rentals']) {
      await navigate(route)
      await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(theme)}`)
      const entityType = route === '/clients' ? 'client' : route === '/inventory' ? 'equipment' : 'rental'
      let found = false
      for (let attempt = 0; attempt < 80 && !found; attempt++) {
      found = await evaluate(`(() => {
        const trigger = [...document.querySelectorAll('[data-intel-row][data-intel-entity-type="${entityType}"]')].find(el => el.getClientRects().length && el.getBoundingClientRect().width > 0);
        if (!trigger) return false;
        trigger.scrollIntoView({block:'center'}); trigger.focus();
        trigger.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true}));
        return true;
      })()`)
      if (!found) await delay(200)
      }
      if (!found) {
        console.log(await evaluate("({location:location.href, text:document.body.innerText.slice(0,1200),triggers:[...document.querySelectorAll('[data-intel-row]')].slice(0,5).map(e=>e.outerHTML.slice(0,300))})"))
        throw new Error(`No intel trigger on ${route}`)
      }
      await delay(1200)
      for (let attempt = 0; attempt < 40; attempt++) {
        if (await evaluate("!!document.querySelector('[data-intel-overlay] [role=tab]')")) break
        await delay(100)
      }
      const topShot = await command('Page.captureScreenshot', { format:'png' })
      const suffix = theme === 'dark' ? '-dark' : ''
      fs.writeFileSync(path.join(out, `${route.slice(1)}-${width}${suffix}-summary.png`), Buffer.from(topShot.data, 'base64'))
      const state = await evaluate(`(() => {
        const card = document.querySelector('[data-intel-overlay]');
        if (!card) return { error: 'No card opened' };
        const r = card.getBoundingClientRect();
        const body = card.querySelector('.intel-card-body');
        if (body) body.scrollTop = body.scrollHeight;
        const close = card.querySelector('[aria-label="Close Intel"]')?.getBoundingClientRect();
        const action = card.querySelector('.intel-card-action')?.getBoundingClientRect();
        const title = card.querySelector('.intel-card-heading strong')?.textContent;
        const more = card.querySelector('[aria-label="More sections"]');
        const list = card.querySelector('[role="tablist"]');
        const initialScroll = list?.scrollLeft ?? 0;
        more?.click();
        return { title: card.getAttribute('aria-label'), entityType:card.dataset.intelEntityType, titleOccurrences:title ? card.textContent.split(title).length - 1 : 0,
          overflowCue:!!more, overflowScrollWorks:!more || list.scrollLeft>initialScroll,
          primaryAction:card.querySelector('.intel-card-action')?.textContent,
          secondaryAction:card.querySelector('.intel-card-actions .intel-secondary-action')?.textContent,
          x:r.x, y:r.y, width:r.width, height:r.height,
          withinViewport:r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight,
          closeVisible: !!close && close.top>=r.top && close.bottom<=r.bottom,
          actionVisible: !action || action.top>=r.top && action.bottom<=r.bottom,
          tabs:card.querySelectorAll('[role="tab"]').length };
      })()`)
      results.push({ route, viewportWidth: width, theme, ...state })
      const shot = await command('Page.captureScreenshot', { format: 'png' })
      fs.writeFileSync(path.join(out, `${route.slice(1)}-${width}${suffix}.png`), Buffer.from(shot.data, 'base64'))
      await evaluate("document.querySelector('[aria-label=\"Close Intel\"]')?.click()")
      if (state.entityType !== entityType || !state.withinViewport || !state.closeVisible || !state.actionVisible || !state.overflowScrollWorks || state.titleOccurrences !== 1 || state.tabs !== 5) throw new Error(JSON.stringify(results.at(-1)))
    }
  }
  await command('Emulation.setDeviceMetricsOverride', { width:375, height:900, deviceScaleFactor:1, mobile:true })
  await command('Emulation.setTouchEmulationEnabled', { enabled:true })
  await navigate('/clients')
  await evaluate(`(() => {
    const trigger=[...document.querySelectorAll('[data-intel-row]')].find(el=>el.getClientRects().length && el.getBoundingClientRect().width>0);
    trigger.scrollIntoView({block:'center'});
    trigger.dispatchEvent(new Event('touchstart',{bubbles:true}));
  })()`)
  await delay(1600)
  const touch = await evaluate(`(() => { const dialog=document.querySelector('[role="dialog"]'); const action=dialog?.querySelector('.intel-card-action'); return { opened:!!dialog, summary:!!dialog?.querySelector('[aria-label="Client summary"]'), primary:action?.textContent, secondary:dialog?.querySelector('.intel-card-actions .intel-secondary-action')?.textContent, actionsFullWidth:!!action && action.getBoundingClientRect().width >= dialog.getBoundingClientRect().width - 64 } })()`)
  if (!touch.opened || !touch.summary || !touch.actionsFullWidth || touch.primary!=='Open client' || touch.secondary!=='New booking') throw new Error(JSON.stringify(touch))
  const touchShot=await command('Page.captureScreenshot',{format:'png'})
  fs.writeFileSync(path.join(out,'clients-375-touch.png'),Buffer.from(touchShot.data,'base64'))
  fs.writeFileSync(path.join(out,'touch.json'),JSON.stringify(touch,null,2))
  if (process.argv.includes('--offline-notes')) {
    await evaluate("[...document.querySelectorAll('[role=dialog] [role=tab]')].find(tab=>tab.textContent.startsWith('Notes')).click()")
    for (let attempt=0; attempt<50; attempt++) {
      if (await evaluate("!!document.querySelector('[role=dialog] textarea')")) break
      await delay(100)
    }
    if (!await evaluate("!!document.querySelector('[role=dialog] textarea')")) throw new Error('Note composer unavailable')
    await evaluate("document.querySelector('[role=dialog] textarea').focus()")
    await command('Input.insertText',{text:'Unsaved local verification note'})
    await evaluate("Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});window.dispatchEvent(new Event('offline'))")
    await delay(300)
    const offline=await evaluate("({retained:document.querySelector('[role=dialog] textarea')?.value==='Unsaved local verification note',notice:[...document.querySelectorAll('[role=dialog] [role=status]')].some(el=>el.textContent.includes('Showing last loaded details'))})")
    if (!offline.retained || !offline.notice) throw new Error(JSON.stringify(offline))
    const offlineShot=await command('Page.captureScreenshot',{format:'png'})
    fs.writeFileSync(path.join(out,'clients-375-offline-note.png'),Buffer.from(offlineShot.data,'base64'))
    await evaluate("delete navigator.onLine;window.dispatchEvent(new Event('online'))")
    await delay(800)
    const reconnected=await evaluate("document.querySelector('[role=dialog] textarea')?.value==='Unsaved local verification note'")
    if (!reconnected) throw new Error('Reconnect discarded the unsaved note')
    fs.writeFileSync(path.join(out,'offline-notes.json'),JSON.stringify({...offline,reconnected},null,2))
  }
  if (results.length) fs.writeFileSync(path.join(out, 'measurements.json'), JSON.stringify(results, null, 2))
  console.log(JSON.stringify(results, null, 2))
} finally { socket?.close(); chrome.kill() }
