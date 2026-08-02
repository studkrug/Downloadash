// ─── Построение аргументов yt-dlp ──────────────────────────────────────────────
// Чистые функции без зависимостей от electron — можно тестировать из консоли.
//
// YouTube-специфичные селекторы формата (кодеки avc1/vp9/hev1 + protocol^=https,
// нужные для DASH-потоков высокого качества) применяются ТОЛЬКО когда домен = YouTube.
// Для остальных источников (Vimeo, VK, Pinterest) используется универсальный
// bestvideo+bestaudio с фолбэком на best.

// Валидация YouTube URL
function isYouTubeUrl(url) {
  return /^https?:\/\/(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\/.+/i.test(url)
}

// Валидация Instagram URL (посты /p/, reels /reel/, сторис /stories/, профили)
// Instagram-экстрактор yt-dlp требует куки (sessionid): анонимный доступ
// рейт-лимитится и часто упирается в raise_login_required. Домен добавлен
// в поддерживаемые; куки прокидываются так же, как для YouTube (см. buildArgs).
function isInstagramUrl(url) {
  return /^https?:\/\/([a-z0-9-]+\.)*(instagram\.com|instagr\.am)\/.+/i.test(url)
}

// Валидация всех поддерживаемых источников
function isSupportedUrl(url) {
  if (isYouTubeUrl(url)) return true
  if (isInstagramUrl(url)) return true
  return /^https?:\/\/([a-z0-9-]+\.)*(vimeo\.com|vk\.com|vkvideo\.ru|pinterest\.[a-z.]+|pin\.it)\/.+/i.test(url)
}

// ─── Формат для YouTube (DASH, кодек-специфичные селекторы) ─────────────────────
function buildYouTubeFormatArg(settings) {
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

// ─── Универсальный формат (Vimeo, VK, Pinterest и др.) ─────────────────────────
// Без кодек/протокол-специфичных фильтров — берём лучшее видео+аудио с широким
// фолбэком на комбинированный поток best.
function buildUniversalFormatArg(settings) {
  const q = settings.quality || 'best'
  if (q === 'best') {
    return ['-f', 'bestvideo+bestaudio/best', '--merge-output-format', 'mp4']
  }
  const h = q // '2160', '1080', '720', '480'
  return [
    '-f', `bestvideo[height<=${h}]+bestaudio/best[height<=${h}]/best`,
    '--merge-output-format', 'mp4'
  ]
}

// Выбор селектора формата по домену
function buildFormatArg(settings, isYT) {
  return isYT ? buildYouTubeFormatArg(settings) : buildUniversalFormatArg(settings)
}

// ─── Полный набор аргументов ───────────────────────────────────────────────────
// ctx: { ffmpeg, cookiesPath, downloadPath }
function buildArgs(url, withCookies, settings, ctx) {
  const isYT = isYouTubeUrl(url)
  const isIG = isInstagramUrl(url)
  // Куки нужны для YouTube (резерв при ошибке) и для Instagram (фактически обязательны)
  const needsCookies = isYT || isIG

  // Только аудио — универсально для всех источников
  if (settings.audioOnly) {
    const audioArgs = [
      '--ffmpeg-location', ctx.ffmpeg,
      // Без ограничений по формату — берём лучшее аудио что есть
      '-f', isYT ? 'bestaudio[protocol^=https]/bestaudio' : 'bestaudio/best',
      '--extract-audio',
      '--audio-format', settings.audioFormat || 'mp3',
      '--audio-quality', '0',
      '-P', ctx.downloadPath,
      '--newline',
      url
    ]
    if (withCookies && needsCookies) audioArgs.unshift('--cookies', ctx.cookiesPath)
    if (settings.subtitles) {
      audioArgs.push('--write-subs', '--write-auto-subs', '--sub-langs', 'ru,en', '--sub-format', 'srt')
    }
    return audioArgs
  }

  const formatArgs = buildFormatArg(settings, isYT)
  const args = [
    '--ffmpeg-location', ctx.ffmpeg,
    '--sleep-requests', '3',
    '--sleep-interval', '2',
    '--max-sleep-interval', '7',
    ...formatArgs,
    '-P', ctx.downloadPath,
    '--newline',
    '--encoding', 'utf-8',
    url
  ]
  // Субтитры
  if (settings.subtitles) {
    args.push('--write-subs', '--write-auto-subs', '--sub-langs', 'ru,en', '--sub-format', 'srt')
  }

  // Куки — для YouTube (резерв) и Instagram (обязательны). Для Vimeo/VK/Pinterest не нужны.
  if (withCookies && needsCookies) args.unshift('--cookies', ctx.cookiesPath)
  return args
}

module.exports = {
  isYouTubeUrl,
  isInstagramUrl,
  isSupportedUrl,
  buildYouTubeFormatArg,
  buildUniversalFormatArg,
  buildFormatArg,
  buildArgs
}
