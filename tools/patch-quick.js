#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const input = process.argv[2];
const serverHost = process.argv[3] || 'opbn-production.up.railway.app';
const output = process.argv[4] || 'patched_' + path.basename(input);

if (!input) {
  console.log('Usage: node patch-quick.js <input.apk> [server_host] [output.apk]');
  console.log('Example: node patch-quick.js OPYonkoCombat.apk opbn-production.up.railway.app');
  process.exit(1);
}

console.log(`[1/2] Reading APK...`);
const data = Buffer.from(fs.readFileSync(input));

const oldUrl = Buffer.from('http://hzcdn.morlia.com/res/moya_sh_android/zs5_ou/config/version_config.json');
const newUrl = Buffer.from('http://' + serverHost + '/version_config.json');

let count = 0;
let idx = 0;
while (true) {
  idx = data.indexOf(oldUrl, idx);
  if (idx === -1) break;
  const padded = Buffer.alloc(oldUrl.length, 0);
  newUrl.copy(padded);
  padded.copy(data, idx);
  idx += oldUrl.length;
  count++;
}

console.log(`[2/2] Patched ${count} URL(s)`);
fs.writeFileSync(output, data);
console.log(`\nDone! Output: ${output}`);
console.log(`Server: ${serverHost}`);
console.log(`\nInstalle ${output} sur ton telephone Android.`);
