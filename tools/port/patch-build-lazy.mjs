import fs from 'node:fs'
let b = fs.readFileSync('tools/port/build-port-modules.mjs', 'utf8')

const oldRb = "rbSrc = `import T, { registerThreeExtra } from './three-context.js'\n` + rbSrc"
if (!b.includes(oldRb)) { console.error('rb pattern missing'); process.exit(1) }
const newRb = "rbSrc = 'export function installRoundedBox(T, registerThreeExtra) {\\n' + rbSrc + '\\nreturn RoundedBoxGeometry\\n}\\n'"
b = b.replace(oldRb, newRb)

const anchorArt = "if (!art.includes(oldTexFn)) throw new Error('art texture() function block not found')"
const injectArt = `
art = art.replace('const painted = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 })', 'let painted = null')
const shadeBlockMatch = art.match(/const shade = new T\\.MeshBasicMaterial\\(\\{[\\s\\S]*?depthWrite: false,\\n\\}\\)/)
if (!shadeBlockMatch) throw new Error('shade block not found')
const shadeInner = shadeBlockMatch[0].replace('const shade = ', 'shade = ')
art = art.replace(shadeBlockMatch[0], 'let shade = null\\nexport function ensureArtMaterials() {\\n  if (!painted) painted = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 })\\n  if (!shade) ' + shadeInner + '\\n}')
for (const fn of ['export function makeItem(', 'export function worker(', 'export function particle(', 'export function platform(', 'export function escapeShot(']) {
  if (art.includes(fn)) art = art.replace(fn, fn + '\\n  ensureArtMaterials()')
}
`
b = b.replace(anchorArt, anchorArt + '\n' + injectArt)
b = b.replace(
  "const __host = getStageHost()\\n  canvas = __host.canvasNode || canvas",
  "const __host = getStageHost()\\n  ensureArtMaterials()\\n  canvas = __host.canvasNode || canvas"
)
b = b.replace(
  "stg = stg.replace(\"import * as T from './vendor/three.js'\", \"import T from './three-context.js'\")",
  "stg = stg.replace(\"import * as T from './vendor/three.js'\", \"import T from './three-context.js'\")\nstg = stg.replace('platform } from \\'./art.js\\'', 'platform, ensureArtMaterials } from \\'./art.js\\'')"
)
fs.writeFileSync('tools/port/build-port-modules.mjs', b, 'utf8')
console.log('build script patched ok')
