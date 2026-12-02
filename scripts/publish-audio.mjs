// Run by the bundled Deno on volumes without hard links. The source already
// lives in a private directory on the destination volume. Never copy or replace.
const [library, source, destination] = Deno.args
const windows = Deno.build.os === 'windows'
if (!windows && Deno.build.os !== 'darwin') throw new Error('Exclusive rename is unavailable on this platform')
const { symbols } = Deno.dlopen(library, windows ? {
  MoveFileExW: { parameters:['buffer','buffer','u32'], result:'i32' },
  GetLastError: { parameters:[], result:'u32' }
} : {
  renamex_np: { parameters:['buffer','buffer','u32'], result:'i32' },
  __error: { parameters:[], result:'pointer' }
})
function filename(value) {
  if (!windows) return new TextEncoder().encode(value+'\0')
  const units = new Uint16Array(value.length+1)
  for (let i=0; i<value.length; i++) units[i] = value.charCodeAt(i)
  return units
}
const from = filename(source)
const to = filename(destination)
const token = new Uint8Array(1)
// EOF from the parent cancels while starting up. Only byte 1 commits.
Deno.stdout.writeSync(Uint8Array.of(1))
if (await Deno.stdin.read(token) !== 1 || token[0] !== 1) Deno.exit(3)
const moved = windows ? symbols.MoveFileExW(from,to,0) !== 0 : symbols.renamex_np(from,to,4) === 0 // RENAME_EXCL
if (!moved) {
  const error = windows ? symbols.GetLastError() : new Deno.UnsafePointerView(symbols.__error()).getInt32()
  if (windows ? [80,183].includes(error) : error === 17) Deno.exit(2)
  const codes = windows ? {5:'EACCES',19:'EACCES',39:'ENOSPC',112:'ENOSPC',17:'EXDEV',50:'ENOTSUP'} :
    {1:'EPERM',13:'EACCES',18:'EXDEV',28:'ENOSPC',45:'ENOTSUP',102:'ENOTSUP'}
  console.error((codes[error] || 'EIO')+' (native rename error '+error+')')
  Deno.exit(1)
}
