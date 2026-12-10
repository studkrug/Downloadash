const {createReadStream} = require('node:fs')
const {createHash} = require('node:crypto')

async function fileDigest(file, signal) {
  const hash = createHash('sha256')
  for await (const bytes of createReadStream(file,{signal,highWaterMark:1024*1024})) hash.update(bytes)
  return hash.digest('hex')
}

// Use nanosecond timestamps and integer file IDs without rounding.
function fingerprint(stat) {
  return [stat.dev,stat.ino,stat.size,stat.birthtimeNs,stat.mtimeNs,stat.ctimeNs].join('/')
}

module.exports = {fileDigest,fingerprint}
