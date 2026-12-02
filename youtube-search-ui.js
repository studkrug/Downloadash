function createYouTubeSearch({desktop, t, input, button, importLinks, queue, limit, add}) {
  const el = id => document.getElementById(id)
  const panel = el('yt-panel')
  const list = el('yt-items')
  const scroller = el('yt-scroll')
  const more = el('yt-more')
  const rows = new Map()
  const seen = new Set()
  const pending = []
  let query = '', generation = 0, next = null, loading = false, status = ''
  const drafts = {search:'',links:''}
  let mode = 'search'

  function isLinkInput(text) {
    const link = /^(?:[a-z][\w+.-]*:\/|https?:|www\.|(?:youtu\.be|youtube\.com|vk\.com|vkvideo\.ru|tiktok\.com|instagram\.com|pinterest\.com|pin\.it)\/)/i
    const tokens = text.trim().split(/\s+/)
    return tokens.every(token=>link.test(token))
  }
  function refreshInput() {
    const text = input.value.trim()
    button.disabled = !text
    const links = mode === 'links' || isLinkInput(text)
    button.textContent = t(links ? 'search-add-link' : 'search-go')
    input.placeholder = t(links ? 'link-hint' : 'paste-links')
    input.setAttribute('aria-label',t(links ? 'link-hint' : 'paste-links'))
    input.title = input.placeholder
    el('finder-field-icon').setAttribute('href',links ? '#i-link' : '#i-search')
    el('finder-youtube').setAttribute('aria-pressed',String(!links))
    el('finder-links').setAttribute('aria-pressed',String(links))
    el('finder-example').hidden = links
  }
  function queuedId(entry) {
    if (entry.source !== 'YouTube') return
    const url = new URL(entry.url)
    if (url.hostname === 'youtu.be') return url.pathname.slice(1)
    return url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})/)?.[1]
  }
  function refreshQueue() {
    if (panel.hidden) return
    const entries = queue()
    const queued = new Set(entries.map(queuedId))
    el('yt-selected').textContent = entries.length
    el('yt-queue').disabled = !entries.length
    for (const [id, {item,action}] of rows) {
      const added = queued.has(id), full = entries.length >= limit
      action.disabled = added || full
      action.classList.toggle('added',added)
      action.textContent = added ? '✓ ' + t('search-in-queue') : full ? t('overflow') : '+ ' + t('search-add')
      action.setAttribute('aria-label',action.textContent+' · '+item.title)
    }
  }
  function refresh() {
    el('finder-youtube').parentElement.setAttribute('aria-label',t('finder-mode'))
    refreshInput()
    el('yt-close').title = t('search-close')
    el('yt-close').setAttribute('aria-label',t('search-close'))
    if (panel.hidden) return
    el('yt-count').textContent = rows.size ? '· ' + rows.size : ''
    el('yt-status').textContent = status ? t(status) : ''
    const retry = status === 'search-error' || status === 'search-empty'
    more.textContent = t(retry ? 'search-retry' : 'search-more')
    more.hidden = loading || (!retry && !pending.length && next === null)
    for (const {item,badge} of rows.values()) if (item.live) badge.textContent = t('search-live')
    refreshQueue()
  }
  function close(focus = true) {
    if (panel.hidden) return
    generation++
    if (loading) desktop.send('cancel-youtube-search')
    loading = false
    panel.hidden = true
    input.setAttribute('aria-expanded','false')
    if (focus) input.focus()
  }
  function durationText(seconds) {
    if (!Number.isFinite(seconds)) return ''
    const minutes = Math.floor(seconds/60)
    const tail = String(seconds%60).padStart(2,'0')
    if (minutes < 60) return minutes+':'+tail
    return Math.floor(minutes/60)+':'+String(minutes%60).padStart(2,'0')+':'+tail
  }
  function append(item) {
    if (rows.has(item.id)) return
    const row = document.createElement('article')
    row.className = 'yt-result'
    row.innerHTML = '<div class="yt-art"><svg aria-hidden="true"><use href="#i-film"/></svg><img alt="" loading="lazy" referrerpolicy="no-referrer"><small></small></div><div class="yt-details"><strong></strong><span></span></div><button class="yt-add"></button>'
    const image = row.querySelector('img')
    image.onerror = () => { image.hidden = true }
    image.src = 'https://i.ytimg.com/vi/'+item.id+'/mqdefault.jpg'
    const badge = row.querySelector('small')
    badge.textContent = item.live ? t('search-live') : durationText(item.duration)
    badge.hidden = !badge.textContent
    row.querySelector('strong').textContent = item.title
    row.querySelector('.yt-details span').textContent = item.channel
    const action = row.querySelector('button')
    action.onclick = () => { if (!action.disabled && queue().length < limit) add(item) }
    rows.set(item.id,{item,action,badge})
    list.append(row)
  }
  async function loadPage() {
    if (loading || (!pending.length && next === null)) return
    const ticket = generation
    const previousCount = list.children.length
    const target = previousCount + 10 - previousCount % 10
    function showAvailable() {
      const before = rows.size
      for (const item of pending.splice(0,target-rows.size)) append(item)
      if (rows.size === before) return
      refresh()
      if (previousCount && before === previousCount && !document.querySelector('dialog:modal')) {
        const firstNew = list.children[previousCount]
        firstNew.scrollIntoView({block:'start'})
        firstNew.querySelector('button').focus({preventScroll:true})
      }
    }
    loading = true
    status = 'search-loading'
    refresh()
    try {
      // YouTube can reorder results between requests. Keep the unused unique
      // entries so each press reveals ten new videos while they are available.
      showAvailable()
      while (rows.size < target && next !== null) {
        const result = await desktop.invoke('youtube-search',query,next)
        if (ticket !== generation) return
        if (!Array.isArray(result?.items)) throw new Error('Search unavailable')
        const before = seen.size
        for (const item of result.items) {
          if (seen.has(item.id)) continue
          seen.add(item.id)
          pending.push(item)
        }
        next = result.next
        showAvailable()
        // If YouTube only repeats a whole batch, leave further paging to the user.
        if (before === seen.size) break
      }
      status = !rows.size && next === null ? 'search-empty' : ''
    } catch {
      if (ticket === generation) status = 'search-error'
    } finally {
      if (ticket === generation) { loading = false; refresh() }
    }
  }
  function submit() {
    const text = input.value.trim()
    if (!text) return
    close(false)
    if (mode === 'links' || isLinkInput(text)) { importLinks(); refreshInput(); return }
    query = text
    next = 0
    rows.clear()
    seen.clear()
    pending.length = 0
    list.replaceChildren()
    panel.hidden = false
    input.setAttribute('aria-expanded','true')
    scroller.scrollTop = 0
    if (query.length > 1000) { status = 'search-long'; next = null; refresh(); return }
    loadPage()
  }
  button.onclick = submit
  input.oninput = () => { if (input.value.trim() !== query) close(false); refreshInput() }
  input.addEventListener('keydown',event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); submit() }
  })
  document.addEventListener('keydown',event => {
    if (event.key === 'Escape' && !panel.hidden && !document.querySelector('dialog:modal')) { event.preventDefault(); close() }
  })
  el('yt-queue').onclick = el('yt-close').onclick = () => close()
  function selectMode(value) {
    close(false)
    const previous = mode === 'links' || isLinkInput(input.value) ? 'links' : 'search'
    drafts[previous] = input.value
    mode = value
    if (value !== previous) {
      input.value = drafts[mode]
    }
    input.dispatchEvent(new Event('input'))
    input.focus()
  }
  el('finder-youtube').onclick = () => selectMode('search')
  el('finder-links').onclick = () => selectMode('links')
  el('finder-example').onclick = () => { selectMode('search'); input.value = t('example-query'); input.dispatchEvent(new Event('input')); submit() }
  more.onclick = () => { if (status === 'search-empty') submit(); else loadPage() }
  return {refresh,refreshQueue,close}
}
