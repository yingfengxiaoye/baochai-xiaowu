// Unit tests for card lightweight structural collapse sim (runs exact project source).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const srcFile = path.resolve('card-project/src/game/shared/common/card-collapse.js')
const tmpFile = path.resolve('research-cache/.test-cache-card-collapse.mjs')
fs.mkdirSync(path.dirname(tmpFile), { recursive: true })
fs.writeFileSync(tmpFile, fs.readFileSync(srcFile))
const { CardCollapseSim } = await import('file:///' + tmpFile.replaceAll('\\', '/'))

const sim = new CardCollapseSim()
assert.equal(sim.phase, 'ready')
assert.equal(sim.getCandidates().length, 3)
assert.deepEqual(sim.getHud().candidates.map((c) => c.label), ['1', '2', '3'], 'sequential candidate labels 1,2,3')

const firstCand = sim.getCandidates()[0]
assert.ok(sim.strike(firstCand.id).ok)
assert.equal(sim.strike(firstCand.id).ok, false, 'busy lock rejects double click')
for (let i = 0; i < 120; i++) sim.update(1 / 60)
assert.ok(sim.damage >= 10, `first tap damage >=10%, got ${sim.damage}`)
const remainCands = sim.getHud().candidates
assert.ok(remainCands.length >= 2, 'candidates refreshed after first hit')
assert.deepEqual(remainCands.map((c) => c.label), remainCands.map((_, i) => String(i + 1)), 'refreshed labels sequential')

let guard = 0
while (sim.phase !== 'result' && guard++ < 2000) {
  if (sim.canStrike()) {
    const c = sim.getCandidates()[0]
    if (c) sim.strike(c.id)
  }
  sim.update(1 / 60)
}
assert.equal(sim.phase, 'result')
assert.equal(sim.resultTitle, '整栋下班！')
assert.ok(sim.damage >= 68)

// Bay failure: remove both front & back posts of left column -> chain collapse
sim.reset()
let sawBigCollapse = false
const off = sim.onEvent((ev, d) => { if (ev === 'collapse' && d.big) sawBigCollapse = true })
const leftCol = sim.parts.filter((p) => p.kind === 'post' && p.floor === 0 && p.x < -2)
sim.strike(leftCol[0].id)
for (let i = 0; i < 140; i++) sim.update(1 / 60)
assert.equal(sim.phase, 'ready')
assert.ok(sim.strike(leftCol[1].id).ok)
for (let i = 0; i < 240 && sim.phase !== 'result'; i++) sim.update(1 / 60)
assert.ok(sawBigCollapse, 'bay failure emitted big collapse')
assert.ok(sim.damage >= 50, `bay collapse damage >=50%, got ${sim.damage}`)
off()

sim.reset()
assert.equal(sim.damage, 0)
assert.equal(sim.hits, 0)
for (let i = 0; i < 200; i++) sim.update(1 / 60)
for (const p of sim.parts) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.rx))

console.log('CARD_SIM_TESTS_OK', JSON.stringify({ bayDamage: sim.damage, resetOk: true, labelsSequential: true }))
