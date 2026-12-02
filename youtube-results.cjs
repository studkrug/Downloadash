const MAX_PAGE_BYTES = 4 * 1024 * 1024

function label(field) {
  return (field?.simpleText || field?.runs?.map(run => run.text).join('') || '').trim().slice(0,1000)
}

function searchResults(data) {
  const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents
  if (!Array.isArray(sections)) return null
  const items = []
  for (const section of sections) {
    for (const entry of section.itemSectionRenderer?.contents || []) {
      const video = entry.videoRenderer
      if (!video) continue
      if (!/^[\w-]{11}$/.test(video.videoId || '') || !label(video.title)) continue
      const time = label(video.lengthText)
      const duration = /^\d+(?::\d{2}){1,2}$/.test(time) ? time.split(':').reduce((s,n)=>s*60+Number(n),0) : null
      const live = (video.badges || []).some(b=>b.metadataBadgeRenderer?.style==='BADGE_STYLE_TYPE_LIVE_NOW') ||
        (video.thumbnailOverlays || []).some(b=>b.thumbnailOverlayTimeStatusRenderer?.style==='LIVE')
      items.push({id:video.videoId,title:label(video.title),channel:label(video.ownerText || video.longBylineText),duration,live})
    }
  }
  // Missing markup can also mean a consent page or a change to the website.
  if (!items.length) return null
  // The public page and yt-dlp can rank videos differently. Start the
  // extractor at its first result and let the UI merge already seen IDs.
  return {items,next:sections.some(s=>s.continuationItemRenderer) ? 'extractor' : null}
}

async function readSearchPage(query, signal, fetchPage) {
  const url = new URL('https://www.youtube.com/results')
  url.searchParams.set('search_query',query)
  url.searchParams.set('sp','EgIQAQ==') // Videos
  try {
    const response = await fetchPage(url,{credentials:'omit',redirect:'error',
      signal:AbortSignal.any([signal,AbortSignal.timeout(8500)])})
    if (!response.ok || !response.body) { await response.body?.cancel(); return null }
    const decoder = new TextDecoder()
    let html = '', size = 0, start = -1
    for await (const chunk of response.body) {
      size += chunk.length
      if (size > MAX_PAGE_BYTES) return null
      html += decoder.decode(chunk,{stream:true})
      if (start < 0) {
        const marker = /\bvar ytInitialData\s*=\s*/.exec(html)
        if (!marker) continue
        start = marker.index + marker[0].length
      }
      const end = html.indexOf('</script>',start)
      if (end !== -1) return searchResults(JSON.parse(html.slice(start,end).trim().replace(/;$/,'')))
    }
  } catch { /* The caller can use the bundled extractor if the page is unavailable. */ }
  return null
}

async function firstSearchPage(parentSignal,readPage,extract,headStart=2200) {
  const stop = new AbortController()
  const signal = AbortSignal.any([parentSignal,stop.signal])
  const primary = readPage(signal)
  let timer, backup
  try {
    const delay = new Promise(resolve=>{timer=setTimeout(()=>resolve(null),headStart)})
    const early = await Promise.race([primary,delay])
    if (early?.items.length) return early
    if (signal.aborted) return {error:'search-error'}
    backup = extract(signal)
    // Empty or failed responses cannot displace a usable result still in flight.
    const withVideos = async task => {
      const result = await task
      if (result?.items?.length) return result
      throw new Error('No videos from this source')
    }
    try { return await Promise.any([withVideos(primary),withVideos(backup)]) }
    catch { return await backup }
  } finally {
    clearTimeout(timer)
    stop.abort()
    await Promise.allSettled([primary,backup])
  }
}

module.exports = {readSearchPage,firstSearchPage}
