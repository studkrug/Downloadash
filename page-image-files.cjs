const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID, createHash } = require('node:crypto')
const { validateSavedImage } = require('./image-validation.cjs')
const { constants, createWriteStream } = require('node:fs')
const { pipeline } = require('node:stream/promises')
const SIGNATURE_BYTES = 2048

function imageType(bytes) {
  const hex = bytes.subarray(0, 12).toString('hex')
  if (hex.startsWith('89504e470d0a1a0a')) return 'png'
  if (hex.startsWith('ffd8ff')) return 'jpg'
  if (hex.startsWith('474946383761') || hex.startsWith('474946383961')) return 'gif'
  if (hex.startsWith('424d')) return 'bmp'
  if (hex.startsWith('00000100')) return 'ico'
  if (hex.startsWith('49492a00') || hex.startsWith('4d4d002a')) return 'tif'
  if (hex.startsWith('ff0a') || hex.startsWith('0000000c4a584c200d0a870a')) return 'jxl'
  const header = bytes.toString('latin1',0,40)
  if (header.startsWith('RIFF') && header.slice(8,12) === 'WEBP') return 'webp'
  if (header.slice(4,8) === 'ftyp' && /avif|avis/.test(header.slice(8))) return 'avif'
  if (header.slice(4,8) === 'ftyp' && /heic|heix|hevc|hevx|mif1/.test(header.slice(8))) return 'heic'
  const head = bytes.toString('utf8',0,SIGNATURE_BYTES)
  if (/^\s*(?:<\?xml[^>]*>\s*|<!--[\s\S]*?-->\s*|<!DOCTYPE\s+svg[^>]*>\s*)*<svg(?:[\s/>])/i.test(head)) return 'svg'
  return null
}

function safeName(url, type) {
  let name = 'image'
  if (/^https?:/i.test(url)) {
    const segment = new URL(url).pathname.split('/').pop()
    try { name = decodeURIComponent(segment) } catch { name = segment }
  }
  let base = path.win32.parse(name).name.replace(/[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'_')
    .slice(0,110).replace(/^[. ]+|[. ]+$/g,'') || 'image'
  if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(base)) base = '_' + base
  return base + '.' + type
}

async function publish(dir, name, temp) {
  const {name:base,ext} = path.parse(name)
  for (let n = 0; ; n++) {
    const candidate = n ? base + ' (' + n + ')' + ext : name
    const destination = path.join(dir, candidate)
    try {
      try { await fs.link(temp,destination) }
      catch (error) {
        // Windows can report EISDIR for unsupported hard links on FAT volumes.
        if (!['EPERM','EACCES','ENOTSUP','EINVAL','ENOSYS','EOPNOTSUPP','EXDEV','EISDIR'].includes(error.code)) throw error
        await fs.copyFile(temp,destination,constants.COPYFILE_EXCL)
      }
      return candidate
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
}
async function saveImage(dir, url, chunks, expectedType, publishTurn, signal, ffmpeg) {
  const temp = path.join(dir,'.downloadash-' + randomUUID() + '.part')
  const hash = createHash('sha256')
  let head = Buffer.alloc(0), bytes = 0
  function checkedType() {
    const type = imageType(head)
    if (!type || (expectedType !== undefined && type !== expectedType)) throw Error('invalid-image')
    return type
  }
  async function* inspected() {
    for await (const chunk of chunks) {
      if (head.length < SIGNATURE_BYTES) {
        head = Buffer.concat([head,chunk.subarray(0,SIGNATURE_BYTES-head.length)])
        if (head.length === SIGNATURE_BYTES) checkedType()
      }
      bytes += chunk.length
      hash.update(chunk)
      yield chunk
    }
  }
  try {
    await pipeline(inspected(),createWriteStream(temp,{flags:'wx'}),{signal})
    const type = checkedType()
    await validateSavedImage(type,temp,bytes,ffmpeg,signal)
    if (publishTurn) await publishTurn
    signal?.throwIfAborted()
    return {name:await publish(dir,safeName(url,type),temp),bytes,digest:hash.digest('hex')}
  } finally { await fs.rm(temp,{force:true}) }
}
async function saveImageSelection(ids, dir, load, expectedType, signal, record, ffmpeg) {
  const saved = [], failed = [], names = []
  async function transfer(id, publishTurn) {
    const {url, chunks} = await load(id)
    return saveImage(dir, url, chunks, expectedType, publishTurn, signal, ffmpeg)
  }
  for (let offset = 0; offset < ids.length && !signal.aborted; offset += 3) {
    const group = ids.slice(offset, offset + 3)
    const jobs = []
    // Overlap transfers to temporary files. Assign final names in selection order.
    for (const id of group) jobs.push(transfer(id, Promise.allSettled(jobs)))
    const results = await Promise.allSettled(jobs)
    results.forEach((result, index) => {
      const id = group[index]
      if (result.status === 'rejected') { failed.push(id); return }
      const {name, bytes, digest} = result.value
      saved.push(id)
      names.push(name)
      try { record(name, bytes, digest) } catch {}
    })
  }
  return {saved, failed, names}
}
module.exports = {SIGNATURE_BYTES, imageType, safeName, saveImage, saveImageSelection, publish}
