const desktop = window.downloadash
const fileManagerRu = desktop.platform === 'darwin' ? 'Finder' : 'Проводнике'
const fileManagerEn = desktop.platform === 'darwin' ? 'Finder' : 'File Explorer'

// ─── i18n ────────────────────────────────────────────────────────────────
const T = {
  ru: {
    'resolution-label':'Разрешение видео','quality-auto':'Авто','quality-up-to':'До','quality-original':'Исходное',
    'quality-pending':'Варианты пока не подтверждены источником','quality-confirmed':'Доступно для выбранного формата',
    'quality-caption':'Качество','bitrate-caption':'Битрейт','source-qualities':'Доступные разрешения ролика',
    'quality-missing':'нет у источника','bitrate-label':'Битрейт выходного файла','bitrate-unit':'кбит/с',
    'resolution-unavailable':'Выбранного разрешения нет для этого формата. Выберите другое разрешение или «Авто».',
    "paste-links": "Введите название песни, исполнителя или тему видео",
    'finder-mode':'Способ добавления','mode-search':'Поиск на YouTube','mode-links':'Вставить ссылку','link-hint':'Вставьте ссылку или список ссылок','try-search':'Найти «Кино — Кукушка»',
    'example-query':'Кино — Кукушка','tour-title':'Как пользоваться','tour-welcome':'Знакомство с Downloadash',
    'tour-search':'Введите название песни, исполнителя или тему видео и нажмите Enter. У нужного ролика нажмите «В очередь».',
    'tour-link':'Вставьте ссылку и нажмите «Добавить в очередь». В карточке выберите видео или аудио и нажмите «Скачать».',
    'tour-sites':'YouTube, VK, TikTok, Instagram и видеопины Pinterest',
    'tour-images':'В разделе «Изображения» вставьте адрес страницы и нажмите «Найти». Отметьте картинки и нажмите «Скачать выбранные».',
    'tour-prev':'Назад','tour-next':'Дальше','tour-pause':'Пауза','tour-play':'Продолжить','tour-replay':'Сначала','tour-done':'Начать работу','tour-skip':'Пропустить',
    'search-label':'Ссылка или поиск на YouTube','search-go':'Найти','search-add-link':'Добавить в очередь',
    'search-results':'Результаты YouTube','search-more':'Показать ещё 10','search-to-queue':'Перейти в очередь',
    'search-in-queue':'В очереди','search-add':'В очередь','search-loading':'Ищем на YouTube…',
    'search-empty':'Ничего не найдено. Попробуйте другое название.','search-error':'Не удалось получить результаты с YouTube. Проверьте подключение и повторите поиск.',
    'search-retry':'Повторить','search-close':'Закрыть поиск (Esc)','search-live':'В эфире','search-long':'Сократите запрос до 1000 символов.',
    "in-list": "Очередь",
    "add": "Добавить в очередь",
    "queued": "В очереди",
    "downloading": "Скачивается",
    "stop": "Отменить",
    "drag-tip": "Перетащите файл в монтажную программу или папку",
    "drag-failed": "Не удалось перетащить файл. Проверьте, что он остался в папке загрузки.",
    "reveal-file": "Показать в папке",
    "remove": "Убрать из очереди",
    "open-failed": `Не удалось показать файл в ${fileManagerRu}. Проверьте папку загрузки.`,
    "incomplete-video": "Сохранённое видео короче заявленной длительности. Попробуйте скачать его снова.",
    "incomplete-video-file": "Сохранённое видео короче заявленной длительности. Чтобы скачать его заново, выберите другую папку загрузки. Файл:",
    "unreadable-file": "Не удалось прочитать медиафайл. Чтобы скачать его заново, выберите другую папку загрузки и нажмите «Повторить».",
    "download-all": "Скачать всё",
    "empty-title": "Очередь пуста",
    'row-skipped':'Пропущено','queue-skipped':'Пропущено','tt-format':'MP4 · TikTok',
    'tt-disabled':'Скачивание отключено. Сохранить этот ролик в Downloadash нельзя. Если это ваша публикация, проверьте настройки скачивания в TikTok.',
    'tt-no-file':'TikTok не предлагает файл для сохранения. Проверьте пункт «Сохранить видео» в меню ролика. Если его нет, скачать ролик здесь нельзя.',
    'tt-unverified':'Не удалось подтвердить, что TikTok разрешает сохранить ролик. Проверьте «Сохранить видео» в TikTok. Если пункт доступен, повторите позже.',
    'tt-delivery':'TikTok предложил файл, но не передал его. Попробуйте позже.',
    'tt-network':'Не удалось связаться с TikTok. Проверьте подключение и повторите позже.',
    'tt-rate':'TikTok временно ограничил частоту запросов. Подождите и нажмите «Повторить».',
    'tt-access':'TikTok отклонил запрос. Проверьте, открывается ли ролик без входа. Если да, попробуйте позже.',
    'tt-private':'Для просмотра нужен доступ к публикации. Попросите автора прислать открытую ссылку или сам файл.',
    'no-audio':'В ролике нет звуковой дорожки. Выберите «Видео».',
    'preview-no-audio':'В доступных форматах не обнаружена звуковая дорожка. Рекомендуем выбрать «Видео».',
    'save-video':'Скачать видео','retry-wait':'Автоповтор через {n} с','retry-queued':'Ожидает автоповтора',
    'retry-running':'Повторная загрузка','retry-pending-status':'Ожидают автоповтора','retry-spent':'Автоповтор не помог.',
    'retry-after-failure':'Не удалось скачать с первой попытки. Карточка повторит загрузку автоматически.',
    'retry-refused':'Сервис отклонил запрос. Загрузка повторится автоматически.',
    'retry-file':'Сервис не передал файл. Загрузка повторится автоматически.',
    'retry-connection':'Не удалось связаться с сервисом. Загрузка повторится автоматически.',
    'tt-short-unverified':'Не удалось проверить короткую ссылку. Повторите позже или вставьте полную ссылку на видео.',
    'download-access':'Сервис отклонил запрос. Проверьте, открывается ли ролик на сайте. Если да, попробуйте позже.',
    'download-network':'Не удалось связаться с сервисом. Проверьте подключение и повторите позже.',
    'download-rate':'Сервис ограничил частоту запросов. Подождите перед следующей попыткой.',
    'folder-unavailable':'Папка недоступна. Нажмите «Изменить» и выберите другое расположение.',
    'tt-processing':'Не удалось обработать полученный файл. Попробуйте сохранить исходное видео.',
    'tt-not-found':'TikTok не нашёл публикацию. Откройте её в TikTok и скопируйте актуальную ссылку.',
    'tt-short':'Короткая ссылка больше не ведёт на видео. Скопируйте полную ссылку со страницы ролика и добавьте её в очередь.',
    'disk-full':'Не хватает места на диске. Освободите место или выберите другую папку и повторите.',
    'folder-write':'Не удалось записать файл. Выберите папку с правом записи и повторите.',
    'download-failed':'Загрузка не завершилась. Проверьте доступность ролика и папку загрузки, затем повторите.',
    "invalid-url": "Проверьте ссылки",
    "unsupported": "Ссылки с неподдерживаемых сайтов",
    "overflow": "Очередь заполнена",
    "help-title": "Как скачать видео",
    "guide-add": "Найдите видео или вставьте ссылку",
    "guide-add-body": "Введите название песни или видео и нажмите Enter. У нужного ролика нажмите «В очередь». Готовые ссылки можно вставлять по одной или списком.",
    "guide-format": "Выберите формат",
    "guide-format-body": "Выберите формат и разрешение ролика. Знак вопроса у размера означает, что сайт ещё не подтвердил его доступность. В режиме «Аудио» у MP3 и M4A можно выбрать битрейт. WAV сохраняется без сжатия.",
    "guide-download": "Начните загрузку",
    "guide-download-body": "Нажмите «Скачать» у ролика или «Скачать всё» над очередью. Процент и зелёная полоска покажут ход загрузки. «Отменить» остановит только этот ролик.",
    "guide-file": "Заберите файл",
    "guide-file-body": `Когда появится «Скачано», потяните за название или «Перетащить файл» в монтажную программу или папку. «Показать в папке» выделит файл в ${fileManagerRu}.`,
    "minimize": "Свернуть",
    "maximize": "Развернуть / восстановить",
    "dark": "Тёмная тема",
    "light": "Светлая тема",

    'load-type':'Тип загрузки','video-format':'Формат видео','auto-format':'Авто','uncompressed':'Без сжатия','drag-file':'Перетащить файл','mode-video':'Видео','mode-audio':'Аудио','audio-format':'Формат аудио','dismiss':'Закрыть',
    'label-links':'Ссылки','btn-clear':'Очистить','btn-start':'Скачать','btn-row-download':'скачать',
    'row-cancel':'Отменить загрузку','row-cancelling':'Отмена…','row-cancelled':'Отменено','row-retry':'Повторить',
    'row-done':'Скачано','row-existing-audio':'Уже в папке','row-error':'Ошибка',
    'row-stop-failed':'Не удалось остановить загрузку. Попробуйте ещё раз.',
    'queue-video':'Скачано видео','queue-audio':'Скачано аудиофайлов','queue-cancelled':'Отменено','queue-errors':'Ошибок',
    'queue-single-cancel':'Загрузка отменена',
    'queue-low-disk':'Для загрузки требуется как минимум 1 ГБ свободного места.','queue-invalid':'Проверьте отмеченные ссылки.',
    'label-location':'Расположение','btn-change':'Изменить','btn-open':'Открыть папку',
    'label-params':'Параметры','plabel-quality':'Разрешение','plabel-codec':'Кодек',
    'quality-best':'Максимальное','chk-audio':'Только аудио','chk-subtitles':'Субтитры',
    'title-settings':'Настройки','label-browser':'Сессия сервиса','browser-desc':'Для роликов, доступных после входа, выберите сервис и свой файл cookies.txt в формате Netscape.',
    'btn-import-session':'Импортировать','btn-remove-session':'Удалить сессию','title-downloads':'Видео и аудио',
    'cookies-working':'Открываем файл…','cookies-saved':'Сессия сохранена для выбранного сервиса.','cookies-empty':'Для этого сервиса сессия не сохранена.',
    'cookies-no-match':'В файле нет действующих записей выбранного сервиса.','cookies-failed':'Не удалось прочитать файл или сохранить сессию в защищённом хранилище.',
    'cookies-warning':'Не удалось обработать сохранённую сессию. При необходимости импортируйте свой файл заново.','cookies-busy':'Дождитесь окончания текущей загрузки.',
    'label-folder':'Папка загрузок','folder-desc':'Куда загружаются объекты?',
    'label-theme':'Тема приложения','label-lang':'Язык',
    'title-history':'История','m-done':'Готово','m-errors':'Ошибки','m-total':'Всего скачано',
    'h-file':'Файл','h-time':'Дата и время','history-more':'Показать ещё','history-read-error':'Не удалось прочитать историю. Откройте раздел ещё раз.','history-clear-error':'Не удалось очистить историю. Попробуйте ещё раз.','history-write-error':'Не удалось сохранить одну из записей истории.','h-size':'Размер','h-empty':'Пока пусто — скачанные файлы появятся здесь.','btn-history-clear':'Очистить историю',
    'title-about':'О программе','about-sub':'Сохраняйте видео и аудио из YouTube, TikTok, Instagram, Pinterest и ВКонтакте. В разделе «Изображения» можно выбрать и сохранить картинки с веб-страницы.',
    'about-welcome':'Как скачать видео','about-release':'Что нового',
    'verify-file':'Проверяем файл…','about-license':'Лицензия MIT','about-disclaimer':'Дисклеймер','about-thirdparty':'Сторонние компоненты',
    'about-stack':'Использует yt-dlp, FFmpeg, Deno, Electron','about-studio':'Производство «Студия Круг» · 2026',
    'status-busy':'Уже идёт скачивание.','preparing':'Подготовка...','merging':'Объединение...','queue-of':' из ',
    'update-checking':'Проверяем обновления…','update-downloading':'Загружается обновление…',
    'update-ready':'Обновление готово. Нажмите, чтобы установить.','update-failed':'Обновление недоступно. Нажмите, чтобы повторить.',
    'update-mac-ready':'Новая версия Downloadash · Скачать DMG',
  },
  en: {
    'resolution-label':'Video resolution','quality-auto':'Auto','quality-up-to':'Up to','quality-original':'Original',
    'quality-pending':'Source has not confirmed these resolutions yet','quality-confirmed':'Available for the selected format',
    'quality-caption':'Quality','bitrate-caption':'Bitrate','source-qualities':'Available video resolutions',
    'quality-missing':'unavailable','bitrate-label':'Output bitrate','bitrate-unit':'kbps',
    'resolution-unavailable':'This resolution is unavailable for the selected format. Choose another resolution or Auto.',
    "paste-links": "Type a song title, artist, or video topic",
    'finder-mode':'How to add a video','mode-search':'Search YouTube','mode-links':'Paste a link','link-hint':'Paste a link or a list of links','try-search':'Search for “David Bowie — Heroes”',
    'example-query':'David Bowie — Heroes','tour-title':'Quick tour','tour-welcome':'Welcome to Downloadash',
    'tour-search':'Type a song title, artist or video topic and press Enter. Choose Add to queue beside a result.',
    'tour-link':'Paste a video link and choose Add to queue. On the card, choose video or audio and select Download.',
    'tour-sites':'YouTube, VK, TikTok, Instagram and Pinterest video pins',
    'tour-images':'Open Images, paste a web page address and choose Find. Select the images you want and choose Download selected.',
    'tour-prev':'Back','tour-next':'Next','tour-pause':'Pause','tour-play':'Resume','tour-replay':'Replay','tour-done':'Get started','tour-skip':'Skip tour',
    'search-label':'Paste a link or search YouTube','search-go':'Search','search-add-link':'Add to queue',
    'search-results':'YouTube results','search-more':'Show 10 more','search-to-queue':'Go to queue',
    'search-in-queue':'In queue','search-add':'Add to queue','search-loading':'Searching YouTube…',
    'search-empty':'No results. Try a different title.','search-error':'Could not get results from YouTube. Check your connection and try again.',
    'search-retry':'Retry','search-close':'Close search (Esc)','search-live':'Live','search-long':'Shorten your search to 1,000 characters.',
    "in-list": "Queue",
    "add": "Add to queue",
    "queued": "Queued",
    "downloading": "Downloading",
    "stop": "Cancel",
    "drag-tip": "Drag the file into your editor or a folder",
    "drag-failed": "Could not drag the file. Check that it is still in the download folder.",
    "reveal-file": "Show in folder",
    "remove": "Remove from queue",
    "open-failed": `Could not show the file in ${fileManagerEn}. Check the download folder.`,
    "incomplete-video": "The saved video is shorter than the reported duration. Try downloading it again.",
    "incomplete-video-file": "The saved video is shorter than the reported duration. Choose another download folder to retry. File:",
    "unreadable-file": "The media file could not be read. To download a new copy, choose a different download folder and click Retry.",
    "download-all": "Download all",
    "empty-title": "Queue is empty",
    'row-skipped':'Skipped','queue-skipped':'Skipped','tt-format':'MP4 · TikTok',
    'tt-disabled':'Downloads are disabled. This video cannot be saved in Downloadash. If it is your post, check its download settings in TikTok.',
    'tt-no-file':'TikTok does not offer a file to save. Check the video menu for Save video. If it is missing, this video cannot be downloaded here.',
    'tt-unverified':'Download permission could not be confirmed. Check for Save video in TikTok. If it is available, try again later.',
    'tt-delivery':'TikTok offered a file but could not deliver it. Try again later.',
    'tt-network':'Could not reach TikTok. Check your connection and try again later.',
    'tt-rate':'TikTok is limiting requests. Wait a while, then select Retry.',
    'tt-access':'TikTok declined the request. Check whether the video opens when signed out. If it does, try again later.',
    'tt-private':'This post requires access. Ask the creator for a public link or the file.',
    'no-audio':'This video has no audio track. Choose Video.',
    'preview-no-audio':'No audio track was found in the available formats. Choose Video to save the clip.',
    'save-video':'Save video','retry-wait':'Retry in {n} s','retry-queued':'Waiting to retry',
    'retry-running':'Retrying download','retry-pending-status':'Waiting to retry','retry-spent':'Automatic retry failed.',
    'retry-after-failure':'The first attempt failed. This download will retry automatically.',
    'retry-refused':'The service declined the request. This download will retry automatically.',
    'retry-file':'The service did not deliver the file. This download will retry automatically.',
    'retry-connection':'Could not reach the service. This download will retry automatically.',
    'tt-short-unverified':'Could not verify the short link. Try again later or paste the full video link.',
    'download-access':'The service declined the request. Check whether the video opens on the site. If it does, try again later.',
    'download-network':'Could not reach the service. Check your connection and try again later.',
    'download-rate':'The service is limiting requests. Wait before trying again.',
    'folder-unavailable':'This folder is unavailable. Select Change and choose another location.',
    'tt-processing':'The file could not be processed. Try saving the original video.',
    'tt-not-found':'TikTok could not find this post. Open it in TikTok and copy the current link.',
    'tt-short':'The short link no longer leads to a video. Copy the full link from the video page and add it to the queue.',
    'disk-full':'The disk is full. Free some space or choose another folder, then retry.',
    'folder-write':'Could not write the file. Choose a writable folder and retry.',
    'download-failed':'The download did not finish. Check the video and destination folder, then retry.',
    "invalid-url": "Check these links",
    "unsupported": "Links from unsupported sites",
    "overflow": "Queue full",
    "help-title": "How to download",
    "guide-add": "Find a video or paste a link",
    "guide-add-body": "Type a song or video title and press Enter. Choose Add to queue next to a result. You can also paste one link or a list of links.",
    "guide-format": "Choose a format",
    "guide-format-body": "Choose a video format and resolution. A question mark means the site has yet to confirm that size. In Audio mode, choose a bitrate for MP3 or M4A. WAV uses uncompressed PCM.",
    "guide-download": "Start the download",
    "guide-download-body": "Choose Download on a card or Download all above the queue. The percentage and green bar show progress. Cancel stops only that item.",
    "guide-file": "Use the file",
    "guide-file-body": `Once Downloaded appears, drag the title or Drag file into an editor or folder. Show in folder selects the file in ${fileManagerEn}.`,
    "minimize": "Minimize",
    "maximize": "Maximize / restore",
    "dark": "Dark theme",
    "light": "Light theme",

    'load-type':'Download type','video-format':'Video format','auto-format':'Auto','uncompressed':'Uncompressed','drag-file':'Drag file','mode-video':'Video','mode-audio':'Audio','audio-format':'Audio format','dismiss':'Dismiss',
    'label-links':'Links','btn-clear':'Clear','btn-start':'Download','btn-row-download':'download',
    'row-cancel':'Cancel download','row-cancelling':'Cancelling…','row-cancelled':'Cancelled','row-retry':'Retry',
    'row-done':'Downloaded','row-existing-audio':'Already saved','row-error':'Error',
    'row-stop-failed':'The download could not be stopped. Try again.',
    'queue-video':'Videos downloaded','queue-audio':'Audio files downloaded','queue-cancelled':'Cancelled','queue-errors':'Errors',
    'queue-single-cancel':'Download cancelled',
    'queue-low-disk':'Downloads need at least 1 GB of free space.','queue-invalid':'Check the highlighted links.',
    'label-location':'Location','btn-change':'Change','btn-open':'Open folder',
    'label-params':'Parameters','plabel-quality':'Resolution','plabel-codec':'Codec',
    'quality-best':'Best','chk-audio':'Audio only','chk-subtitles':'Subtitles',
    'title-settings':'Settings','label-browser':'Service session','browser-desc':'For videos that require sign-in, select the service and your own Netscape cookies.txt file.',
    'btn-import-session':'Import','btn-remove-session':'Remove session','title-downloads':'Video and audio',
    'cookies-working':'Opening file…','cookies-saved':'Session saved for this service.','cookies-empty':'No session saved for this service.',
    'cookies-no-match':'The file has no valid entries for this service.','cookies-failed':'Could not read the file or save the session in secure storage.',
    'cookies-warning':'Could not process a saved session. Import your file again if needed.','cookies-busy':'Wait for the current download to finish.',
    'label-folder':'Download folder','folder-desc':'Where are files saved?',
    'label-theme':'App theme','label-lang':'Language',
    'title-history':'History','m-done':'Done','m-errors':'Errors','m-total':'Total downloaded',
    'h-file':'File','h-time':'Date and time','history-more':'Show more','history-read-error':'Could not read history. Reopen this section to retry.','history-clear-error':'Could not clear history. Please try again.','history-write-error':'A download could not be added to history.','h-size':'Size','h-empty':'Empty for now — downloaded files will appear here.','btn-history-clear':'Clear history',
    'title-about':'About','about-sub':'Save video and audio from YouTube, TikTok, Instagram, Pinterest and VK. Use Images to select and save pictures from a web page.',
    'about-welcome':'How to download','about-release':'What\'s new',
    'verify-file':'Verifying file…','about-license':'MIT License','about-disclaimer':'Disclaimer','about-thirdparty':'Third-party components',
    'about-stack':'Uses yt-dlp, FFmpeg, Deno, Electron','about-studio':'Made by Studio Krug · 2026',
    'status-busy':'Download already in progress.','preparing':'Preparing...','merging':'Merging...','queue-of':' of ',
    'update-checking':'Checking for updates…','update-downloading':'Downloading update…',
    'update-ready':'Update ready. Click to install.','update-failed':'Update unavailable. Click to retry.',
    'update-mac-ready':'New version of Downloadash · Download DMG',
  }
}
let lang = 'ru'
function t(key){ return (T[lang] && T[lang][key]) || T.ru[key] || key }
Object.assign(T.ru,{'title-sound':'Разделение звука','to-sound':'Разделить звук'})
Object.assign(T.en,{'title-sound':'Audio separation','to-sound':'Separate audio'})

function applyLang(){
  document.dispatchEvent(new Event('downloadash-language'))
  document.querySelectorAll('[data-i18n]').forEach(el=>{
    el.textContent = t(el.getAttribute('data-i18n'))
  })
  document.documentElement.lang=lang
  for(const [id,key] of [['link-input','search-label'],['btn-choose-folder','btn-change']]){
    const el=document.getElementById(id)
    el.title=t(key); el.setAttribute('aria-label',t(key))
    if(id==='link-input') el.placeholder=t('paste-links')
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
  youtubeSearch.refresh()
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
  document.dispatchEvent(new CustomEvent('downloadash-navigation',{detail:name}))
  if(name!=='home') youtubeSearch.close(false)
  if(name==='images') document.dispatchEvent(new Event('downloadash-images-open'))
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
const PLATFORMS = ['instagram_white.svg','youtube_white.svg','tiktok_white.svg','pinterest_white.svg','vk_white.svg']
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
const initialLanguage = desktop.invoke('get-lang').then(l=>{ lang=l||'ru'; applyLang() })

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
const initialTheme = desktop.invoke('get-theme').then(tm=>{ theme=(tm==='light'?'light':'dark'); applyTheme() })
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
  const {invalid,unsupported,overflow}=importResult
  el.textContent=[[invalid,'invalid-url'],[unsupported,'unsupported'],[overflow,'overflow']]
    .filter(([count])=>count).map(([count,key])=>t(key)+' · '+count).join('   /   ')
}

function importLinks(){
  const tokens=linkInput.value.trim().split(/\s+/).filter(Boolean)
  if(!tokens.length) return
  let invalid=0,unsupported=0,overflow=0
  const remainder=[]
  for(const text of tokens){
    let url
    try {
      url=new URL(/^[\w.-]+\.[a-z]{2,}\//i.test(text) ? 'https://'+text : text)
    } catch { invalid++; remainder.push(text); continue }
    if(url.username||url.password){ invalid++; remainder.push(text); continue }
    if(!isSupportedUrl(url.href)){ unsupported++; remainder.push(text); continue }
    if(queueItems.length>=MAX_QUEUE){overflow++;remainder.push(text);continue}
    addCard(url)
  }
  linkInput.value=remainder.join('\n')
  addButton.disabled=!linkInput.value.trim()
  importResult={invalid,unsupported,overflow}
  updateImportMessage()
  updateRowControls()
  linkInput.focus()
}

const youtubeSearch = createYouTubeSearch({
  desktop,t,input:linkInput,button:addButton,importLinks,
  queue:()=>queueItems,limit:MAX_QUEUE,
  add(item){
    addCard(new URL('https://www.youtube.com/watch?v='+item.id),item.title)
    updateRowControls()
  }
})
linkInput.addEventListener('input',()=>{importResult=null;updateImportMessage()})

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
  const width=Math.min(innerWidth-2*edge,Math.max(rect.width,select.closest('.quality-field')?205:144))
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

function renderCardQuality(entry){
  const select=entry.qualitySelect
  const audio=entry.audioOnly
  const fixed=audio ? entry.audioFormat==='wav' : entry.tiktok
  select.parentElement.hidden=audio && fixed
  const known=entry.levels?.[entry.formatExplicit ? entry.format : 'auto']
  const selected=audio ? entry.audioBitrate : entry.exactResolution
  const unconfirmed=!audio && !fixed && !known
  const values=audio ? [128,192,256,320] : fixed ? [] : known || [2160,1440,1080,720,480,360,240,144]
  const options=[...values]
  if(selected && !options.includes(selected)) options.unshift(selected)
  const cap=document.getElementById('quality-select').value||'best'
  const autoLabel=!audio && fixed ? (known?.length ? known[0]+'p' : t('quality-original')) :
    !audio && cap!=='best' ? t('quality-up-to')+' '+cap+'p' : t('quality-auto')
  const key=[lang,audio,fixed,unconfirmed,autoLabel,options.join(','),known && selected && !known.includes(selected)?selected:''].join('/')
  if(select.dataset.options!==key){
    const wasOpen=select.matches(':open')
    const focusValue=wasOpen ? document.activeElement.value : null
    select.replaceChildren(new Option(autoLabel,'0'),...options.map(n=>{
      const suffix=audio ? ' '+t('bitrate-unit') : 'p'
      const label=String(n)+suffix+(unconfirmed?' ?':!audio && known && !known.includes(n)?' · '+t('quality-missing'):'')
      return new Option(label,String(n))
    }))
    select.dataset.options=key
    if(wasOpen){
      select.value=String(selected)
      placePicker(select)
      const focused=[...select.options].find(option=>option.value===focusValue)||select.selectedOptions[0]
      focused?.focus({preventScroll:true})
    }
  }
  select.value=String(selected)
  select.disabled=uiBusy || (audio && fixed) || (!fixed && !options.length)
  entry.qualityCaption.textContent=t(audio?'bitrate-caption':'quality-caption')
  select.setAttribute('aria-label',t(audio?'bitrate-label':'resolution-label'))
  select.title=t(audio?'bitrate-label':fixed?'tt-format':unconfirmed?'quality-pending':entry.formatExplicit?'quality-confirmed':'source-qualities')
}

function renderFormats(entry){
  const select=entry.select
  if(!entry.audioOnly && !entry.formatExplicit && entry.levels && !activeQueue.includes(entry)){
    const preferred=entry.preferredFormat
    const sizes=entry.levels[preferred] || []
    entry.format=entry.formats.includes(preferred) && (!entry.exactResolution || sizes.includes(entry.exactResolution))
      ? preferred : 'auto'
  }
  const ids=entry.audioOnly?Object.keys(audioLabels):entry.formats
  const optionKey=lang+'/'+ids.join(',')
  const changed=select.dataset.options!==optionKey
  const open=changed && select.matches(':open')
  const focusedValue=open?document.activeElement.value:null
  if(changed){
    select.replaceChildren(...ids.map(id=>new Option(id==='auto'?t(entry.tiktok?'tt-format':'auto-format'):audioLabels[id]||videoLabels[id],id)))
    select.dataset.options=optionKey
  }
  select.value=entry.audioOnly?entry.audioFormat:entry.format
  select.disabled=uiBusy||ids.length<2
  if(open){
    placePicker(select)
    // Replacing a focused native option moves keyboard focus to the document body.
    const option=select.options[ids.indexOf(focusedValue)]||select.selectedOptions[0]
    option?.focus({preventScroll:true})
  }
  select.setAttribute('aria-label',t(entry.audioOnly?'audio-format':'video-format'))
  entry.el.querySelector('.subs').hidden=entry.audioOnly||entry.tiktok
  entry.el.querySelector('.format-note').hidden=!entry.audioOnly||entry.audioFormat!=='wav'
  renderCardQuality(entry)
}

function applyCardPreview(entry, info){
  if(!info || !entry.el.isConnected) return
  if(info.hasAudio===false) entry.previewSilent=true
  if(info.title && !entry.title){ entry.title=info.title; updateHeading(entry) }
  if(info.thumbnail && /^data:image\/(?:png|jpeg|webp);base64,/.test(info.thumbnail)){
    const img=entry.el.querySelector('.cover img')
    if(img.getAttribute('src')!==info.thumbnail){
      img.onload=()=>{img.hidden=false}
      img.src=info.thumbnail
    }
  }
  if(Array.isArray(info.formats)){
    if(info.levels?.auto?.length) entry.levels=info.levels
    entry.available=entry.tiktok ? ['auto'] : entry.levels ? ['auto',...Object.keys(videoLabels).filter(id=>entry.levels[id]?.length)] :
      Object.keys(videoLabels).filter(id=>info.formats.includes(id))
    if(!activeQueue.includes(entry)){
      applyAvailableFormats(entry)
      if(info.levels) setRowState(entry, entry.state)
    }
  }
  if(entry.previewSilent && entry.audioOnly) setRowState(entry,entry.state)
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
  const cards=new Set(info.cardIds)
  for(const entry of queueItems){
    if(cards.has(entry.previewId)) applyCardPreview(entry,info)
  }
})

function addCard(url, title=''){
  const el=document.getElementById('card-template').content.firstElementChild.cloneNode(true)
  const get=selector=>el.querySelector(selector)
  const host=url.hostname.toLowerCase()
  const tiktok=desktop.isTikTokUrl(url.href)
  const source=tiktok?'TikTok':/youtu/.test(host)?'YouTube':/instag/.test(host)?'Instagram':/pinterest|pin\.it/.test(host)?'Pinterest':'VK'
  const preferred=tiktok?'auto':document.getElementById('format-select').value||'h264'
  const entry={el,url:url.href,source,tiktok,previewId:crypto.randomUUID(),title,state:'queued',audioOnly:false,subtitles:false,
    format:preferred,preferredFormat:preferred,formats:[preferred],formatExplicit:false,audioFormat:document.getElementById('audio-format-select').value||'mp3',
    heading:get('.qtitle'),meta:get('.qmeta'),slot:get('.qslot'),fill:get('.qfill'),track:get('.qtrack'),note:get('.qnote'),
    select:get('.format-field select'),qualitySelect:get('.quality-field select'),qualityCaption:get('.quality-caption'),
    exactResolution:0,audioBitrate:0,percent:null}
  el.querySelectorAll('[data-i18n]').forEach(node=>node.textContent=t(node.dataset.i18n))
  el.querySelectorAll('[data-mode]').forEach(button=>button.onclick=()=>{
    entry.audioOnly=button.dataset.mode==='audio'
    if(entry.reason==='no-audio' && !entry.audioOnly) {entry.reason='';entry.state='queued';entry.autoRetry=false}
    setRowState(entry,entry.state)
  })
  get('.subs').onclick=()=>{entry.subtitles=!entry.subtitles;setRowState(entry,entry.state)}
  entry.select.addEventListener('change',()=>{
    if(entry.audioOnly) entry.audioFormat=entry.select.value
    else { entry.format=entry.select.value; entry.formatExplicit=true }
    setRowState(entry,entry.state)
  })
  entry.qualitySelect.addEventListener('change',()=>{
    const chosen=Number(entry.qualitySelect.value)
    if(entry.audioOnly) entry.audioBitrate=chosen
    else entry.exactResolution=chosen
    if(entry.reason==='resolution-unavailable') {entry.reason='';entry.state='queued'}
    setRowState(entry,entry.state)
  })
  for(const control of [entry.select,entry.qualitySelect])
    for(const name of ['pointerdown','keydown','focus']) control.addEventListener(name,()=>placePicker(control))
  entry.heading.addEventListener('pointerenter',()=>queueTitle(entry.heading,400))
  entry.heading.addEventListener('focus',()=>queueTitle(entry.heading,0))
  entry.heading.addEventListener('pointerleave',dismissTitle)
  entry.heading.addEventListener('blur',dismissTitle)
  get('.remove-link').onclick=()=>{
    dismissTitle()
    if(entry.previewId) desktop.send('cancel-link-info',entry.previewId)
    queueItems=queueItems.filter(other=>other!==entry);el.remove();updateRowControls()
  }
  const dragFile=async event=>{
    event.preventDefault()
    if(entry.state!=='done' || !entry.canOpen) return
    dismissTitle()
    const started=await desktop.invoke('drag-download',entry.itemId).catch(()=>false)
    entry.fileError=started?'':'drag-failed'
    setRowState(entry,entry.state)
  }
  get('.send-converter').onclick=()=>converterUI.open('card',entry.itemId)
  get('.send-sound').onclick=()=>soundUI.open(entry.itemId)
  get('.file-grip').ondragstart=dragFile
  get('.drag-handle').ondragstart=dragFile
  entry.slot.onclick=async()=>{
    if(entry.state==='active' || entry.state==='retry-wait'){
      setRowState(entry,'cancelling')
      desktop.send('cancel-download',entry.itemId)
    }else if(entry.state==='done'){
      const revealed=await desktop.invoke('reveal-download',entry.itemId).catch(()=>false)
      entry.fileError=revealed?'':'open-failed'
      setRowState(entry,'done')
    }else {
      if(entry.confirmedSilent && entry.audioOnly) {entry.audioOnly=false; setRowState(entry,'queued')}
      startDownload([entry])
    }
  }
  queueItems.push(entry)
  queueList.append(el)
  setRowState(entry,'queued')
  if(entry.previewId) desktop.invoke('get-link-info',entry.url,entry.previewId).then(info=>applyCardPreview(entry,info)).catch(()=>{})
}

const rowStates={queued:'queued',active:'downloading',cancelling:'row-cancelling',cancelled:'row-cancelled',
  done:'row-done',skipped:'row-skipped',error:'row-error'}
function retryLabel(entry){
  const seconds=Math.max(0,Math.ceil((entry.retryAt-Date.now())/1000))
  return seconds?t('retry-wait').replace('{n}',seconds):t('retry-queued')
}
const retryNotes={'tt-delivery':'retry-file','download-access':'retry-refused','tt-network':'retry-connection','download-network':'retry-connection'}
function activeLabel(entry){
  if(entry.verifying) return t('verify-file')
  const status=entry.autoRetry?t('retry-running'):t('downloading')
  if(entry.percent===null) return status
  return entry.autoRetry?status+' · '+entry.percent+'%':entry.percent+'%'
}
function setRowState(entry,state){
  entry.state=state
  const {el,slot}=entry
  const find=selector=>el.querySelector(selector)
  const done=state==='done'
  el.className='qrow st-'+state
  updateHeading(entry)
  const draggable=done && !!entry.canOpen
  for(const grip of [find('.file-grip'),find('.drag-handle')]){
    grip.draggable=draggable
    grip.title=draggable?t('drag-tip'):''
  }
  find('.drag-handle').hidden=!draggable
  find('.send-converter').hidden=!draggable
  find('.send-sound').hidden=!draggable
  const size=entry.bytes && done?displaySize(entry.bytes):''
  const waiting=state==='retry-wait'
  const stateLabel=done?entry.extension?.toUpperCase():waiting?retryLabel(entry):state==='active'?activeLabel(entry):t(rowStates[state])
  const quality=done && (entry.audioOnly ? entry.audioFormat!=='wav' && entry.audioBitrate && entry.audioBitrate+' '+t('bitrate-unit') :
    entry.exactResolution && entry.exactResolution+'p')
  entry.meta.textContent=[entry.source,stateLabel,quality,size].filter(Boolean).join(' · ')
  find('.row-options').hidden=done||state==='skipped'
  find('.final-mode').hidden=!done
  if(done){
    const label=find('.done-label [data-i18n]')
    label.dataset.i18n=entry.reusedAudio?'row-existing-audio':'row-done'
    label.textContent=t(label.dataset.i18n)
  }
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
  const key=done?(entry.canOpen?'reveal-file':'row-done'):state==='active'||waiting?'stop':
    state==='cancelling'?'row-cancelling':state==='skipped'?'row-skipped':
    entry.confirmedSilent && entry.audioOnly?'save-video':state==='queued'?'btn-start':'row-retry'
  slot.textContent=t(key)
  slot.disabled=done?!entry.canOpen:state==='skipped'||state==='cancelling'||refreshingCookiesUI||(uiBusy && state!=='active' && !waiting)
  find('.qprogress').hidden=state!=='active' && state!=='cancelling'
  entry.track.setAttribute('aria-label',t('downloading')+' · '+(entry.title||entry.url))
  const unreadable=state==='error' && entry.unreadableFile
  const reason=(state==='error'||state==='skipped') && (entry.reason||'download-failed')
  const silentHint=state==='queued' && entry.audioOnly && (entry.confirmedSilent?'no-audio':entry.previewSilent?'preview-no-audio':'')
  let note=''
  if(unreadable) note=t(entry.reason==='incomplete-video'?'incomplete-video-file':'unreadable-file')+' '+unreadable
  else if(waiting) note=t(retryNotes[entry.reason]||'retry-after-failure')
  else if(entry.fileError) note=t(entry.fileError)
  else if(entry.stopFailed) note=t('row-stop-failed')
  else if(reason) note=(entry.autoRetry && state==='error'?t('retry-spent')+' ':'')+t(reason)
  else if(silentHint) note=t(silentHint)
  else if(state==='queued' && !entry.audioOnly && entry.exactResolution && entry.levels &&
      !entry.levels[entry.format]?.includes(entry.exactResolution)) note=t('resolution-unavailable')
  entry.note.hidden=!note
  find('.qnote span').textContent=note
}

const canDownload = entry=>entry.state!=='done' && entry.state!=='skipped' && !(entry.confirmedSilent && entry.audioOnly)
function updateRowControls(){
  youtubeSearch.refreshQueue()
  queueCountEl.textContent=queueItems.length
  document.getElementById('empty-queue').hidden=!!queueItems.length
  document.getElementById('btn-clear').hidden=!queueItems.length
  btnStart.hidden=queueItems.filter(canDownload).length<2
  btnStart.disabled=uiBusy||refreshingCookiesUI
  queueItems.forEach(e=>setRowState(e,e.state))
}
document.getElementById('btn-clear').onclick=()=>{
  if(uiBusy)return
  dismissTitle()
  desktop.send('cancel-link-info')
  queueList.replaceChildren();queueItems=[];lastSummary=null;queueErrorKey='';importResult=null
  renderQueueStatus();updateImportMessage();updateRowControls()
}
// ─── Прогресс (per-row) ────────────────────────────────────────────────────
let activeEntry=null, retryTimer=null
function setRowProgress(entry, percent){
  entry.percent=percent
  entry.fill.style.width=(percent??0)+'%'
  if(percent===null) entry.track.removeAttribute('aria-valuenow')
  else entry.track.setAttribute('aria-valuenow',String(percent))
  if(entry.state==='active' && percent!==null) entry.meta.textContent=entry.source+' · '+activeLabel(entry)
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
  for (const entry of queueItems) renderCardQuality(entry)
  desktop.send('set-quality', {
    quality:document.getElementById('quality-select').value,
    format:document.getElementById('format-select').value,
    audioFormat:document.getElementById('audio-format-select').value
  })
}
for(const id of ['quality-select','format-select','audio-format-select'])
  document.getElementById(id).addEventListener('change', saveQualitySettings)

// ─── Папка ─────────────────────────────────────────────────────────────────
const folderFeedback=document.getElementById('folder-feedback')
async function chooseFolder(){ const r=await desktop.invoke('choose-folder'); if(r){folderDisplay.textContent=r;folderDisplay2.textContent=r;folderFeedback.hidden=true} }
document.getElementById('btn-choose-folder').addEventListener('click', chooseFolder)
document.getElementById('btn-choose-folder-2').addEventListener('click', chooseFolder)
document.getElementById('btn-folder').addEventListener('click', async()=>{
  const folder=folderDisplay.textContent
  const opened=await desktop.invoke('open-folder').catch(()=>false)
  if(folder===folderDisplay.textContent) folderFeedback.hidden=opened
})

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
  const toDownload=entries.filter(canDownload)
  if(!toDownload.length) return
  const urls=toDownload.map(e=>({
    url:e.url, audioOnly:e.audioOnly, format:e.format, formatExplicit:e.formatExplicit, audioFormat:e.audioFormat,
    ...(e.exactResolution && !e.audioOnly && !e.tiktok ? {exactResolution:e.exactResolution} : {}),
    ...(e.audioBitrate && e.audioOnly && e.audioFormat!=='wav' ? {audioBitrate:e.audioBitrate} : {}),
    subtitles:!e.audioOnly && e.subtitles
  }))
  activeQueue=toDownload
  lastSummary=null; queueErrorKey=''; renderQueueStatus()
  setDownloading(true)
  desktop.send('download-queue', urls)
}
btnStart.addEventListener('click', ()=> startDownload(queueItems))

desktop.on('queue-retry-scheduled',(e,{index,itemId,retryAt,reason})=>{
  const entry=activeQueue[index]
  if(!entry || entry.itemId!==itemId) return
  if(entry===activeEntry) activeEntry=null
  entry.retryAt=retryAt;entry.reason=reason;entry.transferBytes=0
  setRowState(entry,'retry-wait')
  renderQueueStatus()
  if(!retryTimer) retryTimer=setInterval(()=>{
    const waiting=activeQueue.filter(row=>row.state==='retry-wait')
    if(!waiting.length){clearInterval(retryTimer);retryTimer=null;return}
    waiting.forEach(row=>{row.meta.textContent=row.source+' · '+retryLabel(row)})
  },250)
})

desktop.on('queue-item-start', (e,{index,itemId,retry})=>{
  activeEntry=activeQueue[index]
  if(activeEntry){
    activeEntry.itemId=itemId; activeEntry.stopFailed=false; activeEntry.reason=''; activeEntry.unreadableFile=null
    activeEntry.verifying=false;activeEntry.autoRetry=!!retry;activeEntry.transferBytes=0
    setRowProgress(activeEntry,null)
    setRowState(activeEntry,'active')
    renderQueueStatus()
  }
})

desktop.on('queue-cancel-failed', (e,{itemId})=>{
  if(activeEntry && activeEntry.itemId===itemId){
    activeEntry.stopFailed=true
    setRowState(activeEntry,'active')
  }
})

desktop.on('queue-progress', (e,{index,text,percent,phase})=>{
  if(!activeEntry || activeEntry!==activeQueue[index]) return
  if(phase==='verify'){
    activeEntry.verifying=true
    setRowProgress(activeEntry,100)
    return
  }
  if(Number.isFinite(percent)){
    setRowProgress(activeEntry,Math.max(activeEntry.percent??0,percent))
    return
  }
  const p=parseProgress(text)
  if(p){ setRowProgress(activeEntry,p.percent); if(p.bytes!==null) activeEntry.transferBytes=p.bytes }
  if(text.includes('[Merger]')) setRowProgress(activeEntry,100)
})

desktop.on('queue-item-title',(e,{index,title})=>{
  const entry=activeQueue[index]
  if(entry && title){entry.title=title;updateHeading(entry)}
})
desktop.on('queue-item-done', (e,{index,result,itemId,title,bytes:fileBytes,canOpen,extension,historySaved,unreadableFile,reason,reusedAudio})=>{
  const entry=activeQueue[index]
  const bytes=fileBytes??entry?.transferBytes??0
  if(entry && reason==='no-audio') entry.confirmedSilent=true
  if(entry) entry.reusedAudio=!!reusedAudio
  if(entry){ entry.itemId=itemId; entry.title=title||entry.title; entry.bytes=bytes; entry.extension=extension; entry.canOpen=!!canOpen; entry.unreadableFile=unreadableFile; entry.reason=reason; setRowState(entry,result) }
  if(historySaved===false) historyWriteFailed=true
  if(result!=='cancelled' && document.querySelector('#screen-history').classList.contains('active')) loadHistory()
  if(activeEntry===entry) activeEntry=null
  updateRowControls()
  renderQueueStatus()
})

function renderQueueStatus(){
  if(uiBusy){
    const waiting=activeQueue.filter(row=>row.state==='retry-wait').length
    if(activeEntry?.autoRetry){queueStatus.textContent=t('retry-running');return}
    if(waiting){queueStatus.textContent=t('retry-pending-status')+' · '+waiting;return}
  }
  if(!lastSummary){ queueStatus.textContent=queueErrorKey?t(queueErrorKey):''; return }
  const { done, error, cancelled, skipped, audioOnly }=lastSummary
  if(!done && !error && !skipped && cancelled===1){ queueStatus.textContent=t('queue-single-cancel'); return }
  const parts=[]
  const audio=lastSummary.audioDone ?? (audioOnly?done:0)
  const reused=lastSummary.reusedAudio || 0
  if(done>audio) parts.push(t('queue-video')+': '+(done-audio))
  if(audio>reused) parts.push(t('queue-audio')+': '+(audio-reused))
  if(reused) parts.push(t('row-existing-audio')+': '+reused)
  if(error) parts.push(t('queue-errors')+': '+error)
  if(skipped) parts.push(t('queue-skipped')+': '+skipped)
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
// ─── Обновления приложения ─────────────────────────────────────────────────
const updateBanner=document.getElementById('update-banner')
let updateStatus='idle'
function renderUpdateStatus(){
  updateBanner.hidden=updateStatus==='idle'
  updateBanner.textContent=updateBanner.hidden?'':t('update-'+updateStatus)
  updateBanner.disabled=!['failed','ready','mac-ready'].includes(updateStatus)
}
desktop.on('update-status', (_event,status)=>{ updateStatus=status; renderUpdateStatus() })
updateBanner.onclick=()=>{
  if(updateStatus==='failed') desktop.send('retry-update')
  if(updateStatus==='ready'||updateStatus==='mac-ready') desktop.send('install-update')
}
window.addEventListener('online',()=>{ if(updateStatus==='failed') desktop.send('retry-update') })


updateRowControls()
