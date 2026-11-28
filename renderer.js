const desktop = window.downloadash

// ─── i18n ────────────────────────────────────────────────────────────────
const T = {
  ru: {
    "paste-links": "Вставьте ссылку или список ссылок",
    "in-list": "Очередь",
    "add": "Добавить в очередь",
    "queued": "В очереди",
    "downloading": "Скачивается",
    "stop": "Отменить",
    "drag-tip": "Перетащите файл в монтажную программу или папку",
    "drag-failed": "Не удалось перетащить файл. Проверьте, что он остался в папке загрузки.",
    "reveal-file": "Показать в папке",
    "remove": "Убрать из очереди",
    "open-failed": "Не удалось показать файл в Проводнике. Проверьте папку загрузки.",
    "unreadable-file": "Не удалось прочитать медиафайл. Чтобы скачать его заново, выберите другую папку загрузки и нажмите «Повторить».",
    "download-all": "Скачать всё",
    "empty-title": "Очередь пуста",
    "duplicates": "Уже в очереди",
    "unsupported": "Проверьте ссылки",
    "overflow": "Очередь заполнена",
    "help-title": "Как скачать видео",
    "guide-add": "Добавьте ссылки",
    "guide-add-body": "Вставьте одну ссылку или сразу несколько в поле «Загрузки». Нажмите плюс или Enter. Для каждой ссылки появится карточка.",
    "guide-format": "Выберите формат",
    "guide-format-body": "Видео выбрано сразу. Рядом можно выбрать формат и включить субтитры, если они есть у ролика. Для звука выберите «Аудио», затем MP3, M4A или WAV.",
    "guide-download": "Начните загрузку",
    "guide-download-body": "Нажмите «Скачать» у ролика или «Скачать всё» над очередью. Процент и зелёная полоска покажут ход загрузки. «Отменить» остановит только этот ролик.",
    "guide-file": "Заберите файл",
    "guide-file-body": "Когда появится «Скачано», потяните за название или «Перетащить файл» в монтажную программу или папку. «Показать в папке» выделит файл в Проводнике.",
    "minimize": "Свернуть",
    "maximize": "Развернуть / восстановить",
    "dark": "Тёмная тема",
    "light": "Светлая тема",

    'load-type':'Тип загрузки','video-format':'Формат видео','auto-format':'Авто','uncompressed':'Без сжатия','drag-file':'Перетащить файл','mode-video':'Видео','mode-audio':'Аудио','audio-format':'Формат аудио','vimeo-title':'Vimeo запрашивает вход','dismiss':'Закрыть','vimeo-how':'Если у вас есть доступ к ролику, выберите Vimeo в настройках и импортируйте свой файл сессии. Затем повторите загрузку.',
    'label-links':'Ссылки','btn-clear':'Очистить','btn-start':'Скачать','btn-row-download':'скачать',
    'row-cancel':'Отменить загрузку','row-cancelling':'Отмена…','row-cancelled':'Отменено','row-retry':'Повторить',
    'row-done':'Скачано','row-error':'Ошибка','row-login':'Требуется вход',
    'row-vimeo-help':'Vimeo требует входа. Обновите авторизацию в настройках и повторите загрузку.',
    'row-stop-failed':'Не удалось остановить загрузку. Попробуйте ещё раз.',
    'queue-video':'Скачано видео','queue-audio':'Скачано аудиофайлов','queue-cancelled':'Отменено','queue-errors':'Ошибок',
    'queue-single-cancel':'Загрузка отменена',
    'queue-low-disk':'Для загрузки требуется как минимум 1 ГБ свободного места.','queue-invalid':'Проверьте отмеченные ссылки.',
    'label-location':'Расположение','btn-change':'Изменить','btn-open':'Открыть папку',
    'label-params':'Параметры','plabel-quality':'Разрешение','plabel-codec':'Кодек',
    'quality-best':'Максимальное','chk-audio':'Только аудио','chk-subtitles':'Субтитры',
    'title-settings':'Настройки','label-browser':'Сессия сервиса','browser-desc':'Для роликов, доступных после входа, выберите сервис и свой файл cookies.txt в формате Netscape.',
    'btn-import-session':'Импортировать','btn-remove-session':'Удалить сессию','title-downloads':'Загрузки',
    'cookies-working':'Открываем файл…','cookies-saved':'Сессия сохранена для выбранного сервиса.','cookies-empty':'Для этого сервиса сессия не сохранена.',
    'cookies-no-match':'В файле нет действующих записей выбранного сервиса.','cookies-failed':'Не удалось прочитать файл или защитить сессию средствами Windows.',
    'cookies-warning':'Не удалось обработать сохранённую сессию. При необходимости импортируйте свой файл заново.','cookies-busy':'Дождитесь окончания текущей загрузки.',
    'label-folder':'Папка загрузок','folder-desc':'Куда загружаются объекты?',
    'label-theme':'Тема приложения','label-lang':'Язык',
    'title-history':'История','m-done':'Готово','m-errors':'Ошибки','m-total':'Всего скачано',
    'h-file':'Файл','h-time':'Дата и время','history-more':'Показать ещё','history-read-error':'Не удалось прочитать историю. Откройте раздел ещё раз.','history-clear-error':'Не удалось очистить историю. Попробуйте ещё раз.','history-write-error':'Не удалось сохранить одну из записей истории.','h-size':'Размер','h-empty':'Пока пусто — скачанные файлы появятся здесь.','btn-history-clear':'Очистить историю',
    'title-about':'О программе','about-sub':'Сохраняйте видео и аудио по ссылкам из YouTube, Vimeo, Instagram, Pinterest и ВКонтакте.',
    'about-welcome':'Как скачать видео','about-release':'Что нового',
    'about-license':'Лицензия MIT','about-disclaimer':'Дисклеймер','about-thirdparty':'Сторонние компоненты',
    'about-stack':'Использует yt-dlp, FFmpeg, Deno, Electron','about-studio':'Производство «Студия Круг» · 2026',
    'status-busy':'Уже идёт скачивание.','preparing':'Подготовка...','merging':'Объединение...','queue-of':' из ',
    'update-checking':'Проверяем обновления…','update-downloading':'Загружается обновление…',
    'update-ready':'Обновление готово. Нажмите, чтобы установить.','update-failed':'Обновление недоступно. Нажмите, чтобы повторить.',
  },
  en: {
    "paste-links": "Paste a link or a list of links",
    "in-list": "Queue",
    "add": "Add to queue",
    "queued": "Queued",
    "downloading": "Downloading",
    "stop": "Cancel",
    "drag-tip": "Drag the file into your editor or a folder",
    "drag-failed": "Could not drag the file. Check that it is still in the download folder.",
    "reveal-file": "Show in folder",
    "remove": "Remove from queue",
    "open-failed": "Could not show the file in Explorer. Check the download folder.",
    "unreadable-file": "The media file could not be read. To download a new copy, choose a different download folder and click Retry.",
    "download-all": "Download all",
    "empty-title": "Queue is empty",
    "duplicates": "Already in queue",
    "unsupported": "Check these links",
    "overflow": "Queue full",
    "help-title": "How to download",
    "guide-add": "Add your links",
    "guide-add-body": "Paste one link or a list into the field on Downloads. Press the plus button or Enter. Each link gets its own card.",
    "guide-format": "Choose a format",
    "guide-format-body": "Video is selected by default. Pick a format and turn on subtitles if the video has them. For sound only, choose Audio, then MP3, M4A or WAV.",
    "guide-download": "Start the download",
    "guide-download-body": "Choose Download on a card or Download all above the queue. The percentage and green bar show progress. Cancel stops only that item.",
    "guide-file": "Use the file",
    "guide-file-body": "Once Downloaded appears, drag the title or Drag file into an editor or folder. Show in folder selects the file in File Explorer.",
    "minimize": "Minimize",
    "maximize": "Maximize / restore",
    "dark": "Dark theme",
    "light": "Light theme",

    'load-type':'Download type','video-format':'Video format','auto-format':'Auto','uncompressed':'Uncompressed','drag-file':'Drag file','mode-video':'Video','mode-audio':'Audio','audio-format':'Audio format','vimeo-title':'Vimeo requests sign-in','dismiss':'Dismiss','vimeo-how':'If your account can access this video, select Vimeo in Settings, import your session file and retry.',
    'label-links':'Links','btn-clear':'Clear','btn-start':'Download','btn-row-download':'download',
    'row-cancel':'Cancel download','row-cancelling':'Cancelling…','row-cancelled':'Cancelled','row-retry':'Retry',
    'row-done':'Downloaded','row-error':'Error','row-login':'Sign-in required',
    'row-vimeo-help':'Vimeo requires sign-in. Refresh authorization in Settings, then retry the download.',
    'row-stop-failed':'The download could not be stopped. Try again.',
    'queue-video':'Videos downloaded','queue-audio':'Audio files downloaded','queue-cancelled':'Cancelled','queue-errors':'Errors',
    'queue-single-cancel':'Download cancelled',
    'queue-low-disk':'Downloads need at least 1 GB of free space.','queue-invalid':'Check the highlighted links.',
    'label-location':'Location','btn-change':'Change','btn-open':'Open folder',
    'label-params':'Parameters','plabel-quality':'Resolution','plabel-codec':'Codec',
    'quality-best':'Best','chk-audio':'Audio only','chk-subtitles':'Subtitles',
    'title-settings':'Settings','label-browser':'Service session','browser-desc':'For videos that require sign-in, select the service and your own Netscape cookies.txt file.',
    'btn-import-session':'Import','btn-remove-session':'Remove session','title-downloads':'Downloads',
    'cookies-working':'Opening file…','cookies-saved':'Session saved for this service.','cookies-empty':'No session saved for this service.',
    'cookies-no-match':'The file has no valid entries for this service.','cookies-failed':'Could not read the file or protect the session with Windows.',
    'cookies-warning':'Could not process a saved session. Import your file again if needed.','cookies-busy':'Wait for the current download to finish.',
    'label-folder':'Download folder','folder-desc':'Where are files saved?',
    'label-theme':'App theme','label-lang':'Language',
    'title-history':'History','m-done':'Done','m-errors':'Errors','m-total':'Total downloaded',
    'h-file':'File','h-time':'Date and time','history-more':'Show more','history-read-error':'Could not read history. Reopen this section to retry.','history-clear-error':'Could not clear history. Please try again.','history-write-error':'A download could not be added to history.','h-size':'Size','h-empty':'Empty for now — downloaded files will appear here.','btn-history-clear':'Clear history',
    'title-about':'About','about-sub':'Save video and audio from YouTube, Vimeo, Instagram, Pinterest and VK.',
    'about-welcome':'How to download','about-release':'What\'s new',
    'about-license':'MIT License','about-disclaimer':'Disclaimer','about-thirdparty':'Third-party components',
    'about-stack':'Uses yt-dlp, FFmpeg, Deno, Electron','about-studio':'Made by Studio Krug · 2026',
    'status-busy':'Download already in progress.','preparing':'Preparing...','merging':'Merging...','queue-of':' of ',
    'update-checking':'Checking for updates…','update-downloading':'Downloading update…',
    'update-ready':'Update ready. Click to install.','update-failed':'Update unavailable. Click to retry.',
  }
}
let lang = 'ru'
function t(key){ return (T[lang] && T[lang][key]) || T.ru[key] || key }

function applyLang(){
  document.querySelectorAll('[data-i18n]').forEach(el=>{
    el.textContent = t(el.getAttribute('data-i18n'))
  })
  document.documentElement.lang=lang
  for(const [id,key] of [['link-input','paste-links'],['queue-add','add'],['btn-choose-folder','btn-change']]){
    const el=document.getElementById(id)
    el.title=t(key); el.setAttribute('aria-label',t(key))
    if(id==='link-input') el.placeholder=t(key)
  }
  for(const b of document.querySelectorAll('.rail-btn')) b.title=t(b.dataset.screen==='home'?'title-downloads':'title-'+b.dataset.screen)
  for(const b of document.querySelectorAll('[data-theme-val]')) {
    b.title=t(b.dataset.themeVal)
    b.setAttribute('aria-label',b.title)
  }
  for(const [id,key] of [['win-min','minimize'],['win-max','maximize'],['win-close','dismiss'],['doc-close','dismiss']]){
    const button=document.getElementById(id)
    button.title=t(key)
    button.setAttribute('aria-label',t(key))
  }
  for(const [id,key] of [['quality-select','plabel-quality'],['format-select','video-format'],['audio-format-select','audio-format'],['session-service','label-browser']]) {
    document.getElementById(id).setAttribute('aria-label',t(key))
  }
  updateImportMessage()
  renderSession()
  renderUpdateStatus()
  queueItems.forEach(entry=>setRowState(entry,entry.state))
  renderQueueStatus()
  renderTotal()
  for(const el of document.querySelectorAll('.h-size[data-bytes]')) el.textContent=displaySize(Number(el.dataset.bytes))
  for(const el of historyList.querySelectorAll('time')) el.textContent=formatHistoryDate(Number(el.dataset.finished))
  for(const b of document.querySelectorAll('[data-lang],[data-lang-val]')){
    const active=(b.dataset.lang||b.dataset.langVal)===lang
    b.classList.toggle(b.dataset.lang?'active':'on', active)
    b.setAttribute('aria-pressed',String(active))
  }
}

// ─── Роутер экранов ────────────────────────────────────────────────────────
function showScreen(name){
  if(name==='history') loadHistory()
  dismissTitle()
  document.querySelectorAll('.screen').forEach(s=> s.classList.toggle('active', s.id==='screen-'+name))
  document.querySelectorAll('.rail-btn').forEach(b=>{
    b.classList.toggle('active',b.dataset.screen===name)
    if(b.dataset.screen===name)b.setAttribute('aria-current','page')
    else b.removeAttribute('aria-current')
  })
}
document.querySelectorAll('.rail-btn').forEach(b=>{
  b.addEventListener('click', ()=> showScreen(b.dataset.screen))
})

// ─── Кнопки окна ───────────────────────────────────────────────────────────
document.getElementById('win-min').addEventListener('click', ()=> desktop.send('window-minimize'))
document.getElementById('win-max').addEventListener('click', ()=> desktop.send('window-maximize'))
document.getElementById('win-close').addEventListener('click', ()=> desktop.send('window-close'))

// ─── Платформенные иконки (шапка + онбординг) ──────────────────────────────
const PLATFORMS = ['instagram_white.svg','youtube_white.svg','pinterest_white.svg','vimeo_white.svg','vk_white.svg']
;(function fillPlatforms(){
  const row = document.getElementById('pf-row')

  PLATFORMS.forEach(src=>{
    const i=document.createElement('img'); i.className='pf'; i.src=src; i.onerror=function(){this.style.display='none'}
    row.appendChild(i)

  })
})()




// ─── DOM ───────────────────────────────────────────────────────────────────
const btnStart = document.getElementById('btn-start')
const folderDisplay = document.getElementById('folder-display')
const folderDisplay2 = document.getElementById('folder-display-2')
const btnCookies = document.getElementById('btn-cookies')
let refreshingCookiesUI = false
const sessionService = document.getElementById('session-service')
const removeSession = document.getElementById('btn-remove-session')
let savedSessions = [], sessionFeedback = ''
const queueList = document.getElementById('queue-list')
const queueCountEl = document.getElementById('queue-count')
const queueStatus = document.getElementById('queue-status')
const historyList = document.getElementById('history-list')
const historyOkEl = document.getElementById('history-ok')
const historyErrEl = document.getElementById('history-err')
const historyTotalEl = document.getElementById('history-total')

const MAX_QUEUE = 200
let queueItems = []
let activeQueue = []
let lastSummary = null, queueErrorKey = ''
let uiBusy = false
let historyBytes = 0, historyCursor = null, historyRequest = 0, historyWriteFailed = false

// ─── Инициализация настроек ────────────────────────────────────────────────
desktop.invoke('get-download-path').then(p=>{ folderDisplay.textContent=p; folderDisplay2.textContent=p })
desktop.invoke('get-sessions').then(state=>{savedSessions=state.sites; if(state.warning) sessionFeedback='cookies-warning'; renderSession()})
desktop.invoke('get-quality').then(q=>{
  document.getElementById('quality-select').value=q?.quality||'best'
  document.getElementById('format-select').value=q?.format||'h264'
  document.getElementById('audio-format-select').value=q?.audioFormat||'mp3'
})
desktop.invoke('get-lang').then(l=>{ lang=l||'ru'; applyLang() })

// ─── Тема ──────────────────────────────────────────────────────────────────
let theme='dark'
function applyTheme(){
  document.documentElement.setAttribute('data-theme', theme)
  document.querySelectorAll('[data-theme-val]').forEach(b=>{
    const on=b.dataset.themeVal===theme
    b.classList.toggle('on',on); b.setAttribute('aria-pressed',String(on))
  })
}
function setTheme(next){ theme=next; desktop.send('set-theme',theme); applyTheme() }
desktop.invoke('get-theme').then(tm=>{ theme=(tm==='light'?'light':'dark'); applyTheme() })
document.querySelectorAll('[data-theme-val]').forEach(b=> b.addEventListener('click', ()=> setTheme(b.dataset.themeVal)))

// ─── Язык ──────────────────────────────────────────────────────────────────
function pickLang(l){ lang=l; desktop.send('set-lang',lang); applyLang() }
document.querySelectorAll('.lang-btn').forEach(b=> b.addEventListener('click', ()=> pickLang(b.dataset.lang)))
document.querySelectorAll('#lang-seg button').forEach(b=> b.addEventListener('click', ()=> pickLang(b.dataset.langVal)))

// ─── Очередь ───────────────────────────────────────────────────────────────
const linkInput = document.getElementById('link-input')
const addButton = document.getElementById('queue-add')
const {isSupportedUrl} = desktop
let importResult = null

function updateImportMessage(){
  const el=document.getElementById('import-feedback')
  if(!importResult){ el.textContent=''; return }
  const {duplicates,invalid,overflow}=importResult
  el.textContent=[[duplicates,'duplicates'],[invalid,'unsupported'],[overflow,'overflow']]
    .filter(([count])=>count).map(([count,key])=>t(key)+' · '+count).join('   /   ')
}

function importLinks(){
  const tokens=linkInput.value.trim().split(/\s+/).filter(Boolean)
  if(!tokens.length) return
  let duplicates=0,invalid=0,overflow=0
  const remainder=[]
  const known=new Set(queueItems.map(entry=>entry.url))
  for(const text of tokens){
    let url
    try { url=new URL(text) } catch { invalid++; remainder.push(text); continue }
    if(url.username||url.password||!isSupportedUrl(url.href)){ invalid++; remainder.push(text); continue }
    if(known.has(url.href)){ duplicates++;continue }
    if(queueItems.length>=MAX_QUEUE){overflow++;remainder.push(text);continue}
    known.add(url.href)
    addCard(url)
  }
  linkInput.value=remainder.join('\n')
  addButton.disabled=!linkInput.value.trim()
  importResult={duplicates,invalid,overflow}
  updateImportMessage()
  updateRowControls()
  linkInput.focus()
}

addButton.onclick=importLinks
linkInput.addEventListener('input',()=>{addButton.disabled=!linkInput.value.trim();importResult=null;updateImportMessage()})
linkInput.addEventListener('keydown',e=>{if(e.key==='Enter' && !e.shiftKey && !e.isComposing){e.preventDefault();importLinks()}})

const videoLabels = { h264:'MP4 · H.264', h265:'MP4 · H.265', webm:'WebM · VP9' }
const audioLabels = { mp3:'MP3', m4a:'M4A', wav:'WAV · PCM' }

const titleTip = document.getElementById('title-tip')
let titleTimer, tipOwner
function dismissTitle(){
  clearTimeout(titleTimer)
  if(titleTip.matches(':popover-open')) titleTip.hidePopover()
  if(tipOwner) tipOwner.removeAttribute('aria-describedby')
  tipOwner=null
}
function queueTitle(heading,delay){
  dismissTitle()
  if(heading.scrollWidth<=heading.clientWidth && !heading.dataset.full.startsWith('http')) return
  tipOwner=heading
  titleTimer=setTimeout(()=>{
    if(tipOwner!==heading || !heading.isConnected || document.querySelector('select:open')) return
    const anchor=heading.getBoundingClientRect()
    const viewport=heading.closest('.queue-viewport').getBoundingClientRect()
    if(anchor.bottom<=viewport.top || anchor.top>=viewport.bottom) return
    titleTip.textContent=heading.dataset.full
    titleTip.showPopover()
    heading.setAttribute('aria-describedby','title-tip')
    const box=titleTip.getBoundingClientRect()
    const below=anchor.bottom+4
    const y=below+box.height<=innerHeight-8?below:anchor.top-box.height-4
    titleTip.style.left=Math.max(8,Math.min(anchor.left,innerWidth-box.width-8))+'px'
    titleTip.style.top=Math.max(8,Math.min(y,innerHeight-box.height-8))+'px'
  },delay)
}
function placePicker(select){
  const rect=select.getBoundingClientRect()
  const edge=8, gap=4
  const width=Math.min(innerWidth-2*edge,Math.max(rect.width,144))
  const desired=select.options.length*31+10
  const below=innerHeight-edge-rect.bottom-gap, above=rect.top-gap-edge
  const up=below<desired && above>below
  const height=Math.min(desired,Math.max(1,up?above:below))
  const coords={x:Math.max(edge,Math.min(innerWidth-width-edge,rect.left)),y:up?rect.top-gap-height:rect.bottom+gap,w:width,h:height}
  for(const [key,value] of Object.entries(coords)) select.style.setProperty('--picker-'+key,value+'px')
}
function alignOverlays(){
  const focused=tipOwner && tipOwner===document.activeElement && tipOwner.matches(':focus-visible')?tipOwner:null
  dismissTitle()
  const select=document.querySelector('.format-field select:open')
  if(select) placePicker(select)
  else if(focused) queueTitle(focused,0)
}
document.addEventListener('pointerdown',dismissTitle,true)
document.addEventListener('keydown',e=>{if(e.key==='Escape')dismissTitle()})
window.addEventListener('resize',alignOverlays)
window.addEventListener('scroll',alignOverlays,true)

function updateHeading(entry){
  const label=entry.title||entry.url
  entry.heading.textContent=entry.title||entry.url.replace(/^https?:\/\/(?:www\.)?/,'')
  entry.heading.dataset.full=label
  entry.heading.setAttribute('aria-label',label)
  if(tipOwner===entry.heading && titleTip.matches(':popover-open')) titleTip.textContent=label
}

function renderFormats(entry){
  const select=entry.select
  const ids=entry.audioOnly?Object.keys(audioLabels):entry.formats
  const optionKey=lang+'/'+ids.join(',')
  if(select.dataset.options!==optionKey){
    select.replaceChildren(...ids.map(id=>new Option(id==='auto'?t('auto-format'):audioLabels[id]||videoLabels[id],id)))
    select.dataset.options=optionKey
    if(select.isConnected && select.getClientRects().length) placePicker(select)
  }
  select.value=entry.audioOnly?entry.audioFormat:entry.format
  select.disabled=uiBusy||ids.length<2
  select.setAttribute('aria-label',t(entry.audioOnly?'audio-format':'video-format'))
  entry.el.querySelector('.subs').hidden=entry.audioOnly
  entry.el.querySelector('.format-note').hidden=!entry.audioOnly||entry.audioFormat!=='wav'
}

function applyCardPreview(entry, info){
  if(!info || !entry.el.isConnected) return
  if(info.title && !entry.title){ entry.title=info.title; updateHeading(entry) }
  if(info.thumbnail && /^data:image\/(?:png|jpeg|webp);base64,/.test(info.thumbnail)){
    const img=entry.el.querySelector('.cover img')
    if(img.getAttribute('src')!==info.thumbnail){
      img.onload=()=>{img.hidden=false}
      img.src=info.thumbnail
    }
  }
  if(Array.isArray(info.formats)){
    entry.available=Object.keys(videoLabels).filter(id=>info.formats.includes(id))
    if(!activeQueue.includes(entry)) applyAvailableFormats(entry)
  }
}

function applyAvailableFormats(entry){
  if(!entry.available?.length) return
  entry.formats=entry.available
  if(!entry.formats.includes(entry.format)){
    entry.format=entry.formats[0]
    entry.formatExplicit=false
  }
  renderFormats(entry)
}

desktop.on('link-preview',(_event,info)=>{
  const entry=queueItems.find(item=>item.url===info.url)
  if(entry) applyCardPreview(entry,info)
})

function addCard(url){
  const el=document.getElementById('card-template').content.firstElementChild.cloneNode(true)
  const get=selector=>el.querySelector(selector)
  const host=url.hostname.toLowerCase()
  const source=/youtu/.test(host)?'YouTube':/vimeo/.test(host)?'Vimeo':/instag/.test(host)?'Instagram':/pinterest|pin\.it/.test(host)?'Pinterest':'VK'
  const preferred=document.getElementById('format-select').value||'h264'
  const entry={el,url:url.href,source,title:'',state:'queued',audioOnly:false,subtitles:false,
    format:preferred,formats:[preferred],formatExplicit:false,audioFormat:document.getElementById('audio-format-select').value||'mp3',
    heading:get('.qtitle'),meta:get('.qmeta'),slot:get('.qslot'),fill:get('.qfill'),track:get('.qtrack'),note:get('.qnote'),
    select:get('.format-field select'),percent:null}
  el.querySelectorAll('[data-i18n]').forEach(node=>node.textContent=t(node.dataset.i18n))
  el.querySelectorAll('[data-mode]').forEach(button=>button.onclick=()=>{
    entry.audioOnly=button.dataset.mode==='audio'
    setRowState(entry,entry.state)
  })
  get('.subs').onclick=()=>{entry.subtitles=!entry.subtitles;setRowState(entry,entry.state)}
  entry.select.addEventListener('change',()=>{
    if(entry.audioOnly) entry.audioFormat=entry.select.value
    else { entry.format=entry.select.value; entry.formatExplicit=true }
    renderFormats(entry)
  })
  for(const name of ['pointerdown','keydown','focus']) entry.select.addEventListener(name,()=>placePicker(entry.select))
  entry.heading.addEventListener('pointerenter',()=>queueTitle(entry.heading,400))
  entry.heading.addEventListener('focus',()=>queueTitle(entry.heading,0))
  entry.heading.addEventListener('pointerleave',dismissTitle)
  entry.heading.addEventListener('blur',dismissTitle)
  get('.remove-link').onclick=()=>{
    dismissTitle()
    queueItems=queueItems.filter(other=>other!==entry);el.remove();updateRowControls()
  }
  get('.qnote button').onclick=()=>{vimeoTip.hidden=true;showScreen('settings')}
  const dragFile=async event=>{
    event.preventDefault()
    if(entry.state!=='done' || !entry.canOpen) return
    dismissTitle()
    const started=await desktop.invoke('drag-download',entry.itemId).catch(()=>false)
    entry.fileError=started?'':'drag-failed'
    setRowState(entry,entry.state)
  }
  get('.file-grip').ondragstart=dragFile
  get('.drag-handle').ondragstart=dragFile
  entry.slot.onclick=async()=>{
    if(entry.state==='active'){
      setRowState(entry,'cancelling')
      desktop.send('cancel-download',entry.itemId)
    }else if(entry.state==='done'){
      const revealed=await desktop.invoke('reveal-download',entry.itemId).catch(()=>false)
      entry.fileError=revealed?'':'open-failed'
      setRowState(entry,'done')
    }else startDownload([entry])
  }
  queueItems.push(entry)
  queueList.append(el)
  setRowState(entry,'queued')
  desktop.invoke('get-link-info',entry.url).then(info=>applyCardPreview(entry,info)).catch(()=>{})
}

const rowStates={queued:'queued',active:'downloading',cancelling:'row-cancelling',cancelled:'row-cancelled',
  done:'row-done',error:'row-error','vimeo-login-required':'row-login'}
function setRowState(entry,state){
  entry.state=state
  const {el,slot}=entry
  const find=selector=>el.querySelector(selector)
  const done=state==='done', login=state==='vimeo-login-required'
  el.className='qrow st-'+state
  updateHeading(entry)
  const draggable=done && !!entry.canOpen
  for(const grip of [find('.file-grip'),find('.drag-handle')]){
    grip.draggable=draggable
    grip.title=draggable?t('drag-tip'):''
  }
  find('.drag-handle').hidden=!draggable
  const size=entry.bytes && done?displaySize(entry.bytes):''
  const stateLabel=done?entry.extension?.toUpperCase():state==='active' && entry.percent!==null?entry.percent+'%':t(rowStates[state])
  entry.meta.textContent=[entry.source,stateLabel,size].filter(Boolean).join(' · ')
  find('.row-options').hidden=done
  find('.final-mode').hidden=!done
  find('.mode-switch').setAttribute('aria-label',t('load-type'))
  for(const b of el.querySelectorAll('[data-mode]')){
    b.setAttribute('aria-pressed',String((b.dataset.mode==='audio')===entry.audioOnly))
    b.disabled=uiBusy
  }
  renderFormats(entry)
  find('.subs').setAttribute('aria-checked',String(entry.subtitles&&!entry.audioOnly))
  find('.subs').disabled=uiBusy||entry.audioOnly
  find('.remove-link').disabled=uiBusy
  find('.remove-link').title=t('remove')
  find('.remove-link').setAttribute('aria-label',t('remove'))
  const key=done?(entry.canOpen?'reveal-file':'row-done'):state==='queued'?'btn-start':
    state==='active'?'stop':state==='cancelling'?'row-cancelling':'row-retry'
  slot.textContent=t(key)
  slot.disabled=done?!entry.canOpen:state==='cancelling'||refreshingCookiesUI||(uiBusy && state!=='active')
  find('.qprogress').hidden=state!=='active' && state!=='cancelling'
  entry.track.setAttribute('aria-label',t('downloading')+' · '+(entry.title||entry.url))
  const unreadable=state==='error' && entry.unreadableFile
  entry.note.hidden=!(login||unreadable||entry.fileError||entry.stopFailed)
  find('.qnote span').textContent=login?t('row-vimeo-help'):unreadable?t('unreadable-file')+' '+unreadable:
    entry.fileError?t(entry.fileError):entry.stopFailed?t('row-stop-failed'):''
  find('.qnote button').hidden=!login
}

function updateRowControls(){
  queueCountEl.textContent=queueItems.length
  document.getElementById('empty-queue').hidden=!!queueItems.length
  document.getElementById('btn-clear').hidden=!queueItems.length
  btnStart.hidden=queueItems.filter(e=>e.state!=='done').length<2
  btnStart.disabled=uiBusy||refreshingCookiesUI
  queueItems.forEach(e=>setRowState(e,e.state))
}
document.getElementById('btn-clear').onclick=()=>{
  if(uiBusy)return
  dismissTitle()
  queueList.replaceChildren();queueItems=[];lastSummary=null;queueErrorKey='';importResult=null
  renderQueueStatus();updateImportMessage();updateRowControls()
}
// ─── Прогресс (per-row) ────────────────────────────────────────────────────
let activeEntry=null, currentBytes=0
function setRowProgress(entry, percent){
  entry.percent=percent
  entry.fill.style.width=(percent??0)+'%'
  if(percent===null) entry.track.removeAttribute('aria-valuenow')
  else entry.track.setAttribute('aria-valuenow',String(percent))
  if(entry.state==='active' && percent!==null) entry.meta.textContent=entry.source+' · '+percent+'%'
}
function parseProgress(text){
  const m=text.match(/^\[download\]\s+(\d+(?:\.\d+)?)%(?:\s+of\s+~?\s*(\d+(?:\.\d+)?)([KMGT]?i?B))?/i)
  return m ? {percent:Math.min(100,Math.round(Number(m[1]))),bytes:m[2]?toBytes(Number(m[2]),m[3]):null} : null
}
function toBytes(val,unit){ const u={B:1,KiB:1024,MiB:1048576,GiB:1073741824,KB:1000,MB:1e6,GB:1e9}; return val*(u[unit]||0) }
function setDownloading(on){
  uiBusy=on
  btnStart.disabled=on
  renderSession()
  document.getElementById('btn-clear').disabled=on
  for(const id of ['quality-select','format-select','audio-format-select']) document.getElementById(id).disabled=on

  updateRowControls()
}

// ─── Браузер / качество ────────────────────────────────────────────────────
sessionService.onchange=()=>{sessionFeedback=''; renderSession()}
function saveQualitySettings(){
  desktop.send('set-quality', {
    quality:document.getElementById('quality-select').value,
    format:document.getElementById('format-select').value,
    audioFormat:document.getElementById('audio-format-select').value
  })
}
for(const id of ['quality-select','format-select','audio-format-select'])
  document.getElementById(id).addEventListener('change', saveQualitySettings)

// ─── Папка ─────────────────────────────────────────────────────────────────
async function chooseFolder(){ const r=await desktop.invoke('choose-folder'); if(r){ folderDisplay.textContent=r; folderDisplay2.textContent=r } }
document.getElementById('btn-choose-folder').addEventListener('click', chooseFolder)
document.getElementById('btn-choose-folder-2').addEventListener('click', chooseFolder)
document.getElementById('btn-folder').addEventListener('click', ()=> desktop.send('open-folder'))

// ─── Куки / Обновить ───────────────────────────────────────────────────────
function renderSession(){
  const saved=savedSessions.includes(sessionService.value)
  btnCookies.disabled=removeSession.disabled=sessionService.disabled=refreshingCookiesUI||uiBusy
  removeSession.hidden=!saved
  document.getElementById('cookies-feedback').textContent=t(sessionFeedback || (saved?'cookies-saved':'cookies-empty'))
}
function changeSession(action){
  if(refreshingCookiesUI || uiBusy) return
  refreshingCookiesUI=true
  sessionFeedback=action==='import'?'cookies-working':''
  renderSession()
  updateRowControls()
  desktop.send('update-cookies',sessionService.value,action)
}
btnCookies.onclick=()=>changeSession('import')
removeSession.onclick=()=>changeSession('remove')
desktop.on('cookies-result',(_event,result)=>{
  refreshingCookiesUI=false
  if(Array.isArray(result.sites)) savedSessions=result.sites
  sessionFeedback=({busy:'cookies-busy','no-match':'cookies-no-match',failed:'cookies-failed'})[result.message]||''
  renderSession()
  updateRowControls()
})

// ─── Запуск скачивания ─────────────────────────────────────────────────────
function startDownload(entries){
  if(uiBusy || refreshingCookiesUI) return
  const toDownload=entries.filter(e=> e.url && e.state!=='done')
  if(!toDownload.length) return
  const urls=toDownload.map(e=>({
    url:e.url, audioOnly:e.audioOnly, format:e.format, formatExplicit:e.formatExplicit, audioFormat:e.audioFormat,
    subtitles:!e.audioOnly && e.subtitles
  }))
  activeQueue=toDownload
  lastSummary=null; queueErrorKey=''; renderQueueStatus()
  setDownloading(true)
  desktop.send('download-queue', urls)
}
btnStart.addEventListener('click', ()=> startDownload(queueItems.filter(e=> e.state!=='done')))

const vimeoTip=document.getElementById('vimeo-tip')
let tipShown=false
document.getElementById('vimeo-dismiss').onclick=()=>{vimeoTip.hidden=true}
document.getElementById('vimeo-settings').onclick=()=>{vimeoTip.hidden=true;showScreen('settings')}
desktop.on('queue-started', ()=>{ tipShown=false;vimeoTip.hidden=true })

desktop.on('queue-item-start', (e,{index,itemId})=>{
  activeEntry=activeQueue[index]
  if(activeEntry){
    activeEntry.itemId=itemId; activeEntry.stopFailed=false
    setRowProgress(activeEntry,null)
    setRowState(activeEntry,'active')
  }
})

desktop.on('queue-cancel-failed', (e,{itemId})=>{
  if(activeEntry && activeEntry.itemId===itemId){
    activeEntry.stopFailed=true
    setRowState(activeEntry,'active')
  }
})

desktop.on('queue-progress', (e,{index,text,percent})=>{
  if(!activeEntry || activeEntry!==activeQueue[index]) return
  if(Number.isFinite(percent)){
    setRowProgress(activeEntry,Math.max(activeEntry.percent??0,percent))
    return
  }
  const p=parseProgress(text)
  if(p){ setRowProgress(activeEntry,p.percent); if(p.bytes!==null) currentBytes=p.bytes }
  if(text.includes('[Merger]')) setRowProgress(activeEntry,100)
})

desktop.on('queue-item-title',(e,{index,title})=>{
  const entry=activeQueue[index]
  if(entry && title){entry.title=title;updateHeading(entry)}
})
desktop.on('queue-item-done', (e,{index,result,itemId,title,bytes:fileBytes,canOpen,extension,historySaved,unreadableFile})=>{
  const entry=activeQueue[index]
  const bytes=fileBytes??currentBytes
  currentBytes=0
  if(entry){ entry.itemId=itemId; entry.title=title||entry.title; entry.bytes=bytes; entry.extension=extension; entry.canOpen=!!canOpen; entry.unreadableFile=unreadableFile; setRowState(entry,result) }
  if(result==='vimeo-login-required' && !tipShown){ tipShown=true; vimeoTip.hidden=false }
  if(historySaved===false) historyWriteFailed=true
  if(result!=='cancelled' && document.querySelector('#screen-history').classList.contains('active')) loadHistory()
  activeEntry=null
  updateRowControls()
})

function renderQueueStatus(){
  if(!lastSummary){ queueStatus.textContent=queueErrorKey?t(queueErrorKey):''; return }
  const { done, error, cancelled, audioOnly }=lastSummary
  if(!done && !error && cancelled===1){ queueStatus.textContent=t('queue-single-cancel'); return }
  const parts=[]
  const audio=lastSummary.audioDone ?? (audioOnly?done:0)
  if(done>audio) parts.push(t('queue-video')+': '+(done-audio))
  if(audio) parts.push(t('queue-audio')+': '+audio)
  if(error) parts.push(t('queue-errors')+': '+error)
  if(cancelled) parts.push(t('queue-cancelled')+': '+cancelled)
  queueStatus.textContent=parts.join(' · ')
}

desktop.on('queue-finished', (e,summary)=>{
  const finished=activeQueue
  activeQueue=[]
  finished.forEach(applyAvailableFormats)
  setDownloading(false)
  lastSummary=summary; renderQueueStatus()
  if(summary.done>0) notifyCompletion(queueStatus.textContent)
})

async function notifyCompletion(body){
  if(!window.Notification) return
  const permission=Notification.permission==='default'?await Notification.requestPermission():Notification.permission
  if(permission==='granted') new Notification('Downloadash',{body,icon:'icon.png'})
}

desktop.on('queue-error', (e,reason,indices=[])=>{
  if(reason==='invalid_url') {
    indices.forEach(i=>{ if(activeQueue[i]) setRowState(activeQueue[i],'error') })
    queueErrorKey='queue-invalid'
  } else if(reason.startsWith('low_disk:')) queueErrorKey='queue-low-disk'
  else queueErrorKey='status-busy'
  activeQueue=[]; lastSummary=null; renderQueueStatus()
  setDownloading(false)
})

// ─── История ───────────────────────────────────────────────────────────────
function displaySize(bytes){
  if(!bytes||bytes<=0) return '—'
  const units=lang==='ru'?['КБ','МБ','ГБ']:['KB','MB','GB']
  if(bytes>=1073741824) return (bytes/1073741824).toLocaleString(lang,{minimumFractionDigits:1,maximumFractionDigits:1})+' '+units[2]
  if(bytes>=1048576) return Math.round(bytes/1048576)+' '+units[1]
  return Math.max(1,Math.round(bytes/1024))+' '+units[0]
}
function renderTotal(){
  historyTotalEl.textContent=historyBytes?displaySize(historyBytes):(lang==='ru'?'0 МБ':'0 MB')
}
const historyMore=document.getElementById('history-more')
const historyFeedback=document.getElementById('history-feedback')
const dateFormats=Object.fromEntries(['ru','en'].map(locale=>[locale,new Intl.DateTimeFormat(locale,{dateStyle:'short',timeStyle:'short'})]))
function formatHistoryDate(value){return (dateFormats[lang]||dateFormats.ru).format(value)}

function historyRow(item){
  const row=document.createElement('div')
  row.className=item.success?'h-row':'h-row err'
  const name=document.createElement('span')
  name.className='h-file'; name.textContent=name.title=item.name
  const time=document.createElement('time')
  time.className='h-time'; time.dataset.finished=item.finished
  time.dateTime=new Date(item.finished).toISOString()
  time.textContent=formatHistoryDate(item.finished)
  const size=document.createElement('span')
  size.className='h-size'; size.textContent=item.success?displaySize(item.bytes):'—'
  if(item.success) size.dataset.bytes=item.bytes
  row.append(name,time,size)
  return row
}
function historyMessage(key){
  if(key) historyFeedback.dataset.i18n=key
  else delete historyFeedback.dataset.i18n
  historyFeedback.textContent=key?t(key):''
}
async function loadHistory(before=null){
  const request=++historyRequest
  historyMore.disabled=true
  try {
    const {items,more,totals}=await desktop.invoke('get-history',before)
    if(request!==historyRequest) return
    if(!before){
      historyList.replaceChildren()
      historyOkEl.textContent=totals.ok
      historyErrEl.textContent=totals.count-totals.ok
      historyBytes=totals.bytes; renderTotal()
      if(!items.length){
        const empty=document.createElement('div')
        empty.className='h-empty'; empty.dataset.i18n='h-empty'; empty.textContent=t('h-empty')
        historyList.append(empty)
      }
    }
    historyList.append(...items.map(historyRow))
    historyCursor=items.at(-1)?.id??null
    historyMore.hidden=!more
    historyMessage(historyWriteFailed?'history-write-error':null)
  } catch {
    if(request===historyRequest) historyMessage('history-read-error')
  } finally {
    if(request===historyRequest) historyMore.disabled=false
  }
}
historyMore.onclick=()=>{if(historyCursor) loadHistory(historyCursor)}
document.getElementById('btn-history-clear').onclick=async event=>{
  const button=event.currentTarget
  button.disabled=true
  try {
    await desktop.invoke('clear-history')
    historyWriteFailed=false
    await loadHistory()
  } catch {
    historyMessage('history-clear-error')
  } finally {
    button.disabled=false
  }
}

// ─── Легалы / release notes ────────────────────────────────────────────────
function openDoc(key){
  const text=desktop.readDocument(key)
  if(key==='release' && text){
    const sections=text.split(/^#{1,2} Downloadash[^\n]*\n/gm)
    showText(t('about-release')+' · '+desktop.version,sections[lang==='en'?2:1]?.trim() || text)
    return
  }
  showText(t('about-'+key),text || (lang==='ru'?'Не удалось открыть документ.':'Could not open the document.'))
}
document.querySelectorAll('[data-doc]').forEach(el=> el.addEventListener('click', ()=> openDoc(el.dataset.doc)))
document.getElementById('doc-close').addEventListener('click', ()=> document.getElementById('doc-overlay').close())
document.getElementById('doc-overlay').addEventListener('click', (e)=>{ if(e.target!==e.currentTarget) return
  const box=e.currentTarget.getBoundingClientRect()
  if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)e.currentTarget.close() })

// Версия из package.json
document.getElementById('about-version').textContent=desktop.version

// ─── Онбординг ─────────────────────────────────────────────────────────────
const guide=document.getElementById('download-guide')
document.getElementById('btn-help').onclick=()=>{
  for(const img of guide.querySelectorAll('img')) img.src='guide/'+lang+'-'+theme+'-'+img.dataset.step+'.png'
  guide.hidden=false
  document.getElementById('doc-body').hidden=true
  document.getElementById('doc-title').textContent=t('help-title')
  document.getElementById('doc-overlay').showModal()
  guide.scrollTop=0
}
function showText(title,body){
  guide.hidden=true
  document.getElementById('doc-title').textContent=title
  const content=document.getElementById('doc-body')
  content.hidden=false
  content.textContent=body
  document.getElementById('doc-overlay').showModal()
  content.scrollTop=0
}
document.addEventListener('keydown',event=>{if(event.key==='Escape'){document.getElementById('vimeo-tip').hidden=true}})
// ─── Обновления приложения ─────────────────────────────────────────────────
const updateBanner=document.getElementById('update-banner')
let updateStatus='idle'
function renderUpdateStatus(){
  updateBanner.hidden=updateStatus==='idle'
  updateBanner.textContent=updateBanner.hidden?'':t('update-'+updateStatus)
  updateBanner.disabled=updateStatus!=='failed' && updateStatus!=='ready'
}
desktop.on('update-status', (_event,status)=>{ updateStatus=status; renderUpdateStatus() })
updateBanner.onclick=()=>{
  if(updateStatus==='failed') desktop.send('retry-update')
  if(updateStatus==='ready') desktop.send('install-update')
}
window.addEventListener('online',()=>{ if(updateStatus==='failed') desktop.send('retry-update') })


updateRowControls()
