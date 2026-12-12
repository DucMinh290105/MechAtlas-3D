import * as THREE from 'three';

/** Presentation base, not a vocabulary component or part of the pump hydraulics. */
export function makePumpStand(foot:THREE.Object3D) {
 const bounds=new THREE.Box3().setFromObject(foot);
 if(bounds.isEmpty())return;
 const size=bounds.getSize(new THREE.Vector3()),centre=bounds.getCenter(new THREE.Vector3());
 const width=size.x+.083,depth=size.z+.095,thickness=.017,top=bounds.min.y-.0006;
 const group=new THREE.Group();
 group.name='Pump display bench';
 const board=new THREE.Mesh(new THREE.BoxGeometry(width,thickness,depth),new THREE.MeshStandardMaterial({color:0xafa99c,roughness:.94,metalness:0}));
 board.name='Bench surface';
 board.position.set(centre.x,top-thickness/2,centre.z);
 group.add(board);
 // Baked soft contact shadow, without a realtime shadow-map pass during orbit/drag.
 const texture=document.createElement('canvas');texture.width=texture.height=64;
 const ctx=texture.getContext('2d');
 if(ctx){
  const fade=ctx.createRadialGradient(32,32,9,32,32,30);
  fade.addColorStop(0,'rgba(69,59,40,0.28)');fade.addColorStop(.55,'rgba(69,59,40,0.16)');fade.addColorStop(1,'rgba(69,59,40,0)');
  ctx.fillStyle=fade;ctx.fillRect(0,0,64,64);
  const map=new THREE.CanvasTexture(texture);map.colorSpace=THREE.SRGBColorSpace;
  const mat=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false});
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(width*1.22,depth*1.24),mat);
  shadow.rotation.x=-Math.PI/2;shadow.position.set(centre.x,top-thickness-.0007,centre.z+.025);
  group.add(shadow);
 }
 return group;
}
