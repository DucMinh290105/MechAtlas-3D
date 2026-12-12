import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { ModelContract, Part } from './catalog';

import { buildFlow } from './flow';
import { ROTOR_RATE } from './wetPath';
import { makePumpStand } from './pumpStand';
import { ExplodedView, type ExplodedOffset } from './explodedView';
import { phaseProgress, supportsGuidedExploded } from './explodedSteps';

const PUMP_ROTOR_IDS = new Set(['part_impeller','part_shaft','part_shaft_coupling']);
const CASING = 'part_volute_casing';
const ghostIds = new Set([CASING, 'part_casing_cover', 'part_suction_inlet', 'part_discharge_outlet']);
const amber = new THREE.Color('#c45506');
const selectedMaterial = (material: THREE.Material, selected: boolean, ghost: boolean) => {
 if (!(material instanceof THREE.MeshStandardMaterial)) return;
 const base = material.userData.mechOriginal as {emissive:THREE.Color; intensity:number; opacity:number; transparent:boolean; depthWrite:boolean; side:THREE.Side} | undefined;
 if (!base) return;
 material.emissive.copy(selected ? amber : base.emissive);
 material.emissiveIntensity = selected ? (ghost ? .15 : .43) : base.intensity;
 material.transparent = ghost || base.transparent;
 material.opacity = ghost ? (selected ? .27 : .16) : base.opacity;
 material.depthWrite = ghost ? false : base.depthWrite;
 material.side = ghost ? THREE.DoubleSide : base.side;
 material.needsUpdate = true;
};

// Axes are the pump's local axes, with +Z pointing toward the suction port.
function addWitnessMark(part:THREE.Object3D,radius:number,start:number,end:number) {
 const geometry=new THREE.CylinderGeometry(radius,radius,end-start,12,1,true,-.30,.60);
 // Geometry is generated along +Y; orient it to the shaft's +Z.
 geometry.rotateX(Math.PI/2);
 const mark=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:0xeeb34c,roughness:.52,metalness:.26}));
 mark.name='Rotation witness mark';
 mark.position.z=(start+end)/2;
 part.add(mark);
}

export type SceneState = { selected: string | null; ghost: boolean; running: boolean; explode: number; assemblyStep: number | null; explodedAmount?: number | null };
export const isAssembled = (state:SceneState) => state.explode <= .001 && state.assemblyStep === null && state.explodedAmount == null;
type PartRuntime = { def:Part; pivot:THREE.Object3D; position:THREE.Vector3; quaternion:THREE.Quaternion; visiblyAttachedTo?:string; materials:THREE.Material[] };
type ViewerEvents = { onSelect: (partId:string) => void };

const defaults: ModelContract = {cameraPosition:[.79,.45,1.05],cameraTarget:[0,.02,-.09],rotationAxis:[0,0,1],flowPath:[]};

function disposeObject(object:THREE.Object3D) {
 const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>();
 object.traverse(item=>{
  if (!(item instanceof THREE.Mesh)) return;
  geometries.add(item.geometry);
  for(const material of Array.isArray(item.material)?item.material:[item.material]){
   materials.add(material);
   for (const property of Object.values(material)) if (property instanceof THREE.Texture) textures.add(property);
  }
 });
 geometries.forEach(g=>g.dispose());
 textures.forEach(t=>t.dispose());
 materials.forEach(m=>m.dispose());
}

export class ModelViewer {
 private renderer: THREE.WebGLRenderer;
 private scene = new THREE.Scene();
 private camera = new THREE.PerspectiveCamera(33,1,.01,30);
 private orbit: OrbitControls;
 private observer: ResizeObserver;
 private events: ViewerEvents;
 private surface: HTMLDivElement;
 private contract = defaults;
 private parts = new Map<string,PartRuntime>();
 private model?: THREE.Group;
 private explodedView?:ExplodedView;
 private explodedOrbit?:OrbitControls;
 private explodeTargets=new Map<string,ExplodedOffset>();
 private stand?:THREE.Group;
 private resizedWidth=0;
 private resizedHeight=0;
 private flow?: ReturnType<typeof buildFlow>;
 private rotationAxis = new THREE.Vector3(0,0,1);
 private rotationAngle = 0;
 private partOffset = new THREE.Vector3();
 private attachedOffset = new THREE.Vector3();
 private flowTime = 0;
 private isLibraryPump = false;
 private previousTime = 0;
 private animationId = 0;
 private disposed = false;
 private state:SceneState = {selected:null,ghost:false,running:false,explode:0,assemblyStep:null};
 private raycaster = new THREE.Raycaster();
 private pointer = new THREE.Vector2();
 private contacts = new Set<number>();
 private touchOrigin?: {id:number; x:number;y:number};
 private dirty = true;
 private readonly prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 private documentVisible = !document.hidden;

 constructor(surface:HTMLDivElement, events:ViewerEvents) {
  this.surface = surface;
  this.events = events;
  this.renderer = new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
  this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,1.75));
  this.renderer.outputColorSpace = THREE.SRGBColorSpace;
  this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  this.renderer.toneMappingExposure = 1.1;
  this.renderer.setClearColor(0xf6f5f1,0);
  const canvas = this.renderer.domElement;
  canvas.className = 'model-canvas';
  canvas.setAttribute('aria-hidden','true');
  this.surface.prepend(canvas);
  this.orbit = new OrbitControls(this.camera,canvas);
  this.orbit.enablePan = false;
  this.orbit.enableDamping = !this.prefersReduced;
  this.orbit.dampingFactor = .12;
  this.orbit.minDistance = .42;
  this.orbit.maxDistance = 3.1;
  this.orbit.maxPolarAngle = Math.PI * .83;
  this.orbit.addEventListener('change',this.invalidate);

  const hemi = new THREE.HemisphereLight(0xf1f6ff,0x9f846c,2.35);
  const light = new THREE.DirectionalLight(0xfff1df,3.3); light.position.set(2.7,4,3);
  const fill = new THREE.DirectionalLight(0xbad6ff,2.2); fill.position.set(-3,1.7,-2);
  this.scene.add(hemi,light,fill);
  this.observer = new ResizeObserver(this.resize);
  this.observer.observe(surface);
  this.resize();
  this.resetCamera();
  canvas.addEventListener('pointerdown',this.onPointerDown);
  canvas.addEventListener('pointermove',this.onPointerMove);
  canvas.addEventListener('pointerup',this.onPointerUp);
  canvas.addEventListener('pointercancel',this.onPointerCancel);
  document.addEventListener('visibilitychange',this.visibility);
  this.animationId = requestAnimationFrame(this.frame);
 }

 private visibility = () => {
  this.documentVisible = !document.hidden;
  this.previousTime = 0;
  this.invalidate();
 };
 private invalidate = () => {this.dirty = true};
 private resize = () => {
  const bounds = this.surface.getBoundingClientRect();
  const width=Math.round(bounds.width), height=Math.round(bounds.height);
  if (!width || !height || (width===this.resizedWidth&&height===this.resizedHeight)) return;
  this.resizedWidth=width;this.resizedHeight=height;
  this.camera.aspect = width/height;
  this.camera.updateProjectionMatrix();
  this.renderer.setSize(width,height,false);
  // Keep the current orbit and the part targets through viewport changes.
  this.explodedView?.fitAspect(this.camera.aspect);
  this.invalidate();
 };

 resetCamera() {
  this.flowTime=0; this.rotationAngle=0;
  const target = new THREE.Vector3(...this.contract.cameraTarget);
  const position = new THREE.Vector3(...this.contract.cameraPosition);
  if(this.camera.aspect > 1.1){target.y+=.035; position.y+=.035;}
  position.sub(target).multiplyScalar(Math.max(this.stand ? 1.05 : .97, 1.04 / Math.max(.6,this.camera.aspect))).add(target);
  this.camera.position.copy(position);
  this.orbit.target.copy(target);
  this.orbit.update();
  this.invalidate();
 }

 async load(url:string, parts:Part[], contract:ModelContract) {
  const result = await new GLTFLoader().loadAsync(url);
  if (this.disposed) {disposeObject(result.scene);return}
  const root = result.scene;
  const expected = parts.map(part=>[part,root.getObjectByName(part.id)] as const);
  const missing = expected.filter(([,pivot])=>!pivot).map(([part])=>part.id);
  if (missing.length) {disposeObject(root);throw new Error(`Missing part IDs in model: ${missing.join(', ')}.`);}
  for (const [part,pivot] of expected) {
   if (!pivot) continue;
   this.parts.set(part.id,{def:part,pivot,position:pivot.position.clone(),quaternion:pivot.quaternion.clone(),materials:[]});
  }
  this.isLibraryPump = this.parts.has('part_impeller') && this.parts.has('part_shaft') && this.parts.has(CASING);
  const wetV2 = this.isLibraryPump && /^\/models\/centrifugal-pump-v[23]\.glb$/.test(url);
  if(this.isLibraryPump) {
   // The v1 export sweeps its blades forward relative to this CCW volute.
   // Reflect the impeller about its local XZ plane so the blades trail the rotor.
   if(!wetV2) this.parts.get('part_impeller')!.pivot.scale.y *= -1;
   addWitnessMark(this.parts.get('part_shaft')!.pivot,.01635,-.172,-.137);
   const coupling=this.parts.get('part_shaft_coupling');
   if(coupling) addWitnessMark(coupling.pivot,.04235,-.448,-.426);
  }
  // Split materials by logical part so highlighting cannot leak to like-colored neighbors.
  const original = new Set<THREE.Material>();
  const sharedClones = new Map<string,Map<THREE.Material,THREE.Material>>();
  root.traverse(node=>{
   if (!(node instanceof THREE.Mesh)) return;
   const id = this.partFromObject(node);
   if (!id) return;
   if (!sharedClones.has(id)) sharedClones.set(id,new Map());
   const cache = sharedClones.get(id)!;
   const adapter=node.name.toLowerCase().includes('adapter_shroud');
   const clone = (base:THREE.Material)=>{
    const found = !adapter ? cache.get(base) : undefined;
    if(found) return found;
    original.add(base);
    const material = base.clone();
    if (material instanceof THREE.MeshStandardMaterial)
     material.userData.mechOriginal = {emissive:material.emissive.clone(),intensity:material.emissiveIntensity,opacity:material.opacity,transparent:material.transparent,depthWrite:material.depthWrite,side:material.side};
    if(adapter) {
     material.userData.adapterShroud=true;
     this.parts.get(id)?.materials.push(material);
    }else cache.set(base,material);
    return material;
   };
   node.material = Array.isArray(node.material) ? node.material.map(clone) : clone(node.material);
  });
  for(const [id,part] of this.parts) {
   part.materials.push(...(sharedClones.get(id)?.values() ?? []));
   if (part.def.parentId && part.pivot.parent !== this.parts.get(part.def.parentId)?.pivot)
    part.visiblyAttachedTo = part.def.parentId;
  }
  const inUse = new Set<THREE.Material>();
  root.traverse(node=>{if(node instanceof THREE.Mesh) for(const material of Array.isArray(node.material)?node.material:[node.material]) inUse.add(material)});
  original.forEach(m=>{if(!inUse.has(m)) m.dispose()});
  this.contract = contract;
  this.rotationAxis.set(...contract.rotationAxis).normalize();
  this.model = root;
  this.scene.add(root);
  const foot=this.parts.get('part_mounting_foot')?.pivot;
  if(wetV2&&foot){this.stand=makePumpStand(foot);if(this.stand)this.scene.add(this.stand);}
  if(supportsGuidedExploded(url,[...this.parts.keys()])){
   this.explodedView=new ExplodedView(new Map([...this.parts].map(([id,part])=>[id,part.pivot])));
   const controls=new OrbitControls(this.explodedView.camera,this.renderer.domElement);
   controls.enabled=this.state.explodedAmount!=null;
   controls.enablePan=false;
   controls.enableDamping=!this.prefersReduced;
   controls.dampingFactor=.12;
   controls.minZoom=.7;controls.maxZoom=2.5;
   controls.maxPolarAngle=Math.PI*.88;
   controls.addEventListener('change',this.invalidate);
   this.explodedOrbit=controls;
   if(this.state.explodedAmount!=null)this.reflowExploded();
  }
  this.flow = buildFlow(contract.flowPath,this.isLibraryPump,wetV2);
  if(this.flow) this.scene.add(this.flow.visuals);
  this.syncMaterialState();
  this.resetCamera();
 }

 private reflowExploded() {
  const step=this.state.explodedAmount;
  if(step==null || !this.explodedView)return;
  this.explodeTargets=this.explodedView.layout(this.camera.aspect);
  this.resetExplodedAngle();
 }

 resetExplodedAngle() {
  if(!this.explodedView||!this.explodedOrbit)return;
  // Stop any remaining momentum so the default inspection angle is reproducible.
  const damping=this.explodedOrbit.enableDamping;
  this.explodedOrbit.enableDamping=false;
  this.explodedOrbit.update();
  this.explodedView.resetAngle();
  this.explodedOrbit.target.copy(this.explodedView.target);
  this.explodedOrbit.update();
  this.explodedOrbit.enableDamping=damping;
  this.invalidate();
 }

 setState(state:SceneState) {
  const modeChanged=(state.explodedAmount==null)!==(this.state.explodedAmount==null);
  const materialChange = modeChanged || state.selected !== this.state.selected || state.ghost !== this.state.ghost;
  this.state = state;
  if(modeChanged){
   this.orbit.enabled=state.explodedAmount==null;
   if(this.explodedOrbit)this.explodedOrbit.enabled=state.explodedAmount!=null;
   if(state.explodedAmount!=null)this.reflowExploded();
   else this.explodeTargets.clear();
  }
  if(materialChange) this.syncMaterialState();
  this.invalidate();
 }

 private syncMaterialState() {
  for (const [id,part] of this.parts)
   for (const material of part.materials) selectedMaterial(material,id===this.state.selected,this.state.ghost && this.state.explodedAmount==null && (ghostIds.has(id)||material.userData.adapterShroud===true));
 }

 private partFromObject(node:THREE.Object3D) {
  for(let object:THREE.Object3D|null=node;object;object=object.parent) if(this.parts.has(object.name)) return object.name;
  return null;
 }
 private onPointerDown = (event:PointerEvent) => {
  this.contacts.add(event.pointerId);
  if(this.contacts.size === 1 && event.button === 0) this.touchOrigin = {id:event.pointerId,x:event.clientX,y:event.clientY};
  else this.touchOrigin = undefined;
 };
 private onPointerMove = (event:PointerEvent) => {
  const origin = this.touchOrigin;
  if(origin && origin.id===event.pointerId && Math.hypot(event.clientX-origin.x,event.clientY-origin.y)>7) this.touchOrigin=undefined;
 };
 private onPointerCancel = (event:PointerEvent) => {
  this.contacts.delete(event.pointerId);
  this.touchOrigin = undefined;
 };
 private onPointerUp = (event:PointerEvent) => {
  const origin = this.touchOrigin;
  this.contacts.delete(event.pointerId);
  this.touchOrigin = undefined;
  if (!this.model || !origin || origin.id !== event.pointerId || Math.hypot(event.clientX-origin.x,event.clientY-origin.y) > 7) return;
  const bounds = this.renderer.domElement.getBoundingClientRect();
  const guided=this.state.explodedAmount!=null && this.explodedView;
  const camera=guided ? guided.camera : this.camera;
  const offsets=guided ? [[0,0],[3,0],[-3,0],[0,3],[0,-3],[4,4],[-4,4],[4,-4],[-4,-4]] : [[0,0]];
  let ghostHit:string|null=null;
  for(const [x,y] of offsets){
   this.pointer.set((event.clientX+x-bounds.left)/bounds.width*2-1,1-(event.clientY+y-bounds.top)/bounds.height*2);
   this.raycaster.setFromCamera(this.pointer,camera);
   for (const hit of this.raycaster.intersectObject(this.model,true)) {
    const id=this.partFromObject(hit.object);
    if(!id)continue;
    if(this.state.ghost && !guided && (ghostIds.has(id)||hit.object.name.toLowerCase().includes('adapter_shroud'))){ghostHit ??= id;continue}
    this.events.onSelect(id);return;
   }
  }
  if(ghostHit)this.events.onSelect(ghostHit);
 };

 private frame = (time:number) => {
  if(this.disposed) return;
  this.animationId = requestAnimationFrame(this.frame);
  const span = this.previousTime ? Math.min((time-this.previousTime)/1000,.15) : 0;
  this.previousTime = time;
  if(!this.documentVisible) return;
  if(this.state.explodedAmount!=null && this.explodedOrbit)this.explodedOrbit.update(span);
  else this.orbit.update(span);
  const pumping=this.state.running && isAssembled(this.state);
  if(pumping && this.model){
   // Explicit Run must still move the rotor with reduced motion; keep it slow and readable.
   const motionTime=span*(this.prefersReduced ? .28 : 1);
   this.rotationAngle=(this.rotationAngle+ROTOR_RATE*motionTime)%(2*Math.PI);
   this.flowTime += motionTime;
   this.dirty = true;
  }
  const guided=this.state.explodedAmount!=null && this.explodedView;
  if(!this.dirty) return;
  const state = this.state;
  const fractionFor = (part:PartRuntime) => part.def.detachable ? (state.assemblyStep === null ? state.explode : (part.def.assemblyOrder ?? 0) <= state.assemblyStep ? 0 : 1) : 0;
  const partOffset = this.partOffset;
  for(const part of this.parts.values()){
   const attachedTo = part.visiblyAttachedTo ? this.parts.get(part.visiblyAttachedTo) : undefined;
   if(guided){
    const to=this.explodeTargets.get(part.def.id);
    partOffset.set(0,0,0);
    if(to) {
     const amount=state.explodedAmount!;
     partOffset.addScaledVector(to.group,phaseProgress(amount,to.groupPhase));
     if(to.member && to.memberPhase!==undefined)
      partOffset.addScaledVector(to.member,phaseProgress(amount,to.memberPhase));
    }
   }else{
    partOffset.fromArray(part.def.explode).multiplyScalar(fractionFor(part));
    if(attachedTo && !part.def.detachable) partOffset.addScaledVector(this.attachedOffset.fromArray(attachedTo.def.explode),fractionFor(attachedTo));
   }
   part.pivot.position.copy(part.position).add(partOffset);
   part.pivot.quaternion.copy(part.quaternion);
   if(this.isLibraryPump ? PUMP_ROTOR_IDS.has(part.def.id) : part.def.rotates) part.pivot.rotateOnAxis(this.rotationAxis,this.rotationAngle);
  }
  if(this.stand)this.stand.visible=isAssembled(state);
  if(this.flow){
   this.flow.visuals.visible = pumping;
   if(this.flow.visuals.visible) this.flow.update(this.flowTime,this.rotationAngle,state.ghost);
  }
  this.renderer.render(this.scene,guided ? guided.camera : this.camera);
  this.dirty = false;
 };

 destroy() {
  if(this.disposed) return;
  this.disposed = true;
  document.removeEventListener('visibilitychange',this.visibility);
  this.observer.disconnect();
  cancelAnimationFrame(this.animationId);
  this.orbit.dispose();
  this.explodedOrbit?.removeEventListener('change',this.invalidate);
  this.explodedOrbit?.dispose();
  disposeObject(this.scene);
  this.renderer.dispose();
  this.renderer.forceContextLoss();
  this.renderer.domElement.remove();
 }
}
