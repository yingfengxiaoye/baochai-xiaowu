// Replay the port with local Three r160, original baked atlases and the packaged WASM.
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execSync, execFileSync } from 'node:child_process'

const original=process.argv.includes('--original')
const compact=process.argv.includes('--compact')
const rapid=process.argv.includes('--rapid')
const adaptive=!process.argv.some(a=>a.startsWith('--density='))&&!compact
const density=Number(process.argv.find(a=>a.startsWith('--density='))?.split('=')[1]||1.25)
const timing=process.argv.includes('--timing')
const collapse=process.argv.includes('--collapse')
const gameDir=path.resolve(original ? fs.readdirSync('.').find(n=>n.startsWith('3ef878'))+'/game':'card-project/src/game')
const outDir = path.resolve('research-cache')
if(!original&&!fs.existsSync('research-cache/three-160-extract/package/build/three.module.js')){
  fs.mkdirSync('research-cache/three-160-extract',{recursive:true})
  execFileSync('tar',['-xf','research-cache/three-0.160.1.tgz','-C','research-cache/three-160-extract','package/build/three.module.js'])
}
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp', '.woff2': 'font/woff2' }
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  if (rel === '/') rel = '/index.html'
  if(!original && rel==='/index.html'){res.setHeader('Content-Type','text/html');return res.end('<meta name=viewport content="width=device-width"><style>canvas{width:390px;height:844px}body{margin:0;background:#f7f1e2}</style><canvas></canvas>')}
  const assets={'/three.js':'research-cache/three-160-extract/package/build/three.module.js','/r.wasm':'card-project/public/physics/rapier.wasm','/0.png':'research-cache/baked/tex-atlas-0.png','/1.png':'research-cache/baked/tex-atlas-1.png'}
  const f = assets[rel] || path.join(gameDir, rel)
  if ((!Object.hasOwn(assets,rel) && !f.startsWith(gameDir+path.sep)) || !fs.existsSync(f)) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream' })
  if(original && rel==='/main.js')return res.end(fs.readFileSync(f,'utf8')+'\nwindow.M={__getState:()=>({phase,count:m.out.length,damage:damagePercent(),score:points(),out:m.out.slice()}),__pickAt:(x,y)=>world.pick(x,y,false)?.id,__trigger: id=>document.getElementById(id).click()}')
  fs.createReadStream(f).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const profile = path.join(outDir, 'chrome-tap-' + process.pid)
fs.rmSync(profile, { recursive: true, force: true })
const proc = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--ignore-gpu-blocklist', '--remote-debugging-port=0', '--window-size=390,844', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })
let ws
try {
  const pf = path.join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 100 && !fs.existsSync(pf); i++) await new Promise((r) => setTimeout(r, 100))
  const dp = Number(fs.readFileSync(pf, 'utf8').split('\n')[0])
  const targets = await (await fetch(`http://127.0.0.1:${dp}/json/list`)).json()
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  let id = 0; const pending = new Map()
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(m.error) : p.res(m.result) } }
  const send = (method, params = {}) => new Promise((res, rej) => { const mid = ++id; pending.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method, params })) })
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 1200)); return r.result.value }
  await send('Page.enable'); await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: compact?343:390, height: compact?250:844, deviceScaleFactor: rapid?2:1, mobile: true })
  await send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/index.html#sandbox` })
  const wait=ms=>new Promise(r=>setTimeout(r,ms))
  if(original){
    for(let k=0;k<150;k++){
      await wait(100)
      if(await ev("!!window.M && document.getElementById('loading').hidden"))break
    }
    await ev("document.getElementById('start').click();document.getElementById('confirmIntro').click()")
  }else{
  await wait(500)
  await ev(`(async()=>{
    const T=await import('/three.js'), load=n=>import('/port/'+n+'.js')
    const {setThreeContext,registerThreeExtra}=await load('three-context')
    setThreeContext({...T,WebGLRenderer:class extends T.WebGLRenderer{constructor(opts){super({...opts,canvas:document.querySelector("canvas")})}}})
    ;(await load('rounded-box')).installRoundedBox(T,registerThreeExtra)
    const canvasNode=document.querySelector('canvas')
    const opts={canvasNode,width:${compact?343:390},height:${compact?250:844},pixelRatio:${compact?1:density},frameDelayMs:${compact?50:24}};canvasNode.style.width=opts.width+"px";canvasNode.style.height=opts.height+"px"
    const host=(await load('host-shim')).createHost(opts)
    host.adaptive=${adaptive}
    ;(await load('stage-host')).setStageHost({...opts,get pixelRatio(){return host.pixelRatio},innerWidth:opts.width,innerHeight:opts.height,matchMedia:()=>({matches:false}),setWeather:()=>{}})
    await (await load('physics')).initPhysics(async i=>WebAssembly.instantiate(await (await fetch('/r.wasm')).arrayBuffer(),i))
    ;(await load('baked-assets-data')).default.texPages.forEach((p,i)=>p.url='/'+i+'.png')
    await (await load('baked-textures')).loadBakedTextures(T)
    window.hud=await import("/port-ui/hud-snapshot.js");window.H=host;host.__setPaused(false)
    window.M=(await load('main-port')).createMainController()
  })()`)
  await wait(800)
  await ev('M.__startSandboxDirect();M.__confirmStart()')
  }
  const snap=async name=>{
    const state=await ev('(({count,damage,streak,promptText,phase,score})=>({count,damage,streak,promptText,phase,score}))(M.__getState())')
    state.combo=original?'':await ev('hud.readHudSnapshot(H,M.__getState()).combo.counterText');console.log(name,state)
    fs.writeFileSync(outDir+'/'+(original?'original':'port')+'-'+name+'.png',Buffer.from((await send('Page.captureScreenshot')).data,'base64'))
    return state
  }
  await wait(1000)
  if(rapid){
    const name=original?'original':adaptive?'adaptive':'port-'+density
    const report={name,results:[]}
    if(!original)await ev(`H.afterFrame=()=>{hud.readHudSnapshot(H,M.__getState());window.frameTimes.push(performance.now())};window.frameTimes=[]`)
    await wait(1000)
    const capture=async suffix=>fs.writeFileSync(outDir+'/'+name+'-rapid-'+suffix+'.png',Buffer.from((await send('Page.captureScreenshot')).data,'base64'))
    await capture('start')
    for(const [x,y] of [[100,520],[170,534],[239,548]]){
      for(let k=0;k<3;k++){
        const start=performance.now()
        if(original)await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]})
        else await ev('M.__canvasEvent("pointerdown",'+x+','+y+')')
        await wait(46)
        if(original)await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
        else await ev('M.__canvasEvent("pointerup",'+x+','+y+')')
        await wait(Math.max(0,160-(performance.now()-start)))
        report.results.push(await ev('(({count,phase,score,out})=>[count,phase,score,out])(M.__getState())'))
      }
    }
    await wait(800)
    if(!original)report.frameMs=await ev('frameTimes.slice(1).map((v,i)=>Math.round(v-frameTimes[i])).sort((a,b)=>a-b)')
    if(!original)report.finalSize=await ev('[H.pixelRatio,document.querySelector("canvas").width,document.querySelector("canvas").height]')
    await capture('end')
    fs.writeFileSync(outDir+'/'+name+'-rapid.json',JSON.stringify(report,null,2))
    assert.deepEqual(report.results.map(r=>r[0]),[0,0,1,1,1,2,2,2,3])
    assert.deepEqual(report.results.at(-1),[3,'idle',450,[2,3,4]])
    console.log(name, report.results.map(r=>r[0]),report.results.at(-1),report.frameMs?.[Math.floor(report.frameMs.length/2)])
  }else if(compact){
    await snap('compact')
    const [x,y]=await ev('M.__listTargets(180).filter(i=>i.id===2).map(i=>[Math.round(i.x),Math.round(i.y)])[0]')
    for(let i=0;i<3;i++){
      await ev('M.__canvasEvent("pointerdown",'+x+','+y+');M.__canvasEvent("pointerup",'+x+','+y+')')
      await wait(650)
    }
    const hit=await snap('compact-hit')
    if(hit.count!==1)throw Error('compact pillar hit mismatch')
  }else if(timing){
    await ev(`window.trace=[];window.t0=performance.now();window.sampler=setInterval(()=>{
      const h=window.H?.document||document,p=h.getElementById("prompt")
      const {phase,count}=M.__getState()
      const pill=window.H?hud.readHudSnapshot(H,M.__getState()).pill?.segs.length:h.getElementById("diagram").querySelectorAll("g rect").length-1;const state=[phase,count,p.hidden?"":p.firstChild.textContent,Math.max(0,pill||0)]
      if(JSON.stringify(trace.at(-1)?.slice(1))!==JSON.stringify(state))trace.push([Math.round(performance.now()-t0),...state])
    },5)`)
    if(original)await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:100,y:520,id:1}]})
    else await ev('M.__canvasEvent("pointerdown",100,520)')
    await wait(800)
    if(original)await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    else await ev('M.__canvasEvent("pointerup",100,520)')
    await wait(600)
    const trace=await ev('clearInterval(sampler);trace');console.log(trace);fs.writeFileSync(outDir+'/'+(original?'original':'port')+'-timing.json',JSON.stringify(trace))
  }else if(collapse){
    await (await import('./collapse-sequence.mjs')).run({original,wait,ev,send,outDir})
  }else{
  await snap('start')
  if(original) await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:215,y:417,id:1}]})
  else await ev("M.__canvasEvent('pointerdown',215,417)")
  if(!process.argv.includes("--tap")) await wait(120)
  if(original) await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  else await ev("M.__canvasEvent('pointerup',215,417)")
  await wait(75)
  await snap('strike')
  await wait(1400)
  const hit=await snap('after')
  await ev("M.__trigger('undo')")
  await wait(800)
  const undo=await snap('undo')
  if(!original && fs.statSync(outDir+'/port-start.png').size<20000)throw Error('empty canvas')
  if(hit.count!==1||undo.count!==0)throw Error('strike / undo mismatch')
  }
} finally {
  try { if (ws) ws.close() } catch {}
  try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }) } catch {}
  server.close()
  try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
}


