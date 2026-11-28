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
let fileAvailable = true
const config = {
  'get-download-path': 'D:/fixture', 'get-sessions': {sites:[],warning:false}, 'get-quality': {},
  'get-lang': 'ru', 'get-theme': 'dark', 'get-onboarding-done': true
}
for (const [name, value] of Object.entries(config)) ipcMain.handle(name, () => value)
for (const name of ['download-queue', 'cancel-download', 'open-folder', 'update-cookies','retry-update','install-update']) {
  ipcMain.on(name, (_, arg) => calls.push({ name, arg }))
}
const longTitle='Clip 7000 — evening light along the coast after the storm, extended cut'
const thumbnail='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6xY4AAAAASUVORK5CYII='
let finishSlowProbe
ipcMain.handle('get-link-info', (_, url) => {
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
    const page = script => win.webContents.executeJavaScript(script, true)
    const click = selector => page('document.querySelector(' + JSON.stringify(selector) + ').click()')
    const readText = selector => page('document.querySelector(' + JSON.stringify(selector) + ').textContent')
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
      if(channel==='queue-item-done' && payload.result!=='cancelled') history.add(payload.title||'Clip',payload.result==='done',payload.bytes)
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
    signal('update-status','idle')
    await until(()=>page("document.querySelector('#update-banner').hidden"), 'No update available')
    await click('[data-lang=ru]')
    await page(`
      window.testNotices = [];
      window.Notification = class { static permission='granted'; constructor(_, options){ testNotices.push(options.body) } }
      true
    `)

    const urls = Array.from({ length: 16 }, (_, i) => 'https://vimeo.com/' + (7000 + i))
    await importLinks(urls)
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
    await click('.qrow .mode-switch button:last-child')
    assert.equal(await page("document.querySelector('.qrow select').value"),'wav')
    await click('.qrow:nth-child(2) .subs')
    await selectFormat(1,'h265')
    await click('.rail-foot [data-theme-val=light]')
    assert.equal(await page("document.documentElement.dataset.theme"),'light')
    await click('.rail-foot [data-theme-val=dark]')
    win.setContentSize(800,600)
    await until(()=>page('innerWidth===800'), 'Window did not resize')
    assert.equal(await page(`[...document.querySelectorAll('.qrow:first-child .mode-switch, .qrow:first-child .format-field, .qrow:first-child .qslot, #btn-folder')].every(el=>{
      const r=el.getBoundingClientRect(); return r.left>=0 && r.right<=innerWidth && r.width>0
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
    await click('.st-active .qslot')
    await click('.qrow .qslot')
    await until(() => matching('cancel-download').length > 0, 'No cancellation request')
    assert.deepEqual(matching('cancel-download').map(call => call.arg), [101])
    signal('queue-item-done', { index: 0, itemId: 101, result: 'cancelled' })
    for (let i = 1; i < urls.length; i++) {
      const itemId = i + 101
      signal('queue-item-start', { index: i, itemId })
      signal('queue-item-done', {
        index: i, itemId, result: i === 1 ? 'vimeo-login-required' : 'done',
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
    assert.equal(await page("document.getElementById('vimeo-tip').hidden"), false)
    await click('#vimeo-dismiss')
    assert.equal(await page("document.getElementById('vimeo-tip').hidden"), true)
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

    await click('.st-vimeo-login-required .qnote button')
    assert.equal(await page("document.querySelector('.screen.active').id"), 'screen-settings')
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
    await click('#btn-folder')
    await until(() => matching('open-folder').length === 1, 'Folder button did not dispatch')
    assert.match(await page("document.querySelector('.st-vimeo-login-required .qnote').innerText"), /Vimeo/)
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
      assert.equal(await readText('#download-guide h3'),language==='ru'?'Добавьте ссылки':'Add your links')
      await capture('#doc-overlay','guide-'+language+'-'+theme)
      await click('#doc-close')
      await click('[data-doc=release]')
      const title=await readText('#doc-title')
      assert.ok(title.includes(await readText('#about-version')))
      assert.match(await readText('#doc-body'),language==='ru'?/Одну ссылку/:/same link/)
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
    const slowUrl='https://vimeo.com/7999'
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
    await until(()=>page("[...document.querySelectorAll('.st-queued select')].every(select=>select.value==='webm')"),'Matching cards missed the shared preview')
    await click('.qrow:nth-child(2) [data-mode=audio]')
    assert.equal(await page("document.querySelector('.qrow:nth-child(3) [data-mode=video]').getAttribute('aria-pressed')"),'true')
    const beforeRepeat = matching('download-queue').length
    await click('#btn-start')
    await until(()=>matching('download-queue').length>beforeRepeat,'Duplicate jobs were not sent')
    assert.deepEqual(matching('download-queue').at(-1).arg.map(item=>[item.url,item.audioOnly]),[[repeatedUrl,true],[repeatedUrl,false]])
    assert.equal(await readText('.st-done .qtitle'),'Original')
    await click('.st-done .qslot')
    await until(()=>matching('reveal-download').at(-1).arg===501,'First card lost its file')
    console.log('PASS Electron UI: 16 unique links, previews, format choices, captions, keyboard title, responsive controls, cancel, retry, drag, reveal, localization, history and notifications.')
    app.exit(0)
  } catch (error) {
    console.error(error)
    app.exit(1)
  }
})
