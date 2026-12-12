export const explodedSteps = [
 { title:'Inlet and outlet', description:'Find where water enters along the shaft axis and leaves through the outlet.', ids:['part_suction_inlet','part_discharge_outlet'] },
 { title:'Open the casing', description:'The cover closes the chamber. The wear ring limits leakage near the impeller eye.', ids:['part_casing_cover','part_wear_ring'] },
 { title:'Impeller and seal', description:'The impeller transfers energy to the water. The seal limits leakage around the shaft.', ids:['part_impeller','part_mechanical_seal'] },
 { title:'Drive train', description:'The coupling carries torque into the shaft, which turns the impeller.', ids:['part_shaft_coupling','part_shaft'] },
 { title:'Housing and supports', description:'The casing collects water. The bearings support the shaft, and the foot anchors the pump.', ids:['part_volute_casing','part_bearing_housing','part_bearing','part_mounting_foot'] },
] as const;

export const explodableIds = explodedSteps.flatMap(step=>[...step.ids]);
export function supportsGuidedExploded(modelUrl:string,partIds:readonly string[]) {
 return modelUrl==='/models/centrifugal-pump-v2.glb'
  && explodableIds.every(id=>partIds.includes(id));
}
