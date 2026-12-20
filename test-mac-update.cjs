const test=require('node:test')
const assert=require('node:assert/strict')
const {macDownload,checkMacUpdate}=require('./mac-update.cjs')
function fixture(v='2.10.0'){
 const name='Downloadash-'+v+'-mac-arm64.dmg'
 const url='https://github.com/studkrug/Downloadash/releases/download/v'+v+'/'+name
 return {tag_name:'v'+v,draft:false,prerelease:false,assets:[{name,state:'uploaded',size:10,browser_download_url:url}]}
}
test('offer only a newer complete Mac release from the Downloadash repository',async()=>{
 const payload=fixture()
 assert.equal(await checkMacUpdate('2.2.0',async url=>{
   assert.equal(url,'https://api.github.com/repos/studkrug/Downloadash/releases/latest')
   return {ok:true,json:async()=>payload}
 }),payload.assets[0].browser_download_url)
 for(const v of ['2.2.0','2.1.9','2.3.0-beta.1','2.2.1/other'])assert.equal(macDownload('2.2.0',fixture(v)),null)
 for(const invalid of [{draft:true},{prerelease:true},{assets:[]},{tag_name:'anything'}])
  assert.equal(macDownload('2.2.0',{...payload,...invalid}),null)
 for(const invalid of [{size:0},{state:'open'},{browser_download_url:'https://example.org/other.dmg'}])
  assert.equal(macDownload('2.2.0',{...payload,assets:[{...payload.assets[0],...invalid}]}),null)
 await assert.rejects(checkMacUpdate('2.2.0',async()=>({ok:false})),/failed/)
})
