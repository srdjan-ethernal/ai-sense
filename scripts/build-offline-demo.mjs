import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
const root=new URL('../',import.meta.url);
const read=f=>readFile(new URL(f,root),'utf8');
let html=await read('public/index.html');
const css=await read('public/styles.css');
let code='';
for(const f of ['core.mjs','catalog.mjs','worker.mjs']){
 let part=await read(f);part=part.replace(/^import .* from .*;\r?\n/gm,'');
 part=part.replace(/^export default /gm,'const offlineWorker = ').replace(/^export /gm,'');code+=part+'\n';
}
code+=`
window.AI_SENSE_OFFLINE=true;
let offlineRecords=[];
try{offlineRecords=JSON.parse(localStorage.getItem('ai-sense-synthetic-demo-v1')||'[]');}catch{}
function persistOffline(){try{localStorage.setItem('ai-sense-synthetic-demo-v1',JSON.stringify(offlineRecords));}catch{}}
const offlineDB={prepare(sql){return{bind(...args){return{async all(){return{results:offlineRecords.filter(r=>r.owner_id===args[0]&&r.kind===args[1]).sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(r=>({payload:r.payload}))};},async first(){const r=offlineRecords.find(r=>r.owner_id===args[0]&&r.kind===args[1]&&r.id===args[2]);return r?{payload:r.payload}:null;},async run(){if(!sql.startsWith('INSERT INTO records'))throw new Error('Unsupported offline operation');offlineRecords.push({id:args[0],owner_id:args[1],kind:args[2],payload:args[3],created_at:args[4]});return{success:true};}};}};},async batch(xs){const previous=offlineRecords.slice();try{for(const x of xs)await x.run();persistOffline();return [];}catch(e){offlineRecords=previous;throw e;}}};
window.fetch=async function(url,options={}){const path=String(url);if(!path.startsWith('/api/'))return Response.json({error:'Offline demo has no external network integration.'},{status:400});if(path==='/api/samples')return Response.json({error:'File import is available in the full Node/Worker platform. This offline demo is limited to synthetic profiles.'},{status:400});const headers=new Headers(options.headers||{});headers.set('oai-authenticated-user-id','offline-demo-owner');return offlineWorker.fetch(new Request('https://offline.ai-sense.invalid'+path,{...options,headers}),{DB:offlineDB});};
`;
let app=(await read('public/app.js')).replace(/^import .* from .*;\r?\n/gm,'');
app=app.replace('Private workspace','Offline demo');
app=app.replace('Start with synthetic data. Device connections and clinical validation are separate next steps.','Offline demonstration · synthetic profiles only · saved in this browser, not on a server.');
app=app.replace("function importForm(){", "function importForm(){if(window.AI_SENSE_OFFLINE){modal('Full-platform import', '<p class=\"sub\">This offline demonstration uses synthetic profiles only. Start the included Node platform to import authorized research measurements.</p>');return;}");
code+=app;
const checked=spawnSync(process.execPath,['--check','--input-type=module'],{input:code,encoding:'utf8'});
if(checked.status!==0)throw new Error(checked.stderr||'Offline script syntax check failed.');
html=html.replace('<link rel="stylesheet" href="/styles.css">',`<style>${css}</style>`).replace('<script type="module" src="/app.js"></script>',`<script type="module">${code.replaceAll('</script','<\\/script')}</script>`);
const pages=process.argv.includes('--pages');
const destination=pages?new URL('../docs/demo/',import.meta.url):new URL('../../outputs/',root);
if(pages)html=html.replaceAll('Offline demo','Public demo').replaceAll('Offline demonstration','Public demonstration');
if(pages)html=html.replace('<span class="small-note">Public demo</span>','<a class="small-note" href="../" aria-label="Back to AI Sense website">AI Sense website ↗</a>');
if(pages)html=html.replace('</head>','<link rel="icon" href="../assets/favicon.svg" type="image/svg+xml"></head>');
await mkdir(destination,{recursive:true});
await writeFile(new URL(pages?'index.html':'AI_Sense_Demo.html',destination),html);
if(pages){
 await writeFile(new URL('../.nojekyll',destination),'');
 await import('./build-landing-assets.mjs');
}
console.log(pages?'Built GitHub Pages demonstration in docs/demo/; preserved the landing page.':'Built self-contained offline synthetic demonstration.');
