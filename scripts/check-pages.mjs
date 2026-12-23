import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(fileURLToPath(new URL('../docs/',import.meta.url)));
const landing=await readFile(path.join(root,'index.html'),'utf8');
const demo=await readFile(path.join(root,'demo/index.html'),'utf8');
assert.match(landing,/<video\b[^>]*\bcontrols\b/);
assert.match(landing,/href="demo\/"/);
assert.match(demo,/Load synthetic demo/);
assert.match(demo,/ai-sense-synthetic-demo-v1/);
const ids=new Set([...landing.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
let checked=0;
for(const [,value] of landing.matchAll(/\b(?:href|src|poster)="([^"]+)"/g)){
 if(/^(?:https?:|mailto:|data:)/.test(value))continue;
 if(value.startsWith('#')){assert.ok(ids.has(value.slice(1)),`Missing anchor ${value}`);continue;}
 assert.ok(!value.startsWith('/'),`Root-relative URL breaks repository Pages: ${value}`);
 let target=path.resolve(root,value);
 assert.ok(target===root||target.startsWith(root+path.sep),`URL leaves public directory: ${value}`);
 const info=await stat(target);
 if(info.isDirectory())target=path.join(target,'index.html');
 assert.ok((await stat(target)).isFile(),`Missing Pages asset: ${value}`);checked++;
}
const mp4=await readFile(path.join(root,'assets/ai-sense-overview.mp4'));
assert.equal(mp4.subarray(4,8).toString(),'ftyp');
assert.ok(mp4.length>1_000_000,'Video file is incomplete');
const poster=await readFile(path.join(root,'assets/video-poster.jpg'));
assert.equal(poster.readUInt16BE(0),0xffd8);
console.log(`Checked landing anchors, ${checked} local links/assets, nested demo, MP4 and poster.`);
