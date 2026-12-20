// Run with node test-queue-ui.js. IPC fixtures keep the test offline.
// Pass a packaged app.asar to exercise the shipped renderer and preload.
const path = require('node:path')
const os = require('node:os')
const fs = require('node:fs')
const assert = require('node:assert/strict')

if (!process.versions.electron) {
  const tempRoot = fs.realpathSync(os.tmpdir())
  const tempProfile = fs.mkdtempSync(path.join(tempRoot, 'downloadash-queue-qa-'))
  let status
  try {
    const result = require('node:child_process').spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], {
      stdio: 'inherit', windowsHide: true, timeout: 30000,
      env: { ...process.env, DOWNLOADASH_QA_PROFILE: tempProfile }
    })
    if (result.error) throw result.error
    status = result.status
  } finally {
    const directory = fs.realpathSync(tempProfile)
    assert.equal(path.dirname(directory), tempRoot)
    assert.ok(path.basename(directory).startsWith('downloadash-queue-qa-'))
    fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  process.exit(status ?? 1)
}

const { app, BrowserWindow, ipcMain } = require('electron')
const appRoot = process.argv[2] ? path.resolve(process.argv[2]) : __dirname
const profile = process.env.DOWNLOADASH_QA_PROFILE || fs.mkdtempSync(path.join(os.tmpdir(), 'downloadash-queue-qa-'))
app.setPath('userData', profile)
app.disableHardwareAcceleration()
const history=require(path.join(appRoot,'history.cjs')).openHistory(path.join(profile,'history.sqlite'))
ipcMain.handle('get-history',(_,before)=>history.page(before))
ipcMain.handle('clear-history',()=>history.clear())

const calls = []
let fileAvailable = true, folderAvailable = true
const config = {
  'get-download-path': 'D:/fixture', 'get-sessions': {sites:[],warning:false}, 'get-quality': {},
  'get-lang': 'ru', 'get-theme': 'dark'
}
let tourSeen = true
ipcMain.handle('get-onboarding-done',()=>tourSeen)
ipcMain.handle('set-onboarding-done',()=>{tourSeen=true})
for (const [name, value] of Object.entries(config)) ipcMain.handle(name, () => value)
for (const name of ['download-queue', 'cancel-download', 'cancel-link-info', 'update-cookies','retry-update','install-update']) {
  ipcMain.on(name, (_, arg) => calls.push({ name, arg }))
}
const longTitle='Clip 7000 — evening light along the coast after the storm, extended cut'
const thumbnail='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6xY4AAAAASUVORK5CYII='
let finishSlowProbe
ipcMain.handle('get-link-info', (_, url, cardId) => {
  calls.push({name:'get-link-info',url,cardId})
  if(url.endsWith('/7999')) return new Promise(resolve=>{finishSlowProbe=resolve})
  const id=url.split('/').pop()
  const formats=id==='7002'?['webm']:id==='7003'?[]:['h264','h265','webm']
  return {title:id==='7000'?longTitle:'Clip '+id,thumbnail:id==='7000'?thumbnail:'',formats}
})
ipcMain.handle('drag-download', (_, itemId) => {
  calls.push({ name: 'drag-download', arg: itemId })
  return fileAvailable
})
ipcMain.handle('reveal-download', (_, itemId) => {
  calls.push({ name: 'reveal-download', arg: itemId })
  return fileAvailable
})
ipcMain.handle('choose-folder', () => 'D:/selected')
let finishSearch, finishPartial, partialRetries = 0
ipcMain.handle('youtube-search', (_, query, offset) => {
  if (query==='slow') return new Promise(resolve=>{finishSearch=resolve})
  if (query==='offline') return {error:'search-error'}
  if (query==='empty') return {items:[],next:null}
  const items=Array.from({length:20},(_,i)=>({id:String(offset+i).padStart(11,'0'),title:'Кукушка '+(offset+i),channel:'Кино',duration:388}))
  if (query==='partial') {
    if (offset===0) return {items:items.slice(0,8),next:8}
    if (!partialRetries++) return new Promise(resolve=>{finishPartial=resolve})
    return {items,next:null}
  }
  if (offset === 0) items[19]=items[0]
  return {items,next:offset===0?20:null}
})
ipcMain.handle('open-folder', () => {
  calls.push({name:'open-folder'})
  return folderAvailable
})
const pause = () => new Promise(resolve => setTimeout(resolve, 20))
async function until(check, description) {
  const deadline = Date.now() + 4000
  while (Date.now() < deadline) {
    if (await check()) return
    await pause()
  }
  throw Error(description)
}

app.whenReady().then(async () => {
  try {
    const win = new BrowserWindow({
      width: 1100, height: 882, show: false,
      webPreferences: { preload: path.join(appRoot, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: false }
    })
    const page = async script => {
      try { return await win.webContents.executeJavaScript(script, true) }
      catch (cause) { throw new Error('Renderer check failed: '+script.trim().slice(0,250), {cause}) }
    }
    const click = selector => page('document.querySelector(' + JSON.stringify(selector) + ').click()')
    const readText = selector => page('document.querySelector(' + JSON.stringify(selector) + ').textContent')
    async function checkModeColors(theme, selected, busy = false, row = 1) {
      const buttons = await page(`Array.from(document.querySelectorAll('.qrow:nth-child(${row}) [data-mode]'), button => {
        const label = getComputedStyle(button.querySelector('span')), icon = getComputedStyle(button.querySelector('svg'))
        return { mode: button.dataset.mode, pressed: button.getAttribute('aria-pressed'), disabled: button.disabled,
          color: label.color, stroke: icon.stroke, textShadow: label.textShadow, filter: icon.filter }
      })`)
      assert.equal(buttons.length, 2)
      for (const button of buttons) {
        const active = button.mode === selected
        const detail = `${theme} theme, ${button.mode}, ${button.pressed === 'true' ? 'selected' : 'unselected'}, ${busy ? 'busy' : 'idle'}`
        assert.equal(button.pressed, String(active), detail)
        assert.equal(button.disabled, busy, detail)
        assert.equal(button.stroke, button.color, detail + ': icon and label must match')
        const [r, g, b] = button.color.match(/\d+/g).map(Number)
        if (active) {
          assert.ok(g > r + 35 && g > b + 25, detail + ': expected green, got ' + button.color)
          assert.notEqual(button.textShadow, 'none', detail + ': missing label glow')
          assert.match(button.filter, /drop-shadow\(/, detail + ': missing icon glow')
        } else {
          assert.ok(Math.max(r,g,b) - Math.min(r,g,b) < 12, detail + ': expected a neutral color')
          assert.ok(theme === 'dark' ? r >= 215 : r <= 80, detail + ': unreadable neutral ' + button.color)
          assert.equal(button.textShadow, 'none', detail)
          assert.equal(button.filter, 'none', detail)
        }
      }
    }
    async function capture(selector, name) {
      if (!process.env.DOWNLOADASH_QA_CAPTURES) return
      await page(`Promise.all([...document.querySelectorAll(${JSON.stringify(selector)}+' img')].filter(img=>img.currentSrc).map(img=>img.decode())).then(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))`)
      const rect = await page(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`)
      const bounds = {x:Math.floor(rect.x),y:Math.floor(rect.y),width:Math.ceil(rect.width),height:Math.ceil(rect.height)}
      const pic = await win.webContents.capturePage(bounds,{stayHidden:true})
      assert.ok(!pic.isEmpty())
      fs.writeFileSync(path.join(process.env.DOWNLOADASH_QA_CAPTURES,name+'.png'),pic.toPNG())
    }
    const signal = (channel, payload) => {
      if(channel==='link-preview' && !payload.cardIds)
        payload={...payload,cardIds:calls.filter(c=>c.name==='get-link-info' && c.url===payload.url).map(c=>c.cardId)}
      if(channel==='queue-item-done' && !['cancelled','skipped'].includes(payload.result)) history.add(payload.title||'Clip',payload.result==='done',payload.bytes)
      win.webContents.send(channel,payload)
    }
    const matching = name => calls.filter(call => call.name === name)
    const importLinks = async urls => {
      await page(`
        document.querySelector('#link-input').value = ${JSON.stringify(urls.join('\n'))};
        document.querySelector('#link-input').dispatchEvent(new Event('input', {bubbles:true}));
        document.querySelector('#queue-add').click();
      `)
    }

    await win.loadFile(path.join(appRoot, 'index.html'))
    await until(() => page("document.querySelector('#folder-display').textContent === 'D:/fixture'"), 'Settings were not loaded')
    const reusedUrl='https://vk.com/video-42_73'
    await importLinks([reusedUrl,reusedUrl])
    await until(()=>matching('get-link-info').length===2,'Missing duplicate subscriptions')
    const oldIds=matching('get-link-info').map(request=>request.cardId)
    assert.ok(oldIds.every(id=>typeof id==='string') && oldIds[0]!==oldIds[1])
    await click('.remove-link')
    await until(()=>matching('cancel-link-info')[0]?.arg===oldIds[0],'Single remove did not unsubscribe its card')
    await click('#btn-clear')
    await until(()=>matching('cancel-link-info').length===2,'Clear did not unsubscribe its previews')
    assert.equal(matching('cancel-link-info')[1].arg,undefined)
    await importLinks([reusedUrl])
    await until(()=>matching('get-link-info').length===3,'Reimport missed its new subscription')
    const freshId=matching('get-link-info')[2].cardId
    assert.ok(!oldIds.includes(freshId))
    signal('link-preview',{url:reusedUrl,cardIds:oldIds,formats:['webm']})
    signal('link-preview',{url:reusedUrl,cardIds:[freshId],hasAudio:false})
    await click('.qrow [data-mode=audio]')
    await until(()=>readText('.qnote').then(text=>text.includes('Рекомендуем выбрать')),'Current preview did not reach its new card')
    await click('.qrow [data-mode=video]')
    assert.notEqual(await page("document.querySelector('.qrow select').value"),'webm','Late old preview reached the reimported card')
    await click('#btn-clear')
    signal('update-status','downloading')
    await until(()=>readText('#update-banner').then(text=>text.includes('Загружается')), 'Update download status')
    signal('update-status','failed')
    await until(()=>readText('#update-banner').then(text=>text.includes('повторить')), 'Update retry in Russian')
    await click('[data-lang=en]')
    assert.match(await readText('#update-banner'), /retry/)
    await click('#update-banner')
    await until(()=>matching('retry-update').length===1, 'Retry command')
    assert.equal(matching('install-update').length,0)
    signal('update-status','ready')
    await until(()=>readText('#update-banner').then(text=>text.includes('install')), 'Retry recovered')
    await click('#update-banner')
    await until(()=>matching('install-update').length===1, 'Install command')
    signal('update-status','mac-ready')
    await until(()=>readText('#update-banner').then(text=>text.includes('DMG')), 'Download the latest Mac build')
    assert.equal(await page("document.querySelector('#update-banner').disabled"),false)
    signal('update-status','idle')
    await until(()=>page("document.querySelector('#update-banner').hidden"), 'No update available')
    await click('[data-lang=ru]')
    await page(`
      window.testNotices = [];
      window.Notification = class { static permission='granted'; constructor(_, options){ testNotices.push(options.body) } }
      true
    `)

    const urls = Array.from({ length: 16 }, (_, i) => 'https://youtu.be/' + (7000 + i))
    const unsupported = ['https://vimeo.com/72058568','https://player.vimeo.com/video/72058568']
    await importLinks([unsupported[0], ...urls, unsupported[1]])
    assert.equal(await page("document.querySelector('#link-input').value"), unsupported.join('\n'))
    assert.match(await readText('#import-feedback'), /неподдерживаемых сайтов.*2/i)
    assert.equal(await page("document.querySelectorAll('.qrow').length"), 16)
    await until(() => page("document.querySelector('.qrow').innerText.includes('Clip 7000')"), 'Preview title was not displayed')
    const choices = row => page("Array.from(document.querySelectorAll('.qrow')["+row+"].querySelector('select').options, o=>o.value)")
    const selectFormat = (row,value) => page(`
      { const select=document.querySelectorAll('.qrow')[${row}].querySelector('select');
        select.value=${JSON.stringify(value)}; select.dispatchEvent(new Event('change',{bubbles:true})); }
    `)
    assert.deepEqual(await choices(0),['h264','h265','webm'])
    assert.deepEqual(await choices(2),['webm'])
    assert.deepEqual(await choices(3),['h264'])
    assert.equal(await page("document.querySelector('.qrow:nth-child(3) select').disabled"),true)
    await until(()=>page("document.querySelector('.cover img').naturalWidth>0"), 'Preview did not load')
    await page("document.querySelector('.qtitle').focus({preventScroll:true}); document.querySelector('.qtitle').dispatchEvent(new FocusEvent('focus'))")
    await until(()=>page("document.querySelector('#title-tip').matches(':popover-open')"),'Full title did not open on keyboard focus')
    assert.equal(await readText('#title-tip'), longTitle)
    await click('.qrow .subs')
    await click('.qrow .mode-switch button:last-child')
    assert.deepEqual(await choices(0),['mp3','m4a','wav'])
    await selectFormat(0,'wav')
    assert.equal(await page("document.querySelector('.qrow .subs').hidden"),true)
    assert.equal(await page("document.querySelector('.qrow .format-note').hidden"),false)
    const inspectPicker = bottom => page(`
      { const select=document.querySelector('.qrow select')
        if (${bottom}) { select.style.position='fixed'; select.style.bottom='8px'; select.style.width='121px' }
        select.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))
        select.showPicker()
        const anchor=select.getBoundingClientRect(), first=select.options[0].getBoundingClientRect()
        const last=select.options[select.options.length-1].getBoundingClientRect()
        ;({ open:select.matches(':open'), aligned:Math.abs(first.left-anchor.left)<12,
            fits:first.top>=0 && last.bottom<=innerHeight, above:last.bottom<anchor.top, below:first.top>anchor.bottom })
      }
    `)
    const dismissPicker = async () => {
      win.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'})
      win.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'})
      await until(()=>page("!document.querySelector('.qrow select').matches(':open')"),'Format menu did not close')
    }
    assert.deepEqual(await inspectPicker(false),{open:true,aligned:true,fits:true,above:false,below:true})
    await dismissPicker()
    assert.deepEqual(await inspectPicker(true),{open:true,aligned:true,fits:true,above:true,below:false})
    await dismissPicker()
    await page("document.querySelector('.qrow select').style.cssText=''")
    await click('.qrow .mode-switch button:first-child')
    assert.equal(await page("document.querySelector('.qrow .subs').getAttribute('aria-checked')"),'true')
    await selectFormat(0,'webm')
    await inspectPicker(false)
    signal('link-preview',{url:urls[0],formats:['h265','webm']})
    await until(()=>choices(0).then(options=>options.length===2),'Open picker missed updated formats')
    assert.deepEqual(await page("({open:document.querySelector('.qrow select').matches(':open'),tag:document.activeElement.tagName,value:document.activeElement.value})"),
      {open:true,tag:'OPTION',value:'webm'})
    await dismissPicker()
    await click('.qrow .mode-switch button:last-child')
    assert.equal(await page("document.querySelector('.qrow select').value"),'wav')
    await click('.qrow:nth-child(2) .subs')
    await selectFormat(1,'h265')
    for (const theme of ['light', 'dark']) {
      await click('.rail-foot [data-theme-val='+theme+']')
      assert.equal(await page("document.documentElement.dataset.theme"), theme)
      for (const mode of ['video', 'audio']) {
        await click('.qrow [data-mode='+mode+']')
        await checkModeColors(theme, mode)
      }
    }
    win.setContentSize(800,600)
    await until(()=>page('innerWidth===800'), 'Window did not resize')
    assert.equal(await page(`[...document.querySelectorAll('.qrow:first-child .mode-switch, .qrow:first-child .format-field, .qrow:first-child .qslot, #btn-folder')].every(el=>{
      const r=el.getBoundingClientRect(); return el.hidden || (r.left>=0 && r.right<=innerWidth && r.width>0)
    })`), true)
    win.setContentSize(1100,840)
    await until(()=>page('innerWidth===1100'), 'Window did not restore')
    await click('#btn-start')
    await click('#btn-start')
    await until(() => matching('download-queue').length > 0, 'Queue was not dispatched')
    assert.deepEqual(matching('download-queue').map(call => call.arg), [
      urls.map((url, index) => ({
        url, audioOnly:index===0, subtitles:index===1, audioFormat:index===0?'wav':'mp3',
        formatExplicit:index<2, format:({0:'webm',1:'h265',2:'webm'})[index] || 'h264'
      }))
    ])

    const cardHeight=await page("document.querySelector('.qrow').getBoundingClientRect().height")
    signal('queue-started')
    signal('queue-item-start', { index: 0, itemId: 101 })
    await until(() => page("!!document.querySelector('.st-active')"), 'No active card')
    for (const theme of ['light', 'dark']) {
      await click('.rail-foot [data-theme-val='+theme+']')
      await checkModeColors(theme, 'audio', true)
      await checkModeColors(theme, 'video', true, 2)
    }
    assert.equal(await page("document.querySelector('.st-active .qtrack').hasAttribute('aria-valuenow')"),false)
    for(const percent of [0,64,100]){
      signal('queue-progress',{index:0,text:'[download] '+percent+'% of 2.00MiB'})
      await until(()=>page("document.querySelector('.st-active .qtrack').getAttribute('aria-valuenow')").then(n=>n===String(percent)),'Missing download percentage')
      assert.equal(await page(`(() => {
        const row=document.querySelector('.st-active')
        const r=row.getBoundingClientRect(), track=row.querySelector('.qtrack').getBoundingClientRect(), fill=row.querySelector('.qfill').getBoundingClientRect()
        return Math.abs(r.left-track.left)<1 && Math.abs(r.right-track.right)<1 && Math.abs(r.bottom-track.bottom)<1 &&
          Math.abs(r.height-${cardHeight})<1 && Math.abs(fill.width-track.width*${percent}/100)<1 &&
          row.querySelector('.qmeta').textContent.includes('${percent}%')
      })()`),true)
      if(percent===64) await capture('.st-active','progress-ru-dark')
    }
    signal('queue-progress',{index:0,text:'',phase:'verify'})
    await until(()=>page("document.querySelector('.st-active .qmeta').textContent.includes('Проверяем файл')"),'Missing verification status')
    await click('.st-active .qslot')
    await click('.qrow .qslot')
    await until(() => matching('cancel-download').length > 0, 'No cancellation request')
    assert.deepEqual(matching('cancel-download').map(call => call.arg), [101])
    signal('queue-item-done', { index: 0, itemId: 101, result: 'cancelled' })
    for (let i = 1; i < urls.length; i++) {
      const itemId = i + 101
      signal('queue-item-start', { index: i, itemId })
      signal('queue-item-done', {
        index: i, itemId, result: i === 1 ? 'error' : 'done',
        title: 'Downloaded ' + i, bytes: 1048576, canOpen: i >= 2, extension: i===2?'webm':'mp4'
      })
    }
    signal('queue-finished', { done: 14, error: 1, cancelled: 1, audioDone: 0, audioOnly: false })
    await until(() => page('testNotices.length === 1'), 'No completion notice')
    assert.equal(await page('testNotices[0]'), await readText('#queue-status'))
    await click('.rail-btn[data-screen=history]')
    await until(()=>readText('#history-ok').then(n=>n==='14'),'Saved totals missing')
    await click('.rail-btn[data-screen=home]')
    assert.equal(await readText('#history-err'), '1')
    assert.equal(await readText('#history-total'), '14 МБ')
    assert.match(await page("document.querySelector('.st-done').innerText"), /Downloaded 2/)
    assert.equal(await page("document.querySelector('.st-done .file-grip').draggable"), true)
    assert.equal(await page("document.querySelector('.st-cancelled .file-grip').draggable"), false)
    assert.equal(await page("document.querySelector('.st-done .qslot').draggable"), false)
    assert.equal(await page("[...document.querySelectorAll('.qprogress')].every(el=>el.hidden)"),true)
    const removeFits=()=>page(`(() => {
      const row=document.querySelector('.st-done')
      const x=row.querySelector('.remove-link').getBoundingClientRect(), a=row.querySelector('.qslot').getBoundingClientRect(), r=row.getBoundingClientRect()
      const action=row.querySelector('.qslot'), label=document.createRange()
      label.selectNodeContents(action)
      return label.getClientRects().length===1 && action.scrollWidth<=action.clientWidth && x.width>=28 && x.height>=28 && x.left>=a.right+6 && r.right-x.right>=10 && r.bottom>=x.bottom && x.top>=r.top+8
    })()`)
    assert.equal(await removeFits(),true)
    await capture('.st-done','completed-ru-dark')
    const dragTitle = () => page("document.querySelector('.st-done .qtitle').dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true}))")
    assert.equal(await dragTitle(), false)
    await until(() => matching('drag-download').length === 1, 'File drag did not start')
    assert.equal(matching('drag-download')[0].arg, 103)
    fileAvailable = false
    await dragTitle()
    await until(() => page("!document.querySelector('.st-done .qnote').hidden"), 'Missing drag source should be reported')
    fileAvailable = true
    await dragTitle()
    await until(() => page("document.querySelector('.st-done .qnote').hidden"), 'Retry should clear the drag error')
    assert.match(await readText('.st-done .qmeta'),/WebM/i)
    await page("document.querySelector('.st-done .drag-handle').dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true}))")
    await until(()=>matching('drag-download').length===4,'Explicit file grip did not dispatch drag')
    assert.equal(await readText('.st-done .qslot'), 'Показать в папке')
    await click('.st-done .qslot')
    await until(() => matching('reveal-download').length > 0, 'Completed file did not open')
    assert.equal(matching('reveal-download')[0].arg, 103)
    fileAvailable = false
    await click('.st-done .qslot')
    await until(() => page("!document.querySelector('.st-done .qnote').hidden"), 'A missing file needs an explanation')
    fileAvailable = true
    await click('.st-done .qslot')
    await until(() => page("document.querySelector('.st-done .qnote').hidden"), 'A successful retry should clear the old error')

    await click('.rail-btn[data-screen=settings]')
    assert.equal(await page("document.querySelector('.screen.active').id"), 'screen-settings')
    assert.equal(await page("document.querySelector('#session-service option[value=vimeo]') === null"), true)
    await click('#lang-seg [data-lang-val=en]')
    assert.equal(await readText('#history-total'), '14 MB')
    assert.equal(await readText('.st-done .qslot'), 'Show in folder')
    await click('#btn-choose-folder-2')
    await until(() => readText('#folder-display').then(value => value === 'D:/selected'), 'Folder displays disagree')
    await click('#btn-cookies')
    await until(() => matching('update-cookies').length === 1, 'Refresh button did not dispatch')
    signal('cookies-result', {success:true,message:'saved',sites:['youtube']})
    await until(()=>page("!document.querySelector('#btn-remove-session').hidden"),'Saved session was not shown')
    await click('#btn-remove-session')
    await until(()=>matching('update-cookies').length===2,'Remove session was not dispatched')
    signal('cookies-result',{success:true,message:'removed',sites:[]})
    await click('.rail-btn[data-screen=home]')
    folderAvailable=false
    await click('#btn-folder')
    await until(() => matching('open-folder').length === 1, 'Folder button did not dispatch')
    await until(()=>page("!document.querySelector('#folder-feedback').hidden"),'Missing folder is not reported')
    assert.match(await readText('#folder-feedback'),/unavailable/)
    await click('[data-lang=ru]')
    assert.match(await readText('#folder-feedback'),/Нажмите «Изменить»/)
    await click('#btn-choose-folder')
    await until(()=>page("document.querySelector('#folder-feedback').hidden"),'Choosing a folder did not clear the warning')
    folderAvailable=true
    await click('[data-lang=en]')
    await click('.st-cancelled .qslot')
    await until(() => matching('download-queue').length === 2, 'Retry did not start')
    assert.deepEqual(matching('download-queue')[1].arg, [{ url: urls[0], audioOnly: true, subtitles: false, format:'webm', formatExplicit:true, audioFormat:'wav' }])
    signal('queue-started')
    signal('queue-item-start', { index: 0, itemId: 204 })
    signal('queue-item-done', { index: 0, itemId: 204, result: 'done', title: 'Audio', bytes: 1024, canOpen: true })
    signal('queue-finished', { done: 1, error: 0, cancelled: 0, audioOnly: true, audioDone: 1 })
    await until(() => page('testNotices.length === 2'), 'No audio completion notice')
    assert.match(await page('testNotices[1]'), /audio/i)
    signal('queue-finished', {done:0,error:0,cancelled:1,audioDone:0})
    await until(()=>readText('#queue-status').then(text=>text==='Download cancelled'),'No cancellation status')
    assert.equal(await page('testNotices.length'),2)
    await click('.rail-btn[data-screen=about]')
    for(const [language,theme] of [['ru','dark'],['en','light']]){
      await click('[data-lang='+language+']')
      await click('[data-theme-val='+theme+']')
      await click('#btn-help')
      await until(()=>page(`[...document.querySelectorAll('#download-guide img')].every(img=>img.complete && img.naturalWidth>0 && img.src.includes('/${language}-${theme}-'))`),'Guide images did not load')
      assert.equal(await page("document.querySelector('#doc-overlay').open && document.querySelectorAll('#download-guide li').length===4"),true)
      assert.equal(await readText('#download-guide h3'),language==='ru'?'Найдите видео или вставьте ссылку':'Find a video or paste a link')
      await capture('#doc-overlay','guide-'+language+'-'+theme)
      await click('#doc-close')
      await click('[data-doc=release]')
      const title=await readText('#doc-title')
      assert.ok(title.includes(await readText('#about-version')))
      const version=await readText('#about-version')
      const prefix=process.platform==='darwin' && fs.existsSync(path.join(appRoot,'MAC_NOTES_v'+version+'.md'))?'MAC_NOTES_v':'RELEASE_NOTES_v'
      const notes=fs.readFileSync(path.join(appRoot,prefix+version+'.md'),'utf8').split(/^## /m)
      assert.equal(notes.length,2)
      const expected=notes[language==='ru'?0:1].split('\n').slice(1).join('\n').trim()
      assert.ok(expected.length)
      assert.equal((await readText('#doc-body')).replace(/\r\n/g,'\n'),expected.replace(/\r\n/g,'\n'))
      assert.equal(await page("document.querySelector('#download-guide').hidden"),true)
      await click('#doc-close')
    }
    win.setContentSize(800,600)
    await until(()=>page('innerWidth===800'),'Compact help size did not apply')
    await click('#btn-help')
    assert.equal(await page(`(() => {
      const guide=document.querySelector('#download-guide')
      guide.scrollTop=guide.scrollHeight
      const bottom=guide.lastElementChild.getBoundingClientRect().bottom
      return bottom<=innerHeight && guide.scrollWidth===guide.clientWidth && document.querySelector('#doc-close').getBoundingClientRect().top>=0
    })()`),true)
    await click('#doc-close')
    await click('.rail-btn[data-screen=home]')
    assert.equal(await removeFits(),true)
    await click('[data-lang=ru]')
    assert.equal(await removeFits(),true)
    await click('.st-done .remove-link')
    assert.equal(await page("document.querySelectorAll('.qrow').length"),15)
    await click('.rail-btn[data-screen=history]')
    await until(()=>readText('#history-ok').then(n=>n==='15'),'Audio record missing')
    await win.loadFile(path.join(appRoot,'index.html'))
    await until(()=>page("document.querySelector('#folder-display')?.textContent==='D:/fixture'"),'Profile reload failed')
    assert.equal(await page("document.querySelectorAll('.qrow').length"),0)
    await click('.rail-btn[data-screen=history]')
    await until(()=>page("document.querySelectorAll('#history-list .h-row').length===16"),'Saved history did not survive restart')
    assert.equal(await readText('#history-ok'),'15')
    await click('#btn-history-clear')
    await until(()=>readText('#history-ok').then(n=>n==='0'),'History clear did not finish')
    assert.equal(await readText('#history-err'), '0')
    await click('.rail-btn[data-screen=home]')
    await click('#btn-clear')
    assert.equal(await page("document.querySelectorAll('.qrow').length"), 0)
    await page("document.querySelector('#format-select').value='h265'")
    const slowUrl='https://youtu.be/7999'
    await importLinks([slowUrl])
    await click('.qrow .qslot')
    await until(()=>matching('download-queue').at(-1).arg[0].url===slowUrl,'Immediate download blocked on metadata')
    const sent=matching('download-queue').at(-1).arg[0]
    assert.equal(sent.format,'h265')
    assert.equal(sent.formatExplicit,false)
    signal('link-preview',{url:slowUrl,title:'Early title',formats:['webm']})
    await until(()=>readText('.qtitle').then(title=>title==='Early title'),'Partial title was not applied')
    assert.equal(await page("document.querySelector('.qrow select').value"),'h265')
    finishSlowProbe({title:'Early title',formats:['webm']})
    const unreadableFile='D:/fixture/'+('x'.repeat(140))+'.mp4'
    signal('queue-item-start',{index:0,itemId:301})
    signal('queue-item-done',{index:0,itemId:301,result:'error',canOpen:false,unreadableFile})
    signal('queue-finished',{done:0,error:1,cancelled:0,audioDone:0})
    await until(()=>readText('.st-error .qnote').then(text=>text.includes(unreadableFile) && text.includes('другую папку')),
      'Damaged output should identify the file and explain how to retry')
    assert.equal(await page("document.querySelector('.st-error .qnote').scrollWidth<=document.querySelector('.st-error').clientWidth"),true)
    await until(()=>page("document.querySelector('.qrow select').value==='webm'"),'Retry did not get newly discovered format')
    await click('#btn-clear')
    const repeatedUrl = 'https://www.youtube.com/shorts/hayvX0hUESM'
    await importLinks([repeatedUrl])
    await click('.qrow .qslot')
    signal('queue-item-start', {index:0,itemId:501})
    signal('queue-item-done', {index:0,itemId:501,result:'done',title:'Original',extension:'mp4',canOpen:true})
    signal('queue-finished', {done:1,error:0,cancelled:0,audioDone:0})
    await until(()=>page("!!document.querySelector('.st-done')"),'First video did not finish')
    await importLinks([repeatedUrl, repeatedUrl])
    assert.equal(await page("document.querySelectorAll('.st-queued').length"),2,'Each repeated link must create a new card')
    signal('link-preview',{url:repeatedUrl,formats:['webm']})
    await until(()=>page("[...document.querySelectorAll('.st-queued .format-field:not(.quality-field) select')].every(select=>select.value==='webm')"),'Matching cards missed the shared preview')
    await click('.qrow:nth-child(2) [data-mode=audio]')
    assert.equal(await page("document.querySelector('.qrow:nth-child(3) [data-mode=video]').getAttribute('aria-pressed')"),'true')
    const beforeRepeat = matching('download-queue').length
    await click('#btn-start')
    await until(()=>matching('download-queue').length>beforeRepeat,'Duplicate jobs were not sent')
    assert.deepEqual(matching('download-queue').at(-1).arg.map(item=>[item.url,item.audioOnly]),[[repeatedUrl,true],[repeatedUrl,false]])
    assert.equal(await readText('.st-done .qtitle'),'Original')
    await click('.st-done .qslot')
    await until(()=>matching('reveal-download').at(-1).arg===501,'First card lost its file')
    await win.loadFile(path.join(appRoot,'index.html'))
    await until(()=>page("document.querySelector('#folder-display')?.textContent==='D:/fixture'"),'Profile reload failed')
    const tt = 'https://www.tiktok.com/@artist/video/123'
    await importLinks([tt,'https://vt.tiktok.com/Ztest/'])
    assert.equal(await page("document.querySelector('.qrow select').selectedOptions[0].textContent"),'MP4 · TikTok')
    assert.equal(await page("document.querySelector('.qrow .subs').hidden"),true)
    await click('#btn-start')
    signal('queue-item-start',{index:0,itemId:951})
    signal('queue-item-done',{index:0,itemId:951,result:'skipped',reason:'tt-disabled'})
    signal('queue-item-start',{index:1,itemId:952})
    signal('queue-retry-scheduled',{index:1,itemId:952,reason:'tt-network',retryAt:Date.now()+5000})
    await until(()=>page("!!document.querySelector('.st-retry-wait')"),'Deferred retry is invisible')
    assert.match(await readText('.st-retry-wait .qmeta'),/Автоповтор через/)
    assert.match(await readText('#queue-status'),/автоповтора/)
    assert.equal(await page("document.querySelector('.st-retry-wait .qslot').disabled"),false)
    signal('queue-item-start',{index:1,itemId:952,retry:true})
    await until(()=>readText('#queue-status').then(v=>v==='Повторная загрузка'),'Retry did not start visibly')
    signal('queue-item-done',{index:1,itemId:952,result:'error',reason:'tt-network'})
    signal('queue-finished',{done:0,error:1,skipped:1,cancelled:0})
    await until(()=>readText('#queue-status').then(v=>v.includes('Пропущено: 1')),'Missing skipped count')
    assert.equal(await page("document.querySelector('.st-skipped .qslot').disabled"),true)
    assert.equal(await page("document.querySelector('.st-skipped .file-grip').draggable"),false)
    assert.match(await readText('.st-skipped .qnote'),/Скачивание отключено/)
    assert.match(await readText('.st-error .qnote'),/Проверьте подключение/)
    assert.match(await readText('.st-error .qnote'),/Автоповтор не помог/)
    assert.equal(await readText('.st-error .qslot'),'Повторить')
    await click('[data-lang=en]')
    assert.match(await readText('.st-skipped .qnote'),/Downloads are disabled/)
    assert.equal(await readText('.st-error .qslot'),'Retry')
    const prev=matching('download-queue').length
    await click('.st-error .qslot')
    await until(()=>matching('download-queue').length===prev+1,'TikTok retry not dispatched')
    assert.deepEqual(matching('download-queue').at(-1).arg.map(e=>e.url),['https://vt.tiktok.com/Ztest/'])
    await win.loadFile(path.join(appRoot,'index.html'))
    await until(()=>page("document.querySelector('#folder-display')?.textContent==='D:/fixture'"),'New queue did not load')
    await importLinks(['https://youtu.be/7001'])
    await click('.qrow [data-mode=audio]')
    signal('link-preview',{url:'https://youtu.be/7001',hasAudio:false})
    await until(()=>readText('.qnote').then(v=>v.includes('Рекомендуем выбрать')),'Early audio hint missing')
    await click('.qslot')
    signal('queue-item-start',{index:0,itemId:990})
    signal('queue-item-done',{index:0,itemId:990,result:'error',reason:'no-audio'})
    signal('queue-finished',{done:0,error:1})
    await until(()=>readText('.qslot').then(v=>v==='Скачать видео'),'Missing silent video action')
    assert.match(await readText('.qnote'),/нет звуковой дорожки/)
    await click('.qslot')
    await until(()=>matching('download-queue').at(-1).arg[0].audioOnly===false,'Silent clip action did not choose video')
    await win.loadFile(path.join(appRoot,'index.html'))
    await until(()=>page("document.querySelector('#folder-display')?.textContent==='D:/fixture'"),'Fresh search window')
    async function search(query) {
      await page(`{ const field=document.querySelector('#link-input'); field.value=${JSON.stringify(query)};
        field.dispatchEvent(new Event('input')); field.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})) }`)
    }
    await search('Кино Кукушка')
    await until(()=>page("document.querySelectorAll('.yt-result').length===10"),'First ten search results')
    await click('.yt-add')
    assert.equal(await readText('.qtitle'),'Кукушка 0')
    assert.ok(await page("document.querySelector('.yt-add').disabled"))
    await click('#yt-more')
    await until(()=>page("document.querySelectorAll('.yt-result').length===20"),'Next ten results')
    await page("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))")
    assert.ok(await page("document.querySelector('#yt-panel').hidden"))
    assert.equal(await readText('#queue-count'),'1')
    await search('slow')
    await until(()=>!!finishSearch,'Delayed request')
    await search('empty')
    await until(()=>readText('#yt-status').then(s=>s.includes('Ничего')),'Empty search')
    finishSearch({items:[{id:'12345678901',title:'stale'}],next:null})
    await search('offline')
    await until(()=>page("!document.querySelector('#yt-more').hidden && document.querySelector('#yt-more').textContent.includes('Повторить')"),'Retry search')
    assert.equal(await page("document.querySelectorAll('.yt-result').length"),0)
    await click('[data-lang=en]')
    assert.equal(await readText('#yt-more'),'Retry')
    await click('#yt-close')
    await click('#finder-links')
    assert.equal(await page("document.querySelector('#link-input').placeholder"),'Paste a link or a list of links')
    await click('#finder-youtube')
    await click('#open-tour')
    assert.ok(await page("document.querySelector('#tour').open"))
    await click('#tour-next')
    assert.match(await readText('#tour-caption'),/link/i)
    for (const site of ['YouTube','VK','TikTok','Instagram','Pinterest']) assert.ok((await readText('#tour-sites')).includes(site))
    await click('#tour-next')
    assert.match(await readText('#tour-caption'),/image/i)
    await click('#tour-next')
    assert.ok(await page("!document.querySelector('#tour').open"))
    await click('[data-lang=ru]')
    for (const theme of ['dark','light']) {
      await click('[data-theme-val='+theme+']')
      for (const active of ['finder-links','finder-youtube']) {
        await click('#'+active)
        const keys=await page(`[...document.querySelectorAll('.finder-tools .finder-modes button')].map(b=>{
          const s=getComputedStyle(b), rect=b.getBoundingClientRect()
          return {id:b.id,label:b.textContent.trim(),pressed:b.getAttribute('aria-pressed'),color:s.color,
            depth:s.getPropertyValue('--face-offset').trim(),w:rect.width,h:rect.height}
        })`)
        assert.deepEqual(keys.map(k=>k.label),['Поиск на YouTube','Вставить ссылку'])
        assert.ok(Math.abs(keys[0].w-keys[1].w)<=1 && keys[0].h===keys[1].h)
        for (const key of keys) {
          const selected=key.id===active
          assert.equal(key.pressed,String(selected))
          assert.equal(key.depth,selected?'1px':'0px')
          const [r,g,b]=key.color.match(/\d+/g).map(Number)
          if(selected) assert.ok(g>r+35 && g>b+25)
          else assert.ok(Math.max(r,g,b)-Math.min(r,g,b)<12)
        }
        assert.ok(await page("document.activeElement.id==='link-input'"))
      }
    }
    await page("linkInput.value='Кино';linkInput.dispatchEvent(new Event('input'))")
    await click('#finder-links')
    await page("linkInput.value='https://youtu.be/example1234';linkInput.dispatchEvent(new Event('input'))")
    await click('#finder-youtube')
    assert.equal(await page('linkInput.value'),'Кино')
    await click('#finder-links')
    assert.equal(await page('linkInput.value'),'https://youtu.be/example1234')
    assert.equal(await readText('#queue-add'),'Добавить в очередь')
    await click('#queue-add')
    assert.equal(await page("queueItems.at(-1).url"),'https://youtu.be/example1234')
    await click('#finder-youtube')
    await click('#finder-example')
    await until(()=>page("document.querySelectorAll('.yt-result').length===10"),'One-click search example')
    await search('partial')
    await until(()=>!!finishPartial,'Second request for the short page')
    assert.equal(await page("document.querySelectorAll('.yt-result').length"),8,'Already received results should be usable while the next request is pending')
    finishPartial({error:'search-error'})
    await until(()=>readText('#yt-more').then(label=>label==='Повторить'),'Retry incomplete page')
    await click('#yt-more')
    await until(()=>page("document.querySelectorAll('.yt-result').length===10"),'Retry fills the rest of the ten')
    await click('#open-tour')
    assert.ok(await page("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))"),'Search must leave Esc to the modal')
    assert.equal(await page("document.querySelector('#yt-panel').hidden"),false)
    await click('#tour-close')
    const countBefore = await readText('#queue-count')
    await search('урок о https://vk.com/video-42_73')
    await until(()=>page("document.querySelectorAll('.yt-result').length===10"),'Text containing a URL stays a search')
    assert.equal(await readText('#queue-count'),countBefore)
    await search('youtu.be/jNQXAC9IVRw')
    assert.equal(await page("queueItems.at(-1).url"),'https://youtu.be/jNQXAC9IVRw')
    tourSeen=false
    await win.loadFile(path.join(appRoot,'index.html'))
    await until(()=>page("document.querySelector('#tour').open"),'Tour on first launch after installation')
    assert.equal(await readText('.tour-counter'),'1 / 3')
    await click('#tour-close')
    await until(()=>tourSeen,'Remember the displayed tour')
    await win.loadFile(path.join(appRoot,'index.html'))
    await until(()=>page("document.querySelector('#folder-display').textContent==='D:/fixture'"),'Ordinary restart')
    assert.ok(await page("!document.querySelector('#tour').open"))
    await click('#finder-links')
    const first='https://vk.com/video-42_901',second='https://vk.com/video-42_902'
    await importLinks([first,second])
    await until(()=>page("document.querySelectorAll('.qrow').length===2"),'Missing quality test cards')
    const quality='.quality-field select'
    const change=async(row,value)=>page(`{const s=document.querySelectorAll(${JSON.stringify(quality)})[${row}];
      s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change',{bubbles:true}));true}`)
    assert.ok(await page("document.querySelector('.quality-field select option[value=\"720\"]').text.includes('?')"))
    await change(0,'720')
    signal('link-preview',{url:first,formats:['h264','webm'],levels:{auto:[1440,1080,720,360],h264:[720,360],h265:[],webm:[1440,1080]}})
    await until(()=>page("document.querySelector('.quality-field select option[value=\"720\"]').text==='720p'"),'Available resolutions not applied')
    const sizes=()=>page("[...document.querySelector('.quality-field select').options].map(o=>o.value)")
    assert.deepEqual(await sizes(),['0','1440','1080','720','360'],'A default codec must not hide available sizes')
    assert.equal(await page("document.querySelector('.quality-field select').value"),'720')
    await page("{const s=document.querySelector('.quality-field select');s.focus();s.showPicker();true}")
    assert.ok(await page("document.querySelector('.quality-field select').matches(':open')"))
    win.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'})
    win.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'})
    await until(()=>page("!document.querySelector('.quality-field select').matches(':open')"),'Resolution list did not close')
    await change(0,'1440')
    assert.equal(await page("document.querySelector('.format-field select').value"),'auto')
    await change(0,'720')
    assert.equal(await page("document.querySelector('.format-field select').value"),'h264')
    await page("{const s=document.querySelector('.format-field select');s.value='webm';s.dispatchEvent(new Event('change'));true}")
    await change(0,'1080')
    assert.deepEqual(await sizes(),['0','1440','1080'],'An explicitly chosen codec must keep its own sizes')
    await click('.qrow:nth-child(2) [data-mode=audio]')
    await change(1,'192')
    if(process.env.DOWNLOADASH_QA_CAPTURES){
      win.setContentSize(1024,900)
      await until(()=>page('innerWidth===1024'),'Quality preview size')
      await capture('#queue-list','card-quality')
    }
    const beforeQuality=matching('download-queue').length
    await click('#btn-start')
    await until(()=>matching('download-queue').length>beforeQuality,'Quality choices not submitted')
    const qualityRows=matching('download-queue').at(-1).arg
    assert.equal(qualityRows[0].exactResolution,1080)
    assert.equal(qualityRows[0].format,'webm')
    assert.equal(qualityRows[1].audioBitrate,192)
    assert.equal(qualityRows[1].exactResolution,undefined)
    console.log('PASS Electron UI: downloads, search, queue, history, three-step install tour and ordinary restart.')
    app.exit(0)
  } catch (error) {
    console.error(error)
    app.exit(1)
  }
})
