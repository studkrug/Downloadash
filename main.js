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
const COOKIES = path.join(app.getPath('userData'), 'youtube-cookies.txt')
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
  mainWindow.loadFile(path.join(app.getAppPath(), 'index.html'))
  mainWindow.setMenu(null)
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

app.whenReady().then(() => {
  try {
    const upd = spawn(YTDLP, ['--ignore-config', '-U'], { detached: true, windowsHide: true, stdio: 'ignore' })
    upd.once('error', () => {})
    upd.unref()
  } catch (e) {}

  createWindow()

  if (!IS_DEV && fs.existsSync(path.join(RESOURCES, 'app-update.yml'))) {
    autoUpdater.checkForUpdatesAndNotify().catch(err => console.warn('Update check failed:', err.message))
    autoUpdater.on('update-available', () => {
      mainWindow && mainWindow.webContents.send('update-available')
    })
    autoUpdater.on('update-downloaded', () => {
      mainWindow && mainWindow.webContents.send('update-downloaded')
    })
  }
})

ipcMain.on('install-update', () => {
  mainWindow._isUpdating = true
  autoUpdater.quitAndInstall()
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

ipcMain.handle('get-browser', () => settings.browser || 'auto')

ipcMain.on('set-browser', (event, browser) => {
  settings.browser = browser
  saveSettings(settings)
})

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

const BROWSER_PATHS = [
  { name: 'opera', paths: [
    path.join('C:\\Users', os.userInfo().username, 'AppData\\Local\\Programs\\Opera\\opera.exe'),
    'C:\\Program Files\\Opera\\opera.exe'
  ]},
  { name: 'chrome', paths: [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
  ]},
  { name: 'firefox', paths: [
    'C:\\Program Files\\Mozilla Firefox\\firefox.exe',
    'C:\\Program Files (x86)\\Mozilla Firefox\\firefox.exe'
  ]},
  { name: 'edge', paths: [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ]}
]

function detectBrowser() {
  if (settings.browser && settings.browser !== 'auto') return settings.browser
  for (const b of BROWSER_PATHS) {
    for (const p of b.paths) {
      if (fs.existsSync(p)) return b.name
    }
  }
  return null
}

// ─── Куки ─────────────────────────────────────────────────────────────────────

let refreshingCookies = false
ipcMain.on('update-cookies', (event) => {
  if (refreshingCookies) return
  if (isDownloading) {
    event.reply('cookies-result', { success: false, message: 'busy' })
    return
  }
  const browser = detectBrowser()
  if (!browser) {
    event.reply('cookies-result', { success: false, message: 'no_browser' })
    return
  }

  refreshingCookies = true
  event.reply('cookies-result', { success: null, message: 'found:' + browser })

  const pendingFile = COOKIES + '.' + require('node:crypto').randomUUID() + '.tmp'
  const proc = spawn(YTDLP, [
    '--cookies-from-browser', browser,
    '--cookies', pendingFile,
    '--extractor-args', 'youtube:player_client=tv,web',
    '--skip-download',
    'https://www.youtube.com/shorts/7DUMqVHlcec'
  ])

  // Node emits 'close' even when it could not start the executable.
  proc.once('error', () => {})
  proc.once('close', () => {
    let ok = false
    try {
      // yt-dlp can leave a header-only file if the browser session was unavailable.
      const entries = fs.readFileSync(pendingFile, 'utf8')
      if (/^(?:#HttpOnly_)?[^\s#]+\t(?:TRUE|FALSE)\t[^\t\r\n]+\t(?:TRUE|FALSE)\t\d+\t[^\t\r\n]+\t/m.test(entries)) {
        fs.renameSync(pendingFile, COOKIES)
        ok = true
      }
    } catch (e) {
      // Keep the previous working session on read or write failure.
    } finally {
      try { fs.rmSync(pendingFile, { force: true }) } catch (e) {}
      refreshingCookies = false
    }
    if (ok) {
      try {
        const rm = spawn(YTDLP, ['--rm-cache-dir'], { detached: true, stdio: 'ignore' })
        rm.once('error', () => {})
        rm.unref()
      } catch (e) {}
      for (const logName of ['error.log', 'last-download.log']) {
        try {
          const lp = path.join(app.getPath('userData'), logName)
          if (fs.existsSync(lp)) fs.unlinkSync(lp)
        } catch (e) {}
      }

    }
    event.reply('cookies-result', {
      success: ok,
      message: ok ? 'ok:' + browser : 'fail:' + browser
    })
  })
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
    '--print', '%(.{title,thumbnail})j', '--print', '%(formats.:.{vcodec,acodec,ext,height,has_drm})j', '--', url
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
    return stat.isFile() && stat.size > 0 ? { root, file, bytes: stat.size } : null
  } catch {
    return null
  }
}

async function completedFile(owner, itemId) {
  const stored = completedByOwner.get(owner)?.get(itemId)
  if (!stored) return null
  const media = await getMediaFile(stored.root, stored.file)
  if (!media || media.file !== stored.file || media.root !== stored.root) return null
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

function hasCookies() {
  return fs.existsSync(COOKIES) && fs.statSync(COOKIES).size > 0
}

// Контекст с путями для построения аргументов yt-dlp (см. download-args.js)
function dlpCtx(downloadPath) {
  return { ffmpeg: FFMPEG, cookiesPath: COOKIES, downloadPath }
}

async function downloadOne(event, item, url, options) {
  const { downloadPath } = options
  if (!fs.existsSync(downloadPath)) fs.mkdirSync(downloadPath, { recursive: true })
  const env = { ...process.env }
  if (fs.existsSync(DENO)) env.DENO_EXECUTABLE = DENO

  const progress = text => event.reply('queue-progress', { index: item.index, text })
  let withCookies = hasCookies()
  let format = options.format
  if (!withCookies) progress('[info] No cookies — trying without auth...\n')

  while (true) {
    const args = [
      '--no-simulate', '--no-quiet', '--progress', '--encoding', 'utf-8',
      '--print', 'before_dl:' + titlePrefix + '%(title)j',
      '--print', 'before_dl:' + streamsPrefix + '%(requested_formats.:.{format_id,filesize,filesize_approx}|[])j',
      '--progress-template', 'download:' + progressPrefix + '[%(info.format_id)j,%(progress.{status,downloaded_bytes,total_bytes,total_bytes_estimate,_percent_str})j]',
      '--print', 'after_move:' + filePrefix + '%(.{title,filepath})j',
      ...buildArgs(url, withCookies, { ...options, format }, dlpCtx(downloadPath))
    ]
    const proc = spawn(YTDLP, args, { env, windowsHide: true })
    item.proc = proc
    let output = ''
    let finalPath = ''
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
      item.media = await getMediaFile(downloadPath, finalPath)
      if (item.media) return 'done'
      progress('[error] The downloader did not produce a nonempty media file in the destination folder.\n')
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
        extension: item.media ? path.extname(item.media.file).slice(1).toLowerCase() : ''
      })
    }
    if (urls.some(value => typeof value !== 'string')) summary.audioDone = audioDone
    event.reply('queue-finished', summary)
  } finally {
    activeDownload = null
    isDownloading = false
  }
})

// taskkill /T also stops the FFmpeg process that belongs to this yt-dlp attempt.
ipcMain.on('cancel-download', async (event, itemId) => {
  const item = activeDownload
  if (!item || item.itemId !== itemId || item.owner !== event.sender || !item.proc?.pid || item.stopRequest) return
  const proc = item.proc
  item.stopRequest = new Promise((resolve, reject) => {
    const killer = spawn('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    killer.once('error', reject)
    killer.once('close', code => resolve(code === 0))
  }).catch(() => false)
  if (!await item.stopRequest) {
    item.stopRequest = null
    if (activeDownload === item && item.proc === proc) event.reply('queue-cancel-failed', { itemId })
  }
})
