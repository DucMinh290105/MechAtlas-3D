import * as THREE from 'three';
import {EXPLODED_CENTER, explodedSteps, explodedPhases} from './explodedSteps';

type Rect={l:number;r:number;b:number;t:number};
type XY={x:number;y:number};
export type ExplodedOffset={group:THREE.Vector3;groupPhase:number;member?:THREE.Vector3;memberPhase?:number};

const center=(r:Rect):XY=>({x:(r.l+r.r)/2,y:(r.b+r.t)/2});
const translated=(r:Rect,x:number,y:number):Rect=>({l:r.l+x,r:r.r+x,b:r.b+y,t:r.t+y});
const union=(r:Rect[]):Rect=>({l:Math.min(...r.map(b=>b.l)),r:Math.max(...r.map(b=>b.r)),b:Math.min(...r.map(b=>b.b)),t:Math.max(...r.map(b=>b.t))});
const overlaps=(a:Rect,b:Rect,gap:number)=>a.l<b.r+gap&&a.r+gap>b.l&&a.b<b.t+gap&&a.t+gap>b.b;

const projectedRange=(r:Rect,d:XY)=>{
 const dots=[r.l*d.x+r.b*d.y,r.l*d.x+r.t*d.y,r.r*d.x+r.b*d.y,r.r*d.x+r.t*d.y];
 return [Math.min(...dots),Math.max(...dots)] as const;
};
const PICK_GAP=.013; // Metres in model space; enough to distinguish separate silhouettes.
const ROTOR_CLEARANCE=.018; // Extra room for the impeller’s frozen angular pose (changes after Run).

export class ExplodedView {
 readonly camera=new THREE.OrthographicCamera(-1,1,1,-1,.01,50);
 readonly target=new THREE.Vector3();
 private readonly front=new THREE.Vector3(1.08,.26,.44).normalize();
 private readonly right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),this.front).normalize();
 private readonly up=new THREE.Vector3().crossVectors(this.front,this.right).normalize();
 private readonly bounds=new Map<string,Rect>();
 private fittedWidth=1;
 private fittedHeight=1;
 constructor(private readonly parts:Map<string,THREE.Object3D>) {
  const point=new THREE.Vector3();
  for(const [id,pivot] of parts) {
   const r:Rect={l:Infinity,r:-Infinity,b:Infinity,t:-Infinity};
   pivot.updateWorldMatrix(true,true);
   pivot.traverse(node=>{
    if(!(node instanceof THREE.Mesh))return;
    node.geometry.computeBoundingBox();
    const box=node.geometry.boundingBox!;
    for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
     point.set(x,y,z).applyMatrix4(node.matrixWorld);
     const sx=point.dot(this.right),sy=point.dot(this.up);
     r.l=Math.min(r.l,sx);r.r=Math.max(r.r,sx);r.b=Math.min(r.b,sy);r.t=Math.max(r.t,sy);
    }
   });
   if(Number.isFinite(r.l))this.bounds.set(id,r);
  }
 }
 resetAngle() {
  this.camera.zoom=1;
  this.camera.position.copy(this.target).addScaledVector(this.front,4);
  this.camera.up.set(0,1,0);this.camera.lookAt(this.target);
  this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld();
 }
 private displacement(id:string,worldOffset:THREE.Vector3) {
  const offset=worldOffset.clone(),parent=this.parts.get(id)?.parent;
  if(parent) {
   parent.updateWorldMatrix(true,false);
   const origin=parent.getWorldPosition(new THREE.Vector3());
   offset.copy(parent.worldToLocal(offset.add(origin)).sub(parent.worldToLocal(origin)));
  }
  return offset;
 }
 fitAspect(aspect:number) {
  if(!Number.isFinite(aspect) || aspect<=0)return;
  const scale=Math.max(this.fittedHeight,this.fittedWidth/aspect);
  this.camera.left=-scale*aspect/2;this.camera.right=scale*aspect/2;
  this.camera.top=scale/2;this.camera.bottom=-scale/2;
  this.camera.updateProjectionMatrix();
 }
 layout(aspect:number) {
  const targets=new Map<string,ExplodedOffset>();
  const global=this.bounds.get(EXPLODED_CENTER);
  if(!global)return targets;
  const globalCenter=center(global);
  const extents=[...this.bounds.values()];
  const parked=[global], seats=new Map<string,THREE.Vector3>();
  const front=new THREE.Vector3(0,0,1),rear=new THREE.Vector3(0,0,-1);
  const rails=[
   {axis:front,ids:['part_impeller','part_wear_ring','part_casing_cover','part_suction_inlet']},
   {axis:rear,ids:['part_mechanical_seal','part_shaft','part_bearing','part_bearing_housing','part_shaft_coupling']},
   {axis:new THREE.Vector3(0,1,0),ids:['part_discharge_outlet']},
   {axis:new THREE.Vector3(0,-1,0),ids:['part_mounting_foot']},
  ];
  for(const {axis,ids} of rails){
   const dx=axis.dot(this.right),dy=axis.dot(this.up),factor=Math.hypot(dx,dy);
   const vector={x:dx/factor,y:dy/factor};
   let edge=projectedRange(global,vector)[1];
   for(const id of ids){
    const r=this.bounds.get(id);if(!r)continue;
    const margin=id==='part_impeller'?ROTOR_CLEARANCE:PICK_GAP;
    let distance=Math.max(0,(edge+margin-projectedRange(r,vector)[0])/factor);
    let box=translated(r,dx*distance,dy*distance);
    while(parked.some(other=>overlaps(box,other,margin-1e-5))){
     distance+=.002;box=translated(r,dx*distance,dy*distance);
    }
    edge=projectedRange(box,vector)[1];
    parked.push(box);extents.push(box);
    seats.set(id,axis.clone().multiplyScalar(distance));
   }
  }
  explodedSteps.forEach((step,groupIndex)=>{
   const groupPhase=explodedPhases.findIndex(p=>p.groupIndex===groupIndex&&p.kind==='group');
   const sharedOffset=seats.get(step.anchor);
   if(!sharedOffset)return;
   for(const id of step.ids){
    const end=seats.get(id);if(!end)continue;
    const memberPhase=explodedPhases.findIndex(p=>p.id===id);
    if(!step.split || memberPhase<0){
     targets.set(id,{group:this.displacement(id,end),groupPhase});
    }else{
     const translation=this.displacement(id,sharedOffset);
     const member=this.displacement(id,end.clone().sub(sharedOffset));
     const r=this.bounds.get(id)!;
     // Include the cluster’s temporary common offset in the fitted camera frame.
     extents.push(translated(r,sharedOffset.dot(this.right),sharedOffset.dot(this.up)));
     targets.set(id,{group:translation,groupPhase,member,memberPhase});
    }
   }
  });
  const extent=union(extents);
  const w=2*Math.max(extent.r-globalCenter.x,globalCenter.x-extent.l)+.072;
  const h=2*Math.max(extent.t-globalCenter.y,globalCenter.y-extent.b)+.072;
  this.fittedWidth=w;this.fittedHeight=h;
  this.target.copy(this.right).multiplyScalar(globalCenter.x).addScaledVector(this.up,globalCenter.y);
  this.fitAspect(aspect);this.resetAngle();
  return targets;
 }
}
