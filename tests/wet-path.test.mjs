import assert from 'node:assert/strict';
import test from 'node:test';
import {INLET_FACE, OUTLET_FACE, ROTOR_RATE, TAU, TRACER_PERIOD, TRACER_RADIUS, sampleWetPath} from '../src/wetPath.ts';
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));

test('actual tracer history traverses all six stations in order, with no teleport or backwards port flow',()=>{
 for(let n=0;n<96;n++){
  const phase=TAU*n/96, lane=n%8;
  let before, observed=[], end;
  for(let age=0;age<TRACER_PERIOD;age+=.002){
   const sample=sampleWetPath(age,lane,phase+ROTOR_RATE*age);
   if(!sample)continue;
   const {point,section}=sample;
   if(section!==observed.at(-1)) observed.push(section);
   if(before){
    assert.ok(distance(before.point,point)<.003,`trajectory jump at ${age.toFixed(3)}s from ${before.section} to ${section}`);
    if(before.section===section && section==='suction') assert.ok(point[2]<before.point[2]);
    if(before.section===section && section==='discharge') assert.ok(point[1]>before.point[1]);
   } else assert.equal(point[2],INLET_FACE);
   if (point[2]>=.045 && point[2]<=.059) assert.ok(Math.hypot(point[0],point[1])+1.55*TRACER_RADIUS<.034);
   before=sample;end=point;
  }
  assert.deepEqual(observed,['suction','eye','vane','rim','volute','discharge']);
  assert.ok(Math.abs(end[1]-OUTLET_FACE)<.002);
 }
});
