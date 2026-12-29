import fs from 'node:fs'
export async function run({original,wait,ev,send,outDir}){
 const fixed=process.argv.includes('--fixed')
 const prefix=outDir+'/'+(original?'original':'port')+(fixed?'-fixed':'-collapse')
 const rows=[]
 const state=()=>ev('(({phase,count,damage,score,out})=>({phase,count,damage,score,out}))(M.__getState())')
 const shot=async name=>fs.writeFileSync(prefix+'-'+name+'.png',Buffer.from((await send('Page.captureScreenshot')).data,'base64'))
 const record=async(label)=>{
  const s=await state()
  rows.push({label,...s})
  console.log(label,s.phase,s.count,s.score)
  fs.writeFileSync(prefix+'.json',JSON.stringify(rows,null,2))
 }
 const settle=async()=>{
  await wait(420)
  for(let k=0;k<150;k++){
   const s=await state()
   if(s.phase==='idle'||s.phase==='done')return
   if(s.phase==='fall' && k===5)await shot('fall')
   await wait(100)
  }
 }
 await record('initial')
 outer:for(const [x,y] of [[100,520],[170,534],[239,548],[290,516],[265,532],[173,543],[244,542],[132,528],[151,515],[220,521],[100,460],[166,467],[232,475]]){
  for(let j=1;j<=5;j++){
   const id=await ev('M.__pickAt('+x+','+y+')')
   const key=original?id:id.normal?.split(':')[0]
   if(!key)break
   if(original){
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]})
    await wait(90)
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
   }else{
    await ev('M.__canvasEvent("pointerdown",'+x+','+y+')')
    await wait(90)
    await ev('M.__canvasEvent("pointerup",'+x+','+y+')')
   }
   await settle()
   await record(key+' #'+j)
   const s=rows.at(-1)
   if(fixed && rows.length===14)break outer
   if(s.count>45||s.phase!=='idle')break outer
   if(s.out.includes(+key))break
  }
 }
 await wait(fixed?7500:2400);await record('settled');await shot('end')
 await ev("M.__trigger('undo')")
 await settle()
 await record('undo')
 await shot('undo')
}
