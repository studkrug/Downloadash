const {contextBridge, ipcRenderer} = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const {isSupportedUrl} = require('./download-args')
const {version} = require('./package.json')

const commands = new Set(['window-minimize','window-maximize','window-close','set-theme','set-lang','set-browser','set-quality','open-folder','update-cookies','download-queue','cancel-download','install-update'])
const queries = new Set(['get-history','clear-history','get-download-path','get-quality','get-lang','get-browser','get-theme','choose-folder','get-link-title','get-link-info','reveal-download','drag-download'])
const events = new Set(['link-preview','cookies-result','queue-started','queue-item-start','queue-item-title','queue-cancel-failed','queue-progress','queue-item-done','queue-finished','queue-error','update-available','update-downloaded'])
const documents = new Map([['license','LICENSE.md'],['disclaimer','DISCLAIMER.md'],['thirdparty','THIRD-PARTY.md']])

contextBridge.exposeInMainWorld('downloadash', {
  version, isSupportedUrl,
  send(channel,...args){
    if(commands.has(channel)) ipcRenderer.send(channel,...args)
  },
  invoke(channel,...args){
    if(!queries.has(channel)) throw new Error('Unknown application query')
    return ipcRenderer.invoke(channel,...args)
  },
  on(channel,callback){
    if(events.has(channel)) ipcRenderer.on(channel,(_event,...args)=>callback(null,...args))
  },
  readDocument(key){
    if(key==='release'){
      try { return fs.readFileSync(path.join(__dirname,'RELEASE_NOTES_v'+version+'.md'),'utf8') }
      catch { return '' }
    }
    if(!documents.has(key)) return ''
    try { return fs.readFileSync(path.join(__dirname,'legal',documents.get(key)),'utf8') }
    catch { return '' }
  }
})

