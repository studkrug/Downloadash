// Capture the shipped renderer after it has laid out its text and controls.
const {writeFile} = require('node:fs/promises')
const {once} = require('node:events')
const [endpoint, output] = process.argv.slice(2)

async function capture() {
  const socket = new WebSocket(endpoint)
  let nextId = 0
  async function call(method, params) {
    const id = ++nextId
    let reply = once(socket, 'message')
    socket.send(JSON.stringify({id, method, params}))
    for (;;) {
      const [event] = await reply
      const message = JSON.parse(event.data)
      if (message.id === id) {
        if (message.error) throw new Error(message.error.message)
        return message.result
      }
      reply = once(socket, 'message')
    }
  }
  try {
    await once(socket, 'open')
    const result = await call('Runtime.evaluate', {
      expression: `(async () => {
        if (document.readyState !== 'complete') await new Promise(r => window.addEventListener('load', r, {once:true}))
        await document.fonts.ready
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
        return window.downloadash?.platform === 'darwin' && !!document.querySelector('#about-version')?.textContent.trim()
      })()`,
      awaitPromise:true, returnByValue:true
    })
    if (result.result?.value !== true) throw new Error('Packaged macOS renderer did not initialize')
    const image = await call('Page.captureScreenshot', {format:'png'})
    await writeFile(output, Buffer.from(image.data, 'base64'))
  } finally {
    socket.close()
  }
}
capture().catch(error => { console.error(error); process.exitCode = 1 })
