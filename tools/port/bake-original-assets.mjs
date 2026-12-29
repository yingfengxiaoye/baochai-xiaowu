// Offline baking of exact original textures and icon atlases + virtual DOM template.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execSync } from 'node:child_process'

const gameDir = path.resolve('3ef8788839c8594e56fe6dea11bb1290ec9f360804a042f2a441e3125d6f50d2/game')
const outDir = path.resolve('research-cache/baked')
fs.mkdirSync(outDir, { recursive: true })

const artOrig = fs.readFileSync(path.join(gameDir, 'art.js'), 'utf8')
function patchArt(src) {
  const s1 = src.replace('function texture(w, h, draw) {', 'function texture(w, h, draw, tag) {\n  if (!tag && w === 128 && h === 128) tag = "shade";')
  if (s1 === src) throw new Error('art texture signature pattern mismatch')
  const s3 = s1.replace('  const tex = new T.CanvasTexture(c)', '  if (tag && typeof window !== "undefined") window.__texPack.set(tag, { w, h, canvas: c });\n  const tex = new T.CanvasTexture(c)')
  if (s3 === s1) throw new Error('art CanvasTexture line mismatch')
  const oldLabel = '      ctx.fillText(text, W / 2, H * 0.56, W - 16)\n    })'
  const s4 = s3.replace(oldLabel, "      ctx.fillText(text, W / 2, H * 0.56, W - 16)\n    }, 'label:' + key)")
  if (s4 === s3) throw new Error('label call pattern mismatch')
  const oldFrac = "    ctx.fill()\n  })\n  const material = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })"
  const s5 = s4.replace(oldFrac, "    ctx.fill()\n  }, 'fracture:' + kind + ':' + count)\n  const material = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })")
  if (s5 === s4) throw new Error('fracture call pattern mismatch')
  return 'window.__texPack = new Map();\n' + s5
}
const artPatched = patchArt(artOrig)
const iconsPatched = fs.readFileSync(path.join(gameDir, 'icons.js'), 'utf8') + '\nexport const __names = () => [...new Set([...Object.keys(pieces), ...Object.keys(swatches), ...Object.keys(paths)])];\n'

const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css', '.json':'application/json', '.webp':'image/webp', '.png':'image/png', '.mp3':'audio/mpeg', '.wav':'audio/wav', '.woff2':'font/woff2' }
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost')
  if (u.pathname === '/art.js') { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }); return res.end(artPatched) }
  if (u.pathname === '/icons.js') { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }); return res.end(iconsPatched) }
  let rel = decodeURIComponent(u.pathname)
  if (rel === '/') rel = '/index.html'
  const f = path.join(gameDir, rel)
  if (!f.startsWith(gameDir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' })
  fs.createReadStream(f).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const port = server.address().port

const profile = path.join(outDir, 'prof-' + process.pid)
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
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data)
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(m.error) : p.res(m.result) }
  }
  const send = (method, params = {}) => new Promise((res, rej) => { const mid = ++id; pending.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method, params })) })
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error('PAGE EVAL ERROR: ' + JSON.stringify(r.exceptionDetails).slice(0, 1500))
    return r.result.value
  }

  await send('Page.enable'); await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` })
  for (let i = 0; i < 300; i++) {
    try { if (await ev(`!!document.getElementById('loading')?.hidden`)) break } catch {}
    await new Promise((r) => setTimeout(r, 100))
  }
  await new Promise((r) => setTimeout(r, 1200))

  // DOM template from real DOMParser
  const htmlText = fs.readFileSync(path.join(gameDir, 'index.html'), 'utf8')
  const domTemplate = await ev(`(() => {
    const doc = new DOMParser().parseFromString(${JSON.stringify(htmlText)}, 'text/html');
    function ser(el) {
      if (el.nodeType === 3) { const t = el.textContent.replace(/\\s+/g, ' ').trim(); return t ? { text: t } : null; }
      if (el.nodeType !== 1) return null;
      const tag = el.tagName.toLowerCase();
      if (tag === 'script') return null;
      if (tag === 'svg') return { tag: 'div', attrs: {}, children: [] };
      const attrs = {};
      for (const a of el.attributes) attrs[a.name] = a.value;
      const kids = [];
      for (const c of el.childNodes) { const k = ser(c); if (k) kids.push(k); }
      return { tag, attrs, children: kids };
    }
    return Array.from(doc.body.childNodes).map(ser).filter(Boolean);
  })()`)
  fs.mkdirSync('card-project/src/game/port', { recursive: true })
  fs.writeFileSync('card-project/src/game/port/dom-template.json', JSON.stringify(domTemplate), 'utf8')

  const bake = await ev(`(async () => {
    const hashStr = (s) => { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); };
    const P = await import('/physics.js');
    await P.ready;
    const { stage } = await import('/stage.js');
    const I = await import('/icons.js');
    const TA = await import('/tool-art.js');

    const scratch = document.createElement('canvas');
    scratch.style.cssText = 'position:fixed;left:-2000px;top:0;width:390px;height:844px;';
    document.body.appendChild(scratch);
    const st = stage(scratch);
    for (let site = 0; site <= 9; site++) {
      const m = new P.Model(site, 1, false, site === 4 || site === 3);
      st.load(m);
      // Trigger setDamage for every representative kind & tile/non-tile across counts 1..5
      const samples = new Map();
      for (const p of m.parts) {
        const k = p.kind + (p.tile ? ':tile' : ':norm');
        if (!samples.has(k)) samples.set(k, p);
      }
      for (const sample of samples.values()) {
        const part = st.pieces[sample.id];
        if (!part) continue;
        for (let count = 1; count <= 5; count++) {
          const marks = Array.from({ length: count }, (_, k) => ({ side: sample.side || false, face: 1, offset: (k - 2) * 0.5 }));
          delete part.userData.marks;
          const { setDamage } = await import('/art.js');
          setDamage(part, sample, marks);
        }
      }
      st.draw(0.016, 0.1, { phase: 'idle', xray: false });
      m.free();
    }

    // Generic multi-page shelf packer (2048x2048 pages)
    const srcItems = [...window.__texPack.entries()].map(([tag, v]) => ({ tag, w: v.w, h: v.h, canvas: v.canvas }));
    srcItems.sort((a, b) => b.h - a.h || b.w - a.w);
    const pages = [];
    function newPage() {
      const c = document.createElement('canvas'); c.width = 2048; c.height = 2048;
      const p = { canvas: c, ctx: c.getContext('2d'), x: 4, y: 4, rowH: 0, maxY: 1, map: {} };
      pages.push(p); return p;
    }
    let cur = newPage();
    for (const it of srcItems) {
      if (cur.x + it.w + 4 > 2048) { cur.x = 4; cur.y += cur.rowH + 4; cur.rowH = 0; }
      if (cur.y + it.h + 4 > 2048) cur = newPage();
      cur.ctx.drawImage(it.canvas, cur.x, cur.y);
      cur.map[it.tag] = { x: cur.x, y: cur.y, w: it.w, h: it.h, page: pages.length - 1 };
      cur.x += it.w + 4; cur.rowH = Math.max(cur.rowH, it.h);
      cur.maxY = Math.max(cur.maxY, cur.y + it.h);
    }
    const texPages = pages.map((p) => {
      const h = Math.min(2048, Math.ceil((p.maxY + 4) / 32) * 32);
      const out = document.createElement('canvas'); out.width = 2048; out.height = h;
      out.getContext('2d').drawImage(p.canvas, 0, 0);
      return { dataUrl: out.toDataURL('image/png'), w: 2048, h };
    });

    // Icons
    const inlineSvgs = new Map();
    for (const n of I.__names()) {
      const html = I.icon(n);
      const svg = html.slice(html.indexOf('<svg'), html.lastIndexOf('</svg>') + 6);
      if (!svg.includes('undefined')) inlineSvgs.set('svg:' + hashStr(svg), { svg, w: 64, h: 64 });
    }
    for (const n of ['gravity', 'shake', 'wind', 'mystery', 'building']) {
      const svg = TA.toolSymbol(n);
      inlineSvgs.set('svg:' + hashStr(svg), { svg, w: 176, h: 128 });
    }
    const arts = ['gravity', 'speed', 'replay', 'locate', 'shake', 'mega', 'upgrade', 'giant', 'finish', 'test', 'wind', 'mystery', 'undo', 'restart', 'overview', 'follow', 'view'];
    const artRaw = new Map();
    for (const a of arts) {
      let btn;
      if (a === 'mega' || a === 'upgrade' || a === 'giant') {
        btn = document.getElementById('mega'); TA.paintKey(btn, a);
      } else {
        btn = document.createElement('button'); btn.id = a === 'gravity' || a === 'speed' ? a : 'tmp-btn';
        btn.className = 'gameKey'; document.body.appendChild(btn); TA.paintKey(btn, a);
      }
      artRaw.set(a, { raw: btn.querySelector('svg').outerHTML, btn });
      if (!btn.id.startsWith('mega')) btn.remove();
    }
    const fallbackBtn = document.createElement('button'); fallbackBtn.className = 'gameKey'; document.body.appendChild(fallbackBtn);
    function resolveVars(svg, refEl) {
      const cs = getComputedStyle((refEl && refEl.nodeType === 1) ? refEl : (document.getElementById('gravity') || fallbackBtn));
      const vars = ['--foot', '--side', '--rim', '--cap', '--shade', '--edge'];
      let out = svg;
      if (!out.includes('xmlns="http://www.w3.org/2000/svg"')) out = out.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      for (const v of vars) {
        let val = cs.getPropertyValue(v).trim();
        if (!val) val = v === '--foot' ? '#b8763a' : v === '--side' ? '#e8933a' : v === '--rim' ? '#fff0c2' : v === '--cap' ? '#f6c650' : '#000000';
        out = out.split('var(' + v + ')').join(val);
      }
      return out.replace('<svg', '<svg style="color:#0d7468"');
    }

    const iconCells = new Map();
    for (const [a, r] of artRaw.entries()) iconCells.set('art:' + a, { svg: resolveVars(r.raw, r.btn), w: 176, h: 160 });
    // Also map exact raw keyFace(a) template SVG strings (un-normalized) to the same art cell
    const extraHashToArt = {};
    for (const a of arts) {
      const kf = TA.keyFace(a);
      const rawSlice = kf.slice(kf.indexOf('<svg'), kf.lastIndexOf('</svg>') + 6);
      extraHashToArt[hashStr(rawSlice)] = a;
    }
    const iconBySvgHash = {};
    for (const [key, item] of inlineSvgs.entries()) {
      iconCells.set(key, { svg: resolveVars(item.svg, null), w: item.w, h: item.h });
      iconBySvgHash[key.slice(4)] = key;
    }

    const iItems = [...iconCells.entries()].map(([tag, v]) => ({ tag, w: v.w, h: v.h })).sort((a, b) => b.h - a.h || b.w - a.w);
    const icMax = 1024, iPad = 4;
    let ix = iPad, iy = iPad, iRow = 0, iMaxY = 1;
    const iPlace = new Map();
    for (const it of iItems) {
      if (ix + it.w + iPad > icMax) { ix = iPad; iy += iRow + iPad; iRow = 0; }
      if (iy + it.h + iPad > icMax) throw new Error('icon atlas overflow');
      iPlace.set(it.tag, { x: ix, y: iy, w: it.w, h: it.h });
      ix += it.w + iPad; iRow = Math.max(iRow, it.h); iMaxY = Math.max(iMaxY, iy + it.h);
    }
    const icH = Math.min(icMax, Math.ceil((iMaxY + iPad) / 32) * 32);
    const ic = document.createElement('canvas'); ic.width = icMax; ic.height = icH;
    const ictx = ic.getContext('2d');
    await Promise.all([...iconCells.entries()].map(([tag, v]) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => { const p = iPlace.get(tag); ictx.drawImage(img, p.x, p.y, p.w, p.h); resolve(); };
      img.onerror = () => reject(new Error('svg image failed for ' + tag));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(v.svg);
    })));
    const iconByArt = {};
    for (const a of Object.keys(iconByArt)) void a;
    for (const a of artRaw.keys()) iconByArt[a] = iPlace.get('art:' + a);
    for (const [h, key] of Object.entries(iconBySvgHash)) iconBySvgHash[h] = iPlace.get(key);
    for (const [h, a] of Object.entries(extraHashToArt)) iconBySvgHash[h] = iPlace.get('art:' + a);

    return {
      texPages,
      texEntries: Object.fromEntries(pages.flatMap((p, pi) => Object.entries(p.map).map(([tag, m]) => [tag, { ...m, page: pi }]))),
      iconAtlas: { dataUrl: ic.toDataURL('image/png'), w: ic.width, h: ic.height },
      iconByArt, iconBySvgHash,
      texTagCount: srcItems.length,
      tagsSample: srcItems.slice(0, 30).map((s) => s.tag),
    };
  })()`)

  const pageFiles = []
  bake.texPages.forEach((p, i) => {
    const name = `tex-atlas-${i}.png`
    fs.writeFileSync(path.join(outDir, name), Buffer.from(p.dataUrl.split(',')[1], 'base64'))
    pageFiles.push({ name, w: p.w, h: p.h })
  })
  fs.writeFileSync(path.join(outDir, 'icon-atlas.png'), Buffer.from(bake.iconAtlas.dataUrl.split(',')[1], 'base64'))
  const manifest = {
    texPages: pageFiles,
    texEntries: bake.texEntries,
    iconAtlas: { w: bake.iconAtlas.w, h: bake.iconAtlas.h },
    iconByArt: bake.iconByArt,
    iconBySvgHash: bake.iconBySvgHash,
  }
  fs.writeFileSync(path.join(outDir, 'bake-manifest.json'), JSON.stringify(manifest, null, 2), 'utf8')
  console.log('BAKE_OK', JSON.stringify({ texTagCount: bake.texTagCount, pageCount: pageFiles.length, pageSizes: pageFiles.map((p) => [p.w, p.h]), iconArtCount: Object.keys(bake.iconByArt).length, iconHashCount: Object.keys(bake.iconBySvgHash).length, iconSize: [bake.iconAtlas.w, bake.iconAtlas.h], tagsSample: bake.tagsSample }, null, 2))
} finally {
  try { if (ws) ws.close() } catch {}
  try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }) } catch {}
  server.close()
  try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
}
