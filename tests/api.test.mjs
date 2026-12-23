import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../worker.mjs';
import {makeSignal} from '../core.mjs';
const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../drizzle/0000_research.sql',import.meta.url),'utf8').replaceAll('--> statement-breakpoint',''));
const DB={prepare(sql){return{bind(...args){return{async all(){return{results:sqlite.prepare(sql).all(...args)};},async first(){return sqlite.prepare(sql).get(...args)||null;},async run(){return sqlite.prepare(sql).run(...args);}};}};},async batch(xs){sqlite.exec('BEGIN');try{const out=[];for(const x of xs)out.push(await x.run());sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
async function req(path,data,owner='owner',origin='https://test.local'){const headers={};if(owner)headers['oai-authenticated-user-id']=owner;if(data!==undefined){headers['content-type']='application/json';headers.origin=origin;}const r=await worker.fetch(new Request('https://test.local/api/'+path,{method:data===undefined?'GET':'POST',headers,body:data===undefined?undefined:JSON.stringify(data)}),{DB});return{status:r.status,data:await r.json()};}
test('API ownership, persisted demo and real research workflow',async()=>{
 assert.equal((await req('bootstrap',undefined,null)).status,401);
 assert.equal((await req('demo',{},'owner','https://evil.local')).status,403);
 assert.equal((await req('demo',{})).status,201);
 await req('demo',{});const boot=(await req('bootstrap')).data;assert.equal(boot.samples.length,18);assert.equal(boot.studies.length,1);
 assert.equal((await req('bootstrap',undefined,'other')).data.samples.length,0);
 const study=(await req('studies',{name:'Feasibility study',code:'FEAS-01',objective:'Signal repeatability'})).data;
 const device=(await req('devices',{name:'Bench device',model:'Generic experimental e-nose',serial:'BENCH-01'})).data;
 const protocol=(await req('protocols',{name:'Draft protocol',version:'v1',baseline_seconds:20,sample_seconds:40,recovery_seconds:30})).data;
 const metadata={study_id:study.id,device_id:device.id,protocol_id:protocol.id,subject_code:'CODE-001',cohort:'cohort-a',consent_attested:true,is_reference:false,rows:makeSignal()};
 assert.equal((await req('samples',{...metadata,consent_attested:false})).status,400);
 assert.equal((await req('samples',{...metadata,patient_name:'Forbidden'})).status,400);
 const saved=await req('samples',metadata);assert.equal(saved.status,201);assert.equal(saved.data.stats.quality,'QC passed');
 assert.equal((await req('samples',{...metadata,study_id:boot.studies[0].id})).status,400);
 assert.equal((await req('analysis',{sample_id:saved.data.id},'other')).status,400);
 const result=await req('analysis',{sample_id:saved.data.id});assert.equal(result.status,201);assert.equal(result.data.status,'Insufficient independent references');
 const exported=(await req('export')).data;assert.equal(exported.samples.length,19);assert.equal(exported.analyses.length,1);assert.ok(exported.audit.some(a=>a.action==='Research signal imported'));
});
