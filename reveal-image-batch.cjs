const { app, shell } = require('electron')
const { execFile } = require('node:child_process')
const fs = require('node:fs/promises')
const path = require('node:path')

function selectFiles(dir, files) {
  const resources = app.isPackaged ? process.resourcesPath : __dirname
  if (process.platform === 'darwin') {
    const helper = path.join(resources, app.isPackaged ? 'bin' : 'bin/mac-arm64', 'select-in-finder')
    return new Promise(resolve => {
      const child = execFile(helper, [], {timeout:20000}, error => resolve(error ? 0 : files.length))
      child.stdin.on('error', () => resolve(0))
      child.stdin.end(JSON.stringify(files))
    })
  }
  const deno = path.join(resources, 'bin', 'deno.exe')
  const script = path.join(resources, 'scripts', 'reveal-images.mjs')
  const system = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32')
  const libraries = ['shell32.dll', 'ole32.dll'].map(name => path.join(system, name))
  const args = ['run', '--no-config', '--no-lock', '--no-npm', '--no-remote', '--no-prompt',
    '--allow-ffi=' + libraries.join(','), script, ...libraries]
  return new Promise(resolve => {
    const child = execFile(deno, args, { windowsHide: true, timeout: 20000 }, (error, stdout) => {
      resolve(error ? 0 : Number(stdout.trim()))
    })
    // The full selection can exceed the Windows command-line length limit.
    child.stdin.on('error', () => resolve(0))
    child.stdin.end(JSON.stringify({ dir, files }))
  })
}

async function revealImageBatch(dir, names) {
  if (typeof dir !== 'string' || !path.isAbsolute(dir) || !Array.isArray(names)) return 'unavailable'
  try {
    if (!(await fs.stat(dir)).isDirectory()) return 'unavailable'
    const unique = [...new Set(names)]
    const files = (await Promise.all(unique.map(async name => {
      if (typeof name !== 'string' || !name || path.basename(name) !== name || /[\\/:\0]/.test(name)) return null
      const file = path.join(dir, name)
      return (await fs.stat(file).catch(() => null))?.isFile() ? file : null
    }))).filter(Boolean)
    if (files.length) {
      try {
        let selected = 0
        if (files.length === 1) {
          shell.showItemInFolder(files[0])
          selected = 1
        } else if (process.platform === 'win32' || process.platform === 'darwin') {
          selected = await selectFiles(dir, files)
        }
        if (selected > 0) return selected === unique.length ? 'selected' : 'partial'
      } catch {
        // The containing directory is still useful if the shell cannot select the files.
      }
    }
    if (!(await fs.stat(dir)).isDirectory()) return 'unavailable'
    return await shell.openPath(dir) === '' ? 'folder' : 'unavailable'
  } catch {
    return 'unavailable'
  }
}

module.exports = { revealImageBatch }
