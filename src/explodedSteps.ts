export const EXPLODED_CENTER='part_volute_casing';
export const explodedSteps = [
 {title:'Inlet and outlet',description:'Find where water enters along the shaft axis and leaves through the outlet.',
  ids:['part_suction_inlet','part_discharge_outlet'],anchor:'part_suction_inlet',direction:123,portraitDirection:109,branches:[98]},
 {title:'Open the casing',description:'The cover closes the chamber. The wear ring limits leakage near the impeller eye.',
  ids:['part_casing_cover','part_wear_ring'],anchor:'part_casing_cover',direction:177,portraitDirection:164,branches:[213]},
 {title:'Impeller and seal',description:'The impeller transfers energy to the water. The seal limits leakage around the shaft.',
  ids:['part_impeller','part_mechanical_seal'],anchor:'part_impeller',direction:227,portraitDirection:236,branches:[226]},
 {title:'Drive train',description:'The coupling carries torque into the shaft, which turns the impeller.',
  ids:['part_shaft','part_shaft_coupling'],anchor:'part_shaft',direction:31,portraitDirection:55,branches:[36]},
 {title:'Housing and supports',description:'The bearings support the shaft; the foot anchors the pump. The volute casing stays at the centre as a reference.',
  ids:['part_bearing_housing','part_bearing','part_mounting_foot'],anchor:'part_bearing_housing',direction:320,portraitDirection:302,branches:[4,270]},
] as const;
export const explodableIds:readonly string[]=[EXPLODED_CENTER,...explodedSteps.flatMap(s=>[...s.ids])];
export const UNITS_PER_PHASE=100;
export type ExplodedPhase={groupIndex:number;kind:'group'|'part';id?:string};
export const explodedPhases:readonly ExplodedPhase[]=explodedSteps.flatMap((s,groupIndex)=>[
 {groupIndex,kind:'group'} as const,
 ...s.ids.filter(id=>id!==s.anchor).map(id=>({groupIndex,kind:'part' as const,id})),
]);
export const EXPLODED_SLIDER_MAX=explodedPhases.length*UNITS_PER_PHASE;
export function phaseProgress(amount:number,index:number) {
 return Math.min(1,Math.max(0,amount/UNITS_PER_PHASE-index));
}
export function currentExplodedPhase(amount:number) {
 return explodedPhases[Math.min(explodedPhases.length-1,Math.max(0,Math.ceil(amount/UNITS_PER_PHASE)-1))];
}
export function supportsGuidedExploded(modelUrl:string,partIds:readonly string[]) {
 return modelUrl==='/models/centrifugal-pump-v2.glb'&&explodableIds.every(id=>partIds.includes(id));
}
