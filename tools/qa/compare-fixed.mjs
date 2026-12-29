import fs from 'node:fs'
import assert from 'node:assert/strict'
const dir=process.argv[2]||'research-cache'
const read=name=>JSON.parse(fs.readFileSync(dir+'/'+name+'-fixed.json','utf8'))
const a=read('original'), b=read('port')
assert.equal(a.length,16)
assert.equal(a[13].count,10)
assert.equal(a[14].label,'settled')
assert.equal(a[15].count,9)
assert.deepEqual(b,a)
console.log('16 matching checkpoints including settlement and undo')
