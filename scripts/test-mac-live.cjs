// Exercise the real renderer, IPC, packaged tools, network and on-disk outputs.
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const {once} = require('node:events')
const {execFileSync} = require('node:child_process')
const {setTimeout:sleep} = require('node:timers/promises')
const [endpoint, scenario, destination, app] = process.argv.slice(2)
const sources = {
  youtube:'https://www.youtube.com/watch?v=BaW_jenozKc',
  instagram:'https://www.instagram.com/reel/Chunk8-jurw/',
  pinterest:'https://www.pinterest.com/pin/664281013778109217/',
  vk:'https://vk.com/video205387401_165548505',
  tiktok:'https://www.tiktok.com/@_le_cannibale_/video/7139980461132074283'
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
    assert.ok(sources[scenario])
    await click('#finder-links')
    await enter('#link-input',sources[scenario])
    await click('#queue-add')
    await wait("!!document.querySelector('.qrow.st-queued .qslot')")
    await click('.qrow .qslot')
    const state=await wait("document.querySelector('.qrow.st-done,.qrow.st-error,.qrow.st-skipped,.qrow.st-cancelled')?.className",110)
    if (!state.includes('st-done')) {
      const message=await ui("document.querySelector('.qrow .qmeta').innerText+' | '+document.querySelector('.qrow .qnote').innerText")
      const log=await fs.readFile(path.join(destination,'..','last-download.log'),'utf8').catch(()=> '')
      const reason=log.split(/\r?\n/).filter(s=>/ERROR:|HTTP Error|sign in|not available|forbidden/i.test(s)).slice(-2)
        .join(' ').replace(/https?:\/\/\S+/g,'[URL]').slice(0,240)
      throw new Error(message+' '+reason)
    }
    const files=(await fs.readdir(destination)).filter(n=>/\.(mp4|mkv|webm|mov)$/i.test(n))
    assert.equal(files.length,1)
    const file=path.join(destination,files[0])
    const tools=path.join(app,'Contents/Resources/bin')
    const probe=JSON.parse(execFileSync(path.join(tools,'ffprobe'),['-v','error','-show_entries','stream=codec_type,codec_name:format=duration','-of','json',file]))
    assert.ok(probe.streams.some(s=>s.codec_type==='video') && Number(probe.format.duration)>0)
    execFileSync(path.join(tools,'ffmpeg'),['-nostdin','-v','error','-xerror','-i',file,'-map','0:v:0','-map','0:a?','-f','null','-'],{timeout:25000})
    return {bytes:(await fs.stat(file)).size,duration:probe.format.duration,streams:probe.streams}
  } finally {
    if (ws.readyState===WebSocket.OPEN) {
      await ui("document.querySelector('.qrow.st-active .qslot,.qrow.st-retry-wait .qslot')?.click()").catch(()=>{})
    }
    ws.close()
  }
}
run().then(result=>console.log('LIVE_RESULT',scenario,'PASS',JSON.stringify(result)))
  .catch(error=>{console.log('LIVE_RESULT',scenario,'FAIL',error.message);process.exitCode=1})
