// A local demonstration. The simulated controls never touch the user's queue.
;(() => {
  const byId = id => document.getElementById(id)
  const dialog = byId('tour')
  const scenes = [...dialog.querySelectorAll('.tour-scene')]
  const steps = [
    {target:'#finder-youtube',title:'mode-search',caption:'tour-search',duration:6800},
    {target:'#finder-links',title:'mode-links',caption:'tour-link',duration:8500},
    {target:'.rail-btn[data-screen="images"]',title:'image-heading',caption:'tour-images',duration:7500}
  ]
  const sheet = dialog.querySelector('.tour-sheet')
  const spot = byId('tour-spot')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let step = 0, elapsed = 0, last = 0, frame = 0, playing = false, opened = false

  function place() {
    if (!dialog.open) return
    let target = document.querySelector(steps[step].target)
    if (!target.getClientRects().length) target = document.querySelector('.rail-btn[data-screen="home"]')
    const r = target.getBoundingClientRect()
    Object.assign(spot.style,{left:r.left-3+'px',top:r.top-3+'px',width:r.width+6+'px',height:r.height+6+'px'})
    const margin=12
    const fit=(v,size,total)=>Math.max(margin,Math.min(v,total-size-margin))
    const left = step === 2 ? r.right+margin : target.parentElement.getBoundingClientRect().left
    const top = step === 2 ? r.top : r.bottom+margin
    sheet.style.left=fit(left,sheet.offsetWidth,innerWidth)+'px'
    sheet.style.top=fit(top,sheet.offsetHeight,innerHeight)+'px'
  }

  function paint() {
    const progress = elapsed / steps[step].duration
    const changed = progress > .47
    const scene = scenes[step]
    scene.classList.toggle('tour-changed',changed)
    if (step === 0) {
      const song = t('example-query')
      byId('tour-typed').textContent = song.slice(0,Math.ceil(song.length*Math.min(1,progress*2.5)))
    }
  }
  function controls() {
    const ended = step === scenes.length-1 && elapsed >= steps[step].duration
    byId('tour-play').textContent = t(ended ? 'tour-replay' : playing ? 'tour-pause' : 'tour-play')
    byId('tour-next').textContent = t(step === scenes.length-1 ? 'tour-done' : 'tour-next')
    byId('tour-prev').disabled = step === 0
  }
  function showStep(index) {
    step = index
    elapsed = playing ? 0 : steps[step].duration
    scenes.forEach((scene,i)=>{scene.hidden = i !== index})
    byId('tour-step-title').textContent = t(steps[step].title)
    byId('tour-caption').textContent = t(steps[step].caption)
    byId('tour-sites').hidden = step !== 1
    dialog.querySelector('.tour-counter').textContent = (step+1)+' / '+scenes.length
    controls()
    paint()
    place()
  }
  function tick(now) {
    if (!playing || !dialog.open) return
    elapsed = Math.min(steps[step].duration,elapsed + Math.min(now-last,150))
    last = now
    paint()
    if (elapsed >= steps[step].duration) {
      if (step === scenes.length-1) { playing = false; controls(); return }
      showStep(step+1)
    }
    frame = requestAnimationFrame(tick)
  }
  function startClock() {
    cancelAnimationFrame(frame)
    last = performance.now()
    if (playing) frame = requestAnimationFrame(tick)
  }
  function openTour() {
    if (dialog.open) return
    dialog.querySelectorAll('.tour-song').forEach(el=>{el.textContent=t('example-query')})
    playing = !reduced.matches
    dialog.showModal()
    opened = true
    showStep(0)
    startClock()
    desktop.invoke('set-onboarding-done').catch(()=>{})
  }
  byId('open-tour').onclick = openTour
  const layout = new ResizeObserver(place)
  layout.observe(sheet)
  layout.observe(document.documentElement)
  byId('tour-close').onclick = () => dialog.close()
  byId('tour-prev').onclick = () => showStep(Math.max(0,step-1))
  byId('tour-next').onclick = () => { if (step === scenes.length-1) dialog.close(); else showStep(step+1) }
  byId('tour-play').onclick = () => {
    playing = !playing
    if (playing && step === scenes.length-1 && elapsed >= steps[step].duration) showStep(0)
    else if (playing && elapsed >= steps[step].duration) elapsed = 0
    controls()
    startClock()
  }
  dialog.addEventListener('close',()=>{playing = false; cancelAnimationFrame(frame)})
  Promise.all([initialLanguage,initialTheme,desktop.invoke('get-onboarding-done')])
    .then(([, ,seen])=>{if (!seen && !opened) openTour()}).catch(()=>{})
})()
