const fs=require('node:fs/promises')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
function registerSound({ipcMain,window,dialog,app,shell,converter,bin,ffmpeg,ffprobe,downloadDir}){
 let engine,active,folder=null,life=new AbortController(),inspection
 const results=new Map(),outputs=new Map()
 const send=msg=>{
  const owner=window()?.webContents
  if(owner&&!owner.isDestroyed())owner.send('sound-progress',msg)
 }
 function get(){
  if(!engine)engine=require('./engine.cjs').createEngine({bin,cache:path.join(app.getPath('userData'),'sound'),ffmpeg,ffprobe,notify:send})
  return engine
 }
 const errorCode=e=>({ENOSPC:'space',ENOENT:'missing',EPERM:'write',EACCES:'write'}[e.code]||
   (['space','engine','cancel','model','missing-model','integrity','selection','different','noaudio','write','missing','length','incomplete','codec','silent','tool','timeout','unsupported'].includes(e.message)?e.message:'network'))
 async function schedule(fn){
  if(active)throw Error('busy')
  const controller=new AbortController()
  const job=active={controller}
  job.done=Promise.resolve().then(()=>fn(controller.signal))
  try{return await job.done}finally{active=null}
 }
 async function discard(ids){
  for(const id of ids){
   const item=results.get(id)
   if(!item)continue
   results.delete(id)
   await fs.rm(item.stage,{recursive:true,force:true,maxRetries:4}).catch(()=>{})
  }
 }
 const actions={
  async status(){
   if(!inspection)inspection=get().capabilities(life.signal).finally(()=>{inspection=null})
   return inspection
  },
  async model(mode){
   const {models}=require('./engine.cjs')
   if(!Object.hasOwn(models,mode))throw Error('model')
   const pack=models[mode]
   return {ready:!!await get().locate(mode,life.signal),bytes:pack.bytes,name:pack.file}
  },
  async pack(){return schedule(signal=>get().installGPU(signal))},
  async folder(reset){
   if(active)return folder
   if(reset)folder=null
   else{
    const choice=await dialog.showOpenDialog(window(),{properties:['openDirectory','createDirectory'],defaultPath:folder||downloadDir()})
    if(!choice.canceled)folder=choice.filePaths[0]
   }
   return folder
  },
  async start({mode,jobs,source}){
   if(!Array.isArray(jobs)||!jobs.length||new Set(jobs.map(j=>j.id)).size!==jobs.length)throw Error('selection')
   return schedule(async signal=>{
    if(source==='local'){
     const choice=await dialog.showOpenDialog(window(),{properties:['openFile'],filters:[{name:'ONNX',extensions:['onnx']}]})
     if(choice.canceled)return {cancelled:true}
     source=choice.filePaths[0]
    }else if(source!=='download')source=null
    const model=await get().prepare(mode,source,signal)
    for(const job of jobs){
     if(signal.aborted)break
     const id=job.id,emit=status=>send({...status,id})
     try{
      const started=Date.now()
      emit({stage:'checking'})
      const file=await converter.soundSource(id,job.stream,signal)
      const r=await get().separate(file,mode,model,folder,signal,emit)
      const key=randomUUID()
      results.set(key,r)
      emit({stage:'ready',key,peaks:r.peaks,samples:r.samples,rate:r.rate,device:r.gpu?'gpu':'cpu',elapsed:(Date.now()-started)/1000,speech:r.speech})
     }catch(e){if(!signal.aborted)emit({stage:'error',code:errorCode(e)})}
    }
    return {cancelled:signal.aborted}
   })
  },
  async read({key,offset}){
   const item=results.get(key)
   if(!item)throw Error('missing')
   return get().read(item,offset)
  },
  async save(jobs){
   if(!Array.isArray(jobs)||!jobs.length||jobs.some(j=>!results.has(j.key)))throw Error('selection')
   return schedule(async signal=>{
    for(const job of jobs){
     if(signal.aborted)break
     const key=job.key
     try{
      await get().save(results.get(key),job,folder,signal,({stage,file,name})=>{
       if(file){
        const output=randomUUID()
        outputs.set(output,file)
        send({key,stage,output,name})
       }else send({stage,key})
      })
      results.get(key).saved=true
      send({key,stage:'saved'})
     }catch(e){if(!signal.aborted)send({key,stage:'save-error',code:errorCode(e)})}
    }
    return {cancelled:signal.aborted}
   })
  },
  async reveal(id){
   const file=outputs.get(id)
   if(!file||!(await fs.stat(file).catch(()=>null))?.isFile())throw Error('missing')
   shell.showItemInFolder(file)
  },
  async clear(ids){
   if(!active&&Array.isArray(ids))await discard(ids)
  },
  async cancel(){active?.controller.abort()}
 }
 ipcMain.handle('sound',async(event,action,payload)=>{
  if(!window()||event.sender!==window().webContents||event.senderFrame!==event.sender.mainFrame||!Object.hasOwn(actions,action))
   throw Error('window')
  try{return {data:await actions[action](payload)}}catch(e){return {error:active?.controller.signal.aborted||e.name==='AbortError'?'cancel':errorCode(e)}}
 })
 async function stop(){
  active?.controller.abort()
  await active?.done?.catch(()=>{})
 }
 async function dispose(){
  life.abort();life=new AbortController()
  await stop()
  await discard([...results.keys()])
  folder=null;outputs.clear()
 }
 return {busy:()=>!!active,stop,dispose,hasResults:()=>Array.from(results.values()).some(r=>!r.saved),hasCache:()=>results.size>0}
}
module.exports={registerSound}
