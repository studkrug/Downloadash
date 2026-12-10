const { BrowserWindow, session } = require('electron')
const { isIP, BlockList } = require('node:net')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const collect = require('./collect-page-images.cjs')
const { SIGNATURE_BYTES, imageType, safeName, saveImageSelection } = require('./page-image-files.cjs')

const LIMIT = 300
const FILE_LIMIT = 32 * 1024 * 1024
const localIPs = new BlockList()
for (const [network,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],
  ['169.254.0.0',16],['172.16.0.0',12],['192.168.0.0',16],['198.18.0.0',15],['224.0.0.0',3]]) {
  localIPs.addSubnet(network,bits,'ipv4')
}
function publicAddress(ip) {
  return isIP(ip) === 4 ? !localIPs.check(ip,'ipv4') : isIP(ip) === 6 && /^[23]/i.test(ip)
}
function website(value) {
  const u = new URL(value)
  if (!['http:','https:'].includes(u.protocol) || u.username || u.password) throw Error('invalid-url')
  return u
}

function registerPageImages(ipcMain, owner, downloadDir, record, revealBatch, ffmpeg) {
  let isolated, scanWindow, storageReset, scanning = false, origin = '', pageURL = '', cachedBytes = 0
  let generation = 0, transfer = null, previews = new AbortController()
  let lastBatch = null
  const entries = new Map(), cache = new Map(), hosts = new Map(), networkImages = new Set()
  let networkLimited = false
  function allowed(url) {
    let u
    try { u = website(url) } catch { return false }
    // An explicitly entered intranet site can load files from its own origin.
    if (u.origin === origin) return true
    const host = u.hostname.replace(/^\[|\]$/g,'')
    if (isIP(host)) return publicAddress(host)
    if (!hosts.has(host)) {
      if (hosts.size >= 512) return false
      hosts.set(host, isolated.resolveHost(host).then(({endpoints})=>
        endpoints.length > 0 && endpoints.every(endpoint=>publicAddress(endpoint.address))).catch(()=>false))
    }
    return hosts.get(host)
  }
  function getSession() {
    if (isolated) return isolated
    isolated = session.fromPartition('downloadash-page-images',{cache:false})
    isolated.setPermissionRequestHandler((_w,_p,answer)=>answer(false))
    isolated.setPermissionCheckHandler(()=>false)
    isolated.setDevicePermissionHandler(()=>false)
    isolated.on('will-download', event=>event.preventDefault())
    isolated.webRequest.onBeforeRequest((info,answer)=>{
      if (/^(?:data:|blob:|about:blank$)/i.test(info.url)) return answer({})
      Promise.resolve(allowed(info.url)).then(ok=>answer({cancel:!ok}),()=>answer({cancel:true}))
    })
    isolated.webRequest.onCompleted(info=>{
      if (!scanWindow || scanWindow.isDestroyed() || info.webContentsId !== scanWindow.webContents.id || info.resourceType !== 'image' ||
          info.statusCode < 200 || info.statusCode >= 300 || !/^https?:/i.test(info.url)) return
      if (networkImages.size < LIMIT) networkImages.add(info.url)
      else networkLimited = true
    })
    return isolated
  }
  function clearGallery() {
    lastBatch = null
    generation++
    scanning = false
    previews.abort()
    previews = new AbortController()
    entries.clear(); cache.clear(); hosts.clear(); networkImages.clear()
    origin = pageURL = ''
    cachedBytes = 0
    networkLimited = false
    const win = scanWindow
    scanWindow = null
    if (win && !win.isDestroyed()) win.destroy()
  }
  async function scan(value, token) {
    if (scanning || transfer) throw Error('busy')
    if (typeof value !== 'string' || value.length > 8192) throw Error('invalid-url')
    const target = website(value)
    clearGallery()
    const current = generation, recipient = owner()
    scanning = true
    origin = target.origin
    let win, timer
    function progress(percent) {
      if (current !== generation || win?.isDestroyed()) throw Error('scan-cancelled')
      if (token !== undefined && recipient === owner() && !recipient.isDestroyed()) {
        recipient.send('page-images-progress',{token,percent})
      }
    }
    try {
      progress(0)
      const ses = getSession()
      // A new search can reuse the pending reset of a search cleared before navigation.
      storageReset ??= ses.clearStorageData().finally(()=>{ storageReset = null })
      await storageReset
      progress(3)
      win = new BrowserWindow({show:false, width:1280, height:900, skipTaskbar:true,
        webPreferences:{session:ses, sandbox:true, contextIsolation:true, nodeIntegration:false,
          webSecurity:true, disableDialogs:true, backgroundThrottling:false, navigateOnDragDrop:false, devTools:false}})
      scanWindow = win
      const wc = win.webContents
      wc.setAudioMuted(true)
      wc.setWindowOpenHandler(()=>({action:'deny'}))
      wc.on('will-navigate',e=>e.preventDefault())
      wc.on('will-attach-webview',e=>e.preventDefault())
      const interrupted = new Promise((_,reject)=>{
        timer = setTimeout(()=>reject(Error('scan-timeout')),30000)
        wc.once('destroyed',()=>reject(Error('scan-cancelled')))
      })
      return await Promise.race([inspect(wc),interrupted])
    } finally {
      clearTimeout(timer)
      if (current === generation) {
        scanning = false
        scanWindow = null
      }
      if (win && !win.isDestroyed()) win.destroy()
    }
    async function inspect(wc) {
      const evaluate = code=>wc.executeJavaScriptInIsolatedWorld(1001,[{code}])
      const status = await new Promise((resolve,reject)=>{
        wc.once('did-navigate',(_e,_url,code)=>resolve(code))
        win.loadURL(target.href).catch(reject)
      })
      if (status >= 400) throw Error('page-unavailable')
      progress(8)
      await evaluate("if (document.readyState === 'loading') new Promise(r=>document.addEventListener('DOMContentLoaded',r,{once:true}))")
      progress(12)
      pageURL = website(wc.getURL()).href
      // Pull completed steps from the isolated world. Remote page scripts have no IPC bridge.
      await evaluate('globalThis.imageScan = ('+collect.toString()+')('+LIMIT+'); void 0')
      let step = await evaluate('imageScan.next()')
      while (!step.done) {
        progress(step.value)
        step = await evaluate('imageScan.next()')
      }
      progress(42)
      const result = step.value
      const urls = new Set([...result.urls,...networkImages])
      const items = []
      for (const url of urls) {
        if (items.length === LIMIT) break
        const id = randomUUID()
        const inline = url.startsWith('data:image/')
        if (!inline) { try { website(url) } catch { continue } }
        entries.set(id,url)
        let label = inline ? '' : new URL(url).pathname.split('/').pop()
        try { label = decodeURIComponent(label) } catch {}
        items.push({id,label:label?.slice(0,140) || 'image-' + (items.length+1)})
      }
      progress(45)
      return {items,limited:result.limited || networkLimited || urls.size > LIMIT}
    }
  }

  async function requestImage(url,signal) {
    const inline = url.startsWith('data:image/')
    if (!inline && !await allowed(url)) throw Error('image-unavailable')
    const response = inline ? await fetch(url,{signal}) :
      await isolated.fetch(url,{signal,referrer:pageURL,referrerPolicy:'strict-origin-when-cross-origin'})
    if (!response.ok || !response.body) {
      await response.body?.cancel()
      throw Error('image-unavailable')
    }
    return response
  }
  async function read(id) {
    const url = entries.get(id), current = generation
    if (!url) throw Error('unknown-image')
    if (cache.has(id)) return cache.get(id)
    const response = await requestImage(url,AbortSignal.any([previews.signal,AbortSignal.timeout(12000)]))
    const reader = response.body?.getReader()
    if (!reader) throw Error('image-unavailable')
    let head = Buffer.alloc(0)
    function describe(bytes) {
      const type = imageType(head)
      if (!type || generation !== current) throw Error('image-unavailable')
      return {bytes,type,name:safeName(url,type)}
    }
    try {
      const oversized = Number(response.headers.get('content-length')) > FILE_LIMIT
      const chunks = []
      let length = 0
      for (;;) {
        const {done,value} = await reader.read()
        if (generation !== current) throw Error('image-unavailable')
        if (done) break
        if (head.length < SIGNATURE_BYTES) head = Buffer.concat([head,value.subarray(0,SIGNATURE_BYTES-head.length)])
        length += value.length
        if (length > FILE_LIMIT || (oversized && head.length === SIGNATURE_BYTES)) return describe(null)
        if (!oversized) chunks.push(value)
      }
      if (oversized) return describe(null)
      const file = describe(Buffer.concat(chunks,length))
      while (cachedBytes + length > 64*1024*1024 && cache.size) {
        const oldest = cache.keys().next().value
        cachedBytes -= cache.get(oldest).bytes.length
        cache.delete(oldest)
      }
      if (!cache.has(id)) { cache.set(id,file); cachedBytes += length }
      return file
    } catch (error) {
      // A partial or timed-out preview can still have a verified format for a fresh stream download.
      if (current === generation && imageType(head)) return describe(null)
      throw error
    } finally { await reader.cancel().catch(()=>{}) }
  }
  function handle(channel, fn) {
    ipcMain.handle(channel,async (event,...args)=>{
      if (!owner() || event.sender !== owner() || event.senderFrame !== event.sender.mainFrame) throw Error('unknown-window')
      return fn(...args)
    })
  }
  handle('scan-page-images',scan)
  handle('clear-page-images',()=>{
    if (transfer) throw Error('busy')
    clearGallery()
  })
  handle('preview-page-image',id=>read(id))
  handle('reveal-saved-images', batchId=>{
    if (!lastBatch || lastBatch.id !== batchId) return 'unavailable'
    return revealBatch(lastBatch.dir,lastBatch.names)
  })
  handle('save-page-images',async (ids,expectedType)=>{
    if (transfer || scanning || !Array.isArray(ids) || !ids.length || ids.length > LIMIT || !ids.every(id=>entries.has(id)) ||
        (expectedType !== undefined && typeof expectedType !== 'string')) throw Error('invalid-selection')
    const abort = new AbortController()
    let finish
    const finished = new Promise(resolve=>{ finish = resolve })
    transfer = {abort,finished}
    const dir = downloadDir()
    const current = generation
    lastBatch = null
    try {
      await fs.mkdir(dir,{recursive:true})
      async function load(id) {
        const url = entries.get(id), file = cache.get(id)
        const signal = AbortSignal.any([abort.signal,AbortSignal.timeout(180000)])
        const chunks = file ? [file.bytes] : (await requestImage(url,signal)).body
        return {url,chunks}
      }
      const sources=[]
      const {saved, failed, names} = await saveImageSelection([...new Set(ids)], dir, load, expectedType, abort.signal,
        (name,bytes,digest)=>{
          const file=path.join(dir,name)
          sources.push({file,name,bytes,digest})
          record(name,bytes,file,digest)
        },ffmpeg)
      if (names.length && current === generation) lastBatch={id:randomUUID(),dir,names,sources}
      return {saved,failed,dir,batchId:lastBatch?.id}
    } finally { transfer = null; finish() }
  })
  return {
    batchFiles(id) {
      return lastBatch && lastBatch.id === id ? lastBatch.sources : []
    },
    stopSaving() {
      if (!transfer) return
      transfer.abort.abort()
      return transfer.finished
    },
    dispose() {
      transfer?.abort.abort()
      clearGallery()
    }
  }
}
module.exports = {registerPageImages}
