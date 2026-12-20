const {contextBridge, ipcRenderer, webUtils} = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const {isSupportedUrl} = require('./download-args')
const {isTikTokUrl} = require('./tiktok.cjs')
const {version} = require('./package.json')

const commands = new Set(['window-minimize','window-maximize','window-close','set-theme','set-lang','set-quality','update-cookies','download-queue','cancel-download','cancel-link-info','install-update','retry-update'])
const queries = new Set(['get-history','clear-history','get-download-path','get-quality','get-lang','get-sessions','get-theme','choose-folder','open-folder','get-link-title','get-link-info','reveal-download','drag-download'])
const events = new Set(['link-preview','cookies-result','queue-started','queue-item-start','queue-item-title','queue-retry-scheduled','queue-cancel-failed','queue-progress','queue-item-done','queue-finished','queue-error','update-status'])
const documents = new Map([['license','LICENSE.md'],['disclaimer','DISCLAIMER.md'],['thirdparty','THIRD-PARTY.md']])
for (const query of ['scan-page-images','clear-page-images','preview-page-image','save-page-images','reveal-saved-images']) queries.add(query)
for (const action of ['card','batch','browse','folder','library','pick','locate','start','cancel','reveal','preview','preview-close']) queries.add('converter-'+action)
events.add('converter-progress')
events.add('sound-progress')
queries.add('sound')
events.add('page-images-progress')
queries.add('youtube-search')
queries.add('get-onboarding-done')
queries.add('set-onboarding-done')
commands.add('cancel-youtube-search')

contextBridge.exposeInMainWorld('downloadash', {
  version, platform:process.platform, isSupportedUrl, isTikTokUrl,
  dropConverterFiles(files) { return ipcRenderer.invoke('converter-drop',files.map(file=>webUtils.getPathForFile(file)).filter(Boolean)) },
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
      const prefix = process.platform === 'darwin' ? 'MAC_NOTES_v' : 'RELEASE_NOTES_v'
      try { return fs.readFileSync(path.join(__dirname,prefix+version+'.md'),'utf8') }
      catch {
        if(process.platform==='darwin'){
          try { return fs.readFileSync(path.join(__dirname,'RELEASE_NOTES_v'+version+'.md'),'utf8') } catch {}
        }
        return ''
      }
    }
    if(!documents.has(key)) return ''
    try { return fs.readFileSync(path.join(__dirname,'legal',documents.get(key)),'utf8') }
    catch { return '' }
  }
})

