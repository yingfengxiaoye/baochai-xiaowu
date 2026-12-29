import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const root = process.cwd()
const cardDir = path.join(root, 'card-project')
const origAssets = path.join(root, '3ef8788839c8594e56fe6dea11bb1290ec9f360804a042f2a441e3125d6f50d2/game/assets')

fs.mkdirSync(path.join(cardDir, '.tmp'), { recursive: true })

const queue = []
const bakedDir = path.join(root, 'research-cache/baked')
queue.push({ local: path.join(bakedDir, 'switch-bg.png'), tag: 'switch' })
queue.push({ local: path.join(bakedDir, 'intro-emblem.png'), tag: 'emblem' })
queue.push({ local: path.join(bakedDir, 'icon-variants.png'), tag: 'variants' })

const sceneMap = { LAB: 'lab.webp', CAFÉ: 'cafe.webp', BOOKS: 'books.webp', HOTEL: 'inn.webp', CLUB: 'club.webp', MILL: 'mill.webp', PORT: 'pier.webp', ART: 'gallery.webp', SKY: 'flats.webp', APEX: 'library.webp' }
for (const [sign, file] of Object.entries(sceneMap)) {
  const p = path.join(origAssets, 'scenery', file)
  if (fs.existsSync(p)) queue.push({ local: p, tag: 'scene:' + sign })
}

const results = {}
let lastStart = 0
for (const item of queue) {
  const ext = path.extname(item.local)
  const unique = item.tag.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 20)
  const relInCard = `.tmp/v1-${unique}-${Date.now() % 100000}${ext}`
  const dst = path.join(cardDir, relInCard)
  fs.copyFileSync(item.local, dst)
  const waitMs = 1400 - (Date.now() - lastStart)
  if (waitMs > 0) execFileSync('node', ['-e', `setTimeout(()=>{}, ${waitMs})`])
  lastStart = Date.now()
  const out = execFileSync('cmd.exe', ['/c', 'interest-card-cli', 'transfer-file', relInCard, '--json'], { cwd: cardDir, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })
  const j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1))
  if (!j.ok) throw new Error('transfer failed for ' + item.tag + ': ' + JSON.stringify(j.error))
  results[item.tag] = j.data.url
  console.log('uploaded', item.tag, '->', j.data.url)
}

fs.writeFileSync(path.join(cardDir, 'src/game/port/dialog-art-data.js'), 'export default ' + JSON.stringify({ switchBgUrl: results.switch, introEmblemUrl: results.emblem }) + '\n')
const ivMeta = JSON.parse(fs.readFileSync(path.join(bakedDir, 'icon-variants.json'), 'utf8'))
fs.writeFileSync(path.join(cardDir, 'src/game/port/icon-variants-data.js'), 'export default ' + JSON.stringify({ iconVariantUrl: results.variants, w: ivMeta.w, h: ivMeta.h, cells: ivMeta.cells }) + '\n')
const sceneUrls = {}
for (const sign of Object.keys(sceneMap)) if (results['scene:' + sign]) sceneUrls[sign] = results['scene:' + sign]
fs.writeFileSync(path.join(cardDir, 'src/game/port/scenery-data.js'), 'export default ' + JSON.stringify(sceneUrls) + '\n')
console.log('Saved data modules; scenes:', Object.keys(sceneUrls).length)
