// Node-only benchmark for WRECK IT! physics core (no browser required).
// Usage: node tools/qa/physics-bench.mjs [game-dir] [--out report.json]
import fs from 'node:fs'
import path from 'node:path'

const cliArgs = process.argv.slice(2)
const outIdx = cliArgs.indexOf('--out')
const outFile = outIdx >= 0 ? cliArgs[outIdx + 1] : null
const positional = cliArgs.filter((a, i) => !a.startsWith('--') && (outIdx < 0 || (i !== outIdx && i !== outIdx + 1)))
const gameDir = path.resolve(positional[0] || '3ef8788839c8594e56fe6dea11bb1290ec9f360804a042f2a441e3125d6f50d2/game')

const { ready, Model } = await import('file:///' + path.join(gameDir, 'physics.js').replaceAll('\\', '/'))
await ready
const results = []
for (const site of [0, 5, 9, 4]) {
  const t0 = performance.now()
  const m = new Model(site)
  const buildMs = performance.now() - t0
  const tS = performance.now()
  for (let i = 0; i < 120; i++) m.advance(1)
  const settleStepAvgMs = (performance.now() - tS) / 120
  const posts = m.parts.filter((i) => i.kind === 'post' && i.f === 0)
  const targets = posts.slice(0, 4)
  const tB = performance.now()
  for (const p of targets) { m.begin(p); m.strike(true); m.pause() }
  const strikeAvgMs = targets.length ? (performance.now() - tB) / targets.length : 0
  const samples = []
  const t1 = performance.now()
  for (let i = 0; i < 600; i++) {
    const a = performance.now()
    m.advance(1)
    samples.push(performance.now() - a)
  }
  const sim600TotalMs = performance.now() - t1
  samples.sort((a, b) => a - b)
  const snapT = performance.now()
  const snap = m.snapshot()
  const snapMs = performance.now() - snapT
  const row = {
    site, floors: m.site.floors, items: m.items.length, parts: m.parts.length,
    buildMs: +buildMs.toFixed(1), settleStepAvgMs: +settleStepAvgMs.toFixed(3),
    strikeAvgMs: +strikeAvgMs.toFixed(2), sim600TotalMs: +sim600TotalMs.toFixed(1),
    stepP50Ms: +samples[300].toFixed(3), stepP95Ms: +samples[570].toFixed(3),
    stepMaxMs: +samples[599].toFixed(2), snapshotMs: +snapMs.toFixed(2),
    snapshotKB: Math.round(snap.data.byteLength / 1024), outCount: m.out.length,
  }
  results.push(row)
  console.log(JSON.stringify(row))
  m.free()
}
if (outFile) {
  fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true })
  fs.writeFileSync(outFile, JSON.stringify({ timestamp: new Date().toISOString(), env: 'node-local-cpu', results }, null, 2))
}
