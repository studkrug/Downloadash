const videoPath = /^\/@[\w.-]*\/video\/(\d+)\/?$/
const pageHosts = new Set(['www.tiktok.com','tiktok.com','m.tiktok.com'])
const shortHosts = new Set(['vm.tiktok.com','vt.tiktok.com'])

function isShortLink(page) {
  return (shortHosts.has(page.hostname) && /^\/[\w-]+\/?$/.test(page.pathname)) ||
    (pageHosts.has(page.hostname) && /^\/t\/[\w-]+\/?$/.test(page.pathname))
}

function isTikTokUrl(value) {
  if (typeof value !== 'string' || value.length > 8192 || /[\\\s\x00-\x1f]/.test(value)) return false
  try {
    const page = new URL(value)
    return ['http:','https:'].includes(page.protocol) && !page.port && !page.username && !page.password &&
      ((pageHosts.has(page.hostname) && videoPath.test(page.pathname)) || isShortLink(page))
  } catch { return false }
}

async function shortLinkHeaders(page, request, method, signal) {
  signal.throwIfAborted()
  const options = {method, redirect:'manual', credentials:'omit', signal}
  if (method === 'GET') options.headers = {Range:'bytes=0-0'}
  const response = await request(page, options)
  // A server may ignore Range and offer its entire response. Only the headers are needed.
  await response.body?.cancel()
  signal.throwIfAborted()
  return response
}

async function resolveTikTokUrl(input, request, signal = AbortSignal.timeout(10000)) {
  if (!isTikTokUrl(input)) return {reason:'tt-short-unverified'}
  let page = new URL(input)
  page.protocol = 'https:'
  const seen = new Set()
  for (;;) {
    if (signal.aborted) return {reason:'tt-network'}
    if (page.protocol !== 'https:' || page.port || page.username || page.password) break
    if (pageHosts.has(page.hostname) && page.pathname === '/') return {reason:'tt-short'}
    if (pageHosts.has(page.hostname) && /^\/login(?:\/|$)/.test(page.pathname)) return {reason:'tt-access'}
    if (pageHosts.has(page.hostname) && videoPath.test(page.pathname)) {
      return {url:'https://www.tiktok.com'+page.pathname.replace(/\/$/,'')}
    }
    if (!isShortLink(page) || seen.has(page.href) || seen.size === 5) break
    seen.add(page.href)
    let response
    try {
      response = await shortLinkHeaders(page, request, 'HEAD', signal)
      if ([405,501].includes(response.status) && !response.headers.has('retry-after')) {
        response = await shortLinkHeaders(page, request, 'GET', signal)
      }
    } catch { return {reason:'tt-network'} }
    const {status, headers} = response
    if (status === 429 || headers.has('retry-after')) return {reason:'tt-rate'}
    if (status === 401 || status === 403 || status === 451) return {reason:'tt-access'}
    if (status === 404 || status === 410) return {reason:'tt-short'}
    if (status === 408 || status === 425 || status >= 500) return {reason:'tt-network'}
    const location = headers.get('location')
    if (![301,302,303,307,308].includes(status) || !location ||
        location.length > 8192 || /[\\\s\x00-\x1f]/.test(location)) break
    try { page = new URL(location, page) } catch { break }
  }
  return {reason:'tt-short-unverified'}
}

function httpStatus(line) {
  const match = /\b(?:HTTP(?:\s+Error|\/[\d.]+)?|status(?:\s+code)?|server returned)\s*[:=]?\s*([45]\d\d)\b/i.exec(line) ||
    /\b(401|403|404|408|410|425|429|451|5\d\d)\s+(?:unauthorized|forbidden|not found|request timeout|gone|too early|too many requests|unavailable|bad gateway|service unavailable|internal server error|gateway timeout)\b/i.exec(line)
  return match ? Number(match[1]) : 0
}

const permissionReasons = new Map([
  ['DISABLED','tt-disabled'], ['PRIVATE','tt-private'], ['NO_FILE','tt-no-file'], ['UNVERIFIED','tt-unverified']
])
const privatePost = /\b(?:private (?:account|video|post)|(?:account|video|post) is private)\b/i
const accountRequired = /\b(?:unauthori[sz]ed|authentication required|log\s?in|sign[ -]?in|registered users|requires (?:a |an )?(?:account|authentication)|do not have permission to view|access denied|age[ -]restricted|members[ -]only|DRM[ -]protected)\b/i
const challenge = /\b(?:captcha|challenge|not a bot|verify (?:that )?you are human)\b/i
const blockedLocation = /(?:not (?:made .{0,40})?available|only available|unavailable|block(?:ed|ing)).{0,80}\b(?:country|region|location|IP address)\b|geo[ -]?(?:restrict|block)|\bIP(?: address)?\b.{0,50}\b(?:blocked|restricted|banned)\b/i
const networkFailure = /\b(?:timed?\s*out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|EAI_AGAIN|ENOTFOUND|getaddrinfo failed|(?:could not|couldn't|unable to|failed to) resolve (?:host|hostname)|temporary failure in name resolution|name or service not known|network is unreachable|connection (?:reset|refused|aborted|closed)|remote end closed connection)\b/i
const nativeDelivery = /\bunable to download (?:video data|format ["']?downloadash-save\b)/i

function classifyFailure(output, tiktok) {
  const result = (ttReason, publicReason = 'download-failed', retryable = false) =>
    ({reason: tiktok ? ttReason : publicReason, retryable})
  // Progress and destination lines can contain arbitrary titles, including status codes.
  const diagnostics = String(output || '').split(/\r?\n/).filter(line =>
    /^(?:ERROR:|WARNING:|\[download\]\s+Got (?:error|server HTTP error)|HTTP(?: Error|\/[\d.]+)?\s+[45]\d\d\b|Retry-After:)/i.test(line))
    .map(line => line.replace(/https?:\/\/[^\s"'<>]+/gi, ''))
  const last = diagnostics.findLast(line => /^ERROR:/i.test(line)) || diagnostics.at(-1) || ''
  const marker = /:[ \t]*DOWNLOADASH_TT_(DISABLED|PRIVATE|NO_FILE|UNVERIFIED)[ \t]*$/m.exec(diagnostics.join('\n'))
  if (marker) return result(permissionReasons.get(marker[1]), marker[1] === 'UNVERIFIED' ? 'download-failed' : 'download-access')
  if (/no space left|ENOSPC|not enough (?:disk )?space/i.test(last)) return result('disk-full','disk-full')
  if (/EACCES|read-only file system|\[WinError 5\]|\[Errno 13\]/i.test(last) ||
      (!httpStatus(last) && /permission denied|access is denied/i.test(last))) return result('folder-write','folder-write')
  if (/does not contain any audio|no audio streams?|audio stream not found/i.test(last)) return result('tt-no-audio')
  if (/^ERROR: Postprocessing:/i.test(last)) return result('tt-processing')
  if (diagnostics.some(line => httpStatus(line) === 429 || /too many requests|rate[ -]limit|retry-after/i.test(line))) {
    return result('tt-rate','download-rate')
  }
  if (privatePost.test(last)) return result('tt-private','download-access')
  if (diagnostics.some(line => [401,451].includes(httpStatus(line)) || accountRequired.test(line) || challenge.test(line) ||
      blockedLocation.test(line) || privatePost.test(line))) return result('tt-access','download-access')

  // yt-dlp can finish a failed native-file probe with a generic format-selection error.
  let transport = last
  let delivery = nativeDelivery.test(last)
  if (/requested format is not available|no video formats found/i.test(last)) {
    const failedProbe = diagnostics.findLastIndex(line => nativeDelivery.test(line))
    if (failedProbe >= 0) {
      delivery = true
      transport = diagnostics[failedProbe]
      const preceding = diagnostics[failedProbe - 1] || ''
      if (!httpStatus(transport) && /^\[download\] Got /i.test(preceding)) transport = preceding
    }
  }
  const status = httpStatus(transport)
  if (status === 403) return result(delivery ? 'tt-delivery' : 'tt-access','download-access',!tiktok || delivery)
  if (status === 408 || status === 425 || status >= 500 || (!status && networkFailure.test(transport))) {
    return result(delivery ? 'tt-delivery' : 'tt-network','download-network',true)
  }
  if (delivery) return result('tt-delivery')
  if (status === 404 || status === 410 || /\b(?:video|post) (?:was |has been |is )?(?:removed|deleted|not found)\b/i.test(last)) {
    return result('tt-not-found')
  }
  if (/\bforbidden\b/i.test(last)) return result('tt-access','download-access')
  if (/unable to download webpage/i.test(last)) return result('tt-network')
  return result('tt-unverified')
}

function classifyTikTokFailure(output) {
  return classifyFailure(output, true).reason
}

function classifyPublicDownloadFailure(output) {
  return classifyFailure(output, false).reason
}

function isRetryableDownloadFailure(output, {tiktok = false} = {}) {
  return classifyFailure(output, tiktok).retryable
}

module.exports = {isTikTokUrl, resolveTikTokUrl, classifyTikTokFailure, classifyPublicDownloadFailure, isRetryableDownloadFailure}
