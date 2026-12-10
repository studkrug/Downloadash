// Electron UI acceptance. Optionally pass a packaged app.asar and its resources/bin directory.
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')
const {execFileSync,spawnSync}=require('node:child_process')
if(!process.versions.electron) {
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'downloadash-cv-ui-'))
  try {
    const child=spawnSync(require('electron'),[__filename,...process.argv.slice(2)],{env:{...process.env,CONVERTER_QA:profile},stdio:'inherit',windowsHide:true,timeout:120000})
    if(child.error)throw child.error
    process.exitCode=child.status??1
  } finally {fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150})}
} else {
  const {app,BrowserWindow,ipcMain}=require('electron')
  const root=path.resolve(process.argv[2]||__dirname), profile=process.env.CONVERTER_QA
  const mac=process.platform==='darwin', bin=process.argv[3]||path.join(__dirname,'bin',mac?'mac-arm64':'')
  const ffmpeg=path.join(bin,mac?'ffmpeg':'ffmpeg.exe'),ffprobe=path.join(bin,mac?'ffprobe':'ffprobe.exe')
  app.setPath('userData',profile);app.disableHardwareAcceleration()
  app.whenReady().then(async()=>{
    let win,history,converter
    try{
      const folder=path.join(profile,'files');fs.mkdirSync(folder,{recursive:true})
      const clip=path.join(folder,'Город.mp4'),audio=path.join(folder,'Музыка.wav'),img=path.join(folder,'Афиша.png')
      const media=(...args)=>execFileSync(ffmpeg,['-v','error','-y',...args],{windowsHide:true})
      media('-f','lavfi','-i','testsrc2=s=64x64:r=10','-t','0.5','-c:v','libx264',clip)
      media('-f','lavfi','-i','sine=frequency=440','-t','0.5',audio)
      media('-f','lavfi','-i','color=white:s=32x32','-frames:v','1',img)
      const {openHistory}=require(path.join(root,'history.cjs'))
      const db=path.join(profile,'history.sqlite')
      history=openHistory(db)
      for(const [file,kind] of [[clip,'video'],[audio,'audio'],[img,'image']])history.add(path.basename(file),true,fs.statSync(file).size,file,kind,await require(path.join(root,'file-identity.cjs')).fileDigest(file))
      history.close();history=openHistory(db)
      const settings={'get-lang':'ru','get-theme':'dark','get-quality':{},'get-sessions':{sites:[]},'get-onboarding-done':true,'get-download-path':folder}
      for(const [key,value] of Object.entries(settings))ipcMain.handle(key,()=>value)
      ipcMain.handle('get-link-info',()=>({title:'Город',formats:['h264']}))
      ipcMain.handle('get-history',(_,before)=>history.page(before))
      const png=fs.readFileSync(img)
      ipcMain.handle('scan-page-images',()=>({items:[{id:'img',url:'https://example.org/poster',title:'Афиша',width:32,height:32}],limited:false}))
      ipcMain.handle('preview-page-image',()=>({type:'png',name:'Афиша.png',bytes:png}))
      ipcMain.handle('save-page-images',()=>({saved:['img'],failed:[],batchId:'saved',dir:folder}))
      ipcMain.on('download-queue',e=>{
        e.sender.send('queue-item-start',{index:0,itemId:7})
        e.sender.send('queue-item-done',{index:0,itemId:7,title:'Город',result:'done',canOpen:true,bytes:fs.statSync(clip).size,extension:'mp4'})
        e.sender.send('queue-finished',{done:1,error:0,cancelled:0})
      })
      let chosen=audio, onReveal
      const revealed=new Promise(resolve=>{onReveal=resolve})
      const savedSources=await Promise.all([clip,img].map(async file=>({file,name:path.basename(file),digest:await require(path.join(root,'file-identity.cjs')).fileDigest(file)})))
      converter=require(path.join(root,'converter-ipc.cjs')).registerConverter({ipcMain,window:()=>win,history:()=>history,downloadDir:()=>folder,
        completedFile:(_,id)=>id===7?savedSources[0]:null,pageImages:{batchFiles:id=>id==='saved'?[savedSources[1]]:[]},
        dialog:{showOpenDialog:async()=>({canceled:false,filePaths:[chosen]})},shell:{showItemInFolder:onReveal},ffmpeg,ffprobe})
      win=new BrowserWindow({width:800,height:580,useContentSize:true,show:false,webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:false}})
      await win.loadFile(path.join(root,'index.html'))
      const page=code=>win.webContents.executeJavaScript(code,true), click=sel=>page('document.querySelector('+JSON.stringify(sel)+').click()')
      async function until(code){
        const deadline=Date.now()+15000
        while(Date.now()<deadline){if(await page(code))return;await new Promise(r=>setTimeout(r,40))}
        throw Error(code+' / '+await page('document.querySelector("#cv-feedback").textContent'))
      }
      await page("addCard(new URL('https://youtu.be/abcdefghijk'),'Город')")
      await click('.qslot');await until("document.querySelector('.send-converter').checkVisibility()")
      assert.ok(await page("let cta=document.querySelector('.send-converter'),r=cta.getBoundingClientRect();r.height>=38 && cta.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))"))
      await click('.send-converter');await until("document.querySelector('#screen-converter.active .cv-file strong')?.textContent==='Город.mp4'")
      await click('[data-screen=images]')
      await page("document.querySelector('#image-url').value='https://example.org'; document.querySelector('#image-search').requestSubmit()")
      await until("document.querySelector('#image-formats button[data-format=png]')?.checkVisibility()")
      await click('#image-formats button[data-format=png]');await until("document.querySelector('#image-convert').checkVisibility()")
      await click('#image-convert');await until("document.querySelector('#screen-converter.active') && document.querySelectorAll('.cv-group').length===2")
      await click('#cv-library');await until("document.querySelectorAll('.cv-choice').length===3")
      const card=async(name,selector)=>page('Array.from(document.querySelectorAll(".cv-choice")).find(c=>c.querySelector("strong").textContent==='+JSON.stringify(name)+').querySelector('+JSON.stringify(selector)+').click()')
      await until("document.querySelectorAll('.cv-choice .cv-thumb img').length===2")
      await card('Город.mp4','.cv-thumb')
      await until("document.querySelector('#cv-viewer').open && document.querySelector('#cv-stage img')?.naturalWidth>0")
      assert.match(await page("document.querySelector('#cv-view-formats').textContent"),/MP4/)
      await click('.cv-play')
      await until("document.querySelector('#cv-stage video')?.currentTime>0")
      await click('#cv-view-close')
      await card('Афиша.png','.cv-thumb')
      await until("document.querySelector('#cv-stage img')?.naturalWidth>0 && document.querySelector('#cv-view-formats').textContent.includes('JPEG')")
      await click('#cv-view-select')
      assert.equal(await page("document.querySelectorAll('.cv-choice input:checked').length"),1)
      assert.ok(await page("let g=document.querySelector('#cv-choices'),a=document.querySelector('#cv-add').getBoundingClientRect();g.scrollWidth===g.clientWidth && a.bottom<=innerHeight && a.right<=innerWidth"))
      await page("document.querySelector('#cv-kind').value='audio';document.querySelector('#cv-kind').dispatchEvent(new Event('change'));document.querySelector('#cv-query').value='МУЗЫКА';document.querySelector('#cv-query').dispatchEvent(new Event('input'))")
      await until("document.querySelectorAll('.cv-choice').length===1 && document.querySelector('.cv-choice strong').textContent==='Музыка.wav'")
      await click('.cv-choice input');await click('#cv-add');await until("document.querySelectorAll('.cv-group').length===3 && !document.querySelector('#cv-start').disabled")
      await click('#cv-browse');await until("document.querySelector('#cv-feedback').textContent===''")
      assert.equal(await page("document.querySelectorAll('.cv-file').length"),3)
      await page("const s=document.querySelector('.cv-group select');s.value='mkv';s.dispatchEvent(new Event('change'))")
      await click('#cv-start');await click('[data-screen=home]')
      await until("Array.from(document.querySelectorAll('.cv-status')).filter(s=>s.textContent.startsWith('Готово')).length===3")
      await click('[data-screen=converter]');await click('.cv-file .text-action')
      const result=await revealed
      assert.equal(path.basename(result),'Город.mkv');assert.ok(fs.statSync(result).size)
      for(const x of ['Музыка.mp3','Афиша.jpg'])assert.ok(fs.statSync(path.join(folder,x)).size)
      const original=path.join(folder,'Оригинал.bmp'),backup=path.join(folder,'Копия.bmp')
      media('-f','lavfi','-i','color=red:s=48x48','-frames:v','1',original)
      fs.copyFileSync(original,backup)
      history.add(path.basename(original),true,fs.statSync(original).size,original,'image',await require(path.join(root,'file-identity.cjs')).fileDigest(original))
      media('-f','lavfi','-i','color=blue:s=48x48','-frames:v','1',original)
      await click('#cv-library')
      await until("document.querySelectorAll('.cv-choice').length===4")
      await card('Оригинал.bmp','.cv-thumb')
      await until("document.querySelector('#cv-view-status').textContent.includes('Содержимое отличается')")
      await click('#cv-view-select');await click('#cv-add')
      await until("document.querySelector('#cv-feedback').textContent.includes('Содержимое отличается') && !!document.querySelector('#cv-locate button')")
      assert.equal(await page("document.querySelectorAll('.cv-file').length"),3)
      chosen=backup
      await click('#cv-locate button')
      await until("[...document.querySelectorAll('.cv-file strong')].some(e=>e.textContent==='Копия.bmp') && !document.querySelector('#cv-locate button')")
      await click('.cv-group-head button[aria-expanded=false]')
      assert.equal(await page("document.querySelectorAll('.cv-file').length"),4)
      await click('[data-lang=en]');await until("document.querySelector('#cv-library').textContent==='From downloads'")
      assert.ok(await page("let b=document.querySelector('#cv-start').getBoundingClientRect();b.bottom<=innerHeight && b.right<=innerWidth && document.querySelector('.cv-body').scrollWidth===document.querySelector('.cv-body').clientWidth"))
      console.log('PASS direct video and image handoff, filtered persistent audio picker, deduplication, real mixed conversion across navigation, reveal, compact English layout')
    }finally {converter?.dispose();win?.destroy();history?.close()}
  }).then(()=>app.exit(0),error=>{console.error(error);app.exit(1)})
}

