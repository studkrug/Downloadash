// The original and estimated voice share one Web Audio clock. Decode only the next few seconds.
function createSoundPlayer(read,failed){
 let ctx,item,head=0,playing=false,epoch=0,at=0,timer,frame,compare=false
 const sources=new Set()
 const el=id=>document.getElementById('snd-'+id)
 const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
 const position=()=>playing&&at?clamp(ctx.currentTime-at,0,item.samples/item.rate):head
 const clock=n=>[Math.floor(n/60),Math.floor(n%60)].map(v=>String(v).padStart(2,'0')).join(':')
 function gain(i){
  if(compare)return i===0?1:0
  const [v,m]=item.levels.map((n,j)=>item.mute[j]||(item.solo>=0&&item.solo!==j)?0:n/100)
  return i===0?m:v-m
 }
 function paint(){
  if(!item||!el('play'))return
  const t=position(),d=item.samples/item.rate
  el('time').textContent=clock(t)+' / '+clock(d)
  el('play').textContent=playing?'Ⅱ':'▶'
  el('play').setAttribute('aria-label',playing?(lang==='en'?'Pause':'Пауза'):(lang==='en'?'Play':'Слушать'))
  for(let i=0;i<2;i++){
   el('seek'+i).value=t/d
   el('seek'+i).parentNode.style.setProperty('--pos',(t/d*100)+'%')
  }
 }
 function update(){
  if(!item||!el('play'))return
  for(const node of sources)node.g.gain.setTargetAtTime(gain(node.i),ctx.currentTime,.009)
  for(let i=0;i<2;i++){
   el('level'+i).disabled=compare
   el('level'+i).value=item.levels[i]
   el('value'+i).textContent=item.levels[i]+'%'
   el('mute'+i).disabled=el('solo'+i).disabled=compare
   el('mute'+i).setAttribute('aria-pressed',String(item.mute[i]))
   el('solo'+i).setAttribute('aria-pressed',String(item.solo===i))
   el('track'+i).classList.toggle('snd-off',!compare&&(item.mute[i]||!item.levels[i]||item.solo>=0&&item.solo!==i))
  }
  el('mix').setAttribute('aria-pressed',String(!compare))
  el('original').setAttribute('aria-pressed',String(compare))
  paint()
 }
 function pause(){
  head=position();playing=false;at=0;epoch++
  clearTimeout(timer);clearTimeout(frame)
  for(const node of sources){node.s.stop();node.s.disconnect();node.g.disconnect()}
  sources.clear();paint()
 }
 function tick(){
  if(!playing)return
  if(position()>=item.samples/item.rate){pause();head=0;paint();return}
  // The audio clock must also advance when Chromium suspends animation frames.
  paint();frame=setTimeout(tick,40)
 }
 async function start(){
  if(!item)return
  const token=++epoch
  if(head>=item.samples/item.rate)head=0
  playing=true
  try{
   ctx??=new AudioContext()
   await ctx.resume()
   if(epoch!==token)return
   let offset=Math.floor(head*item.rate)
   const pump=async()=>{
    if(token!==epoch||offset>=item.samples)return
    if(at&&offset/item.rate-position()>2.2){timer=setTimeout(pump,150);return}
    try{
     const pair=await read(item.key,offset)
     if(token!==epoch)return
     if(!pair[0].length||pair[0].length!==pair[1].length)throw Error('audio')
     const count=pair[0].length/2
     const buffers=pair.map(data=>{
      const b=ctx.createBuffer(2,count,item.rate)
      const l=b.getChannelData(0),r=b.getChannelData(1)
      for(let j=0;j<count;j++){l[j]=data[2*j];r[j]=data[2*j+1]}
      return b
     })
     if(!at||at+offset/item.rate<ctx.currentTime)at=ctx.currentTime+.04-offset/item.rate
     buffers.forEach((b,i)=>{
      const s=ctx.createBufferSource(),g=ctx.createGain(),entry={s,g,i}
      s.buffer=b;g.gain.value=gain(i);s.connect(g);g.connect(ctx.destination)
      s.onended=()=>{sources.delete(entry);s.disconnect();g.disconnect()}
      sources.add(entry);s.start(at+offset/item.rate)
     })
     offset+=count
     timer=setTimeout(pump,10)
    }catch{if(token===epoch){pause();failed()}}
   }
   tick();await pump()
  }catch{if(token===epoch){pause();failed()}}
 }
 function render(r){
  if(item!==r){pause();head=0;compare=false;item=r}
  if(!r)return
  el('play').onclick=()=>playing?pause():start()
  el('original').onclick=()=>{compare=true;update()}
  el('mix').onclick=()=>{compare=false;update()}
  for(let i=0;i<2;i++){
   el('mute'+i).onclick=()=>{r.mute[i]=!r.mute[i];if(r.solo===i)r.solo=-1;update()}
   el('solo'+i).onclick=()=>{r.solo=r.solo===i?-1:i;if(r.solo===i)r.mute[i]=false;update()}
   el('level'+i).oninput=e=>{r.levels[i]=Number(e.target.value);update()}
   el('seek'+i).oninput=e=>{
    const v=Number(e.target.value),resume=playing
    pause();head=v*r.samples/r.rate;paint();if(resume)start()
   }
   const canvas=el('wave'+i),g=canvas.getContext('2d')
   const n=r.peaks.length/2,peak=r.peaks.reduce((a,b)=>Math.max(a,b),.001)
   g.fillStyle=getComputedStyle(canvas).color
   for(let j=0;j<320;j++){
    let h=0
    for(let k=Math.floor(j*n/320);k<Math.ceil((j+1)*n/320);k++)h=Math.max(h,r.peaks[2*k+i])
    h=Math.max(1,Math.sqrt(h/peak)*46);g.fillRect(j*3,48-h,2,h*2)
   }
  }
  update()
 }
 return {render,pause}
}
