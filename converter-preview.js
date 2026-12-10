function createConverterPreview({call,element,nameFormat}) {
  const get=name=>document.getElementById('cv-'+name)
  const viewer=get('viewer'),stage=get('stage'),pending=new Map()
  let running=0,generation=0,mediaURL=''
  function icon(id) {
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),use=document.createElementNS(ns,'use')
    svg.setAttribute('aria-hidden','true');use.setAttribute('href','#i-'+id);svg.append(use)
    return svg
  }
  function duration(seconds) {
    const total=Math.max(0,Math.round(seconds||0)),minutes=Math.floor(total/60)
    return minutes+':'+String(total%60).padStart(2,'0')
  }
  function url(data) {return URL.createObjectURL(new Blob([data.bytes],{type:data.type}))}
  function clearMedia() {
    const video=stage.querySelector('video')
    if(video) {video.pause();video.removeAttribute('src');video.load()}
    stage.replaceChildren()
    if(mediaURL) URL.revokeObjectURL(mediaURL)
    mediaURL=''
  }
  const requests=new WeakMap()
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries) {
      if(isIntersecting && requests.has(target)) pending.set(target,requests.get(target))
      else pending.delete(target)
    }
    pump()
  })
  function pump() {
    while(running<2 && pending.size) {
      const [button,id]=pending.entries().next().value
      pending.delete(button)
      if(!button.isConnected) continue
      observer.unobserve(button);requests.delete(button);running++
      call('preview',id,'thumb').then(data=>{
        if(!button.isConnected) return
        if(['missing','different','unverified'].includes(data.code)) {
          button.title=t('cv-'+data.code)
          button.append(element('span','cv-duration',t(data.code==='missing'?'cv-file-missing':'cv-locate')))
          return
        }
        if(data.bytes) {
          const img=element('img'),src=url(data)
          img.alt='';img.onload=img.onerror=()=>URL.revokeObjectURL(src);img.src=src
          button.replaceChildren(img)
        }
        if(data.meta?.kind==='video' && !button.closest('.cv-file'))
          button.append(element('span','cv-duration',duration(data.meta.duration)))
      }).catch(()=>{}).finally(()=>{running--;pump()})
    }
  }
  function forget(container) {
    for(const b of container.querySelectorAll('.cv-thumb')) {observer.unobserve(b);pending.delete(b);requests.delete(b)}
  }
  function thumb(item,show) {
    const button=element('button','cv-thumb');button.type='button'
    const label=t('cv-preview')+' · '+item.name
    button.title=label;button.setAttribute('aria-label',label);button.onclick=show
    button.append(icon(({video:'film',audio:'audio',image:'images'})[item.kind]||'history'))
    if(item.kind!=='audio' || /\.og[ga]$/i.test(item.name)) {requests.set(button,item.id);observer.observe(button)}
    return button
  }
  async function open(item,select) {
    const token=++generation
    clearMedia()
    get('view-title').textContent=item.name;get('view-title').title=item.name
    get('view-close').setAttribute('aria-label',t('dismiss'))
    const choose=get('view-select')
    choose.hidden=!select;choose.textContent=select?.label||''
    choose.onclick=()=>{viewer.close();select?.apply()}
    get('view-meta').textContent='';get('view-formats').textContent=''
    get('view-status').textContent=t('cv-loading')
    if(!viewer.open) viewer.showModal()
    let data
    try { data=await call('preview',item.id,'still') } catch {data={code:'codec'}}
    if(token!==generation || !viewer.open) return
    const status=get('view-status')
    if(data.code) {
      status.textContent=t(['missing','different','unverified'].includes(data.code)?'cv-'+data.code:'cv-no-preview')
      stage.append(icon('images'))
      return
    }
    const {meta}=data
    get('view-meta').textContent=[t('cv-'+meta.kind),meta.width && meta.width+' × '+meta.height,
      meta.kind!=='image' && meta.duration && duration(meta.duration),displaySize(item.bytes)].filter(Boolean).join(' · ')
    get('view-formats').textContent=t('cv-targets')+' · '+meta.targets.map(nameFormat).join(', ')
    status.textContent=meta.frames?t('cv-frame-preview'):''
    if(!data.bytes) {stage.append(icon('audio'));return}
    const img=element('img');img.alt=item.name;mediaURL=url(data);img.src=mediaURL;stage.append(img)
    if(meta.kind!=='video') return
    const play=element('button','cv-play')
    play.append(icon('play'),document.createTextNode(t('cv-play')));stage.append(play)
    if(meta.duration>8) status.textContent=t('cv-clip-limit')
    play.onclick=async()=>{
      play.disabled=true;status.textContent=t('cv-loading')
      let clip
      try {clip=await call('preview',item.id,'clip')} catch {clip={code:'codec'}}
      if(token!==generation || !viewer.open) return
      if(!clip.bytes) {play.disabled=false;status.textContent=t('cv-no-preview');return}
      clearMedia()
      const video=element('video');video.controls=true;video.playsInline=true;video.setAttribute('aria-label',item.name)
      mediaURL=url(clip);video.src=mediaURL;stage.append(video)
      video.onerror=()=>{if(viewer.open && token===generation) status.textContent=t('cv-no-preview')}
      status.textContent=meta.duration>8?t('cv-clip-limit'):''
      video.play().catch(()=>{})
    }
  }
  get('view-close').onclick=()=>viewer.close()
  viewer.addEventListener('close',()=>{
    if(viewer.open) return
    generation++;clearMedia();call('preview-close').catch(()=>{})
  })
  return {thumb,open,forget}
}
