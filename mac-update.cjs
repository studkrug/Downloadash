// Public notifications only. The DMG is opened by the system browser on a click.
const repo='studkrug/Downloadash'
const latest='https://api.github.com/repos/'+repo+'/releases/latest'
function macDownload(current,release) {
  if(!release||release.draft!==false||release.prerelease!==false||!Array.isArray(release.assets))return null
  const tag=release.tag_name
  if(typeof tag!=='string'||!/^v\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(tag)||!/^\d+\.\d+\.\d+$/.test(current))return null
  const version=tag.slice(1)
  const before=current.split('.').map(Number), after=version.split('.').map(Number)
  const changed=after.findIndex((v,i)=>v!==before[i])
  if(changed===-1||after[changed]<=before[changed])return null
  const file='Downloadash-'+version+'-mac-arm64.dmg'
  const url='https://github.com/'+repo+'/releases/download/'+tag+'/'+file
  if(!release.assets.some(a=>a?.name===file&&a.state==='uploaded'&&a.size>0&&a.browser_download_url===url))return null
  return url
}
async function checkMacUpdate(version,request=fetch) {
  const response=await request(latest,{headers:{Accept:'application/vnd.github+json','User-Agent':'Downloadash/'+version},
    credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)})
  if(!response.ok)throw Error('Release check failed')
  return macDownload(version,await response.json())
}
module.exports={macDownload,checkMacUpdate}
