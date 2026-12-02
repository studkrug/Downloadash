const {test} = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {openSessions} = require('./sessions.cjs')
const line = (site,name) => [site,'TRUE','/','TRUE','0',name,'synthetic-test-value'].join('\t')
const data = [
  line('.vimeo.com','retired'), line('#HttpOnly_.youtube.com','tube'),
  line('.unrelated.invalid','discard-me'), line('.vimeo.com.other.invalid','lookalike'),
  line('.instagram.com','photo'), 'malformed'
].join('\n')
function make(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'downloadash-session-test-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  // An opaque reversible stand-in. OS protection is checked separately in packaged Electron.
  const crypto={isAsyncEncryptionAvailable:async()=>true,encryptStringAsync:async text=>Buffer.from(text).map(byte=>byte^165),
    decryptStringAsync:async bytes=>({result:bytes.map(byte=>byte^165).toString(),shouldReEncrypt:false})}
  return {dir,crypto,store:openSessions(dir,crypto)}
}
test('imports only the selected site, protects storage and clears a single-use file',async t=>{
  const {store,dir}=make(t)
  const input=path.join(dir,'my-selection.txt');fs.writeFileSync(input,data)
  await store.importFile('youtube',input)
  assert.deepEqual(store.list(),['youtube'])
  assert.equal(await store.forUrl('https://player.vimeo.com/video/123'),null)
  const work=await store.forUrl('https://youtu.be/testing')
  const scoped=fs.readFileSync(work,'utf8')
  assert.match(scoped,/#HttpOnly_\.youtube\.com/);assert.doesNotMatch(scoped,/vimeo|unrelated|lookalike|instagram/)
  store.finish(work)
  assert.equal(fs.existsSync(work),false)
  const encrypted=fs.readdirSync(dir).filter(n=>n!==path.basename(input))
  assert.equal(encrypted.length,1)
  assert.equal(fs.readFileSync(path.join(dir,encrypted[0])).includes(Buffer.from('synthetic-test-value')),false)
  await assert.rejects(store.importFile('unknown',input))
  await assert.rejects(store.importFile('vimeo',input))
  fs.writeFileSync(input,line('.unrelated.invalid','other'))
  await assert.rejects(store.importFile('youtube',input));assert.deepEqual(store.list(),['youtube'])
  store.clear('youtube');assert.deepEqual(store.list(),[]);assert.equal(fs.existsSync(input),true)
})
test('upgrade removes the broad legacy export and orphaned app temporary files; restarts preserve scoped sessions',async t=>{
  const {store,dir,crypto}=make(t)
  const old=path.join(dir,'youtube-cookies.txt');fs.writeFileSync(old,data)
  const retired=path.join(dir,'session-vimeo.bin'); fs.writeFileSync(retired,'old protected session')
  const pending=old+'.aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.tmp';fs.writeFileSync(pending,data)
  await store.initialize()
  assert.equal(fs.existsSync(old)||fs.existsSync(pending)||fs.existsSync(retired),false)
  assert.deepEqual(store.list().sort(),['instagram','youtube'])
  const orphan=await store.forUrl('https://youtu.be/testing')
  const restarted=openSessions(dir,crypto);await restarted.initialize();assert.equal(fs.existsSync(orphan),false)
  restarted.clear('youtube');assert.deepEqual(restarted.list().sort(),['instagram'])
})
test('an unavailable OS keystore cannot fall back to persistent plaintext',async t=>{
  const {store,dir,crypto}=make(t);crypto.isAsyncEncryptionAvailable=async()=>false
  const input=path.join(dir,'own.txt');fs.writeFileSync(input,data)
  await assert.rejects(store.importFile('youtube',input))
  assert.deepEqual(fs.readdirSync(dir),['own.txt'])
})
