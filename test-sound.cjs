const test=require('node:test')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs/promises')
const os=require('node:os')
const {registerSound}=require('./sound/ipc.cjs')
const {createEngine,models,command}=require('./sound/engine.cjs')
const {createHash}=require('node:crypto')
async function fixture(t){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'downloadash-audio-test-'))
 t.after(()=>fs.rm(dir,{recursive:true,force:true,maxRetries:5}))
 return dir
}
test('first use accepts only pinned bytes and does not fetch again on a cache hit',async t=>{
 const cache=await fixture(t),data=Buffer.from('isolated test')
 const spec={file:'test.onnx',bytes:data.length,hash:createHash('sha256').update(data).digest('hex')}
 models.fixture=spec
 t.after(()=>delete models.fixture)
 const env=createEngine({cache,bin:cache,notify:()=>{}})
 assert.equal(await env.locate('fixture'),null)
 const file=path.join(cache,'test.onnx')
 await fs.writeFile(file,Buffer.alloc(data.length))
 await assert.rejects(env.prepare('fixture',file,new AbortController().signal),/integrity/)
 assert.deepEqual(await fs.readdir(path.join(cache,'models')),[])
 await fs.writeFile(file,data)
 const p=await env.prepare('fixture',file,new AbortController().signal)
 assert.deepEqual(await fs.readFile(p),data)
 assert.equal(await env.prepare('fixture','download',new AbortController().signal),p)
 await fs.writeFile(p,Buffer.alloc(data.length))
 assert.equal(await env.locate('fixture'),null)
})
test('audio reads are bounded and allow only valid offsets',async t=>{
 const cache=await fixture(t),env=createEngine({cache,bin:cache})
 const pcm=path.join(cache,'a.raw'),voice=path.join(cache,'b.raw')
 const data=new Float32Array(2*10*44100)
 data[100]=.75
 for(const file of [pcm,voice])await fs.writeFile(file,Buffer.from(data.buffer))
 const item={pcm,voice,samples:data.length/2,rate:44100}
 const [x,y]=await env.read(item,50)
 assert.equal(x.length,44100*4);assert.equal(x[0],.75);assert.equal(y[0],.75)
 for(const i of [-1,0.5,item.samples,Infinity])await assert.rejects(env.read(item,i),/offset/)
 await assert.rejects(env.save(item,{tracks:[2],format:'wav',levels:[0,0]}),/silent/)
 await assert.rejects(env.save(item,{tracks:[0],format:'../bad',levels:[1,1]}),/selection/)
})
test('ignore foreign windows, arbitrary paths and repeated IDs',async t=>{
 const cache=await fixture(t)
 let handle
 const wc={mainFrame:{},isDestroyed:()=>false,send:()=>{}}
 const svc=registerSound({ipcMain:{handle:(_,fn)=>handle=fn},app:{getPath:()=>cache},window:()=>({webContents:wc}),bin:cache})
 const e={sender:wc,senderFrame:wc.mainFrame}
 await assert.rejects(handle({...e,senderFrame:{}},'status'),/window/)
 await assert.rejects(handle(e,'__proto__'),/window/)
 assert.equal((await handle(e,'read',{key:'C:/some.wav',offset:0})).error,'missing')
 assert.equal((await handle(e,'start',{jobs:[{id:'a'},{id:'a'}]})).error,'selection')
 assert.equal((await handle(e,'save',[{key:'unknown'}])).error,'selection')
 assert.equal(svc.busy(),false)
 await svc.dispose()
})
test('worker and model failure never silently produce a successful output',async t=>{
 const cache=await fixture(t),env=createEngine({bin:cache,cache})
 await assert.rejects(env.capabilities(new AbortController().signal),/tool/)
 await assert.rejects(env.prepare('not-a-model','download',new AbortController().signal),/mode/)
})
test('slow acceleration times out only during startup or the first two blocks',async()=>{
 const run=body=>command(process.execPath,['-e',body],{timeout:5000,firstStepMs:350})
 await assert.rejects(run("console.log('ready');setTimeout(()=>{},5000)"),/timeout/)
 await assert.rejects(run("console.log('ready');console.log('step 1 4');setTimeout(()=>{},5000)"),/timeout/)
 await run("console.log('ready');console.log('step 1 4');console.log('step 2 4');setTimeout(()=>console.log('step 4 4'),600)")
})
