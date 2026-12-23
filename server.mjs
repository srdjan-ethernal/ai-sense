import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import worker from './worker.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
mkdirSync(path.join(root,'.data'),{recursive:true});
const sqlite=new DatabaseSync(process.env.AI_SENSE_DB||path.join(root,'.data','research.sqlite'));
sqlite.exec('PRAGMA journal_mode=WAL');
if(!sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='records'").get()) sqlite.exec(readFileSync(path.join(root,'drizzle','0000_research.sql'),'utf8').replaceAll('--> statement-breakpoint',''));
export function wrapDB(db){return{prepare(sql){return{bind(...args){return{async all(){return{results:db.prepare(sql).all(...args)};},async first(){return db.prepare(sql).get(...args)||null;},async run(){return db.prepare(sql).run(...args);}};}};},async batch(statements){db.exec('BEGIN');try{const results=[];for(const s of statements)results.push(await s.run());db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}}};}
globalThis.AI_SENSE_ASSETS=Object.fromEntries([['/','public/index.html','text/html; charset=utf-8'],['/app.js','public/app.js','text/javascript; charset=utf-8'],['/styles.css','public/styles.css','text/css; charset=utf-8'],['/core.mjs','core.mjs','text/javascript; charset=utf-8']].map(([route,file,type])=>[route,{body:readFileSync(path.join(root,file),'utf8'),type}]));
const port=Number(process.env.PORT||4173);
const server=http.createServer(async(req,res)=>{
  const expected=`127.0.0.1:${port}`;
  if(req.headers.host!==expected&&req.headers.host!==`localhost:${port}`){res.writeHead(403);res.end('Invalid local host');return;}
  try {
    const headers=new Headers();for(const [key,value]of Object.entries(req.headers))if(value&&!key.startsWith('oai-'))headers.set(key,Array.isArray(value)?value.join(','):value);
    headers.set('oai-authenticated-user-id','local-owner');
    const options={method:req.method,headers};
    if(!['GET','HEAD'].includes(req.method)){options.body=req;options.duplex='half';}
    const response=await worker.fetch(new Request(`http://${req.headers.host}${req.url}`,options),{DB:wrapDB(sqlite)});
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(500);res.end('Local server error');}
});
server.listen(port,'127.0.0.1',()=>console.log(`AI Sense local preview: http://127.0.0.1:${port}\nLoopback development mode · synthetic or coded research data only`));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>{sqlite.close();process.exit(0);}));
