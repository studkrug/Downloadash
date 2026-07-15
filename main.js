const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron')
const { autoUpdater } = require('electron-updater')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')
const os = require('os')

const IS_DEV = !app.isPackaged
const RESOURCES = process.resourcesPath || __dirname

const YTDLP   = path.join(IS_DEV ? __dirname : RESOURCES, 'bin', 'yt-dlp.exe')
const FFMPEG  = path.join(IS_DEV ? __dirname : RESOURCES, 'bin', 'ffmpeg.exe')
const DENO    = path.join(IS_DEV ? __dirname : RESOURCES, 'bin', 'deno.exe')
const COOKIES = path.join(app.getPath('userData'), 'youtube-cookies.txt')
const DEFAULT_DOWNLOADS = path.join(os.homedir(), 'Downloads')
const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json')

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
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 700,
    resizable: true,
    minWidth: 900,
    minHeight: 600,
    icon: path.join(app.getAppPath(), 'icon.ico'),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    },
    title: 'YouTube Downloadash'
  })
  mainWindow.loadFile(path.join(app.getAppPath(), 'index.html'))
  mainWindow.setMenu(null)

  // Перехватываем закрытие — даём время сыграть звук
  mainWindow.on('close', (e) => {
    if (mainWindow._isUpdating) return // не блокируем при установке обновления
    e.preventDefault()
    mainWindow.webContents.send('play-close-sound')
    setTimeout(() => {
      mainWindow.destroy()
    }, 800)
  })
}

// ─── Запуск ───────────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  try {
    const upd = spawn(YTDLP, ['-U'], { detached: true, stdio: 'ignore' })
    upd.unref()
  } catch (e) {}

  createWindow()

  if (!IS_DEV) {
    autoUpdater.checkForUpdatesAndNotify()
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

// ─── Авторастяжка окна ────────────────────────────────────────────────────────

const MIN_HEIGHT = 700
const MAX_HEIGHT = 1000
const WIN_WIDTH  = 1100

ipcMain.on('resize-window', (event, contentHeight) => {
  if (!mainWindow) return
  const newHeight = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, contentHeight + 80))
  const [currentW, currentH] = mainWindow.getSize()
  if (Math.abs(currentH - newHeight) > 20) {
    mainWindow.setSize(WIN_WIDTH, newHeight, true) // true = анимация
  }
})

// ─── Язык ─────────────────────────────────────────────────────────────────────

ipcMain.handle('get-lang', () => settings.lang || 'ru')

ipcMain.on('set-lang', (event, lang) => {
  settings.lang = lang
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

ipcMain.handle('get-quality', () => ({
  quality: settings.quality || 'best',
  format: settings.format || 'h264',
  audioOnly: settings.audioOnly || false,
  audioFormat: settings.audioFormat || 'mp3',
  subtitles: settings.subtitles || false
}))

ipcMain.on('set-quality', (event, data) => {
  settings.quality = data.quality
  settings.format = data.format
  settings.audioOnly = data.audioOnly
  settings.audioFormat = data.audioFormat
  settings.subtitles = data.subtitles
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

ipcMain.on('update-cookies', (event) => {
  const browser = detectBrowser()
  if (!browser) {
    event.reply('cookies-result', { success: false, message: 'no_browser' })
    return
  }

  event.reply('cookies-result', { success: null, message: 'found:' + browser })

  setTimeout(() => {
    if (fs.existsSync(COOKIES)) fs.unlinkSync(COOKIES)

    const proc = spawn(YTDLP, [
      '--cookies-from-browser', browser,
      '--cookies', COOKIES,
      '--extractor-args', 'youtube:player_client=tv,web',
      '--skip-download',
      'https://www.youtube.com/shorts/7DUMqVHlcec'
    ])

    proc.on('close', () => {
      const ok = fs.existsSync(COOKIES) && fs.statSync(COOKIES).size > 0
      event.reply('cookies-result', {
        success: ok,
        message: ok ? 'ok:' + browser : 'fail:' + browser
      })
    })
  }, 3000)
})

// ─── Скачивание (очередь) ─────────────────────────────────────────────────────

let downloadProc = null
let isDownloading = false

function hasCookies() {
  return fs.existsSync(COOKIES) && fs.statSync(COOKIES).size > 0
}

function buildFormatArg() {
  const q = settings.quality || 'best'
  const f = settings.format || 'h264'

  // Используем proto=https чтобы брать только DASH потоки высокого качества
  // и явно исключаем m3u8/HLS которые дают только низкое качество
  if (q === 'best') {
    if (f === 'webm') {
      return [
        '-f', 'bestvideo[vcodec^=vp9][protocol^=https]+bestaudio[ext=webm]/bestvideo[vcodec^=vp9]+bestaudio[ext=webm]',
        '--merge-output-format', 'webm'
      ]
    }
    if (f === 'h265') {
      return [
        '-f', 'bestvideo[vcodec^=hev1][protocol^=https]+bestaudio[protocol^=https]/bestvideo[vcodec^=avc1][protocol^=https]+bestaudio[protocol^=https]',
        '--merge-output-format', 'mp4'
      ]
    }
    // h264 — берём только https DASH потоки
    return [
      '-f', 'bestvideo[vcodec^=avc1][protocol^=https]+bestaudio[protocol^=https]',
      '--merge-output-format', 'mp4'
    ]
  }

  const h = q // '2160', '1080', '720', '480'

  // Для 4K добавляем фолбэк на VP9/AV1 так как H.264 4K редко доступен
  if (h === '2160') {
    if (f === 'webm') {
      return [
        '-f', 'bestvideo[vcodec^=vp9][height<=2160][protocol^=https]+bestaudio[ext=webm]',
        '--merge-output-format', 'webm'
      ]
    }
    if (f === 'h265') {
      return [
        '-f', 'bestvideo[vcodec^=hev1][height<=2160][protocol^=https]+bestaudio[protocol^=https]/bestvideo[vcodec^=vp9][height<=2160][protocol^=https]+bestaudio[protocol^=https]',
        '--merge-output-format', 'mp4'
      ]
    }
    return [
      '-f', 'bestvideo[vcodec^=avc1][height<=2160][protocol^=https]+bestaudio[protocol^=https]/bestvideo[vcodec^=vp9][height<=2160][protocol^=https]+bestaudio[protocol^=https]/bestvideo[height<=2160][protocol^=https]+bestaudio[protocol^=https]',
      '--merge-output-format', 'mp4'
    ]
  }
  if (f === 'webm') {
    return [
      '-f', `bestvideo[vcodec^=vp9][height<=${h}][protocol^=https]+bestaudio[ext=webm]/bestvideo[vcodec^=vp9][height<=${h}]+bestaudio[ext=webm]`,
      '--merge-output-format', 'webm'
    ]
  }
  if (f === 'h265') {
    return [
      '-f', `bestvideo[vcodec^=hev1][height<=${h}][protocol^=https]+bestaudio[protocol^=https]/bestvideo[vcodec^=avc1][height<=${h}][protocol^=https]+bestaudio[protocol^=https]`,
      '--merge-output-format', 'mp4'
    ]
  }
  // h264
  return [
    '-f', `bestvideo[vcodec^=avc1][height<=${h}][protocol^=https]+bestaudio[protocol^=https]`,
    '--merge-output-format', 'mp4'
  ]
}

function buildArgs(url, withCookies) {
  const formatArgs = buildFormatArg()
  const args = [
    '--ffmpeg-location', FFMPEG,
    '--sleep-requests', '3',
    '--sleep-interval', '2',
    '--max-sleep-interval', '7',
    // web даёт доступ к DASH (высокие разрешения), tv — фолбэк для защищённых
    // Без player_client ограничений — yt-dlp сам выберет лучший клиент для DASH
    ...formatArgs,
    '-P', settings.downloadPath,
    '--newline',
    '--encoding', 'utf-8',
    url
  ]
  // Субтитры
  if (settings.subtitles) {
    args.push('--write-subs', '--write-auto-subs', '--sub-langs', 'ru,en', '--sub-format', 'srt')
  }

  // Только аудио
  if (settings.audioOnly) {
    const audioArgs = [
      '--ffmpeg-location', FFMPEG,
      // Без ограничений по формату — берём лучшее аудио что есть
      '-f', 'bestaudio[protocol^=https]/bestaudio',
      '--extract-audio',
      '--audio-format', settings.audioFormat || 'mp3',
      '--audio-quality', '0',
      '-P', settings.downloadPath,
      '--newline',
      url
    ]
    if (withCookies) audioArgs.unshift('--cookies', COOKIES)
    if (settings.subtitles) {
      audioArgs.push('--write-subs', '--write-auto-subs', '--sub-langs', 'ru,en', '--sub-format', 'srt')
    }
    return audioArgs
  }

  if (withCookies) args.unshift('--cookies', COOKIES)
  return args
}

// Скачать одно видео — возвращает Promise<'done'|'error'|'cancelled'>
function downloadOne(event, url, index) {
  return new Promise((resolve) => {
    const DOWNLOADS = settings.downloadPath
    if (!fs.existsSync(DOWNLOADS)) fs.mkdirSync(DOWNLOADS, { recursive: true })

    const env = Object.assign({}, process.env, {
      DENO_EXECUTABLE: fs.existsSync(DENO) ? DENO : undefined
    })

    const useCookies = hasCookies()
    if (!useCookies) {
      event.reply('queue-progress', { index, text: '[info] No cookies — trying without auth...\n' })
    }

    function startOne(withCookies) {
      const args = buildArgs(url, withCookies)
      downloadProc = spawn(YTDLP, args, { env })

      let output = ''
      let cancelled = false
      downloadProc._cancelled = () => { cancelled = true }

      downloadProc.stdout.on('data', (data) => {
        const text = data.toString()
        output += text
        event.reply('queue-progress', { index, text })
      })

      downloadProc.stderr.on('data', (data) => {
        const text = data.toString()
        output += text
        event.reply('queue-progress', { index, text })
      })

      downloadProc.on('close', (code) => {
        downloadProc = null

        if (cancelled) { resolve('cancelled'); return }
        if (code === 0) { resolve('done'); return }

        const authError = output.includes('Sign in') ||
                          output.includes('bot') ||
                          output.includes('HTTP Error 403') ||
                          output.includes('cookies')

        if (withCookies && authError) {
          event.reply('queue-progress', { index, text: '[info] Auth error — retrying without cookies...\n' })
          startOne(false)
          return
        }

        // Запрошенный формат недоступен — фолбэк на H.264
        const formatError = output.includes('Requested format is not available') ||
                            output.includes('format is not available')

        if (formatError && (settings.format === 'webm' || settings.format === 'h265')) {
          event.reply('queue-progress', { index, text: '[info] Формат недоступен для этого видео — скачиваем в MP4/H.264...\n' })
          // Временно меняем формат на h264 для этого запуска
          const savedFormat = settings.format
          settings.format = 'h264'
          const fallbackArgs = buildArgs(url, withCookies)
          settings.format = savedFormat
          
          const fallbackProc = spawn(YTDLP, fallbackArgs, { env })
          fallbackProc.stdout.on('data', (d) => event.reply('queue-progress', { index, text: d.toString() }))
          fallbackProc.stderr.on('data', (d) => event.reply('queue-progress', { index, text: d.toString() }))
          fallbackProc.on('close', (c) => {
            downloadProc = null
            resolve(c === 0 ? 'done' : 'error')
          })
          downloadProc = fallbackProc
          return
        }

        resolve('error')
      })
    }

    startOne(useCookies)
  })
}

// Валидация YouTube URL
function isYouTubeUrl(url) {
  return /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\/.+/.test(url)
}

// Проверка свободного места на диске через PowerShell
async function checkDiskSpace(downloadPath) {
  try {
    const { execSync } = require('child_process')
    const drive = downloadPath.split(':')[0] + ':'
    const result = execSync(
      `powershell -NoProfile -Command "(Get-PSDrive ${drive.replace(':', '')}).Free"`,
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }
    ).trim()
    const freeBytes = parseInt(result)
    if (!isNaN(freeBytes)) {
      return freeBytes / (1024 * 1024 * 1024)
    }
  } catch (e) {}
  return null
}

// Принимаем массив URL, обрабатываем по очереди
ipcMain.on('download-queue', async (event, urls) => {
  if (isDownloading) {
    event.reply('queue-error', 'busy')
    return
  }

  // Проверяем все ссылки
  const invalid = urls.filter(u => !isYouTubeUrl(u))
  if (invalid.length > 0) {
    event.reply('queue-error', 'invalid_url')
    return
  }

  // Проверяем свободное место — предупреждаем если меньше 1GB
  const freeGB = await checkDiskSpace(settings.downloadPath)
  if (freeGB !== null && freeGB < 1) {
    event.reply('queue-error', 'low_disk:' + freeGB.toFixed(1))
    return
  }

  isDownloading = true
  let cancelled = false

  // Сообщаем рендереру что очередь запущена — он заблокирует UI
  event.reply('queue-started')

  for (let i = 0; i < urls.length; i++) {
    if (cancelled) break

    event.reply('queue-item-start', i)
    const result = await downloadOne(event, urls[i], i)
    event.reply('queue-item-done', { index: i, result })

    if (result === 'cancelled') {
      cancelled = true
    }
  }

  isDownloading = false
  event.reply('queue-finished')
})

// Отмена — убивает текущий процесс, очередь останавливается после него
ipcMain.on('cancel-download', () => {
  if (downloadProc) {
    if (downloadProc._cancelled) downloadProc._cancelled()
    // На Windows taskkill надёжнее чем SIGTERM/SIGKILL
    try {
      spawn('taskkill', ['/pid', downloadProc.pid.toString(), '/f', '/t'], { stdio: 'ignore' })
    } catch (e) {
      downloadProc.kill('SIGTERM')
    }
    setTimeout(() => {
      try { downloadProc && downloadProc.kill('SIGKILL') } catch (e) {}
    }, 200)
  }
  isDownloading = false
})
