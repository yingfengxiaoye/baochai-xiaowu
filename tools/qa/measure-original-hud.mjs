import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execSync } from 'node:child_process'

const gameDir = path.resolve('3ef8788839c8594e56fe6dea11bb1290ec9f360804a042f2a441e3125d6f50d2/game')
const outDir = path.resolve('qa-reports/ref-mobile')
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' }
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
const profile = path.join(outDir, 'chrome-hud-' + process.pid)
fs.rmSync(profile, { recursive: true, force: true })
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const proc = spawn(chromePath, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist', '--remote-debugging-port=0', '--window-size=390,844', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })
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
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300)); return r.result.value }
  const clickEl = async (sel) => {
    const r = await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x + b.width/2, y: b.y + b.height/2 } })()`)
    if (!r) return null
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 })
  }
  await send('Page.enable'); await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` })
  for (let i = 0; i < 200; i++) { try { if (await ev(`!!document.getElementById('loading')?.hidden`)) break } catch {} await new Promise((r) => setTimeout(r, 100)) }
  await clickEl('nav button[data-site="4"]')
  await new Promise((r) => setTimeout(r, 200))
  await clickEl('#start')
  await new Promise((r) => setTimeout(r, 250))
  const introMetrics = await ev(`(() => { const out={}; for (const s of ['#intro','#intro .canopy','#intro h2','#introTitle','#introGoal','#introTip','#confirmIntro']) { const el=document.querySelector(s); const r=el.getBoundingClientRect(), cs=getComputedStyle(el); out[s]={x:+r.x.toFixed(1),y:+r.y.toFixed(1),w:+r.width.toFixed(1),h:+r.height.toFixed(1),fs:cs.fontSize,color:cs.color,bg:cs.backgroundImage.slice(0,80),br:cs.borderRadius}; } return out })()`)
  await clickEl('#confirmIntro')
  await new Promise((r) => setTimeout(r, 2000))
  const measure = `(() => {
    const sels = ['#mission','#level','#level .place','#tag','#title','#level i:last-child','#goals','#goals button','#combo','#combo .powerCells','#combo strong','#combo b','#combo span','#stability','#points','#score','#score .tally','#score small','#pause','#cameraBar','#overview','#follow','footer','footer .actions','#undo','#restart','#view','#finish','#mega','#prompt','#plus'];
    const out = { bodyClass: document.body.className, screen: document.body.dataset.screen, missionHtml: document.getElementById('mission').innerHTML.slice(0,4000), scoreHtml: document.getElementById('score').innerHTML, comboHtml: document.getElementById('combo').innerHTML, comboOuter: document.getElementById('combo').outerHTML };
    for (const s of sels) {
      const els = document.querySelectorAll(s);
      out[s] = Array.from(els).slice(0,4).map(el => { const r=el.getBoundingClientRect(), cs=getComputedStyle(el); return { x:+r.x.toFixed(1), y:+r.y.toFixed(1), w:+r.width.toFixed(1), h:+r.height.toFixed(1), hidden: el.hidden || cs.display==='none' || cs.visibility==='hidden', display: cs.display, fs: cs.fontSize, fw: cs.fontWeight, color: cs.color, bg: cs.backgroundColor, radius: cs.borderRadius, pad: cs.padding, gap: cs.gap, margin: cs.margin, text: (el.innerText||'').trim().slice(0,50) } });
    }
    return out;
  })()`
  const beforeHit = await ev(measure)
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 195, y: 420, button: 'left', clickCount: 1 })
  await new Promise((r) => setTimeout(r, 180))
  const duringStrike = await ev(measure)
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 195, y: 420, button: 'left', clickCount: 1 })
  await new Promise((r) => setTimeout(r, 1500))
  const afterStrike = await ev(measure)
  fs.writeFileSync(path.join(outDir, 'hud-rects.json'), JSON.stringify({ introMetrics, beforeHit, duringStrike, afterStrike }, null, 2), 'utf8')
  console.log('saved hud-rects.json; mission buttons:', JSON.stringify(beforeHit['#goals'], null, 0))
  console.log('key rects before:', JSON.stringify(Object.fromEntries(['#mission','#level','#goals','#combo','#points','#score .tally','#score small','#pause','#cameraBar','#overview','#follow','#undo','#restart','#view','#finish'].map(k=>[k,beforeHit[k]]))))
} finally {
  try { if (ws) ws.close() } catch {}
  try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }) } catch {}
  server.close()
  try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
}
