const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const youtube = 'https://youtu.be/example1234'
const vimeo = 'https://vimeo.com/123'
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
  const settings = { downloadPath: 'D:/fake-downloads', format: 'webm', ...options.settings }
  const drags = []
  const event = { sender: { isDestroyed: () => false, send: (name, value) => messages.push([name, value]), startDrag: item => drags.push(item) }, reply: (name, data) => messages.push([name, data]) }
  const win = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), event.sender, { setWindowOpenHandler() {} }),
    closed: false, setMenu() {}, loadFile() {},
    close() {
      let prevented = false
      this.emit('close', { preventDefault() { prevented = true } })
      if (!prevented) this.closed = true
    }
  })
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
    shell: { showItemInFolder: file => { opened.push(file) } },
    ipcMain: { on: (name, fn) => { handlers[name] = fn }, handle: (name, fn) => { handlers[name] = fn } }
  }
  function spawn(file, args) {
    if (args.includes('-U')) return Object.assign(new EventEmitter(), { unref() {} })
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), args })
    if (path.basename(file).toLowerCase() === 'ffmpeg.exe') {
      if (options.verifyOnDisk) return require('node:child_process').spawn(file,args,{windowsHide:true,stdio:'ignore'})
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
    electron, 'electron-updater': { autoUpdater: updater },
    './sessions.cjs': {openSessions:()=>({forUrl:()=>options.cookies?'D:/fixture/session.txt':null,finish:()=>{}})},
    './history.cjs': { openHistory: () => (options.openHistory || require('./history.cjs').openHistory)(':memory:') },
    fs: {
      existsSync: file => file.endsWith('settings.json') || file === settings.downloadPath || (options.updates && file.endsWith('app-update.yml')) ||
        (options.cookies && file.endsWith('cookies.txt')),
      readFileSync: () => JSON.stringify(settings), statSync: () => ({ size: 64 }),
      promises: {
        async readdir() { return Array.from(files.keys(), file => path.basename(file)) },
        async statfs() { return {bsize:1, bavail:options.lowDiskOnce && !diskChecks++ ? 1000 : 1e11} },
        async realpath(file) {
          const resolved = path.resolve(file)
          if (resolved === path.resolve(settings.downloadPath)) return resolved
          if (!files.has(resolved)) throw new Error('ENOENT')
          return files.get(resolved).target || resolved
        },
        async stat(file) {
          const entry = files.get(path.resolve(file))
          if (!entry) throw new Error('ENOENT')
          return { size: entry.bytes, isFile: () => true }
        }
      }
    },
    child_process: { spawn }
  }
  const code = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8')
  vm.runInNewContext(code, {
    require: id => replacements[id] || require(id), process, __dirname, console, setTimeout, clearTimeout,
    URL, AbortSignal, Buffer, fetch: options.fetch
  })
  const start = (urls, owner = event) => handlers['download-queue'](owner, urls)
  const cancel = (id, owner = event) => handlers['cancel-download'](owner, id)
  const data = name => messages.filter(([channel]) => channel === name).map(([, value]) => value)
  const open = (id, owner = event) => handlers['reveal-download'](owner, id)
  const getTitle = url => handlers['get-link-title'](event, url)
  const getInfo = url => handlers['get-link-info'](event, url)
  function finish(index, extension = 'mp4') {
    const filepath = path.resolve(settings.downloadPath, 'media' + index + '.' + extension)
    files.set(filepath, { bytes: 512 })
    downloads[index].stdout.emit('data', 'DOWNLOADASH_FILE ' + JSON.stringify({ filepath }) + '\n')
    downloads[index].emit('close', 0)
  }
  const drag = (id, owner = event) => handlers['drag-download'](owner, id)
  return { start, cancel, open, drag, drags, getTitle, getInfo, finish, data, downloads, kills, files, opened,
    win, prompts, updater, send: channel => handlers[channel]?.(event),
    history: before=>handlers['get-history'](event,before), clearHistory:()=>handlers['clear-history'](event) }
}

test('closing a running queue keeps both downloads by default, including repeated close requests', async () => {
  const q = harness({ window: true })
  const run = q.start([youtube, vimeo])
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

test('explicit exit waits for its child tree to stop and never starts the next item', async () => {
  const q = harness({ window: true, settings: { lang:'en' } })
  const run = q.start([youtube, vimeo])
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
  const run=q.start([youtube,vimeo])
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
  const run = q.start([youtube, vimeo])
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
  assert.deepEqual({ ...q.data('queue-finished')[0] }, { done: 1, cancelled: 1, error: 0, audioOnly: false })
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
  const run = q.start([youtube, vimeo])
  await tick()
  q.downloads[0].stderr.emit('data', 'ERROR: HTTP Error 403')
  q.cancel(q.data('queue-item-start')[0].itemId)
  q.downloads[0].emit('close', 1)
  await tick()
  q.kills[0].child.emit('close', 128) // taskkill found that yt-dlp had already exited
  await tick()
  assert.deepEqual(q.data('queue-item-done').map(item => item.result), ['cancelled'])
  assert.ok(q.downloads[1].args.includes(vimeo))
  q.downloads[1].emit('close', 0)
  await run
})

test('simultaneous starts cannot acquire the same queue, including during cancellation', async () => {
  const q = harness()
  const run = q.start([youtube])
  q.start([vimeo])
  await tick()
  assert.equal(q.downloads.length, 1)
  q.cancel(q.data('queue-item-start')[0].itemId)
  q.start([vimeo])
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
  const run = q.start([youtube, vimeo])
  await tick()
  q.downloads[0].emit('error', new Error('spawn ENOENT'))
  q.downloads[0].emit('close', -2)
  await tick()
  q.finish(1, 'mp3')
  await run
  assert.deepEqual({ ...q.data('queue-finished')[0] }, { done: 1, cancelled: 0, error: 1, audioOnly: true })
  const retry = q.start([youtube])
  await tick()
  q.downloads[2].emit('close', 0)
  await retry
})

test('Vimeo login errors keep their cause and do not fall back to anonymous access', async () => {
  const q = harness({ cookies: true })
  const run = q.start([vimeo, vimeo + '4'])
  await tick()
  q.downloads[0].stderr.emit('data', 'ERROR: [vimeo] 123: The web client only works when logged-in. Use --cookies')
  q.downloads[0].emit('close', 1)
  await tick()
  assert.equal(q.data('queue-item-done')[0].result, 'vimeo-login-required')
  q.downloads[1].stderr.emit('data', 'ERROR: [vimeo] 1234: You must be logged in to download this video. Use --cookies')
  q.downloads[1].emit('close', 1)
  await tick()
  assert.equal(q.downloads.length, 2)
  await run
  assert.equal(q.data('queue-item-done')[1].result, 'vimeo-login-required')
  assert.equal(q.data('queue-finished')[0].error, 2)
})

test('video, audio and subtitles follow the individual link despite stored audio defaults', async () => {
  const q = harness({ settings: { audioOnly:true, subtitles:true } })
  const run = q.start([{url:youtube, audioOnly:false, subtitles:false, format:'h265', quality:'720'}, {url:vimeo, audioOnly:true, subtitles:true, audioFormat:'wav'}])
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
    q.files.set(file,{bytes:123})
    proc.stdout.emit('data','DOWNLOADASH_FILE '+JSON.stringify({filepath:file})+'\n')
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
  q.files.set(file, { bytes: 176452 })
  const run = q.start([{ url: youtube, audioOnly: true }])
  await tick()
  const proc = q.downloads[0]
  assert.ok(proc.args.includes('--no-simulate'))
  assert.ok(proc.args.includes('--progress'))
  assert.ok(proc.args.some(arg => arg.startsWith('before_dl:')))
  assert.ok(proc.args.some(arg => arg.startsWith('after_move:')))
  const output = Buffer.from('DOWNLOADASH_TITLE ' + JSON.stringify(title) + '\n[download]  98.0% of 2.0MiB at 1MiB/s ETA 00:00\n' +
    'DOWNLOADASH_FILE ' + JSON.stringify({ title, filepath: file }))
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

test('reused MP4 with a readable first frame and missing tail is rejected by the bundled FFmpeg',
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
    q.downloads[0].stdout.emit('data','DOWNLOADASH_FILE '+JSON.stringify({filepath,__real_download:false})+'\n')
    q.downloads[0].emit('close',0)
    await run
    const [result] = q.data('queue-item-done')
    assert.equal(result.result,'error')
    assert.equal(result.unreadableFile,filepath)
    assert.deepEqual(fs.readFileSync(filepath),partial)
  } finally {
    assert.equal(path.dirname(fs.realpathSync(directory)),temp)
    fs.rmSync(filepath,{force:true})
    fs.rmdirSync(directory)
  }
})

test('empty and unreported outputs cannot finish successfully', async () => {
  const q = harness()
  const run = q.start([youtube, vimeo])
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
    q.downloads[i].stdout.emit('data', JSON.stringify({title:'Clip',thumbnail:'https://i.vimeocdn.com/' + name}) + '\n[]\n')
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
  assert.equal(await q.getTitle(vimeo), 'Video')
  assert.deepEqual(requests.map(([url]) => url.hostname), ['www.youtube.com', 'vimeo.com'])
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
  const titles = Promise.all(Array.from({ length: 10 }, (_, i) => q.getTitle(vimeo + i)))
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
