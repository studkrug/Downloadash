const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { imageType, safeName, saveImage, saveImageSelection } = require('./page-image-files.cjs')

test('batch transfers overlap, preserve duplicate-name order, and continue after a failed image', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'downloadash-batch-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  let active = 0, peak = 0
  const ids = [1,2,3,4,5,6]
  const result = await saveImageSelection(ids,dir,async id => {
    active++
    peak = Math.max(peak,active)
    await new Promise(r=>setTimeout(r,id===1?60:10))
    active--
    if (id===3) throw Error('unavailable')
    return {url:'https://example.com/cover.svg',chunks:[Buffer.from('<svg>'+id+'</svg>')]}
  },'svg',new AbortController().signal,()=>{})
  assert.equal(peak,3)
  assert.deepEqual(result.failed,[3])
  assert.deepEqual(result.saved,[1,2,4,5,6])
  assert.deepEqual(await Promise.all(result.names.map(n=>fs.readFile(path.join(dir,n),'utf8'))),
    result.saved.map(id=>'<svg>'+id+'</svg>'))
  assert.equal(result.names[0],'cover.svg')
  assert.equal(result.names[1],'cover (1).svg')
})

test('interrupting an image batch clears temporary files and stops new requests', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'downloadash-stop-batch-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const stop = new AbortController(), started = []
  const result = await saveImageSelection([1,2,3,4,5],dir,async id=>{
    started.push(id)
    if(id===3) stop.abort()
    return {url:'https://example.com/cover.svg',chunks:[Buffer.from('<svg/>')]}
  },'svg',stop.signal,()=>{})
  assert.deepEqual(started,[1,2,3])
  assert.deepEqual(result.saved,[])
  assert.deepEqual(await fs.readdir(dir),[])
})

test('images use the detected format and a Windows-safe local filename', () => {
  const png = Buffer.from('89504e470d0a1a0a','hex')
  assert.equal(imageType(png), 'png')
  assert.equal(imageType(Buffer.from('<!doctype html><html>wrong</html>')), null)
  assert.equal(safeName('https://example.com/assets/cover.exe','png'), 'cover.png')
  assert.equal(safeName('https://example.com/%2e%2e%2fCON.jpg','jpg').includes('/'), false)
  assert.equal(safeName('https://example.com/AUX.svg','svg'), '_AUX.svg')
  const webp = Buffer.concat([Buffer.from('RIFF'),Buffer.from([0xc3,0xb1,0,0]),Buffer.from('WEBP')])
  assert.equal(imageType(webp), 'webp')
})

test('format downloads verify the bytes before publishing short or streamed files', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'downloadash-format-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const png = Buffer.from('89504e470d0a1a0a','hex')
  const url = 'https://example.com/photo.jpg'
  await assert.rejects(saveImage(dir,url,[png],'jpg'), /invalid-image/)
  await assert.rejects(saveImage(dir,url,[png,Buffer.alloc(4096)],'jpg'), /invalid-image/)
  assert.deepEqual(await fs.readdir(dir),[])
  const saved = await saveImage(dir,url,[png.subarray(0,4),png.subarray(4)],'png')
  assert.equal(saved.name,'photo.png')
  assert.deepEqual(await fs.readFile(path.join(dir,saved.name)),png)
})

test('concurrent selections with the same name preserve both originals', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'downloadash-images-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const originals = ['one','two'].map(value=>Buffer.from('<svg>'+value+'</svg>'))
  const results = await Promise.all(originals.map(bytes=>saveImage(dir,'https://example.com/photo.svg',[bytes])))
  const names = results.map(result=>result.name)
  assert.equal(new Set(names).size,2)
  assert.deepEqual(await Promise.all(names.map(name=>fs.readFile(path.join(dir,name)))),originals)
  await assert.rejects(saveImage(dir,'https://example.com/broken.jpg',[Buffer.from('not an image')]))
  assert.equal((await fs.readdir(dir)).length,2)
})
