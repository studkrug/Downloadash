// Run with Electron. The examples use the shipped renderer and a local sample queue.
const { app, BrowserWindow, ipcMain } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'downloadash-guide-'))
app.setPath('userData', profile)
app.commandLine.appendSwitch('force-device-scale-factor', '2')
app.disableHardwareAcceleration()

const defaults = {
  'get-download-path': '', 'get-sessions': { sites: [], warning: false }, 'get-quality': {}, 'get-lang': 'ru', 'get-theme': 'dark'
}
for (const [name, value] of Object.entries(defaults)) ipcMain.handle(name, () => value)
ipcMain.handle('get-link-info', () => ({ title: 'Me at the zoo', formats: ['h264','webm'], thumbnail: '' }))

async function capture() {
  const win = new BrowserWindow({
    width: 900, height: 680, show: false, useContentSize: true,
    webPreferences: { preload: path.join(root,'preload.cjs'), sandbox: false, backgroundThrottling: false }
  })
  const page = code => win.webContents.executeJavaScript(code, true)
  await win.loadFile(path.join(root, 'index.html'))
  await page(`document.fonts.ready.then(() => {
    const input = document.querySelector('#link-input')
    input.value = 'https://youtu.be/jNQXAC9IVRw'
    input.dispatchEvent(new Event('input'))
    document.querySelector('#queue-add').click()
    input.value = 'https://youtu.be/jNQXAC9IVRw'
    input.dispatchEvent(new Event('input'))
    document.querySelector('.subs').click()
    const stage = document.createElement('div')
    stage.id = 'capture'
    stage.style.cssText = 'position:fixed;inset:0 auto auto 0;width:432px;height:120px;background:var(--grain),var(--panel);display:grid;align-content:center;padding:15px;z-index:10'
    document.body.append(stage)
  })`)
  const out = path.join(root,'guide')
  fs.mkdirSync(out,{recursive:true})
  // Isolate the relevant controls for a readable detail at the size of a guide panel.
  async function shot(lang, theme, name, composition) {
    if (process.argv.includes('--add-only') && name !== 'add') return
    await page(`{ const stage=document.getElementById('capture')
      stage.replaceChildren()
      const copy = selector => document.querySelector(selector).cloneNode(true)
      ${composition}
    }`)
    const filename = [lang,theme,name].join('-')+'.png'
    for (let attempt=0; attempt<5; attempt++) {
      await page('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')
      const pic = await win.webContents.capturePage({x:0,y:0,width:432,height:120},{stayHidden:true})
      const pixels=pic.toBitmap()
      let ink=0
      for(let i=0; i<pixels.length; i+=4) {
        if(theme==='dark'?pixels[i]>145:pixels[i]<95) ink++
      }
      const backgroundMatches=theme==='dark'?pixels[0]<75:pixels[0]>180
      if (backgroundMatches && ink>120) {
        fs.writeFileSync(path.join(out,filename),pic.toPNG())
        return
      }
      await new Promise(done=>setTimeout(done,100))
    }
    throw Error('Controls were not painted: '+filename)
  }
  for (const lang of ['ru','en']) for (const theme of ['dark','light']) {
    await page(`document.querySelector('[data-lang="${lang}"]').click()
      document.querySelector('[data-theme-val="${theme}"]').click()
      document.querySelector('#finder-youtube').click()
      document.querySelector('#link-input').value=${JSON.stringify(lang==='ru'?'Кино — Кукушка':'David Bowie — Heroes')}
      document.querySelector('#link-input').dispatchEvent(new Event('input'))`)
    await shot(lang,theme,'add',`
      const composer=copy('.composer')
      composer.style.minHeight='43px'
      stage.append(copy('.finder-modes'),composer)
    `)
    await shot(lang,theme,'format',`
      const options=copy('.row-options')
      options.style.cssText='grid-template-columns:1.13fr .96fr .85fr;gap:10px'
      stage.append(options)
    `)
  }
  if (process.argv.includes('--add-only')) { win.destroy(); return }
  await page("document.querySelector('.qrow .qslot').click()")
  win.webContents.send('queue-item-start',{index:0,itemId:1})
  win.webContents.send('queue-progress',{index:0,text:'[download] 64% of 8.00MiB'})
  for (const lang of ['ru','en']) for (const theme of ['dark','light']) {
    await page(`document.querySelector('[data-lang="${lang}"]').click()
      document.querySelector('[data-theme-val="${theme}"]').click()`)
    await shot(lang,theme,'download',`
      const row=copy('.st-active')
      row.querySelector('.row-options').remove()
      row.querySelector('.cover').remove()
      row.querySelector('.remove-link').remove()
      row.style.cssText='grid-template-columns:minmax(0,1fr) var(--btn-w);min-height:80px;padding:12px 16px;gap:10px'
      stage.append(row)
    `)
  }
  win.webContents.send('queue-item-done',{index:0,itemId:1,result:'done',canOpen:true,extension:'mp4',bytes:8388608})
  for (const lang of ['ru','en']) for (const theme of ['dark','light']) {
    await page(`document.querySelector('[data-lang="${lang}"]').click()
      document.querySelector('[data-theme-val="${theme}"]').click()`)
    await shot(lang,theme,'file',`
      const row=copy('.st-done')
      row.querySelector('.file-grip').remove()
      row.querySelector('.remove-link').remove()
      const handle=row.querySelector('.final-mode')
      handle.style.cssText='grid-column:1;grid-row:1;flex-direction:column;justify-self:start'
      row.style.cssText='grid-template-columns:minmax(0,1fr) var(--btn-w);min-height:80px;padding:12px 16px;gap:10px'
      stage.append(row)
    `)
  }
  win.destroy()
  console.log('Captured 4 guide illustrations in both themes and languages.')
}
app.whenReady().then(capture).then(()=>app.quit()).catch(error=>{ console.error(error); app.exit(1) })
