// node test-page-images-ui.cjs [app.asar] [https://public.example/]
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
if (!process.versions.electron) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(),'downloadash-page-qa-'))
  try {
    const result = require('node:child_process').spawnSync(require('electron'),[__filename,...process.argv.slice(2)],{
      stdio:'inherit', windowsHide:true, timeout:120000, env:{...process.env,DOWNLOADASH_IMAGE_QA:profile}
    })
    if (result.error) throw result.error
    process.exitCode = result.status ?? 1
  } finally {
    fs.rmSync(profile,{recursive:true,force:true,maxRetries:4,retryDelay:150})
  }
} else {
  const {app,BrowserWindow,ipcMain,nativeImage} = require('electron')
  const {once} = require('node:events')
  const profile = process.env.DOWNLOADASH_IMAGE_QA
  const root = path.resolve(process.argv[2] || __dirname)
  const folder = path.join(profile,'downloads')
  app.setPath('userData',profile)
  app.disableHardwareAcceleration()
  const {registerPageImages} = require(path.join(root,'page-images.cjs'))
  app.whenReady().then(async()=>{
    let win, server, history
    try {
      history = require(path.join(root,'history.cjs')).openHistory(path.join(profile,'history.sqlite'))
      ipcMain.handle('get-history',(_event,before)=>history.page(before))
      ipcMain.handle('clear-history',()=>history.clear())
      const art = color=>'<svg xmlns="http://www.w3.org/2000/svg" width="128" height="64"><rect width="128" height="64" fill="'+color+'"/></svg>'
      const files = new Map([['/plain.svg',art('#2449ab')],['/background.svg',art('#78cd8a')],['/lazy.svg',art('#884d66')]])
      const html = '<img src="/plain.svg"><img src="/plain.svg"><div style="height:1800px;background-image:url(/background.svg)"></div><script>addEventListener("scroll",()=>{let img=new Image();img.src="/lazy.svg";document.body.append(img)},{once:true})</script>'
      const pixel = blue => nativeImage.createFromBitmap(Buffer.from([blue,50,120,255]),{width:1,height:1})
      const mixedFiles = new Map([
        ['/cover.jpg', {bytes:pixel(10).toPNG(),type:'image/jpeg',name:'cover.png'}],
        ['/second.png', {bytes:pixel(100).toPNG(),type:'image/png',name:'second.png'}],
        ['/photo.png', {bytes:pixel(200).toJPEG(90),type:'image/png',name:'photo.jpg'}],
        ['/tile.webp', {bytes:Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==','base64'),type:'image/webp',name:'tile.webp'}],
        ['/mark.svg', {bytes:Buffer.from(art('purple')),type:'image/svg+xml',name:'mark.svg'}]
      ])
      const mixedPage = [...mixedFiles.keys()].map(url=>'<img data-original="'+url+'">').join('')
      mixedFiles.set('/broken.png',{bytes:pixel(10).toPNG().subarray(0,33),type:'image/png',name:'broken.png'})
      const pages = new Map([
        ['/broken-image','<img data-original="/broken.png"><img data-original="/second.png">'],
        ['/',html], ['/empty','<p>Empty</p>'], ['/mixed',mixedPage],
        ['/partial','<img src="/plain.svg"><a href="/absent.jpg">Missing file</a>'],
        ['/none-saved','<a href="/absent.jpg">Missing file</a>'],
        ['/previews','<img data-original="/slow-preview.svg"><img data-original="/plain.svg"><img data-original="/background.svg"><img data-original="/paced.svg">'],
        ['/replacement','<img src="/second.png">']
      ])
      const big = Buffer.alloc(33*1024*1024,32)
      big.write(art('orange'))
      server = require('node:http').createServer((req,res)=>{
        if (req.url==='/stall' || req.url==='/slow-preview.svg') {
          server.emit(req.url,res)
          return
        }
        if (req.url==='/paced.svg') {
          res.setHeader('Content-Type','image/svg+xml')
          setTimeout(()=>res.end(art('green')),1800)
          return
        }
        if (req.url==='/large.svg') {
          res.writeHead(200,{'Content-Type':'image/svg+xml','Content-Length':big.length}); res.end(big); return
        }
        if (req.url==='/variants') {
          res.writeHead(200,{'Content-Type':'text/html'})
          res.end('<img srcset="/plain.svg 1x,/lazy.svg 2x"><a href="/large.svg">Original</a>'+art('red')); return
        }
        const mixed = mixedFiles.get(req.url), svg = files.get(req.url)
        res.writeHead(mixed || svg || pages.has(req.url) ? 200 : 404,{'Content-Type':mixed?.type || (svg?'image/svg+xml':'text/html')})
        res.end(mixed?.bytes || svg || pages.get(req.url) || '<p>Missing</p>')
      })
      await new Promise(r=>server.listen(0,'127.0.0.1',r))
      const address = 'http://127.0.0.1:'+server.address().port
      const live = process.argv[3]
      win = new BrowserWindow({width:1100,height:800,show:false,webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:false}})
      for (const [channel,result] of Object.entries({'get-download-path':folder,'get-sessions':{sites:[]},'get-quality':{},
        'get-lang':'ru','get-theme':'dark','get-onboarding-done':true})) ipcMain.handle(channel,()=>result)
      let destination=folder, revealed, revealResult='selected'
      const pageImages=registerPageImages(ipcMain,()=>win.webContents,()=>destination,(name,bytes)=>history.add(name,true,bytes),
        (dir,names)=>{revealed={dir,names:[...names].sort()}; return revealResult},
        path.join(root.endsWith('.asar')?path.dirname(root):root,'bin',process.platform==='darwin' && !root.endsWith('.asar')?'mac-arm64':'',
          process.platform==='win32'?'ffmpeg.exe':'ffmpeg'))
      const folderOpened=new Promise(resolve=>ipcMain.handle('open-folder',()=>{resolve(); return true}))
      const page = code=>win.webContents.executeJavaScript(code,true)
      const click = selector=>page('document.querySelector('+JSON.stringify(selector)+').click()')
      async function wait(code,seconds=12) {
        const until = Date.now()+seconds*1000
        while(Date.now()<until) {
          if (await page(code)) return
          await new Promise(r=>setTimeout(r,80))
        }
        throw Error('Timeout: '+code+' / '+await page('document.getElementById("image-status").textContent'))
      }
      async function search(value) {
        await page('document.querySelector("#image-url").value='+JSON.stringify(value)+'; document.querySelector("#image-url").dispatchEvent(new Event("input"));document.querySelector("#image-search").requestSubmit()')
      }
      const group = format=>'#image-formats button[data-format="'+format+'"]'
      async function checkReveal(expectedNames,locale='ru') {
        assert.ok(await page("document.querySelector('#image-reveal').checkVisibility()"))
        assert.equal(await page("document.querySelector('#image-reveal').textContent.trim()"),locale==='ru'?'Показать в папке':'Show in folder')
        revealed=null
        await click('#image-reveal')
        await wait("!document.querySelector('#image-reveal').disabled")
        assert.deepEqual(revealed,{dir:folder,names:[...expectedNames].sort()})
      }
      const counts = ()=>page('Object.fromEntries([...document.querySelectorAll("#image-formats [data-format]")].map(el=>[el.dataset.format,Number(el.dataset.count)]))')
      const done = 'document.querySelector("#image-progress[role=progressbar]").getAttribute("aria-valuenow")==="100"'
      const card = name=>'[...document.querySelectorAll(".image-card")].find(c=>c.querySelector(".image-name").textContent==='+JSON.stringify(name)+').querySelector("input")'
      const observedResponse = route=>once(server,route,{signal:AbortSignal.timeout(12000)}).then(([response])=>response)
      async function clearResults() {
        assert.ok(await page('document.querySelector("#image-clear").checkVisibility() && !document.querySelector("#image-clear").disabled'))
        await click('#image-clear')
        assert.deepEqual(await page(`[
          document.querySelector('#image-url').value, document.querySelector('#image-url').disabled,
          document.querySelectorAll('.image-card').length, document.querySelector('#image-summary').checkVisibility(),
          document.querySelector('#image-analysis').checkVisibility(), document.querySelector('#image-status').textContent,
          document.querySelector('#image-save').disabled
        ]`),['',false,0,false,false,'',true])
        assert.deepEqual(await counts(),{})
        assert.equal(await page("document.querySelector('#image-reveal').checkVisibility()"),false)
      }
      const sortedFolder = ()=>fs.readdirSync(folder).sort()
      const foreign = Buffer.from('This file already belongs to the user.')
      const bytesFor = name=>[...mixedFiles.values()].find(file=>file.name===name).bytes
      async function saveMixed(selector,expectedNames,locale='ru') {
        const before = sortedFolder()
        const lastId = history.page().items[0]?.id || 0
        await click(selector)
        const status = (locale==='ru'?'Сохранено':'Saved')+' · '+expectedNames.length
        await wait('document.querySelector("#image-status").textContent==='+JSON.stringify(status))
        const actual = history.page().items.filter(row=>row.id>lastId)
        assert.deepEqual(actual.map(row=>row.name).sort(),[...expectedNames].sort())
        await checkReveal(expectedNames,locale)
        assert.deepEqual(sortedFolder(),before.concat(expectedNames).sort())
        for (const {name,success,bytes} of actual) {
          const original = bytesFor(name.replace(/ \(\d+\)(?=\.)/,''))
          assert.equal(success,1)
          assert.equal(bytes,original.length)
          assert.deepEqual(fs.readFileSync(path.join(folder,name)),original,name)
        }
        assert.deepEqual(fs.readFileSync(path.join(folder,'cover.png')),foreign)
      }
      await win.loadFile(path.join(root,'index.html'))
      const homeLabels = () => page(`[
        document.querySelector('[data-screen=home]').innerText.trim(),
        document.querySelector('#screen-home h1').textContent,
        document.querySelector('[data-screen=home]').title
      ]`)
      assert.deepEqual(await homeLabels(), Array(3).fill('Видео и аудио'))
      assert.equal(await page('document.querySelector("[data-screen=home] use").getAttribute("href")'), '#i-film')
      assert.equal(await page('document.querySelector("[data-screen=images]").innerText.trim()'), 'Изображения')
      await click('[data-screen=images]')
      await click('#image-open')
      await folderOpened
      await page(`(() => {
        const bar = document.querySelector('#image-progress[role=progressbar]')
        window.qaProgress = []
        window.qaObserver = new MutationObserver(()=>{
          qaProgress.push({percent:Number(bar.getAttribute('aria-valuenow')), visible:bar.checkVisibility(),
            cards:document.querySelectorAll('.image-card').length})
        })
        qaObserver.observe(bar,{attributes:true,attributeFilter:['aria-valuenow']})
      })()`)
      await search(address)
      await wait('document.querySelectorAll(".image-thumb img").length===3')
      await wait(done)
      const trace = await page('qaObserver.disconnect(); qaProgress')
      assert.equal(trace[0].percent,0)
      assert.equal(trace.at(-1).percent,100)
      assert.ok(trace.every((entry,i)=>entry.percent>=0 && entry.percent<=100 && (!i || trace[i-1].percent<=entry.percent)))
      assert.ok(trace.some(entry=>entry.visible && !entry.cards && entry.percent>0 && entry.percent<100))
      assert.ok(trace.some(entry=>entry.visible && entry.cards===3 && entry.percent>0 && entry.percent<100))
      assert.equal(await page('document.querySelectorAll(".image-card").length'),3)
      assert.equal(await page('document.querySelector("#image-save").disabled'),true)
      await click('#image-all')
      await page('[...document.querySelectorAll(".image-card")].find(c=>c.innerText.includes("background.svg")).querySelector("input").click()')
      await click('#image-save')
      await wait('document.querySelector("#image-status").textContent.includes("Сохранено · 2")')
      assert.deepEqual(fs.readdirSync(folder).sort(),['lazy.svg','plain.svg'])
      for (const name of fs.readdirSync(folder)) assert.equal(fs.readFileSync(path.join(folder,name),'utf8'),files.get('/'+name))
      assert.equal(history.page().totals.ok,2)
      destination=path.join(profile,'other-folder')
      await checkReveal(['lazy.svg','plain.svg'])
      assert.equal(await page("window.downloadash.invoke('reveal-saved-images','not-a-batch')"),'unavailable')
      destination=folder
      await search(address+'/variants')
      await wait('document.querySelectorAll(".image-thumb img").length===3 && document.querySelector("#image-grid").innerText.includes("Без миниатюры")')
      await wait(done)
      assert.deepEqual(await counts(),{all:4,svg:4})
      assert.deepEqual(await page(`(() => {
        document.querySelector('#image-formats button[data-format=svg]').click()
        document.querySelector('#image-clear').click()
        return [document.querySelector('#image-clear').disabled, document.querySelectorAll('.image-card').length]
      })()`),[true,4])
      await wait('document.querySelector("#image-status").textContent.includes("Сохранено · 4")')
      assert.ok(fs.readFileSync(path.join(folder,'large.svg')).equals(big))
      assert.deepEqual(history.page().items.slice(0,4).map(row=>row.name).sort(),['image.svg','large.svg','lazy (1).svg','plain (1).svg'])
      await search(address+'/empty')
      await wait('document.querySelector("#image-status").textContent.includes("не найдено")')
      assert.equal(await page('document.querySelectorAll(".image-card").length'),0)
      await search(address+'/missing')
      await wait('document.querySelector("#image-status").textContent.includes("Не удалось открыть")')
      fs.writeFileSync(path.join(folder,'cover.png'),foreign,{flag:'wx'})
      await search(address+'/mixed')
      await wait(done)
      const mixedCounts = {all:5,png:2,jpg:1,svg:1,webp:1}
      assert.deepEqual(await counts(),mixedCounts)
      await wait('[...document.querySelectorAll(".image-thumb img")].filter(img=>img.naturalWidth>0).length===5')
      assert.equal(await page('document.querySelector("#image-clear").innerText.trim()'),'Очистить')
      assert.equal(await page('document.querySelector("#image-formats-heading").innerText.trim()'),'Скачать по формату')
      assert.match(await page('document.querySelector('+JSON.stringify(group('all'))+').innerText'),/Все/)
      assert.match(await page('document.querySelector('+JSON.stringify(group('jpg'))+').innerText'),/JPEG/)
      assert.match(await page('document.querySelector('+JSON.stringify(group('webp'))+').innerText'),/WebP/)
      await page(card('mark.svg')+'.click()')
      await page(card('second.png')+'.click()')
      await saveMixed(group('png'),['cover (1).png','second.png'])
      assert.equal(await page(card('mark.svg')+'.checked'),true)
      await saveMixed('#image-save',['mark.svg'])
      await saveMixed(group('jpg'),['photo.jpg'])
      await saveMixed(group('svg'),['mark (1).svg'])
      await click('[data-lang=en]')
      assert.deepEqual(await homeLabels(), Array(3).fill('Video and audio'))
      assert.equal(await page('document.querySelector("#image-clear").innerText.trim()'),'Clear')
      assert.equal(await page('document.querySelector("#image-formats-heading").innerText.trim()'),'Download by format')
      assert.match(await page('document.querySelector('+JSON.stringify(group('all'))+').innerText'),/All/)
      assert.deepEqual(await counts(),mixedCounts)
      await saveMixed(group('all'),['cover (2).png','second (1).png','photo (1).jpg','mark (2).svg','tile.webp'],'en')
      await search(address+'/broken-image')
      await wait('document.querySelector("#image-formats button[data-format=png]")?.dataset.count==="2"')
      const beforeBad=history.page().totals.ok
      await click(group('png'))
      await wait('document.querySelector("#image-status").textContent.includes("Failed · 1")')
      assert.match(await page('document.querySelector("#image-status").textContent'),/Saved · 1/)
      assert.equal(fs.existsSync(path.join(folder,'broken.png')),false)
      assert.equal(history.page().totals.ok,beforeBad+1)
      const savedFiles = sortedFolder(), savedHistory = history.page()
      await clearResults()
      await click('[data-screen=history]')
      await wait('document.querySelectorAll("#history-list .h-file").length==='+savedHistory.items.length)
      assert.deepEqual(await page('[...document.querySelectorAll("#history-list .h-row")].map(row=>[row.querySelector(".h-file").textContent,Number(row.querySelector(".h-size").dataset.bytes)])'),
        savedHistory.items.map(row=>[row.name,row.bytes]))
      await click('[data-screen=images]')

      for (const [route,block] of [['/stall','/stall'],['/previews','/slow-preview.svg']]) {
        const pending = observedResponse(block)
        await search(address+route)
        const response = await pending
        if (block==='/slow-preview.svg') {
          await wait('document.querySelectorAll(".image-thumb img").length===3')
          const progress = await page(`(() => {
            const bar = document.querySelector('#image-progress[role=progressbar]')
            return {shown:bar.checkVisibility(), percent:Number(bar.getAttribute('aria-valuenow')),
              text:document.querySelector('#image-percent').textContent}
          })()`)
          assert.ok(progress.shown && progress.percent>0 && progress.percent<100)
          assert.equal(progress.text,progress.percent+'%')
          assert.match(await page('document.querySelector("#image-phase").textContent'),/about \d+ s left/)
          await click('[data-lang=ru]')
          assert.match(await page('document.querySelector("#image-phase").textContent'),/осталось около \d+ с/)
          await click('[data-lang=en]')
        }
        await clearResults()
        await search(address+'/replacement')
        response.end(block==='/stall'?mixedPage:art('gold'))
        await wait(done)
        assert.deepEqual(await counts(),{all:1,png:1})
        assert.deepEqual(await page('[...document.querySelectorAll(".image-name")].map(el=>el.textContent)'),['second.png'])
        assert.deepEqual(sortedFolder(),savedFiles)
        assert.deepEqual(history.page(),savedHistory)
      }
      console.log('PASS: byte-confirmed groups, one-click and manual downloads, unchanged existing file, SQLite history, determinate progress and clear during scan and preview.')
      await click('[data-theme-val=light]')
      await search(address)
      await wait('document.querySelectorAll(".image-thumb img").length===3')
      assert.equal(await page('document.querySelector("#image-find").textContent'),'Find')
      win.setContentSize(800,580)
      await wait('innerWidth===800')
      assert.ok(await page('["#image-url","#image-save","#image-license"].every(id=>{const r=document.querySelector(id).getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight})'))
      win.setContentSize(1100,800)
      console.log('PASS: three distinct thumbnails including scroll and CSS, two selected originals byte-for-byte, history, empty and HTTP error, RU/EN.')
      if (live) {
        await search(live)
        await wait('[...document.querySelectorAll(".image-card")].some(c=>c.querySelector("img")?.naturalWidth && c.innerText.includes("PNG"))',45)
        await page('[...document.querySelectorAll(".image-card")].find(c=>c.innerText.includes("PNG")).querySelector("input").click()')
        await click('#image-save')
        await wait('document.querySelector("#image-status").textContent.includes("Saved · 1")',30)
        const item = history.page().items[0]
        assert.equal(fs.statSync(path.join(folder,item.name)).size,item.bytes)
        console.log('LIVE:',live, await page('document.querySelectorAll(".image-card").length'),'candidates;',item.name,item.bytes,'bytes saved')
        if (process.env.DOWNLOADASH_IMAGE_CAPTURE) {
          await click('[data-lang=ru]')
          await click('[data-theme-val=dark]')
          await wait('[...document.querySelectorAll(".image-card")].every(c=>c.querySelector("img")?.naturalWidth || c.innerText.includes("Без миниатюры"))',60)
          assert.ok(await page('[...document.querySelectorAll(".image-thumb img")].every(img=>img.clientHeight<=img.parentElement.clientHeight+1 && img.clientWidth<=img.parentElement.clientWidth+1)'))
          await page('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
          const pic = await win.webContents.capturePage(undefined,{stayHidden:true})
          fs.writeFileSync(process.env.DOWNLOADASH_IMAGE_CAPTURE,pic.toPNG())
        }
      }
      await search(address+'/partial')
      await wait(done)
      await click(group('all'))
      await wait("document.querySelector('#image-reveal').checkVisibility()")
      assert.match(await page("document.querySelector('#image-status').textContent"),/(Сохранено|Saved) · 1.*(скачать|Failed) · 1/)
      const savedName=history.page().items[0].name
      const locale=await page('document.documentElement.lang')
      await checkReveal([savedName],locale)
      revealResult='unavailable'
      await checkReveal([savedName],locale)
      assert.match(await page("document.querySelector('#image-status').textContent"),/Не удалось открыть|Could not open/)
      await search(address+'/none-saved')
      await wait(done)
      await click(group('all'))
      await wait("/(Сохранено|Saved) · 0/.test(document.querySelector('#image-status').textContent)")
      assert.equal(await page("document.querySelector('#image-reveal').checkVisibility()"),false)
      const slowRequest = observedResponse('/stall')
      await search(address+'/stall')
      await slowRequest
      pageImages.dispose()
      await wait('document.getElementById("image-status").textContent.includes("Could not open") || document.getElementById("image-status").textContent.includes("Не удалось открыть")')
      assert.deepEqual(BrowserWindow.getAllWindows().map(w=>w.id),[win.id])
      app.exit(0)
    } catch (e) { console.error(e); app.exit(1) }
    finally { server?.close(); history?.close() }
  })
}
