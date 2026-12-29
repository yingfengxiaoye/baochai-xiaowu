// Captures real mobile-portrait reference screenshots & DOM state of the untouched original game (sandbox mode).
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execSync } from 'node:child_process'

const gameDir = path.resolve('3ef8788839c8594e56fe6dea11bb1290ec9f360804a042f2a441e3125d6f50d2/game')
const outDir = path.resolve('qa-reports/ref-mobile')
fs.mkdirSync(outDir, { recursive: true })

const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css', '.json':'application/json', '.webp':'image/webp', '.png':'image/png', '.mp3':'audio/mpeg', '.wav':'audio/wav', '.woff2':'font/woff2' }
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost')
  let rel = decodeURIComponent(u.pathname)
  if (rel === '/') rel = '/index.html'
  const f = path.join(gameDir, rel)
  if (!f.startsWith(gameDir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' })
  fs.createReadStream(f).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const port = server.address().port

const profile = path.join(outDir, 'chrome-prof-' + process.pid)
fs.rmSync(profile, { recursive: true, force: true })
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const proc = spawn(chromePath, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=0', '--window-size=390,844', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })

let ws
try {
  const pf = path.join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 100 && !fs.existsSync(pf); i++) await new Promise((r) => setTimeout(r, 100))
  const dp = Number(fs.readFileSync(pf, 'utf8').split('\n')[0])
  const targets = await (await fetch(`http://127.0.0.1:${dp}/json/list`)).json()
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  let id = 0; const pending = new Map(), errors = []
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data)
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(m.error) : p.res(m.result) }
    if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 200))
  }
  const send = (method, params = {}) => new Promise((res, rej) => { const mid = ++id; pending.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method, params })) })
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300)); return r.result.value }
  const shot = async (name) => { const s = await send('Page.captureScreenshot', { format: 'png' }); const f = path.join(outDir, name); fs.writeFileSync(f, Buffer.from(s.data, 'base64')); return f }
  const clickEl = async (expr) => {
    const r = await ev(`(() => { const el = ${expr}; if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x + b.width/2, y: b.y + b.height/2, w: b.width, h: b.height, text: el.innerText || el.title || el.getAttribute('aria-label') } })()`)
    if (!r) throw new Error('Element not found for ' + expr)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 })
    return r
  }

  await send('Page.enable'); await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` })
  for (let i = 0; i < 200; i++) {
    try { if (await ev(`!!document.getElementById('loading')?.hidden`)) break } catch {}
    await new Promise((r) => setTimeout(r, 100))
  }
  await new Promise((r) => setTimeout(r, 1500))
  await shot('00-home-mobile.png')

  await clickEl(`document.querySelector('nav button[data-site="4"]')`)
  await new Promise((r) => setTimeout(r, 300))
  await clickEl(`document.getElementById('start')`)
  await new Promise((r) => setTimeout(r, 400))
  await shot('01-sandbox-intro.png')
  await clickEl(`document.getElementById('confirmIntro')`)
  await new Promise((r) => setTimeout(r, 2500))
  await shot('02-sandbox-overview.png')

  const buttons0 = await ev(`Array.from(document.querySelectorAll('button')).filter(b=>b.offsetParent !== null).map(b=>({id:b.id, text:(b.innerText||'').trim(), title:b.title||b.getAttribute('aria-label')||'', cls:b.className, rect:(()=>{const r=b.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)}})()}))`)

  await clickEl(`document.getElementById('follow')`)
  await new Promise((r) => setTimeout(r, 1500))
  await shot('03-sandbox-walk.png')
  await clickEl(`document.getElementById('overview')`)
  await new Promise((r) => setTimeout(r, 1000))

  // Try opening sandbox tools/settings modal (help or level selector or special lab controls)
  const labControls = await ev(`Array.from(document.querySelectorAll('body *')).filter(el => el.children.length===0 && /重力|速度|震一下|大锤|慢放|找目标|自由实验/.test(el.textContent||'')).map(el=>({tag:el.tagName, id:el.id, cls:el.className, text:el.textContent.trim()}))`)
  // Click a hammer target near center to capture strike burst
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 195, y: 420, button: 'left', clickCount: 1 })
  await new Promise((r) => setTimeout(r, 180))
  await shot('04-sandbox-strike-burst.png')
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 195, y: 420, button: 'left', clickCount: 1 })
  await new Promise((r) => setTimeout(r, 1200))
  await shot('05-sandbox-after-strike.png')

  const state = await ev(`({ screen: document.body.dataset.screen, phase: document.body.dataset.phase, score: document.getElementById('score')?.innerText, mission: document.getElementById('mission')?.innerText, prompt: document.getElementById('prompt')?.innerText })`)
  const report = { timestamp: new Date().toISOString(), viewport: '390x844 DPR2 mobile touch', buttonsOverview: buttons0, labControls, state, errors, screenshotsDir: outDir }
  fs.writeFileSync(path.join(outDir, 'reference-state.json'), JSON.stringify(report, null, 2), 'utf8')
  console.log(JSON.stringify({ screenshots: fs.readdirSync(outDir).filter((f) => f.endsWith('.png')), state, errorsCount: errors.length }, null, 2))
} finally {
  try { if (ws) ws.close() } catch {}
  try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }) } catch {}
  server.close()
  try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
}
