// Юнит-тесты чистых функций download-args.js (без сети, без electron).
// Запуск: node test-download-args.js
const assert = require('assert')
const { isYouTubeUrl, isInstagramUrl, isSupportedUrl, buildArgs } = require('./download-args')

const ctx = { ffmpeg: 'ffmpeg', cookiesPath: 'C:/cookies.txt', downloadPath: 'C:/dl' }
const S = { quality: 'best', format: 'h264' }
let n = 0
function ok(name, cond) { assert.ok(cond, 'FAIL: ' + name); n++; console.log('  ok:', name) }

// isInstagramUrl
ok('IG post', isInstagramUrl('https://www.instagram.com/p/Cabc123/'))
ok('IG reel', isInstagramUrl('https://instagram.com/reel/Cxyz/'))
ok('IG stories', isInstagramUrl('https://www.instagram.com/stories/user/123/'))
ok('IG not youtube', !isInstagramUrl('https://youtube.com/watch?v=abc'))
ok('IG not vimeo', !isInstagramUrl('https://vimeo.com/123'))

// isSupportedUrl
ok('supports instagram', isSupportedUrl('https://instagram.com/p/Cabc123/'))
ok('supports youtube', isSupportedUrl('https://youtube.com/watch?v=abcdefghijk'))
ok('supports vimeo', isSupportedUrl('https://vimeo.com/123456'))
ok('supports vk', isSupportedUrl('https://vk.com/video-1_2'))
ok('supports pinterest', isSupportedUrl('https://pin.it/abc'))
ok('rejects random', !isSupportedUrl('https://example.com/x'))

// buildArgs cookie binding
const igArgs = buildArgs('https://instagram.com/reel/Cxyz/', true, S, ctx)
ok('instagram gets --cookies', igArgs.includes('--cookies'))

const ytArgs = buildArgs('https://youtube.com/watch?v=abcdefghijk', true, S, ctx)
ok('youtube gets --cookies', ytArgs.includes('--cookies'))

const vimeoArgs = buildArgs('https://vimeo.com/123456', true, S, ctx)
ok('vimeo does NOT get --cookies', !vimeoArgs.includes('--cookies'))

const vkArgs = buildArgs('https://vk.com/video-1_2', true, S, ctx)
ok('vk does NOT get --cookies', !vkArgs.includes('--cookies'))

// Instagram audio-only also gets cookies
const igAudio = buildArgs('https://instagram.com/p/Cabc/', true, { audioOnly: true, audioFormat: 'mp3' }, ctx)
ok('instagram audio gets --cookies', igAudio.includes('--cookies'))

// withCookies=false → no cookies even for IG/YT
const igNoCookies = buildArgs('https://instagram.com/p/Cabc/', false, S, ctx)
ok('instagram no cookies when withCookies=false', !igNoCookies.includes('--cookies'))

console.log('\nAll ' + n + ' assertions passed.')
