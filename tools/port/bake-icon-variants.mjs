// Bakes keycap icon variants (normal cream, teal pressed, orange finish, shake orange) and colored line icons into one atlas.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execSync } from 'node:child_process'

const gameDir = path.resolve('3ef8788839c8594e56fe6dea11bb1290ec9f360804a042f2a441e3125d6f50d2/game')
const outDir = path.resolve('research-cache/baked')
fs.mkdirSync(outDir, { recursive: true })
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  if (rel === '/') rel = '/index.html'
  const f = path.join(gameDir, rel)
  if (!f.startsWith(gameDir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' })
  fs.createReadStream(f).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const port = server.address().port
const profile = path.join(outDir, 'chrome-iconv-' + process.pid)
fs.rmSync(profile, { recursive: true, force: true })
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const proc = spawn(chromePath, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--remote-debugging-port=0', '--window-size=1200,900', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })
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
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result.value }
  await send('Page.enable'); await send('Runtime.enable')
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` })
  for (let i = 0; i < 150; i++) { try { if (await ev(`!!document.getElementById('loading')?.hidden`)) break } catch {} await new Promise((r) => setTimeout(r, 100)) }

  const result = await ev(`(async () => {
    const TA = await import('./tool-art.js');
    const I = await import('./icons.js');
    const arts = ['gravity', 'speed', 'replay', 'locate', 'shake', 'mega', 'upgrade', 'giant', 'finish', 'test', 'wind', 'mystery', 'undo', 'restart', 'overview', 'follow', 'view'];
    function keySvg(art, state) {
      const btn = document.createElement('button');
      btn.className = 'gameKey' + (art === 'finish' && state === 'orange' ? ' is-finish' : '');
      btn.id = state === 'orange' ? 'finish' : 'tmp-iv-' + art;
      if (state === 'pressed') btn.setAttribute('aria-pressed', 'true');
      btn.innerHTML = TA.keyFace(art);
      document.body.appendChild(btn);
      // Force CSS var rules by temporarily wrapping in #finish for orange state
      let holder = btn;
      if (state === 'orange') {
        const foot = document.createElement('footer'); document.body.appendChild(foot); foot.appendChild(btn);
      }
      const cs = getComputedStyle(btn);
      const vars = ['--foot','--side','--rim','--cap','--shade'];
      let svg = TA.keyFace(art).slice(TA.keyFace(art).indexOf('<svg'), TA.keyFace(art).lastIndexOf('</svg>') + 6);
      if (!svg.includes('xmlns=')) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      for (const v of vars) {
        let val = cs.getPropertyValue(v).trim();
        if (!val) val = '#fff';
        svg = svg.split('var(' + v + ')').join(val);
      }
      holder.parentNode && holder.parentNode.tagName === 'FOOTER' ? holder.parentNode.remove() : btn.remove();
      return { svg, w: 176, h: 160 };
    }
    const cells = new Map();
    for (const a of arts) {
      for (const st of ['normal', 'pressed', 'orange', 'disabled']) {
        const r = keySvg(a, st === 'disabled' ? 'normal' : st);
        if (st === 'orange' && !(a === 'shake' || a === 'finish' || a === 'test')) continue;
        if (st === 'disabled') r.desaturate = true;
        cells.set('key:' + a + ':' + st, r);
      }
    }
    function lineIcon(name, color) {
      const html = I.icon(name);
      let svg = html.slice(html.indexOf('<svg'), html.lastIndexOf('</svg>') + 6);
      if (!svg.includes('xmlns=')) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      svg = svg.replace('<svg', '<svg style="color:' + color + '"');
      return { svg, w: 64, h: 64 };
    }
    cells.set('line:pause-cream', lineIcon('pause', '#fff4cf'));
    cells.set('line:close-cream', lineIcon('close', '#fff9e2'));
    cells.set('line:down-brown', lineIcon('down', '#88481f'));
    cells.set('line:check-brown', lineIcon('check', '#704515'));

    const items = [...cells.entries()].map(([tag, v]) => ({ tag, ...v })).sort((a, b) => b.h - a.h || b.w - a.w);
    const W = 1536, pad = 4; let x = pad, y = pad, rowH = 0, maxY = 1;
    const place = {};
    for (const it of items) {
      if (x + it.w + pad > W) { x = pad; y += rowH + pad; rowH = 0; }
      place[it.tag] = { x, y, w: it.w, h: it.h };
      x += it.w + pad; rowH = Math.max(rowH, it.h); maxY = Math.max(maxY, y + it.h);
    }
    const H = Math.ceil((maxY + pad) / 32) * 32;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    await Promise.all(items.map((it) => new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => { const p = place[it.tag]; ctx.save(); if (it.desaturate) ctx.filter = 'saturate(0.18) opacity(0.72)'; ctx.drawImage(img, p.x, p.y, p.w, p.h); ctx.restore(); res(); };
      img.onerror = () => rej(new Error('load fail ' + it.tag));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(it.svg);
    })));
    return { dataUrl: c.toDataURL('image/png'), w: W, h: H, cells: place, desaturate: items.filter((i) => i.desaturate).map((i) => i.tag) };
  })()`)
  const f = path.join(outDir, 'icon-variants.png')
  fs.writeFileSync(f, Buffer.from(result.dataUrl.split(',')[1], 'base64'))
  fs.writeFileSync(path.join(outDir, 'icon-variants.json'), JSON.stringify({ w: result.w, h: result.h, cells: result.cells }, null, 2), 'utf8')
  fs.writeFileSync(path.join(outDir, 'icon-variants-desat.json'), JSON.stringify(result.desaturate), 'utf8')
  console.log('baked icon-variants.png', result.w, result.h, 'cells', Object.keys(result.cells).length)
} finally {
  try { if (ws) ws.close() } catch {}
  try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }) } catch {}
  server.close()
  try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
}
