// Run node test-sound-ui.cjs <resources/app.asar> <resources/bin> [release|gpu|import]
// Release QA uses generated fixtures and downloads only pinned ONNX weights.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync,spawnSync}=require('node:child_process')
const assert=require('node:assert/strict')
const root=path.resolve(process.argv[2]||__dirname)
const bin=path.resolve(process.argv[3]||'bin'),mode=process.argv[4]||'release'
const release=mode==='release'
if(!process.versions.electron){
 const child=spawnSync(require('electron'),[__filename,root,bin,mode],{stdio:'inherit',windowsHide:true,timeout:release?900000:240000})
 if(child.error)throw child.error
 process.exitCode=child.status??1
}else{
 const {app,BrowserWindow,ipcMain}=require('electron')
 const lab=path.resolve(process.env.DOWNLOADASH_TEST_LAB||'dist/qa/fixtures')
 fs.mkdirSync('dist/qa',{recursive:true})
 const temp=fs.mkdtempSync(path.resolve('dist/qa','snd-'+mode+'-'))
 console.log(temp)
 app.setPath('userData',temp)
 app.disableHardwareAcceleration()
 const errors=[]
 app.whenReady().then(async()=>{
  let win,sound,converter
  try{
   const ffmpeg=path.join(bin,process.platform==='darwin'?'ffmpeg':'ffmpeg.exe')
   const ffprobe=path.join(bin,process.platform==='darwin'?'ffprobe':'ffprobe.exe')
   const media=args=>execFileSync(ffmpeg,['-nostdin','-v','error',...args],{windowsHide:true})
   const song=path.join(temp,'Песня с вокалом.wav'),clip=path.join(temp,'Видео 48 кГц.mp4'),picture=path.join(temp,'cover.png')
   if(release){
    media(['-f','lavfi','-i','aevalsrc=0.15*sin(2*PI*260*t)+0.04*sin(2*PI*780*t)|0.1*sin(2*PI*260*t)+0.07*sin(2*PI*390*t):s=44100:d=10.88054','-c:a','pcm_f32le',song])
    media(['-f','lavfi','-i','color=blue:s=96x64:r=25:d=4','-i',song,'-t','4','-ar','48000','-c:a','aac','-c:v','mpeg4',clip])
   }else{
    fs.copyFileSync(path.join(lab,'cases/dream/mix.wav'),song)
    fs.copyFileSync(path.join(lab,'reports/Монтаж 48 кГц.mp4'),clip)
   }
   media(['-f','lavfi','-i','color=blue:s=64x64','-frames:v','1',picture])
   const history=require(path.join(root,'history.cjs')).openHistory(path.join(temp,'history.sqlite'))
   const digest=f=>require(path.join(root,'file-identity.cjs')).fileDigest(f)
   const original=await digest(song)
   for(const [f,k] of [[song,'audio'],[clip,'video'],[picture,'image']])
    history.add(path.basename(f),true,fs.statSync(f).size,f,k,await digest(f))
   const settings={'get-lang':'ru','get-theme':'dark','get-quality':{},'get-sessions':{sites:[]},'get-onboarding-done':true,'get-download-path':temp}
   for(const [k,v] of Object.entries(settings))ipcMain.handle(k,()=>v)
   ipcMain.handle('get-link-info',()=>({title:'Example',formats:['h264']}))
   ipcMain.handle('get-history',(_,before)=>history.page(before))
   ipcMain.on('download-queue',e=>{
    e.reply('queue-started');e.reply('queue-item-start',{index:0,itemId:73})
    e.reply('queue-item-done',{index:0,itemId:73,result:'done',canOpen:true,extension:'mp4'})
    e.reply('queue-finished',{done:1,error:0,cancelled:0,skipped:0})
   })
   const deps={ipcMain,app,window:()=>win,downloadDir:()=>temp,history:()=>history,bin,ffmpeg,ffprobe,
    shell:{showItemInFolder:f=>assert.ok(fs.existsSync(f))},dialog:{showOpenDialog:async(_w,opt)=>({canceled:false,filePaths:[opt.filters?.[0]?.name==='ONNX'?path.join(lab,'models/scnet.int8.onnx'):song]})},
    completedFile:async(_wc,id)=>id===73?{file:clip,kind:'video',name:path.basename(clip),digest:await digest(clip)}:null}
   converter=require(path.join(root,'converter-ipc.cjs')).registerConverter(deps)
   sound=require(path.join(root,'sound/ipc.cjs')).registerSound({...deps,converter})
   win=new BrowserWindow({width:1280,height:770,useContentSize:true,show:false,webPreferences:{backgroundThrottling:false,contextIsolation:true,nodeIntegration:false,sandbox:false,preload:path.join(root,'preload.cjs')}})
   const wc=win.webContents
   wc.setAudioMuted(true)
   wc.on('console-message',e=>{if(e.level==='error'){errors.push(e.message);console.error(e.message)}})
   const js=s=>wc.executeJavaScript(s,true)
   const click=sel=>js('document.querySelector('+JSON.stringify(sel)+').click()')
   const wait=ms=>new Promise(r=>setTimeout(r,ms))
   const until=async(s,ms=20000)=>{
    const start=Date.now()
    while(Date.now()-start<ms){if(await js(s))return;await wait(80)}
    throw Error(s+' / '+(await js('document.body.innerText')).slice(-700))
   }
   const snap=async name=>{wc.invalidate();await wait(300);fs.writeFileSync(path.join(temp,name+'.png'),(await wc.capturePage()).toPNG())}
   await win.loadFile(path.join(root,'index.html'))
   await until("document.querySelector('#screen-home.active')")
   assert(!Object.keys(require.cache).some(k=>k.endsWith('sound'+path.sep+'engine.cjs')))
   await click('[data-screen=sound]')
   await until("document.querySelector('#snd-mode')&&!document.querySelector('.snd-desc').innerText.includes('Проверяем')")
   const cap=release?(await js("window.downloadash.invoke('sound','status')")).data:{music:mode==='gpu',speech:mode==='gpu'}
   console.log('Sound engine',process.platform,process.arch,JSON.stringify(cap))
   const expected=cap.music?'kim':'small'
   assert.equal(await js("document.querySelector('#snd-mode').value"),expected)
   await snap('empty')
   await click('#snd-speech')
   assert.equal(await js("document.querySelector('#snd-mode').value"),cap.speech?'bandit':'mrx')
   await click('#snd-music')
   await click('#snd-library')
   await until("document.querySelectorAll('.cv-choice').length===2")
   await click('.cv-choice input');await click('#cv-add')
   await until("document.querySelector('#screen-sound .cv-file')")
   await click('#snd-clear')
   await until("document.querySelector('#snd-empty')")
   wc.debugger.attach('1.3')
   for(const type of ['dragEnter','dragOver','drop'])
    await wc.debugger.sendCommand('Input.dispatchDragEvent',{type,x:390,y:330,data:{items:[],files:[song,song],dragOperationsMask:1}})
   wc.debugger.detach()
   await until("document.querySelectorAll('#screen-sound .cv-file').length===1&&!document.querySelector('#snd-start').disabled")
   await snap('selected')
   async function runSeparation(){
    await click('#snd-start')
    if(release){
     await until("document.querySelector('.snd-prompt[open]')")
     await click('.snd-prompt .cv-action')
    }
   }
   await runSeparation()
   if(mode==='import'){
    await until("document.querySelector('.snd-prompt[open]')")
    await click('.snd-prompt button:nth-child(2)')
   }
   await until("document.querySelector('#snd-play')",release?420000:125000)
   await snap('ready')
   const status=await js("document.querySelector('.snd-mixer small').innerText")
   console.log('Song',status)
   if(release&&process.platform==='darwin'&&cap.music&&status.includes('Процессор')){
    const next=await js("window.downloadash.invoke('sound','status')")
    assert.equal(next.data.music,false,'Slow Core ML must not be reselected')
    console.log('Slow Core ML rejected, CPU output checked and fallback selection persisted')
   }
   assert.match(status,release?/Видеокарта|Core ML|Процессор/:mode==='gpu'?/Видеокарта|Core ML/:/Процессор/)
   // A hosted runner need not have hardware audio output. Use the real Web Audio
   // graph with a silent sink and check progress past a 2-second buffer boundary.
   if(release)await js("window.AudioContext=class extends window.AudioContext{constructor(){super({sinkId:{type:'none'}})}};true")
   await click('#snd-play')
   await until("Number(document.querySelector('#snd-seek0').value)>.20 && document.querySelector('#snd-play').textContent==='Ⅱ'")
   await click('#snd-solo0');await click('#snd-original')
   assert.equal(await js("document.querySelector('#snd-level0').disabled"),true)
   await click('#snd-mix');await click('#snd-solo0')
   await js("document.querySelector('#snd-level1').value='35';document.querySelector('#snd-level1').dispatchEvent(new Event('input'))")
   await click('#snd-export2')
   await click('#snd-start')
   await until("document.querySelector('#snd-reveal')&&!document.querySelector('#snd-start').disabled")
   const stat=async()=>js("document.querySelector('#snd-feedback').innerText")
   assert.equal(await stat(),'')
   for(const ext of ['mp3','m4a']){
    await js("document.querySelector('#snd-format').value='"+ext+"';document.querySelector('#snd-format').dispatchEvent(new Event('change'))")
    await click('#snd-start')
    await until("document.querySelector('#snd-start').classList.contains('cv-action')",30000)
    assert.equal(await stat(),'')
   }
   for(const ext of ['wav','mp3','m4a'])for(const stem of ['Вокал','Музыка','Микс']){
    const file=path.join(temp,'Песня с вокалом — '+stem+'.'+ext)
    assert(fs.statSync(file).size>(release&&ext==='m4a'?1024:50000))
    const dur=+execFileSync(ffprobe,['-v','error','-show_entries','format=duration','-of','csv=p=0',file],{encoding:'utf8',windowsHide:true})
    assert(Math.abs(dur-10.88054)<.15)
   }
   assert.equal(await digest(song),original)
   await click('[data-lang=en]');await click('[data-theme-val=light]')
   win.setContentSize(800,580);await wait(300);await snap('compact')
   assert(await js("document.querySelector('#snd-start').getBoundingClientRect().bottom<=innerHeight && document.querySelector('#screen-sound').scrollWidth<=document.querySelector('#screen-sound').clientWidth"))
   await click('#snd-clear');await until("document.querySelector('#snd-empty')")
   await click('[data-screen=home]')
   await js("addCard(new URL('https://youtu.be/abcdefghijk'),'Example')")
   await click('.qslot')
   await until("document.querySelector('.send-sound')?.checkVisibility()")
   await click('.send-sound')
   await until("document.querySelector('#screen-sound.active .cv-file strong')?.innerText.includes('48')")
   await click('#snd-speech')
   await js("document.querySelector('#snd-mode').value='mrx';document.querySelector('#snd-mode').dispatchEvent(new Event('change'))")
   await click('[data-screen=converter]');await click('[data-screen=sound]')
   await until("!document.querySelector('#snd-start').disabled")
   assert.equal(await js("document.querySelector('#snd-mode').value"),'mrx')
   if(mode==='gpu'||release){
    await runSeparation()
    await until("document.querySelector('#snd-play')",release?300000:60000)
    console.log('Speech',await js("document.querySelector('.snd-mixer small').innerText"))
    await click('#snd-start')
    await until("document.querySelector('#snd-reveal')",30000)
    await snap('speech')
    for(const stem of ['Speech','Background']){
     const f=path.join(temp,'Видео 48 кГц — '+stem+'.m4a')
     assert(fs.statSync(f).size>(release?1024:20000))
     const duration=+execFileSync(ffprobe,['-v','error','-show_entries','format=duration','-of','csv=p=0',f],{encoding:'utf8',windowsHide:true})
     assert(Math.abs(duration-4)<.15)
    }
   }
   assert.deepEqual(errors,[])
   console.log('PASS sound',mode)
   history.close()
   await sound.dispose();converter.dispose()
   app.exit(0)
  }catch(e){
   console.error(e)
   if(win)console.error(await win.webContents.executeJavaScript('document.body.innerText').catch(()=>'?'))
   if(sound)await sound.dispose()
   app.exit(1)
  }
 })
}
