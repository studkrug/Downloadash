// Runs in Chromium's isolated world, with only browser APIs available.
module.exports = async function* collectPageImages(limit) {
  const urls = new Set()
  const wait = ms => new Promise(resolve=>setTimeout(resolve, ms))
  let limited = false
  let embeddedBytes = 0
  function add(value) {
    if (!value) return
    try {
      const url = new URL(value, document.baseURI)
      if (!['http:','https:','blob:','data:'].includes(url.protocol) || url.username || url.password) return
      if (url.protocol === 'data:' && !/^data:image\//i.test(value)) return
      if (url.protocol !== 'data:') url.hash = ''
      if (urls.has(url.href)) return
      if (urls.size >= limit || (url.protocol === 'data:' && embeddedBytes + url.href.length > 8*1024*1024)) {
        limited = true
        return
      }
      urls.add(url.href)
      if (url.protocol === 'data:') embeddedBytes += url.href.length
    } catch {}
  }
  function candidates(root) {
    for (const img of root.querySelectorAll('img, picture source')) {
      add(img.currentSrc)
      for (const attr of ['src','data-src','data-original','data-lazy-src']) add(img.getAttribute(attr))
      for (const attr of ['srcset','data-srcset']) {
        let set = (img.getAttribute(attr) || '').trim()
        while (set) {
          const token = /^\S+/.exec(set)[0]
          add(token.replace(/,+$/,''))
          set = set.slice(token.length)
          // Descriptors end at the next comma. Commas inside a URL belong to the URL.
          if (!token.endsWith(',')) set = set.replace(/^[^,]*(?:,|$)/,'')
          set = set.replace(/^[\s,]+/,'')
        }
      }
    }
    for (const el of root.querySelectorAll('a[href], link[rel~=icon], meta[property="og:image"], meta[name="twitter:image"]')) {
      if (el.localName !== 'a' || /\.(?:jpe?g|png|gif|webp|svg|avif|bmp|ico|tiff?|heic|heif|jxl)(?:[?#]|$)/i.test(el.href)) add(el.href || el.content)
    }
    for (const svg of root.querySelectorAll('svg')) {
      if (svg.parentElement?.closest('svg')) continue
      const source = new XMLSerializer().serializeToString(svg)
      if (source.length < 500000) add('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source))
    }
  }
  // Sample each viewport so galleries that recycle their DOM are also collected.
  for (let step = 0; step < 12; step++) {
    candidates(document)
    yield 13 + step
    const scroller = document.scrollingElement
    if (!scroller || urls.size >= limit) break
    const before = scroller.scrollTop
    scroller.scrollTop += innerHeight * .9
    await wait(180)
    if (scroller.scrollTop === before) break
    if (step === 11 && scroller.scrollTop + innerHeight < scroller.scrollHeight) limited = true
  }
  await wait(320)
  candidates(document)
  yield 27
  const elements = document.getElementsByTagName('*')
  const count = Math.min(elements.length, 16000)
  for (let i = 0; i < count; i++) {
    const el = elements[i]
    if (!el) break
    if (el.shadowRoot) candidates(el.shadowRoot)
    const css = getComputedStyle(el).backgroundImage
    for (const match of css.matchAll(/url\(["']?(.*?)["']?\)/g)) add(match[1])
    if ((i + 1) % 1500 === 0) yield 27 + Math.floor(12 * (i + 1) / count)
  }
  if (elements.length > 16000) limited = true
  yield 39
  // Blob URLs cease to exist when the scan window closes.
  const result = []
  for (const url of urls) {
    if (!url.startsWith('blob:')) { result.push(url); continue }
    try {
      const response = await fetch(url)
      const blob = await response.blob()
      if (!blob.type.startsWith('image/') || embeddedBytes + blob.size * 1.4 > 8*1024*1024) { limited = true; continue }
      const data = await new Promise((resolve,reject)=>{
        const reader = new FileReader()
        reader.onload = ()=>resolve(reader.result)
        reader.onerror = reject
        reader.readAsDataURL(blob)
      })
      embeddedBytes += data.length
      result.push(data)
    } catch {}
  }
  return { urls:result, limited }
}
