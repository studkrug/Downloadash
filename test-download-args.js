// Юнит-тесты чистых функций download-args.js (без сети, без electron).
// Запуск: node test-download-args.js
const assert = require('assert')
const { isYouTubeUrl, isInstagramUrl, isSupportedUrl, isVimeoLoginError, availableFormats, buildArgs } = require('./download-args')

const ctx = { ffmpeg: 'ffmpeg', cookiesPath: 'C:/cookies.txt', downloadPath: 'C:/dl' }
const S = { quality: 'best', format: 'h264' }
let n = 0
function ok(name, cond) { assert.ok(cond, 'FAIL: ' + name); n++; console.log('  ok:', name) }

// isInstagramUrl
ok('IG post', isInstagramUrl('https://www.instagram.com/p/Cabc123/'))
ok('IG reel', isInstagramUrl('https://instagram.com/reel/Cxyz/'))
ok('IG stories', isInstagramUrl('https://www.instagram.com/stories/user/123/'))
ok('IG not youtube', !isInstagramUrl('https://youtube.com/watch?v=abc'))
ok('IG not vimeo', !isInstagramUrl('https://vimeo.com/123'))

// isSupportedUrl
ok('supports instagram', isSupportedUrl('https://instagram.com/p/Cabc123/'))
ok('supports youtube', isSupportedUrl('https://youtube.com/watch?v=abcdefghijk'))
ok('supports vimeo', isSupportedUrl('https://vimeo.com/123456'))
ok('supports vk', isSupportedUrl('https://vk.com/video-1_2'))
ok('supports pinterest', isSupportedUrl('https://pin.it/abc'))
ok('rejects random', !isSupportedUrl('https://example.com/x'))
ok('rejects lookalike Pinterest hostname', !isSupportedUrl('https://pinterest.com.example.org/pin/1'))
ok('accepts localized Pinterest hostname', isSupportedUrl('https://www.pinterest.co.uk/pin/1'))
ok('rejects an unexpected port or URL credentials', !isSupportedUrl('https://id@vimeo.com/123') && !isSupportedUrl('https://vk.com:8080/video-1_2'))

// buildArgs cookie binding
const igArgs = buildArgs('https://instagram.com/reel/Cxyz/', true, S, ctx)
ok('instagram gets --cookies', igArgs.includes('--cookies'))

const ytArgs = buildArgs('https://youtube.com/watch?v=abcdefghijk', true, S, ctx)
ok('youtube gets --cookies', ytArgs.includes('--cookies'))

const vimeoArgs = buildArgs('https://vimeo.com/123456', true, S, ctx)
ok('vimeo uses the configured session', vimeoArgs.includes('--cookies') && vimeoArgs[vimeoArgs.indexOf('--cookies') + 1] === ctx.cookiesPath)
ok('vimeo audio uses the session too', buildArgs('https://player.vimeo.com/video/123456', true, { audioOnly: true }, ctx).includes('--cookies'))
ok('vimeo without a saved session stays anonymous', !buildArgs('https://vimeo.com/123456', false, S, ctx).includes('--cookies'))
ok('lookalike domains never receive a Vimeo session', !buildArgs('https://vimeo.com.example.org/123456', true, S, ctx).includes('--cookies'))

const vimeoLogin = 'ERROR: [vimeo] 123456: The web client only works when logged-in. Use --cookies'
ok('recognises the actual Vimeo login error', isVimeoLoginError('https://vimeo.com/123456', vimeoLogin))
ok('recognises explicit sign-in requirement', isVimeoLoginError('https://player.vimeo.com/video/123456', 'ERROR: [vimeo] You must be logged in to download this video.'))
ok('only the Vimeo failure is classified', !isVimeoLoginError('https://vk.com/video-1_2', vimeoLogin))
ok('Vimeo network errors are distinct from login', !isVimeoLoginError('https://vimeo.com/123456', 'ERROR: HTTP Error 403: Forbidden'))
ok('a warning does not change the cause of the final error', !isVimeoLoginError('https://vimeo.com/123456', 'WARNING: only works when logged-in\nERROR: video not found'))

const vkArgs = buildArgs('https://vk.com/video-1_2', true, S, ctx)
ok('vk does NOT get --cookies', !vkArgs.includes('--cookies'))

// Instagram audio-only also gets cookies
const igAudio = buildArgs('https://instagram.com/p/Cabc/', true, { audioOnly: true, audioFormat: 'mp3' }, ctx)
ok('instagram audio gets --cookies', igAudio.includes('--cookies'))

// withCookies=false → no cookies even for IG/YT
const igNoCookies = buildArgs('https://instagram.com/p/Cabc/', false, S, ctx)
ok('instagram no cookies when withCookies=false', !igNoCookies.includes('--cookies'))

const streams = [
  {vcodec:'hvc1.1.6.L120', acodec:'none', height:2160}, {vcodec:'avc1.64001f', acodec:'mp4a',height:720},
  {vcodec:'vp09.02', acodec:'none',height:1080}, {vcodec:'none',acodec:'opus'},
  {vcodec:'av01',acodec:'opus',height:720}, {vcodec:'hev1',height:480,has_drm:true}
]
ok('codec availability respects the current cap', availableFormats(streams,'1080').join() === 'h264,webm')
ok('HEVC prefix from a non-YouTube source', availableFormats(streams,'best').includes('h265'))
ok('audio and storyboard thumbnails do not imply a video codec', availableFormats([{vcodec:'none',acodec:'opus'},{ext:'mhtml',vcodec:'avc1'}]).length === 0)
const silentAvc = { vcodec:'avc1', acodec:'none', height:720 }
const silentVp9 = { vcodec:'vp9', acodec:'none', height:720 }
const audibleVp9 = { ...silentVp9, acodec:'opus' }
ok('a silent H.264 alternative is hidden when only another combined stream has sound',
  availableFormats([silentAvc,audibleVp9],'720').join() === 'webm')
ok('a source without any audio can still offer either video codec',
  availableFormats([silentAvc,silentVp9],'720').join() === 'h264,webm')
ok('separate audio makes a video-only H.264 stream usable',
  availableFormats([silentAvc,{vcodec:'none',acodec:'mp4a'}],'720').includes('h264'))
const subArgs = buildArgs('https://vimeo.com/123', false, {...S,subtitles:true}, ctx)
const languages = subArgs[subArgs.indexOf('--sub-langs')+1].split(',').map(pattern=>new RegExp('^(?:'+pattern+')$'))
ok('subtitles include English and Russian regional variants',
  ['en','ru','en-US','ru-RU','en-orig'].every(tag=>languages.some(pattern=>pattern.test(tag))))
ok('subtitles still exclude other languages', !['fr','de','rua'].some(tag=>languages.some(pattern=>pattern.test(tag))))
for (const format of ['h264','h265','webm','auto']) {
  const args = buildArgs('https://vimeo.com/123', false, {format, quality:'720', subtitles:true}, ctx)
  const selector = args[args.indexOf('-f') + 1]
  ok(format + ' uses downloader defaults for pacing', !args.some(arg => ['--sleep-requests','--sleep-interval','--max-sleep-interval','--limit-rate'].includes(arg)))
  ok(format + ' never exceeds the resolution limit', selector.split('/').every(branch => branch.includes('[height<=720]')))
  ok(format + ' requests subtitles for video', args.includes('--write-subs') && args.includes('--convert-subs'))
}
for (const audioFormat of ['mp3','m4a','wav']) {
  const args = buildArgs('https://vimeo.com/123', false, {audioOnly:true,audioFormat,subtitles:true}, ctx)
  ok(audioFormat + ' output and no subtitle sidecars', args[args.indexOf('--audio-format') + 1] === audioFormat && !args.includes('--write-subs'))
}
console.log('\nAll ' + n + ' assertions passed.')

// Optional offline integration test with the Windows binaries shipped by the app.
if (process.argv.includes('--media')) {
  const fs = require('node:fs')
  const os = require('node:os')
  const path = require('node:path')
  const {pathToFileURL} = require('node:url')
  const {spawnSync,execFileSync} = require('node:child_process')
  const temp = fs.realpathSync(os.tmpdir())
  const dir = fs.mkdtempSync(path.join(temp,'downloadash-media-'))
  const ffmpeg = path.resolve(__dirname,'bin/ffmpeg.exe')
  const ytdlp = path.resolve(__dirname,'bin/yt-dlp.exe')
  const cwd = {cwd:dir,windowsHide:true,encoding:'utf8'}
  const ff = args => execFileSync(ffmpeg,['-hide_banner','-loglevel','error',...args],cwd)
  const track = (file,vcodec,acodec) => ({
    format_id:file.split('.')[0],url:pathToFileURL(path.join(dir,file)).href,
    ext:path.extname(file).slice(1),vcodec,acodec,width:64,height:64
  })
  const subtitle = [{ext:'vtt',data:'WEBVTT\n\n00:00:00.000 --> 00:00:00.250\nTest caption\n'}]
  function sample(id,formats,format,subtitles=false) {
    const url='https://vimeo.com/'+id
    const info={id,title:id,extractor:'vimeo',extractor_key:'Vimeo',webpage_url:url,formats,
      subtitles:subtitles?{'en-US':subtitle,'ru-RU':subtitle}:{}}
    const args=buildArgs(url,false,{format,subtitles},{ffmpeg,downloadPath:dir})
    // Only the extractor input is replaced. The streams and postprocessing are real.
    return spawnSync(ytdlp,['--enable-file-urls','--no-cache-dir','--load-info-json','-',...args.slice(0,-2)],
      {...cwd,input:JSON.stringify(info)})
  }
  try {
    const picture=['-f','lavfi','-i','color=blue:size=64x64:rate=4']
    ff([...picture,'-t','0.5','-c:v','libx264','-an','avc.mp4'])
    ff([...picture,'-f','lavfi','-i','sine=duration=0.5','-t','0.5','-c:v','libvpx-vp9','-c:a','libopus','sound.webm'])
    ff(['-i','sound.webm','-c:v','copy','-an','vp9.webm'])
    const avc=track('avc.mp4','avc1','none')
    const vp9=track('vp9.webm','vp9','none')
    const sound=track('sound.webm','vp9','opus')
    const unavailable=sample('1',[avc,sound],'h264')
    assert.equal(unavailable.status,1,unavailable.stderr)
    assert.match(unavailable.stderr,/format is not available/i)
    const withSound=sample('2',[avc,sound],'webm',true)
    assert.equal(withSound.status,0,withSound.stderr)
    ff(['-i','2 [2] [webm-best].webm','-map','0:a:0','-f','null','-'])
    for (const tag of ['en-US','ru-RU']) {
      assert.match(fs.readFileSync(path.join(dir,'2 [2] [webm-best].'+tag+'.srt'),'utf8'),/Test caption/)
    }
    for (const [format,stream] of [['h264',avc],['webm',vp9]]) {
      const silent=sample('3',[stream],format)
      assert.equal(silent.status,0,silent.stderr)
      ff(['-i','3 [3] ['+format+'-best].'+stream.ext,'-map','0:v:0','-f','null','-'])
    }
    console.log('Bundled downloader and FFmpeg passed sound, silent video and regional SRT checks.')
  } finally {
    const actual=fs.realpathSync(dir)
    assert.equal(path.dirname(actual),temp)
    assert.ok(path.basename(actual).startsWith('downloadash-media-'))
    fs.rmSync(actual,{recursive:true,force:true})
  }
}
