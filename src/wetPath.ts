/** Kinematic streamlines in metres, for the v2 teaching model (no computed CFD).
 * Rotor and tracer time share the same scale, including reduced-motion mode. */
export const TAU = Math.PI * 2;
export const ROTOR_RATE = 4.15;
export const INLET_FACE = .279;
export const OUTLET_FACE = .291;
const EYE = 1.05, EYE_TO_BLADE = 1.39, BLADE_TO_RIM = 2.08, RIM_TO_SCROLL = 2.34;
const VOLUTE_RATE = 3.75;
export const TRACER_PERIOD = 5.9;
export const TRACER_RADIUS = .00145;
export type XYZ = [number,number,number];
export type Station = {point:XYZ; section:'suction'|'eye'|'vane'|'rim'|'volute'|'discharge'};
const wrap = (v:number) => ((v%TAU)+TAU)%TAU;
const mix = (a:number,b:number,s:number) => a+(b-a)*s;
const polar = (r:number,a:number,z:number):XYZ => [r*Math.cos(a),r*Math.sin(a),z];

export function voluteRadius(a:number) {
 const f=a/TAU;
 return .149+.012*f-.003*f**8;
}
function eyeStation(s:number):[number,number] {
 // Below the metal ring before opening into the first vane passage.
 const stations = [[0,.029,.061],[.44,.029,.043],[.72,.032,.039],[1,.035,.030]];
 let i=1;
 while(i<stations.length-1 && s>stations[i][0])i++;
 const [u,r,z]=stations[i-1], [v,R,Z]=stations[i];
 const t=(s-u)/(v-u);
 return [mix(r,R,t),mix(z,Z,t)];
}

/** Each particle is continued into the stationary volute at its own exit angle.
 * Rotor angle is the angle now, not a direction applied to the stationary casing. */
export function sampleWetPath(age:number,lane:number,rotorAngle:number):Station|null {
 if(age<0 || age>=TRACER_PERIOD)return null;
 const lanePhase=TAU*(lane+.5)/8;
 if(age<EYE) {
  const theta=rotorAngle+ROTOR_RATE*(EYE_TO_BLADE-age)+lanePhase;
  return {point:polar(.029,theta,mix(INLET_FACE,.061,age/EYE)),section:'suction'};
 }
 if(age<EYE_TO_BLADE) {
  const [r,z]=eyeStation((age-EYE)/(EYE_TO_BLADE-EYE));
  const theta=rotorAngle+ROTOR_RATE*(EYE_TO_BLADE-age)+lanePhase;
  return {point:polar(r,theta,z),section:'eye'};
 }
 if(age<BLADE_TO_RIM) {
  const t=(age-EYE_TO_BLADE)/(BLADE_TO_RIM-EYE_TO_BLADE);
  return {point:polar(mix(.035,.122,t),rotorAngle+lanePhase-.92*t**.85,
   .012+.018*(1-t)**2),section:'vane'};
 }
 const exitTheta=rotorAngle-ROTOR_RATE*(age-BLADE_TO_RIM)+lanePhase-.92;
 const capturedTheta=wrap(exitTheta+.28);
 if(age<RIM_TO_SCROLL) {
  const t=(age-BLADE_TO_RIM)/(RIM_TO_SCROLL-BLADE_TO_RIM);
  return {point:polar(mix(.122,voluteRadius(capturedTheta),t),exitTheta+.28*t,.012*(1-t)),section:'rim'};
 }
 const a=capturedTheta+(age-RIM_TO_SCROLL)*VOLUTE_RATE;
 if(a<TAU)return {point:polar(voluteRadius(a),a,0),section:'volute'};
 const y=(a-TAU)*voluteRadius(TAU);
 if(y>OUTLET_FACE)return null;
 return {point:[voluteRadius(TAU),y,0],section:'discharge'};
}
