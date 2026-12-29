// Bakes original ignition switch background and sandbox intro emblem to self-contained transparent PNGs.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execSync } from 'node:child_process'

const gameDir = path.resolve('3ef8788839c8594e56fe6dea11bb1290ec9f360804a042f2a441e3125d6f50d2/game')
const outDir = path.resolve('research-cache/baked')
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css' }
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  if (rel === '/') rel = '/index.html'
  const f = path.join(gameDir, rel)
  if (!f.startsWith(gameDir) || !fs.existsSync(f)) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const profile = path.join(outDir, 'chrome-dlg2-' + process.pid)
fs.rmSync(profile, { recursive: true, force: true })
const proc = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })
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
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/index.html` })
  for (let i = 0; i < 150; i++) { try { if (await ev(`!!document.getElementById('loading')?.hidden`)) break } catch {} await new Promise((r) => setTimeout(r, 100)) }

  const out = await ev(`(async () => {
    const SVGNS = 'http://www.w3.org/2000/svg';
    function collectDefs() {
      const defs = document.createElementNS(SVGNS, 'defs');
      const seen = new Set();
      document.querySelectorAll('linearGradient, radialGradient, pattern, filter, marker, clipPath').forEach((el) => {
        const id = el.id;
        if (id && !seen.has(id)) { seen.add(id); defs.appendChild(el.cloneNode(true)); }
      });
      return defs;
    }
    function expandUses(root) {
      // Multiple passes to resolve nested <use> inside cloned subtrees
      for (let pass = 0; pass < 8; pass++) {
        const uses = [...root.querySelectorAll('use')];
        if (!uses.length) break;
        let replacedAny = false;
        for (const u of uses) {
          if (!u.parentNode) continue;
          const href = u.getAttribute('href') || u.getAttribute('xlink:href');
          const id = href && href.startsWith('#') ? href.slice(1) : null;
          const ref = id ? document.getElementById(id) : null;
          if (!ref) continue;
          const g = document.createElementNS(SVGNS, 'g');
          for (const a of u.attributes) {
            if (a.name === 'href' || a.name === 'xlink:href' || a.name === 'x' || a.name === 'y') continue;
            g.setAttribute(a.name, a.value);
          }
          const tx = Number(u.getAttribute('x') || 0), ty = Number(u.getAttribute('y') || 0);
          if (tx || ty) g.setAttribute('transform', ((u.getAttribute('transform') || '') + ' translate(' + tx + ' ' + ty + ')').trim());
          const clone = ref.cloneNode(true);
          clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
          clone.removeAttribute('id');
          // Copy computed fill/stroke on the referenced symbol/group children only when use overrides
          g.appendChild(clone);
          u.parentNode.replaceChild(g, u);
          replacedAny = true;
        }
        if (!replacedAny) break;
      }
    }
    async function raster(svgEl, w, h) {
      const s = svgEl.outerHTML;
      const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('img err')); img.src = url; });
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      return { url: c.toDataURL('image/png'), nonEmpty: true };
    }

    const sw = document.querySelector('#confirmIntro svg').cloneNode(true);
    sw.setAttribute('xmlns', SVGNS);
    sw.removeAttribute('width'); sw.removeAttribute('height');
    sw.insertBefore(collectDefs(), sw.firstChild);
    expandUses(sw);
    const vb1 = (sw.getAttribute('viewBox') || '0 0 450 100').split(/\\s+/).map(Number);
    const switchUrl = (await raster(sw, 900, Math.round(900 * vb1[3] / vb1[2]))).url;

    const modeG = document.getElementById('modeArt2');
    const em = document.createElementNS(SVGNS, 'svg');
    em.setAttribute('xmlns', SVGNS);
    em.setAttribute('viewBox', '0 -12 132 102');
    em.appendChild(collectDefs());
    const pv = document.getElementById('pavement');
    if (pv) em.appendChild(pv.cloneNode(true));
    if (modeG) em.appendChild(modeG.cloneNode(true));
    expandUses(em);
    const emUrl = (await raster(em, 528, 408)).url;
    return { switchUrl, emUrl, remainingUses: sw.querySelectorAll('use').length };
  })()`)
  console.log('bake meta remainingUses=', out.remainingUses)
  fs.writeFileSync(path.join(outDir, 'switch-bg.png'), Buffer.from(out.switchUrl.split(',')[1], 'base64'))
  fs.writeFileSync(path.join(outDir, 'intro-emblem.png'), Buffer.from(out.emUrl.split(',')[1], 'base64'))
} finally {
  try { if (ws) ws.close() } catch {}
  try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }) } catch {}
  server.close()
  try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
}
