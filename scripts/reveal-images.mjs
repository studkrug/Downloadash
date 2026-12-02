// Windows x64 helper. Explorer needs one absolute folder PIDL and an array of
// child PIDLs relative to that folder, kept alive until the selection call returns.
const { dir, files } = await new Response(Deno.stdin.readable).json()
const [shellLibrary, oleLibrary] = Deno.args
const shell = Deno.dlopen(shellLibrary, {
  SHParseDisplayName: { parameters: ['buffer', 'pointer', 'buffer', 'u32', 'pointer'], result: 'i32' },
  ILFindLastID: { parameters: ['usize'], result: 'usize' },
  SHOpenFolderAndSelectItems: { parameters: ['usize', 'u32', 'buffer', 'u32'], result: 'i32' }
})
const ole = Deno.dlopen(oleLibrary, {
  CoInitializeEx: { parameters: ['pointer', 'u32'], result: 'i32' },
  CoUninitialize: { parameters: [], result: 'void' },
  CoTaskMemFree: { parameters: ['usize'], result: 'void' }
})
const allocations = []
function parseItem(path) {
  const wide = new Uint16Array(path.length + 1)
  for (let i = 0; i < path.length; i++) wide[i] = path.charCodeAt(i)
  const address = new BigUint64Array(1)
  if (shell.symbols.SHParseDisplayName(wide, null, address, 0, null) !== 0) return null
  // Carry opaque native addresses as pointer-sized integers. This avoids
  // arbitrary Deno memory access and only needs FFI permission for the two DLLs.
  const item = address[0]
  if (item) allocations.push(item)
  return item
}

const initialized = ole.symbols.CoInitializeEx(null, 2) // COINIT_APARTMENTTHREADED
try {
  // RPC_E_CHANGED_MODE means this thread already has a COM apartment.
  if (initialized < 0 && initialized !== -2147417850) throw Error('Unable to initialize COM')
  const folder = parseItem(dir)
  if (!folder) throw Error('Unable to resolve the folder')
  const children = []
  for (const file of files) {
    const item = parseItem(file)
    if (!item) continue
    const child = shell.symbols.ILFindLastID(item)
    if (child) children.push(child)
  }
  if (!children.length) throw Error('No files to select')
  const result = shell.symbols.SHOpenFolderAndSelectItems(folder, children.length, BigUint64Array.from(children), 0)
  if (result !== 0) throw Error('Unable to select files: HRESULT ' + result)
  console.log(children.length)
} finally {
  for (const item of allocations) ole.symbols.CoTaskMemFree(item)
  if (initialized >= 0) ole.symbols.CoUninitialize()
  ole.close()
  shell.close()
}
