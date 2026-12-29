import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
for (const root of ['src','opencard/src']) {
 const {createHost}=await import('../../card-project/'+root+'/game/port/host-shim.js')
 const h=createHost({frameDelayMs:5})
 const {readHudSnapshot}=await import('../../card-project/'+root+'/game/port-ui/hud-snapshot.js')
 const plus=h.document.getElementById('plus')
 plus.hidden=false
 plus.textContent='+100'
 assert.equal(readHudSnapshot(h,{}).plus.hidden,false)
 plus.shownAt-=1300
 assert.equal(readHudSnapshot(h,{}).plus.hidden,true)
 plus.textContent='+100'
 assert.equal(readHudSnapshot(h,{}).plus.hidden,false)
 const q=createHost({pixelRatio:1.25})
 q.adaptive=true
 const ratios=[]
 q.window.addEventListener('resize',()=>ratios.push(q.pixelRatio))
 let now=1
 const simulate=(gap,n)=>{for(let i=0;i<n;i++)q.__sampleQuality(now+=gap)}
 simulate(40,10) // warmup
 simulate(40,45*5) // ramp up to 2.5 ceiling
 assert.deepEqual(ratios,[1.5,1.75,2,2.25,2.5])
 simulate(80,8) // slowLimit=42+34=76 -> step down 0.5
 simulate(80,8) // step down 0.5 again and lock at minPixelRatio=1.5
 simulate(40,100) // locked, no bounce back
 assert.deepEqual(ratios,[1.5,1.75,2,2.25,2.5,2,1.5])
 q.__destroy()
 // Card-face regression: 48ms frames at frameDelayMs=32 must NOT downgrade/lock to 1.25
 const card=createHost({width:343,height:373,pixelRatio:3,frameDelayMs:32,maxPixelRatio:3.25,minPixelRatio:1.75,maxPixels:2000000})
 card.adaptive=true
 const cardRatios=[]
 card.window.addEventListener('resize',()=>cardRatios.push(card.pixelRatio))
 let cNow=1
 for(let i=0;i<40;i++)card.__sampleQuality(cNow+=48)
 assert.deepEqual(cardRatios,[])
 assert.equal(card.pixelRatio,3)
 card.__destroy()
 let frames=0, paints=0
 h.afterFrame=()=>{paints++}
 const tick=()=>{frames++;h.requestAnimationFrame(tick)}
 h.__setPaused(false)
 h.requestAnimationFrame(tick)
 for(let i=0;i<3;i++){
   h.__setPaused(true)
   const n=frames
   await wait(35)
   assert.equal(frames,n)
   h.__setPaused(false)
   await wait(45)
   assert.ok(frames>n)
   assert.equal(paints,frames)
 }
 h.__destroy()
 assert.equal(h.afterFrame,null)
 const n=frames
 await wait(30)
 assert.equal(frames,n)
 console.log(root,'3 pause/resume cycles passed')
}
