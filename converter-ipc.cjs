const path=require('node:path')
const fs=require('node:fs/promises')
const {randomUUID}=require('node:crypto')
const {fileDigest,fingerprint}=require('./file-identity.cjs')
const {inputs,outputs,kindOf,supportsAvif,probe,convert,previewMedia}=require('./converter.cjs')

function registerConverter({ipcMain,window,dialog,shell,history,downloadDir,completedFile,pageImages,ffmpeg,ffprobe}) {
  const files=new Map(), byPath=new Map(), results=new Map()
  const thumbnails=new Map()
  const digests=new Map()
  let detailPreview, thumbJobs=0
  let destination=null, active=null, lifetime=new AbortController()
  const statFile=file=>fs.stat(file,{bigint:true})
  const filters=[{name:'Media',extensions:Object.values(inputs).flat()}]
  function handle(name,fn) {
    ipcMain.handle('converter-'+name,(event,...args)=>{
      if (!window() || event.sender!==window().webContents || event.senderFrame!==event.sender.mainFrame) throw Error('window')
      return fn(...args)
    })
  }
  function notify(value) { const wc=window()?.webContents; if(wc && !wc.isDestroyed()) wc.send('converter-progress',value) }
  async function inspect(value,signal,expectedStamp) {
    const file=await fs.realpath(value)
    const hint=kindOf(file)
    if(!hint) throw Error('format')
    const stat=await statFile(file)
    if(!stat.isFile() || !stat.size) throw Error('missing')
    const stamp=fingerprint(stat)
    if(expectedStamp && expectedStamp!==stamp) throw Error('different')
    const old=files.get(byPath.get(file))
    if(old?.stamp===stamp) return old.public
    const info=await probe(ffprobe,file,hint,signal)
    const {kind}=info
    signal.throwIfAborted()
    if(fingerprint(await statFile(file))!==stamp) throw Error('different')
    const cached=files.get(byPath.get(file))
    if(cached?.stamp===stamp) return cached.public
    const id=randomUUID()
    const entry={id,name:path.basename(file),kind,bytes:Number(stat.size),frames:info.multi,tracks:info.extra,
      alpha:info.alpha,avif:supportsAvif(info),audio:!!info.audio,duration:info.duration,
      audioStreams:info.audios.map(a=>({index:a.index,channels:a.channels,language:a.tags?.language,title:a.tags?.title}))}
    files.set(id,{path:file,kind,stamp,info,public:entry}); byPath.set(file,id)
    return entry
  }
  async function describe(paths,onItem,stamps) {
    const signal=lifetime.signal, items=[], issues=[]
    const unique=[...new Set(paths)]
    for(let start=0;start<unique.length;start+=3) {
      signal.throwIfAborted()
      const batch=unique.slice(start,start+3)
      const inspected=await Promise.allSettled(batch.map(file=>inspect(file,signal,stamps?.get(file))))
      inspected.forEach((v,i)=>{
        if(v.status==='fulfilled') {
          items.push(v.value)
          onItem?.(batch[i],v.value)
        } else issues.push({name:path.basename(batch[i]),code:v.reason.message})
      })
    }
    return {items,issues}
  }
  handle('card',async id=>{
    const source=await completedFile(window().webContents,id)
    return source?selectDownloads([source]):{items:[],issues:[{code:'missing'}]}
  })
  handle('batch',async id=>{
    const sources=pageImages.batchFiles(id)
    return sources.length?selectDownloads(sources):{items:[],issues:[{code:'missing'}]}
  })
  handle('browse',async mode=>{
    const filter=mode==='sound'?[{name:'Audio / Video',extensions:[...inputs.audio,...inputs.video]}]:filters
    const choice=await dialog.showOpenDialog(window(),{properties:['openFile','multiSelections'],filters:filter,defaultPath:downloadDir()})
    return describe(choice.canceled?[]:choice.filePaths)
  })
  handle('drop',paths=>Array.isArray(paths) && paths.length<=1000 && paths.every(p=>typeof p==='string' && path.isAbsolute(p))?describe(paths):{items:[],issues:[{code:'format'}]})
  handle('folder',async reset=>{
    if(reset) destination=null
    else {
      const chosen=await dialog.showOpenDialog(window(),{properties:['openDirectory','createDirectory'],defaultPath:destination||downloadDir()})
      if (!chosen.canceled) destination=chosen.filePaths[0]||destination
    }
    return destination
  })
  handle('library',({before,kind='',query=''}={})=>{
    if(kind!=='sound'&&!Object.hasOwn(inputs,kind)) kind=''
    const page=history().sources(Number.isSafeInteger(before)?before:Number.MAX_SAFE_INTEGER,kind,String(query).slice(0,256))
    return {...page,items:page.items.map(({id,name,bytes,finished,kind,file,digest})=>({id,name:file?path.basename(file):name,bytes,finished,kind:kind||kindOf(name),linked:!!digest}))}
  })
  async function historyFile(row,local,signal,reuseDigest=false) {
    if(!local) throw Error('missing')
    const file=await fs.realpath(local), stat=await statFile(file)
    if(!stat.isFile() || !stat.size) throw Error('missing')
    if(row.bytes && Number(stat.size)!==row.bytes) throw Error('different')
    const stamp=fingerprint(stat)
    let cached=digests.get(file)
    if(!reuseDigest || cached?.stamp!==stamp) {
      const digest=await fileDigest(file,signal)
      if(fingerprint(await statFile(file))!==stamp) throw Error('different')
      cached={stamp,digest}
      digests.set(file,cached)
      if(digests.size>128) digests.delete(digests.keys().next().value)
    }
    if(row.digest && row.digest!==cached.digest) throw Error('different')
    return {file,...cached}
  }
  async function findLegacy(row,names) {
    const root=downloadDir(), matching=[]
    for (const name of names) {
      if(!kindOf(name) || !(name===row.name || path.parse(name).name===row.name || name.startsWith(row.name+' ['))) continue
      const file=path.join(root,name)
      const s=await fs.stat(file).catch(()=>null)
      if(s?.isFile() && s.size===row.bytes) matching.push(file)
      if(matching.length>1) return null
    }
    return matching[0]
  }
  handle('preview-close',()=>detailPreview?.abort())
  handle('preview',async (id,mode)=>{
    if(!['thumb','still','clip'].includes(mode)) return {code:'format'}
    const thumb=mode==='thumb'
    if(thumb && thumbJobs>=2) return {code:'busy'}
    const controller=new AbortController()
    if(thumb) thumbJobs++
    else {detailPreview?.abort();detailPreview=controller}
    const signal=AbortSignal.any([controller.signal,lifetime.signal])
    try {
      let file
      if(Number.isSafeInteger(id)) {
        const row=history().source(id)
        if(!row) return {code:'missing'}
        if(!row.digest) return {code:'unverified'}
        const {file:real,stamp}=await historyFile(row,row.file,signal,thumb), hint=kindOf(real)
        if(!hint) return {code:'format'}
        file=files.get(byPath.get(real))
        if(file?.stamp!==stamp) file={path:real,stamp,kind:hint}
      } else {
        file=files.get(id)
        if(!file || fingerprint(await statFile(file.path))!==file.stamp) return {code:'missing'}
      }
      signal.throwIfAborted()
      const key=file.path+'\0'+file.stamp
      if(thumb && thumbnails.has(key)) return thumbnails.get(key)
      const info=file.info || await probe(ffprobe,file.path,file.kind,signal)
      const meta={kind:info.kind,width:info.video?.width,height:info.video?.height,duration:info.duration,frames:info.multi,
        targets:outputs[info.kind].filter(f=>(f!=='avif'||supportsAvif(info)) && (!outputs.audio.includes(f)||info.audio))}
      if(!info.video) return {meta}
      const media=await previewMedia(ffmpeg,{...file,info},mode,signal)
      signal.throwIfAborted()
      if(fingerprint(await statFile(file.path))!==file.stamp) return {code:'different'}
      const result={...media,meta}
      if(thumb) {
        thumbnails.set(key,result)
        if(thumbnails.size>64) thumbnails.delete(thumbnails.keys().next().value)
      }
      return result
    } catch(error) {
      return {code:signal.aborted?'cancel':error.message==='different'?'different':error.code==='ENOENT'?'missing':'codec'}
    } finally {
      if(thumb) thumbJobs--
      else if(detailPreview===controller) detailPreview=null
    }
  })
  async function selectDownloads(rows) {
    const rowsByPath=new Map(), stamps=new Map(), unresolved=[], issues=[]
    const signal=lifetime.signal
    for(const row of rows) {
      signal.throwIfAborted()
      try {
        if(!row.digest) throw Error('unverified')
        const {file,stamp}=await historyFile(row,row.file,signal)
        if(!rowsByPath.has(file)) rowsByPath.set(file,[])
        rowsByPath.get(file).push(row)
        stamps.set(file,stamp)
      } catch(error) {
        signal.throwIfAborted()
        if(Number.isSafeInteger(row.id)) unresolved.push({id:row.id,name:row.name})
        issues.push({name:row.name,code:['different','unverified'].includes(error.message)?error.message:'missing'})
      }
    }
    const selected=await describe([...rowsByPath.keys()],(file,item)=>{
      for(const row of rowsByPath.get(file)) {
        files.get(item.id).digest=row.digest
        if(Number.isSafeInteger(row.id) && row.kind!==item.kind && history().source(row.id)?.file===row.file)
          history().bindFile(row.id,file,item.kind,row.digest)
      }
    },stamps)
    return {items:selected.items,issues:[...issues,...selected.issues],unresolved}
  }
  handle('pick',async ids=>{
    if(!Array.isArray(ids)||ids.length>1000||!ids.every(Number.isSafeInteger)) throw Error('selection')
    return selectDownloads([...new Set(ids)].map(id=>history().source(id)).filter(Boolean))
  })
  handle('locate',async id=>{
    const row=Number.isSafeInteger(id) && history().source(id)
    if(!row) return {items:[],issues:[{code:'missing'}]}
    const candidate=row.file || await findLegacy(row,await fs.readdir(downloadDir()).catch(()=>[]))
    const chosen=await dialog.showOpenDialog(window(),{properties:['openFile'],filters,defaultPath:candidate || downloadDir()})
    if(chosen.canceled) return {items:[],issues:[]}
    try {
      const {file,stamp,digest}=await historyFile(row,chosen.filePaths[0],lifetime.signal)
      const selection=await describe([file],null,new Map([[file,stamp]]))
      if(selection.items.length) {
        const current=history().source(id)
        if(!current || (current.digest && current.digest!==digest)) throw Error('different')
        files.get(selection.items[0].id).digest=digest
        history().bindFile(id,file,selection.items[0].kind,digest)
      }
      return selection
    } catch(error) {
      return {items:[],issues:[{name:row.name,code:error.message==='different'?'different':'missing'}]}
    }
  })
  handle('start',async jobs=>{
    if(active || !Array.isArray(jobs) || !jobs.length || jobs.length>1000) return false
    const ids=new Set()
    for(const job of jobs) {
      const source=files.get(job?.id)
      if(!source || ids.has(job.id) || !outputs[source.kind].includes(job.target)) return false
      ids.add(job.id)
    }
    const controller=new AbortController(), folder=destination
    const task={controller,finished:null}
    active=task
    task.finished=(async()=>{
      for(const job of jobs) {
        const {id,target}=job, file=files.get(id)
        if(controller.signal.aborted) {notify({id,status:'cancel'});continue}
        notify({id,status:'active'})
        try {
          if(fingerprint(await statFile(file.path))!==file.stamp) throw Error('missing')
          if(file.digest && await fileDigest(file.path,controller.signal)!==file.digest) throw Error('different')
          let lastPercent=-1
          const saved=await convert({ffmpeg,ffprobe,file,target,settings:job,folder,signal:controller.signal,progress:percent=>{
            if(percent!==lastPercent){lastPercent=percent;notify({id,status:'active',percent})}
          }})
          const result=randomUUID()
          results.set(result,saved)
          notify({id,status:'done',result,name:path.basename(saved)})
        } catch(error) {
          const code=controller.signal.aborted?'cancel':({ENOENT:'missing',ENOSPC:'space',EPERM:'write',EACCES:'write'}[error.code]||error.message)
          notify({id,status:code==='cancel'?'cancel':'failed',code})
        }
      }
    })()
    try {await task.finished} finally {active=null}
    return true
  })
  handle('cancel',()=>{active?.controller.abort()})
  handle('reveal',async id=>{
    const file=results.get(id)
    if(!file || !(await fs.stat(file).catch(()=>null))?.isFile()) return false
    shell.showItemInFolder(file); return true
  })
  return {
    async soundSource(id,stream,signal){
      const file=files.get(id)
      if(!file||file.kind==='image'||!file.info.audios.some(a=>a.index===stream))throw Error('noaudio')
      if(fingerprint(await statFile(file.path))!==file.stamp)throw Error('different')
      if(file.digest&&await fileDigest(file.path,signal)!==file.digest)throw Error('different')
      return {...file,stream}
    },
    busy:()=>!!active,
    stop(){active?.controller.abort();return active?.finished},
    dispose(){lifetime.abort();lifetime=new AbortController();active?.controller.abort();thumbnails.clear();digests.clear();files.clear();byPath.clear();results.clear();destination=null}
  }
}
module.exports={registerConverter}

