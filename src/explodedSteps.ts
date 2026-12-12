export const EXPLODED_CENTER='part_volute_casing';
export const explodedSteps = [
 {title:'Inlet and outlet',description:'The inlet slides out along the shaft. The discharge outlet lifts in its own pipe direction.',
  ids:['part_suction_inlet','part_discharge_outlet'],anchor:'part_suction_inlet',split:false},
 {title:'Wet end',description:'The cover, wear ring and impeller pull out along the shaft axis. The impeller is this group’s reference.',
  ids:['part_impeller','part_wear_ring','part_casing_cover'],anchor:'part_impeller',split:true},
 {title:'Shaft and seal',description:'The shaft and mechanical seal move toward the drive side, then the seal separates from the shaft.',
  ids:['part_shaft','part_mechanical_seal'],anchor:'part_shaft',split:true},
 {title:'Coupling and bearings',description:'The coupling, bearings and housing slide out on the same axis. The bearing housing stays as this group’s reference.',
  ids:['part_bearing_housing','part_bearing','part_shaft_coupling'],anchor:'part_bearing_housing',split:true},
 {title:'Mounting foot',description:'The foot moves down, away from the housing. The volute casing stays in the centre.',
  ids:['part_mounting_foot'],anchor:'part_mounting_foot',split:false},
] as const;

export const explodableIds:readonly string[]=[EXPLODED_CENTER,...explodedSteps.flatMap(s=>[...s.ids])];
export const UNITS_PER_PHASE=100;
export type ExplodedPhase={groupIndex:number;kind:'group'|'part';id?:string};
export const explodedPhases:readonly ExplodedPhase[]=explodedSteps.flatMap((s,groupIndex)=>[
 {groupIndex,kind:'group'} as const,
 ...(s.split?s.ids.filter(id=>id!==s.anchor).map(id=>({groupIndex,kind:'part' as const,id})):[]),
]);
export const EXPLODED_SLIDER_MAX=explodedPhases.length*UNITS_PER_PHASE;
export function phaseProgress(amount:number,index:number) {
 return Math.min(1,Math.max(0,amount/UNITS_PER_PHASE-index));
}
export function currentExplodedPhase(amount:number) {
 return explodedPhases[Math.min(explodedPhases.length-1,Math.max(0,Math.ceil(amount/UNITS_PER_PHASE)-1))];
}
export function supportsGuidedExploded(modelUrl:string,partIds:readonly string[]) {
 return /^\/models\/centrifugal-pump-v[2-5]\.glb$/.test(modelUrl)&&explodableIds.every(id=>partIds.includes(id));
}
