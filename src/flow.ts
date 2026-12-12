/** Water volumes for the original educational pump, dimensions in GLB metres.
 * A single animated uniform drives continuous, advected streaks across all tubes.
 * Coordinates match the generated inlet, blade passages and scroll; not CFD. */
import * as THREE from 'three';
import type { Vec3 } from './catalog';
import { INLET_FACE, OUTLET_FACE, ROTOR_RATE, TRACER_PERIOD, TRACER_RADIUS, sampleWetPath } from './wetPath';

const TAU = Math.PI * 2;
const vec = (x:number,y:number,z:number) => new THREE.Vector3(x,y,z);
type Section = {p:THREE.Vector3;a:THREE.Vector3;b:THREE.Vector3};
type Pack = {positions:number[]; normals:number[]; parameters:number[]; indices:number[]};
const pack = ():Pack=>({positions:[],normals:[],parameters:[],indices:[]});

function skin(dst:Pack,steps:number,sides:number,section:(t:number)=>Section,lane:number,strength:number,travel:number,stationOffset=0) {
 const offset=dst.positions.length/3;
 let previous:THREE.Vector3|undefined, station=0;
 for(let i=0;i<=steps;i++){
  const {p,a,b}=section(i/steps);
  if(previous) station+=p.distanceTo(previous);
  previous=p;
  const na=a.clone().normalize(), nb=b.clone().normalize();
  for(let j=0;j<=sides;j++){
   const angle=TAU*j/sides, c=Math.cos(angle), s=Math.sin(angle);
   const vertex=p.clone().addScaledVector(a,c).addScaledVector(b,s);
   const normal=na.clone().multiplyScalar(c/Math.max(.0001,a.length())).addScaledVector(nb,s/Math.max(.0001,b.length())).normalize();
   dst.positions.push(...vertex.toArray()); dst.normals.push(...normal.toArray());
   dst.parameters.push(stationOffset+station*travel,angle,lane,strength);
   if(i<steps&&j<sides){const k=offset+i*(sides+1)+j, l=k+sides+1;dst.indices.push(k,k+1,l,k+1,l+1,l);}
  }
 }
 return stationOffset+station*travel;
}

function mesh(dst:Pack,mat:THREE.Material) {
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(dst.positions,3));
 g.setAttribute('normal',new THREE.Float32BufferAttribute(dst.normals,3));
 g.setAttribute('waterParams',new THREE.Float32BufferAttribute(dst.parameters,4));
 g.setIndex(dst.indices); g.computeBoundingSphere();
 const out=new THREE.Mesh(g,mat);out.renderOrder=6;return out;
}

function shader() {
 return new THREE.ShaderMaterial({
  side:THREE.DoubleSide,transparent:true,depthWrite:false,uniforms:{clock:{value:0}},
  vertexShader:`attribute vec4 waterParams;
   varying vec4 vQ; varying vec3 nView; varying vec3 toEye;
   void main(){ vQ=waterParams; vec4 mv=modelViewMatrix*vec4(position,1.);
    toEye=-mv.xyz;nView=normalMatrix*normal;gl_Position=projectionMatrix*mv; }`,
  fragmentShader:`uniform float clock; varying vec4 vQ; varying vec3 nView; varying vec3 toEye;
   void main(){
    float d=vQ.x, a=vQ.y, phase=vQ.z;
    // Two moving spatial frequencies yield irregular continuous lines, not repeated dashed markers.
    float adv=d-clock*(.185+.013*sin(phase));
    float shear=1.18*sin(adv*36.+phase)+.55*sin(adv*62.-phase);
    float f=sin(3.*a+shear-adv*23.+phase);
    float fil=pow(clamp(.5+.5*f,0.,1.),9.);
    float g=pow(.5+.5*cos(5.*a-.65*sin(adv*44.)+adv*39.-phase),14.);
    float crest=.5+.5*sin(adv*52.+phase+sin(a*2.+adv*21.));
    float rim=1.-abs(dot(normalize(nView),normalize(toEye)));
    float shimmer=clamp(fil*(.31+.60*crest)+.27*g,0.,1.);
    // Swept bands travel along local arclength, never merely rotate the highlights.
    // Thin leading crest and broad dark wake read at Android scale and either port angle.
    float u=fract((d-clock*.124)/.067 + .19*sin(a*2.+phase)+phase*.13);
    float head=smoothstep(.49,.68,u)*(1.-smoothstep(.71,.87,u));
    float wake=smoothstep(.10,.37,u)*(1.-smoothstep(.42,.71,u));
    vec3 water=mix(vec3(.010,.21,.28),vec3(.025,.56,.64),.26+.62*rim);
    water=mix(water,vec3(.57,.98,.99),shimmer*.86);
    water=mix(water,vec3(.002,.066,.102),.76*wake);
    water=mix(water,vec3(.72,.98,.92),.79*head);
    float alpha=vQ.w*(.25+.19*rim+.23*shimmer+.32*head+.24*wake);
    gl_FragColor=vec4(water,alpha);
    #include <colorspace_fragment>
   }`
 });
}

function buildLegacyFlow(points:Vec3[],pump:boolean) {
 if(points.length<4) return undefined;
 const external=pack(), internal=pack(), movingPack=pack(), material=shader(), visuals=new THREE.Group();
 if(pump){
  // The eye is annular: the shaft/nut occupies the axis, so the water turns around it.
  const inlet=(z:number)=>{const r=z>.279?.0365*(.90+.10*(.400-z)/.121):.0365;return {p:vec(0,0,z),a:vec(r,0,0),b:vec(0,r,0)}};
  const inletStation=skin(external,32,20,t=>inlet(.400-.121*t),.7,1.03,1);
  skin(internal,42,20,t=>inlet(.279-.231*t),.7,1.03,1,inletStation);
  // Each channel follows the trailing vanes in their rotating frame, from the eye to the rim.
  for(let j=0;j<8;j++) skin(movingPack,38,10,t=>{
   const angle=TAU*(j+.5)/8-.92*t**.85, ca=Math.cos(angle),sa=Math.sin(angle);
   const r=.036+.094*t, z=.012+.036*Math.exp(-8*t);
   const w=.004+.006*Math.sin(Math.PI*t)**.75, h=.004+.002*Math.sin(Math.PI*t);
   return {p:vec(r*ca,r*sa,z),a:vec(-w*sa,w*ca,0),b:vec(0,0,h)};
  },j*.125+.7,.80,1,inletStation+.231);
  // The stationary volute collects outward flow around the rim and connects tangentially
  // to the discharge. Carry the same travelling pattern across the collector and nozzle.
  const dischargeX=.157;
  const collectorStation=skin(internal,96,18,t=>{
   const a=TAU*t,ca=Math.cos(a),sa=Math.sin(a);
   const w=.013+.011*t,rc=.149+.012*t+.004*t**8*(-1);
   return {p:vec(rc*ca,rc*sa,0),a:vec(w*ca,w*sa,0),b:vec(0,0,.033-.011*t**8)};
  },2.6,.90,1);
  const outlet=(y:number)=>{const r=.022*(1-.12*Math.max(0,(y-.291)/.114));return {p:vec(dischargeX,y,0),a:vec(r,0,0),b:vec(0,0,r)}};
  const outletStation=skin(internal,36,18,t=>outlet(.291*t),2.6,.90,1,collectorStation);
  skin(external,30,18,t=>outlet(.291+.114*t),2.6,1.02,1,outletStation);
 }else{
  // Generic catalog machine: no pump-specific cut planes or assumptions on dimensions.
  const curve=new THREE.CatmullRomCurve3(points.map(p=>vec(...p)));
  const frames=curve.computeFrenetFrames(60,false);
  const radius=curve.getLength()*.008;
  skin(internal,60,10,t=>{const i=Math.round(t*60);return {p:curve.getPointAt(t),a:frames.normals[i].clone().multiplyScalar(radius),b:frames.binormals[i].clone().multiplyScalar(radius)}},0,1,1);
 }
 const body=mesh(internal,material); visuals.add(body);
 if(external.indices.length) visuals.add(mesh(external,material));
 const rotor=movingPack.indices.length?mesh(movingPack,material):undefined;
 if(rotor)visuals.add(rotor);
 visuals.visible=false;
 return {visuals,update:(seconds:number,angle:number,inside:boolean)=>{
  material.uniforms.clock.value=seconds;
  body.visible=!pump||inside;
  if(rotor){rotor.rotation.z=angle;rotor.visible=inside;}
 }};
}


/** v2: the same marker crosses eye, vane, rim, collector and discharge.
 * Exterior water is still a lightweight transparent tube, split from X-ray only internals. */
export function buildFlow(points:Vec3[],pump:boolean,wetV2=false) {
 if(!wetV2)return buildLegacyFlow(points,pump);
 const outer=pack(), material=shader(), visuals=new THREE.Group(), inside=new THREE.Group();
 skin(outer,30,20,t=>{
  const z=.400-(.400-INLET_FACE)*t, r=.033*(.9+.1*t);
  return {p:vec(0,0,z),a:vec(r,0,0),b:vec(0,r,0)};
 },.7,.87,1);
 skin(outer,30,18,t=>{
  const y=OUTLET_FACE+(.405-OUTLET_FACE)*t,r=.022*(1-.12*t);
  return {p:vec(.158,y,0),a:vec(r,0,0),b:vec(0,0,r)};
 },2.6,.94,1);
 visuals.add(inside,mesh(outer,material));
 const geometry=new THREE.SphereGeometry(TRACER_RADIUS,6,4);
 const tint=new THREE.MeshBasicMaterial({color:0x13e4f4,transparent:true,opacity:.93,depthWrite:false});
 const COUNT=144, TRAIL=3;
 const markers=new THREE.InstancedMesh(geometry,tint,COUNT*TRAIL);
 markers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
 markers.frustumCulled=false;
 markers.renderOrder=7;
 inside.add(markers);
 const transform=new THREE.Object3D();
 visuals.visible=false;
 return {visuals,update:(seconds:number,angle:number,xray:boolean)=>{
  material.uniforms.clock.value=seconds;
  inside.visible=xray;
  if(!xray)return;
  let index=0;
  for(let i=0;i<COUNT;i++){
   const lane=i%8, age=(seconds+(i+.37*lane)*TRACER_PERIOD/COUNT)%TRACER_PERIOD;
   for(let j=0;j<TRAIL;j++){
    const station=sampleWetPath(age-.032*j,lane,angle-ROTOR_RATE*.032*j);
    if(!station)continue;
    transform.position.fromArray(station.point);
    transform.scale.setScalar(1.55-.43*j);
    transform.updateMatrix();
    markers.setMatrixAt(index++,transform.matrix);
   }
  }
  markers.count=index;
  markers.instanceMatrix.needsUpdate=true;
 }};
}
