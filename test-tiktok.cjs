const test=require('node:test')
const assert=require('node:assert/strict')
const {isTikTokUrl,resolveTikTokUrl,classifyTikTokFailure,classifyPublicDownloadFailure,isRetryableDownloadFailure}=require('./tiktok.cjs')
const {buildArgs}=require('./download-args')
const full='https://www.tiktok.com/@artist/video/1234'
test('TikTok accepts video pages and share links only',()=>{
  for(const url of [full,full+'?lang=en','https://vt.tiktok.com/ABC/','https://vm.tiktok.com/abc1','https://www.tiktok.com/t/AbCd/'])assert.ok(isTikTokUrl(url),url)
  for(const url of [full.replace('/video/','/photo/'),full.replace('www.','bad.'),full.replace('.com/','.com.evil/'),full.replace('www.','me@www.'),full.replace('.com/','.com:8888/'),'https://www.tiktok.com/@artist/live'])assert.ok(!isTikTokUrl(url),url)
})
test('short links follow only recognized TikTok destinations and strip tracking',async()=>{
  const start='https://vt.tiktok.com/X/'
  for(const [location,result] of [[full+'?share=x',{url:full}],['https://www.tiktok.com/',{reason:'tt-short'}],
    ['https://example.org/path',{reason:'tt-short-unverified'}],[full.replace('https:', 'http:'),{reason:'tt-short-unverified'}],
    ['https://www.tiktok.com/login',{reason:'tt-access'}],['https://www.tiktok.com/@artist',{reason:'tt-short-unverified'}]]){
    const seen=[]
    const response=await resolveTikTokUrl(start,async (page,options)=>{
      seen.push(page.href)
      assert.equal(options.redirect,'manual')
      assert.equal(options.credentials,'omit')
      return new Response(null,{status:302,headers:{location}})
    },AbortSignal.timeout(2000))
    assert.deepEqual(response,result)
    assert.deepEqual(seen,[start])
  }
  assert.deepEqual(await resolveTikTokUrl(start,async()=>new Response(null,{status:429})),{reason:'tt-rate'})
})
test('short links distinguish expired redirects, throttling and inconclusive responses',async()=>{
  const start='https://vt.tiktok.com/X/'
  for(const [status,reason] of [[200,'tt-short-unverified'],[302,'tt-short-unverified'],[400,'tt-short-unverified'],
    [401,'tt-access'],[403,'tt-access'],[404,'tt-short'],[410,'tt-short'],[408,'tt-network'],[425,'tt-network'],
    [429,'tt-rate'],[502,'tt-network']]){
    assert.deepEqual(await resolveTikTokUrl(start,async()=>new Response(null,{status})),{reason},String(status))
  }
  assert.deepEqual(await resolveTikTokUrl(start,async()=>new Response(null,{
    status:503,headers:{'retry-after':'20'}
  })),{reason:'tt-rate'})
  let calls=0
  assert.deepEqual(await resolveTikTokUrl(start,async()=>{
    calls++
    return new Response(null,{status:302,headers:{location:start}})
  }),{reason:'tt-short-unverified'})
  assert.equal(calls,1)
})
test('HEAD not supported falls back once to a bounded GET and cancels the body',async()=>{
  const start='https://vm.tiktok.com/X/'
  for(const status of [405,501]){
    const signal=AbortSignal.timeout(2000)
    const calls=[]
    let cancelled=false
    const body=new ReadableStream({pull(){assert.fail('response body read')},cancel(){cancelled=true}},{highWaterMark:0})
    const result=await resolveTikTokUrl(start,async(page,options)=>{
      calls.push(options.method)
      assert.equal(page.href,start)
      assert.equal(options.signal,signal)
      assert.equal(options.redirect,'manual')
      assert.equal(options.credentials,'omit')
      if(options.method==='HEAD')return new Response(null,{status})
      assert.equal(new Headers(options.headers).get('range'),'bytes=0-0')
      return new Response(body,{status:302,headers:{location:full}})
    },signal)
    assert.deepEqual(result,{url:full})
    assert.deepEqual(calls,['HEAD','GET'])
    assert.equal(cancelled,true)
  }
})
test('GET fallback stops without consuming the body or following unsupported destinations',async()=>{
  const start='https://vm.tiktok.com/X/'
  for(const [status,headers] of [[200,{}],[206,{}],[405,{}],[302,{location:'https://example.org/'}]]){
    const calls=[]
    let cancelled=false
    const result=await resolveTikTokUrl(start,async(page,options)=>{
      calls.push([page.href,options.method])
      if(options.method==='HEAD')return new Response(null,{status:405})
      const stream=new ReadableStream({pull(){assert.fail('response body read')},cancel(){cancelled=true}},{highWaterMark:0})
      return new Response(stream,{status,headers})
    })
    assert.deepEqual(calls,[[start,'HEAD'],[start,'GET']])
    assert.deepEqual(result,{reason:'tt-short-unverified'})
    assert.equal(cancelled,true)
  }
})
test('cancelling a short link stops before starting another request',async()=>{
  const start='https://vt.tiktok.com/X/'
  for(const before of [true,false]){
    const controller=new AbortController()
    if(before)controller.abort()
    const calls=[]
    const result=await resolveTikTokUrl(start,async(page,options)=>{
      calls.push(options.method)
      controller.abort()
      return new Response(null,{status:405})
    },controller.signal)
    assert.deepEqual(calls,before?[]:['HEAD'])
    assert.deepEqual(result,{reason:'tt-network'})
  }
})
test('video and audio always use the same guarded file and require no session',()=>{
  for(const audioOnly of [true,false]){
    const args=buildArgs(full,true,{audioOnly,format:'webm',quality:'480',subtitles:true},{ffmpeg:'ffmpeg',downloadPath:'test',pluginDir:'plugins',cookiesPath:'unused'})
    assert.equal(args.filter(a=>a==='-f').length,1)
    assert.equal(args[args.indexOf('-f')+1],audioOnly ? 'downloadash-save[acodec!=?none]' : 'downloadash-save')
    assert.equal(args[args.indexOf('--use-extractors')+1],'DownloadashTikTok')
    assert.ok(!args.includes('--cookies') && !args.includes('--write-subs'))
    assert.equal(args.includes('--extract-audio'),audioOnly)
  }
})
test('only transport failures are eligible for a bounded repeat',()=>{
  for(const [message,ttReason,publicReason,ttRetry,publicRetry] of [
    ['HTTP Error 403: Forbidden','tt-access','download-access',false,true],
    ['unable to download video data: HTTP Error 403: Forbidden','tt-delivery','download-access',true,true],
    ['unable to download video data: HTTP Error 401: Unauthorized','tt-access','download-access',false,false],
    ['HTTP Error 408: Request Timeout','tt-network','download-network',true,true],
    ['HTTP Error 425: Too Early','tt-network','download-network',true,true],
    ['HTTP Error 502: Bad Gateway','tt-network','download-network',true,true],
    ['[Errno 11001] getaddrinfo failed','tt-network','download-network',true,true],
    ['The read operation timed out','tt-network','download-network',true,true],
    ['unable to download video data: HTTP Error 429','tt-rate','download-rate',false,false],
    ['HTTP Error 503: Service Unavailable (Retry-After: 120)','tt-rate','download-rate',false,false],
    ['unable to download video data: HTTP Error 403 (CAPTCHA challenge)','tt-access','download-access',false,false],
    ['unable to download video data: HTTP Error 403 (your IP address is blocked)','tt-access','download-access',false,false],
    ['unable to download video data: HTTP Error 403 (not available in your country)','tt-access','download-access',false,false],
    ['unable to download video data: sign in to view this video (HTTP Error 403)','tt-access','download-access',false,false],
    ['unable to download video data: please log in (HTTP Error 403)','tt-access','download-access',false,false],
    ['HTTP Error 403: this video is available to registered users only','tt-access','download-access',false,false],
    ['HTTP Error 403: TikTok is blocking your IP address','tt-access','download-access',false,false],
    ['unable to download video data: HTTP Error 403: The uploader has not made this video available in your country','tt-access','download-access',false,false],
    ['This video is temporarily unavailable','tt-unverified','download-failed',false,false],
    ['[DownloadashTikTok] 1: DOWNLOADASH_TT_PRIVATE','tt-private','download-access',false,false],
    ['could not determine format','tt-unverified','download-failed',false,false],
    ['No space left on device','disk-full','disk-full',false,false]
  ]){
    const output='ERROR: '+message+'\n'
    assert.equal(isRetryableDownloadFailure(output,{tiktok:true}),ttRetry,message)
    assert.equal(isRetryableDownloadFailure(output),publicRetry,message)
    assert.equal(classifyTikTokFailure(output),ttReason,message)
    assert.equal(classifyPublicDownloadFailure(output),publicReason,message)
  }
})
test('diagnostics keep prior access evidence and ignore file titles and successful format probes',()=>{
  const access='WARNING: You must log in to view this video\nERROR: unable to download video data: HTTP Error 403'
  assert.equal(isRetryableDownloadFailure(access,{tiktok:true}),false)
  assert.equal(isRetryableDownloadFailure(access),false)
  const title='[download] Destination: N:/private video - challenge HTTP Error 429.mp4\nERROR: unable to download video data: HTTP Error 403'
  assert.equal(classifyTikTokFailure(title),'tt-delivery')
  assert.equal(isRetryableDownloadFailure(title,{tiktok:true}),true)
  const metadata='[info] Testing format downloadash-save\nERROR: unable to download webpage: HTTP Error 403'
  assert.equal(classifyTikTokFailure(metadata),'tt-access')
  assert.equal(isRetryableDownloadFailure(metadata,{tiktok:true}),false)
  const warnings='WARNING: unable to download format downloadash-save: HTTP Error 403\nERROR: Requested format is not available'
  assert.equal(classifyTikTokFailure(warnings),'tt-delivery')
  assert.equal(isRetryableDownloadFailure(warnings,{tiktok:true}),true)
  const probe='[info] Testing format downloadash-save\n[download] Got error: HTTP Error 403: Forbidden\nWARNING: Unable to download format downloadash-save. Skipping...\nERROR: Requested format is not available'
  assert.equal(classifyTikTokFailure(probe),'tt-delivery')
  assert.equal(isRetryableDownloadFailure(probe,{tiktok:true}),true)
  const disabled='WARNING: [DownloadashTikTok] 1: DOWNLOADASH_TT_DISABLED\nERROR: unable to download video data: HTTP Error 403'
  assert.equal(isRetryableDownloadFailure(disabled,{tiktok:true}),false)
})
test('explicit refusal and delivery failure report different reasons',()=>{
  for(const [line,reason] of [
    ['[DownloadashTikTok] 1: DOWNLOADASH_TT_DISABLED','tt-disabled'],
    ['[DownloadashTikTok] 1: DOWNLOADASH_TT_NO_FILE','tt-no-file'],
    ['[DownloadashTikTok] 1: DOWNLOADASH_TT_UNVERIFIED','tt-unverified'],
    ['unauthorized: HTTP Error 403','tt-access'],
    ['unable to download video data: HTTP Error 403','tt-delivery'],
    ['HTTP Error 429: Too Many Requests','tt-rate'],['read timed out','tt-network'],
    ['Private account','tt-private'],['HTTP Error 404','tt-not-found'],['No space left on device','disk-full']
  ])assert.equal(classifyTikTokFailure('ERROR: '+line+'\n'),reason)
})
