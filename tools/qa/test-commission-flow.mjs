// M2 Commission mode regression: new hit counts (wall/post=2, prop=1), fixed APEX/SKY sign atlas, 8-level load, X-ray, win, collapse+undo.
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'

const gameDir = path.resolve('card-project/src/game')
const outDir = path.resolve('qa-reports/m2')
const scratchDir = path.resolve('research-cache')
fs.mkdirSync(outDir, { recursive: true })

if (!fs.existsSync('research-cache/three-160-extract/package/build/three.module.js')) {
  fs.mkdirSync('research-cache/three-160-extract', { recursive: true })
  execFileSync('tar', ['-xf', 'research-cache/three-0.160.1.tgz', '-C', 'research-cache/three-160-extract', 'package/build/three.module.js'])
}

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  if (rel === '/index.html' || rel === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.end('<meta name=viewport content="width=device-width"><style>canvas{width:390px;height:844px}body{margin:0;background:radial-gradient(ellipse at 46% 34%,#fffcf0 0%,#f7f1e2 68%,#efe6d3 100%)}</style><canvas></canvas>')
  }
  const assets = {
    '/three.js': 'research-cache/three-160-extract/package/build/three.module.js',
    '/r.wasm': 'card-project/public/physics/rapier.wasm',
    '/0.png': 'research-cache/baked/tex-atlas-0.png',
    '/1.png': 'research-cache/baked/tex-atlas-1.png',
  }
  const f = assets[rel] || path.join(gameDir, rel)
  if ((!Object.hasOwn(assets, rel) && !f.startsWith(gameDir + path.sep)) || !fs.existsSync(f)) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))

const profile = path.join(scratchDir, 'chrome-m2-' + process.pid)
fs.rmSync(profile, { recursive: true, force: true })
const proc = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
  '--headless=new', '--ignore-gpu-blocklist', '--remote-debugging-port=0',
  '--window-size=390,844', `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' })

let ws
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
try {
  const pf = path.join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 100 && !fs.existsSync(pf); i++) await wait(100)
  const dp = Number(fs.readFileSync(pf, 'utf8').split('\n')[0])
  const targets = await (await fetch(`http://127.0.0.1:${dp}/json/list`)).json()
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  let id = 0
  const pending = new Map()
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data)
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id)
      pending.delete(m.id)
      m.error ? p.rej(m.error) : p.res(m.result)
    }
  }
  const send = (method, params = {}) => new Promise((res, rej) => {
    const mid = ++id
    pending.set(mid, { res, rej })
    ws.send(JSON.stringify({ id: mid, method, params }))
  })
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 1200))
    return r.result.value
  }

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/index.html` })
  await wait(450)

  await ev(`(async()=>{
    const T = await import('/three.js'), load = n => import('/port/' + n + '.js')
    const { setThreeContext, registerThreeExtra } = await load('three-context')
    setThreeContext({ ...T, WebGLRenderer: class extends T.WebGLRenderer { constructor(opts) { super({ ...opts, canvas: document.querySelector('canvas') }) } } })
    ;(await load('rounded-box')).installRoundedBox(T, registerThreeExtra)
    const canvasNode = document.querySelector('canvas')
    const opts = { canvasNode, width: 390, height: 844, pixelRatio: 2, frameDelayMs: 24 }
    canvasNode.style.width = '390px'; canvasNode.style.height = '844px'
    const host = (await load('host-shim')).createHost(opts)
    host.adaptive = true
    ;(await load('stage-host')).setStageHost({ ...opts, get pixelRatio() { return host.pixelRatio }, innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: false }), setWeather: () => {} })
    const phys = await load('physics')
    window.P = phys
    await phys.initPhysics(async i => WebAssembly.instantiate(await (await fetch('/r.wasm')).arrayBuffer(), i))
    ;(await load('baked-assets-data')).default.texPages.forEach((p, i) => p.url = '/' + i + '.png')
    await (await load('baked-textures')).loadBakedTextures(T)
    window.hud = await import('/port-ui/hud-snapshot.js')
    window.H = host
    host.__setPaused(false)
    window.M = (await load('main-port')).createMainController()
    for (let i = 0; i < 40; i++) {
      if (host.document.getElementById('loading')?.hidden) break
      await new Promise(r => setTimeout(r, 80))
    }
  })()`)

  // 0. Assert exact M2 hit-count rules across sites 0 and 5 (MILL has brick + post + window + partition + props)
  const hitMatrix = await ev(`(()=>{
    const out = {}
    for (const sid of [0, 5]) {
      const m = new P.Model(sid, 1, false, false)
      const byKind = {}
      for (const it of m.parts) {
        if (it.tile) continue
        const key = it.prop ? 'prop:' + it.kind : it.kind
        const s = P.strength(it)
        if (!(key in byKind)) byKind[key] = s
        else if (byKind[key] !== s) throw new Error('inconsistent strength for ' + key)
      }
      out[sid] = byKind
      m.free()
    }
    return out
  })()`)
  console.log('Hit matrix:', JSON.stringify(hitMatrix))
  for (const sid of [0, 5]) {
    const map = hitMatrix[sid]
    assert.equal(map.post, 2, `site ${sid} post must be 2`)
    if ('brick' in map) assert.equal(map.brick, 2, `site ${sid} brick must be 2`)
    if ('window' in map) assert.equal(map.window, 2, `site ${sid} window must be 2`)
    if ('partition' in map) assert.equal(map.partition, 2, `site ${sid} partition must be 2`)
    for (const [k, v] of Object.entries(map)) {
      if (k.startsWith('prop:')) assert.equal(v, 1, `site ${sid} ${k} must be 1`)
    }
  }

  const shot = async (name) => {
    const data = (await send('Page.captureScreenshot')).data
    fs.writeFileSync(path.join(outDir, name), Buffer.from(data, 'base64'))
  }

  // 1. Check all 8 campaign sites & capture fixed SKY/APEX signs
  const campaignIds = [0, 1, 5, 2, 6, 7, 8, 9]
  for (const sid of campaignIds) {
    await ev(`M.__startCommissionDirect(${sid})`)
    await wait(260)
    const s = await ev('M.__getState()')
    assert.equal(s.siteIndex, sid)
    assert.equal(s.commissionGoals.length, 2)
    assert.ok(s.missionTip && s.missionTip.length >= 4)
    if (sid === 8) await shot('commission-l7-sky.png')
    if (sid === 9) await shot('commission-l8-library.png')
  }
  console.log('8 levels loaded OK')

  // 2. Verify live 1-hit prop break & 2-hit post break on Level 1
  await ev('M.__startCommissionDirect(0)')
  await wait(350)
  const hitOnce = async (x, y) => {
    await ev(`M.__canvasEvent('pointerdown', ${x}, ${y}, 1, 0)`)
    await wait(55)
    await ev(`M.__canvasEvent('pointerup', ${x}, ${y}, 1, 0)`)
    await wait(360)
  }

  // Test a visible prop (e.g. roof cup or vent) breaks in 1 hit
  const props = (await ev('M.__listTargets(300)')).filter((t) => t.prop && (t.kind === 'cup' || t.kind === 'vent' || t.kind === 'bar' || t.kind === 'table' || t.kind === 'stool'))
  let oneHitPropOk = false
  for (const pr of props) {
    const picked = await ev(`M.__pickAt(${pr.x}, ${pr.y})`)
    if (picked.normal && picked.normal.startsWith(pr.id + ':')) {
      const before = await ev('M.__getState().out.slice()')
      await hitOnce(pr.x, pr.y)
      const after = await ev('M.__getState().out.slice()')
      if (after.includes(pr.id) && !before.includes(pr.id)) {
        console.log('1-hit prop break OK:', pr.kind, 'id=' + pr.id)
        oneHitPropOk = true
        break
      }
    }
  }
  assert.ok(oneHitPropOk, 'expected a prop (multi-hit in original) to break in 1 hit')

  // Test a visible upper post breaks in exactly 2 hits
  await ev('M.__startCommissionDirect(0)')
  await wait(300)
  const upperPosts = (await ev('M.__listTargets(300)')).filter((t) => t.kind === 'post' && t.f === 1)
  let twoHitPostOk = false
  for (const po of upperPosts) {
    const picked = await ev(`M.__pickAt(${po.x}, ${po.y})`)
    if (picked.normal && picked.normal.startsWith(po.id + ':')) {
      await hitOnce(po.x, po.y)
      const mid = await ev('M.__getState().out.includes(' + po.id + ')')
      assert.equal(mid, false, 'post must survive 1st hit')
      await hitOnce(po.x, po.y)
      const done = await ev('M.__getState().out.includes(' + po.id + ')')
      assert.equal(done, true, 'post must break on 2nd hit')
      console.log('2-hit post break OK: id=' + po.id)
      twoHitPostOk = true
      break
    }
  }
  assert.ok(twoHitPostOk, 'expected upper post to break in exactly 2 hits')

  // 3. Complete level 1 goals, verify win -> next level 2
  const hitTarget = async (tgtId, maxSwings = 4) => {
    for (let k = 0; k < maxSwings; k++) {
      const info = await ev(`(()=>{const t=M.__listTargets(300).find(x=>x.id===${tgtId});return t?{x:t.x,y:t.y,out:M.__getState().out.includes(${tgtId})}:null})()`)
      if (!info || info.out) return true
      await hitOnce(info.x, info.y)
    }
    return await ev(`M.__getState().out.includes(${tgtId})`)
  }
  const l1Targets = await ev('M.__listTargets(300)')
  let bp = 0, bw = 0
  for (const p of l1Targets.filter((t) => t.kind === 'post' && t.f === 1)) { if (bp >= 2) break; if (await hitTarget(p.id, 3)) bp++ }
  for (const w of l1Targets.filter((t) => t.kind === 'window' || t.kind === 'partition')) { if (bw >= 3) break; if (await hitTarget(w.id, 3)) bw++ }
  await wait(500)
  const wState = await ev('M.__getState()')
  assert.equal(wState.canVerify, true, 'level 1 should be verifiable after goals met')
  await ev('M.__trigger("finish")')
  await wait(300); await ev('M.__skipEnding()'); await wait(250)
  assert.equal(await ev('M.__getState().phase'), 'won')
  await ev('M.__clickDialogChoice(1)'); await wait(400)
  assert.equal(await ev('M.__getState().siteIndex'), 1, 'should advance to level 2 BOOKS')

  // 4. X-ray check + collapse undo recovery
  await ev('M.__startCommissionDirect(0)'); await wait(250)
  assert.equal(await ev('M.__trigger("view")'), true); await wait(250)
  assert.equal(await ev('M.__getState().xrayInfo.active'), true)
  await ev('M.__selectFloor(1)'); await wait(200)
  assert.equal(await ev('M.__getState().xrayInfo.floor'), 1)
  await ev('M.__trigger("view")'); await wait(200)

  const groundPosts = (await ev('M.__listTargets(300)')).filter((t) => t.kind === 'post' && t.f === 0)
  for (const p of groundPosts) {
    const ph = await ev('M.__getState().phase')
    if (ph === 'fall' || ph === 'lost') break
    await hitTarget(p.id, 3)
  }
  for (let i = 0; i < 60; i++) {
    const st = await ev('M.__getState()')
    if (st.phase === 'lost' && !st.resultHidden) break
    if (st.endingActive) await ev('M.__skipEnding()')
    await wait(120)
  }
  const collapsed = await ev('M.__getState()')
  assert.equal(collapsed.phase, 'lost')
  await ev('M.__clickDialogChoice(1)'); await wait(300)
  let rec = await ev('M.__getState()')
  for (let u = 0; u < 4 && rec.phase !== 'idle'; u++) {
    if (rec.endingActive) await ev('M.__skipEnding()')
    await ev('M.__trigger("undo")'); await wait(300)
    rec = await ev('M.__getState()')
  }
  assert.equal(rec.phase, 'idle', 'undo after collapse should restore idle')
  console.log('ALL M2 REGRESSION CHECKS PASSED')
} finally {
  try { ws?.close() } catch {}
  try { proc.kill() } catch {}
  server.close()
  await wait(250)
  try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
}
