const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const youtube = 'https://youtu.be/example1234'
const vk = 'https://vk.com/video-1_123'
const tick = () => new Promise(resolve => setImmediate(resolve))

test('a two-stream download has one percentage across video and audio', async () => {
  const q=harness()
  const run=q.start([youtube])
  await tick()
  const proc=q.downloads[0]
  assert.ok(proc.args.includes('--progress-template'))
  const line=text=>proc.stdout.emit('data',text+'\n')
  const update=(id,bytes,total)=>line('DOWNLOADASH_PROGRESS '+JSON.stringify([id,{status:'downloading',downloaded_bytes:bytes,total_bytes:total}]))
  update('subtitle',50,50)
  line('DOWNLOADASH_STREAMS '+JSON.stringify([{format_id:'video',filesize:750},{format_id:'audio',filesize_approx:250}]))
  update('video',375,750)
  update('video',750,750)
  update('audio',0,250)
  update('subtitle',90,100)
  update('audio',125,250)
  update('audio',250,250)
  assert.deepEqual(q.data('queue-progress').map(e=>e.percent).filter(Number.isFinite),[38,75,75,88,100])
  line('DOWNLOADASH_STREAMS '+JSON.stringify([{format_id:'a'},{format_id:'b'}]))
  update('a',100,100)
  update('b',100,100)
  line('DOWNLOADASH_STREAMS []')
  update('combined',33,100)
  assert.deepEqual(q.data('queue-progress').map(e=>e.percent).filter(Number.isFinite).slice(-3),[50,100,33])
  q.finish(0)
  await run
})

// Run the registered Electron handlers, substituting only OS and Electron I/O.
function harness(options = {}) {
  const handlers = {}
  const messages = []
  const downloads = []
  const kills = []
  const opened = []
  const files = new Map()
  const stages = new Set()
  let stageNumber = 0
  let retryTimer, timeShift = 0
  class TestDate extends Date { static now() { return Date.now() + timeShift } }
  const schedule = (fn, ms) => {
    if (!options.retryClock) return setTimeout(fn, ms)
    retryTimer = {fn, ms}
    return retryTimer
  }
  const elapseRetry = () => {
    assert.ok(retryTimer, 'queue is waiting for a retry')
    const {fn,ms} = retryTimer
    retryTimer = null; timeShift += ms + 1; fn()
  }
  const settings = { downloadPath: 'D:/fake-downloads', format: 'webm', ...options.settings }
  const drags = []
  const event = { sender: { isDestroyed: () => false, send: (name, value) => messages.push([name, value]), startDrag: item => drags.push(item) }, reply: (name, data) => messages.push([name, data]) }
  const win = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), event.sender, { setWindowOpenHandler() {} }),
    closed: false, isDestroyed() { return this.closed }, setMenu() {}, loadFile() {},
    close() {
      let prevented = false
      this.emit('close', { preventDefault() { prevented = true } })
      if (!prevented) {
        this.closed = true
        this.webContents.emit('destroyed')
        this.emit('closed')
      }
    }
  })
  event.sender = win.webContents
  const prompts = []
  const updater = Object.assign(new EventEmitter(), {
    attempts: 0,
    async checkForUpdates() { this.attempts++; return options.check?.(this) },
    async checkForUpdatesAndNotify() { return this.checkForUpdates() }
  })
  const electron = {
    app: { isPackaged: !!options.updates, getPath: () => 'D:/fake-profile', getAppPath: () => __dirname,
      whenReady: () => options.window ? Promise.resolve() : new Promise(() => {}) },
    screen: { getCursorScreenPoint() {}, getDisplayNearestPoint: () => ({ workAreaSize: { width:1280, height:720 } }) },
    BrowserWindow: class { constructor() { return win } },
    dialog: { showMessageBox: (_win, config) => new Promise(resolve => prompts.push({ config, answer: response => resolve({ response }) })) },
    nativeImage: { createFromPath: () => ({ resize: () => 'drag-icon' }) },
    shell: { showItemInFolder: file => { opened.push(file) },
      openPath: async file=>{opened.push(file);return options.openFolderError||''} },
    ipcMain: { on: (name, fn) => { handlers[name] = fn }, handle: (name, fn) => { handlers[name] = fn } }
  }
  function spawn(file, args, config) {
    if (args.includes('-U')) return Object.assign(new EventEmitter(), { unref() {} })
    if ((options.publishFs || options.localInfo) && /^deno(?:\.exe)?$/i.test(path.basename(file))) {
      const child = require('node:child_process').spawn(file,args,config)
      options.onMoveStart?.()
      return child
    }
    if (options.localInfo && path.basename(file).toLowerCase() === 'yt-dlp.exe') {
      assert.equal(args.at(-2), '--')
      return require('node:child_process').spawn(file, [
        '--enable-file-urls', '--load-info-json', options.localInfo, ...args.slice(0,-2)
      ], config)
    }
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), file, args, config })
    if (/^ffmpeg(?:\.exe)?$/i.test(path.basename(file))) {
      if (options.verifyOnDisk || options.localInfo) return require('node:child_process').spawn(file,args,config)
      const input = args[args.indexOf('-i') + 1]
      Promise.resolve().then(() => child.emit('close', files.get(input)?.damaged ? 1 : 0))
      return child
    }
    if (path.basename(file).toLowerCase().startsWith('taskkill')) {
      kills.push({ args, child })
    } else {
      child.pid = 5000 + downloads.length
      child.kill = () => { throw new Error('An unscoped late kill was attempted') }
      downloads.push(child)
    }
    return child
  }
  let diskChecks = 0
  const replacements = {
    './file-identity.cjs': options.localInfo || options.publishFs ? require('./file-identity.cjs') : {fileDigest:async()=> '0'.repeat(64)},
    electron, 'electron-updater': { autoUpdater: updater },
    './sessions.cjs': {openSessions:()=>({forUrl:()=>options.cookies?'D:/fixture/session.txt':null,finish:()=>{}})},
    './history.cjs': { openHistory: () => (options.openHistory || require('./history.cjs').openHistory)(':memory:') },
    fs: {
      existsSync: file => file.endsWith('settings.json') || file === settings.downloadPath || (options.updates && file.endsWith('app-update.yml')) ||
        (options.cookies && file.endsWith('cookies.txt')),
      readFileSync: () => JSON.stringify(settings), statSync: () => ({ size: 64 }),
      promises: {
        async mkdtemp(prefix) {
          const stage = prefix+ ++stageNumber
          stages.add(stage)
          return stage
        },
        async rm(stage) {
          assert.ok(stages.delete(stage))
          for (const file of files.keys()) if (path.dirname(file) === stage) files.delete(file)
        },
        async link(from,to) {
          if (files.has(to)) throw Object.assign(new Error('exists'),{code:'EEXIST'})
          files.set(to,files.get(from))
        },
        async unlink(file) { files.delete(file) },
        async readdir() { return Array.from(files.keys(), file => path.basename(file)) },
        async statfs() { return {bsize:1, bavail:options.lowDiskOnce && !diskChecks++ ? 1000 : 1e11} },
        async realpath(file) {
          const resolved = path.resolve(file)
          if (resolved === path.resolve(settings.downloadPath) || stages.has(resolved)) return resolved
          if (!files.has(resolved)) throw new Error('ENOENT')
          return files.get(resolved).target || resolved
        },
        async stat(file) {
          const entry = files.get(path.resolve(file))
          if (!entry) throw new Error('ENOENT')
          return { size: entry.bytes, ...entry.stat, isFile: () => true }
        }
      }
    },
    child_process: { spawn }
  }
  const code = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8')
  if (options.localInfo) replacements.fs = { ...fs, existsSync: replacements.fs.existsSync, readFileSync: replacements.fs.readFileSync }
  if (options.publishFs) replacements.fs = { ...replacements.fs, constants:fs.constants,
    promises:{...fs.promises,...options.publishFs} }
  vm.runInNewContext(code, {
    exports:{},
    require: id => replacements[id] || require(id), process: options.process || process, __dirname, console, Date:TestDate, setTimeout:schedule, clearTimeout,
    URL, AbortController, AbortSignal, Buffer, fetch: options.fetch
  })
  const start = (urls, owner = event) => handlers['download-queue'](owner, urls)
  const cancel = (id, owner = event) => handlers['cancel-download'](owner, id)
  const data = name => messages.filter(([channel]) => channel === name).map(([, value]) => value)
  const open = (id, owner = event) => handlers['reveal-download'](owner, id)
  const openFolder = () => handlers['open-folder'](event)
  const getTitle = url => handlers['get-link-title'](event, url)
  const getInfo = (url, cardId, owner = event) => handlers['get-link-info'](owner, url, cardId)
  function finish(index, extension = 'mp4') {
    const args = downloads[index].args
    const filepath = path.resolve(args[args.indexOf('-P')+1], 'media' + index + '.' + extension)
    files.set(filepath, { bytes: 512 })
    downloads[index].stdout.emit('data', 'DOWNLOADASH_FILE ' + JSON.stringify({ filepath }) + '\n')
    downloads[index].emit('close', 0)
  }
  const drag = (id, owner = event) => handlers['drag-download'](owner, id)
  return { start, cancel, open, openFolder, drag, drags, getTitle, getInfo, finish, data, downloads, kills, files, opened, elapseRetry,
    win, prompts, updater, send: (channel, ...args) => handlers[channel]?.(event, ...args),
    history: before=>handlers['get-history'](event,before), clearHistory:()=>handlers['clear-history'](event) }
}

test('macOS downloads use the bundled tools and Stop signals the download process group', async () => {
  const signals = []
  const mac = {platform:'darwin', arch:'arm64', env:{}, kill:(pid,signal)=>signals.push([pid,signal])}
  const q = harness({process:mac})
  const run = q.start([youtube])
  await tick()
  const child = q.downloads[0]
  assert.equal(path.basename(child.file),'yt-dlp')
  assert.equal(path.basename(child.args[child.args.indexOf('--ffmpeg-location')+1]),'ffmpeg')
  assert.ok(child.args.some(arg => arg.startsWith('deno:') && path.basename(arg.slice(5)) === 'deno'))
  assert.equal(child.config.detached,true)
  await q.cancel(q.data('queue-item-start')[0].itemId)
  assert.deepEqual(signals,[[-child.pid,'SIGTERM']])
  child.emit('close',null,'SIGTERM')
  await run
})

test('YouTube search fetches compact metadata by page and distinguishes an empty result from failure', async () => {
  const q = harness({window:true})
  await tick()
  const first = q.send('youtube-search', 'Кино — Кукушка', 0)
  await tick()
  const proc = q.downloads[0]
  assert.equal(proc.args.at(-1), 'ytsearch21:Кино — Кукушка')
  assert.ok(proc.args.includes('--flat-playlist'))
  const items = Array.from({length:21}, (_, i) => ({id:String(i).padStart(11,'0'),title:'Песня '+i,channel:'Кино',duration:65}))
  proc.stdout.emit('data',items.map(item=>JSON.stringify(item)).join('\n'))
  proc.emit('close',0)
  const result = await first
  assert.equal(result.items.length,20)
  assert.equal(result.items[0].title,'Песня 0')
  assert.equal(result.next,20)
  assert.equal((await q.send('youtube-search','Кино — Кукушка',0)).items.length,20)
  assert.equal(q.downloads.length,1)
  const second = q.send('youtube-search','Кино — Кукушка',20)
  const more = q.downloads[1]
  assert.equal(more.args[more.args.indexOf('--playlist-start')+1],'21')
  more.stdout.emit('data',JSON.stringify(items[20]))
  more.emit('close',0)
  assert.equal((await second).next,null)
  const offline = q.send('youtube-search','ещё',0)
  await tick()
  q.downloads[2].emit('close',1)
  assert.equal((await offline).error,'search-error')
  const empty = q.send('youtube-search','пусто',0)
  await tick()
  q.downloads[3].emit('close',0)
  assert.equal((await empty).items.length,0)
})

test('closing a running queue keeps both downloads by default, including repeated close requests', async () => {
  const q = harness({ window: true })
  const run = q.start([youtube, vk])
  await tick()
  q.send('window-close')
  q.win.close()
  assert.equal(q.win.closed, false)
  assert.equal(q.prompts.length, 1)
  const { config, answer } = q.prompts[0]
  assert.match(config.buttons[config.defaultId], /Продолжить/)
  assert.equal(config.cancelId, config.defaultId)
  answer(config.defaultId)
  await tick()
  assert.equal(q.kills.length, 0)
  q.finish(0)
  await tick()
  q.finish(1)
  await run
  assert.equal(q.history().totals.ok, 2)
  q.win.close()
  assert.equal(q.win.closed, true)
  assert.equal(q.prompts.length, 1)
})

test('switching from the public page merges the extractor from its start and waits for superseded searches on exit', async () => {
  const q = harness({window:true})
  await tick()
  const older = q.send('youtube-search','older','extractor')
  const first = q.downloads[0]
  assert.equal(first.args[first.args.indexOf('--playlist-start')+1],'1')
  assert.equal(first.args.at(-1),'ytsearch41:older')
  const newer = q.send('youtube-search','newer',20)
  q.downloads[1].emit('close',0)
  await newer
  q.win.close()
  assert.equal(q.win.closed,false)
  q.kills[0].child.emit('close',0)
  first.emit('close',1)
  await older
  await tick()
  assert.equal(q.win.closed,true)
})

for (const action of ['cancel', 'exit', 'save', 'collision', 'directory conflict', 'changed file ID', 'hard-link', 'replacement']) {
  test('atomic audio publication on disk: '+action, async t => {
    const temp = await fs.promises.realpath(require('node:os').tmpdir())
    const directory = fs.mkdtempSync(path.join(temp,'downloadash-publish-'))
    t.after(() => {
      assert.equal(path.dirname(fs.realpathSync(directory)),temp)
      fs.rmSync(directory,{recursive:true,force:true})
    })
    const name = 'Музыка 50% [𝄞] $1.wav'
    const output = path.join(directory,name)
    const contents = Buffer.alloc(2*1024*1024,0x7b)
    const foreign = Buffer.from('existing user file')
    const time = new Date('2025-01-02T03:04:06Z')
    let publishing = false, replaced = false, stage, id
    function onMoveStart() {
      publishing = true
      assert.equal(fs.existsSync(output),false)
      if (action === 'cancel') q.cancel(id)
      if (action === 'exit') { q.win.close(); q.prompts.at(-1).answer(1) }
      if (action === 'collision') fs.writeFileSync(output,foreign,{flag:'wx'})
      if (action === 'directory conflict') {
        fs.mkdirSync(output)
        fs.writeFileSync(path.join(output,'mine.txt'),foreign)
      }
    }
    const publishFs = {
      async mkdtemp(prefix) {
        stage = await fs.promises.mkdtemp(prefix)
        return stage
      },
      async link(from,to) {
        if (action === 'hard-link') return fs.promises.link(from,to)
        const code = {'exit':'EXDEV','changed file ID':'EISDIR'}[action] || 'ENOTSUP'
        throw Object.assign(new Error('Hard links disabled'),{code})
      },
      async open(file,flags) {
        const handle = await fs.promises.open(file,flags)
        if (action !== 'changed file ID') return handle
        return { close:() => handle.close(), async stat() {
          const stat = await handle.stat()
          if (fs.existsSync(output)) stat.ino = 123
          return stat
        } }
      },
      async stat(file) {
        const stat = await fs.promises.stat(file)
        if (action === 'changed file ID' && !path.relative(file,output)) stat.ino = 123
        return stat
      },
      async realpath(file) {
        if (action === 'replacement' && publishing && !replaced && !path.relative(file,output)) {
          replaced = true
          fs.unlinkSync(output)
          fs.writeFileSync(output,foreign,{flag:'wx'})
        }
        return fs.promises.realpath(file)
      },
      async copyFile(from,to,flags) {
        onMoveStart()
        return fs.promises.copyFile(from,to,flags)
      }
    }
    const q = harness({window:true,settings:{downloadPath:directory},publishFs,onMoveStart})
    const run = q.start([{url:vk,audioOnly:true,audioFormat:'wav'}])
    while (!q.downloads.length) await tick()
    const proc = q.downloads[0]
    id = q.data('queue-item-start')[0].itemId
    const source = path.join(stage,name)
    fs.writeFileSync(source,contents)
    fs.utimesSync(source,time,time)
    proc.stdout.emit('data','DOWNLOADASH_FILE '+JSON.stringify({filepath:source,__real_download:true})+'\n')
    proc.emit('close',0)
    await run
    const [row] = q.data('queue-item-done')
    assert.equal(fs.existsSync(stage),false)
    if (action !== 'hard-link') assert.equal(publishing,true)
    else if (publishing) t.diagnostic('The temp directory refused hard links; used the native rename fallback')
    if (action === 'cancel' || action === 'exit') {
      assert.equal(row.result,'cancelled')
      assert.equal(row.canOpen,false)
      assert.equal(q.history().totals.count,0)
      assert.deepEqual(fs.readdirSync(directory),[])
      assert.equal(q.win.closed,action==='exit')
    } else if (action === 'replacement' || action === 'directory conflict') {
      assert.equal(row.result,'error')
      assert.equal(row.canOpen,false)
      if (action === 'replacement') assert.equal(replaced,true)
      assert.deepEqual(fs.readFileSync(replaced ? output : path.join(output,'mine.txt')),foreign)
    } else {
      assert.equal(row.result,'done',JSON.stringify(q.data('queue-progress')))
      assert.equal(await q.open(id),true)
      assert.equal(await q.drag(id),true)
      const expected = action==='collision'?foreign:contents
      assert.deepEqual(fs.readFileSync(output),expected)
      assert.equal(row.bytes,expected.length)
      if (action!=='collision') assert.equal(fs.statSync(output).mtimeMs,time.getTime())
    }
  })
}

test('explicit exit waits for its child tree to stop and never starts the next item', async () => {
  const q = harness({ window: true, settings: { lang:'en' } })
  const run = q.start([youtube, vk])
  await tick()
  q.win.close()
  assert.equal(q.win.closed, false)
  assert.match(q.prompts[0].config.buttons[0], /Continue/)
  q.prompts[0].answer(1)
  await tick()
  assert.equal(q.kills.length, 1)
  assert.deepEqual(Array.from(q.kills[0].args), ['/PID', String(q.downloads[0].pid), '/T', '/F'])
  q.kills[0].child.emit('close', 0)
  await tick()
  assert.equal(q.win.closed, false)
  q.downloads[0].emit('close', 1)
  await run
  await tick()
  assert.equal(q.win.closed, true)
  assert.equal(q.downloads.length, 1)
  assert.equal(q.history().totals.count, 0)
})

test('a download failure can be retried and the latest update status is replayed to the window', async () => {
  const q = harness({ window: true, updates:true, check(updater) {
    updater.emit('update-available')
    if (updater.attempts === 1) updater.emit('error', new Error('503'))
    else updater.emit('update-downloaded')
  } })
  await tick()
  assert.equal(q.data('update-status').at(-1), 'failed')
  q.win.webContents.emit('did-finish-load')
  assert.equal(q.data('update-status').at(-1), 'failed')
  q.send('retry-update')
  await tick()
  assert.equal(q.updater.attempts, 2)
  assert.deepEqual(q.data('update-status').slice(-2), ['downloading','ready'])
})

test('download history is independent of queue and media files', async () => {
  const q=harness()
  const run=q.start([youtube,vk])
  await tick()
  q.finish(0)
  await tick()
  q.downloads[1].emit('close',1)
  await run
  const {items,totals}=q.history()
  assert.deepEqual({...totals},{count:2,ok:1,bytes:512})
  assert.deepEqual(items.map(item=>item.success),[0,1])
  assert.ok(items.every(item=>item.finished>0))
  q.clearHistory()
  assert.equal(q.history().items.length,0)
  assert.equal(q.files.size,1)
})

test('a history storage failure does not turn a saved download into a failure', async () => {
  const q=harness({openHistory(){ throw Error('disk unavailable') }})
  const run=q.start([youtube])
  await tick()
  q.finish(0)
  await run
  const [done]=q.data('queue-item-done')
  assert.equal(done.result,'done')
  assert.equal(done.historySaved,false)
})

test('all history pages remain available until cleared, including records with the same title', () => {
  const history=require('./history.cjs').openHistory(':memory:')
  try {
    for(let i=0;i<225;i++) history.add('Repeated title',true,100)
    const first=history.page()
    const second=history.page(first.items.at(-1).id)
    const third=history.page(second.items.at(-1).id)
    assert.deepEqual([first.more,second.more,third.more],[true,true,false])
    assert.equal(first.totals.bytes,22500)
    assert.equal(new Set([...first.items,...second.items,...third.items].map(r=>r.id)).size,225)
    history.clear()
    assert.equal(history.page().items.length,0)
  } finally { history.close() }
})

test('a format fallback is cancellable during merging, and the next item still finishes', async () => {
  const q = harness()
  const run = q.start([youtube, vk])
  await tick()
  q.downloads[0].stderr.emit('data', 'ERROR: Requested format is not available')
  q.downloads[0].emit('close', 1)
  await tick()
  const fallback = q.downloads[1]
  assert.doesNotMatch(fallback.args[fallback.args.indexOf('-f') + 1], /vcodec/)
  fallback.stdout.emit('data', '[Merger] Merging formats')
  const id = q.data('queue-item-start')[0].itemId
  q.cancel(id)
  assert.equal(q.kills.length, 1)
  assert.ok(q.kills[0].args.some(arg => arg.toLowerCase() === '/t'))
  assert.ok(q.kills[0].args.includes(String(fallback.pid)))
  q.kills[0].child.emit('close', 0)
  fallback.emit('close', 1)
  await tick()
  assert.equal(q.data('queue-item-done')[0].result, 'cancelled')
  q.cancel(id) // delayed double-click from the first row
  assert.equal(q.kills.length, 1)
  q.finish(2)
  await run
  assert.deepEqual(q.data('queue-item-done').map(item => item.result), ['cancelled', 'done'])
  assert.equal(q.history().totals.count,1)
  assert.deepEqual({ ...q.data('queue-finished')[0] }, { done: 1, cancelled: 1, skipped: 0, error: 0, audioOnly: false })
})

test('only the owning renderer and active item can cancel, even across separate runs', async () => {
  const q = harness()
  const oldRun = q.start([youtube])
  await tick()
  const oldId = q.data('queue-item-start')[0].itemId
  q.downloads[0].emit('close', 0)
  await oldRun
  const secondRun = q.start([youtube])
  await tick()
  const id = q.data('queue-item-start')[1].itemId
  q.cancel(oldId)
  q.cancel(id, { sender: {} })
  assert.equal(q.kills.length, 0)
  q.cancel(id)
  q.cancel(id)
  assert.equal(q.kills.length, 1)
  q.kills[0].child.emit('close', 0)
  q.downloads[1].emit('close', 1)
  await secondRun
})

test('a stop racing with the end of a failed attempt suppresses its cookie retry', async () => {
  const q = harness({ cookies: true })
  const run = q.start([youtube, vk])
  await tick()
  q.downloads[0].stderr.emit('data', 'ERROR: HTTP Error 403')
  q.cancel(q.data('queue-item-start')[0].itemId)
  q.downloads[0].emit('close', 1)
  await tick()
  q.kills[0].child.emit('close', 128) // taskkill found that yt-dlp had already exited
  await tick()
  assert.deepEqual(q.data('queue-item-done').map(item => item.result), ['cancelled'])
  assert.ok(q.downloads[1].args.includes(vk))
  q.downloads[1].emit('close', 0)
  await run
})

test('simultaneous starts cannot acquire the same queue, including during cancellation', async () => {
  const q = harness()
  const run = q.start([youtube])
  q.start([vk])
  await tick()
  assert.equal(q.downloads.length, 1)
  q.cancel(q.data('queue-item-start')[0].itemId)
  q.start([vk])
  await tick()
  assert.deepEqual(q.data('queue-error'), ['busy', 'busy'])
  q.kills[0].child.emit('close', 0)
  q.downloads[0].emit('close', 1)
  await run
})

test('a spawn error counts as an error, later audio items run and the lock releases', async () => {
  const q = harness({ settings: { audioOnly: true }, lowDiskOnce: true })
  await q.start([youtube])
  assert.match(q.data('queue-error')[0], /^low_disk/)
  const run = q.start([youtube, vk])
  await tick()
  q.downloads[0].emit('error', new Error('spawn ENOENT'))
  q.downloads[0].emit('close', -2)
  await tick()
  q.finish(1, 'mp3')
  await run
  assert.deepEqual({ ...q.data('queue-finished')[0] }, { done: 1, cancelled: 0, skipped: 0, error: 1, audioOnly: true })
  const retry = q.start([youtube])
  await tick()
  q.downloads[2].emit('close', 0)
  await retry
})

test('TikTok rejects disabled downloads, continues the queue and diagnoses a delivery failure', async () => {
  const url = 'https://www.tiktok.com/@artist/video/123456789'
  const q = harness({ cookies: true, retryClock:true })
  const run = q.start([url, url, youtube])
  await tick()
  for (const [i, message] of ['DOWNLOADASH_TT_DISABLED', 'unable to download video data: HTTP Error 403: Forbidden'].entries()) {
    const proc = q.downloads[i]
    assert.ok(proc,'A TikTok job should start')
    assert.equal(proc.args[proc.args.indexOf('-f')+1],'downloadash-save')
    assert.ok(!proc.args.includes('--cookies'))
    proc.stderr.emit('data','ERROR: [DownloadashTikTok] 123456789: '+message+'\n')
    proc.emit('close',1)
    await tick()
  }
  assert.equal(q.data('queue-retry-scheduled').length,1)
  q.finish(2)
  await tick()
  q.elapseRetry()
  await tick()
  q.downloads[3].stderr.emit('data','ERROR: unable to download video data: HTTP Error 403: Forbidden\n')
  q.downloads[3].emit('close',1)
  await run
  assert.deepEqual(q.data('queue-item-done').map(e=>[e.result,e.reason]),[
    ['skipped','tt-disabled'],['done',undefined],['error','tt-delivery']])
  assert.equal(q.downloads.length,4)
  assert.equal(q.data('queue-retry-scheduled').length,1)
  assert.equal(q.data('queue-finished')[0].skipped,1)
  assert.equal(q.history().totals.count,2)
})

test('Pinterest retries metadata HTTP 403 once without pausing a second item or duplicating history', async () => {
  const q=harness({retryClock:true})
  const url='https://www.pinterest.com/pin/664281013778109217/'
  const run=q.start([url,youtube])
  await tick()
  const first=q.data('queue-item-start')[0]
  q.downloads[0].stderr.emit('data','ERROR: [Pinterest] Unable to download JSON metadata: HTTP Error 403: Forbidden\n')
  q.downloads[0].emit('close',1)
  await tick()
  const [pending]=q.data('queue-retry-scheduled')
  assert.equal(pending.itemId,first.itemId)
  assert.equal(pending.reason,'download-access')
  assert.equal(q.downloads[1].args.at(-1),youtube)
  q.finish(1); await tick()
  assert.equal(q.history().totals.count,1)
  q.elapseRetry(); await tick()
  assert.equal(q.data('queue-item-start').at(-1).retry,true)
  assert.equal(q.data('queue-item-start').at(-1).itemId,first.itemId)
  q.finish(2); await run
  assert.equal(q.history().totals.count,2)
  assert.equal(q.data('queue-finished')[0].done,2)
})

test('cancelling a deferred retry leaves the active item running', async () => {
  const q=harness({retryClock:true})
  const run=q.start([youtube,vk])
  await tick()
  const id=q.data('queue-item-start')[0].itemId
  q.downloads[0].stderr.emit('data','ERROR: HTTP Error 503: Service Unavailable\n')
  q.downloads[0].emit('close',1); await tick()
  assert.equal(q.data('queue-retry-scheduled').length,1)
  q.cancel(id,{sender:{}}); assert.equal(q.data('queue-item-done').length,0)
  await q.cancel(id)
  assert.equal(q.data('queue-item-done')[0].result,'cancelled')
  assert.equal(q.kills.length,0)
  q.finish(1); await run
  assert.equal(q.downloads.length,2)
  assert.equal(q.history().totals.count,1)
})

test('closing or cancelling the last waiting retry wakes the queue immediately', async () => {
  for (const closeWindow of [false,true]) {
    const q=harness({window:true,retryClock:true})
    const run=q.start([vk])
    await tick()
    q.downloads[0].stderr.emit('data','ERROR: HTTP Error 503: Service Unavailable\n')
    q.downloads[0].emit('close',1);await tick()
    const [waiting]=q.data('queue-retry-scheduled')
    if(closeWindow) {
      q.win.close()
      q.prompts[0].answer(1)
    } else {
      await q.cancel(waiting.itemId)
    }
    await run
    assert.equal(q.data('queue-finished')[0].cancelled,1)
    assert.equal(q.downloads.length,1)
    assert.equal(q.win.closed,closeWindow)
  }
})

test('a missing folder reports the native open failure', async () => {
  const missing=harness({openFolderError:'The system cannot find the path specified.'})
  assert.equal(await missing.openFolder(),false)
  assert.equal(await harness().openFolder(),true)
})

test('exact video resolution is checked against decoded frames before publishing the file',
  {skip: !fs.existsSync(path.join(__dirname,'bin','yt-dlp.exe'))}, async t=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'downloadash-exact-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}))
  const folder=path.join(root,'saved'), clip=path.join(root,'sample.mp4'), info=path.join(root,'source.json')
  fs.mkdirSync(folder)
  require('node:child_process').execFileSync(path.join(__dirname,'bin/ffmpeg.exe'),
    ['-v','error','-f','lavfi','-i','color=s=144x256:r=10','-t','0.4','-c:v','libx264',clip])
  for (const n of [720,144]){
    const url='https://vk.com/video-42_901'
    fs.writeFileSync(info,JSON.stringify({id:'901',title:'portrait',extractor:'vk',extractor_key:'VK',webpage_url:url,
      subtitles:{en:[{ext:'srt',data:'1\n00:00:00,000 --> 00:00:00,200\nCaption\n'}]},
      formats:[{format_id:'sample',url:require('node:url').pathToFileURL(clip).href,ext:'mp4',vcodec:'avc1',acodec:'none',width:n,height:n*2}]}))
    const q=harness({localInfo:info,settings:{downloadPath:folder}})
    await q.start([{url,format:'auto',exactResolution:n,subtitles:n===144}])
    const result=q.data('queue-item-done')[0]
    assert.equal(result.result,n===144?'done':'error',JSON.stringify(result))
    if(n===720) assert.equal(result.reason,'resolution-unavailable')
    assert.deepEqual(fs.readdirSync(folder).sort(),n===144?['portrait [901] [auto-144p].en.srt','portrait [901] [auto-144p].mp4']:[])
  }
})

test('audio from an earlier session is validated before fetching media, without overwriting duplicates or damaged files',
  {skip:!fs.existsSync(path.join(__dirname,'bin','yt-dlp.exe'))}, async t => {
  const {execFileSync} = require('node:child_process')
  const {pathToFileURL} = require('node:url')
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'downloadash-reuse-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}))
  const destination=path.join(root,'media')
  fs.mkdirSync(destination)
  const tone=path.join(root,'source.m4a')
  const info=path.join(root,'metadata.json')
  const ff=(extra)=>execFileSync(path.join(__dirname,'bin/ffmpeg.exe'),['-nostdin','-v','error',...extra],{windowsHide:true})
  const originalName='100% тон [123] [mp3].mp3'
  const original=path.join(destination,originalName)
  ff(['-f','lavfi','-i','sine=frequency=440','-t','0.25',original])
  const bytes=fs.readFileSync(original)
  fs.writeFileSync(info,JSON.stringify({id:'123',title:'100% тон',extractor:'fixture',extractor_key:'Fixture',
    webpage_url:vk,formats:[{format_id:'audio',url:pathToFileURL(tone).href,ext:'m4a',vcodec:'none',acodec:'aac'}]}))
  const newSession=()=>harness({localInfo:info,settings:{downloadPath:destination}})
  const job=[{url:vk,audioOnly:true,audioFormat:'mp3'}]
  const q=newSession()
  // The metadata exists but the input media does not. A successful result proves there was no refetch.
  await q.start(job)
  const [reused]=q.data('queue-item-done')
  assert.equal(reused.result,'done')
  assert.equal(reused.reusedAudio,true)
  assert.equal(q.data('queue-finished').at(-1).reusedAudio,1)
  assert.equal(reused.title,'100% тон')
  assert.ok(await q.open(reused.itemId))
  assert.deepEqual(fs.readFileSync(original),bytes)
  assert.ok(!q.data('queue-progress').some(p=>/\[ExtractAudio\]|\[download\] Destination:/.test(p.text)))
  ff(['-f','lavfi','-i','sine=frequency=660','-t','0.4','-c:a','aac',tone])
  await q.start(job)
  assert.equal(q.data('queue-item-done').at(-1).result,'done')
  assert.deepEqual(fs.readdirSync(destination).sort(),[originalName,'100% тон [123] [mp3] (2).mp3'].sort())
  fs.writeFileSync(original,'damaged prior file')
  const fresh=newSession()
  await fresh.start(job)
  const [bad]=fresh.data('queue-item-done')
  assert.equal(bad.result,'error')
  assert.ok(bad.unreadableFile)
  assert.equal(fs.readFileSync(original,'utf8'),'damaged prior file')
})

test('Vimeo links never start a download or a preview lookup', async () => {
  const requests = []
  const q = harness({fetch: async url => {requests.push(url); throw Error('unexpected fetch')}})
  for (const url of ['https://vimeo.com/72058568','https://player.vimeo.com/video/72058568']) {
    const run = q.start([url])
    await tick()
    assert.equal(q.downloads.length,0)
    await run
    assert.equal(q.data('queue-error').at(-1),'invalid_url')
    assert.equal(await q.getTitle(url),'')
    assert.equal((await q.getInfo(url)).title,'')
  }
  assert.equal(q.downloads.length,0)
  assert.equal(requests.length,0)
  assert.equal(q.history().totals.count,0)
})

test('video, audio and subtitles follow the individual link despite stored audio defaults', async () => {
  const q = harness({ settings: { audioOnly:true, subtitles:true } })
  const run = q.start([{url:youtube, audioOnly:false, subtitles:false, format:'h265', quality:'720'}, {url:vk, audioOnly:true, subtitles:true, audioFormat:'wav'}])
  await tick()
  assert.ok(!q.downloads[0].args.includes('--extract-audio'))
  assert.ok(!q.downloads[0].args.includes('--write-subs'))
  const selector = q.downloads[0].args[q.downloads[0].args.indexOf('-f') + 1]
  assert.match(selector, /hevc/)
  assert.match(selector, /height<=720/)
  q.finish(0)
  await tick()
  assert.ok(q.downloads[1].args.includes('--extract-audio'))
  assert.ok(!q.downloads[1].args.includes('--write-subs'))
  assert.ok(q.downloads[1].args.includes('wav'))
  q.finish(1, 'wav')
  await run
  assert.equal(q.data('queue-finished')[0].audioDone, 1)
  assert.equal(q.data('queue-finished')[0].done, 2)
})

test('repeated downloads keep the original, separate audio, and use the next free video filename', async () => {
  const q = harness()
  const directory = 'D:/fake-downloads'
  const stem = 'Clip 50% [example1234] [h264-best]'
  const original = path.resolve(directory, stem + '.mp4')
  const audio = path.resolve(directory, 'Clip 50% [example1234] [mp3].mp3')
  const copy = path.resolve(directory, stem + ' (3).mp4')
  q.files.set(path.resolve(directory, stem + ' (2).mp4'), {bytes:21})
  for (const [index, file] of [original,audio,copy].entries()) {
    const run = q.start([{url:youtube, format:'h264', audioOnly:index===1}])
    await tick()
    const proc = q.downloads[index]
    const template = proc.args[proc.args.indexOf('-o') + 1]
    if (index === 1) assert.match(template,/\[mp3\]/)
    if (index === 2) assert.equal(template,'Clip 50%% [example1234] [h264-best] (3).%(ext)s')
    const produced = path.resolve(proc.args[proc.args.indexOf('-P')+1],path.basename(file))
    q.files.set(produced,{bytes:123})
    proc.stdout.emit('data','DOWNLOADASH_FILE '+JSON.stringify({filepath:produced})+'\n')
    proc.emit('close',0)
    await run
  }
  for (const item of q.data('queue-item-done')) assert.equal(await q.open(item.itemId),true)
  assert.deepEqual(q.opened,[original,audio,copy])
  assert.equal(q.history().totals.ok,3)
})

test('structured UTF-8 title and final audio path survive partial and coalesced stdout records', async () => {
  const q = harness()
  const file = path.resolve('D:/fake-downloads/Тест [example1234].mp3')
  const title = 'Тест «Звук»\n2026'
  const run = q.start([{ url: youtube, audioOnly: true }])
  await tick()
  const proc = q.downloads[0]
  const produced = path.resolve(proc.args[proc.args.indexOf('-P')+1],path.basename(file))
  q.files.set(produced, { bytes: 176452 })
  assert.ok(proc.args.includes('--no-simulate'))
  assert.ok(proc.args.includes('--progress'))
  assert.ok(proc.args.some(arg => arg.startsWith('before_dl:')))
  assert.ok(proc.args.some(arg => arg.startsWith('after_move:')))
  const output = Buffer.from('DOWNLOADASH_TITLE ' + JSON.stringify(title) + '\n[download]  98.0% of 2.0MiB at 1MiB/s ETA 00:00\n' +
    'DOWNLOADASH_FILE ' + JSON.stringify({ title, filepath: produced }))
  const split = output.indexOf(Buffer.from('Тест')) + 1
  proc.stdout.emit('data', output.subarray(0, split))
  proc.stdout.emit('data', output.subarray(split))
  proc.emit('close', 0)
  await run
  assert.deepEqual({ ...q.data('queue-item-title')[0] }, { index: 0, title: 'Тест «Звук» 2026' })
  const id = q.data('queue-item-start')[0].itemId
  assert.deepEqual({ ...q.data('queue-item-done')[0] }, {
    index: 0, result: 'done', title: 'Тест «Звук» 2026', itemId: id, bytes: 176452, canOpen: true, extension:'mp3', historySaved:true
  })
  assert.ok(q.data('queue-progress').some(({text}) => text.includes('98.0%')))
  assert.equal(await q.open(id, { sender: {} }), false)
  assert.equal(await q.open(file), false)
  assert.equal(await q.open(id), true)
  assert.deepEqual(q.opened, [file])
  assert.equal(await q.drag(id, { sender: {} }), false)
  assert.equal(await q.drag(file), false)
  assert.equal(await q.drag(id), true)
  assert.deepEqual(q.drags.map(item => item.file), [file])
  q.files.set(file, { target: path.resolve('D:/private/movie.mp3') })
  assert.equal(await q.open(id), false)
  assert.equal(await q.drag(id), false)
  q.files.delete(file)
  assert.equal(await q.open(id), false)
  assert.equal(await q.drag(id), false)
  assert.equal(q.drags.length, 1)
})

test('Finder can reveal a tagged download but cannot reveal a replacement at the same path', async () => {
  const q = harness({process:{platform:'darwin', arch:'arm64', env:{}}})
  const run = q.start([youtube])
  await tick()
  const proc=q.downloads[0]
  const file=path.resolve(proc.args[proc.args.indexOf('-P')+1],'Мой ролик #1.mp4')
  const stat={dev:1,ino:42,birthtimeMs:100,mtimeMs:110,ctimeMs:120}
  q.files.set(file,{bytes:128,stat})
  proc.stdout.emit('data','DOWNLOADASH_FILE '+JSON.stringify({filepath:file})+'\n')
  proc.emit('close',0)
  await run
  const id=q.data('queue-item-done')[0].itemId
  assert.equal(await q.open(id),true)
  stat.ctimeMs=130
  assert.equal(await q.open(id),true)
  stat.ino=43
  assert.equal(await q.open(id),false)
})

test('a failed download, an external path and an executable never yield an Open token', async () => {
  const q = harness()
  const paths = ['D:/fake-downloads/failure.mp4', 'D:/other/movie.mp4', 'D:/fake-downloads/script.exe']
  const run = q.start(paths.map(() => youtube))
  for (const [index, filepath] of paths.entries()) {
    await tick()
    q.files.set(path.resolve(filepath), { bytes: 21 })
    q.downloads[index].stdout.emit('data', 'DOWNLOADASH_FILE ' + JSON.stringify({ title: 'Test', filepath }) + '\n')
    q.downloads[index].emit('close', index === 0 ? 1 : 0)
  }
  await run
  for (const item of q.data('queue-item-done')) {
    assert.equal(item.result, 'error')
    assert.equal(item.canOpen, false)
    assert.equal(await q.open(item.itemId), false)
  }
})

test('a cached file rejected by FFmpeg stays on disk and cannot be opened as a completed item', async () => {
  const q = harness()
  const filepath = path.resolve('D:/fake-downloads/old.mp4')
  q.files.set(filepath, { bytes: 32, damaged: true })
  const run = q.start([youtube])
  await tick()
  q.downloads[0].stdout.emit('data', 'DOWNLOADASH_FILE ' + JSON.stringify({filepath, __real_download:false}) + '\n')
  q.downloads[0].emit('close', 0)
  await run
  const [item] = q.data('queue-item-done')
  assert.equal(item.result, 'error')
  assert.equal(item.canOpen, false)
  assert.equal(item.unreadableFile, filepath)
  assert.equal(await q.open(item.itemId), false)
  assert.deepEqual(q.files.get(filepath), { bytes: 32, damaged: true })
})

for (const fresh of [true,false]) test((fresh?'fresh':'reused')+' MP4 with a readable first frame and missing tail is rejected by the bundled FFmpeg',
  {skip: !fs.existsSync(path.join(__dirname,'bin','ffmpeg.exe'))}, async () => {
  const ffmpeg = path.join(__dirname,'bin','ffmpeg.exe')
  const temp = fs.realpathSync(require('node:os').tmpdir())
  const directory = fs.mkdtempSync(path.join(temp,'downloadash-tail-'))
  const filepath = path.join(directory,'partial.mp4')
  try {
    const ff = args => require('node:child_process').execFileSync(ffmpeg,['-nostdin','-v','error',...args],{windowsHide:true})
    ff(['-f','lavfi','-i','testsrc2=size=128x72:rate=10','-t','3','-c:v','libx264','-g','3','-movflags','+faststart',filepath])
    const original = fs.readFileSync(filepath)
    const partial = original.subarray(0,Math.floor(original.length*0.75))
    fs.writeFileSync(filepath,partial)
    ff(['-i',filepath,'-map','0:v:0','-frames:v','1','-f','null','-'])
    const q = harness({settings:{downloadPath:directory},verifyOnDisk:true})
    q.files.set(filepath,{bytes:partial.length})
    const run = q.start([youtube])
    await tick()
    q.downloads[0].stdout.emit('data','DOWNLOADASH_FILE '+JSON.stringify({filepath,__real_download:fresh})+'\n')
    q.downloads[0].emit('close',0)
    await run
    const [result] = q.data('queue-item-done')
    assert.equal(result.result,'error')
    assert.equal(result.canOpen,false)
    assert.equal(q.history().totals.ok,0)
    assert.equal(result.unreadableFile,filepath)
    assert.deepEqual(fs.readFileSync(filepath),partial)
  } finally {
    assert.equal(path.dirname(fs.realpathSync(directory)),temp)
    fs.rmSync(filepath,{force:true})
    fs.rmdirSync(directory)
  }
})

test('truncated Matroska and WebM do not finish successfully on a zero FFmpeg exit', {skip:process.platform!=='win32'}, async t=>{
  const dir=await fs.promises.mkdtemp(path.join(require('node:os').tmpdir(),'downloadash-containers-'))
  t.after(()=>fs.promises.rm(dir,{recursive:true,force:true}))
  for(const [ext,codec] of [['mkv','libx264'],['webm','libvpx-vp9']]) {
    const filepath=path.join(dir,'clip.'+ext)
    require('node:child_process').execFileSync(path.join(__dirname,'bin','ffmpeg.exe'),
      ['-nostdin','-v','error','-f','lavfi','-i','testsrc2=s=128x72:r=10','-t','3','-c:v',codec,'-g','3',filepath],{windowsHide:true})
    const original=fs.readFileSync(filepath),partial=original.subarray(0,Math.floor(original.length*0.75))
    fs.writeFileSync(filepath,partial)
    const q=harness({settings:{downloadPath:dir},verifyOnDisk:true})
    q.files.set(filepath,{bytes:partial.length})
    const run=q.start([youtube])
    await tick()
    q.downloads[0].stdout.emit('data','DOWNLOADASH_FILE '+JSON.stringify({filepath})+'\n')
    q.downloads[0].emit('close',0)
    await run
    assert.equal(q.data('queue-item-done')[0].result,'error',ext)
    assert.equal(q.history().totals.ok,0)
  }
})

test('empty and unreported outputs cannot finish successfully', async () => {
  const q = harness()
  const run = q.start([youtube, vk])
  await tick()
  const filepath = path.resolve('D:/fake-downloads/empty.mp4')
  q.files.set(filepath, {bytes:0})
  q.downloads[0].stdout.emit('data', 'DOWNLOADASH_FILE ' + JSON.stringify({filepath}) + '\n')
  q.downloads[0].emit('close', 0)
  await tick()
  q.downloads[1].emit('close', 0)
  await run
  assert.equal(q.data('queue-finished')[0].error, 2)
  assert.equal(q.data('queue-finished')[0].done, 0)
})

test('explicit unavailable codec is not silently replaced on retry', async () => {
  const q = harness()
  const run = q.start([{url:youtube, format:'webm'}])
  await tick()
  q.downloads[0].stderr.emit('data', 'ERROR: Requested format is not available')
  q.downloads[0].emit('close', 1)
  await tick()
  assert.equal(q.downloads.length, 1)
  await run
  assert.equal(q.data('queue-finished')[0].error, 1)
})

test('metadata is shared, bounded, and only advertises source codecs', async () => {
  const q = harness()
  const first = q.getInfo('https://vk.com/video-42_1')
  const same = q.getInfo('https://vk.com/video-42_1')
  const second = q.getInfo('https://vk.com/video-42_2')
  const third = q.getInfo('https://vk.com/video-42_3')
  await tick()
  assert.equal(q.downloads.length, 2)
  function result(proc) {
    assert.ok(proc.args.includes('--simulate'))
    assert.ok(proc.args.includes('--ignore-config'))
    assert.ok(!proc.args.includes('--cookies-from-browser'))
    proc.stdout.emit('data', '{"title":"  Проверка  ","thumbnail":"https://localhost/x.png"}\n[{"vcodec":"avc1.64001f"},{"vcodec":"vp09.02","has_drm":true},{"vcodec":"none"}]\n')
    proc.emit('close', 0)
  }
  result(q.downloads[0])
  result(q.downloads[1])
  await tick()
  assert.equal(q.downloads.length, 3)
  result(q.downloads[2])
  for (const info of await Promise.all([first,same,second,third])) {
    assert.equal(info.title, 'Проверка')
    assert.equal(info.thumbnail, '')
    assert.deepEqual([...info.formats], ['h264'])
  }
  assert.equal((await q.getInfo('https://vk.com/video-42_1')).title, 'Проверка')
  assert.equal(q.downloads.length, 3)
})

test('thumbnail data is fetched anonymously from a supported CDN and checked by content', async () => {
  const jpeg = Buffer.from('ffd8ffe000104a464946000101ffd9', 'hex')
  const requests = []
  const q = harness({fetch: async (url, options) => {
    requests.push([url.href, options])
    const bytes = url.pathname === '/cover.jpg' ? jpeg : Buffer.from('<svg></svg>')
    return new Response(bytes, {headers:{'content-type':'image/jpeg'}})
  }})
  for (const [i, name] of ['cover.jpg','fake.jpg'].entries()) {
    const request = q.getInfo('https://vk.com/video-42_' + i)
    await tick()
    q.downloads[i].stdout.emit('data', JSON.stringify({title:'Clip',thumbnail:'https://sun9.userapi.com/' + name}) + '\n[]\n')
    q.downloads[i].emit('close',0)
    const info = await request
    assert.equal(info.thumbnail, i === 0 ? 'data:image/jpeg;base64,' + jpeg.toString('base64') : '')
  }
  assert.equal(requests.length, 2)
  assert.ok(requests.every(([,options]) => options.credentials === 'omit' && options.redirect === 'error'))
})

test('unavailable formats still allow a public oEmbed title and thumbnail', async () => {
  const jpg = Buffer.from('ffd8ffdb', 'hex')
  const q = harness({fetch:async url => url.hostname === 'www.youtube.com'
    ? {ok:true,json:async () => ({title:'Fixture',thumbnail_url:'https://i.ytimg.com/fixture.jpg'})}
    : new Response(jpg,{headers:{'content-type':'image/jpeg'}})})
  const request = q.getInfo(youtube)
  await tick()
  q.downloads[0].emit('close', 1)
  const info = await request
  assert.equal(info.title, 'Fixture')
  assert.equal(info.thumbnail, 'data:image/jpeg;base64,' + jpg.toString('base64'))
  assert.deepEqual([...info.formats], [])
})

test('import reads public oEmbed metadata only for known providers and tolerates unavailable titles', async () => {
  const requests = []
  const q = harness({ fetch: async (url, options) => {
    requests.push([new URL(url), options])
    return { ok:true, json: async () => ({ title:'  Video  ' }) }
  } })
  assert.equal(await q.getTitle('https://vimeo.com.evil.example/123'), '')
  assert.equal(await q.getTitle('https://instagram.com/p/example'), '')
  assert.equal(await q.getTitle(youtube), 'Video')
  assert.equal(await q.getTitle(vk), '')
  assert.deepEqual(requests.map(([url]) => url.hostname), ['www.youtube.com'])
  assert.equal(requests[0][0].searchParams.get('url'), youtube)
  assert.ok(requests.every(([,options]) => options.credentials === 'omit' && options.signal))
  const offline = harness({ fetch: async () => { throw new Error('offline') } })
  assert.equal(await offline.getTitle(youtube), '')
})

test('a pasted list runs at most three title requests at once', async () => {
  let active = 0
  let maximum = 0
  const finished = []
  const q = harness({ fetch: async () => {
    active++
    maximum = Math.max(maximum, active)
    await new Promise(resolve => finished.push(resolve))
    active--
    return { ok: true, json: async () => ({ title: 'Clip' }) }
  } })
  const titles = Promise.all(Array.from({ length: 10 }, (_, i) => q.getTitle(youtube + i)))
  for (let i = 0; i < 10; i++) {
    await tick()
    finished.shift()()
  }
  assert.deepEqual(await titles, Array(10).fill('Clip'))
  assert.equal(maximum, 3)
})

test('a public title and actual formats arrive independently of slow artwork', async () => {
  let deliverImage
  const waiting = new Promise(resolve => { deliverImage = resolve })
  const q = harness({fetch: async url => url.hostname === 'www.youtube.com'
    ? {ok:true,json:async () => ({title:'Early title',thumbnail_url:'https://i.ytimg.com/test.jpg'})}
    : waiting})
  const info = q.getInfo(youtube)
  await tick()
  assert.deepEqual(q.data('link-preview').map(p => p.title), ['Early title'])
  q.downloads[0].stdout.emit('data','{"title":"Final","thumbnail":"https://i.ytimg.com/test.jpg"}\n[{"vcodec":"avc1"}]\n')
  q.downloads[0].emit('close',0)
  await tick()
  assert.deepEqual([...q.data('link-preview').find(p => p.formats).formats], ['h264'])
  deliverImage(new Response(Buffer.from('ffd8ffdb','hex'),{headers:{'content-type':'image/jpeg'}}))
  assert.match((await info).thumbnail,/^data:image\/jpeg/)
})

test('a paste of sixteen links eventually inspects every card with at most two active probes', async () => {
  const q = harness()
  const results = Array.from({length:16}, (_,i) => q.getInfo('https://vk.com/video-42_' + i))
  for(let i=0;i<16;i++){
    await tick()
    assert.equal(q.downloads.length,Math.min(i+2,16))
    q.downloads[i].stdout.emit('data','{"title":"Clip '+i+'"}\n[]\n')
    q.downloads[i].emit('close',0)
  }
  assert.equal((await Promise.all(results)).filter(info => info.title).length,16)
})

test('removing one duplicate keeps its shared preview exclusively for the remaining card', async () => {
  const q = harness()
  const first = q.getInfo(vk,'first')
  const second = q.getInfo(vk,'second')
  q.send('cancel-link-info','first')
  await tick()
  assert.equal(q.downloads.length,1)
  assert.equal(q.kills.length,0)
  q.downloads[0].stdout.emit('data','{"title":"Shared"}\n[]\n')
  q.downloads[0].emit('close',0)
  assert.equal((await second).title,'Shared')
  await first
  assert.deepEqual(Array.from(q.data('link-preview')[0].cardIds || []),['second'])
})

test('Clear cancels queued and running previews, and immediate reimport waits for its own result', async () => {
  const q = harness({retryClock:true})
  const old = [1,2,3,4].map(i => q.getInfo(vk+i,'old-'+i))
  const run = q.start([vk+'1'])
  await tick()
  const oldProbes = q.downloads.filter(p => p.args.includes('--simulate'))
  const download = q.downloads.find(p => !p.args.includes('--simulate'))
  q.send('cancel-link-info')
  assert.deepEqual(q.kills.map(k => Array.from(k.args)),oldProbes.map(p => ['/PID',String(p.pid),'/T','/F']))
  const fresh = q.getInfo(vk+'1','new')
  await tick()
  assert.equal(q.downloads.length,3)
  for (const [i,proc] of oldProbes.entries()) {
    proc.stdout.emit('data','{"title":"Stale"}\n[]\n')
    proc.emit('close',0)
    q.kills[i].child.emit('close',0)
  }
  await tick()
  assert.equal(q.downloads.length,4)
  const same = q.getInfo(vk+'1','another')
  await tick()
  assert.equal(q.downloads.length,4)
  const freshProbe = q.downloads.at(-1)
  assert.equal(freshProbe.args.at(-1),vk+'1')
  freshProbe.stdout.emit('data','{"title":"Fresh"}\n[]\n')
  freshProbe.emit('close',0)
  q.finish(q.downloads.indexOf(download))
  await run
  assert.equal(q.data('queue-item-done')[0].result,'done')
  for (const info of await Promise.all(old)) assert.equal(info.title,'')
  assert.ok(q.data('link-preview').every(info => info.title !== 'Stale'))
  for (const info of await Promise.all([fresh,same,q.getInfo(vk+'1','cached')])) assert.equal(info.title,'Fresh')
})

test('a timed-out extractor retains its slot until the process tree and child close', async () => {
  const q = harness({retryClock:true})
  const requests = [1,2,3].map(i => q.getInfo(vk+i,'card-'+i))
  await tick()
  q.elapseRetry()
  await tick()
  assert.equal(q.kills.length,1)
  assert.equal(q.downloads.length,2)
  q.kills[0].child.emit('close',0)
  await tick()
  assert.equal(q.downloads.length,2)
  q.downloads[1].emit('close',1)
  await tick()
  assert.equal(q.downloads.length,3)
  q.downloads[0].emit('close',1)
  q.downloads[2].emit('close',1)
  await Promise.all(requests)
})

test('closing the window waits for a previously cleared tree and cancels active artwork', async () => {
  let imageSignal
  const q = harness({window:true,retryClock:true,fetch:async (url, options) => {
    if (url.hostname === 'www.youtube.com') return {ok:true,json:async () => ({title:'Embed',thumbnail_url:'https://i.ytimg.com/cover.jpg'})}
    imageSignal = options.signal
    return new Promise((_,reject) => imageSignal.addEventListener('abort',() => reject(imageSignal.reason),{once:true}))
  }})
  await tick()
  const first = q.getInfo(vk,'remove')
  const second = q.getInfo(youtube,'artwork')
  await tick()
  q.send('cancel-link-info','remove')
  q.win.close()
  assert.equal(q.win.closed,false)
  assert.equal(imageSignal.aborted,true)
  assert.equal(q.kills.length,2)
  const late = q.getInfo(vk+'7','late')
  for (const [i,proc] of q.downloads.entries()) {
    q.kills[i].child.emit('close',0)
    proc.emit('close',1)
  }
  await Promise.all([first,second,late])
  await tick()
  assert.equal(q.win.closed,true)
  assert.equal(q.downloads.length,2)
})

test('destroying webContents aborts the oEmbed request and never launches the queued preview', async () => {
  let embedSignal
  const q = harness({window:true,retryClock:true,fetch:async (_url, options) => {
    embedSignal = options.signal
    return new Promise((_,reject) => embedSignal.addEventListener('abort',() => reject(embedSignal.reason),{once:true}))
  }})
  await tick()
  const requests = [youtube,vk,vk+'1'].map((url,i) => q.getInfo(url,'card-'+i))
  await tick()
  q.win.webContents.emit('destroyed')
  assert.equal(embedSignal.aborted,true)
  assert.equal(q.kills.length,2)
  for (const [i,proc] of q.downloads.entries()) {
    q.kills[i].child.emit('close',0)
    proc.emit('close',1)
  }
  await Promise.all(requests)
  assert.equal(q.downloads.length,2)
})

test('bundled yt-dlp and FFmpeg handle silent, damaged and audible sources without changing an existing file',
  { skip: !['ffmpeg.exe','yt-dlp.exe'].every(exe => fs.existsSync(path.join(__dirname,'bin',exe))) }, async () => {
  const os = require('node:os')
  const { pathToFileURL } = require('node:url')
  const temp = fs.realpathSync(os.tmpdir())
  const work = fs.mkdtempSync(path.join(temp, 'downloadash-audio-'))
  const destination = path.join(work,'output')
  fs.mkdirSync(destination)
  const ff = args => require('node:child_process').execFileSync(path.join(__dirname,'bin','ffmpeg.exe'),
    ['-nostdin','-v','error',...args], {windowsHide:true})
  const url = 'https://www.tiktok.com/@fixture/video/123'
  const input = path.join(work,'source.mp4')
  const info = path.join(work,'info.json')
  function fixture(withAudio) {
    ff(['-y','-f','lavfi','-i','testsrc2=size=96x64:rate=8',...(withAudio ? ['-f','lavfi','-i','sine'] : []),
      '-t','2','-movflags','+faststart','-c:v','libx264',...(withAudio ? ['-c:a','aac'] : ['-an']),input])
  }
  function queue(source = url, formats) {
    fs.writeFileSync(info,JSON.stringify({
      id:'123',title:'Fixture',extractor:'fixture',extractor_key:'Fixture',webpage_url:source,
      formats:formats || [{format_id:'downloadash-save',url:pathToFileURL(input).href,ext:'mp4',vcodec:'h264'}]
    }))
    return harness({settings:{downloadPath:destination},localInfo:info})
  }
  async function save(q, source=url, audioOnly=true) {
    await q.start([{url:source,audioOnly,audioFormat:'mp3',format:'auto'}])
    return q.data('queue-item-done').at(-1)
  }
  try {
    // The file does not exist yet. Explicit stream metadata should avoid trying to fetch it.
    const declaredSilent = [{format_id:'downloadash-save',url:pathToFileURL(input).href,ext:'mp4',vcodec:'h264',acodec:'none'}]
    for (const service of [url,vk]) {
      const early = queue(service,declaredSilent)
      assert.equal((await save(early,service)).reason,'no-audio')
      assert.ok(!early.data('queue-progress').some(p => p.text?.includes('[download] Destination:')))
      assert.deepEqual(fs.readdirSync(destination),[])
    }
    fixture(false)
    const q = queue()
    for (let i=0;i<2;i++) {
      const result = await save(q)
      assert.equal(result.reason,'no-audio',JSON.stringify(result))
      assert.equal(result.result,'error')
      assert.equal(result.canOpen,false)
      assert.equal(result.unreadableFile,undefined)
      assert.deepEqual(fs.readdirSync(destination),[])
    }
    const video = await save(q,url,false)
    assert.equal(video.result,'done')
    assert.equal(video.extension,'mp4')
    ff(['-i',path.join(destination,'Fixture [123] [tiktok].mp4'),'-map','0:V:0','-f','null','-'])
    const other = await save(queue(vk),vk)
    assert.equal(other.reason,'no-audio')

    const existing = path.join(destination,'Fixture [123] [mp3].mp4')
    const intact = fs.readFileSync(input)
    fs.writeFileSync(existing,intact)
    assert.equal((await save(queue())).reason,'no-audio')
    assert.deepEqual(fs.readFileSync(existing),intact)

    fs.writeFileSync(input,intact.subarray(0,Math.floor(intact.length*0.8)))
    const damaged = await save(queue())
    assert.equal(damaged.result,'error')
    assert.notEqual(damaged.reason,'no-audio')
    assert.equal(damaged.canOpen,false)
    assert.deepEqual(fs.readFileSync(existing),intact)

    fixture(true)
    const audibleSource = fs.readFileSync(input)
    fs.writeFileSync(existing,audibleSource)
    const audioQueue = queue()
    const audio = await save(audioQueue)
    assert.equal(audio.result,'done')
    assert.equal(audio.extension,'mp3')
    assert.equal(await audioQueue.open(audio.itemId),true)
    ff(['-i',path.join(destination,'Fixture [123] [mp3].mp3'),'-map','0:a:0','-f','null','-'])
    assert.deepEqual(fs.readFileSync(existing),audibleSource)
    const oldOutput = path.join(destination,'Fixture [123] [mp3].mp3')
    fs.writeFileSync(oldOutput,'user data')
    const conflict = await save(queue())
    assert.equal(conflict.result,'error')
    assert.equal(await fs.promises.realpath(conflict.unreadableFile),await fs.promises.realpath(oldOutput))
    assert.equal(fs.readFileSync(oldOutput,'utf8'),'user data')
  } finally {
    assert.equal(path.dirname(fs.realpathSync(work)),temp)
    assert.ok(path.basename(work).startsWith('downloadash-audio-'))
    fs.rmSync(work,{recursive:true,force:true})
  }
})

test('only explicit, unambiguous video-only format metadata produces an early audio hint', async () => {
  const sets = [
    [[{vcodec:'h264',acodec:'none'},{vcodec:'vp9',acodec:'none'}],false],
    [[{vcodec:'h264',acodec:'none'},{vcodec:'none',acodec:'aac'}],undefined],
    [[{vcodec:'h264'}],undefined],
    [[{vcodec:'h264',acodec:'none'},{vcodec:'vp9',acodec:'none',has_drm:true}],undefined],
    [[],undefined]
  ]
  const q = harness()
  for (const [i,[formats,expected]] of sets.entries()) {
    const probe = q.getInfo('https://vk.com/video-42_'+i)
    await tick()
    q.downloads[i].stdout.emit('data','{}\n'+JSON.stringify(formats)+'\n')
    q.downloads[i].emit('close',0)
    assert.equal((await probe).hasAudio,expected)
  }
})

test('download verification compares a finite source duration with decoded playback', {skip:process.platform!=='win32'},async t=>{
  const dir=await fs.promises.mkdtemp(path.join(require('node:os').tmpdir(),'downloadash-fragment-'))
  t.after(()=>fs.promises.rm(dir,{recursive:true,force:true,maxRetries:3}))
  const ff=path.join(__dirname,'bin','ffmpeg.exe'),full=path.join(dir,'full.mp4'),part=path.join(dir,'part.mp4')
  require('node:child_process').execFileSync(ff,['-v','error','-f','lavfi','-i','testsrc2=s=256x144:r=12','-t','6',
    '-c:v','libx264','-g','12','-keyint_min','12','-sc_threshold','0','-bf','0','-movflags','+frag_keyframe+empty_moov+default_base_moof',full],{windowsHide:true})
  const bytes=fs.readFileSync(full),fragments=[]
  for(let pos=0;pos+8<=bytes.length;){
    const length=bytes.readUInt32BE(pos)
    assert.ok(length>=8)
    if(bytes.toString('ascii',pos+4,pos+8)==='moof') fragments.push(pos)
    pos+=length
  }
  assert.equal(fragments.length,6)
  fs.writeFileSync(part,bytes.subarray(0,fragments[3]))
  const cases=[
    [full,{duration:6},0,true],[part,{duration:6},0,false],
    [full,{duration:6},144,true],[part,{duration:6},144,false],
    [part,{duration:4},0,true],[part,{},0,true]
  ]
  for(const [i,[file,metadata,resolution,success]] of cases.entries()){
    const dest=path.join(dir,'out-'+i);fs.mkdirSync(dest)
    const info=path.join(dir,'metadata-'+i+'.json')
    fs.writeFileSync(info,JSON.stringify({id:String(i),title:'Control',extractor:'fixture',extractor_key:'Fixture',webpage_url:vk,...metadata,
      formats:[{format_id:'file',url:require('node:url').pathToFileURL(file).href,ext:'mp4',vcodec:'h264',acodec:'none',width:256,height:144}]}))
    const q=harness({settings:{downloadPath:dest},localInfo:info})
    await q.start([{url:vk,format:'auto',exactResolution:resolution}])
    const item=q.data('queue-item-done').at(-1)
    assert.equal(item.result,success?'done':'error',JSON.stringify([i,item]))
    assert.equal(item.canOpen,success)
    assert.equal(q.history().totals.ok,Number(success))
    if(!success) assert.equal(item.reason,'incomplete-video')
    if(!success && resolution) assert.deepEqual(fs.readdirSync(dest),[])
  }
  for(const skip of [{is_live:true},{live_status:'post_live'},{section_start:0,section_end:3}]){
    const q=harness({settings:{downloadPath:dir},verifyOnDisk:true})
    q.files.set(part,{bytes:fs.statSync(part).size})
    const run=q.start([youtube]);await tick()
    q.downloads[0].stdout.emit('data','DOWNLOADASH_FILE '+JSON.stringify({filepath:part,duration:60,...skip})+'\n')
    q.downloads[0].emit('close',0);await run
    assert.equal(q.data('queue-item-done')[0].result,'done',JSON.stringify(skip))
  }
})
