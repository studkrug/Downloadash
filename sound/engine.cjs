// Loaded on the first visit to Sound. No network or native modules on normal startup.
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {spawn}=require('node:child_process')
const {randomUUID,createHash}=require('node:crypto')
const {createInterface}=require('node:readline')
const {fileDigest,fingerprint}=require('../file-identity.cjs')
const {publish}=require('../page-image-files.cjs')
const models=require('./models.json'),packages=require('./windows-pack.json')
const win=process.platform==='win32'
const formats=['wav','mp3','m4a']
const fail=code=>{throw Error(code)}
const stamp=async f=>fingerprint(await fs.stat(f,{bigint:true}))
const exists=async f=>!!(await fs.stat(f).catch(()=>null))?.isFile()
const free=async(dir,n)=>{
 const s=await fs.statfs(dir).catch(()=>null)
 if(s&&s.bavail*s.bsize<n+32e6)fail('space')
}
function command(binary,args,{cwd,signal,line,timeout,firstStepMs,background=false}={}){
 return new Promise((resolve,reject)=>{
  signal?.throwIfAborted()
  const child=spawn(binary,args,{cwd,windowsHide:true,stdio:['ignore','pipe','pipe']})
  if(background&&child.pid)try{os.setPriority(child.pid,os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
  let errors='',timed=false
  const stop=()=>child.kill('SIGKILL')
  let timer
  const arm=ms=>{
   clearTimeout(timer)
   if(ms)timer=setTimeout(()=>{timed=true;stop()},ms)
  }
  arm(timeout)
  signal?.addEventListener('abort',stop,{once:true})
  const lines=createInterface({input:child.stdout})
  lines.on('line',s=>{
   if(firstStepMs){
    if(s==='ready'||/^step 1 /.test(s))arm(firstStepMs)
    if(/^step 2 /.test(s))arm(0)
   }
   line?.(s)
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data',s=>{errors=(errors+s).slice(-4096)})
  child.once('error',()=>reject(Error('tool')))
  child.once('close',code=>{
   clearTimeout(timer);signal?.removeEventListener('abort',stop)
   if(signal?.aborted)return reject(Error('cancel'))
   if(timed||code!==0)return reject(Error(timed?'timeout':/no space left|storage|disk full/i.test(errors)?'space':'engine'))
   resolve()
  })
 })
}
async function download(record,file,signal,notify){
 const response=await fetch(record.url,{signal:AbortSignal.any([signal,AbortSignal.timeout(1800000)]),credentials:'omit',referrerPolicy:'no-referrer'})
 if(!response.ok||new URL(response.url).protocol!=='https:')fail('network')
 const hash=createHash('sha256')
 const f=await fs.open(file,'wx')
 let bytes=0,last=-1
 try{
  for await(const data of response.body){
   bytes+=data.length
   if(bytes>record.bytes)fail('integrity')
   hash.update(data)
   await f.writeFile(data)
   const percent=Math.floor(100*bytes/record.bytes)
   if(percent!==last)notify(last=percent)
  }
  if(bytes!==record.bytes||hash.digest('hex')!==record.hash)fail('integrity')
 }finally{await f.close()}
}
function createEngine({bin,cache,ffmpeg,ffprobe,notify}){
 const cpu=path.join(bin,'sound'),exe=path.join(cpu,win?'separate.exe':'separate')
 const work=path.join(cache,'jobs'),packs=path.join(cache,'models')
 const gpuCache=path.join(cache,'cuda-1.24.4')
 const verified=new Map()
 const init=(async()=>{
  await fs.mkdir(packs,{recursive:true})
  await fs.mkdir(work,{recursive:true})
  // Dedicated cache only. UUIDs are generated below, never supplied by the renderer.
  const entries=await fs.readdir(work,{withFileTypes:true})
  for(const d of entries)if(d.isDirectory()&&/^job-[a-f0-9-]{36}$/.test(d.name))
   await fs.rm(path.join(work,d.name),{recursive:true,force:true,maxRetries:2}).catch(()=>{})
 })()
 const runtimes=win?[path.join(bin,'sound-gpu'),gpuCache]:[cpu]
 async function valid(file,hash,signal,cacheLibrary=false){
  try{
   const before=await stamp(file)
   // Model files can be replaced in the same filesystem timestamp tick.
   // Always verify their contents before they reach the native worker.
   if(cacheLibrary&&verified.get(file)===hash+before)return true
   if(await fileDigest(file,signal)!==hash||before!==await stamp(file))return false
   if(cacheLibrary)verified.set(file,hash+before)
   return true
  }catch{signal?.throwIfAborted();return false}
 }
 async function trustedGPU(dir,signal){
  if(!win)return process.arch==='arm64'&&process.platform==='darwin'
  if(!await exists(path.join(dir,'onnxruntime_providers_cuda.dll')))return false
  const expected=new Map(packages.flatMap(p=>Object.entries(p.files).map(([f,h])=>[path.basename(f),h])))
  const content=await fs.readdir(dir,{withFileTypes:true})
  if(content.some(f=>!f.isFile()||!expected.has(f.name)))return false
  for(const [f,h] of expected)if(!await valid(path.join(dir,f),h,signal,true))return false
  return true
 }
 const cooled=new Set()
 const slowFile=mode=>path.join(cache,'coreml-'+os.release()+'-'+models[mode].hash+'.slow')
 async function slow(mode){
  if(process.platform!=='darwin')return false
  const mark=await fs.stat(slowFile(mode)).catch(()=>null)
  return cooled.has(mode)||!!(mark&&Date.now()-mark.mtimeMs<24*3600*1000)
 }
 async function accelerated(mode,signal){
  if(await slow(mode))return null
  for(const dir of runtimes){
   if(!await trustedGPU(dir,signal))continue
   try{
    await command(exe,[dir,mode,'probe'],{signal,timeout:14000})
    return dir
   }catch{signal?.throwIfAborted()}
  }
  return null
 }
 async function capabilities(signal){
  await init
  if(!await exists(exe))fail('tool')
  const nvidia=win&&await exists(path.join(process.env.SystemRoot,'System32','nvcuda.dll'))
  const acceleratedMusic=!!await accelerated('kim',signal)
  const acceleratedSpeech=(win&&acceleratedMusic)||!!await accelerated('bandit',signal)
  const installed=win&&await Promise.all(runtimes.map(d=>exists(path.join(d,'onnxruntime_providers_cuda.dll'))))
  return {music:acceleratedMusic,speech:acceleratedSpeech,offer:!!nvidia&&!installed.some(Boolean),
    packBytes:packages.reduce((n,r)=>n+r.bytes,0)}
 }
 async function installGPU(signal){
  if(!win)fail('unsupported')
  await init;await free(cache,4.2e9)
  const temp=await fs.mkdtemp(path.join(cache,'cuda-install-'))
  const stage=path.join(temp,'verified')
  const tar=path.join(process.env.SystemRoot,'System32','tar.exe')
  const total=packages.reduce((n,p)=>n+p.bytes,0)
  let done=0
  try{
   await fs.mkdir(stage)
   for(const p of packages){
    const archive=path.join(temp,'pack.zip')
    await download(p,archive,signal,v=>notify({stage:'pack',percent:Math.floor((done*100+p.bytes*v)/total)}))
    const files=Object.keys(p.files)
    await command(tar,['-xf',archive,'-C',stage,'--strip-components',String(files[0].split('/').length-1),...files],{signal,timeout:240000})
    await fs.unlink(archive);done+=p.bytes
   }
   if(!await trustedGPU(stage,signal))fail('integrity')
   signal.throwIfAborted()
   await fs.rename(stage,gpuCache)
  }finally{await fs.rm(temp,{recursive:true,force:true,maxRetries:3}).catch(()=>{})}
  return capabilities(signal)
 }
 async function locate(mode,signal){
  await init
  const spec=models[mode]
  for(const file of [path.join(bin,'sound-models',spec.file),path.join(packs,spec.hash+'.onnx')]){
   if(await valid(file,spec.hash,signal))return file
  }
  return null
 }
 async function prepare(mode,source,signal){
  if(!Object.hasOwn(models,mode))fail('mode')
  const spec=models[mode],existing=await locate(mode,signal)
  if(existing)return existing
  if(!source)fail('missing-model')
  await free(packs,spec.bytes)
  const dest=path.join(packs,spec.hash+'.onnx'),part=path.join(packs,randomUUID()+'.part')
  try{
   if(source==='download'){
    await download(spec,part,signal,percent=>notify({stage:'model',percent}))
   }else{
    if((await fs.stat(source)).size!==spec.bytes)fail('integrity')
    await fs.copyFile(source,part,fs.constants.COPYFILE_EXCL)
    if(!await valid(part,spec.hash,signal))fail('integrity')
   }
   signal.throwIfAborted()
   await fs.rename(part,dest)
   return dest
  }finally{await fs.unlink(part).catch(()=>{})}
 }
 async function separate(file,mode,model,dir,signal,emit){
  await init
  const stream=file.info.audios.find(a=>a.index===file.stream)
  if(!stream)fail('noaudio')
  const rate=mode==='bandit'?48000:44100
  const outputRate=+stream.sample_rate===48000?48000:44100
  const seconds=Number(stream.duration)||file.info.duration
  await free(work,seconds*rate*16)
  const stage=path.join(work,'job-'+randomUUID())
  await fs.mkdir(stage)
  let ok=false
  try{
   emit({stage:'decode'})
   const pcm=path.join(stage,'input.raw')
   const voice=path.join(stage,'voice.raw')
   await command(ffmpeg,['-nostdin','-v','error','-xerror','-protocol_whitelist','file','-format_whitelist',require('../converter.cjs').inputOptions[3],'-i',file.path,
    '-map','0:'+stream.index,'-vn','-ar',String(rate),'-ac','2','-f','f32le','-n',pcm],{signal,background:true})
   let bytes=(await fs.stat(pcm)).size
   if(!bytes||bytes%8)fail('codec')
   if(seconds&&seconds-bytes/8/rate>Math.max(1,seconds*.02))fail('incomplete')
   let samples=bytes/8
   const target=Number(stream.duration_ts)
   const exact=['aac','pcm_s16le','pcm_s24le','pcm_f32le','flac','alac'].includes(stream.codec_name)&&stream.time_base==='1/'+stream.sample_rate&&target>0
   if(exact&&samples>target*rate/stream.sample_rate&&samples-target*rate/stream.sample_rate<2049){
    samples=Math.ceil(target*rate/stream.sample_rate)
    await fs.truncate(pcm,samples*8)
   }
   const finalFrames=exact&&+stream.sample_rate===outputRate&&Math.abs(samples*outputRate/rate-target)<2?target:Math.round(samples*outputRate/rate)
   await free(work,samples*8)
   let gpu=await accelerated(mode,signal)
   async function run(){
    let start=0
    const device=gpu?'gpu':'cpu'
    emit({stage:'load',device})
    // Core ML can initialize successfully but execute this graph much slower than CPU.
    // Bound initial compilation and the first two blocks, never the track duration.
    const guard=gpu&&process.platform==='darwin'?{timeout:25000,firstStepMs:10000}:{}
    await command(exe,[gpu||cpu,mode,device,model],{signal,cwd:stage,background:true,...guard,line:s=>{
     if(s==='ready'){start=Date.now();emit({stage:'active',device,percent:0})}
     const step=/^step (\d+) (\d+)$/.exec(s)
     if(!step)return
     const i=+step[1],n=+step[2]
     emit({stage:'active',device,percent:Math.min(99,Math.round(100*i/n)),
       left:i>=2&&start?Math.round((Date.now()-start)*(n-i)/i/1000):null})
    }})
   }
   try{await run()}catch(error){
    if(!gpu||signal.aborted||error.message==='space')throw error
    if(process.platform==='darwin'){
     cooled.add(mode)
     await fs.writeFile(slowFile(mode),'slow',{flag:'wx'}).catch(async e=>{
      if(e.code==='EEXIST')await fs.utimes(slowFile(mode),new Date(),new Date()).catch(()=>{})
     })
     emit({stage:'fallback',reason:error.message})
    }
    gpu=null;await run()
   }
   if((await fs.stat(voice)).size!==samples*8)fail('length')
   if(await stamp(file.path)!==file.stamp)fail('different')
   signal.throwIfAborted()
   const raw=await fs.readFile(path.join(stage,'peaks.raw'))
   const maxBins=1600,values=raw.length/8
   const peaks=new Float32Array(Math.min(maxBins,values)*2)
   for(let i=0;i<values;i++){
    const j=2*Math.floor(i*(peaks.length/2)/values)
    for(let c=0;c<2;c++)peaks[j+c]=Math.max(peaks[j+c],raw.readFloatLE(i*8+c*4))
   }
   ok=true
   return {stage,pcm,voice,samples,rate,outputRate,finalFrames,peaks,gpu:!!gpu,
     folder:dir||path.dirname(file.path),base:path.parse(file.path).name,speech:['bandit','mrx'].includes(mode)}
  }finally{if(!ok)await fs.rm(stage,{recursive:true,force:true,maxRetries:3}).catch(()=>{})}
 }
 async function read(result,offset){
  if(!Number.isSafeInteger(offset)||offset<0||offset>=result.samples)fail('offset')
  const bytes=Math.min(2*result.rate,result.samples-offset)*8
  return Promise.all([result.pcm,result.voice].map(async file=>{
   const f=await fs.open(file,'r')
   try{
    const b=Buffer.alloc(bytes)
    if((await f.read(b,0,bytes,offset*8)).bytesRead!==bytes)fail('length')
    return new Float32Array(b.buffer,b.byteOffset,bytes/4)
   }finally{await f.close()}
  }))
 }
 async function save(result,{tracks,format,levels,lang},folder,signal,emit){
  if(!formats.includes(format)||!Array.isArray(tracks)||!tracks.length||tracks.length>3||
    !tracks.every(x=>[0,1,2].includes(x))||new Set(tracks).size!==tracks.length||
    !Array.isArray(levels)||levels.length!==2||!levels.every(v=>Number.isFinite(v)&&v>=0&&v<=1))fail('selection')
  if(tracks.includes(2)&&!levels.some(Boolean))fail('silent')
  const names=lang==='en'?(result.speech?['Speech','Background','Mix']:['Vocals','Music','Mix']):
   result.speech?['Речь','Фон','Микс']:['Вокал','Музыка','Микс']
  const dir=folder||result.folder
  const estimate=result.finalFrames*(format==='wav'?8:1)
  await free(dir,estimate*(tracks.length+1))
  const stage=await fs.mkdtemp(path.join(dir,'.downloadash-audio-'))
  const files=[]
  try{
   for(const track of tracks){
    const [v,m]=track===2?levels:track===0?[1,0]:[0,1]
    const pathOut=path.join(stage,track+'.'+format)
    const input=['-f','f32le','-ar',String(result.rate),'-ac','2','-i']
    const codec=format==='wav'?['-c:a','pcm_f32le','-rf64','auto']:['-c:a',format==='mp3'?'libmp3lame':'aac','-b:a',format==='mp3'?'320k':'256k']
    const mix='[0:a]volume='+m+':precision=float[a];[1:a]volume='+(v-m)+':precision=float[b];[a][b]amix=inputs=2:normalize=0:duration=shortest,aresample='+result.outputRate+',atrim=end_sample='+result.finalFrames
    const filter=mix+(format==='wav'?'':',alimiter=limit=0.98:level=0:latency=1')
    emit({stage:'save',track})
    await command(ffmpeg,['-v','error','-nostdin',...input,result.pcm,...input,result.voice,'-filter_complex',filter,...codec,'-n',pathOut],{signal,background:true})
    const meta=await require('../converter.cjs').probe(ffprobe,pathOut,'audio',signal)
    const tolerance=format==='wav'?1.5/result.outputRate:.15
    if(!meta.audio||Math.abs(meta.duration-result.finalFrames/result.outputRate)>tolerance)fail('length')
    files.push({pathOut,name:result.base+' — '+names[track]+'.'+format})
   }
   for(const f of files){
    signal.throwIfAborted()
    const name=await publish(dir,f.name,f.pathOut)
    emit({stage:'published',file:path.join(dir,name),name})
   }
  }finally{await fs.rm(stage,{recursive:true,force:true,maxRetries:3}).catch(()=>{})}
 }
 return {capabilities,installGPU,locate,prepare,separate,read,save}
}
module.exports={createEngine,models,command}
