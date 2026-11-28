const { app, BrowserWindow, ipcMain, shell, dialog, nativeImage, screen } = require('electron')
const { autoUpdater } = require('electron-updater')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')
const os = require('os')
const { StringDecoder } = require('node:string_decoder')
const { isSupportedUrl, isYouTubeUrl, isVimeoLoginError, normalizeOptions, availableFormats, buildArgs } = require('./download-args')

const IS_DEV = !app.isPackaged
const RESOURCES = process.resourcesPath || __dirname

const YTDLP   = path.join(IS_DEV ? __dirname : RESOURCES, 'bin', 'yt-dlp.exe')
const FFMPEG  = path.join(IS_DEV ? __dirname : RESOURCES, 'bin', 'ffmpeg.exe')
const DENO    = path.join(IS_DEV ? __dirname : RESOURCES, 'bin', 'deno.exe')
const sessions = require('./sessions.cjs').openSessions(app.getPath('userData'), require('electron').safeStorage)
let sessionWarning = false
const DEFAULT_DOWNLOADS = path.join(os.homedir(), 'Downloads')
const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json')
let historyStore
function history() {
  historyStore ??= require('./history.cjs').openHistory(path.join(app.getPath('userData'), 'history.sqlite'))
  return historyStore
}
ipcMain.handle('get-history', (_event, before) => history().page(before))
ipcMain.handle('clear-history', () => history().clear())

// ─── Настройки ────────────────────────────────────────────────────────────────

function loadSettings() {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))
    }
  } catch (e) {}
  return { downloadPath: DEFAULT_DOWNLOADS, browser: 'auto', lang: 'ru', quality: 'best', format: 'h264' }
}

function saveSettings(s) {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(s))
}

let settings = loadSettings()
let mainWindow = null
let exitPromptOpen = false
let exitAfterQueue = null
let updateStatus = 'idle'

// ─── Окно ─────────────────────────────────────────────────────────────────────

function createWindow() {
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workAreaSize
  mainWindow = new BrowserWindow({
    width: Math.min(1440, area.width),
    height: Math.min(864, area.height),
    resizable: true,
    minWidth: Math.min(800, area.width),
    minHeight: Math.min(580, area.height),
    frame: false,                 // своя оконная оболочка (см. титульную область в index.html)
    backgroundColor: '#121212',
    icon: path.join(app.getAppPath(), 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname,'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    },
    title: 'Downloadash'
  })
  mainWindow.webContents.setWindowOpenHandler(() => ({ action:'deny' }))
  mainWindow.webContents.on('will-navigate', event => event.preventDefault())
  mainWindow.webContents.on('did-finish-load', () => publishUpdateStatus(updateStatus))
  mainWindow.on('close', event => {
    if (!isDownloading) return
    event.preventDefault()
    confirmQueueExit(() => mainWindow.close())
  })
  mainWindow.on('closed', () => { mainWindow = null })
  mainWindow.loadFile(path.join(app.getAppPath(), 'index.html'))
  mainWindow.setMenu(null)
}

async function confirmQueueExit(exit) {
  if (exitPromptOpen || exitAfterQueue) return
  if (!isDownloading) return exit()
  exitPromptOpen = true
  try {
    const english = settings.lang === 'en'
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: 'warning', title: 'Downloadash',
      message: english ? 'Stop downloading and exit?' : 'Остановить загрузку и выйти?',
      detail: english ? 'The current download will stop. Remaining items will be removed from the queue.'
        : 'Текущая загрузка остановится. Оставшиеся ссылки будут удалены из очереди.',
      buttons: english ? ['Continue downloading', 'Stop and exit'] : ['Продолжить загрузку', 'Остановить и выйти'],
      defaultId: 0, cancelId: 0, noLink: true
    })
    if (response !== 1) return
    if (!isDownloading) return exit()
    exitAfterQueue = exit
    const item = activeDownload
    const proc = item?.proc
    if (proc?.pid && !await stopDownload(item) && activeDownload === item && item.proc === proc) {
      exitAfterQueue = null
      await dialog.showMessageBox(mainWindow, { type:'error', title:'Downloadash',
        message: english ? 'Could not stop the download. Try closing the window again.'
          : 'Не удалось остановить загрузку. Попробуйте закрыть окно ещё раз.' })
    }
  } finally {
    exitPromptOpen = false
  }
}

// ─── Свои кнопки окна (frame:false) ─────────────────────────────────────────────
ipcMain.on('window-minimize', () => { if (mainWindow) mainWindow.minimize() })
ipcMain.on('window-maximize', () => {
  if (!mainWindow) return
  if (mainWindow.isMaximized()) mainWindow.unmaximize()
  else mainWindow.maximize()
})
ipcMain.on('window-close', () => { if (mainWindow) mainWindow.close() })

// ─── Запуск ───────────────────────────────────────────────────────────────────

app.whenReady().then(async () => {
  try { await sessions.initialize() } catch { sessionWarning = true }
  try {
    const upd = spawn(YTDLP, ['--ignore-config', '-U'], { detached: true, windowsHide: true, stdio: 'ignore' })
    upd.once('error', () => {})
    upd.unref()
  } catch (e) {}

  createWindow()

  if (!IS_DEV && fs.existsSync(path.join(RESOURCES, 'app-update.yml'))) {
    autoUpdater.on('update-available', () => publishUpdateStatus('downloading'))
    autoUpdater.on('update-not-available', () => publishUpdateStatus('idle'))
    autoUpdater.on('update-downloaded', () => publishUpdateStatus('ready'))
    autoUpdater.on('error', () => publishUpdateStatus('failed'))
    checkUpdate()
  }
})

function publishUpdateStatus(status) {
  updateStatus = status
  mainWindow?.webContents.send('update-status', status)
}

async function checkUpdate() {
  publishUpdateStatus('checking')
  try {
    const result = await autoUpdater.checkForUpdates()
    await result?.downloadPromise
  } catch (error) {
    publishUpdateStatus('failed')
    console.warn('Update failed:', error.message)
  }
}

ipcMain.on('retry-update', () => {
  if (updateStatus === 'failed') checkUpdate()
})
ipcMain.on('install-update', () => {
  if (updateStatus === 'ready') confirmQueueExit(() => autoUpdater.quitAndInstall())
})

// ─── Папка загрузки ───────────────────────────────────────────────────────────

ipcMain.handle('get-download-path', () => settings.downloadPath)

ipcMain.handle('choose-folder', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openDirectory'],
    defaultPath: settings.downloadPath,
    title: 'Выберите папку для загрузок'
  })
  if (!result.canceled && result.filePaths.length > 0) {
    settings.downloadPath = result.filePaths[0]
    saveSettings(settings)
    return settings.downloadPath
  }
  return null
})

ipcMain.on('open-folder', () => shell.openPath(settings.downloadPath))

ipcMain.on('open-log', () => {
  const logFile = path.join(app.getPath('userData'), 'last-download.log')
  shell.openPath(logFile)
})

// ─── Язык ─────────────────────────────────────────────────────────────────────

ipcMain.handle('get-lang', () => settings.lang || 'ru')

ipcMain.on('set-lang', (event, lang) => {
  settings.lang = lang
  saveSettings(settings)
})

// ─── Тема (light / dark) ────────────────────────────────────────────────────────

ipcMain.handle('get-theme', () => settings.theme || 'dark')

ipcMain.on('set-theme', (event, theme) => {
  settings.theme = theme
  saveSettings(settings)
})

ipcMain.handle('get-onboarding-done', () => settings.onboardingDone || false)

ipcMain.on('set-onboarding-done', () => {
  settings.onboardingDone = true
  saveSettings(settings)
})

// ─── Браузер ──────────────────────────────────────────────────────────────────

ipcMain.handle('get-quality', () => normalizeOptions(settings))

ipcMain.on('set-quality', (event, data) => {
  Object.assign(settings, normalizeOptions(data || {}, settings))
  saveSettings(settings)
})

ipcMain.on('open-error-log', () => {
  const logFile = path.join(app.getPath('userData'), 'error.log')
  if (fs.existsSync(logFile)) shell.openPath(logFile)
  else shell.openPath(app.getPath('userData'))
})

let refreshingCookies = false
ipcMain.handle('get-sessions', () => ({sites:sessions.list(), warning:sessionWarning}))
ipcMain.on('update-cookies', async (event, site, action = 'import') => {
  const reply = (success, message) => {
    if (!event.sender.isDestroyed()) event.reply('cookies-result', {success, message, sites:sessions.list()})
  }
  if (refreshingCookies || isDownloading) { reply(false, 'busy'); return }
  if (!['youtube','vimeo','instagram'].includes(site) || !['import','remove'].includes(action)) return
  refreshingCookies = true
  try {
    if (action === 'remove') {
      sessions.clear(site)
      reply(true, 'removed')
      return
    }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: settings.lang === 'en' ? 'Import a session for '+site : 'Импорт сессии для '+site,
      properties:['openFile'], filters:[{name:'cookies.txt (Netscape)',extensions:['txt']}]
    })
    if (result.canceled || !result.filePaths.length) { reply(null, 'cancelled'); return }
    await sessions.importFile(site,result.filePaths[0])
    sessionWarning = false
    reply(true,'saved')
  } catch (error) {
    reply(false,error.message === 'no-matching-session' ? 'no-match' : 'failed')
  } finally { refreshingCookies = false }
})

// ─── Скачивание (очередь) ─────────────────────────────────────────────────────

let activeDownload = null
let nextItemId = 0
let isDownloading = false
const completedByOwner = new WeakMap()
const mediaExtension = /\.(?:mp4|m4v|mov|mkv|webm|avi|flv|3gp|3g2|ogv|ts|mts|m2ts|mpeg|mpg|wmv|mp3|m4a|aac|opus|ogg|oga|flac|wav|alac|aiff|wma)$/i

function cleanTitle(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 1000) : ''
}

// Lightweight title lookup for older renderers and the anonymous metadata fallback.
let activeTitleRequests = 0
const pendingTitleRequests = []
async function publicEmbed(url) {
  if (!isSupportedUrl(url)) return null
  let endpoint
  if (isYouTubeUrl(url)) endpoint = 'https://www.youtube.com/oembed'
  else if (/^https?:\/\/(?:[\w-]+\.)*vimeo\.com\//i.test(url)) endpoint = 'https://vimeo.com/api/oembed.json'
  else return null

  if (activeTitleRequests >= 3) {
    if (pendingTitleRequests.length >= 12) return null
    await new Promise(resolve => pendingTitleRequests.push(resolve))
  } else {
    activeTitleRequests++
  }
  try {
    const request = new URL(endpoint)
    request.searchParams.set('url', url)
    request.searchParams.set('format', 'json')
    const response = await fetch(request, {
      signal: AbortSignal.timeout(4500), redirect: 'error', credentials: 'omit'
    })
    if (!response.ok) return null
    const data = await response.json()
    return {title: cleanTitle(data.title), thumbnail: data.thumbnail_url}
  } catch {
    return null
  } finally {
    const next = pendingTitleRequests.shift()
    if (next) next()
    else activeTitleRequests--
  }
}
ipcMain.handle('get-link-title', async (_event, url) => (await publicEmbed(url))?.title || '')

const thumbnailHosts = /(?:^|\.)(?:ytimg\.com|vimeocdn\.com|cdninstagram\.com|fbcdn\.net|pinimg\.com|userapi\.com|vkuserphoto\.ru|vkvideo\.ru|mycdn\.me)$/i
const thumbnailLimit = 512 * 1024
async function getThumbnail(rawUrl) {
  if (!rawUrl || rawUrl.length > 8192) return ''
  try {
    const url = new URL(rawUrl)
    if (url.protocol !== 'https:' || url.port || url.username || url.password || !thumbnailHosts.test(url.hostname)) return ''
    const response = await fetch(url, {
      signal: AbortSignal.timeout(3500), redirect: 'error', credentials: 'omit'
    })
    const mime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!response.ok || !['image/jpeg','image/png','image/webp'].includes(mime) ||
        Number(response.headers.get('content-length')) > thumbnailLimit) {
      await response.body?.cancel()
      return ''
    }
    const reader = response.body.getReader()
    const chunks = []
    let size = 0
    while (true) {
      const {done, value} = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > thumbnailLimit) { await reader.cancel(); return '' }
      chunks.push(value)
    }
    const data = Buffer.concat(chunks)
    const valid = (mime === 'image/jpeg' && data.subarray(0,3).toString('hex') === 'ffd8ff') ||
      (mime === 'image/png' && data.subarray(0,8).toString('hex') === '89504e470d0a1a0a') ||
      (mime === 'image/webp' && data.subarray(0,4).toString() === 'RIFF' && data.subarray(8,12).toString() === 'WEBP')
    return valid ? 'data:' + mime + ';base64,' + data.toString('base64') : ''
  } catch {
    return ''
  }
}

function probeLink(url) {
  // Projection avoids passing signed stream URLs, headers or full manifests to the renderer.
  const args = [
    '--ignore-config', '--simulate', '--no-playlist', '--playlist-items', '1', '--no-cache-dir',
    '--socket-timeout', '6', '--retries', '0', '--extractor-retries', '0', '--encoding', 'utf-8',
    '--print', '%(.{title,thumbnail})j', '--print', '%(formats.:.{vcodec,acodec,ext,width,height,has_drm})j', '--', url
  ]
  return new Promise(resolve => {
    const proc = spawn(YTDLP, args, { windowsHide: true, stdio: ['ignore','pipe','ignore'] })
    const chunks = []
    let size = 0
    let finished = false
    function finish(result) {
      if (finished) return
      finished = true
      clearTimeout(deadline)
      resolve(result)
    }
    function stop() {
      if (finished) return
      if (proc.pid && process.platform === 'win32') {
        // The single-file Windows yt-dlp executable starts a child process.
        const killer = spawn('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio:'ignore' })
        killer.once('error', () => proc.kill())
        killer.once('close', code => { if (code !== 0 && proc.exitCode === null) proc.kill() })
      } else proc.kill()
      finish(null)
    }
    const deadline = setTimeout(stop, 18000)
    proc.once('error', () => finish(null))
    proc.stdout.on('data', chunk => {
      if (finished) return
      const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      size += data.length
      if (size > 256 * 1024) return stop()
      chunks.push(data)
    })
    proc.once('close', code => {
      if (finished || code !== 0) return finish(null)
      try {
        const [details, formats] = Buffer.concat(chunks).toString('utf8').trim().split(/\r?\n/)
        finish({ ...JSON.parse(details), formats: JSON.parse(formats) })
      } catch { finish(null) }
    })
  })
}

const infoCache = new Map()
const infoInFlight = new Map()
const waitingForProbe = []
let activeProbes = 0
const emptyInfo = {title:'', thumbnail:'', formats:[]}
async function getLinkInfo(url, quality, sender) {
  if (!isSupportedUrl(url)) return emptyInfo
  const key = JSON.stringify([url, quality])
  const cached = infoCache.get(key)
  if (cached?.expires > Date.now()) return cached.info
  const current = infoInFlight.get(key)
  if (current) {
    current.receivers.add(sender)
    return current.promise
  }
  // The UI accepts up to 200 cards. Keep two extractors running at once.
  if (infoInFlight.size >= 200) return emptyInfo
  const receivers = new Set([sender])
  function publish(data) {
    for (const target of receivers) {
      if (!target.isDestroyed()) target.send('link-preview', {url, ...data})
    }
  }
  const promise = (async () => {
    if (activeProbes >= 2) await new Promise(resolve => waitingForProbe.push(resolve))
    else activeProbes++
    try {
      const covers = new Map()
      function cover(address) {
        if (!address) return Promise.resolve('')
        if (!covers.has(address)) covers.set(address, getThumbnail(address))
        return covers.get(address)
      }
      // A public title and cover can arrive while yt-dlp is inspecting streams.
      let finished = false
      const embed = publicEmbed(url).then(data => {
        if (data && !finished) {
          if (data.title) publish({title:data.title})
          cover(data.thumbnail).then(thumbnail => {
            if (thumbnail && !finished) publish({thumbnail})
          })
        }
        return data
      })
      const metadata = await probeLink(url)
      const formats = availableFormats(metadata?.formats, quality)
      const titleFromProbe = cleanTitle(metadata?.title)
      publish({title:titleFromProbe, formats})
      const fallback = titleFromProbe && metadata?.thumbnail ? null : await embed
      const title = titleFromProbe || fallback?.title || ''
      const thumbnail = await cover(metadata?.thumbnail || fallback?.thumbnail)
      const info = {title, thumbnail, formats}
      finished = true
      if (infoCache.size >= 32) infoCache.delete(infoCache.keys().next().value)
      infoCache.set(key, {info, expires: Date.now() + (metadata ? 300000 : 15000)})
      return info
    } catch {
      return emptyInfo
    } finally {
      infoInFlight.delete(key)
      const next = waitingForProbe.shift()
      if (next) next()
      else activeProbes--
    }
  })()
  infoInFlight.set(key, {promise, receivers})
  return promise
}
ipcMain.handle('get-link-info', (event, url) => getLinkInfo(url, normalizeOptions(settings).quality, event.sender))

async function getMediaFile(directory, filename) {
  if (typeof filename !== 'string' || !path.isAbsolute(filename) || !mediaExtension.test(filename)) return null
  try {
    const [root, file] = await Promise.all([fs.promises.realpath(directory), fs.promises.realpath(filename)])
    const relative = path.relative(root, file)
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) ||
        path.isAbsolute(relative) || relative.includes(':') || !mediaExtension.test(file)) return null
    const stat = await fs.promises.stat(file)
    return stat.isFile() ? { root, file, bytes: stat.size, modified: stat.mtimeMs, changed: stat.ctimeMs } : null
  } catch {
    return null
  }
}

async function checkDownloadedMedia(item, media, audioOnly, fresh) {
  const args = ['-nostdin', '-v', 'error', '-xerror', '-err_detect', 'explode', '-abort_on', 'empty_output_stream',
    '-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,avi,flv,live_flv,ogg,mpegts,mpeg,mpegvideo,asf,mp3,aac,flac,wav,aiff,caf',
    '-i', media.file, '-map', audioOnly ? '0:a:0' : '0:V:0']
  // Decode one frame after a fresh transfer and the entire stream when reusing an existing file.
  if (fresh) args.push(audioOnly ? '-frames:a' : '-frames:v', '1')
  else if (!audioOnly) args.push('-map', '0:a:0?')
  args.push('-f', 'null', '-')
  const proc = spawn(FFMPEG, args, { windowsHide: true, stdio: 'ignore' })
  item.proc = proc
  try {
    return await new Promise((resolve, reject) => {
      proc.once('error', reject)
      proc.once('close', code => resolve(code === 0))
    })
  } finally {
    item.proc = null
  }
}

async function completedFile(owner, itemId) {
  const stored = completedByOwner.get(owner)?.get(itemId)
  if (!stored) return null
  const media = await getMediaFile(stored.root, stored.file)
  if (!media || media.file !== stored.file || media.root !== stored.root ||
      media.bytes !== stored.bytes || media.modified !== stored.modified || media.changed !== stored.changed) return null
  return media.file
}

ipcMain.handle('drag-download', async (event, itemId) => {
  const file = await completedFile(event.sender, itemId)
  if (!file) return false
  try {
    const icon = nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 32, height: 32 })
    event.sender.startDrag({ file, icon })
    return true
  } catch {
    return false
  }
})

ipcMain.handle('reveal-download', async (event, itemId) => {
  const file = await completedFile(event.sender, itemId)
  if (!file) return false
  try {
    shell.showItemInFolder(file)
    return true
  } catch {
    return false
  }
})

const titlePrefix = 'DOWNLOADASH_TITLE '
const filePrefix = 'DOWNLOADASH_FILE '
const streamsPrefix = 'DOWNLOADASH_STREAMS '
const progressPrefix = 'DOWNLOADASH_PROGRESS '

// A video and its audio track can arrive as separate downloads, each with its own 0–100%.
function transferPlan(formats) {
  const streams = new Map()
  if (!Array.isArray(formats)) return streams
  const sizeOf = format => Number(format.filesize || format.filesize_approx)
  const bySize = formats.every(format => sizeOf(format) > 0)
  for (const format of formats) {
    streams.set(String(format.format_id), { weight: bySize ? sizeOf(format) : 1, fraction: 0 })
  }
  return streams
}

function transferPercent(streams, id, update) {
  const total = update.total_bytes || update.total_bytes_estimate
  const fraction = update.status === 'finished' ? 1 :
    total > 0 ? update.downloaded_bytes / total : parseFloat(update._percent_str) / 100
  if (!Number.isFinite(fraction)) return null
  const value = Math.min(1, Math.max(0, fraction))
  if (!streams.size) return Math.round(100 * value)
  const current = streams.get(String(id))
  if (!current) return null
  current.fraction = Math.max(current.fraction, value)
  let completed = 0, weight = 0
  for (const stream of streams.values()) {
    weight += stream.weight
    completed += stream.weight * stream.fraction
  }
  return completed < weight ? Math.min(99, Math.round(100 * completed / weight)) : 100
}

// A pipe chunk can split both a UTF-8 character and a JSON record.
function readLines(stream, onLine) {
  const decoder = new StringDecoder('utf8')
  let remainder = ''
  stream.on('data', chunk => {
    const lines = (remainder + decoder.write(chunk)).split(/\r?\n/)
    remainder = lines.pop()
    for (const line of lines) onLine(line)
  })
  return () => {
    remainder += decoder.end()
    if (remainder) onLine(remainder)
  }
}

async function downloadOne(event, item, url, options) {
  let jar
  try { jar = await sessions.forUrl(url) }
  catch { sessionWarning = true }
  try {
    if (exitAfterQueue || item.cancelBeforeStart) return 'cancelled'
    return await downloadWithSession(event,item,url,options,jar)
  }
  finally {
    try { sessions.finish(jar) } catch { sessionWarning = true }
  }
}

async function nextCopyTemplate(owner, outputKey, directory) {
  const completed = completedByOwner.get(owner)
  if (!completed) return
  for (const media of completed.values()) {
    if (media.outputKey !== outputKey) continue
    const stem = path.parse(media.file).name
    const prefix = stem + ' ('
    const foldedPrefix = prefix.toLowerCase()
    const used = new Set()
    for (const name of await fs.promises.readdir(directory)) {
      if (name.slice(0,prefix.length).toLowerCase() !== foldedPrefix) continue
      const match = /^(\d+)\)\./.exec(name.slice(prefix.length))
      if (match) used.add(Number(match[1]))
    }
    let number = 2
    while (used.has(number)) number++
    // The original filename is literal text within a yt-dlp output template.
    return stem.replaceAll('%', '%%') + ' (' + number + ').%(ext)s'
  }
}

async function downloadWithSession(event, item, url, options, jar) {
  const { downloadPath } = options
  if (!fs.existsSync(downloadPath)) fs.mkdirSync(downloadPath, { recursive: true })
  const env = { ...process.env }
  if (fs.existsSync(DENO)) env.DENO_EXECUTABLE = DENO

  const progress = text => event.reply('queue-progress', { index: item.index, text })
  let withCookies = !!jar
  let format = options.format
  if (!withCookies) progress('[info] No cookies — trying without auth...\n')

  while (true) {
    const outputKey = JSON.stringify([path.resolve(downloadPath).toLowerCase(), url,
      options.audioOnly ? options.audioFormat : format + '-' + options.quality])
    const outputTemplate = await nextCopyTemplate(item.owner, outputKey, downloadPath)
    if (exitAfterQueue || item.cancelBeforeStart) return 'cancelled'
    const args = [
      '--no-simulate', '--no-quiet', '--progress', '--encoding', 'utf-8',
      '--print', 'before_dl:' + titlePrefix + '%(title)j',
      '--print', 'before_dl:' + streamsPrefix + '%(requested_formats.:.{format_id,filesize,filesize_approx}|[])j',
      '--progress-template', 'download:' + progressPrefix + '[%(info.format_id)j,%(progress.{status,downloaded_bytes,total_bytes,total_bytes_estimate,_percent_str})j]',
      '--print', 'after_move:' + filePrefix + '%(.{title,filepath,__real_download})j',
      ...buildArgs(url, withCookies, { ...options, format }, {ffmpeg:FFMPEG, cookiesPath:jar, downloadPath, outputTemplate})
    ]
    const proc = spawn(YTDLP, args, { env, windowsHide: true })
    item.proc = proc
    let output = ''
    let finalPath = ''
    let reusedPath = ''
    let fresh = false
    let streams = new Map()
    let planReady = false
    function logLine(line) {
      if (line.startsWith(streamsPrefix)) {
        try { streams = transferPlan(JSON.parse(line.slice(streamsPrefix.length))) }
        catch { streams = new Map() }
        planReady = true
        return
      }
      if (line.startsWith(progressPrefix)) {
        if (!planReady) return
        try {
          const [id, update] = JSON.parse(line.slice(progressPrefix.length))
          const percent = transferPercent(streams, id, update)
          if (percent !== null) event.reply('queue-progress', { index: item.index, text: '', percent })
        } catch { /* A malformed progress update does not affect the media file. */ }
        return
      }
      const reused = /^\[download\] (.+) has already been downloaded$/.exec(line)
      if (reused) reusedPath = reused[1]
      output = (output + line + '\n').slice(-65536)
      progress(line + '\n')
    }
    function updateTitle(value) {
      const title = cleanTitle(value)
      if (title && item.title !== title) {
        item.title = title
        event.reply('queue-item-title', { index: item.index, title })
      }
    }
    const flushOut = readLines(proc.stdout, line => {
      try {
        if (line.startsWith(titlePrefix)) {
          updateTitle(JSON.parse(line.slice(titlePrefix.length)))
        } else if (line.startsWith(filePrefix)) {
          const metadata = JSON.parse(line.slice(filePrefix.length))
          updateTitle(metadata.title)
          finalPath = metadata.filepath
          fresh = metadata.__real_download === true
        } else {
          logLine(line)
        }
      } catch {
        // Incomplete or malformed metadata cannot identify an output file.
      }
    })
    const flushErr = readLines(proc.stderr, logLine)
    const code = await new Promise((resolve, reject) => {
      proc.once('error', reject)
      proc.once('close', resolve)
    })
    flushOut()
    flushErr()
    item.proc = null
    if (item.stopRequest) {
      const stopped = await item.stopRequest
      // If this attempt exited before taskkill found it, honour Stop before starting a fallback.
      if (stopped || code !== 0) return 'cancelled'
    }
    if (code === 0) {
      const media = await getMediaFile(downloadPath, finalPath)
      if (exitAfterQueue || item.cancelBeforeStart || item.stopRequest && await item.stopRequest) return 'cancelled'
      if (media) {
        const readable = media.bytes > 0 && await checkDownloadedMedia(item, media, options.audioOnly, fresh)
        if (exitAfterQueue || item.cancelBeforeStart || item.stopRequest && await item.stopRequest) return 'cancelled'
        if (readable) {
          item.media = { ...media, outputKey }
          return 'done'
        }
        item.unreadableFile = media.file
      }
      progress('[error] No readable media file was produced in the destination folder.\n')
      return 'error'
    }
    if (reusedPath && /ERROR: Postprocessing:/i.test(output)) {
      const media = await getMediaFile(downloadPath, reusedPath)
      if (media) item.unreadableFile = media.file
      return 'error'
    }
    if (isVimeoLoginError(url, output)) return 'vimeo-login-required'

    if (withCookies && /Sign in|bot|HTTP Error 403|cookies/.test(output)) {
      withCookies = false
      progress('[info] Auth error — retrying without cookies...\n')
      continue
    }
    if (!options.audioOnly && !options.explicitFormat && format !== 'auto' && /format is not available/i.test(output)) {
      format = 'auto'
      progress('[info] Preferred format unavailable. Using automatic format selection.\n')
      continue
    }
    return 'error'
  }
}

// Check the destination volume even when the download directory does not exist yet.
async function checkDiskSpace(downloadPath) {
  let directory = path.resolve(downloadPath)
  while (true) {
    try {
      const stats = await fs.promises.statfs(directory)
      return stats.bavail * stats.bsize / (1024 ** 3)
    } catch (error) {
      const parent = path.dirname(directory)
      if (error.code !== 'ENOENT' || parent === directory) return null
      directory = parent
    }
  }
}

// Принимаем массив URL, обрабатываем по очереди
ipcMain.on('download-queue', async (event, urls) => {
  if (isDownloading || refreshingCookies) {
    event.reply('queue-error', 'busy')
    return
  }

  if (!Array.isArray(urls) || !urls.length) {
    event.reply('queue-error', 'invalid_url')
    return
  }
  const items = urls.map(value => {
    const row = typeof value === 'string' ? {url:value} : value || {}
    const options = normalizeOptions(row, settings)
    return { ...options, url:row.url, explicitFormat:row.formatExplicit !== false && row.format === options.format }
  })
  const invalid = items.map(({url}, i) => typeof url === 'string' && isSupportedUrl(url) ? -1 : i).filter(i => i >= 0)
  if (invalid.length) {
    event.reply('queue-error', 'invalid_url', invalid)
    return
  }

  isDownloading = true
  try {
    const options = { ...settings }
    const freeGB = await checkDiskSpace(options.downloadPath)
    if (freeGB !== null && freeGB < 1) {
      event.reply('queue-error', 'low_disk:' + freeGB.toFixed(1))
      return
    }
    const summary = { done: 0, cancelled: 0, error: 0, audioOnly: !!options.audioOnly }
    event.reply('queue-started')
    let audioDone = 0
    for (const [index, row] of items.entries()) {
      if (exitAfterQueue) break
      const itemId = ++nextItemId
      const item = { itemId, index, owner: event.sender, proc: null, stopRequest: null }
      activeDownload = item
      event.reply('queue-item-start', { index, itemId })
      let result
      try {
        result = await downloadOne(event, item, row.url, { ...options, ...row })
        if (result === 'done' && row.audioOnly) audioDone++
      } catch (error) {
        event.reply('queue-progress', { index, text: '[error] ' + error.message + '\n' })
        result = 'error'
      }
      activeDownload = null
      summary[result === 'vimeo-login-required' ? 'error' : result]++
      if (item.media) {
        let completed = completedByOwner.get(event.sender)
        if (!completed) completedByOwner.set(event.sender, completed = new Map())
        completed.set(itemId, item.media)
      }
      let historySaved = true
      if (result !== 'cancelled') {
        const name = item.title || (item.media ? path.basename(item.media.file) : new URL(row.url).hostname)
        try { history().add(name, result === 'done', item.media?.bytes) }
        catch { historySaved = false }
      }
      event.reply('queue-item-done', {
        index, result, itemId, historySaved, title: item.title || '', bytes: item.media?.bytes ?? null, canOpen: !!item.media,
        ...(item.unreadableFile && { unreadableFile: item.unreadableFile }),
        extension: item.media ? path.extname(item.media.file).slice(1).toLowerCase() : ''
      })
    }
    if (urls.some(value => typeof value !== 'string')) summary.audioDone = audioDone
    event.reply('queue-finished', summary)
  } finally {
    activeDownload = null
    isDownloading = false
    const exit = exitAfterQueue
    exitAfterQueue = null
    if (exit) exit()
  }
})

// taskkill /T also stops the FFmpeg process that belongs to this yt-dlp attempt.
async function stopDownload(item) {
  if (item.stopRequest) return item.stopRequest
  const proc = item.proc
  item.stopRequest = new Promise((resolve, reject) => {
    const killer = spawn('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    killer.once('error', reject)
    killer.once('close', code => resolve(code === 0))
  }).catch(() => false)
  const stopped = await item.stopRequest
  if (!stopped) item.stopRequest = null
  return stopped
}

ipcMain.on('cancel-download', async (event, itemId) => {
  const item = activeDownload
  if (!item || item.itemId !== itemId || item.owner !== event.sender || item.stopRequest) return
  if (!item.proc?.pid) { item.cancelBeforeStart = true; return }
  const proc = item.proc
  if (!await stopDownload(item) && activeDownload === item && item.proc === proc)
    event.reply('queue-cancel-failed', { itemId })
})
