// Copies canonical shared modules into the card project scope so both builds are self-contained.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const root = path.resolve(import.meta.dirname, '..', '..', 'card-project')
const files = ['card-collapse.js', 'config.js', 'sound.js', 'sfx-urls.json']
const fromDir = path.join(root, 'src/game/shared/common')
const toDir = path.join(root, 'opencard/src/game/shared')
fs.mkdirSync(toDir, { recursive: true })
const hash = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')
for (const f of files) {
  const s = path.join(fromDir, f), d = path.join(toDir, f)
  fs.copyFileSync(s, d)
  if (hash(s) !== hash(d)) throw new Error(`Sync hash mismatch: ${f}`)
}
console.log(JSON.stringify({ synced: files.length, files, toDir }))
