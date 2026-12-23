export const METHOD = 'relative-response-reference-distance/v0.1';
export const PHASES = ['baseline', 'sample', 'recovery'];
export class InputError extends Error {}
export function textField(value, label, max = 100) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new InputError(`${label} is required (maximum ${max} characters).`);
  return value.trim();
}
export function codedId(value, label) {
  const result = textField(value, label, 48);
  if (!/^[a-zA-Z0-9_-]+$/.test(result)) throw new InputError(`${label} must be a study code using letters, numbers, hyphens or underscores.`);
  return result;
}
export function validateSignal(rows) {
  if (!Array.isArray(rows) || rows.length < 15 || rows.length > 5000) throw new InputError('Provide 15–5,000 signal rows. Each phase needs at least five rows.');
  const channels = Object.keys(rows[0]).filter(k => /^sensor_[1-9]\d*$/.test(k)).sort((a,b)=>Number(a.slice(7))-Number(b.slice(7)));
  if (channels.length < 2 || channels.length > 64) throw new InputError('Provide between 2 and 64 sensor columns named sensor_1, sensor_2, …');
  let previous = -Infinity;
  for (let i=0; i<rows.length; i++) {
    const r = rows[i];
    if (Object.keys(r).some(k=>!channels.includes(k)&&!['time_ms','phase','temperature_c','humidity_pct'].includes(k))) throw new InputError(`Unknown signal field at row ${i+1}. Use only normalized measurement columns.`);
    const actual = Object.keys(r).filter(k => /^sensor_[1-9]\d*$/.test(k)).sort((a,b)=>Number(a.slice(7))-Number(b.slice(7)));
    if (actual.join() !== channels.join()) throw new InputError(`Inconsistent sensor columns at row ${i+1}.`);
    if (typeof r.time_ms !== 'number' || !Number.isFinite(r.time_ms) || r.time_ms < 0 || r.time_ms <= previous) throw new InputError(`time_ms must be finite and strictly increasing (row ${i+1}).`);
    previous = r.time_ms;
    if (!PHASES.includes(r.phase)) throw new InputError(`Invalid phase at row ${i+1}.`);
    for (const key of [...channels, 'temperature_c', 'humidity_pct']) {
      if (typeof r[key] !== 'number' || !Number.isFinite(r[key])) throw new InputError(`Invalid numeric value for ${key} at row ${i+1}.`);
    }
    if (r.humidity_pct < 0 || r.humidity_pct > 100 || r.temperature_c < -20 || r.temperature_c > 60) throw new InputError(`Environmental value outside supported limits at row ${i+1}.`);
    if (i && PHASES.indexOf(r.phase) < PHASES.indexOf(rows[i-1].phase)) throw new InputError('Phases must be ordered baseline, sample, recovery.');
  }
  for (const phase of PHASES) if (rows.filter(r=>r.phase===phase).length < 5) throw new InputError(`At least five ${phase} rows are required.`);
  return channels;
}
export function parseCSV(content) {
  if (typeof content !== 'string' || content.length > 2_000_000) throw new InputError('CSV must be smaller than 2 MB.');
  const lines = content.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const headers = lines.shift().split(',').map(v=>v.trim());
  if (new Set(headers).size !== headers.length) throw new InputError('CSV contains duplicate columns.');
  const allowed = /^(time_ms|phase|temperature_c|humidity_pct|sensor_[1-9]\d*)$/;
  if (!headers.every(h=>allowed.test(h)) || !['time_ms','phase','temperature_c','humidity_pct'].every(h=>headers.includes(h))) throw new InputError('Use only the documented CSV columns. Names, emails and clinical identifiers must not be imported.');
  const rows = lines.map((line, i)=> {
    const fields = line.split(',').map(v=>v.trim());
    if (fields.length !== headers.length || fields.some(v=>!v)) throw new InputError(`Missing value or malformed CSV at line ${i+2}.`);
    return Object.fromEntries(headers.map((h,j)=>[h,h==='phase'?fields[j]:Number(fields[j])]));
  });
  validateSignal(rows);
  return rows;
}
const average = xs => xs.reduce((a,b)=>a+b,0)/xs.length;
export function features(rows) {
  const channels = validateSignal(rows);
  const baseline = rows.filter(r=>r.phase==='baseline');
  const sample = rows.filter(r=>r.phase==='sample');
  const recovery = rows.filter(r=>r.phase==='recovery');
  const flags=[];
  const vector = channels.map(k=> {
    const b=average(baseline.map(r=>r[k]));
    if (Math.abs(b)<1e-9) throw new InputError(`Baseline for ${k} is too close to zero for relative-response analysis.`);
    const sd=Math.sqrt(average(baseline.map(r=>(r[k]-b)**2)));
    if (sd/Math.abs(b)>.05) flags.push(`Unstable baseline: ${k}`);
    return (average(sample.map(r=>r[k]))-b)/Math.abs(b);
  });
  const maxHumidity=Math.max(...rows.map(r=>r.humidity_pct));
  if (maxHumidity>85) flags.push('High humidity: review condensation and the device operating range.');
  if (Math.max(...rows.map(r=>r.temperature_c))-Math.min(...rows.map(r=>r.temperature_c))>3) flags.push('Temperature changes by more than 3°C.');
  channels.forEach((k,j)=> {
    const b=average(baseline.map(r=>r[k]));
    const end=average(recovery.slice(-5).map(r=>r[k]));
    if (Math.abs((end-b)/Math.abs(b))>Math.max(.05,Math.abs(vector[j])*.5)) flags.push(`Incomplete recovery: ${k}`);
  });
  return {channels,vector,flags,quality:flags.length?'Review required':'QC passed',duration_ms:rows.at(-1).time_ms-rows[0].time_ms,temperature_c:average(rows.map(r=>r.temperature_c)),humidity_pct:average(rows.map(r=>r.humidity_pct))};
}
export function compareToReference(target, candidates) {
  const f=features(target.rows);
  const seen=new Set([target.subject_code]);
  const eligible=[];
  for (const c of candidates) {
    if (!c.is_reference || c.id===target.id || c.study_id!==target.study_id || c.device_id!==target.device_id || c.protocol_id!==target.protocol_id || c.source!==target.source || seen.has(c.subject_code)) continue;
    const cf=features(c.rows);
    if (cf.flags.length || cf.channels.join()!==f.channels.join()) continue;
    seen.add(c.subject_code); eligible.push({sample:c,f:cf});
  }
  const base={method:METHOD,method_status:'Exploratory; not clinically validated',reference_ids:eligible.map(x=>x.sample.id),reference_count:eligible.length,quality:f.quality,flags:f.flags,channels:f.channels,vector:f.vector,source:target.source,threshold:3,threshold_status:'Engineering default; not a diagnostic threshold',created_at:new Date().toISOString()};
  if (f.flags.length) return {...base,status:'QC review required',score:null,contributions:[]};
  if (eligible.length<3) return {...base,status:'Insufficient independent references',score:null,contributions:[]};
  const contributions=f.vector.map((v,j)=> {
    const values=eligible.map(x=>x.f.vector[j]);
    const center=average(values);
    const scale=Math.max(.02,Math.sqrt(average(values.map(x=>(x-center)**2))));
    return {channel:f.channels[j],response:v,reference_mean:center,reference_scale:scale,z:(v-center)/scale};
  });
  const score=Math.sqrt(average(contributions.map(x=>x.z**2)));
  return {...base,status:score>3?'Outside reference envelope':'Within reference envelope',score,contributions};
}
export function makeSignal(seed=1,shift=0) {
  const rows=[];
  for(let i=0;i<90;i++) {
    const phase=i<20?'baseline':i<60?'sample':'recovery';
    const response=phase==='baseline'?0:phase==='sample'?(1-Math.exp(-(i-20)/5)):Math.exp(-(i-60)/3);
    const row={time_ms:i*1000,phase,temperature_c:23+.15*Math.sin(i/12),humidity_pct:48+Math.sin(i/9)};
    for(let j=1;j<=8;j++) row[`sensor_${j}`]=(1000+j*180)*(1+response*(.09+j*.025+shift)+(Math.sin(i*1.7+j+seed)*.0015)+(seed%7)*.0002*response);
    rows.push(row);
  }
  return rows;
}
