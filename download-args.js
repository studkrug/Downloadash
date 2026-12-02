// URL validation and yt-dlp selectors shared with the preload and main process.
const {isTikTokUrl} = require('./tiktok.cjs')
const pinterestDomains = new Set([
  'com', 'ru', 'ca', 'de', 'fr', 'es', 'it', 'at', 'ch', 'dk', 'ie', 'jp', 'nz',
  'ph', 'pt', 'se', 'cl', 'co.uk', 'co.kr', 'com.au', 'com.mx', 'com.br'
])

function sourceHost(value) {
  if (typeof value !== 'string' || value.length > 8192 || /[\\\s]/.test(value)) return ''
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password ||
        url.pathname.length < 2) return ''
    return url.hostname.toLowerCase()
  } catch {
    return ''
  }
}

function isYouTubeUrl(url) {
  return /^(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be)$/.test(sourceHost(url))
}

function isInstagramUrl(url) {
  return /(?:^|\.)(?:instagram\.com|instagr\.am)$/.test(sourceHost(url))
}

function isSupportedUrl(url) {
  if (isYouTubeUrl(url) || isInstagramUrl(url) || isTikTokUrl(url)) return true
  const host = sourceHost(url)
  if (/(?:^|\.)(?:vk\.com|vkvideo\.ru|pin\.it)$/.test(host)) return true
  const pinterest = /(?:^|\.)pinterest\.(.+)$/.exec(host)
  return !!pinterest && pinterestDomains.has(pinterest[1])
}

const codecs = {
  h264: /^(?:avc1|avc3|h264)/i,
  h265: /^(?:hev1|hvc1|hevc|h265)/i,
  webm: /^(?:vp9|vp09)/i
}
const qualities = ['2160', '1080', '720', '480']
const audioFormats = ['mp3', 'm4a', 'wav']
const webmAudio = /^(?:opus|vorbis)/i

function normalizeOptions(value = {}, defaults = {}) {
  function choice(key, allowed, fallback) {
    if (allowed.includes(value[key])) return value[key]
    return allowed.includes(defaults[key]) ? defaults[key] : fallback
  }
  return {
    quality: choice('quality', ['best', ...qualities], 'best'),
    format: choice('format', ['auto', ...Object.keys(codecs)], 'auto'),
    audioFormat: choice('audioFormat', audioFormats, 'mp3'),
    audioOnly: (value.audioOnly ?? defaults.audioOnly) === true,
    subtitles: (value.subtitles ?? defaults.subtitles) === true
  }
}

function availableFormats(formats, quality) {
  if (!Array.isArray(formats)) return []
  const usable = formats.filter(f => f && !f.has_drm && f.ext !== 'mhtml')
  const withinCap = f => !qualities.includes(quality) ||
    [f.height, f.width].some(size => size > 0 && size <= Number(quality))
  const hasAudio = f => !!f.acodec && f.acodec !== 'none'
  const silentSource = !usable.some(hasAudio)
  const separateAudio = usable.filter(f => f.vcodec === 'none' && hasAudio(f))
  return Object.keys(codecs).filter(key => usable.some(f => {
    if (!withinCap(f) || !codecs[key].test(f.vcodec)) return false
    if (silentSource) return true
    const compatible = key === 'webm' ? stream => webmAudio.test(stream.acodec) : hasAudio
    return compatible(f) || (f.acodec === 'none' && separateAudio.some(compatible))
  }))
}

function buildFormatArg(settings) {
  const { quality, format } = normalizeOptions(settings)
  const codec = codecs[format] ? `[vcodec~='(?i)${codecs[format].source}']` : ''
  // A low portrait rendition can also fit the height cap. Compare portrait widths together.
  const byHeight = `${codec}[height>0][height<=${quality}]`
  const byWidth = `${codec}[width>0][width<=${quality}]`
  const filters = quality === 'best' ? [codec] : [byHeight+'[aspect_ratio>=?1]', byWidth, byHeight]
  // yt-dlp's "b" also matches video-only when the entire source is silent.
  const audio = format === 'webm' ? `[acodec~='(?i)${webmAudio.source}']` : ''
  const branches = [
    ...filters.map(filter => `bv${filter}+ba${audio}`),
    ...filters.map(filter => `b${filter}${audio}`)
  ]
  if (format === 'webm') branches.push(...filters.map(filter => `b${filter}[acodec=none]`))
  const selector = branches.join('/')
  if (!codec) return ['-f', selector]
  const ext = format === 'webm' ? 'webm' : 'mp4'
  return ['-f', selector, '--merge-output-format', ext, '--remux-video', ext]
}

function buildArgs(url, withCookies, settings, ctx) {
  const options = normalizeOptions(settings)
  const tiktok = isTikTokUrl(url)
  const args = [
    '--ignore-config', '--no-overwrites', '--no-playlist', '--playlist-items', '1',
    '--concurrent-fragments', '4',
    '--ffmpeg-location', ctx.ffmpeg, '--newline', '--encoding', 'utf-8', '-P', ctx.downloadPath
  ]
  if (withCookies && (isYouTubeUrl(url) || isInstagramUrl(url))) {
    args.push('--cookies', ctx.cookiesPath)
  }
  if (tiktok || (options.audioOnly && ctx.pluginDir)) {
    args.push('--no-plugin-dirs','--plugin-dirs',ctx.pluginDir)
  }
  if (tiktok) {
    args.push('--no-cache-dir','--no-check-formats','--socket-timeout','12','--retries','1',
      '--use-extractors','DownloadashTikTok','-f',options.audioOnly ? 'downloadash-save[acodec!=?none]' : 'downloadash-save')
  }
  if (options.audioOnly) {
    if (ctx.pluginDir) args.push('--use-postprocessor','DownloadashExistingAudio:when=before_dl;extension='+options.audioFormat)
    if (!tiktok) args.push('-f', 'ba/b[acodec!=?none]')
    args.push('--extract-audio', '--audio-format', options.audioFormat, '--audio-quality', '0')
  } else if (!tiktok) {
    args.push(...buildFormatArg(options))
    if (options.subtitles) {
      args.push('--write-subs', '--write-auto-subs', '--sub-langs', 'ru(?:[-_].+)?,en(?:[-_].+)?', '--sub-format', 'srt/best', '--convert-subs', 'srt')
    }
  }
  // Separate requested variants also while yt-dlp is writing intermediate streams.
  const variant = options.audioOnly ? options.audioFormat : tiktok ? 'tiktok' : options.format + '-' + options.quality
  args.push('-o', ctx.outputTemplate || `%(title).140B [%(id)s] [${variant}].%(ext)s`, '--', url)
  return args
}

module.exports = {
  isYouTubeUrl, isInstagramUrl, isSupportedUrl,
  normalizeOptions, availableFormats, buildFormatArg, buildArgs,
  buildYouTubeFormatArg: buildFormatArg, buildUniversalFormatArg: buildFormatArg
}
