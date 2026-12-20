const { app, BrowserWindow, ipcMain, shell, dialog, nativeImage, screen } = require('electron')
const { autoUpdater } = require('electron-updater')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')
const os = require('os')
const { StringDecoder } = require('node:string_decoder')
const {fileDigest} = require('./file-identity.cjs')
const { isSupportedUrl, isYouTubeUrl, normalizeOptions, availableFormats, videoResolutions, variantName, buildArgs } = require('./download-args')
const {isTikTokUrl, resolveTikTokUrl, classifyTikTokFailure, classifyPublicDownloadFailure, isRetryableDownloadFailure} = require('./tiktok.cjs')

const IS_DEV = !app.isPackaged
const RESOURCES = process.resourcesPath || __dirname

const IS_MAC = process.platform === 'darwin'
const binDir = IS_DEV && IS_MAC ? path.join(__dirname, 'bin', 'mac-arm64') : path.join(IS_DEV ? __dirname : RESOURCES, 'bin')
const YTDLP = path.join(binDir, IS_MAC ? 'yt-dlp' : 'yt-dlp.exe')
const FFMPEG = path.join(binDir, IS_MAC ? 'ffmpeg' : 'ffmpeg.exe')
const DENO = path.join(binDir, process.platform === 'win32' ? 'deno.exe' : 'deno')
const AUDIO_MOVE = path.join(IS_DEV ? __dirname : RESOURCES, 'scripts', 'publish-audio.mjs')
const TIKTOK_PLUGINS = path.join(IS_DEV ? __dirname : RESOURCES, 'plugins')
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
const pageImages = require('./page-images.cjs').registerPageImages(
  ipcMain, () => mainWindow?.webContents, () => settings.downloadPath, (name, bytes, file, digest) => history().add(name,true,bytes,file,'image',digest),
  require('./reveal-image-batch.cjs').revealImageBatch, FFMPEG
)
const converter = require('./converter-ipc.cjs').registerConverter({
  ipcMain, window:()=>mainWindow, dialog, shell, history, downloadDir:()=>settings.downloadPath,
  completedFile:async (owner,id)=>{
    const file=await completedFile(owner,id,IS_MAC)
    return file && {file,name:path.basename(file),digest:completedByOwner.get(owner)?.get(id)?.digest}
  }, pageImages, ffmpeg:FFMPEG, ffprobe:path.join(binDir,IS_MAC?'ffprobe':'ffprobe.exe')
})
const sound=require('./sound/ipc.cjs').registerSound({
  ipcMain,window:()=>mainWindow,dialog,app,shell,converter,bin:binDir,ffmpeg:FFMPEG,
  ffprobe:path.join(binDir,IS_MAC?'ffprobe':'ffprobe.exe'),downloadDir:()=>settings.downloadPath
})
let exitPromptOpen = false
let exitAfterQueue = null
let updateStatus = 'idle'
let macDownloadURL = null
let macCheckPending = false

// A scan has its own hidden browser window. A second launch should focus the app.
exports.focusMainWindow = () => {
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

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
  const win = mainWindow
  const owner = win.webContents
  let waitingToClose = false
  owner.once('destroyed', () => { cancelLinkPreviews(owner); cancelYouTubeSearch() })
  owner.on('render-process-gone', () => { cancelLinkPreviews(owner); cancelYouTubeSearch(); pageImages.dispose(); converter.dispose();sound.dispose() })
  mainWindow.on('close', event => {
    if (isDownloading || converter.busy() || sound.busy() || sound.hasResults()) {
      event.preventDefault()
      confirmQueueExit(() => win.close())
      return
    }
    closingPreviewOwners.add(owner)
    cancelLinkPreviews(owner)
    cancelYouTubeSearch()
    const pending = [...stoppingPreviews,...searchJobs]
    if(sound.hasCache())pending.push(sound.dispose())
    const imageSave = pageImages.stopSaving()
    if (imageSave) pending.push(imageSave)
    if (pending.length) {
      event.preventDefault()
      if (!waitingToClose) {
        waitingToClose = true
        Promise.allSettled(pending).then(() => { waitingToClose=false; if (!win.isDestroyed()) win.close() })
      }
    }
  })
  mainWindow.on('closed', () => { pageImages.dispose(); converter.dispose(); sound.dispose();mainWindow = null })
  mainWindow.loadFile(path.join(app.getAppPath(), 'index.html'))
  if (!IS_MAC) mainWindow.setMenu(null)
}

async function confirmQueueExit(exit) {
  if (exitPromptOpen || exitAfterQueue) return
  const withAudio=sound.busy()||sound.hasResults()
  if (!isDownloading && !converter.busy() && !withAudio) return exit()
  exitPromptOpen = true
  try {
    const english = settings.lang === 'en'
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: 'warning', title: 'Downloadash',
      message: withAudio?(english?'Close Downloadash?':'Закрыть Downloadash?'):converter.busy() ? (english ? 'Stop active tasks and exit?' : 'Остановить текущие задачи и выйти?') : english ? 'Stop downloading and exit?' : 'Остановить загрузку и выйти?',
      detail: withAudio?(english?'Active tasks will stop. Unsaved tracks will be removed.':'Активные задачи остановятся. Несохранённые дорожки будут удалены.'):converter.busy() ? (english ? 'Unfinished conversions will be cancelled.' : 'Незавершённые конвертации будут отменены.') : english ? 'The current download will stop. Remaining items will be removed from the queue.'
        : 'Текущая загрузка остановится. Оставшиеся ссылки будут удалены из очереди.',
      buttons: withAudio?(english?['Back','Close']:['Назад','Закрыть']):converter.busy() ? (english ? ['Continue','Stop and exit'] : ['Продолжить','Остановить и выйти']) : english ? ['Continue downloading', 'Stop and exit'] : ['Продолжить загрузку', 'Остановить и выйти'],
      defaultId: 0, cancelId: 0, noLink: true
    })
    if (response !== 1) return
    if(withAudio)await sound.dispose()
    await converter.stop()
    if (!isDownloading) return exit()
    exitAfterQueue = exit
    retryWait?.wake()
    const item = activeDownload
    item?.resolveController?.abort()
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
  // The macOS signature covers the bundled downloader. Update it with the app.
  if (!IS_MAC) {
    try {
      const upd = spawn(YTDLP, ['--ignore-config', '-U'], { detached: true, windowsHide: true, stdio: 'ignore' })
      upd.once('error', () => {})
      upd.unref()
    } catch (e) {}
  }

  createWindow()

  if (!IS_DEV && IS_MAC) {
    checkUpdate()
    setInterval(checkUpdate, 12 * 60 * 60 * 1000).unref()
  } else if (!IS_DEV && fs.existsSync(path.join(RESOURCES, 'app-update.yml'))) {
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
  if(IS_MAC) {
    if(macCheckPending||IS_DEV)return
    macCheckPending=true
    try {
      macDownloadURL=await require('./mac-update.cjs').checkMacUpdate(app.getVersion())
      publishUpdateStatus(macDownloadURL?'mac-ready':'idle')
    } catch {
      // Avoid covering the offline editor with an error on every launch.
      publishUpdateStatus(macDownloadURL?'mac-ready':'idle')
    } finally {macCheckPending=false}
    return
  }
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
ipcMain.on('install-update', event => {
  if(IS_MAC) {
    if(macDownloadURL&&updateStatus==='mac-ready'&&mainWindow&&event.sender===mainWindow.webContents&&event.senderFrame===event.sender.mainFrame){
      shell.openExternal(macDownloadURL).catch(()=>publishUpdateStatus('failed'))
    }
    return
  }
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

ipcMain.handle('open-folder', async () => {
  try { return (await shell.openPath(settings.downloadPath)) === '' }
  catch { return false }
})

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

let tourInstallation
function currentTourInstallation() {
  if (tourInstallation) return tourInstallation
  let stamp = 'unpacked'
  if (!IS_DEV) {
    try {
      if (IS_MAC) {
        const bundle = fs.statSync(path.resolve(RESOURCES, '../..'), {bigint:true})
        stamp = [bundle.dev,bundle.ino,bundle.birthtimeNs].join('-')
      } else {
        const id = fs.readFileSync(path.join(RESOURCES,'install-id'),'utf8').trim()
        if (/^\{[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\}$/i.test(id)) stamp = id
      }
    } catch { /* A build opened without the installer has no installation ID. */ }
  }
  tourInstallation = app.getVersion() + '/' + stamp
  return tourInstallation
}
ipcMain.handle('get-onboarding-done', () => settings.tourSeenFor === currentTourInstallation())
ipcMain.handle('set-onboarding-done', () => {
  const install = currentTourInstallation()
  if (settings.tourSeenFor === install) return
  saveSettings({...settings,tourSeenFor:install})
  settings.tourSeenFor = install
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
  if (!['youtube','instagram'].includes(site) || !['import','remove'].includes(action)) return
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
const RETRY_DELAY_MS = 5000
const pendingRetries = new Map()
let retryWait = null
const completedByOwner = new WeakMap()
const mediaExtension = /\.(?:mp4|m4v|mov|mkv|webm|avi|flv|3gp|3g2|ogv|ts|mts|m2ts|mpeg|mpg|wmv|mp3|m4a|aac|opus|ogg|oga|flac|wav|alac|aiff|wma)$/i

function cleanTitle(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 1000) : ''
}

// Lightweight title lookup for older renderers and the anonymous metadata fallback.
let activeTitleRequests = 0
const pendingTitleRequests = []
function waitForSlot(queue, signal) {
  return new Promise(resolve => {
    const acquire = () => {
      signal?.removeEventListener('abort', cancel)
      resolve(true)
    }
    const cancel = () => {
      queue.splice(queue.indexOf(acquire), 1)
      resolve(false)
    }
    queue.push(acquire)
    signal?.addEventListener('abort', cancel, {once:true})
  })
}
function previewDeadline(signal, ms) {
  const deadline = AbortSignal.timeout(ms)
  return signal ? AbortSignal.any([signal, deadline]) : deadline
}
async function publicEmbed(url, signal) {
  if (signal?.aborted || !isYouTubeUrl(url)) return null
  if (activeTitleRequests >= 3) {
    if (pendingTitleRequests.length >= 12) return null
    if (!await waitForSlot(pendingTitleRequests, signal)) return null
  } else {
    activeTitleRequests++
  }
  try {
    const request = new URL('https://www.youtube.com/oembed')
    request.searchParams.set('url', url)
    request.searchParams.set('format', 'json')
    const response = await fetch(request, {
      signal: previewDeadline(signal, 4500), redirect: 'error', credentials: 'omit'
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

const thumbnailHosts = /(?:^|\.)(?:ytimg\.com|cdninstagram\.com|fbcdn\.net|pinimg\.com|userapi\.com|vkuserphoto\.ru|vkvideo\.ru|mycdn\.me)$/i
const thumbnailLimit = 512 * 1024
async function getThumbnail(rawUrl, signal) {
  if (signal.aborted || !rawUrl || rawUrl.length > 8192) return ''
  try {
    const url = new URL(rawUrl)
    if (url.protocol !== 'https:' || url.port || url.username || url.password || !thumbnailHosts.test(url.hostname)) return ''
    const response = await fetch(url, {
      signal: previewDeadline(signal, 3500), redirect: 'error', credentials: 'omit'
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

async function probeLink(url, signal) {
  // Projection avoids passing signed stream URLs, headers or full manifests to the renderer.
  const tiktok = isTikTokUrl(url)
  if (tiktok) {
    const resolved = await resolveTikTokUrl(url, fetch, previewDeadline(signal,10000))
    if (!resolved.url || signal.aborted) return null
    url = resolved.url
  }
  const args = [
    '--ignore-config', '--simulate', '--no-playlist', '--playlist-items', '1', '--no-cache-dir',
    '--socket-timeout', '6', '--retries', '0', '--extractor-retries', '0', '--encoding', 'utf-8',
    ...(tiktok ? ['--no-plugin-dirs','--plugin-dirs',TIKTOK_PLUGINS,'--use-extractors','DownloadashTikTok','-f','downloadash-save'] : []),
    '--print', '%(.{title,thumbnail})j', '--print', '%(formats.:.{vcodec,acodec,ext,width,height,has_drm})j', '--', url
  ]
  const output = await readYtdlpOutput(args, signal, 18000)
  if (!output) return null
  try {
    const [details, formats] = output.trim().split(/\r?\n/)
    return { ...JSON.parse(details), formats: JSON.parse(formats) }
  } catch { return null }
}

function spawnDownloader(args, options) {
  if (IS_MAC) args = ['--js-runtimes', 'deno:' + DENO, ...args]
  return spawn(YTDLP, args, { ...options, detached: IS_MAC, windowsHide: true })
}

function stopMacGroup(proc) {
  if (!Number.isInteger(proc.pid) || proc.pid <= 0 || proc.exitCode != null || proc.signalCode != null) return false
  try {
    process.kill(-proc.pid, 'SIGTERM')
  } catch { return false }
  // Give the one-file downloader time to clean up its extracted runtime.
  const escalation = setTimeout(() => {
    if (proc.exitCode != null || proc.signalCode != null) return
    try { process.kill(-proc.pid, 'SIGKILL') } catch { /* Already exited. */ }
  }, 2000)
  proc.once('close', () => clearTimeout(escalation))
  return true
}

function readYtdlpOutput(args, signal, timeout) {
  if (signal.aborted) return Promise.resolve(null)
  return new Promise(resolve => {
    const proc = spawnDownloader(args, { stdio: ['ignore','pipe','ignore'] })
    const chunks = []
    let size = 0
    let stopped = false
    let closed = false
    let treeStop
    function stop() {
      if (stopped || closed) return
      stopped = true
      if (!proc.pid || proc.exitCode != null || proc.signalCode != null) return
      if (process.platform === 'win32') {
        // The single-file Windows yt-dlp executable starts a child process.
        treeStop = new Promise(done => {
          const killer = spawn('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio:'ignore' })
          killer.once('error', () => {})
          killer.once('close', code => {
            if (code !== 0 && !closed && proc.exitCode == null && proc.signalCode == null) proc.kill()
            done()
          })
        })
      } else if (IS_MAC) {
        if (!stopMacGroup(proc)) proc.kill()
      } else proc.kill()
    }
    const deadline = setTimeout(stop, timeout)
    signal.addEventListener('abort', stop, {once:true})
    proc.once('error', () => { stopped = true })
    proc.stdout.on('data', chunk => {
      if (stopped) return
      const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      size += data.length
      if (size > 256 * 1024) return stop()
      chunks.push(data)
    })
    proc.once('close', async code => {
      closed = true
      clearTimeout(deadline)
      signal.removeEventListener('abort', stop)
      if (treeStop) await treeStop
      if (stopped || code !== 0) return resolve(null)
      resolve(Buffer.concat(chunks).toString('utf8'))
    })
  })
}

let activeSearch
const searchJobs = new Set()
const firstPages = new Map()
const {readSearchPage,firstSearchPage} = require('./youtube-results.cjs')
function cancelYouTubeSearch() {
  activeSearch?.controller.abort()
}
ipcMain.on('cancel-youtube-search', event => {
  if (event.sender === mainWindow?.webContents) cancelYouTubeSearch()
})
ipcMain.handle('youtube-search', async (event, text, offset) => {
  const error = {error:'search-error'}
  const switchSource = offset === 'extractor'
  if (switchSource) offset = 0
  if (event.sender !== mainWindow?.webContents || closingPreviewOwners.has(event.sender) ||
      typeof text !== 'string' || !text.trim() || text.length > 1000 ||
      !Number.isSafeInteger(offset) || offset < 0 || offset > Number.MAX_SAFE_INTEGER - 41) return error
  cancelYouTubeSearch()
  const query = text.trim()
  const key = query.toLowerCase()
  const cached = firstPages.get(key)
  const firstPage = offset === 0 && !switchSource
  if (firstPage && cached && cached.until > Date.now()) return cached.page
  const controller = new AbortController()
  const extract = signal => searchWithExtractor(query,offset,signal,switchSource ? 40 : 20)
  const done = firstPage ? firstSearchPage(controller.signal,
    signal => readSearchPage(query,signal,fetch),extract) : extract(controller.signal)
  const job = {controller,done}
  activeSearch = job
  searchJobs.add(done)
  try {
    const page = await job.done
    if (controller.signal.aborted) return error
    if (firstPage && page.items?.length) {
      firstPages.delete(key)
      if (firstPages.size >= 24) firstPages.delete(firstPages.keys().next().value)
      firstPages.set(key,{until:Date.now()+120000,page})
    }
    return page
  } catch { return error }
  finally {
    searchJobs.delete(done)
    if (activeSearch === job) activeSearch = null
  }
})

async function searchWithExtractor(query,offset,signal,count) {
  const args = ['--ignore-config','--flat-playlist','--simulate','--no-cache-dir','--encoding','utf-8',
    '--socket-timeout','10','--retries','0','--extractor-retries','0','--playlist-start',String(offset + 1),
    '--print','%(.{id,title,channel,uploader,duration,live_status})j','--','ytsearch'+(offset + count + 1)+':'+query]
  const output = await readYtdlpOutput(args,signal,35000)
  if (output === null || signal.aborted) return {error:'search-error'}
  const entries = output.trim() ? output.trim().split(/\r?\n/).map(line => JSON.parse(line)) : []
  const items = entries.slice(0,count).filter(entry => typeof entry.id === 'string' && /^[\w-]{11}$/.test(entry.id)).map(entry => ({
    id:entry.id, title:cleanTitle(entry.title) || entry.id, channel:cleanTitle(entry.channel || entry.uploader),
    duration:Number.isFinite(entry.duration) && entry.duration >= 0 ? Math.floor(entry.duration) : null,
    live:entry.live_status === 'is_live'
  }))
  return {items,next:entries.length > count ? offset + count : null}
}

const infoCache = new Map()
const infoInFlight = new Map()
const closingPreviewOwners = new WeakSet()
const stoppingPreviews = new Set()
const waitingForProbe = []
let activeProbes = 0
const emptyInfo = {title:'', thumbnail:'', formats:[]}
function onlySilentFormats(formats) {
  if (!Array.isArray(formats)) return false
  const media = formats.filter(f => f?.ext !== 'mhtml')
  return media.length > 0 && media.every(f =>
    !f?.has_drm && f?.vcodec && f.vcodec !== 'none' && f.acodec === 'none')
}
function cancelLinkPreviews(sender, cardId) {
  for (const [key, job] of infoInFlight) {
    const cards = job.receivers.get(sender)
    if (!cards) continue
    if (cardId !== undefined) cards.delete(cardId)
    if (cardId === undefined || !cards.size) job.receivers.delete(sender)
    if (job.receivers.size) continue
    infoInFlight.delete(key)
    stoppingPreviews.add(job.promise)
    job.promise.finally(() => stoppingPreviews.delete(job.promise))
    job.controller.abort()
  }
}
async function getLinkInfo(url, quality, sender, cardId) {
  if (closingPreviewOwners.has(sender) || sender.isDestroyed() || !isSupportedUrl(url)) return emptyInfo
  const key = JSON.stringify([url, quality])
  const cached = infoCache.get(key)
  if (cached?.expires > Date.now()) return cached.info
  const current = infoInFlight.get(key)
  if (current) {
    if (!current.receivers.has(sender)) current.receivers.set(sender,new Set())
    current.receivers.get(sender).add(cardId)
    return current.promise
  }
  // The UI accepts up to 200 cards. Keep two extractors running at once.
  if (infoInFlight.size >= 200) return emptyInfo
  const receivers = new Map([[sender,new Set([cardId])]])
  const controller = new AbortController()
  const {signal} = controller
  function publish(data) {
    for (const [target, cards] of receivers) {
      if (!target.isDestroyed()) target.send('link-preview', {url, cardIds:[...cards], ...data})
    }
  }
  const promise = (async () => {
    if (activeProbes >= 2) {
      if (!await waitForSlot(waitingForProbe, signal)) return emptyInfo
    } else activeProbes++
    try {
      if (signal.aborted) return emptyInfo
      const covers = new Map()
      function cover(address) {
        if (!address) return Promise.resolve('')
        if (!covers.has(address)) covers.set(address, getThumbnail(address, signal))
        return covers.get(address)
      }
      // A public title and cover can arrive while yt-dlp is inspecting streams.
      const embed = publicEmbed(url, signal).then(data => {
        if (data && !signal.aborted) {
          if (data.title) publish({title:data.title})
          cover(data.thumbnail).then(thumbnail => {
            if (thumbnail && !signal.aborted) publish({thumbnail})
          })
        }
        return data
      })
      const metadata = await probeLink(url, signal)
      if (signal.aborted) return emptyInfo
      const formats = availableFormats(metadata?.formats, quality)
      const levels = videoResolutions(metadata?.formats)
      const qualityInfo = levels.auto.length ? {levels} : {}
      const audioHint = onlySilentFormats(metadata?.formats) ? {hasAudio:false} : {}
      const titleFromProbe = cleanTitle(metadata?.title)
      publish({title:titleFromProbe, formats, ...audioHint, ...qualityInfo})
      const fallback = titleFromProbe && metadata?.thumbnail ? null : await embed
      const title = titleFromProbe || fallback?.title || ''
      const thumbnail = await cover(metadata?.thumbnail || fallback?.thumbnail)
      if (signal.aborted) return emptyInfo
      const info = {title, thumbnail, formats, ...audioHint, ...qualityInfo}
      if (infoCache.size >= 32) infoCache.delete(infoCache.keys().next().value)
      infoCache.set(key, {info, expires: Date.now() + (metadata ? 300000 : 15000)})
      return info
    } catch {
      return emptyInfo
    } finally {
      controller.abort()
      if (infoInFlight.get(key)?.controller === controller) infoInFlight.delete(key)
      const next = waitingForProbe.shift()
      if (next) next()
      else activeProbes--
    }
  })()
  infoInFlight.set(key, {promise, receivers, controller})
  return promise
}
ipcMain.handle('get-link-info', (event, url, cardId) => getLinkInfo(url, normalizeOptions(settings).quality, event.sender, cardId))
ipcMain.on('cancel-link-info', (event, cardId) => cancelLinkPreviews(event.sender, cardId))

async function getMediaFile(directory, filename) {
  if (typeof filename !== 'string' || !path.isAbsolute(filename) || !mediaExtension.test(filename)) return null
  try {
    const [root, file] = await Promise.all([fs.promises.realpath(directory), fs.promises.realpath(filename)])
    const relative = path.relative(root, file)
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) ||
        path.isAbsolute(relative) || relative.includes(':') || !mediaExtension.test(file)) return null
    const stat = await fs.promises.stat(file)
    return stat.isFile() ? { root, file, bytes: stat.size, modified: stat.mtimeMs, changed: stat.ctimeMs,
      dev:stat.dev, ino:stat.ino, created:stat.birthtimeMs } : null
  } catch {
    return null
  }
}

function expectedVideoDuration(metadata) {
  if (metadata.is_live || (metadata.live_status && metadata.live_status!=='not_live') ||
      metadata.section_start!=null || metadata.section_end!=null) return
  if (Number.isFinite(metadata.duration) && metadata.duration>0) return metadata.duration
}

async function checkDownloadedMedia(item, media, audioOnly, exactResolution, expectedSeconds) {
  const args = ['-nostdin', '-v', 'error', '-xerror', '-err_detect', 'explode', '-abort_on', 'empty_output_stream',
    '-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,avi,flv,live_flv,ogg,mpegts,mpeg,mpegvideo,asf,mp3,aac,flac,wav,aiff,caf',
    '-i', media.file, '-map', audioOnly ? '0:a:0' : '0:V:0']
  if (!audioOnly) args.push('-map', '0:a:0?')
  if (exactResolution) args.push('-c:v', 'wrapped_avframe', '-f', 'framecrc', '-')
  else {
    if(expectedSeconds) args.push('-progress','pipe:1','-nostats')
    args.push('-f', 'null', '-')
  }
  const readOutput=!!(exactResolution || expectedSeconds)
  const proc = spawn(FFMPEG, args, { detached: IS_MAC, windowsHide: true,
    stdio:['ignore',readOutput?'pipe':'ignore','pipe'] })
  item.proc = proc
  let actualResolution, endSeconds
  const timeBases=new Map()
  const flushOutput = readOutput && readLines(proc.stdout, line=>{
    if (!exactResolution) {
      const match=/^out_time_us=(\d+)$/.exec(line)
      if(match) endSeconds=Math.max(endSeconds||0,Number(match[1])/1e6)
      return
    }
    const dimensions=/^#dimensions 0:\s*(\d+)x(\d+)/.exec(line)
    if(dimensions) actualResolution=Math.min(Number(dimensions[1]),Number(dimensions[2]))
    if(!expectedSeconds) return
    // framecrc already reports decoded packets for the exact-resolution check.
    const base=/^#tb (\d+): (\d+)\/(\d+)/.exec(line)
    if(base) timeBases.set(base[1],Number(base[2])/Number(base[3]))
    const packet=/^(\d+),\s*-?\d+,\s*(-?\d+),\s*(\d+),/.exec(line)
    if(packet && timeBases.has(packet[1])) {
      endSeconds=Math.max(endSeconds||0,(Number(packet[2])+Number(packet[3]))*timeBases.get(packet[1]))
    }
  })
  // Some demuxers log a premature EOF at error level but still exit successfully.
  let decodeError = false, missingAudio = false
  const flush = readLines(proc.stderr, line => {
    if (line.trim()) decodeError = true
    if (audioOnly && /^Stream map .* matches no streams\./.test(line)) missingAudio = true
  })
  try {
    return await new Promise((resolve, reject) => {
      proc.once('error', reject)
      proc.once('close', code => {
        flush()
        if (flushOutput) flushOutput()
        if (code!==0 || decodeError) return resolve(missingAudio?'missing-audio':'unreadable')
        if(expectedSeconds) {
          if(!Number.isFinite(endSeconds)) return resolve('unreadable')
          // Allow rounded source durations, encoder delay and segment boundaries.
          const tolerance=Math.max(1.25,Math.min(5,expectedSeconds*0.01))
          if(expectedSeconds-endSeconds>tolerance) return resolve('incomplete')
        }
        resolve(exactResolution && actualResolution!==exactResolution?'wrong-resolution':'readable')
      })
    })
  } finally {
    item.proc = null
  }
}

function sameMedia(stored, current, revealInFinder = false) {
  if (!current || current.file !== stored.file || current.root !== stored.root || current.bytes !== stored.bytes ||
      current.modified !== stored.modified || current.dev !== stored.dev || current.ino !== stored.ino ||
      current.created !== stored.created) return false
  // Finder tags and other extended attributes change ctime on macOS.
  return current.changed === stored.changed || (revealInFinder && current.ino > 0 && current.created > 0)
}

async function completedFile(owner, itemId, revealInFinder = false) {
  const stored = completedByOwner.get(owner)?.get(itemId)
  if (!stored) return null
  const media = await getMediaFile(stored.root, stored.file)
  return sameMedia(stored, media, revealInFinder) ? media.file : null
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
  const file = await completedFile(event.sender, itemId, IS_MAC)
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
const audioSourcePrefix = 'DOWNLOADASH_AUDIO_SOURCE '
const existingAudioPrefix = 'DOWNLOADASH_EXISTING_AUDIO '
const audioFormatsPrefix = 'DOWNLOADASH_AUDIO_FORMATS '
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
  const tiktok = isTikTokUrl(url)
  if (tiktok) {
    item.resolveController = new AbortController()
    let resolved
    try {
      resolved = await resolveTikTokUrl(url, fetch,
        AbortSignal.any([item.resolveController.signal, AbortSignal.timeout(10000)]))
    } finally { item.resolveController = null }
    if (exitAfterQueue || item.cancelBeforeStart) return 'cancelled'
    if (resolved.reason) {
      item.reason = resolved.reason
      item.autoRetryEligible = resolved.reason === 'tt-network'
      return resolved.reason === 'tt-short' ? 'skipped' : 'error'
    }
    url = resolved.url
  }
  if (!fs.existsSync(downloadPath)) fs.mkdirSync(downloadPath, { recursive: true })
  if (!options.audioOnly && !options.exactResolution) return downloadMedia(event,item,url,options,jar,tiktok,downloadPath)

  // ExtractAudio may remove its input, even when yt-dlp reused a pre-existing file.
  const root = await fs.promises.realpath(downloadPath)
  const stage = await fs.promises.mkdtemp(path.join(root,options.audioOnly?'.downloadash-audio-':'.downloadash-video-'))
  try {
    return await downloadMedia(event,item,url,options,jar,tiktok,stage)
  } finally {
    try {
      if (await fs.promises.realpath(stage) === stage && path.dirname(stage) === root) {
        await fs.promises.rm(stage,{recursive:true,force:true,maxRetries:3})
      }
    } catch {
      event.reply('queue-progress', { index:item.index, text:'[warning] Could not clear temporary media files: '+stage+'\n' })
    }
  }
}

function moveAudioExclusively(source, destination, isCancelled) {
  const library = process.platform === 'win32'
    ? path.join(process.env.SystemRoot || 'C:\\Windows','System32','kernel32.dll')
    : '/usr/lib/libSystem.B.dylib'
  const proc = spawn(DENO,['run','--no-config','--no-lock','--no-npm','--no-remote','--no-prompt','--allow-ffi='+library,
    AUDIO_MOVE,library,path.toNamespacedPath(source),path.toNamespacedPath(destination)],{windowsHide:true,stdio:'pipe'})
  return new Promise((resolve,reject) => {
    let detail = '', pipeError, commitSent = false
    proc.stderr.on('data',chunk => { detail = (detail+chunk).slice(-2048) })
    proc.stdin.on('error',error => { pipeError = error })
    proc.once('error',error => isCancelled() && !commitSent ? resolve('cancelled') : reject(error))
    // The helper blocks until ready. Committing only hands an existing file
    // to the filesystem's no-replace rename; there is no payload transfer.
    proc.stdout.once('data',chunk => {
      commitSent = chunk[0] === 1 && !isCancelled()
      proc.stdin.end(commitSent ? Buffer.from([1]) : undefined)
    })
    proc.once('close',code => {
      if (!commitSent && isCancelled()) return resolve('cancelled')
      if (commitSent && code === 0) return resolve('moved')
      if (commitSent && code === 2) return resolve('existing')
      const error = new Error(detail.trim() || pipeError?.message || 'Could not publish audio file')
      error.code = /^(E[A-Z]+) /.exec(detail)?.[1]
      reject(error)
    })
  })
}

async function publishMediaFile(media, directory, isCancelled) {
  const destination = path.join(path.dirname(media.root),path.basename(media.file))
  let outcome = 'linked', handle
  try {
    try { await fs.promises.link(media.file,destination) }
    catch (error) {
      if (isCancelled()) return {cancelled:true}
      if (error.code === 'EEXIST') outcome = 'existing'
      else {
        // libuv maps Windows ERROR_INVALID_FUNCTION to EISDIR, including unsupported link operations.
        if (!['ENOTSUP','EOPNOTSUPP','ENOSYS','EPERM','EACCES','EXDEV','EINVAL','EISDIR'].includes(error.code)) throw error
        // On FAT the directory entry contributes to the file ID. Keep the
        // validated file open so its identity can be compared *after* renaming.
        handle = await fs.promises.open(media.file,'r')
        const before = await handle.stat()
        if (isCancelled()) return {cancelled:true}
        if (before.dev !== media.dev || before.ino !== media.ino || before.size !== media.bytes ||
            before.mtimeMs !== media.modified || before.ctimeMs !== media.changed) return {media:null}
        outcome = await moveAudioExclusively(media.file,destination,isCancelled)
      }
    }
    if (outcome === 'cancelled') return {cancelled:true}
    // Removing the staging hard link can update ctime. Read the fingerprint afterwards.
    if (outcome === 'linked') await fs.promises.unlink(media.file)
    const saved = await getMediaFile(directory,destination)
    if (!saved || path.relative(saved.file,destination)) return {media:null}
    const existing = outcome === 'existing'
    if (!existing) {
      const identity = handle ? await handle.stat() : media
      if (saved.bytes !== media.bytes || saved.modified !== media.modified ||
          saved.dev !== identity.dev || saved.ino !== identity.ino) return {media:null}
    }
    return {media:saved,existing}
  } finally { await handle?.close() }
}

async function downloadMedia(event, item, url, options, jar, tiktok, workingDirectory) {
  const { downloadPath } = options
  const env = { ...process.env }
  if (fs.existsSync(DENO)) env.DENO_EXECUTABLE = DENO
  if (options.audioOnly) env.DOWNLOADASH_AUDIO_DESTINATION = path.resolve(downloadPath)

  const progress = text => event.reply('queue-progress', { index: item.index, text })
  let withCookies = !!jar
  let format = options.format
  if (!withCookies) progress('[info] No cookies — trying without auth...\n')

  while (true) {
    const variant = variantName({...options,format},tiktok)
    const videoKey = tiktok ? new URL(url).pathname.split('/').at(-1) : url
    const outputKey = JSON.stringify([path.resolve(downloadPath).toLowerCase(), videoKey, variant])
    const outputTemplate = await nextCopyTemplate(item.owner, outputKey, downloadPath)
    if (exitAfterQueue || item.cancelBeforeStart) return 'cancelled'
    const args = [
      '--no-simulate', '--no-quiet', '--progress', '--encoding', 'utf-8',
      ...(tiktok ? [] : [
        '--print', 'before_dl:' + titlePrefix + '%(title)j',
        '--print', 'before_dl:' + streamsPrefix + '%(requested_formats.:.{format_id,filesize,filesize_approx}|[])j',
        '--progress-template', 'download:' + progressPrefix + '[%(info.format_id)j,%(progress.{status,downloaded_bytes,total_bytes,total_bytes_estimate,_percent_str})j]'
      ]),
      ...(options.audioOnly ? [
        '--print','pre_process:'+audioFormatsPrefix+'%(formats.:.{vcodec,acodec,ext,has_drm})j',
        '--print','post_process:'+audioSourcePrefix+'%(filepath)j'
      ] : []),
      '--print', 'after_move:' + filePrefix + '%(.{title,filepath,duration,is_live,live_status,section_start,section_end})j',
      ...buildArgs(url, withCookies, { ...options, format }, {ffmpeg:FFMPEG, cookiesPath:jar, downloadPath:workingDirectory,
        subtitlePath:options.exactResolution ? downloadPath : undefined, outputTemplate, pluginDir:TIKTOK_PLUGINS})
    ]
    const proc = spawnDownloader(args, { env })
    item.proc = proc
    let output = ''
    let finalPath = ''
    let expectedSeconds
    let audioSource = ''
    let existingAudio = ''
    let declaredSilent = false
    let reusedPath = ''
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
        } else if (options.audioOnly && line.startsWith(existingAudioPrefix)) {
          const {name,title} = JSON.parse(line.slice(existingAudioPrefix.length))
          if (typeof name === 'string' && name === path.basename(name) && !/[\\/:\x00-\x1f]/.test(name) &&
              path.extname(name).slice(1).toLowerCase() === options.audioFormat) {
            existingAudio = path.resolve(downloadPath,name)
            updateTitle(title)
          }
        } else if (line.startsWith(audioSourcePrefix)) {
          audioSource = JSON.parse(line.slice(audioSourcePrefix.length))
        } else if (line.startsWith(audioFormatsPrefix)) {
          declaredSilent = onlySilentFormats(JSON.parse(line.slice(audioFormatsPrefix.length)))
        } else if (line.startsWith(filePrefix)) {
          const metadata = JSON.parse(line.slice(filePrefix.length))
          updateTitle(metadata.title)
          finalPath = metadata.filepath
          if(!options.audioOnly) expectedSeconds=expectedVideoDuration(metadata)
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
    // A bundled before_dl postprocessor found the exact output name and stopped yt-dlp
    // before transfer (DownloadCancelled = 101). Validate the actual local media once.
    if (code === 101 && existingAudio && env.DOWNLOADASH_AUDIO_DESTINATION) {
      if (exitAfterQueue || item.cancelBeforeStart) return 'cancelled'
      const prior = await getMediaFile(downloadPath,existingAudio)
      if (!prior || path.relative(path.join(prior.root,path.basename(existingAudio)),prior.file) !== '') {
        // The user may have moved the file since the lookup. Allow one normal attempt.
        delete env.DOWNLOADASH_AUDIO_DESTINATION
        continue
      }
      event.reply('queue-progress',{index:item.index,text:'',phase:'verify'})
      const valid = prior.bytes > 0 && await checkDownloadedMedia(item,prior,true) === 'readable'
      if (exitAfterQueue || item.cancelBeforeStart || item.stopRequest && await item.stopRequest) return 'cancelled'
      const current = await getMediaFile(downloadPath,existingAudio)
      if (exitAfterQueue || item.cancelBeforeStart || item.stopRequest && await item.stopRequest) return 'cancelled'
      if (!current) {
        delete env.DOWNLOADASH_AUDIO_DESTINATION
        continue
      }
      if (valid && sameMedia(prior,current)) {
        item.media={...current,outputKey}
        item.reusedAudio=true
        return 'done'
      }
      item.unreadableFile=existingAudio
      return 'error'
    }
    if (code === 0) {
      let media = await getMediaFile(workingDirectory, finalPath)
      if (exitAfterQueue || item.cancelBeforeStart || item.stopRequest && await item.stopRequest) return 'cancelled'
      if (media) {
        event.reply('queue-progress',{index:item.index,text:'',phase:'verify'})
        const verified = media.bytes > 0 && await checkDownloadedMedia(item, media, options.audioOnly, options.exactResolution,expectedSeconds)
        if(verified==='incomplete'){
          item.reason='incomplete-video'
          if(!options.exactResolution) item.unreadableFile=media.file
          return 'error'
        }
        if(verified==='wrong-resolution'){ item.reason='resolution-unavailable'; return 'error' }
        let readable = verified === 'readable' && sameMedia(media,await getMediaFile(workingDirectory,media.file))
        if (exitAfterQueue || item.cancelBeforeStart || item.stopRequest && await item.stopRequest) return 'cancelled'
        if (options.audioOnly || options.exactResolution) {
          if (!readable || (options.audioOnly && path.extname(media.file).slice(1).toLowerCase() !== options.audioFormat)) return 'error'
          const published = await publishMediaFile(media,downloadPath,() => exitAfterQueue || item.cancelBeforeStart)
          if (published.cancelled) return 'cancelled'
          media = published.media
          if (!media) return 'error'
          if (published.existing) {
            if (exitAfterQueue || item.cancelBeforeStart) return 'cancelled'
            const existing = media.bytes > 0 && await checkDownloadedMedia(item,media,options.audioOnly,options.exactResolution,expectedSeconds)
            if(existing==='incomplete'){item.reason='incomplete-video';item.unreadableFile=media.file;return 'error'}
            if(existing==='wrong-resolution'){item.reason='resolution-unavailable'; return 'error'}
            readable = existing==='readable'
            if (!sameMedia(media,await getMediaFile(downloadPath,media.file))) readable = false
            if (exitAfterQueue || item.cancelBeforeStart || item.stopRequest && await item.stopRequest) return 'cancelled'
          }
        }
        if (readable) {
          item.media = { ...media, outputKey }
          return 'done'
        }
        item.unreadableFile = media.file
      }
      progress('[error] No readable media file was produced in the destination folder.\n')
      return 'error'
    }
    if (options.audioOnly && declaredSilent && /^ERROR:.*Requested format is not available/im.test(output)) {
      item.reason = 'no-audio'
      return 'error'
    }
    if (options.audioOnly && audioSource &&
        /^ERROR: Postprocessing:.*(?:unable to obtain file audio codec|does not contain any audio|no audio streams?|audio stream not found|conversion failed)/im.test(output)) {
      const media = await getMediaFile(workingDirectory,audioSource)
      if (media?.bytes && await checkDownloadedMedia(item,media,true) === 'missing-audio') {
        if (exitAfterQueue || item.cancelBeforeStart || item.stopRequest && await item.stopRequest) return 'cancelled'
        // A missing stream alone cannot distinguish an intact silent video from a damaged container.
        if (await checkDownloadedMedia(item,media,false) === 'readable') item.reason = 'no-audio'
      }
      if (exitAfterQueue || item.cancelBeforeStart || item.stopRequest && await item.stopRequest) return 'cancelled'
      if (item.reason === 'no-audio') return 'error'
    }
    if (!options.audioOnly && reusedPath && /ERROR: Postprocessing:/i.test(output)) {
      const media = await getMediaFile(downloadPath, reusedPath)
      if (media) item.unreadableFile = media.file
      return 'error'
    }

    if (tiktok) {
      item.reason = classifyTikTokFailure(output)
      if (item.reason === 'tt-no-audio') item.reason = audioSource ? 'tt-processing' : 'no-audio'
      item.autoRetryEligible = isRetryableDownloadFailure(output,{tiktok:true})
      return ['tt-disabled','tt-no-file','tt-private','tt-not-found'].includes(item.reason) ? 'skipped' : 'error'
    }
    const retryable = isRetryableDownloadFailure(output)
    if (withCookies && !retryable && /(?:cookies?.*(?:invalid|expired)|(?:invalid|expired).*cookies?)/i.test(output)) {
      withCookies = false
      progress('[info] Auth error — retrying without cookies...\n')
      continue
    }
    if (!options.audioOnly && !options.explicitFormat && format !== 'auto' && /format is not available/i.test(output)) {
      format = 'auto'
      progress('[info] Preferred format unavailable. Using automatic format selection.\n')
      continue
    }
    if (options.exactResolution && /requested format is not available/i.test(output)) {
      item.reason = 'resolution-unavailable'
      return 'error'
    }
    item.reason = classifyPublicDownloadFailure(output)
    item.autoRetryEligible = retryable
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
    const summary = { done: 0, cancelled: 0, skipped: 0, error: 0, audioOnly: !!options.audioOnly }
    event.reply('queue-started')
    let audioDone = 0
    function finishItem(item, row, result) {
      const {index,itemId} = item
      summary[result]++
      if (result === 'done' && row.audioOnly) audioDone++
      if (item.reusedAudio) summary.reusedAudio=(summary.reusedAudio || 0)+1
      if (item.media) {
        let completed = completedByOwner.get(event.sender)
        if (!completed) completedByOwner.set(event.sender, completed = new Map())
        completed.set(itemId, item.media)
      }
      let historySaved = true
      if (result !== 'cancelled' && result !== 'skipped') {
        const name = item.title || (item.media ? path.basename(item.media.file) : new URL(row.url).hostname)
        try { history().add(name, result === 'done', item.media?.bytes, item.media?.file, row.audioOnly ? 'audio' : 'video',item.media?.digest) }
        catch { historySaved = false }
      }
      event.reply('queue-item-done', {
        index, result, itemId, historySaved, title: item.title || '', bytes: item.media?.bytes ?? null, canOpen: !!item.media,
        ...(item.reusedAudio && { reusedAudio: true }),
        ...(item.unreadableFile && { unreadableFile: item.unreadableFile }),
        ...(item.reason && { reason: item.reason }),
        extension: item.media ? path.extname(item.media.file).slice(1).toLowerCase() : ''
      })
    }
    // Start other rows during backoff. A due retry takes the next free slot.
    const jobs = items.map((row,index)=>({row,index,itemId:++nextItemId}))
    let nextJob = 0
    while (!exitAfterQueue && (nextJob < jobs.length || pendingRetries.size)) {
      const firstRetry = pendingRetries.values().next().value
      const job = firstRetry && (firstRetry.retryAt<=Date.now() || nextJob===jobs.length)
        ? firstRetry : jobs[nextJob++]
      const {row,index,itemId} = job
      if (job.retryAt) {
        const remaining = job.retryAt - Date.now()
        if (remaining > 0) {
          await new Promise(resolve=>{
            const timer=setTimeout(resolve,remaining)
            retryWait={itemId,wake:()=>{clearTimeout(timer);resolve()}}
          })
          retryWait=null
        }
        if (exitAfterQueue) break
        if (job.cancelled) continue
        pendingRetries.delete(itemId)
      }
      const item = {itemId,index,owner:event.sender,proc:null,stopRequest:null,title:job.title}
      activeDownload = item
      event.reply('queue-item-start',{index,itemId,...(job.retryAt && {retry:true})})
      let result
      try {
        result = await downloadOne(event,item,row.url,{...options,...row})
        if (result === 'done' && item.media) {
          item.resolveController = new AbortController()
          item.media.digest = await fileDigest(item.media.file,item.resolveController.signal)
          if (!sameMedia(item.media,await getMediaFile(item.media.root,item.media.file))) result = 'error'
        }
      } catch (error) {
        event.reply('queue-progress',{index,text:'[error] '+error.message+'\n'})
        if (error.code === 'ENOSPC') item.reason='disk-full'
        if (error.code === 'EACCES' || error.code === 'EPERM') item.reason='folder-write'
        result = 'error'
      }
      if (item.cancelBeforeStart || exitAfterQueue) result = 'cancelled'
      if (result !== 'done') delete item.media
      activeDownload = null
      if (result==='error' && item.autoRetryEligible && !job.retryAt && !exitAfterQueue && !item.cancelBeforeStart) {
        const retry={row,index,itemId,title:item.title,owner:event.sender,retryAt:Date.now()+RETRY_DELAY_MS}
        retry.cancel=()=>{
          retry.cancelled=true
          pendingRetries.delete(itemId)
          finishItem({index,itemId,title:item.title},row,'cancelled')
          if (retryWait?.itemId===itemId) retryWait.wake()
        }
        pendingRetries.set(itemId,retry)
        event.reply('queue-retry-scheduled',{index,itemId,retryAt:retry.retryAt,reason:item.reason})
      } else {
        finishItem(item,row,result)
      }
    }
    if (exitAfterQueue) for (const retry of pendingRetries.values()) retry.cancel()
    if (urls.some(value => typeof value !== 'string')) summary.audioDone = audioDone
    event.reply('queue-finished', summary)
  } finally {
    activeDownload = null
    pendingRetries.clear()
    retryWait=null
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
  item.stopRequest = IS_MAC ? Promise.resolve(stopMacGroup(proc)) : new Promise((resolve, reject) => {
    const killer = spawn('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    killer.once('error', reject)
    killer.once('close', code => resolve(code === 0))
  }).catch(() => false)
  const stopped = await item.stopRequest
  if (!stopped) item.stopRequest = null
  return stopped
}

ipcMain.on('cancel-download', async (event, itemId) => {
  const retry=pendingRetries.get(itemId)
  if (retry?.owner===event.sender) { retry.cancel(); return }
  const item = activeDownload
  if (!item || item.itemId !== itemId || item.owner !== event.sender || item.stopRequest) return
  if (!item.proc?.pid) { item.cancelBeforeStart = true; item.resolveController?.abort(); return }
  const proc = item.proc
  if (!await stopDownload(item) && activeDownload === item && item.proc === proc)
    event.reply('queue-cancel-failed', { itemId })
})
