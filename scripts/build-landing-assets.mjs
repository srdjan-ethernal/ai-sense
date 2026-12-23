import {writeFile,mkdir} from 'node:fs/promises';
import {makeSignal} from '../core.mjs';
const destination=new URL('../docs/assets/',import.meta.url);
await mkdir(destination,{recursive:true});
const colors=['#258868','#5ca0c3','#c99a4b','#8c82b6','#83b674','#d08b7a','#638b89','#afb584'];
const rows=makeSignal(17,.1);
const x=56,y=48,w=822,h=292,max=.43;
let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 420"><rect width="900" height="420" fill="white"/><g font-family="Segoe UI,Arial,sans-serif" font-size="15" fill="#61766b">';
for(const [a,b,color] of [[0,20,'#f0f3ef'],[20,60,'#eaf5ee'],[60,89,'#f4f5ef']])svg+=`<rect x="${(x+a/89*w).toFixed(2)}" y="${y}" width="${((b-a)/89*w).toFixed(2)}" height="${h}" fill="${color}"/>`;
for(let k=0;k<5;k++){
 const yy=y+h*(1-k/4);
 svg+=`<line x1="${x}" x2="${x+w}" y1="${yy}" y2="${yy}" stroke="#dde6dd"/><text x="${x-12}" y="${yy+5}" text-anchor="end">${(k*max/4).toFixed(2)}</text>`;
}
for(const [p,label] of [[10,'BASELINE'],[40,'SAMPLING'],[75,'RECOVERY']])svg+=`<text x="${(x+p/89*w).toFixed(2)}" y="24" text-anchor="middle" font-size="13">${label}</text>`;
for(const t of [0,20,40,60,89])svg+=`<text x="${(x+t/89*w).toFixed(2)}" y="371" text-anchor="middle">${t}</text>`;
svg+='<text x="467" y="407" text-anchor="middle">Time (seconds)</text></g>';
colors.forEach((color,index)=>{
 const channel=`sensor_${index+1}`;
 const baseline=rows.slice(0,20).reduce((s,r)=>s+r[channel],0)/20;
 const points=rows.map((r,i)=>`${(x+i/89*w).toFixed(2)},${(y+h-(r[channel]-baseline)/Math.abs(baseline)/max*h).toFixed(2)}`).join(' ');
 svg+=`<polyline points="${points}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
});
await writeFile(new URL('signal-preview.svg',destination),svg+'</svg>\n');
