const converterUI=(()=>{
  const ru={
    'title-converter':'Конвертер','cv-send':'Конвертировать…','cv-library':'Из загрузок','cv-disk':'С диска','cv-drop':'Перетащите сюда файлы','cv-save-to':'Сохранить в','cv-reset':'Сбросить','cv-near':'Рядом с оригиналом','cv-start':'Конвертировать','cv-add':'Добавить','cv-remove':'Убрать','cv-repeat':'Ещё раз','cv-stop':'Отменить очередь','cv-stopping':'Останавливаем…','cv-pending':'В очереди','cv-active':'Конвертация…','cv-done':'Готово','cv-cancel':'Отменено','cv-loading':'Читаем файлы…','cv-output':'Формат результата','cv-params':'Параметры','cv-quality':'Качество','cv-height':'Высота кадра','cv-original':'Как в оригинале','cv-auto':'Авто','cv-high':'Высокое','cv-small':'Меньший файл','cv-video':'Видео','cv-audio':'Аудио','cv-image':'Изображения','cv-all':'Все типы','cv-query':'Поиск по названию','cv-empty':'Подходящих загрузок пока нет. Можно выбрать файл с диска.','cv-selected':'Выбрано','cv-unlinked':'Ранняя загрузка','cv-locate':'Указать файл','cv-missing':'Файл перемещён или недоступен.','cv-format':'Этот формат пока не поддерживается.','cv-incomplete':'Исходный медиафайл повреждён или обрывается. Скачайте его заново.','cv-codec':'Не удалось прочитать файл или записать выбранный формат.','cv-tool':'Не удалось запустить FFmpeg или ffprobe.','cv-space':'Недостаточно места на диске.','cv-write':'Нет доступа к папке результата.','cv-different':'Содержимое отличается от сохранённой загрузки. Укажите оригинал.','cv-unverified':'Чтобы подтвердить старую загрузку, один раз укажите исходный файл.','cv-frames':'Для анимации выберите сохранение первого кадра.','cv-first':'Сохранить первый кадр анимации','cv-tracks':'Подтвердите выбор основных дорожек или выберите MKV с исходными параметрами.','cv-primary':'Использовать только основные дорожки','cv-hdr':'Для сохранения HDR выберите MKV с исходными параметрами.','cv-noaudio':'В файле нет звуковой дорожки.','cv-avif-size':'Для AVIF на Mac нужен непрозрачный исходник от 64 × 64.','cv-white':'Прозрачные области станут белыми.','cv-other':'Ещё форматы','cv-extract':'Извлечь звук','cv-earlier':'Местоположение будет проверено при добавлении.','cv-error':'Не удалось выполнить действие. Попробуйте ещё раз.','cv-none':'Выберите файлы.','cv-rest':'Ещё файлов','cv-searching':'Ищем загрузки…'
  }
  const en={
    'title-converter':'Converter','cv-send':'Convert…','cv-library':'From downloads','cv-disk':'From disk','cv-drop':'Drop files here','cv-save-to':'Save to','cv-reset':'Reset','cv-near':'Next to original','cv-start':'Convert','cv-add':'Add','cv-remove':'Remove','cv-repeat':'Convert again','cv-stop':'Cancel queue','cv-stopping':'Stopping…','cv-pending':'Queued','cv-active':'Converting…','cv-done':'Done','cv-cancel':'Cancelled','cv-loading':'Reading files…','cv-output':'Output format','cv-params':'Options','cv-quality':'Quality','cv-height':'Frame height','cv-original':'Original','cv-auto':'Auto','cv-high':'High','cv-small':'Smaller file','cv-video':'Video','cv-audio':'Audio','cv-image':'Images','cv-all':'All types','cv-query':'Search by name','cv-empty':'No matching downloads. You can choose a file from disk.','cv-selected':'Selected','cv-unlinked':'Earlier download','cv-locate':'Locate file','cv-missing':'The file has moved or is unavailable.','cv-format':'This format is currently unsupported.','cv-incomplete':'The source media is damaged or incomplete. Download it again.','cv-codec':'Could not read the file or write this format.','cv-tool':'Could not start FFmpeg or ffprobe.','cv-space':'Not enough disk space.','cv-write':'Cannot write to the output folder.','cv-different':'The contents differ from this download. Locate the original file.','cv-unverified':'Locate the original file once to confirm this earlier download.','cv-frames':'Choose first-frame export for animated images.','cv-first':'Save the first frame of animation','cv-tracks':'Confirm using the primary tracks or choose MKV with original settings.','cv-primary':'Use only the primary tracks','cv-hdr':'Choose MKV with original settings to preserve HDR.','cv-noaudio':'The file has no audio track.','cv-avif-size':'AVIF on Mac requires an opaque image of at least 64 × 64.','cv-white':'Transparent areas will turn white.','cv-other':'More formats','cv-extract':'Extract audio','cv-earlier':'The file location will be checked when added.','cv-error':'The action failed. Please try again.','cv-none':'Select files.','cv-rest':'More files','cv-searching':'Searching downloads…'
  }
  Object.assign(ru,{'cv-send':'Конвертировать','cv-preview':'Предпросмотр','cv-play':'Смотреть видео','cv-targets':'Доступные форматы','cv-clip-limit':'Первые 8 секунд','cv-frame-preview':'Первый кадр','cv-no-preview':'Предпросмотр недоступен.','cv-file-missing':'Файл не найден','cv-select':'Выбрать файл','cv-unselect':'Снять выбор'})
  Object.assign(en,{'cv-send':'Convert','cv-preview':'Preview','cv-play':'Play video','cv-targets':'Output formats','cv-clip-limit':'First 8 seconds','cv-frame-preview':'First frame','cv-no-preview':'Preview unavailable.','cv-file-missing':'File not found','cv-select':'Select file','cv-unselect':'Deselect'})
  Object.assign(T.ru,ru);Object.assign(T.en,en)
  const $=id=>document.getElementById('cv-'+id)
  const files=new Map(), prefs=new Map(), pendingLocations=new Map(), selected=new Set()
  const formats={video:['mp4','mov','mkv','webm'],audio:['mp3','m4a','wav'],image:['jpg','png','webp']}
  const extra={video:['avi'],audio:[],image:['avif','tif','bmp','gif']}
  const nameFormat=v=>({jpg:'JPEG',tif:'TIFF'})[v]||v.toUpperCase()
  let focusId=null, working=false,stopping=false,loading=0,folder='',issues=[],version=0,catalog=[],more=false,queryTimer
  const call=(channel,...args)=>desktop.invoke('converter-'+channel,...args)
  const previews=createConverterPreview({call,element,nameFormat})
  function element(tag,cls,value) {
    const node=document.createElement(tag)
    if(cls) node.className=cls
    if(value!==undefined) node.textContent=value
    return node
  }
  function action(label,fn) {
    const b=element('button','text-action',label);b.type='button';b.onclick=fn;return b
  }
  function errorText(code) {return t(Object.hasOwn(ru,'cv-'+code)?'cv-'+code:'cv-error')}
  function options(kind,group) {
    if(!prefs.has(kind)) prefs.set(kind,{target:kind==='image' && group.some(f=>f.alpha)?'png':formats[kind][0],quality:'auto',height:0,first:false,primary:false,expanded:false,params:false})
    return prefs.get(kind)
  }
  function selection(label,values,current,onchange) {
    const field=element('label','cv-field'),select=element('select','sel')
    field.append(element('span','',label),select)
    for(const [value,text] of values) select.add(new Option(text,value))
    select.value=current
    select.onchange=()=>onchange(select.value)
    return {field,select}
  }
  function check(label,checked,change) {
    const field=element('label','cv-check'),input=element('input')
    input.type='checkbox';input.checked=checked;input.onchange=()=>change(input.checked)
    field.append(input,document.createTextNode(label));return field
  }
  function statusLine(f) {
    if(f.status==='failed') return errorText(f.code)
    if(f.status==='done') return t('cv-done')+' · '+f.outputName
    if(f.status==='active') return t('cv-active')+(Number.isFinite(f.percent)?' '+f.percent+'%':'')
    return f.status?t('cv-'+f.status):displaySize(f.bytes)
  }
  function row(f) {
    const node=element('div','cv-file'),detail=element('div','cv-file-detail')
    node.id='cv-file-'+f.id
    const title=element('strong','',f.name);title.title=f.name
    const status=element('span','cv-status',statusLine(f));status.id='cv-status-'+f.id
    if(f.status==='failed') status.classList.add('cv-error')
    if(f.kind!=='audio') node.append(previews.thumb(f,()=>previews.open(f)))
    detail.append(title,status);node.append(detail)
    if(f.status==='done') node.append(action(t('reveal-file'),async()=>{
      if(!await call('reveal',f.result).catch(()=>false)){issues=[{code:'missing',name:f.outputName}];feedback()}
    }))
    if(['done','failed','cancel'].includes(f.status)) node.append(action(t('cv-repeat'),()=>{f.status='';render()}))
    if(!['active','pending'].includes(f.status)) {
      const remove=action('×',()=>{files.delete(f.id);render()})
      remove.setAttribute('aria-label',t('cv-remove')+' · '+f.name);remove.title=t('cv-remove');node.append(remove)
    }
    return node
  }
  function groupView(kind,group) {
    const pref=options(kind,group),section=element('section','cv-group')
    const heading=element('div','cv-group-head'),list=element('div','cv-file-list')
    heading.append(element('h2','',t('cv-'+kind)+' · '+group.length))
    if(group.length>1) {
      const toggle=action(pref.expanded?'− '+t('cv-rest'):'＋ '+t('cv-rest')+' ('+(group.length-1)+')',()=>{pref.expanded=!pref.expanded;render()})
      toggle.setAttribute('aria-expanded',String(pref.expanded));heading.append(toggle)
    }
    const visible=pref.expanded?group:[group.find(f=>f.status==='active')||group.find(f=>f.id===focusId)||group.find(f=>f.status==='failed')||group[0]]
    visible.forEach(f=>list.append(row(f)))
    section.append(heading,list)
    const draft=group.filter(f=>!f.status)
    if(!draft.length) return section
    const controls=element('div','cv-group-controls')
    const choice=selection(t('cv-output'),formats[kind].map(f=>[f,nameFormat(f)]),pref.target,v=>{pref.target=v;render()})
    for(const [label,values] of [['cv-other',extra[kind]],['cv-extract',kind==='video' && draft.some(f=>f.audio)?formats.audio:[]]]) {
      if(!values.length) continue
      const subgroup=element('optgroup');subgroup.label=t(label)
      for(const v of values) {
        const option=new Option(nameFormat(v),v)
        if(v==='avif' && draft.some(f=>f.avif===false)){option.disabled=true;option.title=t('cv-avif-size')}
        subgroup.append(option)
      }
      choice.select.append(subgroup)
    }
    if(!Array.from(choice.select.options).some(o=>o.value===pref.target && !o.disabled)) pref.target=formats[kind][0]
    choice.select.value=pref.target
    controls.append(choice.field)
    if(kind==='image' && ['jpg','bmp'].includes(pref.target) && draft.some(f=>f.alpha)) controls.append(element('span','cv-hint',t('cv-white')))
    section.append(controls)
    const details=element('details','cv-options');details.open=pref.params
    details.ontoggle=()=>{pref.params=details.open}
    details.append(element('summary','',t('cv-params')))
    const fields=element('div','cv-group-controls')
    if(kind!=='image'||['jpg','webp','avif'].includes(pref.target)) fields.append(selection(t('cv-quality'),['auto','high','small'].map(v=>[v,t('cv-'+v)]),pref.quality,v=>{pref.quality=v;render()}).field)
    if(kind==='video' && !formats.audio.includes(pref.target)) fields.append(selection(t('cv-height'),[['0',t('cv-original')],['720','720p'],['1080','1080p']],String(pref.height),v=>{pref.height=Number(v);render()}).field)
    if(fields.childElementCount){details.append(fields);section.append(details)}
    if(draft.some(f=>f.frames)) section.append(check(t('cv-first'),pref.first,v=>{pref.first=v;updateFooter()}))
    if(draft.some(f=>f.tracks) && !(pref.target==='mkv'&&pref.quality==='auto'&&!pref.height)) section.append(check(t('cv-primary'),pref.primary,v=>{pref.primary=v;updateFooter()}))
    return section
  }
  function feedback() {
    $('feedback').textContent=loading?t('cv-loading'):issues.slice(0,4).map(i=>[i.name,errorText(i.code)].filter(Boolean).join(' · ')).join('\n')
    if(!loading && issues.length>4) $('feedback').textContent+=' (+'+(issues.length-4)+')'
    $('locate').replaceChildren()
    for(const [id,name] of pendingLocations) {
      const line=element('div','cv-location');line.append(element('span','',name),action(t('cv-locate'),()=>collect(async()=>{
        const result=await call('locate',id)
        if(result.items.length)pendingLocations.delete(id)
        return result
      })));$('locate').append(line)
    }
  }
  function updateFooter() {
    const draft=[...files.values()].filter(f=>!f.status)
    const needsChoice=draft.some(f=>{
      const p=prefs.get(f.kind)
      return f.frames&&!p.first || f.tracks&&!p.primary && !(p.target==='mkv'&&p.quality==='auto'&&!p.height)
    })
    $('start').textContent=working?t(stopping?'cv-stopping':'cv-stop'):t('cv-start')+(draft.length>1?' ('+draft.length+')':'')
    $('start').disabled=working?stopping:!draft.length||needsChoice||!!loading
    $('folder').querySelector('span').textContent=folder||t('cv-near')
    $('folder').title=folder||t('cv-near');$('reset').hidden=!folder
  }
  function render() {
    previews.forget($('groups'))
    $('groups').replaceChildren()
    for(const kind of Object.keys(formats)) {
      const group=[...files.values()].filter(f=>f.kind===kind)
      if(group.length) $('groups').append(groupView(kind,group))
      else prefs.delete(kind)
    }
    $('empty').hidden=!!files.size||!!loading||!!issues.length||!!pendingLocations.size
    feedback();updateFooter()
  }
  async function collect(get) {
    loading++;issues=[];render()
    try {
      const data=await get()
      if(data.items.length) focusId=data.items[0].id
      for(const item of data.items) {
        const existing=files.get(item.id)
        if(!existing) files.set(item.id,{...item,status:''})
        else if(['done','cancel','failed'].includes(existing.status)) existing.status=''
      }
      for(const item of data.unresolved||[])pendingLocations.set(item.id,item.name)
      issues.push(...data.issues)
    } catch {issues.push({code:'error'})}
    finally {
      loading--;render()
      if(screen.classList.contains('active') && focusId) document.getElementById('cv-file-'+focusId)?.scrollIntoView({block:'nearest'})
    }
  }
  function open(channel,id) {showScreen('converter');return collect(()=>call(channel,id))}
  $('browse').onclick=()=>collect(()=>call('browse'))
  const screen=document.getElementById('screen-converter')
  screen.ondragover=e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();screen.classList.add('cv-drag')}}
  screen.ondragleave=e=>{if(!screen.contains(e.relatedTarget))screen.classList.remove('cv-drag')}
  screen.ondrop=e=>{e.preventDefault();screen.classList.remove('cv-drag');const dropped=Array.from(e.dataTransfer.files);if(dropped.length)collect(()=>desktop.dropConverterFiles(dropped))}
  async function chooseFolder(reset) {try{folder=await call('folder',reset);updateFooter()}catch{issues=[{code:'write'}];feedback()}}
  $('folder').onclick=()=>chooseFolder(false);$('reset').onclick=()=>chooseFolder(true)
  $('start').onclick=async()=>{
    if(working){stopping=true;updateFooter();await call('cancel').catch(()=>{stopping=false;updateFooter()});return}
    const jobs=[]
    for(const file of files.values()) if(!file.status){
      const {target,quality,height,first,primary}=prefs.get(file.kind)
      jobs.push({id:file.id,target,quality,height,first,primary});file.status='pending';file.percent=null
    }
    if(!jobs.length) return
    working=true;issues=[];render()
    try {if(!await call('start',jobs)) throw Error('busy')}
    catch {issues=[{code:'error'}]}
    finally {
      for(const job of jobs){const f=files.get(job.id);if(f && ['pending','active'].includes(f.status)) f.status=''}
      working=false;stopping=false;render()
    }
  }
  desktop.on('converter-progress',(_,update)=>{
    const f=files.get(update.id)
    if(!f)return
    const previous=f.status
    Object.assign(f,{status:update.status,percent:update.percent,result:update.result,outputName:update.name,code:update.code})
    if(previous==='active' && f.status==='active'){
      const status=document.getElementById('cv-status-'+f.id);if(status)status.textContent=statusLine(f)
    }else render()
  })
  function pickerCount() {
    $('count').textContent=selected.size?t('cv-selected')+' · '+selected.size:''
    $('add').disabled=!selected.size
  }
  function showChoices() {
    previews.forget($('choices'))
    $('choices').replaceChildren()
    for(const item of catalog) {
      const card=element('article','cv-choice'),label=element('label'),cb=element('input'),text=element('div')
      cb.type='checkbox';cb.checked=selected.has(item.id)
      cb.setAttribute('aria-label',t('cv-select')+' · '+item.name)
      cb.onchange=()=>{if(cb.checked)selected.add(item.id);else selected.delete(item.id);pickerCount()}
      const thumb=previews.thumb(item,()=>previews.open(item,{label:t(cb.checked?'cv-unselect':'cv-select'),apply:()=>cb.click()}))
      const title=element('strong','',item.name);title.title=item.name
      const meta=[item.kind?t('cv-'+item.kind):null,displaySize(item.bytes),new Date(item.finished).toLocaleDateString(lang)]
      if(!item.linked) meta.push(t('cv-unlinked'))
      const description=meta.filter(Boolean).join(' · ')
      const ext=item.name.match(/\.([a-z0-9]{1,5})$/i)?.[1]
      const note=element('small','',[ext?nameFormat(ext.toLowerCase()):meta[0],displaySize(item.bytes)].filter(Boolean).join(' · '));note.title=description
      text.append(title,note);label.append(cb,text);card.append(thumb,label);$('choices').append(card)
    }
    if(!catalog.length)$('choices').append(element('p','cv-hint',t('cv-empty')))
    $('more').hidden=!more;pickerCount()
  }
  async function list(append=false) {
    const gen=++version
    if(!append){catalog=[];previews.forget($('choices'));$('choices').textContent=t('cv-searching');$('more').hidden=true}
    $('more').disabled=true
    try {
      const page=await call('library',{before:append?catalog.at(-1)?.id:null,kind:$('kind').value,query:$('query').value.trim()})
      if(gen!==version)return
      catalog=append?catalog.concat(page.items):page.items;more=page.more;showChoices()
    } catch {if(gen===version){$('choices').textContent=t('cv-error');$('more').hidden=true}}
    finally {if(gen===version)$('more').disabled=false}
  }
  let audioReceiver=null
  function library(receiver=null){
    audioReceiver=receiver
    selected.clear();$('query').value='';translate();$('kind').selectedIndex=0;pickerCount();$('picker').showModal();$('query').focus();list()
  }
  $('library').onclick=()=>library()
  $('close').onclick=()=>$('picker').close()
  $('picker').addEventListener('close',()=>{version++;clearTimeout(queryTimer);previews.forget($('choices'));$('choices').replaceChildren()})
  $('kind').onchange=()=>list();$('more').onclick=()=>list(true)
  $('query').oninput=()=>{version++;clearTimeout(queryTimer);queryTimer=setTimeout(()=>list(),150)}
  $('add').onclick=()=>{const ids=[...selected],receive=audioReceiver||collect;$('picker').close();receive(()=>call('pick',ids))}
  function translate() {
    const kind=$('kind').value
    const filters=audioReceiver?['sound','video','audio']:['','video','audio','image']
    $('kind').replaceChildren(...filters.map(v=>new Option(t('cv-'+(v&&v!=='sound'?v:'all')),v)))
    $('kind').value=filters.includes(kind)?kind:filters[0];$('kind').setAttribute('aria-label',t('cv-all'))
    $('query').placeholder=t('cv-query');$('query').setAttribute('aria-label',t('cv-query'))
    $('close').setAttribute('aria-label',t('dismiss'))
    render();if($('picker').open)showChoices()
  }
  document.addEventListener('downloadash-language',translate);translate()
  return {open,library}
})()

