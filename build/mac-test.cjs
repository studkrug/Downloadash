const {appId, productName, files, extraResources} = require('../package.json').build
const tools = ['yt-dlp', 'ffmpeg', 'ffprobe', 'deno', 'select-in-finder']

module.exports = {
  appId, productName, files: [...files, 'MAC_NOTES_v*.md'],
  directories: { output: 'dist/mac-test' },
  extraResources: [
    ...extraResources.filter(resource => ['plugins', 'scripts/publish-audio.mjs'].includes(resource.from)),
    {from:'bin/mac-arm64', to:'bin', filter:tools}
  ],
  publish: null,
  mac: {
    target: [{target:'dmg', arch:['arm64']}],
    icon: 'icon.png',
    artifactName: 'Downloadash-${version}-mac-${arch}-test.${ext}',
    identity: '-',
    hardenedRuntime: false,
    notarize: false,
    binaries: tools.map(name => 'Contents/Resources/bin/' + name)
  }
}
