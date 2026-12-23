import test from 'node:test';
import assert from 'node:assert/strict';
import {features,parseCSV,makeSignal,compareToReference} from '../core.mjs';
const sample=(id,subject,shift=0,extra={})=>({id,subject_code:subject,study_id:'study',device_id:'device',protocol_id:'protocol',source:'research',is_reference:true,rows:makeSignal(1,shift),...extra});
test('features extract eight finite relative responses',()=>{const f=features(makeSignal());assert.equal(f.vector.length,8);assert.equal(f.flags.length,0);assert.ok(f.vector.every(Number.isFinite));});
test('CSV rejects hidden identifying fields, blanks and invalid timestamps',()=>{
 const rows=makeSignal();const keys=Object.keys(rows[0]);const csv=keys.join(',')+'\n'+rows.map(r=>keys.map(k=>r[k]).join(',')).join('\n');assert.equal(parseCSV(csv).length,90);
 assert.throws(()=>parseCSV(csv.replace('time_ms,','patient_name,time_ms,')),/documented/);
 assert.throws(()=>parseCSV(csv.replace('0,baseline','0,')),/Missing/);
 rows[1].time_ms=0;assert.throws(()=>features(rows),/strictly increasing/);
});
test('signal validation rejects numeric strings, NaN, out-of-order phases and zero baseline',()=>{
 let rows=makeSignal();rows[0].sensor_1='100';assert.throws(()=>features(rows),/numeric/);
 rows=makeSignal();rows[4].sensor_1=NaN;assert.throws(()=>features(rows),/numeric/);
 rows=makeSignal();rows[30].phase='baseline';assert.throws(()=>features(rows),/ordered/);
 rows=makeSignal();rows.filter(r=>r.phase==='baseline').forEach(r=>r.sensor_1=0);assert.throws(()=>features(rows),/zero/);
});
test('matching excludes same subject, wrong device, wrong study, source, protocol and channels',()=>{
 const target=sample('target','P0');const candidates=[sample('repeat','P0'),sample('d','P1',0,{device_id:'other'}),sample('s','P2',0,{study_id:'other'}),sample('p','P3',0,{protocol_id:'other'}),sample('demo','P4',0,{source:'synthetic'}),sample('one','P5'),sample('same-person','P5'),sample('two','P6')];
 const mismatch=sample('channels','P7');mismatch.rows.forEach(r=>delete r.sensor_8);candidates.push(mismatch);
 const result=compareToReference(target,candidates);assert.equal(result.reference_count,2);assert.equal(result.score,null);
});
test('independent reference profiles distinguish a shifted signal without diagnosis',()=>{
 const refs=Array.from({length:4},(_,i)=>sample('ref'+i,'P'+i));
 const a=compareToReference(sample('normal','P8'),refs);assert.equal(a.status,'Within reference envelope');
 const b=compareToReference(sample('shift','P9',.25),refs);assert.equal(b.status,'Outside reference envelope');assert.ok(b.score>3);assert.equal(b.contributions.length,8);
});
test('humidity and unstable baseline block reference comparison',()=>{
 const target=sample('bad','P9');target.rows.forEach(r=>r.humidity_pct=95);const r=compareToReference(target,[]);assert.equal(r.status,'QC review required');assert.equal(r.score,null);
});
