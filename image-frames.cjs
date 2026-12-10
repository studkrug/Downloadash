const fs=require('node:fs/promises')
const {createReadStream,createWriteStream}=require('node:fs')
const path=require('node:path')
const {pipeline}=require('node:stream/promises')

async function readAt(handle,offset,length) {
  const bytes=Buffer.alloc(length)
  if((await handle.read(bytes,0,length,offset)).bytesRead!==length) throw Error('codec')
  return bytes
}
async function frameInfo(file) {
  const ext=path.extname(file).toLowerCase()
  if(!['.tif','.tiff','.webp'].includes(ext)) return {}
  const h=await fs.open(file,'r')
  try {
    if(ext!=='.webp') {
      const head=await readAt(h,0,8)
      const little=head.toString('ascii',0,2)==='II'
      const u16=(b,i)=>little?b.readUInt16LE(i):b.readUInt16BE(i)
      const u32=(b,i)=>little?b.readUInt32LE(i):b.readUInt32BE(i)
      if(u16(head,2)!==42) return {multi:true}
      const offset=u32(head,4)
      const count=u16(await readAt(h,offset,2),0)
      return {multi:!!u32(await readAt(h,offset+2+count*12,4),0)}
    }
    const head=await readAt(h,0,20)
    if(head.toString('ascii',12,16)!=='VP8X') return {}
    const extended=await readAt(h,20,10)
    if(!(extended[0]&2)) return {}
    const width=extended.readUIntLE(4,3)+1,height=extended.readUIntLE(7,3)+1
    const end=Math.min((await h.stat()).size,head.readUInt32LE(4)+8)
    let color='0x00000000'
    for(let offset=30;offset+8<=end;) {
      const chunk=await readAt(h,offset,8),type=chunk.toString('ascii',0,4),size=chunk.readUInt32LE(4)
      const data=offset+8
      if(data+size>end) throw Error('codec')
      if(type==='ANIM' && size>=6) {
        const rgba=await readAt(h,data,4)
        color='0x'+Buffer.from([rgba[2],rgba[1],rgba[0],rgba[3]]).toString('hex')
      }
      if(type==='ANMF' && size>16) {
        const f=await readAt(h,data,16)
        const x=2*f.readUIntLE(0,3),y=2*f.readUIntLE(3,3),w=f.readUIntLE(6,3)+1,hgt=f.readUIntLE(9,3)+1
        if(x+w>width || y+hgt>height) throw Error('codec')
        return {multi:true,webp:{start:data+16,length:size-16,width,height,x,y,w,h:hgt,color,blend:!(f[15]&2),alpha:!!(extended[0]&16)}}
      }
      offset=data+size+(size%2)
    }
    throw Error('codec')
  } finally { await h.close() }
}

function webpStillHeader(frame) {
  const header=Buffer.alloc(30)
  header.write('RIFF');header.writeUInt32LE(22+frame.length,4);header.write('WEBPVP8X',8)
  header.writeUInt32LE(10,16);header[20]=frame.alpha?16:0
  header.writeUIntLE(frame.w-1,24,3);header.writeUIntLE(frame.h-1,27,3)
  return header
}

// ANMF contains a complete frame's image chunks. Wrap those chunks as a still WebP
// so the bundled FFmpeg versions that decode only static WebP can read it.
async function extractWebp(file,frame,stage,ffmpeg,run,signal) {
  const still=path.join(stage,'frame.webp'), normalized=path.join(stage,'canvas.png')
  const header=webpStillHeader(frame)
  await fs.writeFile(still,header,{flag:'wx'})
  await pipeline(createReadStream(file,{start:frame.start,end:frame.start+frame.length-1}),createWriteStream(still,{flags:'a'}),{signal})
  const args=['-v','error','-nostdin','-n','-i',still]
  if(frame.blend) {
    args.push('-f','lavfi','-i','color=c='+frame.color+':s='+frame.width+'x'+frame.height+',format=rgba',
      '-filter_complex','[1:v][0:v]overlay=x='+frame.x+':y='+frame.y+':format=rgb')
  } else args.push('-vf','format=rgba,pad='+[frame.width,frame.height,frame.x,frame.y,frame.color].join(':'))
  await run(ffmpeg,[...args,'-frames:v','1',normalized],{signal})
  return normalized
}
module.exports={frameInfo,extractWebp,webpStillHeader}

