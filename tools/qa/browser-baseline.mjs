// Headless Chrome CDP baseline for original game (zero npm dependencies, Node >= 22).
// Usage: node tools/qa/browser-baseline.mjs [game-dir] [--entry /index.html] [--renderer swiftshader|default] [--prefix name]
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execSync } from 'node:child_process'

const rawArgs = process.argv.slice(2)
const arg = (flag, def) => { const i = rawArgs.indexOf(flag); return i >= 0 ? rawArgs[i + 1] : def }
const flagNames = new Set(['--entry', '--renderer', '--prefix'])
const positional = rawArgs.filter((a, i) => !a.startsWith('--') && !flagNames.has(rawArgs[i - 1]))
const gameDir = path.resolve(positional[0] || '3ef8788839c8594e56fe6dea11bb1290ec9f360804a042f2a441e3125d6f50d2/game')
const entryPath = arg('--entry', '/index.html')
const rendererMode = arg('--renderer', 'default')
const prefix = arg('--prefix', rendererMode === 'swiftshader' ? 'baseline-swiftshader' : 'baseline-gpu')
const outDir = path.resolve('qa-reports')
fs.mkdirSync(outDir, { recursive: true })

const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css', '.json':'application/json', '.webp':'image/webp', '.png':'image/png', '.mp3':'audio/mpeg', '.wav':'audio/wav', '.woff2':'font/woff2', '.svg':'image/svg+xml' }
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost')
  let rel = decodeURIComponent(u.pathname)
  if (rel === '/') rel = '/index.html'
  const f = path.join(gameDir, rel)
  if (!f.startsWith(gameDir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('nf') }
  res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' })
  fs.createReadStream(f).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const httpPort = server.address().port

const profile = path.join(outDir, 'chrome-prof-' + process.pid)
fs.rmSync(profile, { recursive: true, force: true })
const chromeCandidates = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe') : '',
  process.env['ProgramFiles(x86)'] ? path.join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe') : '',
].filter(Boolean)
const chromePath = chromeCandidates.find((p) => fs.existsSync(p))
if (!chromePath) throw new Error('No Chrome/Edge binary found')
const gpuArgs = rendererMode === 'swiftshader'
  ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : ['--ignore-gpu-blocklist', '--enable-gpu-rasterization']
const proc = spawn(chromePath, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', ...gpuArgs, '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=0', '--window-size=1280,800', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })

let ws
try {
  const portFile = path.join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await new Promise((r) => setTimeout(r, 100))
  const dbgPort = Number(fs.readFileSync(portFile, 'utf8').split('\n')[0])
  const targets = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json()
  const page = targets.find((t) => t.type === 'page')
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  let id = 0
  const pending = new Map(), errors = []
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.rej(msg.error) : p.res(msg.result) }
    if (msg.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION: ' + JSON.stringify(msg.params.exceptionDetails).slice(0, 400))
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push('CONSOLE.ERROR: ' + msg.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300))
  }
  const send = (method, params = {}) => new Promise((res, rej) => { const mid = ++id; pending.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method, params })) })
  const evalJs = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value }
  await send('Page.enable'); await send('Runtime.enable')

  const tNav = Date.now()
  await send('Page.navigate', { url: `http://127.0.0.1:${httpPort}${entryPath}` })
  let readyWallMs = 0, readyPerfMs = 0
  for (let i = 0; i < 300; i++) {
    try { const st = await evalJs(`(() => { const l=document.getElementById('loading'); return l && l.hidden ? performance.now() : 0 })()`); if (st) { readyWallMs = Date.now() - tNav; readyPerfMs = Math.round(st); break } } catch {}
    await new Promise((r) => setTimeout(r, 100))
  }
  await new Promise((r) => setTimeout(r, 1200))
  const glInfo = await evalJs(`(() => { const c=document.createElement('canvas'); const gl=c.getContext('webgl2')||c.getContext('webgl'); if(!gl) return 'no-webgl'; const ext=gl.getExtension('WEBGL_debug_renderer_info'); return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) })()`)
  const resources = await evalJs(`(() => { const rs=performance.getEntriesByType('resource'); return {count:rs.length, totalTransferKB:Math.round(rs.reduce((s,r)=>s+(r.transferSize||0),0)/1024), maxDurMs:Math.round(Math.max(0,...rs.map(r=>r.duration))), slowest:rs.sort((a,b)=>b.duration-a.duration).slice(0,5).map(r=>({name:r.name.split('/').pop(),ms:Math.round(r.duration),kb:Math.round((r.transferSize||0)/1024)}))} })()`)
  const shot1 = await send('Page.captureScreenshot', { format: 'png' })
  const homeShot = path.join(outDir, `${prefix}-home.png`)
  fs.writeFileSync(homeShot, Buffer.from(shot1.data, 'base64'))

  const readyStateCheck = await evalJs(`({ href: location.href, title: document.title, hasStart: !!document.getElementById('start'), bodyText: (document.body && document.body.innerText || '').slice(0, 200) })`)
  if (!readyStateCheck.hasStart) throw new Error('Page did not reach game DOM: ' + JSON.stringify(readyStateCheck) + ' errors=' + JSON.stringify(errors.slice(0, 3)))
  await evalJs(`document.getElementById('start').click()`)
  await new Promise((r) => setTimeout(r, 300))
  const introOpen = await evalJs(`document.getElementById('intro').open`)
  if (introOpen) await evalJs(`document.getElementById('confirmIntro').click()`)
  await new Promise((r) => setTimeout(r, 1000))
  const screenAfterStart = await evalJs(`document.body.dataset.screen`)

  // Automated grid taps (multiple taps until state leaves idle) to exercise real input, scoring and collapse.
  let hitAt = null
  outer: for (let y = 220; y <= 600; y += 30) {
    for (let x = 380; x <= 900; x += 30) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
      await new Promise((r) => setTimeout(r, 35))
      const ph = await evalJs(`({phase: document.body.dataset.phase, score: document.getElementById('score').innerText})`)
      if (ph.phase && ph.phase !== 'idle') { hitAt = { x, y, ...ph }; break outer }
    }
  }
  await new Promise((r) => setTimeout(r, 3500))
  const playState = await evalJs(`({screen:document.body.dataset.screen, phase:document.body.dataset.phase, score:document.getElementById('score').innerText, goals:document.getElementById('goals').innerText})`)
  const fps = await evalJs(`new Promise(res => { let n=0; const t0=performance.now(); function f(){ n++; if(performance.now()-t0<2000) requestAnimationFrame(f); else res(Math.round(n*1000/(performance.now()-t0))); } requestAnimationFrame(f); })`)
  const shot2 = await send('Page.captureScreenshot', { format: 'png' })
  const playShot = path.join(outDir, `${prefix}-play.png`)
  fs.writeFileSync(playShot, Buffer.from(shot2.data, 'base64'))

  const report = { timestamp: new Date().toISOString(), entryPath, rendererMode, glRenderer: glInfo, readyWallMs, readyPerfMs, resources, introOpen, screenAfterStart, hitAt, playState, measuredFps: fps, screenshots: [homeShot, playShot], errors: errors.slice(0, 10), errorCount: errors.length }
  fs.writeFileSync(path.join(outDir, `${prefix}.json`), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
} finally {
  try { if (ws) ws.close() } catch {}
  try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }) } catch {}
  server.close()
  try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
}
