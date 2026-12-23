import {InputError,textField,codedId,features,compareToReference,makeSignal} from './core.mjs';
import {PARTNERS,ADAPTERS,VERIFIED_DATE} from './catalog.mjs';

const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const uid=prefix=>`${prefix}_${crypto.randomUUID().replaceAll('-','').slice(0,16)}`;
const MAX_BYTES=2_000_000;
async function bodyOf(request) {
  if (!request.headers.get('content-type')?.includes('application/json')) throw new InputError('Use application/json.');
  if (Number(request.headers.get('content-length'))>MAX_BYTES) throw new InputError('Request exceeds 2 MB.');
  const reader=request.body?.getReader();
  if(!reader) throw new InputError('Missing request body.');
  const chunks=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES){await reader.cancel();throw new InputError('Request exceeds 2 MB.');}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  try{return JSON.parse(new TextDecoder().decode(bytes));}catch{throw new InputError('Invalid JSON.');}
}
async function list(db,owner,kind) {
  const result=await db.prepare('SELECT payload FROM records WHERE owner_id = ? AND kind = ? ORDER BY created_at DESC').bind(owner,kind).all();
  return result.results.map(r=>JSON.parse(r.payload));
}
async function get(db,owner,kind,id) {
  textField(id,`${kind} id`,80);
  const r=await db.prepare('SELECT payload FROM records WHERE owner_id = ? AND kind = ? AND id = ?').bind(owner,kind,id).first();
  if(!r) throw new InputError(`${kind} record not found in this workspace.`);
  return JSON.parse(r.payload);
}
function put(db,owner,kind,data) {
  return db.prepare('INSERT INTO records (id, owner_id, kind, payload, created_at) VALUES (?, ?, ?, ?, ?)').bind(data.id,owner,kind,JSON.stringify(data),data.created_at);
}
async function save(db,owner,kind,data,action) {
  const audit={id:uid('audit'),created_at:new Date().toISOString(),action,record_id:data.id,kind,actor:'Workspace owner'};
  await db.batch([put(db,owner,kind,data),put(db,owner,'audit',audit)]);
}
export async function handleApi(request,env) {
  const url=new URL(request.url);
  const path=url.pathname;
  if(path==='/api/health' && request.method==='GET') return json({status:'ok',version:'0.1.0',research_only:true});
  const owner=request.headers.get('oai-authenticated-user-id');
  if(!owner) return json({error:'Sign in to access your research workspace.'},401);
  if(!env.DB) return json({error:'Database binding is not configured.'},503);
  if(request.method!=='GET') {
    const origin=request.headers.get('origin');
    if(origin && origin!==url.origin) return json({error:'Cross-origin writes are not allowed.'},403);
  }
  const db=env.DB;
  if((path==='/api/bootstrap'||path==='/api/export') && request.method==='GET') {
    const [studies,devices,protocols,samples,analyses,audit]=await Promise.all(['study','device','protocol','sample','analysis','audit'].map(k=>list(db,owner,k)));
    const payload={version:'0.1.0',research_only:true,studies,devices,protocols,samples,analyses,audit:audit.slice(0,200),partners:PARTNERS,adapters:ADAPTERS,verified_date:VERIFIED_DATE};
    if(path==='/api/export') return new Response(JSON.stringify(payload,null,2),{headers:{'Content-Type':'application/json','Content-Disposition':'attachment; filename="AI_Sense_Research_Export.json"','Cache-Control':'no-store'}});
    return json(payload);
  }
  if(path==='/api/studies' && request.method==='POST') {
    const b=await bodyOf(request);
    const data={id:uid('study'),name:textField(b.name,'Study name',90),code:codedId(b.code,'Study code'),objective:textField(b.objective,'Research objective',240),source:'research',created_at:new Date().toISOString()};
    await save(db,owner,'study',data,'Study created'); return json(data,201);
  }
  if(path==='/api/devices' && request.method==='POST') {
    const b=await bodyOf(request);
    const data={id:uid('device'),name:textField(b.name,'Device name',70),model:textField(b.model,'Model',80),serial:codedId(b.serial,'Device code'),adapter:'normalized-csv-v1',connection:'File import only',created_at:new Date().toISOString()};
    await save(db,owner,'device',data,'Device registered for file import');return json(data,201);
  }
  if(path==='/api/protocols' && request.method==='POST') {
    const b=await bodyOf(request);
    const data={id:uid('protocol'),name:textField(b.name,'Protocol name',80),version:codedId(b.version,'Version'),baseline_seconds:Number(b.baseline_seconds),sample_seconds:Number(b.sample_seconds),recovery_seconds:Number(b.recovery_seconds),created_at:new Date().toISOString(),status:'Draft — requires study approval'};
    for(const key of ['baseline_seconds','sample_seconds','recovery_seconds']) if(!Number.isInteger(data[key])||data[key]<5||data[key]>1800) throw new InputError('Each phase must be an integer between 5 and 1,800 seconds.');
    await save(db,owner,'protocol',data,'Protocol version created');return json(data,201);
  }
  if(path==='/api/samples' && request.method==='POST') {
    const b=await bodyOf(request);
    const allowed=['study_id','device_id','protocol_id','subject_code','cohort','consent_attested','is_reference','rows','source'];
    if(Object.keys(b).some(k=>!allowed.includes(k))) throw new InputError('Unknown fields. Only coded research metadata and normalized signal rows are accepted.');
    const [study,device,protocol]=await Promise.all([get(db,owner,'study',b.study_id),get(db,owner,'device',b.device_id),get(db,owner,'protocol',b.protocol_id)]);
    if(study.source==='synthetic') throw new InputError('Imported research measurements require a separate research study.');
    if(b.consent_attested!==true) throw new InputError('Confirm collection authorization and use a coded subject identifier.');
    if(!['cohort-a','cohort-b','unassigned'].includes(b.cohort)) throw new InputError('Invalid cohort.');
    if(b.source && b.source!=='research') throw new InputError('Imported records must have research source.');
    if(typeof b.is_reference!=='boolean') throw new InputError('is_reference must be a boolean.');
    const stats=features(b.rows);
    const intervals=b.rows.slice(1).map((r,i)=>r.time_ms-b.rows[i].time_ms).sort((a,b)=>a-b);
    const cadence=intervals[Math.floor(intervals.length/2)];
    const durations=Object.fromEntries(['baseline','sample','recovery'].map(p=>{const rs=b.rows.filter(r=>r.phase===p);const next=b.rows.find(r=>r.time_ms>rs.at(-1).time_ms);return[p,((next?.time_ms??rs.at(-1).time_ms+cadence)-rs[0].time_ms)/1000];}));
    for(const p of ['baseline','sample','recovery']) if(durations[p]<protocol[`${p}_seconds`]) stats.flags.push(`${p} phase is shorter than the selected protocol.`);
    stats.quality=stats.flags.length?'Review required':'QC passed';
    const data={id:uid('sample'),study_id:study.id,device_id:device.id,protocol_id:protocol.id,subject_code:codedId(b.subject_code,'Subject code'),cohort:b.cohort,is_reference:b.is_reference,consent_attested:true,source:'research',rows:b.rows,stats,reference_result:'Not attached — reference results remain external in v0.1',created_at:new Date().toISOString()};
    await save(db,owner,'sample',data,'Research signal imported');return json(data,201);
  }
  if(path==='/api/analysis' && request.method==='POST') {
    const b=await bodyOf(request);
    const target=await get(db,owner,'sample',b.sample_id);
    const candidates=await list(db,owner,'sample');
    const result=target.stats.flags.length?{method:'relative-response-reference-distance/v0.1',status:'QC review required',score:null,flags:target.stats.flags,reference_count:0,reference_ids:[],contributions:[],created_at:new Date().toISOString(),method_status:'Exploratory; not clinically validated'}:compareToReference(target,candidates.filter(c=>!c.stats.flags.length));
    const data={...result,id:uid('analysis'),sample_id:target.id};
    await save(db,owner,'analysis',data,'Exploratory reference comparison');return json(data,201);
  }
  if(path==='/api/demo' && request.method==='POST') {
    await bodyOf(request);
    const studies=await list(db,owner,'study');
    if(studies.some(s=>s.source==='synthetic')) return json({message:'Synthetic study already loaded.'});
    const date=new Date().toISOString();
    const study={id:uid('study'),name:'Breath profile feasibility',code:'DEMO-BREATH-01',objective:'Explore signal quality and reference distance using synthetic profiles.',source:'synthetic',created_at:date};
    const device={id:uid('device'),name:'Virtual e-nose · 8 channels',model:'AI Sense simulator',serial:'SIM-001',adapter:'normalized-csv-v1',connection:'Simulator — no hardware connected',created_at:date};
    const protocol={id:uid('protocol'),name:'Exploratory breath acquisition',version:'v0_1',baseline_seconds:20,sample_seconds:40,recovery_seconds:30,status:'Synthetic demonstration only',created_at:date};
    const statements=[put(db,owner,'study',study),put(db,owner,'device',device),put(db,owner,'protocol',protocol)];
    for(let i=0;i<18;i++) {
      const rows=makeSignal(i+1,i===15?.20:i===16?.10:0);
      if(i===17) rows.forEach(r=>r.humidity_pct=92);
      const data={id:uid('sample'),study_id:study.id,device_id:device.id,protocol_id:protocol.id,subject_code:`DEMO-${String(i+1).padStart(3,'0')}`,cohort:i<8?'cohort-a':'cohort-b',is_reference:i<6,consent_attested:false,source:'synthetic',rows,stats:features(rows),reference_result:'Synthetic — no clinical reference',created_at:new Date(Date.now()-(18-i)*37*60000).toISOString()};
      statements.push(put(db,owner,'sample',data));
    }
    statements.push(put(db,owner,'audit',{id:uid('audit'),action:'Synthetic demo loaded (18 profiles)',record_id:study.id,kind:'study',actor:'Workspace owner',created_at:date}));
    await db.batch(statements);return json({message:'18 synthetic profiles loaded. No patient data or hardware connection.'},201);
  }
  return json({error:'Endpoint not found.'},404);
}
export default {
  async fetch(request,env) {
    try {
      const path=new URL(request.url).pathname;
      if(path.startsWith('/api/')) return await handleApi(request,env);
      const asset=globalThis.AI_SENSE_ASSETS?.[path];
      if(asset) return new Response(asset.body,{headers:{'Content-Type':asset.type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'"}});
      return new Response('Not found',{status:404});
    }catch(error){if(error instanceof InputError)return json({error:error.message},400);console.error('AI Sense request failure',error?.name);return json({error:'The operation could not be completed. Check the server and database configuration.'},500);}
  }
};
