import {ROTOR_RATE, TAU, TRACER_PERIOD, TRACER_RADIUS, sampleWetPath} from '../src/wetPath.ts';
const results=[];
for(let ray=0;ray<64;ray++) {
 const lane=ray%8, phase=TAU*ray/64;
 for(let age=0;age<TRACER_PERIOD;age+=.006){
  const angle=phase+ROTOR_RATE*age;
  const station=sampleWetPath(age,lane,angle);
  if(station)results.push([...station.point,angle,station.section]);
 }
}
console.log(JSON.stringify({radius:TRACER_RADIUS*1.55,results}));
