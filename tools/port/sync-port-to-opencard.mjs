// Sync shared port runtime & HUD modules from landing src/ into opencard src/ so both run the same original code.
import fs from 'node:fs'
import path from 'node:path'

function copyMatching(srcDir, dstDir, filter) {
  fs.mkdirSync(dstDir, { recursive: true })
  let count = 0
  for (const f of fs.readdirSync(srcDir)) {
    const full = path.join(srcDir, f)
    if (!fs.statSync(full).isFile() || !filter(f)) continue
    fs.copyFileSync(full, path.join(dstDir, f))
    count++
  }
  return count
}

const portSrc = 'card-project/src/game/port'
const portDst = 'card-project/opencard/src/game/port'
// Clean stale js in dst port dir first (never delete data files we also copy)
fs.mkdirSync(portDst, { recursive: true })
for (const f of fs.readdirSync(portDst)) if (f.endsWith('.js')) fs.unlinkSync(path.join(portDst, f))
const pCount = copyMatching(portSrc, portDst, (f) => f.endsWith('.js'))

const physSrc = 'card-project/src/game/shared/physics'
const physDst = 'card-project/opencard/src/game/shared/physics'
const phCount = copyMatching(physSrc, physDst, (f) => f.endsWith('.js'))

const uiSrc = 'card-project/src/game/port-ui'
const uiDst = 'card-project/opencard/src/game/port-ui'
fs.mkdirSync(uiDst, { recursive: true })
for (const f of fs.readdirSync(uiDst)) fs.unlinkSync(path.join(uiDst, f))
const uiCount = copyMatching(uiSrc, uiDst, (f) => f.endsWith('.js') || f.endsWith('.tsx'))

// Place rapier.wasm under opencard public so pack & browser preview can serve it
const wasmSrc = 'card-project/public/physics/rapier.wasm'
const wasmDstDir = 'card-project/opencard/public/physics'
fs.mkdirSync(wasmDstDir, { recursive: true })
fs.copyFileSync(wasmSrc, path.join(wasmDstDir, 'rapier.wasm'))

console.log('Synced to opencard:', { portJs: pCount, physicsJs: phCount, ui: uiCount, wasmBytes: fs.statSync(wasmSrc).size })
