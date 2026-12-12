import * as THREE from 'three';
import {explodedSteps} from './explodedSteps';

type Rect = {l:number;r:number;b:number;t:number};
type Item = {id:string; rect:Rect};
type Placement = {item:Item;x:number;y:number};

const width=(r:Rect)=>r.r-r.l, height=(r:Rect)=>r.t-r.b;
const middle=(r:Rect)=>[(r.l+r.r)/2,(r.b+r.t)/2] as const;
const union=(rects:Rect[]):Rect=>({l:Math.min(...rects.map(r=>r.l)),r:Math.max(...rects.map(r=>r.r)),b:Math.min(...rects.map(r=>r.b)),t:Math.max(...rects.map(r=>r.t))});
const gap=.054;

// Reserve a measured slot for each item, not just for its origin; projected bounds
// cannot hide the wear ring inside the cover or the bearing inside its housing.
function grid(items:Item[],columns:number) {
 const cols=Math.min(Math.max(1,columns),items.length), rows=Math.ceil(items.length/cols);
 const widths=new Array<number>(cols).fill(0), heights=new Array<number>(rows).fill(0);
 items.forEach((v,i)=>{
  const col=i%cols,row=Math.floor(i/cols);
  widths[col]=Math.max(widths[col],width(v.rect));
  heights[row]=Math.max(heights[row],height(v.rect));
 });
 const totalW=widths.reduce((a,b)=>a+b,0)+(cols-1)*gap;
 const totalH=heights.reduce((a,b)=>a+b,0)+(rows-1)*gap;
 const placements=items.map((item,i):Placement=>{
  const col=i%cols,row=Math.floor(i/cols);
  return {item,x:-totalW/2+widths.slice(0,col).reduce((a,b)=>a+b+gap,0)+widths[col]/2,
   y:totalH/2-heights.slice(0,row).reduce((a,b)=>a+b+gap,0)-heights[row]/2};
 });
 return {placements,w:totalW,h:totalH};
}

export class ExplodedView {
 readonly camera=new THREE.OrthographicCamera(-1,1,1,-1,.01,50);
 private readonly front=new THREE.Vector3(.63,.40,1.05).normalize();
 private readonly right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),this.front).normalize();
 private readonly up=new THREE.Vector3().crossVectors(this.front,this.right).normalize();
 private readonly bounds=new Map<string,Rect>();
 private frameWidth=1;
 private frameHeight=1;
 private center=new THREE.Vector3();
 private readonly parts:Map<string,THREE.Object3D>;

 constructor(parts:Map<string,THREE.Object3D>) {
  this.parts=parts;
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
 layout(step:number,aspect:number) {
  const ids=explodedSteps.slice(0,step+1).flatMap(s=>[...s.ids]);
  const moved=ids.flatMap(id=>{const rect=this.bounds.get(id);return rect?[{id,rect}]:[];});
  const hidden=[...this.bounds.entries()].filter(([id])=>!ids.some(x=>x===id)).map(([,rect])=>rect);
  const portrait=aspect<.91;
  const packed=grid(moved,hidden.length?(portrait?3:Math.min(3,moved.length)):(portrait?3:4));
  const placements=packed.placements;
  let extentsW=packed.w,extentsH=packed.h;
  let originX=0,originY=0;
  if(hidden.length) {
   const anchor=union(hidden), [ax,ay]=middle(anchor);
   const anchorW=width(anchor),anchorH=height(anchor);
   if(portrait) {
    extentsW=Math.max(anchorW,packed.w);extentsH=anchorH+gap+packed.h;
    originX=ax;
    for(const p of placements){p.x+=ax;p.y+=ay-anchorH/2-gap-packed.h/2;}
    // Centre the full frame between the untouched assembly top and the parts below.
    originY=ay+anchorH/2-extentsH/2;
   }else{
    extentsW=anchorW+gap+packed.w;extentsH=Math.max(anchorH,packed.h);
    for(const p of placements){p.x+=ax+anchorW/2+gap+packed.w/2;p.y+=ay;}
    originX=ax-anchorW/2+extentsW/2;originY=ay;
   }
  }
  const scale=Math.max(extentsH+.11,(extentsW+.11)/aspect);
  this.frameWidth=scale*aspect;this.frameHeight=scale;
  this.center.copy(this.right).multiplyScalar(originX).addScaledVector(this.up,originY);
  this.camera.position.copy(this.center).addScaledVector(this.front,4);
  this.camera.up.copy(this.up);this.camera.lookAt(this.center);
  this.camera.left=-this.frameWidth/2;this.camera.right=this.frameWidth/2;
  this.camera.top=this.frameHeight/2;this.camera.bottom=-this.frameHeight/2;
  this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld();
  const zero=new THREE.Vector3();
  return new Map(placements.map(({item,x,y})=>{
   const [cx,cy]=middle(item.rect);
   const offset=this.right.clone().multiplyScalar(x-cx).addScaledVector(this.up,y-cy);
   const parent=this.parts.get(item.id)?.parent;
   // Convert a world displacement, not a world point, to the pivot's parent coordinates.
   if(parent) offset.copy(parent.worldToLocal(offset).sub(parent.worldToLocal(zero.set(0,0,0))));
   return [item.id,offset] as const;
  }));
 }
}
