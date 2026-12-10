const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {execFileSync}=require('node:child_process')
const {openHistory}=require('./history.cjs')
const {registerConverter}=require('./converter-ipc.cjs')

test('convert completed cards, saved images and persistent downloads with real media tools',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'downloadash-converter-test-'))
  const mac=process.platform==='darwin',bin=path.join(__dirname,'bin',mac?'mac-arm64':'')
  const ffmpeg=path.join(bin,mac?'ffmpeg':'ffmpeg.exe'),ffprobe=path.join(bin,mac?'ffprobe':'ffprobe.exe')
  const generate=(...args)=>execFileSync(ffmpeg,['-loglevel','error','-y',...args],{windowsHide:true})
  const dbfile=path.join(root,'history.sqlite')
  const previous = new (require('node:sqlite').DatabaseSync)(dbfile)
  previous.exec('CREATE TABLE download_files(id INTEGER PRIMARY KEY REFERENCES downloads(id) ON DELETE CASCADE,file TEXT NOT NULL,kind TEXT NOT NULL)')
  previous.close()
  let store=openHistory(dbfile), converter
  try {
    const clip=path.join(root,'Тест [1].mp4'),png=path.join(root,'logo.png'),sound=path.join(root,'sound.wav')
    generate('-f','lavfi','-i','testsrc2=s=32x32:r=10','-f','lavfi','-i','sine=frequency=440','-t','0.5','-c:v','libx264','-c:a','aac',clip)
    generate('-f','lavfi','-i','color=red@0.0:s=16x16,format=rgba','-frames:v','1',png)
    generate('-f','lavfi','-i','sine=frequency=440','-t','0.5',sound)
    const add=async(file,kind)=>store.add(path.basename(file),true,(await fs.stat(file)).size,file,kind,await require('./file-identity.cjs').fileDigest(file))
    const clipId=await add(clip,'video'), audioId=await add(sound,'audio')
    const legacyId=store.add('logo.png',true,(await fs.stat(png)).size)
    store.add('Failed download',false,0)
    store.close();store=openHistory(dbfile)
    const handlers={},notifications=[],sender={mainFrame:{},isDestroyed:()=>false,send:(_,v)=>notifications.push(v)}
    let chosen
    const dialog={showOpenDialog:async()=>({canceled:!chosen,filePaths:chosen?[chosen]:[]})}
    const event={sender,senderFrame:sender.mainFrame}
    const handle=(name,...args)=>handlers['converter-'+name](event,...args)
    const savedSources=await Promise.all([clip,png].map(async file=>({file,name:path.basename(file),digest:await require('./file-identity.cjs').fileDigest(file)})))
    converter=registerConverter({dialog,ipcMain:{handle:(n,f)=>{handlers[n]=f}},window:()=>({webContents:sender}),history:()=>store,
      downloadDir:()=>root,completedFile:(_,id)=>id===42?savedSources[0]:null,pageImages:{batchFiles:id=>id==='saved'?[savedSources[1]]:[]},ffmpeg,ffprobe})
    assert.equal(handle('library',{}).items.length,3)
    assert.throws(()=>handlers['converter-library']({...event,senderFrame:{}},{}))
    const card=await handle('card',42),batch=await handle('batch','saved')
    assert.equal(card.items[0].kind,'video');assert.equal(batch.items[0].alpha,true)
    assert.deepEqual(await handle('preview',legacyId,'thumb'),{code:'unverified'})
    assert.equal((await handle('pick',[legacyId])).unresolved[0].id,legacyId)
    assert.deepEqual((await handle('locate',legacyId)).items,[])
    assert.equal(store.source(legacyId).digest,null)
    chosen=png
    assert.equal((await handle('locate',legacyId)).items[0].id,batch.items[0].id)
    const library=await handle('pick',[clipId,audioId,legacyId])
    assert.equal(library.items.length,3);assert.deepEqual(library.unresolved,[])
    assert.equal(library.items[0].id,card.items[0].id);assert.equal(library.items[2].id,batch.items[0].id)
    assert.equal(store.source(legacyId).file,await fs.realpath(png))
    assert.deepEqual(await handle('card',999),{items:[],issues:[{code:'missing'}]})
    await t.test('local previews use history or converter IDs and preserve availability of audio and older files',async()=>{
      const first=await handle('preview',legacyId,'thumb')
      assert.equal(first.bytes.toString('ascii',8,12),'WEBP')
      assert.equal(first.meta.kind,'image')
      assert.deepEqual((await handle('preview',batch.items[0].id,'thumb')).bytes,first.bytes)
      const audio=await handle('preview',audioId,'still')
      assert.equal(audio.meta.kind,'audio');assert.equal(audio.bytes,undefined)
      assert.deepEqual(await handle('preview',clip,'clip'),{code:'missing'})
      const old=store.add(path.parse(clip).name,true,(await fs.stat(clip)).size)
      assert.deepEqual(await handle('preview',old,'clip'),{code:'unverified'})
      chosen=clip
      await handle('locate',old)
      const movie=await handle('preview',old,'clip')
      assert.equal(movie.type,'video/webm');assert.equal(movie.meta.width,32)
      assert.equal(movie.bytes.readUInt32BE(),0x1a45dfa3)
      assert.deepEqual(await handle('preview',old,'invalid'),{code:'format'})
    })
    await t.test('same-sized replacement is refused in previews, selection and relinking after restart',async()=>{
      const original=path.join(root,'original.bmp'),copy=path.join(root,'relocated.bmp'),other=path.join(root,'other.bmp')
      for(const [color,file] of [['red',original],['blue',other]]) {
        generate('-f','lavfi','-i','color='+color+':s=48x48','-frames:v','1',file)
      }
      const id=await add(original,'image')
      store.close();store=openHistory(dbfile)
      const previousThumb=await handle('preview',id,'thumb')
      assert.ok(previousThumb.bytes)
      const before=await fs.stat(original)
      await fs.copyFile(original,copy)
      await fs.copyFile(other,original)
      await fs.utimes(original,before.atime,before.mtime)
      assert.equal((await fs.stat(original)).size,before.size)
      assert.deepEqual(await handle('preview',id,'still'),{code:'different'})
      assert.deepEqual(await handle('preview',id,'thumb'),{code:'different'})
      const rejected=await handle('pick',[id])
      assert.deepEqual(rejected.items,[])
      assert.equal(rejected.unresolved[0].id,id)
      chosen=original
      assert.equal((await handle('locate',id)).issues[0].code,'different')
      chosen=copy
      assert.equal((await handle('locate',id)).items[0].name,path.basename(copy))
      assert.deepEqual((await handle('preview',id,'thumb')).bytes,previousThumb.bytes)
    })
    async function conversion(item,target,options={}) {
      const ok=await handle('start',[{id:item.id,target,...options}])
      const last=notifications.at(-1)
      assert.equal(ok,true);assert.equal(last.status,'done',target+' '+JSON.stringify(last))
      return path.join(root,last.name)
    }
    const blackOrWhite=generate('-i',await conversion(batch.items[0],'jpg'),'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-')
    assert.ok(blackOrWhite[0]>245 && blackOrWhite[1]>245 && blackOrWhite[2]>245)
    if (!mac) {
      const avif=await conversion(batch.items[0],'avif')
      const avifSource=(await handle('drop',[avif])).items[0]
      assert.equal(avifSource.alpha,true)
      const restored=await conversion(avifSource,'png')
      const rgba=generate('-i',restored,'-frames:v','1','-f','rawvideo','-pix_fmt','rgba','-')
      assert.ok(rgba[3]<5)
    }
    for(const dest of ['png','webp','tif','bmp','gif']) await conversion(batch.items[0],dest)
    const jpeg=(await handle('drop',[path.join(root,'logo.jpg')])).items[0]
    if(!mac) await conversion(jpeg,'avif')
    else {
      const opaque=path.join(root,'large.jpg')
      generate('-f','lavfi','-i','color=red:s=128x128','-frames:v','1',opaque)
      await conversion((await handle('drop',[opaque])).items[0],'avif')
    }
    for(const dest of ['mp4','mov','mkv','webm','avi','mp3','m4a','wav']) await conversion(card.items[0],dest)
    for(const dest of ['mp3','m4a','wav']) await conversion(library.items[1],dest)
    await t.test('MKV preserves audio, video, subtitle languages, timing and text',async()=>{
      const first=path.join(root,'first.srt'),second=path.join(root,'second.srt')
      const timing='00:00:00,100 --> 00:00:00,400'
      await fs.writeFile(first,'1\n'+timing+'\nHello world\n')
      await fs.writeFile(second,'1\n'+timing+'\nHola mundo\n')
      const original=path.join(root,'captions.mp4')
      generate('-i',clip,'-i',first,'-i',second,'-map','0:v','-map','0:a','-map','1:s','-map','2:s',
        '-c','copy','-c:s','mov_text','-metadata:s:s:0','language=eng','-metadata:s:s:1','language=spa',original)
      const source=(await handle('drop',[original])).items[0]
      assert.equal(source.tracks,true)
      const result=await conversion(source,'mkv')
      const hash=file=>generate('-i',file,'-map','0:v','-map','0:a','-c','copy','-f','streamhash','-hash','sha256','-')
      assert.deepEqual(hash(result),hash(original))
      const subs=file=>JSON.parse(execFileSync(ffprobe,['-v','error','-select_streams','s','-show_entries',
        'stream=codec_name:stream_tags=language','-of','json',file],{windowsHide:true})).streams
      assert.deepEqual(subs(result).map(s=>[s.codec_name,s.tags.language]),[['subrip','eng'],['subrip','spa']])
      const caption=(file,index)=>generate('-i',file,'-map','0:s:'+index,'-f','srt','-').toString().trim()
      // Matroska may shift the whole timeline to accommodate AAC encoder delay.
      const videoStartMs=file=>Math.round(1000*Number(execFileSync(ffprobe,['-v','error','-select_streams','V:0',
        '-show_entries','stream=start_time','-of','csv=p=0',file],{windowsHide:true})))
      const shift=videoStartMs(result)-videoStartMs(original)
      const stamp=ms=>new Date(ms+shift).toISOString().slice(11,23).replace('.',',')
      for(const [index,text] of ['Hello world','Hola mundo'].entries()) {
        assert.equal(caption(result,index).replace(/\r/g,''),'1\n'+stamp(100)+' --> '+stamp(400)+'\n'+text)
      }
      const compatible=path.join(root,'mixed.mkv')
      generate('-i',result,'-map','0','-c','copy','-c:s:1','ass',compatible)
      const copied=await conversion((await handle('drop',[compatible])).items[0],'mkv')
      assert.deepEqual(subs(copied),subs(compatible))
      assert.equal(caption(copied,1),caption(compatible,1))
    })
    await t.test('OGG stream detection works for history and disk, including silent video and audio with art',async()=>{
      const ogg=path.join(root,'movie.ogg'),silent=path.join(root,'silent.ogg'),song=path.join(root,'song.ogg')
      generate('-i',clip,'-c:v',mac?'libvpx':'libtheora','-c:a','libopus','-f','ogg',ogg)
      generate('-i',ogg,'-map','0:v','-c','copy',silent)
      generate('-i',ogg,'-map','0:a','-c','copy',song)
      const withArt=path.join(root,'cover.mp3')
      generate('-i',sound,'-i',png,'-map','0:a','-map','1:v','-c:a','libmp3lame','-c:v','png',
        '-disposition:v:0','attached_pic',withArt)
      const disk=await handle('drop',[silent,song,withArt])
      assert.deepEqual(disk.issues,[])
      assert.deepEqual(disk.items.map(f=>[f.kind,f.audio]),[['video',false],['audio',true],['audio',true]])
      await conversion(disk.items[0],'mp4')
      await conversion(disk.items[1],'wav')
      const wrongKind=await add(ogg,'audio'),old=store.add(path.basename(ogg),true,(await fs.stat(ogg)).size)
      chosen=ogg
      await handle('locate',old)
      const selection=await handle('pick',[old,wrongKind])
      assert.deepEqual(selection.issues,[])
      assert.equal(selection.items.length,1)
      assert.equal(selection.items[0].kind,'video')
      assert.equal(selection.items[0].audio,true)
      await conversion(selection.items[0],'mp4')
      assert.deepEqual(new Set(handle('library',{kind:'video',query:'movie.ogg'}).items.map(f=>f.id)),new Set([old,wrongKind]))
      assert.equal(handle('library',{kind:'audio',query:'movie.ogg'}).items.length,0)
    })
    assert.ok(await fs.stat(path.join(root,'Тест [1] (1).mp4')))
    const animated=path.join(root,'animated.gif')
    generate('-f','lavfi','-i','testsrc=s=24x24:r=4','-t','1',animated)
    const motion=(await handle('drop',[animated])).items[0]
    assert.equal(motion.frames,true)
    await handle('start',[{id:motion.id,target:'jpg'}]);assert.equal(notifications.at(-1).code,'frames')
    await conversion(motion,'jpg',{first:true})
    const webp=path.join(root,'animated.webp')
    generate('-i',animated,'-c:v','libwebp_anim',webp)
    const importedWebp=await handle('drop',[webp])
    assert.deepEqual(importedWebp.issues,[])
    const webpMotion=importedWebp.items[0]
    assert.equal(webpMotion.frames,true)
    await conversion(webpMotion,'png',{first:true})
    const running=handle('start',[{id:card.items[0].id,target:'webm'},{id:jpeg.id,target:'png'}])
    assert.equal(await handle('start',[{id:jpeg.id,target:'png'}]),false)
    await handle('cancel');await running;assert.equal(notifications.at(-1).status,'cancel')
    await fs.rename(sound,path.join(root,'moved.wav'))
    assert.equal((await handle('pick',[audioId])).unresolved[0].id,audioId)
    await handle('start',[{id:library.items[1].id,target:'mp3'},{id:jpeg.id,target:'bmp'}])
    assert.equal(notifications.filter(x=>x.id===library.items[1].id).at(-1).code,'missing')
    assert.equal(notifications.at(-1).status,'done')
    assert.ok(!(await fs.readdir(root)).some(n=>n.startsWith('.downloadash-convert-')))
    store.clear();assert.equal(handle('library',{}).items.length,0)
  } finally {
    converter?.dispose();store.close();await fs.rm(root,{recursive:true,force:true})
  }
})


test('premature EOF rejects stream copy and encoding, preserves existing results and continues the queue',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'downloadash-convert-eof-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const mac=process.platform==='darwin',bin=path.join(__dirname,'bin',mac?'mac-arm64':'')
  const ffmpeg=path.join(bin,mac?'ffmpeg':'ffmpeg.exe'),ffprobe=path.join(bin,mac?'ffprobe':'ffprobe.exe')
  const handlers={},updates=[],sender={mainFrame:{},isDestroyed:()=>false,send:(_,v)=>updates.push(v)}
  const api=registerConverter({ipcMain:{handle:(k,v)=>handlers[k]=v},window:()=>({webContents:sender}),ffmpeg,ffprobe})
  t.after(()=>api.dispose())
  const call=(name,...args)=>handlers['converter-'+name]({sender,senderFrame:sender.mainFrame},...args)
  for(const [ext,codec] of [['mkv','libx264'],['webm','libvpx-vp9']]){
    const src=path.join(dir,'good-'+ext+'.'+ext),bad=path.join(dir,'broken-'+ext+'.'+ext),prior=path.join(dir,'broken-'+ext+'.mp4')
    execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','testsrc2=s=128x72:r=10','-t','6','-c:v',codec,'-g','3',src],{windowsHide:true})
    const data=await fs.readFile(src);await fs.writeFile(bad,data.subarray(0,Math.floor(data.length*0.75)))
    await fs.writeFile(prior,'existing file')
    const {items,issues}=await call('drop',[bad,src]);assert.deepEqual(issues,[])
    await call('start',items.map(item=>({id:item.id,target:'mp4'})))
    const broken=updates.filter(v=>v.id===items[0].id).at(-1)
    assert.equal(broken.status,'failed')
    assert.ok(['incomplete','codec'].includes(broken.code))
    assert.equal(updates.filter(v=>v.id===items[1].id).at(-1).status,'done')
    assert.equal(await fs.readFile(prior,'utf8'),'existing file')
    assert.ok(!(await fs.readdir(dir)).some(n=>n.includes(' (1).mp4') || n.startsWith('.downloadash-convert-')))
  }
})
