const soundUI=(()=>{
 const screen=document.getElementById('screen-sound')
 const $=id=>document.getElementById('snd-'+id)
 const tr=(ru,en)=>lang==='en'?en:ru
 const svg=key=>'<svg aria-hidden="true"><use href="#i-'+key+'"/></svg>'
 const escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const button=(id,label,cls='text-action',extra='')=>'<button id="snd-'+id+'" class="'+cls+'" '+extra+'>'+label+'</button>'
 const checked=v=>v?'checked':''
 const pressed=v=>'aria-pressed="'+v+'"'
 const queue=new Map(),unresolved=new Map()
 const profile={music:null,speech:null}
 const modes={music:['small','large','kim'],speech:['mrx','bandit']}
 const names=()=>({small:tr('Быстро','Fast'),large:tr('Баланс','Balanced'),kim:tr('Высокое качество','High quality'),mrx:tr('Быстро','Fast'),bandit:tr('Тщательно','Detailed')})
 const help=()=>({
  small:tr('Для черновика и длинных записей. В музыке могут остаться следы вокала.','For drafts and long tracks. Some vocals may remain in the music.'),
  large:tr('Подходит для большинства песен. Чище, чем в быстром режиме.','For most songs. More separation than Fast.'),
  kim:tr('Для чистого вокала и минусовки. Без ускорения потребуется больше времени.','For isolated vocals and backing tracks. Slower without acceleration.'),
  mrx:tr('Для интервью и подкастов с негромким фоном.','For interviews and podcasts with a quiet background.'),
  bandit:tr('Для диалогов на фоне музыки и окружающих звуков.','For dialogue over music and ambient sound.')
 })
 let kind='music',cap=null,checking=false,selected=null,goal=0,format='wav',folder='',tracks=[true,true,false],busy='',message='',loaded=false,loading=0
 const labels=()=>kind==='speech'?[tr('Речь','Speech'),tr('Фон','Background')]:[tr('Вокал','Vocals'),tr('Музыка','Music')]
 const list=()=>Array.from(queue.values())
 const results=()=>list().filter(f=>f.key)
 const profileId=()=>profile[kind]||(cap?.[kind]?kind==='music'?'kim':'bandit':kind==='music'?'small':'mrx')
 const call=async(action,value)=>{
  const reply=await desktop.invoke('sound',action,value)
  if(reply.error)throw Error(reply.error)
  return reply.data
 }
 function error(code){
  const messages={
   'missing-model':tr('Нужен модуль разделения.','The separation module is missing.'),
   network:tr('Не удалось загрузить модуль. Проверьте подключение и повторите.','Could not download the module. Check your connection and try again.'),
   integrity:tr('Файл модуля не прошёл проверку. Выберите правильный файл или повторите загрузку.','Module verification failed. Choose the correct file or try again.'),
   engine:tr('Не удалось разделить звук. Попробуйте быстрый режим.','Could not separate the audio. Try Fast mode.'),
   tool:tr('Не найден обработчик звука. Проверьте установку Downloadash.','Missing audio engine. Check your installation.'),
   silent:tr('Микс не слышен. Включите хотя бы одну дорожку.','The mix is silent. Enable at least one track.'),
   length:tr('Не совпала длительность дорожек. Проверьте запись.','Track length mismatch. Check the recording.'),
   noaudio:tr('В файле нет звуковой дорожки.','The file has no audio stream.'),
   different:tr('Файл изменился. Добавьте его заново.','The source changed. Add it again.'),
   missing:tr('Файл не найден.','File not found.'),
   write:tr('Выберите другую папку для сохранения.','Choose a different output folder.'),
   space:tr('Не хватает места на диске.','Not enough space on disk.'),
   cancel:tr('Операция отменена.','Cancelled.'),
   incomplete:tr('Запись обрывается до конца файла.','The recording ends prematurely.')
  }
  return messages[code]||tr('Не удалось обработать файл.','Could not process this file.')
 }
 function note(text){message=text;if($('feedback'))$('feedback').textContent=text}
 const player=createSoundPlayer((key,offset)=>call('read',{key,offset}),()=>note(error('missing')))
 const elapsed=s=>s<60?Math.max(1,Math.round(s))+tr(' с',' s'):Math.floor(s/60)+tr(' мин ',' min ')+Math.floor(s%60)+tr(' с',' s')
 function status(f){
  const device=f.device==='gpu'?(desktop.platform==='darwin'?'Core ML':tr('Видеокарта','GPU')):f.device==='cpu'?tr('Процессор','CPU'):''
  if(f.error)return error(f.error)
  if(f.key)return [f.saved?tr('Сохранено','Saved'):tr('Готово','Ready'),names()[f.mode],device,elapsed(f.elapsed)].join(' · ')
  if(f.stage==='active')return [device,f.percent+'%',f.left?tr('Осталось около ','About ')+elapsed(f.left):''].filter(Boolean).join(' · ')
  if(f.stage==='checking')return tr('Проверяем файл…','Checking file…')
  if(f.stage==='decode')return tr('Извлекаем звук…','Reading audio…')
  if(f.stage==='load')return tr('Подготовка к разделению…','Preparing…')
  return [f.kind==='audio'?tr('Аудио','Audio'):tr('Видео','Video'),f.duration?elapsed(f.duration):'',f.audioStreams.find(s=>s.index===f.stream)?.channels>2?tr('Сведение в стерео','Stereo downmix'):''].filter(Boolean).join(' · ')
 }
 async function refresh(){
  if(checking||busy)return
  checking=true;render()
  try{cap=await call('status')}
  catch(e){note(error(e.message));cap={}}
  finally{checking=false;render()}
 }
 function ask(title,body,options){
  return new Promise(resolve=>{
   const d=document.createElement('dialog')
   d.className='snd-prompt'
   d.innerHTML='<h2>'+escape(title)+'</h2><p>'+escape(body)+'</p><div></div>'
   for(const [id,caption] of options){
    const b=document.createElement('button')
    b.className=id==='ok'?'cv-action':'text-action';b.textContent=caption;b.onclick=()=>d.close(id)
    d.lastChild.append(b)
   }
   d.onclose=()=>{const v=d.returnValue;d.remove();resolve(v)}
   document.body.append(d);d.showModal()
  })
 }
 async function clear(){
  if(busy||loading)return false
  if(results().some(f=>!f.saved)){
   if(await ask(tr('Начать заново?','Start over?'),tr('Несохранённые дорожки будут удалены.','Unsaved tracks will be removed.'),[['',tr('Назад','Back')],['ok',tr('Продолжить','Continue')]])!=='ok')return false
  }
  player.render(null)
  const ids=results().map(r=>r.key)
  queue.clear();unresolved.clear();selected=null;message=''
  await call('clear',ids)
  render();return true
 }
 async function collect(get){
  if(busy)return
  if(results().length&&!await clear())return
  loading++;note(tr('Читаем файлы…','Reading files…'));render()
  try{
   const data=await get()
   let issues=[]
   for(const f of data.items){
    if(f.kind==='image'||!f.audioStreams?.length){issues.push(f.name+' · '+error('noaudio'));continue}
    if(!queue.has(f.id))queue.set(f.id,{...f,stream:f.audioStreams[0].index})
   }
   for(const u of data.unresolved||[])unresolved.set(u.id,u.name)
   for(const issue of data.issues||[])issues.push([issue.name,error(issue.code)].filter(Boolean).join(' · '))
   note(issues.join('\n'))
  }catch{note(error('file'))}
  finally{loading--;render()}
 }
 async function run(){
  if(busy||loading||!queue.size||checking)return
  const mode=profileId(),jobs=list().filter(f=>!f.key).map(f=>({id:f.id,stream:f.stream}))
  if(!jobs.length)return
  busy='separate';message='';render()
  try{
   const pack=await call('model',mode)
   let source
   if(!pack.ready){
    const decision=await ask(tr('Первое использование','First use'),tr('Загрузить модуль «','Download “')+names()[mode]+tr('»? ','”? ')+displaySize(pack.bytes)+'. '+tr('После загрузки интернет не нужен. Записи останутся на компьютере. Можно выбрать локальный файл ','Once installed, no internet is required. Recordings stay on your computer. You can also select ')+pack.name,
     [['',tr('Отмена','Cancel')],['local',tr('С диска','From disk')],['ok',tr('Загрузить и разделить','Download and separate')]])
    if(!decision)return
    source=decision==='ok'?'download':'local'
   }
   for(const job of jobs)Object.assign(queue.get(job.id),{error:'',stage:'',mode})
   tracks=[goal!==2,goal!==1,false]
   const reply=await call('start',{mode,jobs,source})
   if(reply.cancelled)message=error('cancel')
  }catch(e){message=error(e.message)}
  finally{
   for(const f of queue.values())if(!f.key)f.stage=''
   busy='';selected=results()[0]||null;render()
  }
 }
 async function save(){
  if(busy||!results().length||!tracks.some(Boolean))return
  player.pause()
  const jobs=results().map(f=>({key:f.key,format,lang,tracks:[0,1,2].filter(i=>tracks[i]),
    levels:f.levels.map((v,i)=>f.mute[i]||f.solo>=0&&f.solo!==i?0:v/100)}))
  if(tracks[2]&&jobs.some(job=>!job.levels.some(Boolean)))return note(error('silent'))
  busy='save';message='';render()
  try{
   const reply=await call('save',jobs)
   if(reply.cancelled)message=error('cancel')
  }catch(e){message=error(e.message)}
  finally{busy='';render()}
 }
 async function gpu(){
  if(!cap?.offer||busy)return
  const ok=await ask(tr('Ускорение NVIDIA','NVIDIA acceleration'),tr('Загрузить библиотеки NVIDIA и ONNX Runtime из PyPI? ','Download NVIDIA and ONNX Runtime libraries from PyPI? ')+displaySize(cap.packBytes)+'. '+tr('На время установки потребуется 4,2 ГБ на диске.','Setup requires 4.2 GB of free space.'),[['',tr('Отмена','Cancel')],['ok',tr('Загрузить','Download')]])
  if(ok!=='ok')return
  busy='pack';render()
  try{cap=await call('pack');message=cap.music?tr('Ускорение подключено.','Acceleration is ready.'):tr('Видеокарта сейчас недоступна.','GPU is currently unavailable.')}
  catch(e){message=error(e.message)}
  finally{busy='';render()}
 }
 desktop.on('sound-progress',(_evt,m)=>{
  if(m.stage==='model'||m.stage==='pack')return note(tr('Загружаем модуль · ','Downloading module · ')+m.percent+'%')
  const f=m.key&&!m.id?results().find(r=>r.key===m.key):queue.get(m.id)
  if(!f)return
  if(m.stage==='fallback'){
   if(cap&&['kim','bandit'].includes(f.mode))cap[kind]=false
   f.fallback=true
   return note(tr('Ускорение не подошло для этой записи. Продолжаем на процессоре с тем же качеством.','Acceleration was unsuitable for this track. Continuing on the CPU at the same quality.'))
  }
  if(m.stage==='ready')Object.assign(f,m,{levels:[100,100],mute:[false,false],solo:-1,saved:false})
  else if(m.stage==='save')return note(tr('Сохраняем ','Saving ')+f.name)
  else if(m.stage==='published'){f.output=m.output;f.outputName=m.name;return}
  else if(m.stage==='saved'){f.saved=true;f.error='';message=''}
  else if(m.stage==='save-error'||m.stage==='error'){f.error=m.code;message=error(m.code)}
  else Object.assign(f,m)
  const row=$('row-'+f.id)
  if(row){
   row.querySelector('small').textContent=status(f)
   const bar=row.querySelector('progress');bar.hidden=m.stage!=='active'
   if(!bar.hidden)bar.value=m.percent
   if(m.stage==='decode')row.scrollIntoView({block:'nearest'})
  }
  if(m.stage==='load'&&message&&!f.fallback)note('')
 })

 function mixer(f){
  const pair=labels()
  const tracksMarkup=pair.map((text,i)=>`<div class="snd-track" id="snd-track${i}">
   <div class="snd-channel">
    <div class="snd-line"><strong>${text}</strong>
    ${button('mute'+i,'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>','snd-mute','aria-label="'+tr('Отключить ','Mute ')+text+'"')}
    ${button('solo'+i,tr('Соло','Solo'),'snd-solo','aria-label="'+tr('Только ','Only ')+text+'"')}</div>
    <div class="snd-line"><input id="snd-level${i}" type="range" min="0" max="100" aria-label="${text}"><span id="snd-value${i}"></span></div>
   </div>
   <div class="snd-wave"><canvas width="960" height="96" id="snd-wave${i}"></canvas><input id="snd-seek${i}" type="range" min="0" max="1" step=".0001" aria-label="${tr('Позиция','Position')}"></div></div>`).join('')
  return `<div class="cv-group snd-mixer">
   <div class="snd-line"><strong class="snd-name">${escape(f.name)}</strong><small>${escape(status(f))}</small></div>
   <div class="snd-transport snd-line">${button('play','▶','cv-action')}<span id="snd-time"></span><div class="mode-switch">${button('mix',tr('Дорожки','Tracks'),'')}${button('original',tr('Оригинал','Original'),'')}</div></div>
   ${tracksMarkup}
   <div class="snd-exports snd-line"><strong>${tr('Сохранить','Export')}</strong>
   ${[...pair,tr('Микс','Mix')].map((s,i)=>'<label><input id="snd-export'+i+'" type="checkbox" '+checked(tracks[i])+'>'+s+'</label>').join('')}
   <select class="sel" id="snd-format" aria-label="${tr('Формат','Format')}">${['wav','mp3','m4a'].map(v=>'<option value="'+v+'" '+(v===format?'selected':'')+'>'+v.toUpperCase()+'</option>').join('')}</select></div>
   <small>${tr('Громкость и соло влияют только на микс.','Volume and solo only affect the mix.')} ${results().length>1?tr('Набор дорожек и формат общие для всех файлов.','The same tracks and format apply to all files.'):''}</small>
   ${f.output?button('reveal',svg('folder-v2')+tr('Показать в папке','Show in folder')):''}</div>`
 }
 function render(){
  if(!loaded)return
  const label=labels(),mode=profileId(),ready=!!selected,locked=!!busy||loading>0
  const waiting=checking&&!profile[kind]&&!cap
  const disabled=locked?'disabled':''
  const title='<h1 id="sound-title" class="screen-title">'+t('title-sound')+'</h1>'
  const actions=button('clear',ready?svg('plus')+tr('Новый файл','New file'):tr('Очистить','Clear'),'text-action',disabled)
  const tools=ready?'':`<div class="cv-tools">
   ${button('library',t('cv-library'),'btn-secondary',disabled)}
   ${button('disk',svg('plus')+t('cv-disk'),'text-action',disabled)}
   <div class="mode-switch">${button('music',tr('Песня','Song'),'',pressed(kind==='music')+' '+disabled)}${button('speech',tr('Разговор','Speech'),'',pressed(kind==='speech')+' '+disabled)}</div>
   <label class="snd-profile"><span>${tr('Режим','Mode')}</span><select class="sel" id="snd-mode" aria-label="${tr('Режим','Mode')}" ${waiting?'disabled':disabled}>${waiting?'<option>'+tr('Подбираем…','Detecting…')+'</option>':modes[kind].map(id=>'<option value="'+id+'" '+(id===mode?'selected':'')+'>'+names()[id]+'</option>').join('')}</select></label>
  </div><div class="snd-desc"><small>${checking?tr('Проверяем ускорение…','Checking acceleration…'):help()[mode]}</small>
  ${cap?.offer?button('gpu',tr('Подключить ускорение NVIDIA','Enable NVIDIA acceleration'),'text-action',disabled):''}</div>`
  const empty=!queue.size&&!unresolved.size
  const body=empty?`<button id="snd-empty" ${disabled}>${svg('audio')}<span>${tr('Перетащите сюда аудио или видео','Drop audio or video here')}</span><small>${tr('Можно добавить несколько файлов сразу','You can add several files at once')}</small></button>`:
    list().filter(f=>!ready||list().length>1).map(f=>{
     const streams=!ready&&f.audioStreams.length>1?`<select class="sel snd-stream" ${disabled} aria-label="${tr('Аудиодорожка','Audio stream')}">${f.audioStreams.map((a,i)=>'<option value="'+a.index+'" '+(a.index===f.stream?'selected':'')+'>'+escape([i+1,a.language,a.title,a.channels+' '+tr('кан.','ch')].filter(Boolean).join(' · '))+'</option>').join('')}</select>`:''
     return `<div class="cv-file" id="snd-row-${f.id}">${svg(f.kind==='audio'?'audio':'film')}<div class="cv-file-detail"><strong>${escape(f.name)}</strong><small class="${f.error?'cv-error':''}">${escape(status(f))}</small><progress max="100" hidden></progress></div>${streams}
     ${ready?f.key?button('select-'+f.id,selected===f?tr('Выбрано','Selected'):tr('Слушать','Listen'),'text-action',selected===f||locked?'disabled':''):'':
      button('remove-'+f.id,svg('close'),'text-action',disabled+' aria-label="'+tr('Убрать','Remove')+'"')}</div>`
    }).join('')
  const locations=Array.from(unresolved.values(),u=>'<div class="cv-location"><span>'+escape(u.name)+'</span>'+button('locate-'+u.id,t('cv-locate'),'text-action',disabled)+'</div>').join('')
  const options=ready||empty?'':`<label class="snd-goal">${tr('Что сохранить','Keep')}<select id="snd-goal" class="sel" ${disabled}>${[tr('Обе дорожки','Both tracks'),...label.map(n=>tr('Только '+n.toLowerCase(),n+' only'))].map((n,i)=>'<option '+(i===goal?'selected':'')+'>'+n+'</option>').join('')}</select></label>`
  const startLabel=busy?tr('Отменить','Cancel'):ready?(results().length>1?tr('Сохранить все','Save all'):tr('Сохранить','Save')):queue.size>1?tr('Разделить все','Separate all'):tr('Разделить','Separate')
  screen.innerHTML=`<div class="snd-title">${title}${!empty?actions:''}</div>${tools}
   <div class="cv-body">${ready?mixer(selected):''}${body}${locations}${options}</div>
   <div id="snd-feedback" role="status">${escape(message)}</div>
   <div class="cv-footer"><div><span class="folder-label">${t('cv-save-to')}</span>${button('folder',svg('folder-v2')+'<span>'+escape(folder||t('cv-near'))+'</span>','text-action',disabled)}
   ${folder?button('reset',t('cv-reset'),'text-action',disabled):''}</div>
   ${button('start',startLabel,busy?'btn-secondary':'cv-action',!busy&&(checking||loading||!queue.size||ready&&!tracks.some(Boolean))?'disabled':'')}</div>`
  const on=(id,fn)=>{if($(id))$(id).onclick=fn}
  const browse=()=>collect(()=>desktop.invoke('converter-browse','sound'))
  on('disk',browse);on('empty',browse)
  on('library',()=>converterUI.library(collect))
  on('clear',clear);on('gpu',gpu)
  for(const key of ['music','speech'])on(key,()=>{kind=key;goal=0;message='';render()})
  if($('mode'))$('mode').onchange=e=>{profile[kind]=e.target.value;render()}
  if($('goal'))$('goal').onchange=e=>{goal=e.target.selectedIndex}
  for(const [id,f] of queue){
   on('remove-'+id,()=>{queue.delete(id);render()})
   on('select-'+id,()=>{selected=f;render()})
   const select=$('row-'+id)?.querySelector('select')
   if(select)select.onchange=()=>{f.stream=Number(select.value);render()}
  }
  for(const [id,u] of unresolved)on('locate-'+id,()=>collect(async()=>{
   const r=await desktop.invoke('converter-locate',id)
   if(r.items.length)unresolved.delete(id)
   return r
  }))
  for(const reset of [false,true])on(reset?'reset':'folder',async()=>{
   try{folder=await call('folder',reset);render()}catch{note(error('write'))}
  })
  on('start',async()=>{
   if(busy){$('start').disabled=true;await call('cancel');return}
   if(ready)await save()
   else await run()
  })
  if(ready){
   for(let i=0;i<3;i++){
    $('export'+i).disabled=locked
    $('export'+i).onchange=e=>{tracks[i]=e.target.checked;$('start').disabled=!tracks.some(Boolean)}
   }
   $('format').disabled=locked;$('format').onchange=e=>format=e.target.value
   on('reveal',()=>call('reveal',selected.output).catch(()=>note(error('missing'))))
  }
  player.render(selected)
 }
 document.addEventListener('downloadash-navigation',e=>{
  if(e.detail!=='sound'){player.pause();return}
  loaded=true
  if(checking||busy)render()
  else refresh()
 })
 document.addEventListener('downloadash-language',render)
 new MutationObserver(()=>{if(selected)player.render(selected)}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']})
 document.addEventListener('keydown',e=>{
  if(e.code==='Space'&&screen.classList.contains('active')&&selected&&e.target===document.body){e.preventDefault();$('play').click()}
 })
 const dropTarget=()=>screen.classList.contains('active')||document.getElementById('screen-home').classList.contains('active')
 window.addEventListener('dragover',e=>{
  if(!dropTarget()||!e.dataTransfer.types.includes('Files')||document.querySelector('dialog[open]'))return
  e.preventDefault();e.dataTransfer.dropEffect=busy?'none':'copy'
  screen.classList.toggle('snd-drag',!busy)
 })
 const endDrag=()=>screen.classList.remove('snd-drag')
 window.addEventListener('dragleave',e=>{if(!e.relatedTarget)endDrag()})
 window.addEventListener('blur',endDrag)
 window.addEventListener('drop',e=>{
  endDrag()
  if(!dropTarget()||document.querySelector('dialog[open]'))return
  e.preventDefault()
  const files=Array.from(e.dataTransfer.files)
  if(files.length&&!busy){
   if(!screen.classList.contains('active'))showScreen('sound')
   collect(()=>desktop.dropConverterFiles(files))
  }
 })
 return {open(id){showScreen('sound');return collect(()=>desktop.invoke('converter-card',id))}}
})()
