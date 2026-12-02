const fs = require('node:fs')
const path = require('node:path')
const {randomUUID} = require('node:crypto')
const {isYouTubeUrl, isInstagramUrl} = require('./download-args')

const sites = new Map([['youtube','youtube.com'],['instagram','instagram.com']])
const header = '# Netscape HTTP Cookie File\n'
const limit = 8 * 1024 * 1024
const uuid = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}'
const scratchName = new RegExp('^(?:youtube-cookies\\.txt\\.'+uuid+'\\.tmp|session-work-'+uuid+'\\.txt|session-(?:youtube|vimeo|instagram)\\.bin\\.'+uuid+'\\.tmp)$','i')

function boundedText(file) {
  const fd = fs.openSync(file,'r')
  try {
    const stat = fs.fstatSync(fd)
    if (!stat.isFile() || stat.size > limit) throw new Error('invalid-file')
    const bytes = Buffer.alloc(stat.size)
    let total = 0
    while(total < bytes.length){
      const count = fs.readSync(fd,bytes,total,bytes.length-total,null)
      if(!count) break
      total += count
    }
    return bytes.toString('utf8',0,total)
  } finally { fs.closeSync(fd) }
}

function scopedJar(text, domain) {
  const result = []
  for (const raw of text.split(/\r?\n/)) {
    const fields = raw.replace(/^#HttpOnly_/,'').split('\t')
    if (fields.length !== 7 || /[\x00-\x08\x0a-\x1f\x7f]/.test(raw)) continue
    const [host,subdomains,resource,secure,expires,name] = fields
    const normalized = host.toLowerCase().replace(/^\./,'')
    if (!(normalized === domain || normalized.endsWith('.'+domain)) ||
        !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/.test(normalized) ||
        !['TRUE','FALSE'].includes(subdomains) || !['TRUE','FALSE'].includes(secure) ||
        !resource.startsWith('/') || !name || !/^\d+$/.test(expires)) continue
    if (Number(expires) !== 0 && Number(expires) <= Date.now()/1000) continue
    result.push(raw)
  }
  return result.length ? header+result.join('\n')+'\n' : ''
}

function openSessions(directory, protection) {
  function fileFor(site) {
    if (!sites.has(site)) throw new Error('unknown-service')
    return path.join(directory,'session-'+site+'.bin')
  }
  async function save(site,jar) {
    if (!await protection.isAsyncEncryptionAvailable()) throw new Error('no-protection')
    const file = fileFor(site)
    const temp = file+'.'+randomUUID()+'.tmp'
    try {
      fs.writeFileSync(temp,await protection.encryptStringAsync(jar),{flag:'wx',mode:0o600})
      fs.renameSync(temp,file)
    } finally { fs.rmSync(temp,{force:true}) }
  }
  return {
    async initialize() {
      fs.mkdirSync(directory,{recursive:true})
      // Vimeo sessions saved by earlier releases no longer have a consumer.
      fs.rmSync(path.join(directory,'session-vimeo.bin'),{force:true})
      for (const name of fs.readdirSync(directory)) {
        if (scratchName.test(name)) fs.rmSync(path.join(directory,name),{force:true})
      }
      const legacy=path.join(directory,'youtube-cookies.txt')
      if (!fs.existsSync(legacy)) return
      try {
        const text=boundedText(legacy)
        for (const [site,domain] of sites) {
          const jar=scopedJar(text,domain)
          if (jar && !fs.existsSync(fileFor(site))) await save(site,jar)
        }
      } finally {
        // This file is the app-owned export from 1.x/2.0.3, never a user-picked file.
        fs.rmSync(legacy,{force:true})
      }
    },
    list(){ return [...sites.keys()].filter(site=>fs.existsSync(fileFor(site))) },
    async importFile(site,file) {
      fileFor(site)
      const jar = scopedJar(boundedText(file),sites.get(site))
      if (!jar) throw new Error('no-matching-session')
      await save(site,jar)
    },
    clear(site){ fs.rmSync(fileFor(site),{force:true}) },
    async forUrl(url) {
      const site = isYouTubeUrl(url)?'youtube':isInstagramUrl(url)?'instagram':null
      if (!site || !fs.existsSync(fileFor(site))) return null
      const {result,shouldReEncrypt} = await protection.decryptStringAsync(fs.readFileSync(fileFor(site)))
      const jar = scopedJar(result,sites.get(site))
      if (!jar) return null
      if (shouldReEncrypt) await save(site,jar)
      const file = path.join(directory,'session-work-'+randomUUID()+'.txt')
      try { fs.writeFileSync(file,jar,{flag:'wx',mode:0o600}) }
      catch(error){fs.rmSync(file,{force:true});throw error}
      return file
    },
    finish(file){ if(file) fs.rmSync(file,{force:true}) }
  }
}
module.exports = {openSessions}
