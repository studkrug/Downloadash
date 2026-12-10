const fs = require('node:fs/promises')
const {execFile} = require('node:child_process')
const {promisify} = require('node:util')
const {pipeline} = require('node:stream/promises')
const {webpStillHeader} = require('./image-frames.cjs')
const decode = promisify(execFile)
const invalid = () => Error('invalid-image')

async function validatePng(file, bytes, signal) {
  // Decoders can recover pixels from a PNG that was cut just before IEND.
  const handle = await fs.open(file,'r')
  const header = Buffer.alloc(8)
  const end = Buffer.from('0000000049454e44ae426082','hex')
  try {
    let offset = 8, hasPixels = false
    for (;;) {
      signal?.throwIfAborted()
      if (offset+12>bytes || (await handle.read(header,0,8,offset)).bytesRead!==8) throw Error('invalid-image')
      const length = header.readUInt32BE(0), type = header.toString('latin1',4)
      if (offset===8 && (type!=='IHDR' || length!==13)) throw Error('invalid-image')
      if (type==='IDAT' && length>0) hasPixels = true
      if (type==='IEND') {
        const tail = Buffer.alloc(12)
        if (!hasPixels || (await handle.read(tail,0,12,offset)).bytesRead!==12 || !tail.equals(end)) throw Error('invalid-image')
        break
      }
      offset += 12+length
    }
  } finally { await handle.close() }
}

// Small reads share a buffer. Large payloads can be skipped without loading the whole image.
class ImageReader {
  constructor(handle,size,signal) {
    this.handle=handle
    this.size=size
    this.signal=signal
    this.pos=0
    this.buffer=Buffer.alloc(0)
    this.start=0
  }
  skip(n) {
    if(n<0 || this.pos+n>this.size) throw invalid()
    this.pos+=n
  }
  async view(n) {
    this.signal?.throwIfAborted()
    if(this.pos+n>this.size) throw invalid()
    if(this.pos<this.start || this.pos+n>this.start+this.buffer.length) {
      this.start=this.pos
      const buf=Buffer.allocUnsafe(Math.min(65536,this.size-this.pos))
      const {bytesRead}=await this.handle.read(buf,0,buf.length,this.pos)
      if(bytesRead<n) throw invalid()
      this.buffer=buf.subarray(0,bytesRead)
    }
    return this.buffer.subarray(this.pos-this.start)
  }
  async take(n) {
    const bytes=(await this.view(n)).subarray(0,n)
    this.skip(n)
    return bytes
  }
}

async function checkJpeg(reader) {
  // EXIF thumbnails can contain an EOI of their own. Skip marker payloads;
  // accept trailing bytes after the primary image (e.g. a motion photo).
  reader.skip(2)
  for (;;) {
    const buf=await reader.view(1), marker=buf.indexOf(0xff)
    if(marker<0) { reader.skip(buf.length);continue }
    reader.skip(marker+1)
    let code
    do { code=(await reader.take(1))[0] } while(code===0xff)
    if(code===0xd9) return
    if(code===0 || code===1 || (code>=0xd0 && code<=0xd8)) continue
    const size=(await reader.take(2)).readUInt16BE()
    reader.skip(size-2)
  }
}

async function checkGif(reader) {
  const header=await reader.take(13)
  function palette(flags) { if(flags&128) reader.skip(3*(2<<(flags&7))) }
  palette(header[10])
  for (;;) {
    const block=(await reader.take(1))[0]
    if(block===0x3b) return
    if(block===0x21) reader.skip(1) // Extension label
    else if(block===0x2c) {
      palette((await reader.take(9))[8])
      reader.skip(1) // LZW code size
    } else throw invalid()
    for (;;) {
      const length=(await reader.take(1))[0]
      if(!length) break
      reader.skip(length)
    }
  }
}

const strictDecode=['-nostdin','-v','error','-xerror','-err_detect','crccheck+explode','-abort_on','empty_output_stream']
async function checkWebp(reader,ffmpeg,signal) {
  const riff=await reader.take(12),end=8+riff.readUInt32LE(4)
  if(end>reader.size || end<20) throw invalid()
  let canvas, animated=false, animationHeader=false, count=0
  const first=await reader.view(8)
  if(first.toString('latin1',0,4)==='VP8X') {
    if(first.readUInt32LE(4)!==10 || end<30) throw invalid()
    reader.skip(8)
    const flags=await reader.take(10)
    animated=!!(flags[0]&2)
    canvas={w:1+flags.readUIntLE(4,3),h:1+flags.readUIntLE(7,3),alpha:!!(flags[0]&16)}
  }
  async function nextChunk() {
    if(reader.pos+8>end) throw invalid()
    const header=await reader.take(8),size=header.readUInt32LE(4)
    if(reader.pos+size+(size%2)>end) throw invalid()
    return {type:header.toString('latin1',0,4),size}
  }
  if(!animated) {
    while(reader.pos<end) {
      const {type,size}=await nextChunk()
      if(type==='ANIM' || type==='ANMF') throw invalid()
      if(type==='VP8 ' || type==='VP8L') count++
      reader.skip(size+(size%2))
    }
    if(count!==1) throw invalid()
    return false
  }
  async function* frames() {
    while(reader.pos<end) {
      const {type,size}=await nextChunk()
      if(type==='ANMF') {
        if(!animationHeader || size<=16) throw invalid()
        const box=await reader.take(16),w=1+box.readUIntLE(6,3),h=1+box.readUIntLE(9,3)
        if(2*box.readUIntLE(0,3)+w>canvas.w || 2*box.readUIntLE(3,3)+h>canvas.h) throw invalid()
        // Each ANMF has its own compressed pixels. Feed them to a single still-WebP decoder.
        yield webpStillHeader({w,h,alpha:canvas.alpha,length:size-16})
        for(let remaining=size-16;remaining>0;) {
          const bytes=(await reader.view(1)).subarray(0,remaining)
          reader.skip(bytes.length)
          remaining-=bytes.length
          yield bytes
        }
        count++
      } else {
        if(type==='ANIM') {
          if(size!==6) throw invalid()
          animationHeader=true
        }
        reader.skip(size)
      }
      reader.skip(size%2)
    }
    if(!count) throw invalid()
  }
  const task=decode(ffmpeg,[...strictDecode,'-protocol_whitelist','pipe','-f','image2pipe','-c:v','webp',
    '-i','pipe:0','-map','0:v:0','-fps_mode','passthrough','-progress','pipe:1','-stats_period','3600','-f','null','-'],
    {windowsHide:true,signal})
  const [input,result]=await Promise.allSettled([pipeline(frames(),task.child.stdin,{signal}),task])
  signal?.throwIfAborted()
  if(result.status==='rejected') throw result.reason
  if(input.status==='rejected') throw input.reason
  const lastFrame=Array.from(result.value.stdout.matchAll(/^frame=(\d+)\s*$/gm)).at(-1)
  if(result.value.stderr.trim() || Number(lastFrame?.[1])!==count) throw invalid()
  return true
}

async function validateSavedImage(type,file,bytes,ffmpeg,signal) {
  const demuxers={png:'png_pipe,apng',jpg:'jpeg_pipe',webp:'webp_pipe',gif:'gif',bmp:'bmp_pipe'}
  if(!Object.hasOwn(demuxers,type)) return
  if(type==='png') await validatePng(file,bytes,signal)
  else {
    const handle=await fs.open(file,'r')
    try {
      const reader=new ImageReader(handle,bytes,signal)
      if(type==='jpg') await checkJpeg(reader)
      if(type==='gif') await checkGif(reader)
      if(type==='webp' && await checkWebp(reader,ffmpeg,signal)) return
      if(type==='bmp' && (await reader.take(14)).readUInt32LE(2)>bytes) throw invalid()
    } finally { await handle.close() }
  }
  const args=[...strictDecode,'-protocol_whitelist','file','-format_whitelist',demuxers[type],'-i',file,'-map','0:v:0']
  if(type==='jpg' || type==='bmp') args.push('-frames:v','1')
  const {stderr}=await decode(ffmpeg,[...args,'-f','null','-'],{signal,windowsHide:true})
  if(stderr.trim()) throw invalid()
}
module.exports={validateSavedImage}
