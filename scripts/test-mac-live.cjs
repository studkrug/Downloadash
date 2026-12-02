// Exercise the real renderer, IPC, packaged tools, network and on-disk outputs.
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const {once} = require('node:events')
const {execFileSync} = require('node:child_process')
const {setTimeout:sleep} = require('node:timers/promises')
const [endpoint, scenario, destination, app] = process.argv.slice(2)
const sources = {
  youtube:'https://www.youtube.com/watch?v=jNQXAC9IVRw',
  instagram:'https://www.instagram.com/reel/Chunk8-jurw/',
  pinterest:'https://www.pinterest.com/pin/664281013778109217/',
  vk:'https://vk.com/video205387401_165548505',
  tiktok:'https://www.tiktok.com/@pokemonlife22/video/7059698374567611694'
}

async function run() {
  const ws = new WebSocket(endpoint)
  let sequence = 0
  async function ui(expression) {
    const id = ++sequence
    const reply = new Promise((resolve,reject) => {
      function receive(event) {
        const response = JSON.parse(event.data)
        if (response.id !== id) return
        ws.removeEventListener('message', receive)
        if (response.error || response.result?.exceptionDetails) reject(new Error('Renderer action failed: '+expression.slice(0,90)))
        else resolve(response.result.result.value)
      }
      ws.addEventListener('message',receive)
    })
    ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}))
    return reply
  }
  async function wait(expression, seconds=30) {
    const end = Date.now()+seconds*1000
    while (Date.now()<end) {
      const value = await ui(expression)
      if (value) return value
      await sleep(350)
    }
    const state = await ui(`['#yt-status','#image-status','.qrow .qmeta','.qrow .qnote'].map(s=>document.querySelector(s)?.innerText).filter(Boolean).join(' | ')`)
    throw new Error('Timed out. '+state)
  }
  const click = selector=>ui('document.querySelector('+JSON.stringify(selector)+').click()')
  async function enter(selector,value) {
    await ui(`{const input=document.querySelector(${JSON.stringify(selector)});input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('input',{bubbles:true}));true}`)
  }
  try {
    await once(ws,'open')
    await wait("document.querySelector('#tour')?.open")
    await click('#tour-close')
    if (scenario === 'images') {
      await click('[data-screen=images]')
      await enter('#image-url','https://www.python.org/community/logos/')
      await click('#image-find')
      await wait(`[...document.querySelectorAll('.image-card')].some(c=>c.innerText.includes('PNG') && c.querySelector('img')?.naturalWidth && !c.querySelector('input').disabled)`)
      await ui(`[...document.querySelectorAll('.image-card')].find(c=>c.innerText.includes('PNG') && c.querySelector('img')?.naturalWidth && !c.querySelector('input').disabled).querySelector('input').click()`)
      await click('#image-save')
      await wait("document.querySelector('#image-status').innerText.includes('Saved · 1')")
      const files = (await fs.readdir(destination)).filter(n=>n.endsWith('.png'))
      assert.equal(files.length,1)
      const bytes = await fs.readFile(path.join(destination,files[0]))
      assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
      await click('[data-screen=history]')
      await wait(`document.querySelector('#history-list').innerText.includes(${JSON.stringify(files[0])})`)
      return {file:files[0],bytes:bytes.length,history:true}
    }
    if (scenario === 'search') {
      await click('#finder-youtube')
      await enter('#link-input','Blender Foundation Big Buck Bunny')
      await click('#queue-add')
      await wait("document.querySelector('.yt-result') || (!document.querySelector('#yt-more').hidden && document.querySelector('#yt-status').innerText)",55)
      const results=await ui("document.querySelectorAll('.yt-result').length")
      assert.ok(results>0,'No search results: '+await ui("document.querySelector('#yt-status').innerText"))
      await click('.yt-add')
      await wait("document.querySelector('#queue-count').innerText==='1'")
      return {results,addedToQueue:true}
    }
    const audioOnly = scenario === 'vk-mp3' || scenario === 'bitrate'
    const source = sources[audioOnly || ['cancel','finder','quality'].includes(scenario) ? 'vk' : scenario]
    assert.ok(source)
    await ui(`window.qaErrors=[];window.downloadash.on('queue-progress',(_,v)=>{
      if(v.text && /error:|sign in|http error|not available|blocked/i.test(v.text))
        window.qaErrors.push(v.text.replace(/https?:\\/\\/\\S+/g,'[URL]').slice(0,220))
    });true`)
    await click('#finder-links')
    await enter('#link-input',source)
    await click('#queue-add')
    await wait("!!document.querySelector('.qrow.st-queued .qslot')")
    if (audioOnly) await click('.qrow [data-mode=audio]')
    let requested
    if(scenario==='quality' || scenario==='bitrate'){
      requested=scenario==='bitrate'?128:await wait(`(() => {
        const options=[...document.querySelectorAll('.qrow .quality-field option')].filter(o=>Number(o.value)>0 && !o.text.includes('?'))
        return Number(options.at(-1)?.value) || 0
      })()`,35)
      await ui(`{const s=document.querySelector('.qrow .quality-field select');s.value=${JSON.stringify(String(requested))};s.dispatchEvent(new Event('change',{bubbles:true}));true}`)
    }
    const started = Date.now()
    await click('.qrow .qslot')
    if (scenario === 'cancel') {
      await wait("!!document.querySelector('.qrow.st-active .qslot')",10)
      await click('.qrow.st-active .qslot')
      await wait("!!document.querySelector('.qrow.st-cancelled')",20)
      return {cancelled:true}
    }
    const state=await wait("document.querySelector('.qrow.st-done,.qrow.st-error,.qrow.st-skipped,.qrow.st-cancelled')?.className",110)
    if (!state.includes('st-done')) {
      const message=await ui("document.querySelector('.qrow .qmeta').innerText+' | '+document.querySelector('.qrow .qnote').innerText")
      const reason=await ui("window.qaErrors.slice(-2).join(' ').trim()")
      throw new Error(message+' '+reason)
    }
    const extension=audioOnly ? /\.mp3$/i : /\.(mp4|mkv|webm|mov)$/i
    const files=(await fs.readdir(destination)).filter(n=>extension.test(n))
    assert.equal(files.length,1)
    const file=path.join(destination,files[0])
    const downloadMs=Date.now()-started
    if (scenario==='finder') {
      async function selection() {
        const script='tell application "Finder" to return POSIX path of (item 1 of (get selection) as alias)'
        const selected=execFileSync('/usr/bin/osascript',['-e',script],{encoding:'utf8',timeout:7000}).trim()
        return fs.realpath(selected)
      }
      async function reveal() {
        await ui("document.querySelector('.qrow.st-done .qslot').onclick()")
        return ui("document.querySelector('.qrow .qnote').hidden ? '' : document.querySelector('.qrow .qnote').innerText")
      }
      const first=await reveal()
      await sleep(700)
      let selectionError='', initialSelected=false
      try {initialSelected=(await selection())===(await fs.realpath(file))} catch(e) {selectionError=e.message.slice(0,220)}
      const before=await fs.stat(file,{bigint:true})
      execFileSync('/usr/bin/xattr',['-w','com.downloadash.qa','finder-test',file])
      const after=await fs.stat(file,{bigint:true})
      const marker=path.join(path.dirname(destination),'selection control.txt')
      await fs.writeFile(marker,'Finder selection control')
      execFileSync('/usr/bin/open',['-R',marker])
      await sleep(500)
      const tagged=await reveal()
      await sleep(700)
      let taggedSelected=false
      try {taggedSelected=(await selection())===(await fs.realpath(file))} catch(e) {selectionError=e.message.slice(0,220)}
      execFileSync('/usr/bin/open',['-R',marker])
      await sleep(400)
      await click('#btn-folder')
      await sleep(700)
      const target=execFileSync('/usr/bin/osascript',['-e','tell application "Finder" to return POSIX path of (target of front Finder window as alias)'],{encoding:'utf8',timeout:7000}).trim()
      const openedFolder=(await fs.realpath(target))===(await fs.realpath(destination))
      const result={downloadMs,first,initialSelected,tagged,taggedSelected,openedFolder,selectionError,
        sameInode:before.ino===after.ino,sameMtime:before.mtimeNs===after.mtimeNs,changedCtime:before.ctimeNs!==after.ctimeNs}
      console.log('FINDER_CHECK',JSON.stringify(result))
      assert.ok(!first && !tagged && initialSelected && taggedSelected && openedFolder, 'Finder selection: '+JSON.stringify(result))
      return result
    }
    const tools=path.join(app,'Contents/Resources/bin')
    const probe=JSON.parse(execFileSync(path.join(tools,'ffprobe'),['-v','error','-show_entries','stream=codec_type,codec_name,width,height,bit_rate:format=duration','-of','json',file]))
    assert.ok(Number(probe.format.duration)>0)
    if (audioOnly) assert.ok(probe.streams.some(s=>s.codec_name==='mp3') && !probe.streams.some(s=>s.codec_type==='video'))
    else assert.ok(probe.streams.some(s=>s.codec_type==='video'))
    if(scenario==='quality'){
      const v=probe.streams.find(s=>s.codec_type==='video')
      assert.equal(Math.min(v.width,v.height),requested)
    }
    if(scenario==='bitrate') assert.ok(Math.abs(Number(probe.streams[0].bit_rate)/1000-requested)<4)
    const streams=audioOnly ? ['-map','0:a:0'] : ['-map','0:v:0','-map','0:a?']
    execFileSync(path.join(tools,'ffmpeg'),['-nostdin','-v','error','-xerror','-i',file,...streams,'-f','null','-'],{timeout:25000})
    return {bytes:(await fs.stat(file)).size,requested,duration:probe.format.duration,streams:probe.streams}
  } finally {
    if (ws.readyState===WebSocket.OPEN) {
      await ui("document.querySelector('.qrow.st-active .qslot,.qrow.st-retry-wait .qslot')?.click()").catch(()=>{})
    }
    ws.close()
  }
}
run().then(result=>console.log('LIVE_RESULT',scenario,'PASS',JSON.stringify(result)))
  .catch(error=>{console.log('LIVE_RESULT',scenario,'FAIL',error.message);process.exitCode=1})
