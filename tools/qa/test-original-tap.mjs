// Tests how untouched original handles quick mouse click vs delayed release on sandbox items.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execSync } from 'node:child_process'

const gameDir = path.resolve('3ef8788839c8594e56fe6dea11bb1290ec9f360804a042f2a441e3125d6f50d2/game')
const outDir = path.resolve('qa-reports/ref-mobile')
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp', '.woff2': 'font/woff2' }
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  if (rel === '/') rel = '/index.html'
  const f = path.join(gameDir, rel)
  if (!f.startsWith(gameDir) || !fs.existsSync(f)) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const profile = path.join(outDir, 'chrome-tap-' + process.pid)
fs.rmSync(profile, { recursive: true, force: true })
const proc = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--no-sandbox', '--ignore-gpu-blocklist', '--remote-debugging-port=0', '--window-size=390,844', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })
let ws
try {
  const pf = path.join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 100 && !fs.existsSync(pf); i++) await new Promise((r) => setTimeout(r, 100))
  const dp = Number(fs.readFileSync(pf, 'utf8').split('\n')[0])
  const targets = await (await fetch(`http://127.0.0.1:${dp}/json/list`)).json()
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  let id = 0; const pending = new Map()
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(m.error) : p.res(m.result) } }
  const send = (method, params = {}) => new Promise((res, rej) => { const mid = ++id; pending.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method, params })) })
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value }
  await send('Page.enable'); await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/index.html#sandbox` })
  for (let i = 0; i < 200; i++) { try { if (await ev(`!!document.getElementById('loading')?.hidden`)) break } catch {} await new Promise((r) => setTimeout(r, 100)) }
  // Confirm via #start flow
  await ev(`document.getElementById('start').click(); document.getElementById('confirmIntro').click()`)
  await new Promise((r) => setTimeout(r, 1500))

  async function trial(label, x, y, holdMs, useTouch) {
    if (useTouch) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] })
      await new Promise((r) => setTimeout(r, holdMs))
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } else {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
      await new Promise((r) => setTimeout(r, holdMs))
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
    }
    const samples = []
    for (let k = 0; k < 10; k++) {
      await new Promise((r) => setTimeout(r, 200))
      samples.push(await ev(`({ screen: document.body.dataset.screen, phase: document.body.dataset.phase, score: document.getElementById('score').innerText.replace(/\\n/g,' '), promptHidden: document.getElementById('prompt').hidden, prompt: document.getElementById('prompt').innerText.replace(/\\n/g,' '), plus: document.getElementById('plus').innerText })`))
    }
    console.log(label, JSON.stringify(samples.filter((s, i) => i === 0 || i === 2 || i === 5 || i === 9)))
  }

  for (const hold of [120, 180, 260, 360, 500, 750]) {
    await trial('touch ' + hold + 'ms @195,420', 195, 420, hold, true)
    await ev(`document.getElementById('restart').click()`)
    await new Promise((r) => setTimeout(r, 1200))
  }
} finally {
  try { if (ws) ws.close() } catch {}
  try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }) } catch {}
  server.close()
  try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
}
