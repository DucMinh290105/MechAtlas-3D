import * as THREE from 'three';
import {EXPLODED_CENTER, explodedSteps, explodedPhases} from './explodedSteps';

type Rect={l:number;r:number;b:number;t:number};
type XY={x:number;y:number};
export type ExplodedOffset={group:THREE.Vector3;groupPhase:number;member?:THREE.Vector3;memberPhase?:number};

const center=(r:Rect):XY=>({x:(r.l+r.r)/2,y:(r.b+r.t)/2});
const translated=(r:Rect,x:number,y:number):Rect=>({l:r.l+x,r:r.r+x,b:r.b+y,t:r.t+y});
const centered=(r:Rect)=>{const c=center(r);return translated(r,-c.x,-c.y);};
const union=(r:Rect[]):Rect=>({l:Math.min(...r.map(b=>b.l)),r:Math.max(...r.map(b=>b.r)),b:Math.min(...r.map(b=>b.b)),t:Math.max(...r.map(b=>b.t))});
const overlaps=(a:Rect,b:Rect,gap:number)=>a.l<b.r+gap&&a.r+gap>b.l&&a.b<b.t+gap&&a.t+gap>b.b;

function pushOut(shape:Rect,origin:XY,degrees:number,occupied:Rect[],gap:number):XY {
 const a=degrees*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a);
 // All boxes are finite and bounded. Grow the sector radius until the shape clears
 // every previously packed cluster; this preserves radial placement instead of a grid.
 for(let d=.05;;d+=.012) {
  const x=origin.x+dx*d,y=origin.y+dy*d;
  if(occupied.every(box=>!overlaps(translated(shape,x,y),box,gap)))return {x,y};
 }
}

export class ExplodedView {
 readonly camera=new THREE.OrthographicCamera(-1,1,1,-1,.01,50);
 readonly target=new THREE.Vector3();
 private readonly front=new THREE.Vector3(.63,.40,1.05).normalize();
 private readonly right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),this.front).normalize();
 private readonly up=new THREE.Vector3().crossVectors(this.front,this.right).normalize();
 private readonly bounds=new Map<string,Rect>();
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
 private displacement(id:string,x:number,y:number) {
  const offset=this.right.clone().multiplyScalar(x).addScaledVector(this.up,y);
  const parent=this.parts.get(id)?.parent;
  if(parent) {
   parent.updateWorldMatrix(true,false);
   const origin=parent.getWorldPosition(new THREE.Vector3());
   offset.copy(parent.worldToLocal(offset.add(origin)).sub(parent.worldToLocal(origin)));
  }
  return offset;
 }
 layout(aspect:number) {
  const targets=new Map<string,ExplodedOffset>();
  const global=this.bounds.get(EXPLODED_CENTER);
  if(!global)return targets;
  const globalCenter=center(global);
  const occupied=[union([...this.bounds.values()])];
  explodedSteps.forEach((step,groupIndex)=>{
   const anchor=this.bounds.get(step.anchor);
   if(!anchor)return;
   const ac=center(anchor);
   const members=step.ids.filter(id=>this.bounds.has(id));
   // In its own cluster, the anchor remains at (0,0). Calculate seats for the others.
   const localRects=[centered(anchor)], localCenters=new Map<string,XY>([[step.anchor,{x:0,y:0}]]);
   let branchIndex=0;
   for(const id of members){
    if(id===step.anchor)continue;
    const rect=centered(this.bounds.get(id)!);
    const end=pushOut(rect,{x:0,y:0},step.branches[branchIndex++]??0,localRects,.033);
    localRects.push(translated(rect,end.x,end.y));localCenters.set(id,end);
   }
   // Reserve both footprints: the intact cluster after being pulled out, and the
   // spread of the individual pieces at the end. Both stay clear of adjacent groups.
   const intact=members.map(id=>translated(this.bounds.get(id)!,-ac.x,-ac.y));
   const groupBox=union([...localRects,...intact]);
   const spot=pushOut(groupBox,globalCenter,aspect<.91?step.portraitDirection:step.direction,occupied,.052);
   occupied.push(translated(groupBox,spot.x,spot.y));
   const groupPhase=explodedPhases.findIndex(p=>p.groupIndex===groupIndex&&p.kind==='group');
   for(const id of members){
    const group=this.displacement(id,spot.x-ac.x,spot.y-ac.y);
    const memberPhase=explodedPhases.findIndex(p=>p.id===id);
    if(memberPhase<0){targets.set(id,{group,groupPhase});continue;}
    const pc=center(this.bounds.get(id)!),name=localCenters.get(id)!;
    targets.set(id,{group,groupPhase,memberPhase,
     member:this.displacement(id,name.x-(pc.x-ac.x),name.y-(pc.y-ac.y))});
   }
  });
  // A symmetric frame keeps the casing at screen centre through the entire scrub.
  const extent=union(occupied);
  const w=2*Math.max(extent.r-globalCenter.x,globalCenter.x-extent.l)+.13;
  const h=2*Math.max(extent.t-globalCenter.y,globalCenter.y-extent.b)+.13;
  const scale=Math.max(h,w/aspect);
  this.target.copy(this.right).multiplyScalar(globalCenter.x).addScaledVector(this.up,globalCenter.y);
  this.camera.left=-scale*aspect/2;this.camera.right=scale*aspect/2;
  this.camera.top=scale/2;this.camera.bottom=-scale/2;
  this.resetAngle();
  return targets;
 }
}
