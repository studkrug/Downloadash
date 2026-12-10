;(() => {
  Object.assign(T.ru, {
    'title-images':'Изображения','image-heading':'Изображения со страницы','image-find':'Найти',
    'image-url':'Вставьте ссылку на страницу','image-scanning':'Ищем изображения…',
    'image-empty':'На этой странице изображений не найдено.','image-invalid':'Введите ссылку на страницу HTTP или HTTPS.',
    'image-error':'Не удалось открыть страницу. Проверьте ссылку и доступ к сайту.',
    'image-count':'Найдено','image-limited':'Показана часть результатов.',
    'image-all':'Выбрать все','image-none':'Снять выбор','image-save':'Скачать выбранные',
    'image-saving':'Сохраняем файлы…','image-saved':'Сохранено','image-failed':'Не удалось скачать',
    'image-dir-error':'Не удалось сохранить файлы. Проверьте папку загрузок.',
    'image-reveal-partial':'В папке выделены файлы, которые остались на месте.',
    'image-reveal-folder':'Открыта папка сохранения. Выделить файлы не удалось.',
    'image-reveal-unavailable':'Не удалось открыть папку сохранения. Возможно, её переместили.',
    'image-no-preview':'Без миниатюры','image-done':'Скачано',
    'image-clear':'Очистить','image-formats':'Скачать по формату','image-total':'Все',
    'image-unknown':'Не определён','image-group-save':'Скачать все','image-preparing':'Проверяем изображения',
    'image-loading-page':'Открываем страницу','image-inspecting':'Анализируем страницу',
    'image-left':'осталось около','image-seconds':'с','image-minutes':'мин',
    'image-license':'Перед использованием файлов проверьте условия лицензии.'
  })
  Object.assign(T.en, {
    'title-images':'Images','image-heading':'Images from a page','image-find':'Find',
    'image-url':'Paste a page URL','image-scanning':'Looking for images…',
    'image-empty':'No images found on this page.','image-invalid':'Enter an HTTP or HTTPS page URL.',
    'image-error':'Could not open this page. Check the URL and site availability.',
    'image-count':'Found','image-limited':'Showing partial results.',
    'image-all':'Select all','image-none':'Clear selection','image-save':'Download selected',
    'image-saving':'Saving files…','image-saved':'Saved','image-failed':'Failed',
    'image-dir-error':'Could not save the files. Check the download folder.',
    'image-reveal-partial':'The files still in the folder are selected.',
    'image-reveal-folder':'The save folder is open. The files could not be selected.',
    'image-reveal-unavailable':'Could not open the save folder. It may have been moved.',
    'image-no-preview':'Preview unavailable','image-done':'Downloaded',
    'image-clear':'Clear','image-formats':'Download by format','image-total':'All',
    'image-unknown':'Unknown','image-group-save':'Download all','image-preparing':'Checking images',
    'image-loading-page':'Opening page','image-inspecting':'Scanning page',
    'image-left':'about','image-seconds':'s','image-minutes':'min',
    'image-license':'Check the license terms before using downloaded files.'
  })
  const el = id => document.getElementById(id)
  const input = el('image-url'), grid = el('image-grid'), selectAll = el('image-all'), save = el('image-save')
  let cards = [], stage = '', scanId = 0, limited = false, outcome = null
  let revealing = null
  let percent = 0, inspected = 0, previewStart = 0, clearing = null
  const formatCounts = new Map(), formatCells = new Map()
  const formatOrder = ['all','jpg','png','webp','svg','gif','avif','heic','jxl','tif','bmp','ico']
  const formatRank = type => formatOrder.includes(type)?formatOrder.indexOf(type):formatOrder.length
  const busy = () => stage === 'image-scanning' || stage === 'image-saving'
  const formatName = type => ({jpg:'JPEG',webp:'WebP',tif:'TIFF'})[type] || type.toUpperCase()

  function renderProgress() {
    const scanning = stage === 'image-scanning', checking = inspected < cards.length
    el('image-analysis').hidden = !scanning && !checking
    const track = el('image-progress')
    track.setAttribute('aria-valuenow',String(percent))
    track.firstElementChild.style.width = percent + '%'
    let label = t(percent >= 12 ? 'image-inspecting' : 'image-loading-page')
    if (checking) {
      label = t('image-preparing') + ' · ' + inspected + ' / ' + cards.length
      const elapsed = (performance.now()-previewStart)/1000
      if (inspected >= 3 && elapsed >= 1.5) {
        const seconds = Math.ceil(elapsed*(cards.length-inspected)/inspected)
        const eta = seconds < 60 ? seconds+' '+t('image-seconds') : Math.ceil(seconds/60)+' '+t('image-minutes')
        label += ' · '+t('image-left')+' '+eta+(lang === 'en'?' left':'')
      }
    }
    el('image-phase').textContent = label
    el('image-percent').textContent = percent + '%'
  }

  function renderFormats() {
    el('image-summary').hidden = !cards.length
    if (!cards.length) return
    const groups = [['all',cards.length],...formatCounts]
    for (const [type,total] of groups) {
      const unknown = type === 'unknown'
      let cell = formatCells.get(type)
      if (!cell) {
        cell = document.createElement(unknown?'div':'button')
        cell.className='image-format'
        cell.dataset.format = type
        cell.append(document.createElement('span'),document.createElement('strong'))
        if (!unknown) {
          cell.type = 'button'
          const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg'), use=document.createElementNS(ns,'use')
          use.setAttribute('href','#i-download'); svg.setAttribute('aria-hidden','true'); svg.append(use); cell.append(svg)
          cell.onclick = ()=>saveCards(type==='all'?cards:cards.filter(card=>card.type===type),type==='all'?undefined:type)
        }
        formatCells.set(type,cell)
        const list=el('image-formats')
        const next=Array.from(list.children).find(node=>formatRank(node.dataset.format)>formatRank(type))
        list.insertBefore(cell,next || null)
      }
      const label = type==='all'?t('image-total'):unknown?t('image-unknown'):formatName(type)
      cell.firstElementChild.textContent=label
      cell.children[1].textContent=String(total)
      cell.dataset.count=String(total)
      if (!unknown) {
        cell.disabled=busy() || (type!=='all' && inspected<cards.length)
        cell.title=t('image-group-save')+(type==='all'?'':' '+label)+' ('+total+')'
        cell.setAttribute('aria-label',cell.title)
      }
    }
  }
  function refresh() {
    const count = cards.filter(card=>card.check.checked).length
    selectAll.hidden = !cards.length
    selectAll.disabled = input.disabled = busy()
    el('image-clear').hidden = !cards.length && !input.value && !stage
    el('image-clear').disabled = stage === 'image-saving'
    el('image-find').disabled = busy() || !input.value.trim()
    selectAll.textContent = t(count === cards.length ? 'image-none' : 'image-all')
    save.disabled = busy() || !count
    save.textContent = t('image-save') + (count ? ' · ' + count : '')
    input.placeholder = t('image-url')
    input.setAttribute('aria-label', input.placeholder)
    let info = stage ? t(stage) : ''
    if (outcome) info = t('image-saved') + ' · ' + outcome.saved.length +
      (outcome.failed.length ? '   '+t('image-failed')+' · '+outcome.failed.length : '')
    else if (!stage && cards.length) info = t('image-count') + ' · ' + cards.length + (limited ? '. '+t('image-limited') : '')
    if (outcome?.revealNotice) info += ' · '+t(outcome.revealNotice)
    el('image-status').textContent = info
    el('image-convert').hidden = !outcome?.batchId
    el('image-reveal').hidden = !outcome?.batchId
    el('image-reveal').disabled = !!outcome && revealing===outcome
    renderProgress()
    renderFormats()
  }
  function describe(card) {
    card.detail.textContent = [card.size,card.error ? t('image-no-preview') : '',card.saved ? t('image-done') : '',card.failed ? t('image-failed') : ''].filter(Boolean).join(' · ')
  }
  function makeCard(item) {
    const node = document.createElement('label'), check = document.createElement('input')
    const thumb = document.createElement('span'), name = document.createElement('span'), detail = document.createElement('span')
    node.className = 'image-card'; check.type = 'checkbox'
    thumb.className = 'image-thumb'; name.className = 'image-name'; detail.className = 'image-detail'
    thumb.textContent = '…'
    name.textContent = name.title = item.label
    node.append(thumb,check,name,detail)
    check.onchange = refresh
    grid.append(node)
    return {id:item.id,check,thumb,name,detail}
  }
  async function preview(card, token) {
    let original
    try {
      const {bytes,type,name} = await desktop.invoke('preview-page-image',card.id)
      if (token !== scanId) return
      card.type=type
      card.size=formatName(type)
      card.name.textContent = card.name.title = name
      if (!bytes) { card.error=true; card.thumb.replaceChildren(); return }
      const mime = ({jpg:'jpeg',svg:'svg+xml',ico:'x-icon'})[type] || type
      original = URL.createObjectURL(new Blob([bytes],{type:'image/'+mime}))
      const image = new Image()
      image.src = original
      await image.decode()
      if (token !== scanId) return
      const w = image.naturalWidth, h = image.naturalHeight
      if (!w || !h) throw Error('empty-image')
      const scale = Math.min(1,320/w,220/h)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1,Math.round(w*scale)); canvas.height = Math.max(1,Math.round(h*scale))
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
      const reduced = await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
      if (token !== scanId || !reduced) return
      card.objectURL = URL.createObjectURL(reduced)
      const small = new Image(); small.src = card.objectURL; small.alt = ''
      card.thumb.replaceChildren(small)
      card.size = w + ' × ' + h + ' · ' + formatName(type)
    } catch { card.error = true; card.thumb.replaceChildren() }
    finally {
      if (original) URL.revokeObjectURL(original)
      if (token === scanId) {
        const key=card.type || 'unknown'
        formatCounts.set(key,(formatCounts.get(key)||0)+1)
        inspected++
        percent=50+Math.floor(50*inspected/cards.length)
        describe(card); renderProgress(); renderFormats()
      }
    }
  }
  async function previews(token) {
    let index = 0
    async function worker() {
      while (token === scanId && index < cards.length) await preview(cards[index++],token)
    }
    await Promise.all([worker(),worker(),worker()])
  }
  function showFolder(path) { el('image-folder').textContent = el('image-folder').title = path }
  function resetResults() {
    scanId++
    for (const card of cards) if (card.objectURL) URL.revokeObjectURL(card.objectURL)
    cards=[]; grid.replaceChildren(); formatCounts.clear(); formatCells.clear(); el('image-formats').replaceChildren()
    outcome=null; limited=false; percent=0; inspected=0; stage=''
  }
  el('image-clear').onclick = () => {
    if (stage==='image-saving') return
    resetResults()
    input.value=''
    const token=scanId
    clearing=desktop.invoke('clear-page-images').catch(()=>{
      if (scanId===token) {stage='image-error'; refresh()}
    })
    refresh(); input.focus()
  }
  desktop.on('page-images-progress',(_event,update)=>{
    if (stage!=='image-scanning' || update.token!==scanId) return
    percent=Math.max(percent,Math.min(45,update.percent))
    renderProgress()
  })
  input.oninput = refresh
  el('image-search').onsubmit = async event => {
    event.preventDefault()
    if (busy()) return
    let url
    try {
      const value = input.value.trim()
      url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : 'https://' + value)
      if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw Error()
    } catch { outcome = null; stage = 'image-invalid'; refresh(); return }
    resetResults()
    const token = scanId
    stage = 'image-scanning'; refresh()
    try {
      if (clearing) await clearing
      if (token!==scanId) return
      const result = await desktop.invoke('scan-page-images',url.href,token)
      if (token!==scanId) return
      cards = result.items.map(makeCard); limited = result.limited
      percent=cards.length?50:100; previewStart=performance.now()
      stage = cards.length ? '' : 'image-empty'
      void previews(token)
    } catch { if(token!==scanId)return; stage = 'image-error' }
    refresh()
  }
  selectAll.onclick = () => {
    const checked = cards.some(card=>!card.check.checked)
    for (const card of cards) card.check.checked = checked
    refresh()
  }
  save.onclick = () => saveCards(cards.filter(card=>card.check.checked))
  async function saveCards(selected,expectedType) {
    if (busy() || !selected.length) return
    outcome = null; stage = 'image-saving'
    for (const card of cards) card.check.disabled = true
    refresh()
    try {
      outcome = await desktop.invoke('save-page-images',selected.map(card=>card.id),expectedType)
      const saved = new Set(outcome.saved)
      for (const card of selected) {
        card.failed = !saved.has(card.id)
        if (!card.failed) { card.saved = true; card.check.checked = false }
        describe(card)
      }
      stage = ''
      if (el('screen-history').classList.contains('active')) loadHistory()
    } catch { stage = 'image-dir-error' }
    for (const card of cards) card.check.disabled = false
    refresh()
  }
  el('image-convert').onclick = () => { if(outcome?.batchId) converterUI.open('batch',outcome.batchId) }
  el('image-reveal').onclick = async () => {
    const batch=outcome
    if (!batch?.batchId || revealing===batch) return
    revealing=batch
    refresh()
    const result=await desktop.invoke('reveal-saved-images',batch.batchId).catch(()=>'unavailable')
    if (revealing===batch) revealing=null
    if (batch!==outcome) return
    batch.revealNotice=result==='selected'?'':'image-reveal-'+result
    refresh()
  }
  el('image-open').onclick = async () => {
    if (!await desktop.invoke('open-folder').catch(()=>false)) {
      el('image-status').textContent=t('folder-unavailable')
    }
  }
  document.addEventListener('downloadash-images-open',()=>desktop.invoke('get-download-path').then(showFolder))
  document.addEventListener('downloadash-language',()=>{ cards.forEach(describe); refresh() })
  applyLang()
})()
