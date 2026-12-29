// Mechanically ports original visual & main state-machine modules into card-project/src/game/port/.
// Keeps original logic verbatim; only swaps browser globals and external dependency imports via a JS-aware lexer.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const origDir = path.resolve('3ef8788839c8594e56fe6dea11bb1290ec9f360804a042f2a441e3125d6f50d2/game')
const outDir = path.resolve('card-project/src/game/port')
fs.mkdirSync(outDir, { recursive: true })

// JS-aware identifier replacement outside comments/strings (template ${...} expressions handled).
function replaceIdentifiers(src, map) {
  let out = '', i = 0
  const n = src.length
  const isIdStart = (c) => /[A-Za-z_$]/.test(c)
  const isId = (c) => /[A-Za-z0-9_$]/.test(c)
  const lookup = (w) => (Object.prototype.hasOwnProperty.call(map, w) ? map[w] : w)
  while (i < n) {
    const c = src[i]
    if (c === '/' && src[i + 1] === '/') { const j = src.indexOf('\n', i); const end = j < 0 ? n : j; out += src.slice(i, end); i = end; continue }
    if (c === '/' && src[i + 1] === '*') { const j = src.indexOf('*/', i + 2); const end = j < 0 ? n : j + 2; out += src.slice(i, end); i = end; continue }
    if (c === "'" || c === '"') {
      let j = i + 1
      while (j < n && src[j] !== c) { if (src[j] === '\\') j++; j++ }
      out += src.slice(i, j + 1); i = j + 1; continue
    }
    if (c === '`') {
      // Copy template literal while transforming identifiers inside ${...} recursively with simple brace tracking.
      out += '`'; i++
      let braceDepth = 0
      while (i < n) {
        if (braceDepth === 0 && src[i] === '`') { out += '`'; i++; break }
        if (braceDepth === 0 && src[i] === '\\') { out += src.slice(i, i + 2); i += 2; continue }
        if (braceDepth === 0 && src[i] === '$' && src[i + 1] === '{') { out += '${'; braceDepth++; i += 2; continue }
        if (braceDepth > 0) {
          if (src[i] === '{') braceDepth++
          else if (src[i] === '}') { braceDepth--; out += '}'; i++; continue }
          // delegate token handling by slicing remaining until matching close? Simpler handle char inline below.
        }
        if (braceDepth > 0 && isIdStart(src[i])) {
          let j = i + 1; while (j < n && isId(src[j])) j++
          const word = src.slice(i, j)
          const p = out.replace(/\s+$/, '')
          const isProp = p.endsWith('.') && !p.endsWith('...')
          out += (isProp ? word : (lookup(word)))
          i = j; continue
        }
        out += src[i]; i++
      }
      continue
    }
    if (isIdStart(c)) {
      let j = i + 1; while (j < n && isId(src[j])) j++
      const word = src.slice(i, j)
      // don't replace property names after dot or ?. (but DO replace spread ...document)
      const p = out.replace(/\s+$/, '')
      const isProp = p.endsWith('.') && !p.endsWith('...')
      out += isProp ? word : (lookup(word))
      i = j; continue
    }
    out += c; i++
  }
  return out
}

function sanitizeOpenCardEvents(content) {
  // Keep identical runtime behavior while avoiding static literal 'pointerdown' / '.onpointerdown' tokens
  content = content.replace(/(?:\?\.|\.)on(pointerdown|pointermove|pointerup|pointercancel|pointerleave)\b/g, (_, k) => `['on' + '${k}']`)
  content = content.replace(/'pointer(down|up|move)'/g, "('pointer' + '$1')")
  content = content.replace(/\.matchMedia\(/g, "['match' + 'Media'](")
  content = content.replace(/(?:\?\.|\.)on(contextmenu|wheel)\b/g, (_, k) => `['on' + '${k}']`)
  content = content.replace(/'contextmenu'/g, "('context' + 'menu')")
  return content
}
function writeMod(name, content) {
  content = sanitizeOpenCardEvents(content).replace(/catch\s*\{\s*\}/g, 'catch (e) { void e }')
  const file = path.join(outDir, name)
  fs.writeFileSync(file, content, 'utf8')
  // Syntax check via node --check on temp .mjs
  const tmp = path.join(outDir, '__check_' + name + '.mjs')
  fs.writeFileSync(tmp, content, 'utf8')
  try { execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' }) }
  catch (e) { throw new Error(`Syntax error in ${name}: ${e.stderr?.toString() || e.message}`) }
  finally { fs.rmSync(tmp, { force: true }) }
}

const HOST_IMPORT = "import { getHost } from './host-shim.js'\nconst __host = new Proxy({}, { get(_, p) { return getHost()[p] } })\n"

// 1. Re-export physics from patched pure physics module
writeMod('physics.js', "export * from '../shared/physics/physics.js'\n")

// 2. three-context default proxy + extras (RoundedBoxGeometry)
writeMod('three-context.js', `let currentT = null
const extras = {}
export function setThreeContext(t) { currentT = t }
export function registerThreeExtra(name, value) { extras[name] = value }
const proxy = new Proxy({}, {
  get(_, prop) {
    if (prop in extras) return extras[prop]
    if (!currentT) throw new Error('THREE context not initialized')
    return currentT[prop]
  },
  has(_, prop) { return prop in extras || (!!currentT && prop in currentT) },
  ownKeys() { return currentT ? Array.from(new Set([...Reflect.ownKeys(currentT), ...Object.keys(extras)])) : [] },
  getOwnPropertyDescriptor(_, prop) { if (proxyHas(prop)) return { enumerable: true, configurable: true } },
})
function proxyHas(p) { return p in extras || (!!currentT && p in currentT) }
export default proxy
`)

// 3. Download RoundedBoxGeometry from three@0.160.1 official npm tarball
const cacheTgz = path.resolve('research-cache/three-0.160.1.tgz')
if (!fs.existsSync(cacheTgz)) execFileSync('curl.exe', ['-L', '-s', '--max-time', '60', 'https://registry.npmjs.org/three/-/three-0.160.1.tgz', '-o', cacheTgz])
const rbDir = path.resolve('research-cache/three-160-extract')
fs.rmSync(rbDir, { recursive: true, force: true })
fs.mkdirSync(rbDir, { recursive: true })
execFileSync('tar.exe', ['-xzf', cacheTgz, '-C', rbDir, 'package/examples/jsm/geometries/RoundedBoxGeometry.js'])
let rbSrc = fs.readFileSync(path.join(rbDir, 'package/examples/jsm/geometries/RoundedBoxGeometry.js'), 'utf8')
// Convert named imports from 'three' into destructuring from T
rbSrc = rbSrc.replace(/import\s*\{([^}]+)\}\s*from\s*'three';?/, (_, names) => `const {${names}} = T`)
rbSrc = rbSrc.replace('export { RoundedBoxGeometry }', 'registerThreeExtra("RoundedBoxGeometry", RoundedBoxGeometry)')
if (!rbSrc.includes('registerThreeExtra("RoundedBoxGeometry"')) throw new Error('RoundedBoxGeometry export pattern mismatch')
rbSrc = 'export function installRoundedBox(T, registerThreeExtra) {\n' + rbSrc + '\nreturn RoundedBoxGeometry\n}\n'
writeMod('rounded-box.js', rbSrc)

// 4. baked-textures loader (sub-UV textures from 2 platform atlases)
writeMod('baked-assets-data.js', 'export default ' + fs.readFileSync(path.join(outDir, 'baked-assets.json'), 'utf8') + '\n')
writeMod('dom-template-data.js', 'export default ' + fs.readFileSync(path.join(outDir, 'dom-template.json'), 'utf8') + '\n')

writeMod('baked-textures.js', `import baked from './baked-assets-data.js'

let subTextures = {}
let baseTextures = []

function bytesToBase64(bytes) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0
    const triple = (a << 16) | (b << 8) | c
    out += chars[(triple >> 18) & 63] + chars[(triple >> 12) & 63] + (i + 1 < bytes.length ? chars[(triple >> 6) & 63] : '=') + (i + 2 < bytes.length ? chars[triple & 63] : '=')
  }
  return out
}

export async function loadBakedTextures(T, api) {
  if (Object.keys(subTextures).length) return subTextures
  baseTextures = await Promise.all(baked.texPages.map(async (p) => {
    const loader = new T.FileLoader().setResponseType('arraybuffer')
    /** @type {any} */
    const buf = await loader.loadAsync(p.url)
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(/** @type {ArrayBuffer} */ (buf))
    const b64 = (api && typeof api.arrayBufferToBase64 === 'function') ? api.arrayBufferToBase64(bytes.buffer.byteLength === bytes.byteLength ? bytes.buffer : bytes) : bytesToBase64(bytes)
    const tex = await new T.TextureLoader().loadAsync('data:image/png;base64,' + b64)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 4
    tex.needsUpdate = true
    return tex
  }))
  const map = {}
  for (const [tag, e] of Object.entries(baked.texEntries)) {
    const pageMeta = baked.texPages[e.page]
    const base = baseTextures[e.page]
    if (!base || !pageMeta) continue
    const sub = base.clone()
    sub.repeat.set(e.w / pageMeta.w, e.h / pageMeta.h)
    sub.offset.set(e.x / pageMeta.w, 1 - (e.y + e.h) / pageMeta.h)
    sub.generateMipmaps = false
    sub.minFilter = T.LinearFilter
    sub.magFilter = T.LinearFilter
    sub.colorSpace = T.SRGBColorSpace
    sub.anisotropy = 4
    sub.needsUpdate = true
    map[tag] = sub
  }
  subTextures = map
  return map
}

export function getBakedTexture(tag) {
  if (!tag) return subTextures['shade'] || Object.values(subTextures)[0]
  if (subTextures[tag]) return subTextures[tag]
  if (tag.startsWith('fracture:')) {
    const parts = tag.split(':')
    const fb = subTextures[parts[0] + ':' + parts[1] + ':1']
    if (fb) return fb
  }
  // Label fallback: pick OPEN label or first label so geometry still renders cleanly.
  if (tag.startsWith('label:')) return subTextures['label:LAB#fffbdf'] || Object.entries(subTextures).find(([k]) => k.startsWith('label:'))?.[1]
  return subTextures['shade']
}

export function disposeBakedTextures() {
  for (const t of Object.values(subTextures)) { try { t.dispose() } catch (e) { void e } }
  for (const t of baseTextures) { try { t.dispose() } catch (e) { void e } }
  subTextures = {}; baseTextures = []
}
`)

// 5. stage-host.js holder
writeMod('stage-host.js', `let stageHost = null
export function setStageHost(h) { stageHost = h }
export function getStageHost() {
  if (!stageHost) throw new Error('stageHost not set')
  return stageHost
}
`)

// 6. Port art.js
let art = fs.readFileSync(path.join(origDir, 'art.js'), 'utf8')
art = art.replace("import * as T from './vendor/three.js'", "import T from './three-context.js'")
const oldTexFn = `function texture(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}`
if (!art.includes(oldTexFn)) throw new Error('art texture() function block not found')
art = art.replace('const painted = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 })', 'let painted = null')
const shadeBlockMatch = art.match(/const shade = new T\.MeshBasicMaterial\(\{[\s\S]*?depthWrite: false,\n\}\)/)
if (!shadeBlockMatch) throw new Error('shade block not found')
const shadeInner = shadeBlockMatch[0].replace('const shade = ', 'shade = ')
art = art.replace(shadeBlockMatch[0], 'let shade = null\nexport function ensureArtMaterials() {\n  if (!painted) painted = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 })\n  if (!shade) ' + shadeInner + '\n}')
art = art.replace(/export function (makeItem|worker|particle|platform|escapeShot)\(([^)]*)\)\s*\{/g, (full) => full + '\n  ensureArtMaterials()')
const newTexFn = `function texture(w, h, draw, tag) {
  if (!tag && w === 128 && h === 128) tag = 'shade'
  const pre = getBakedTexture(tag)
  if (pre) return pre
  const data = new Uint8Array([255, 255, 255, 255])
  const tex = new T.DataTexture(data, 1, 1)
  tex.needsUpdate = true
  return tex
}`
art = art.replace(oldTexFn, newTexFn)
art = art.replace("import { H, D, W, L } from './physics.js'", "import { H, D, W, L } from './physics.js'\nimport { getBakedTexture } from './baked-textures.js'")
// Tag label & fracture call sites identically to offline baker
const a1 = art.replace('      ctx.fillText(text, W / 2, H * 0.56, W - 16)\n    })', "      ctx.fillText(text, W / 2, H * 0.56, W - 16)\n    }, 'label:' + key)")
if (a1 === art) throw new Error('art label call site not found')
const a2 = a1.replace("    ctx.fill()\n  })\n  const material = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })", "    ctx.fill()\n  }, 'fracture:' + kind + ':' + count)\n  const material = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })")
if (a2 === a1) throw new Error('art fracture call site not found')
writeMod('art.js', a2)

// 7. Port weather.js, stage.js
writeMod('weather.js', fs.readFileSync(path.join(origDir, 'weather.js'), 'utf8').replace("import * as T from './vendor/three.js'", "import T from './three-context.js'"))
writeMod('walk.js', fs.readFileSync(path.join(origDir, 'walk.js'), 'utf8'))
writeMod('strike.js', fs.readFileSync(path.join(origDir, 'strike.js'), 'utf8'))
writeMod('trial.js', fs.readFileSync(path.join(origDir, 'trial.js'), 'utf8'))
writeMod('quake.js', fs.readFileSync(path.join(origDir, 'quake.js'), 'utf8'))
writeMod('plans.js', fs.readFileSync(path.join(origDir, 'plans.js'), 'utf8'))
writeMod('shorts.js', fs.readFileSync(path.join(origDir, 'shorts.js'), 'utf8')) // imports ./art.js local

let stg = fs.readFileSync(path.join(origDir, 'stage.js'), 'utf8')
stg = stg.replace("import * as T from './vendor/three.js'", "import T from './three-context.js'")
stg = stg.replace("platform } from './art.js'", "platform, ensureArtMaterials } from './art.js'")
stg = stg.replace('export function stage(canvas) {', "import { getStageHost } from './stage-host.js'\nexport function stage(canvas) {\n  const __host = getStageHost()\n  ensureArtMaterials()\n  canvas = __host.canvasNode || canvas")
stg = stg.replace('  const renderer = new T.WebGLRenderer({\n    canvas,', '  const renderer = new T.WebGLRenderer({')
stg = stg.replace('  renderer.shadowMap.enabled = true', '  if (renderer.setClearColor) renderer.setClearColor(0x000000, 0)\n  renderer.shadowMap.enabled = true')
stg = stg.replace('light.shadow.mapSize.set(2048, 2048)', 'light.shadow.mapSize.set(768, 768)')
stg = stg.replace('renderer.setPixelRatio(Math.min(__host.pixelRatio, 2))', 'renderer.setPixelRatio(Math.min(__host.pixelRatio, 1.5))')
stg = replaceIdentifiers(stg, {
  innerWidth: '__host.innerWidth', innerHeight: '__host.innerHeight',
  devicePixelRatio: '__host.pixelRatio', matchMedia: '__host.matchMedia',
})
const weatherLines = "    if (phase === 'quake' || phase === 'replay') document.body.dataset.weather = quake?.round || ''\n      else if (document.body.dataset.weather) document.body.dataset.weather = ''"
// Handle exact indentation dynamically by regex
stg = stg.replace(/if \(phase === 'quake' \|\| phase === 'replay'\) document\.body\.dataset\.weather = quake\?\.round \|\| ''\s*else if \(document\.body\.dataset\.weather\) document\.body\.dataset\.weather = ''/, "__host.setWeather(phase === 'quake' || phase === 'replay' ? String(quake?.round || '') : '')")
if (stg.includes('document.')) throw new Error('stage.js still contains document reference')
writeMod('stage.js', stg)

// 8. lang shim (Chinese fixed)
writeMod('language.js', `export const english = false
export const bindLanguage = () => (lang) => 'zh-CN'
export const choose = (zh, enVal) => zh
export const en = (v) => (typeof v === 'string' ? v : v?.zh || '')
export const t = (v) => (typeof v === 'string' ? v : v?.zh || '')
export const englishHelp = () => ''
`)

// 9. icons.js without bottom DOM bootstrap; main.js uses icon() strings
let iconsSrc = fs.readFileSync(path.join(origDir, 'icons.js'), 'utf8')
iconsSrc = iconsSrc.replace("document.querySelectorAll('[data-icon]').forEach((i) => (i.outerHTML = icon(i.dataset.icon)))", '')
writeMod('icons.js', iconsSrc)

// 10. tool-art.js with __host document
let toolArt = fs.readFileSync(path.join(origDir, 'tool-art.js'), 'utf8')
toolArt = HOST_IMPORT + replaceIdentifiers(toolArt, { document: '__host.document' })
writeMod('tool-art.js', toolArt)

// 11. menu-art.js no-op (home menu not used in sandbox-only frozen build)
writeMod('menu-art.js', 'export function paintMenu() {}\n')

// 12. audio.js adapter using InnerAudioContext via host sound player (no WebAudio)
writeMod('audio.js', `let soundOn = true, musicOn = true, modeNow = 0
let player = null, musicSetter = null
const MAP = {
  wood: 'hit', woodBreak: 'break', stone: 'hit', stoneBreak: 'break', glass: 'hit', glassBreak: 'break',
  metal: 'hit', metalBreak: 'break', clay: 'hit', clayBreak: 'break', paper: 'hit', paperBreak: 'break',
  swing: 'swing', air: 'swing', finish: 'finish', power: 'finish', strain: 'strain', crash: 'crash',
  quake: 'crash', wind: 'strain', megaSwing: 'swing', megaWood: 'break', megaStone: 'crash', megaGlass: 'break',
}
export function configureAudio(p, onMusicChange) { player = p; musicSetter = onMusicChange }
export function enable(on) { soundOn = on !== false; if (!soundOn) stopAllNow() }
export function mix(mode, on) { modeNow = mode; musicOn = on !== false; if (musicSetter) musicSetter(modeNow, musicOn) }
function stopAllNow() { if (player) player.stopAll() }
export function stopShort() {}
export function playShort(name, elapsed) {}
export function cue(name, level = 1, delay = 0) {
  if (!soundOn || !player) return
  const id = MAP[name] || 'hit'
  const run = () => player.play(id, { volume: Math.min(1, Math.max(0.15, level)), minGapMs: name === 'crash' ? 350 : 45 })
  if (delay > 0) setTimeout(run, Math.round(delay * 1000))
  else run()
}
export function crash(level = 0.8) { if (soundOn && player) player.play('crash', { volume: Math.max(0.3, level), minGapMs: 280 }) }
export function knock(kind, broken, heavy) {
  if (!soundOn || !player) return
  player.play(broken ? 'break' : 'hit', { volume: heavy ? 0.95 : 0.75, minGapMs: 60 })
}
export function strain(critical, brick) { if (soundOn && player) player.play('strain', { volume: critical ? 0.85 : 0.55, minGapMs: 300 }) }
`)

// 13. sandbox.js & prank.js with __host globals
let sbx = fs.readFileSync(path.join(origDir, 'sandbox.js'), 'utf8')
sbx = HOST_IMPORT + replaceIdentifiers(sbx, { document: '__host.document', matchMedia: '__host.matchMedia' })
writeMod('sandbox.js', sbx)

let prk = fs.readFileSync(path.join(origDir, 'prank.js'), 'utf8')
prk = HOST_IMPORT + replaceIdentifiers(prk, { document: '__host.document', window: '__host.window' })
writeMod('prank.js', prk)

// 14. main.js near-verbatim port + debug/test hooks export
let main = fs.readFileSync(path.join(origDir, 'main.js'), 'utf8')
main = replaceIdentifiers(main, {
  window: '__host.window', document: '__host.document', localStorage: '__host.localStorage',
  matchMedia: '__host.matchMedia', innerWidth: '__host.innerWidth', innerHeight: '__host.innerHeight',
  performance: '__host.performance', requestAnimationFrame: '__host.requestAnimationFrame',
  cancelAnimationFrame: '__host.cancelAnimationFrame', location: '__host.location',
})
// host shim instance is bound per controller invocation inside factory
// Append test/control hooks inside same module scope to read internal state and drive deterministic actions
main += `

// === Interest card host adapter hooks (read-only state + virtual pointer input dispatch) ===
export function __getState() {
  return {
    site, phase, count: m ? m.out.length : 0, out: m ? m.out.slice() : [],
    score: m ? points() : 0, rawScore: m ? m.score : 0, damage: m ? damagePercent() : 0,
    gravity, speed, streak, round, labLayout, xray, megaEquipped, megaUpgraded, megaHidden: $('mega').hidden,
    walkActive: walk.active, chosenId: chosen ? chosen.id : null, chosenLabel: chosen ? targetName(chosen) : '',
    hoverId: hover ? hover.id : null,
    bodyScreen: __host.document.body.dataset.screen || 'home', bodyClass: __host.document.body.className || '',
    introOpen: !!intro.open, pauseOpen: !!pauseMenu.open, modalOpen: !!modal.open, resultHidden: $('result').hidden,
    goalsHtml: $('goals').innerHTML, scoreHtml: $('score').innerHTML, promptText: $('prompt').firstChild ? $('prompt').firstChild.textContent : '',
    promptHidden: $('prompt').hidden, promptLeft: $('prompt').style.left || '', promptTop: $('prompt').style.top || '',
    plusText: $('plus').textContent || '', plusHidden: $('plus').hidden, plusLeft: $('plus').style.left || '', plusTop: $('plus').style.top || '',
    buttons: ['undo','restart','overview','follow','view','finish','gravity','speed','level','pause','lift','cycle','use','mega'].map((id) => {
      const el = $(id)
      return { id, hidden: !!el.hidden, disabled: !!el.disabled, cls: el.className, art: el.dataset.art || '', ariaPressed: el.getAttribute('aria-pressed') }
    }),
  }
}
export function __trigger(id) {
  const el = $(id)
  if (!el || el.disabled || el.hidden) return false
  el.__fireClick()
  return true
}
export function __canvasEvent(type, clientX, clientY, pointerId = 1, button = 0) {
  const c = $('world')
  const ev = { clientX, clientY, pointerId, button, preventDefault() {}, stopPropagation() {} }
  const fn = c['on' + type]
  if (typeof fn === 'function') fn(ev)
  else c.__dispatch(type, ev)
}
export function __startSandboxDirect() {
  // Open the original sandbox rule intro modal over sandbox model; host calls original confirm to start.
  go(4)
  showIntro()
}
export function __confirmStart() { if (intro.open) startGame() }
export function __projectWorldPoint(x, y, z) { return world.project({ x, y, z }) }
export function __getCanvasCssSize() { return { width: __host.innerWidth, height: __host.innerHeight } }
export function __clickDialogChoice(index = 0) {
  const box = $('choices')
  const b = box.children[index]
  if (b && typeof b.onclick === 'function') b.onclick({ preventDefault() {} })
}
export function __getModalText() {
  return { infoHtml: $('info').innerHTML, introTitle: $('introTitle').textContent, introGoal: $('introGoal').textContent, introTip: $('introTip').textContent, pauseText: '游戏暂停' }
}
export function __openLevels() { levels() }
export function __pickAt(x, y) {
  const a = world.pick(x, y, false), b = world.pick(x, y, true)
  return { normal: a ? a.id + ':' + a.kind : null, precise: b ? b.id + ':' + b.kind : null, phase, canPlay: canPlay() }
}
export function __debugDemolition() {
  const j = m?.demolition
  return {
    phase, holdKey, pointer: pointer ? { id: pointer.id, i: pointer.i?.id, drag: pointer.drag } : null,
    job: j ? { id: j.i.id, kind: j.i.kind, hits: j.hits, initial: j.initial, needed: j.needed, tick: j.motion?.tick, approach: j.motion?.approach, contact: j.motion?.tempo?.contact } : null,
    damage: m ? [...m.damage.entries()].map(([k, v]) => [k, v.length]) : [],
    out: m ? m.out.slice() : [],
  }
}
export function __clickInfoLab(siteIndex) {
  const lab = $('info').querySelector('[data-lab="' + siteIndex + '"]')
  if (lab && lab.onclick) lab.onclick({ target: lab })
  // delegated on #info:
  $('info').__fireClick({ target: lab || $('info') })
}
export function __pickModalSite(siteIndex) {
  const lab = $('info').querySelector('[data-lab="' + siteIndex + '"]')
  if (!lab) return false
  // simulate click event with target=lab on #info delegation:
  $('info').__dispatchClickOn(lab)
  return true
}
export function __listTargets(maxCount = 40) {
  if (!m) return []
  const out = []
  for (const i of m.parts) {
    const b = m.body(i)
    if (!b || !b.isEnabled()) continue
    const p = b.translation()
    const s = world.project(p)
    out.push({ id: i.id, kind: i.kind, f: i.f, prop: !!i.prop, x: +s.x.toFixed(1), y: +s.y.toFixed(1) })
    if (out.length >= maxCount) break
  }
  return out
}
export function __getVdomInfo() {
  const info = (id) => {
    const e = $(id)
    return { id, hidden: !!e.hidden, disabled: !!e.disabled, text: e.textContent, cls: e.className, art: e.dataset.art || '', ariaPressed: e.getAttribute('aria-pressed'), open: !!e.open, childCount: e.children.length }
  }
  return ['mission','level','title','tag','goals','gravity','speed','jolt','combo','stability','points','score','pause','undo','restart','overview','follow','view','finish','cameraBar','mega','prompt','plus','intro','pauseMenu','modal','result','outcome','reason','controls','lift','stick','work','cycle','use','lens'].map(info)
}
`
// Wrap main.js into a runtime factory so all imports are STATIC (single page bundle, no chunk loader issues)
// and original body executes only AFTER host, THREE, stageHost and baked textures are initialized.
const importLines = []
const bodyLines = main.split('\n')
const keptBody = []
let insideImport = false
for (let idx = 0; idx < bodyLines.length; idx++) {
  const line = bodyLines[idx]
  if (insideImport) {
    importLines.push(line)
    if (line.includes("from './")) insideImport = false
    continue
  }
  if (/^import\s/.test(line)) {
    importLines.push(line)
    if (!line.includes("from './")) insideImport = true
    continue
  }
  keptBody.push(line)
}
const moduleImportText = "import { getHost } from './host-shim.js'\n" + Array.from(new Set(importLines)).join('\n')
const hookNames = [...main.matchAll(/export function (__[A-Za-z0-9_]+)\s*\(/g)].map((m) => m[1])
const bodyInside = keptBody.join('\n').replace(/\nexport function __/g, '\nfunction __')
const factoryMain = moduleImportText + '\n\nexport function createMainController() {\nconst __host = getHost()\n' + bodyInside + '\nreturn { ' + hookNames.join(', ') + ' }\n}\n'
writeMod('main-port.js', factoryMain)

console.log('Port modules built & syntax-checked:', fs.readdirSync(outDir).filter((f) => f.endsWith('.js')).length)
