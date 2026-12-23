import {readFile,mkdir,writeFile,cp} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read=f=>readFile(path.join(root,f),'utf8');
const assets=Object.fromEntries(await Promise.all([['/','public/index.html','text/html; charset=utf-8'],['/app.js','public/app.js','text/javascript; charset=utf-8'],['/styles.css','public/styles.css','text/css; charset=utf-8'],['/core.mjs','core.mjs','text/javascript; charset=utf-8']].map(async([route,file,type])=>[route,{body:await read(file),type}])));
let bundle=`globalThis.AI_SENSE_ASSETS=${JSON.stringify(assets)};\n`;
for(const file of ['core.mjs','catalog.mjs','worker.mjs']){let code=await read(file);code=code.replace(/^import .* from .*;\r?\n/gm,'');if(file!=='worker.mjs')code=code.replace(/^export /gm,'');bundle+=code+'\n';}
await mkdir(path.join(root,'dist/server'),{recursive:true});
await mkdir(path.join(root,'dist/.openai'),{recursive:true});
await writeFile(path.join(root,'dist/server/index.js'),bundle);
await cp(path.join(root,'.openai/hosting.json'),path.join(root,'dist/.openai/hosting.json'));
await cp(path.join(root,'drizzle'),path.join(root,'dist/.openai/drizzle'),{recursive:true});
console.log('Built dependency-free Worker with D1 migration and four embedded assets.');
