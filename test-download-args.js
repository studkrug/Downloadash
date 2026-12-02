// Юнит-тесты чистых функций download-args.js (без сети, без electron).
// Запуск: node test-download-args.js
const assert = require('assert')
const { isYouTubeUrl, isInstagramUrl, isSupportedUrl, availableFormats, buildArgs } = require('./download-args')

const ctx = { ffmpeg: 'ffmpeg', cookiesPath: 'C:/cookies.txt', downloadPath: 'C:/dl' }
const S = { quality: 'best', format: 'h264' }
let n = 0
const {videoResolutions} = require('./download-args')
const levels = videoResolutions([
  {width:1080,height:1920,vcodec:'avc1',acodec:'none'},
  {width:1280,height:720,vcodec:'vp9',acodec:'opus'},
  {width:1920,height:1080,vcodec:'none',acodec:'aac'},
  {width:1080,height:1920,vcodec:'avc1',acodec:'aac',has_drm:true},
  {width:2560,height:1440,vcodec:'avc1',ext:'mhtml'}])
ok('resolution menu follows source, orientation, audio compatibility and codec',
  levels.auto.join() === '1080,720' && levels.h264.join() === '1080' && levels.webm.join() === '720')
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
ok('rejects Vimeo pages and embeds', !isSupportedUrl('https://vimeo.com/72058568') && !isSupportedUrl('https://player.vimeo.com/video/72058568'))
ok('supports vk', isSupportedUrl('https://vk.com/video-1_2'))
ok('supports pinterest', isSupportedUrl('https://pin.it/abc'))
ok('rejects random', !isSupportedUrl('https://example.com/x'))
ok('rejects lookalike Pinterest hostname', !isSupportedUrl('https://pinterest.com.example.org/pin/1'))
ok('accepts localized Pinterest hostname', isSupportedUrl('https://www.pinterest.co.uk/pin/1'))
ok('rejects an unexpected port or URL credentials', !isSupportedUrl('https://id@youtube.com/watch?v=123') && !isSupportedUrl('https://vk.com:8080/video-1_2'))

// buildArgs cookie binding
const igArgs = buildArgs('https://instagram.com/reel/Cxyz/', true, S, ctx)
ok('instagram gets --cookies', igArgs.includes('--cookies'))

const ytArgs = buildArgs('https://youtube.com/watch?v=abcdefghijk', true, S, ctx)
ok('youtube gets --cookies', ytArgs.includes('--cookies'))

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
for (const [width,height,allowed] of [[480,854,true],[854,480,true],[480,480,true],[720,1280,false],[1280,720,false]]) {
  ok('codec availability for '+width+'x'+height+' at 480p',
    availableFormats([{...silentAvc,width,height}],'480').includes('h264') === allowed)
}
ok('a silent H.264 alternative is hidden when only another combined stream has sound',
  availableFormats([silentAvc,audibleVp9],'720').join() === 'webm')
ok('a source without any audio can still offer either video codec',
  availableFormats([silentAvc,silentVp9],'720').join() === 'h264,webm')
ok('separate audio makes a video-only H.264 stream usable',
  availableFormats([silentAvc,{vcodec:'none',acodec:'mp4a'}],'720').includes('h264'))
const subArgs = buildArgs('https://vk.com/video-1_123', false, {...S,subtitles:true}, ctx)
const languages = subArgs[subArgs.indexOf('--sub-langs')+1].split(',').map(pattern=>new RegExp('^(?:'+pattern+')$'))
ok('subtitles include English and Russian regional variants',
  ['en','ru','en-US','ru-RU','en-orig'].every(tag=>languages.some(pattern=>pattern.test(tag))))
ok('subtitles still exclude other languages', !['fr','de','rua'].some(tag=>languages.some(pattern=>pattern.test(tag))))
for (const format of ['h264','h265','webm','auto']) {
  const args = buildArgs('https://vk.com/video-1_123', false, {format, quality:'720', subtitles:true}, ctx)
  const selector = args[args.indexOf('-f') + 1]
  ok(format + ' uses downloader defaults for pacing', !args.some(arg => ['--sleep-requests','--sleep-interval','--max-sleep-interval','--limit-rate'].includes(arg)))
  ok(format + ' caps either dimension on every video branch',
    selector.includes('[height<=720]') && selector.includes('[width<=720]') &&
    selector.split('/').every(branch => /\[(?:height|width)<=720\]/.test(branch)))
  ok(format + ' requests subtitles for video', args.includes('--write-subs') && args.includes('--convert-subs'))
}
for (const audioFormat of ['mp3','m4a','wav']) {
  const args = buildArgs('https://vk.com/video-1_123', false, {audioOnly:true,audioFormat,subtitles:true}, ctx)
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
  function sample(id,formats,format,subtitles=false,quality='best',options={}) {
    const url='https://vk.com/video-1_'+id
    const info={id,title:id,extractor:'vk',extractor_key:'VK',webpage_url:url,formats,
      subtitles:subtitles?{'en-US':subtitle,'ru-RU':subtitle}:{}}
    const args=buildArgs(url,false,{format,subtitles,quality,...options},{ffmpeg,downloadPath:dir,pluginDir:path.resolve(__dirname,'plugins')})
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
    ff(['-f','lavfi','-i','color=blue:size=144x256:rate=4','-t','0.5','-c:v','libx264','-an','small.mp4'])
    const smallPortrait={...track('small.mp4','avc1','none'),width:144,height:256}
    const exact=sample('exact',[avc,smallPortrait],'h264',false,'best',{exactResolution:144})
    assert.equal(exact.status,0,exact.stderr)
    assert.match(ff(['-i','exact [exact] [h264-144p].mp4','-map','0:v','-frames:v','1','-f','framemd5','-']),/144x256/)
    const missing=sample('missing',[avc,smallPortrait],'auto',false,'best',{exactResolution:720})
    assert.notEqual(missing.status,0)
    assert.match(missing.stderr,/format is not available/i)
    for(const [ext,codec] of [['mp3','libmp3lame'],['m4a','aac']]){
      const original='tone.'+ext
      ff(['-f','lavfi','-i','anoisesrc=color=pink:r=48000','-t','3','-c:a',codec,'-b:a','64k',original])
      for(const rate of [128,256]){
        const converted=sample('sound-'+ext,[track(original,'none',ext==='m4a'?'aac':'mp3')],'auto',false,'best',
          {audioOnly:true,audioFormat:ext,audioBitrate:rate})
        assert.equal(converted.status,0,converted.stderr)
        const file=path.join(dir,'sound-'+ext+' [sound-'+ext+'] ['+ext+'-'+rate+'k].'+ext)
        const kbits=fs.statSync(file).size*8/3/1000
        assert.ok(Math.abs(kbits-rate)<rate*0.2,'Unexpected output bitrate '+kbits+' for '+file)
        ff(['-i',file,'-map','0:a','-f','null','-'])
      }
    }
    for (const [width,height] of [[480,854],[854,480],[720,1280]]) {
      const name='shape-'+width+'-'+height+'.mp4'
      ff(['-f','lavfi','-i','color=blue:size='+width+'x'+height+':rate=4','-t','0.5','-c:v','libx264','-an',name])
      const stream={...track(name,'avc1','none'),width,height}
      for (const format of ['auto','h264']) {
        const id='shape-'+width+'-'+height
        const result=sample(id,width===480?[smallPortrait,stream]:[stream],format,false,'480')
        assert.equal(result.status,Math.min(width,height)<=480?0:1,result.stderr)
        if (result.status) assert.match(result.stderr,/format is not available/i)
        else {
          const file=id+' ['+id+'] ['+format+'-480].mp4'
          const frameInfo=ff(['-i',file,'-map','0:v:0','-frames:v','1','-f','framemd5','-'])
          assert.ok(frameInfo.includes(width+'x'+height),'Unexpected saved dimensions: '+frameInfo)
        }
      }
    }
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
