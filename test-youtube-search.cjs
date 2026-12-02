const {test} = require('node:test')
const assert = require('node:assert/strict')
const {readSearchPage,firstSearchPage} = require('./youtube-results.cjs')

function htmlFor(id) {
  const videoRenderer = {videoId:id,title:{runs:[{text:'Кино'},{text:' — Кукушка'}]},
    ownerText:{runs:[{text:'Канал'}]},lengthText:{simpleText:'1:05:09'}}
  const contents = [{itemSectionRenderer:{contents:[{videoRenderer}]}},{continuationItemRenderer:{}}]
  const data = {contents:{twoColumnSearchResultsRenderer:{primaryContents:{sectionListRenderer:{contents}}}}}
  return '<script>var ytInitialData = '+JSON.stringify(data)+';</script>'
}
test('reads only public search results and projects the video fields', async()=>{
  const body = htmlFor('abc_123-456')
  const result = await readSearchPage('Кино & музыка',new AbortController().signal,async(url,options)=>{
    assert.equal(url.searchParams.get('search_query'),'Кино & музыка')
    assert.equal(options.credentials,'omit')
    return new Response(body)
  })
  assert.deepEqual(result,{items:[{id:'abc_123-456',title:'Кино — Кукушка',channel:'Канал',duration:3909,live:false}],next:'extractor'})
})
test('unrecognized or empty markup goes to the fallback; consent HTML is never run',async()=>{
  for (const body of ['<html>consent</html>',htmlFor('bad-id'),'<script>var ytInitialData = {};</script>']) {
    assert.equal(await readSearchPage('query',new AbortController().signal,async()=>new Response(body)),null)
  }
})

test('a slow public page can still win after an empty extractor response',async()=>{
  let release
  const first = new Promise(resolve=>{release=resolve})
  const page = {items:[{id:'12345678901'}],next:null}
  const result = firstSearchPage(new AbortController().signal,()=>first,async()=>{
    setImmediate(()=>release(page))
    return {items:[],next:null}
  },1)
  assert.equal(await result,page)
})
test('a quick first page avoids starting the extractor; a slow page is cancelled when the extractor wins',async()=>{
  const page={items:[{id:'12345678901'}],next:1}
  let starts=0
  assert.equal(await firstSearchPage(new AbortController().signal,async()=>page,()=>{starts++},5),page)
  assert.equal(starts,0)
  let stopped=false
  const slow=signal=>new Promise(resolve=>signal.addEventListener('abort',()=>{stopped=true;resolve(null)},{once:true}))
  assert.equal(await firstSearchPage(new AbortController().signal,slow,async()=>page,1),page)
  assert.ok(stopped)
})
