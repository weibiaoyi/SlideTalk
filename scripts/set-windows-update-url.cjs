const fs = require('node:fs');
const path = require('node:path');
const { version } = require('../package.json');

const manifestPath = path.join(__dirname, '..', 'release', 'latest.yml');
const cosBase = 'https://zhique-1251974373.cos.ap-guangzhou.myqcloud.com/release/';
const installerName = 'ppt-video-setup-' + version + '.exe';
const installerUrl = cosBase + installerName;

const manifest = fs.readFileSync(manifestPath, 'utf8');
const manifestVersion = manifest.match(/^version:[ \t]*(\S+)/m)?.[1];
if (manifestVersion !== version) {
  throw new Error('Update manifest version does not match package.json');
}

const changedFields = new Set();
const updated = manifest.replace(/^([ \t]+- url|path):[ \t]*(\S+)[ \t]*$/gm, (line, key, value) => {
  if (value !== installerName && value !== installerUrl) return line;
  changedFields.add(key.trim());
  return key + ': ' + installerUrl;
});
if (!changedFields.has('- url') || !changedFields.has('path')) {
  throw new Error('Update manifest does not reference the expected Windows installer');
}

fs.writeFileSync(manifestPath, updated);
console.log('Windows installer URL: ' + installerUrl);
