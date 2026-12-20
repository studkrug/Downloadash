const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const {spawn,execFile} = require('node:child_process')
const {promisify} = require('node:util')
const execMedia = promisify(execFile)
const {fingerprint} = require('./file-identity.cjs')
const {frameInfo,extractWebp} = require('./image-frames.cjs')
const {publish} = require('./page-image-files.cjs')

const inputs = {
  video: 'mp4 m4v mov mkv webm avi flv 3gp 3g2 ogv ts mts m2ts mpeg mpg wmv'.split(' '),
  audio: 'mp3 m4a aac opus ogg oga flac wav alac aif aiff wma'.split(' '),
  image: 'jpg jpeg png apng webp avif tif tiff bmp gif ico'.split(' ')
}
const outputs = {
  video: ['mp4','mov','mkv','webm','avi','mp3','m4a','wav'],
  audio: ['mp3','m4a','wav'],
  image: ['jpg','png','webp','avif','tif','bmp','gif']
}
// The bundled Jellyfin macOS build uses SVT-AV1. Its encoder accepts opaque images of at least 64 by 64.
const avifEncoder=process.platform==='darwin'?'libsvtav1':'libaom-av1'
function supportsAvif(info) {
  return avifEncoder==='libaom-av1' || (!info.alpha && info.video?.width>=64 && info.video?.height>=64)
}
const inputOptions = ['-protocol_whitelist','file','-format_whitelist',
  'mov,matroska,avi,flv,live_flv,ogg,mpegts,mpeg,mpegvideo,asf,mp3,aac,flac,wav,aiff,caf,image2,jpeg_pipe,png_pipe,webp_pipe,webp_anim,tiff_pipe,bmp_pipe,gif,apng,ico']
function kindOf(file) {
  const ext = path.extname(file).slice(1).toLowerCase()
  return Object.keys(inputs).find(kind=>inputs[kind].includes(ext))
}
function run(binary,args,{signal,progress,timeout=0,background=false,checkInput=false}={}) {
  return new Promise((resolve,reject)=>{
    if (signal?.aborted) return reject(Error('cancel'))
    const child=spawn(binary,args,{windowsHide:true,stdio:['ignore','pipe','pipe']})
    if (background && child.pid) {
      // Let downloads use the CPU first when encoding competes for it.
      try { os.setPriority(child.pid,os.constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* Best effort on restricted hosts. */ }
    }
    let output='', diagnostic='', partial='', expired=false
    const stop=()=>child.kill('SIGKILL')
    const timer=timeout && setTimeout(()=>{ expired=true; stop() },timeout)
    signal?.addEventListener('abort',stop,{once:true})
    child.stdout.setEncoding('utf8').on('data',chunk=>{
      if (!progress) { output=(output+chunk).slice(-1024*1024); return }
      const lines=(partial+chunk).split(/\r?\n/)
      partial=lines.pop()
      for (const line of lines) if (line.startsWith('out_time_us=')) progress(Number(line.slice(12))/1e6)
    })
    let inputError=false
    child.stderr.setEncoding('utf8').on('data',chunk=>{
      const log=diagnostic+chunk
      if(checkInput && /file ended prematurely|premature end of file|partial file|packet corrupt|corrupt input packet|error during demuxing|error demuxing input|invalid data found when processing input/i.test(log)) inputError=true
      diagnostic=log.slice(-4096)
    })
    let spawnError
    child.once('error',error=>{spawnError=error})
    child.once('close',code=>{
      clearTimeout(timer)
      signal?.removeEventListener('abort',stop)
      if (signal?.aborted) return reject(Error('cancel'))
      if (spawnError) return reject(Error('tool'))
      if (inputError) return reject(Error('incomplete'))
      if (expired || code!==0) return reject(Error(/no space left/i.test(diagnostic)?'space':'codec'))
      resolve(output)
    })
  })
}
async function probe(binary,file,kind,signal) {
  const args=['-v','error',...inputOptions]
  if (kind==='image') args.push('-count_packets','-read_intervals','%+#2')
  args.push('-show_entries','format=duration:stream=index,codec_type,codec_name,width,height,pix_fmt,color_transfer,nb_frames,nb_read_packets,channels,sample_rate,duration,duration_ts,time_base:stream_tags=title,language:stream_disposition=attached_pic','-of','json','-i',file)
  const data=JSON.parse(await run(binary,args,{signal,timeout:20000}))
  const streams=data.streams||[]
  const videos=streams.filter(s=>s.codec_type==='video' && !s.disposition?.attached_pic)
  const audios=streams.filter(s=>s.codec_type==='audio')
  const subtitles=streams.filter(s=>s.codec_type==='subtitle')
  const video=videos[0], audio=audios[0]
  if (!video && (kind==='image' || !audio)) throw Error('codec')
  const mediaKind=kind==='image'?'image':video?'video':'audio'
  const special=kind==='image'?await frameInfo(file):{}
  const multi=kind==='image' && (special.multi || Number(video.nb_frames)>1 || Number(video.nb_read_packets)>1 || video.codec_name==='apng')
  const alphaStream=kind==='image' && videos.find(s=>s.tags?.title?.toLowerCase()==='alpha' && /^gray/.test(s.pix_fmt))
  const alpha=!!special.webp?.alpha || !!alphaStream || /^(?:yuva|gbrap|rgba|bgra|argb|abgr|ya|pal8)/.test(video?.pix_fmt||'')
  return {kind:mediaKind,video,audio,audios,subtitles,alpha,alphaStream,webp:special.webp,duration:Number(data.format?.duration)||0,multi,
    extra: kind!=='image' && (videos.length>1 || audios.length>1 || subtitles.length>0),
    hdr:['smpte2084','arib-std-b67'].includes(video?.color_transfer)}
}
const videoProfiles={
  mp4:['h264','libx264','aac','aac'], mov:['h264','libx264','aac','aac'],
  mkv:['h264','libx264','aac','aac'], webm:['vp9','libvpx-vp9','opus','libopus'],
  avi:['mpeg4','mpeg4','mp3','libmp3lame']
}

async function previewMedia(ffmpeg,file,mode,signal) {
  const {info}=file
  if(!info.video || (mode==='clip' && info.kind!=='video')) throw Error('format')
  const clip=mode==='clip', limit=mode==='thumb'?256:clip?640:1024
  const scale='scale=w=min(iw\\,'+limit+'):h=min(ih\\,'+limit+'):force_original_aspect_ratio=decrease:reset_sar=1'
  let source=file.path, temp
  try {
    if(info.webp) {
      temp=await fs.mkdtemp(path.join(os.tmpdir(),'downloadash-preview-'))
      source=await extractWebp(source,info.webp,temp,ffmpeg,run,signal)
    }
    const args=['-v','error','-nostdin',...inputOptions,'-threads','2','-i',source]
    if(info.alphaStream) args.push('-filter_complex','[0:'+info.video.index+'][0:'+info.alphaStream.index+']alphamerge,'+scale+'[v]','-map','[v]')
    else args.push('-map','0:V:0','-vf',clip?'fps=15,'+scale+',pad=ceil(iw/2)*2:ceil(ih/2)*2':info.kind==='video'?scale+',thumbnail=12':scale)
    if(clip) args.push('-map','0:a:0?','-t','8','-c:v','libvpx','-deadline','realtime','-cpu-used','8','-pix_fmt','yuv420p',
      '-b:v','700k','-c:a','libopus','-ac','2','-b:a','64k','-f','webm')
    else args.push('-an','-frames:v','1','-c:v','libwebp','-quality',mode==='thumb'?'72':'89','-f','image2pipe')
    args.push('-threads','2','pipe:1')
    const job=execMedia(ffmpeg,args,{signal,windowsHide:true,encoding:'buffer',maxBuffer:clip?6*1024*1024:4*1024*1024,timeout:clip?25000:12000,killSignal:'SIGKILL'})
    if(job.child.pid) {
      try { os.setPriority(job.child.pid,os.constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* Best effort. */ }
    }
    const {stdout}=await job
    if(!stdout.length) throw Error('codec')
    return {type:clip?'video/webm':'image/webp',bytes:stdout}
  } finally { if(temp) await fs.rm(temp,{recursive:true,force:true}) }
}
function makeArgs(file,info,target,settings,out) {
  const {kind}=info
  if (!outputs[kind]?.includes(target)) throw Error('format')
  const {quality='auto',height=0,first=false}=settings
  if (!['auto','high','small'].includes(quality) || ![0,720,1080].includes(height)) throw Error('format')
  const args=['-hide_banner','-v','error','-nostdin','-xerror','-n','-progress','pipe:1','-nostats',...inputOptions,'-i',file.path]
  if (kind==='image') {
    if (info.multi && !first) throw Error('frames')
    const imageCodecs={jpg:'mjpeg',png:'png',webp:'libwebp',avif:avifEncoder,tif:'tiff',bmp:'bmp',gif:'gif'}
    if(target==='avif' && !supportsAvif(info)) throw Error('avif-size')
    const filters=[]
    let src='[0:'+info.video.index+']'
    if(info.alphaStream) {
      filters.push(src+'[0:'+info.alphaStream.index+']alphamerge[rgba]')
      src='[rgba]'
    }
    if(target==='avif' && info.alpha) {
      filters.push(src+'format=rgba,split[c][a];[c]format=yuv444p[color];[a]alphaextract,setparams=colorspace=bt709[alpha]')
      args.push('-filter_complex',filters.join(';'),'-map','[color]','-map','[alpha]','-colorspace:v:1','bt709','-frames:v:1','1')
    } else {
      if(['jpg','bmp'].includes(target)) {
        filters.push(src+'format=rgba,split[fg][bg];[bg]lutrgb=r=255:g=255:b=255:a=255[white];[white][fg]overlay=format=rgb[out]')
        src='[out]'
      }
      if(filters.length) args.push('-filter_complex',filters.join(';'),'-map',src)
      else args.push('-map','0:V:0')
    }
    args.push('-frames:v:0','1','-c:v',imageCodecs[target])
    if (target==='jpg') args.push('-q:v',quality==='small'?'7':quality==='high'?'2':'3','-pix_fmt','yuvj444p')
    if (target==='webp') args.push('-quality',quality==='high'?'95':quality==='small'?'65':'85')
    if (target==='avif') {
      if(avifEncoder==='libaom-av1') args.push('-still-picture','1','-cpu-used','6')
      else args.push('-preset','8','-pix_fmt','yuv420p')
      args.push('-crf',quality==='small'?'38':quality==='high'?'18':'28')
    }
  } else if (info.extra && !settings.primary && !(target==='mkv' && !height && quality==='auto')) {
    throw Error('tracks')
  } else if (outputs.audio.includes(target)) {
    if (!info.audio) throw Error('noaudio')
    args.push('-map','0:a:0','-vn','-c:a',{mp3:'libmp3lame',m4a:'aac',wav:'pcm_s16le'}[target])
    if(target!=='wav') args.push('-b:a',quality==='high'?'320k':quality==='small'?'128k':'192k')
    if(target==='mp3' && info.audio.channels>2) args.push('-ac','2')
  } else if(target==='mkv' && !height && quality==='auto') {
    args.push('-map','0:V','-map','0:a?','-map','0:s?','-map','0:t?','-c','copy')
    info.subtitles.forEach((track,index)=>{
      if (track.codec_name==='mov_text') args.push('-c:s:'+index,'srt')
    })
  } else {
    const [video,encoder,audio,audioEncoder]=videoProfiles[target]
    const copyVideo=!height && quality==='auto' && info.video.codec_name===video &&
      (video!=='h264' || info.video.pix_fmt==='yuv420p')
    if (info.hdr && !copyVideo) throw Error('hdr')
    args.push('-map','0:V:0','-map','0:a:0?','-c:v',copyVideo?'copy':encoder)
    if(!copyVideo) {
      const filter=height ? 'scale=-2:trunc(min(ih\\,'+height+')/2)*2' : 'pad=ceil(iw/2)*2:ceil(ih/2)*2'
      args.push('-vf',filter,'-pix_fmt','yuv420p')
      if(target==='avi') args.push('-q:v',quality==='high'?'2':quality==='small'?'8':'4')
      else args.push('-crf',String((target==='webm'?31:22)+(quality==='high'?-5:quality==='small'?6:0)))
      if(target==='webm') args.push('-b:v','0','-row-mt','1','-cpu-used','4')
    }
    const copyAudio=info.audio?.codec_name===audio
    if(info.audio) {
      args.push('-c:a',copyAudio?'copy':audioEncoder)
      if(!copyAudio) args.push('-b:a','192k')
      if(!copyAudio && audio==='mp3' && info.audio.channels>2) args.push('-ac','2')
    }
    if(target==='mp4' || target==='mov') args.push('-movflags','+faststart')
  }
  return [...args,'-threads','4',out]
}
async function convert({ffmpeg,ffprobe,file,target,settings,folder,signal,progress}) {
  const info=file.info || await probe(ffprobe,file.path,file.kind,signal)
  const dir=folder || path.dirname(file.path)
  const stage=await fs.mkdtemp(path.join(dir,'.downloadash-convert-'))
  try {
    const temp=path.join(stage,'result.'+target)
    let source=file, sourceInfo=info
    if(info.webp && settings.first) {
      const still=await extractWebp(file.path,info.webp,stage,ffmpeg,run,signal)
      source={...file,path:still}
      sourceInfo=await probe(ffprobe,still,'image',signal)
    }
    const args=makeArgs(source,sourceInfo,target,settings,temp)
    await run(ffmpeg,args,{signal,background:true,checkInput:info.kind!=='image',progress:seconds=>{
      if(info.duration && info.kind!=='image' && Number.isFinite(seconds)) progress(Math.max(0,Math.min(99,Math.floor(seconds*100/info.duration))))
    }})
    const resultKind=outputs.audio.includes(target)?'audio':info.kind
    const result=await probe(ffprobe,temp,resultKind,signal)
    if (result.kind!==resultKind) throw Error('codec')
    if(file.stamp && fingerprint(await fs.stat(file.path,{bigint:true}))!==file.stamp) throw Error('different')
    signal?.throwIfAborted()
    const name=await publish(dir,path.parse(file.path).name+'.'+target,temp)
    return path.join(dir,name)
  } finally { await fs.rm(stage,{recursive:true,force:true}) }
}
module.exports={inputs,outputs,kindOf,supportsAvif,probe,convert,previewMedia,inputOptions}

