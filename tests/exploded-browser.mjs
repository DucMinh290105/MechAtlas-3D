import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const host='http://127.0.0.1:4217/';
const dev=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4217','--strictPort'],{stdio:'ignore'});
const views=[['desktop',1360,850,false,'no-preference'],['split-window',920,810,false,'no-preference'],['mobile',390,844,true,'reduce']];
let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch(host)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 await mkdir('evidence',{recursive:true});
 for(const [label,width,height,touch,reducedMotion] of views){
  const p=await browser.newPage({viewport:{width,height},reducedMotion,hasTouch:touch,isMobile:touch});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/src/viewer.ts',async route=>{
   const response=await route.fetch();const body=await response.text();
   await route.fulfill({response,body:body+`
   const original=ModelViewer.prototype.setState;
   ModelViewer.prototype.setState=function(...args){window.__viewer=this;window.__three=THREE;return original.apply(this,args)};
   `});
  });
  await p.goto(host);
  const viewer=p.locator('[data-viewer=ready]');await viewer.waitFor();
  const bench=()=>p.evaluate(()=>{
   const v=window.__viewer,T=window.__three;const foot=v.parts.get('part_mounting_foot').pivot;
   const board=v.stand.getObjectByName('Bench surface');
   const a=new T.Box3().setFromObject(foot),b=new T.Box3().setFromObject(board);
   return {visible:v.stand.visible,clearance:a.min.y-b.max.y,contained:a.min.x>b.min.x&&a.max.x<b.max.x&&a.min.z>b.min.z&&a.max.z<b.max.z};
  });
  const beforeBench=await bench();assert.ok(beforeBench.visible&&beforeBench.contained);
  assert.ok(beforeBench.clearance>=0&&beforeBench.clearance<.001);
  const support=await p.evaluate(()=>{
   const v=window.__viewer,found={saddle:0,shroud:0};
   v.parts.get('part_mounting_foot').pivot.traverse(n=>{if(n.isMesh&&n.name.toLowerCase().includes('volute_saddle'))found.saddle++;});
   v.model.traverse(n=>{if(n.isMesh&&n.name.toLowerCase().includes('adapter_shroud'))found.shroud++;});
   return found;
  });
  assert.ok(support.saddle>0,'volute saddle installed on the mounting foot');
  assert.equal(support.shroud,0,'previous external shroud removed');
  if(label==='split-window')await p.locator('canvas').screenshot({path:'evidence/split-assembled.png'});
  const run=p.getByRole('button',{name:'Run',exact:true}), view=p.getByRole('button',{name:'View',exact:true});
  const slider=p.getByRole('slider',{name:'Explode parts'});
  await run.click(); await p.waitForFunction(()=>window.__viewer.flowTime>.05);
  await view.click();await p.getByRole('button',{name:'Show inside',exact:true}).click();
  assert.equal(await viewer.getAttribute('data-xray'),'true');
  await p.waitForFunction(()=>window.__viewer.state.ghost&&!window.__viewer.dirty);
  if(label==='split-window')await p.locator('canvas').screenshot({path:'evidence/split-inside.png'});
  await p.getByRole('button',{name:'Exploded view',exact:true}).click();
  const snapshot=()=>p.evaluate(()=>Object.fromEntries([...window.__viewer.parts].map(([id,a])=>[id,a.pivot.position.clone().sub(a.position).toArray()])));
  const set=async amount=>{
   await slider.fill(String(amount));
   await p.waitForFunction(a=>window.__viewer.state.explodedAmount===a&&!window.__viewer.dirty,amount);
  };
  const count=state=>Object.values(state).filter(v=>Math.hypot(...v)>.000001).length;
  await p.waitForFunction(()=>window.__viewer.state.explodedAmount===0&&!window.__viewer.dirty);
  assert.equal(count(await snapshot()),0);
  assert.equal((await bench()).visible,false);
  assert.equal(await viewer.getAttribute('data-flow'),'false');
  assert.equal(await viewer.getAttribute('data-xray'),'false');
  assert.equal(await run.isDisabled(),true);
  assert.equal(await p.getByRole('button',{name:'Next',exact:true}).count(),0);
  // Verify real pointer/touch input updates position, then exact fractional checkpoints.
  const bar=await slider.boundingBox();
  if(touch) await p.touchscreen.tap(bar.x+bar.width*.27,bar.y+bar.height/2);
  else {await p.mouse.move(bar.x+7,bar.y+bar.height/2);await p.mouse.down();await p.mouse.move(bar.x+bar.width*.27,bar.y+bar.height/2,{steps:8});await p.mouse.up();}
  await p.waitForFunction(()=>window.__viewer.state.explodedAmount>100);
  await set(50);const half=await snapshot();assert.equal(count(half),2);
  assert.ok(half.part_suction_inlet[2]>0 && half.part_discharge_outlet[1]>0,'ports follow their respective pipe axes');
  await set(100);const ports=await snapshot();assert.equal(count(ports),2);
  assert.ok(half.part_suction_inlet.every((n,i)=>Math.abs(n-ports.part_suction_inlet[i]/2)<1e-8));
  await set(150);const wetHalf=await snapshot();assert.equal(count(wetHalf),5);
  assert.deepEqual(wetHalf.part_impeller,wetHalf.part_wear_ring,'wet end moves together');
  assert.deepEqual(wetHalf.part_impeller,wetHalf.part_casing_cover,'whole wet end moves together');
  await set(200);const wetGroup=await snapshot();
  await set(250);const splitting=await snapshot();
  assert.deepEqual(splitting.part_impeller,wetGroup.part_impeller,'impeller is the wet-end anchor');
  assert.notDeepEqual(splitting.part_wear_ring,wetGroup.part_wear_ring);
  const layout=()=>p.evaluate(()=>{
   const v=window.__viewer;
   const wr=document.querySelector('.viewer').getBoundingClientRect(),sr=document.querySelector('#explode-progress').getBoundingClientRect();
   return {canvas:[wr.width,wr.height,wr.top+scrollY],slider:sr.top+scrollY,angle:v.explodedView.camera.quaternion.toArray()};
  });
  const baseline=await layout();
  for(const [amount,n] of [[100,2],[400,5],[600,7],[900,10],[1000,11]]){
   await set(amount);const pos=await snapshot();
   assert.equal(count(pos),n);assert.deepEqual(pos.part_volute_casing,[0,0,0]);
   const stable=await layout();
   assert.ok(stable.canvas.every((x,i)=>Math.abs(x-baseline.canvas[i])<1),JSON.stringify([baseline,stable]));
   assert.ok(Math.abs(stable.slider-baseline.slider)<1);
   assert.deepEqual(stable.angle,baseline.angle);
   for(const [id,[x,y,z]] of Object.entries(pos)){
    assert.ok(Math.abs(x)<1e-8,id);
    if(id==='part_discharge_outlet'||id==='part_mounting_foot')assert.ok(Math.abs(z)<1e-8,id);
    else assert.ok(Math.abs(y)<1e-8,id);
   }
  }
  const finalPositions=await snapshot();
  const readCameraAngle=()=>p.evaluate(()=>window.__viewer.explodedView.camera.quaternion.toArray());
  const defaultAngle=await readCameraAngle();
  await p.locator('canvas').scrollIntoViewIfNeeded();
  const stageBox=await p.locator('canvas').boundingBox();
  const cx=Math.round(stageBox.x+stageBox.width*.5),cy=Math.round(stageBox.y+stageBox.height*.5);
  if(touch) {
   const cdp=await p.context().newCDPSession(p);
   const event=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
   await event('touchStart',[{x:cx,y:cy}]);
   for(let i=1;i<=8;i++)await event('touchMove',[{x:cx+9*i,y:cy+2*i}]);
   await event('touchEnd',[]);await cdp.detach();
  }else{
   await p.mouse.move(cx,cy);await p.mouse.down();await p.mouse.move(cx+72,cy+16,{steps:8});await p.mouse.up();
  }
  await p.waitForFunction(q=>{
   const active=window.__viewer.explodedView.camera.quaternion.toArray();
   return 1-Math.abs(active.reduce((sum,value,i)=>sum+value*q[i],0))>.001;
  },defaultAngle);
  assert.deepEqual(await snapshot(),finalPositions);
  // Moving the slider while orbited must keep the user's current orbit.
  await p.waitForTimeout(350);
  await set(950);assert.notDeepEqual(await readCameraAngle(),defaultAngle);
  await set(1000);
  await view.click();await p.getByRole('button',{name:'Reset angle',exact:true}).click();
  await p.waitForFunction(q=>{
   const active=window.__viewer.explodedView.camera.quaternion.toArray();
   return 1-Math.abs(active.reduce((sum,value,i)=>sum+value*q[i],0))<1e-9;
  },defaultAngle);
  await p.locator('canvas').screenshot({path:'evidence/'+label+'-exploded-final.png'});
  const hitPoints=await p.evaluate(()=>{
   const v=window.__viewer,T=window.__three,camera=v.explodedView.camera,bounds=v.renderer.domElement.getBoundingClientRect();
   const rects=[];
   v.model.updateMatrixWorld(true);
   for(const [id,part] of v.parts){
    const result={id,minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
    part.pivot.traverse(o=>{if(!(o instanceof T.Mesh))return;
     const b=o.geometry.boundingBox; for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z]){
      const q=new T.Vector3(x,y,z).applyMatrix4(o.matrixWorld).project(camera);
      result.minX=Math.min(result.minX,q.x);result.maxX=Math.max(result.maxX,q.x);
      result.minY=Math.min(result.minY,q.y);result.maxY=Math.max(result.maxY,q.y);
     }
    });
    rects.push(result);
   }
   const overlaps=rects.flatMap((a,i)=>rects.slice(i+1).filter(b=>a.minX<b.maxX&&a.maxX>b.minX&&a.minY<b.maxY&&a.maxY>b.minY).map(b=>[a.id,b.id]));
   const points=rects.map(a=>{
    const ray=new T.Raycaster();
    for(const size of [5,11,21]) for(let j=1;j<size;j++)for(let k=1;k<size;k++){
     const projectedX=a.minX+(a.maxX-a.minX)*j/size,projectedY=a.minY+(a.maxY-a.minY)*k/size;
     const px=Math.round(bounds.left+(projectedX+1)*bounds.width/2);
     const py=Math.round(bounds.top+(1-projectedY)*bounds.height/2);
     const x=(px-bounds.left)*2/bounds.width-1,y=1-(py-bounds.top)*2/bounds.height;
     ray.setFromCamera(new T.Vector2(x,y),camera);
     const hits=ray.intersectObject(v.model,true);
     if(hits.length&&v.partFromObject(hits[0].object)===a.id)
      return {id:a.id,u:(x+1)/2,v:(1-y)/2};
    }
    return {id:a.id,missing:true};
   });
   return {points,overlaps,offscreen:rects.filter(a=>[a.minX,a.minY,a.maxX,a.maxY].some(n=>Math.abs(n)>=1))};
  });
  assert.deepEqual(hitPoints.overlaps,[]);assert.deepEqual(hitPoints.offscreen,[]);
  for(const {missing,u,v,id} of hitPoints.points){
   assert.equal(!!missing,false,id);
   await p.locator('canvas').scrollIntoViewIfNeeded();
   const b=await p.locator('canvas').boundingBox(), x=b.x+b.width*u,y=b.y+b.height*v;
   if(touch)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
   await p.waitForFunction(id=>window.__viewer.state.selected===id,id,{timeout:5000}).catch(async reason=>{
    throw new Error('Canvas selection did not select '+id+' at '+x+','+y,{cause:reason});
   });
  }
  await set(50);assert.deepEqual(await snapshot(),half);
  await slider.press('Home');
  await p.waitForFunction(()=>window.__viewer.state.explodedAmount===0&&!window.__viewer.dirty);
  assert.equal(count(await snapshot()),0);
  await p.getByRole('button',{name:'Reassemble',exact:true}).click();
  await p.waitForFunction(()=>window.__viewer.state.explodedAmount==null&&!window.__viewer.dirty);
  assert.equal(count(await snapshot()),0);assert.equal((await bench()).visible,true);assert.equal(await viewer.getAttribute('data-xray'),'true');
  const angle=await p.evaluate(()=>window.__viewer.rotationAngle);
  await run.click();await p.waitForFunction(a=>window.__viewer.rotationAngle!==a,angle);
  assert.equal(await viewer.getAttribute('data-flow'),'true');
  const sameRotor=await p.evaluate(()=>{
   const v=window.__viewer, ids=['part_impeller','part_shaft','part_shaft_coupling'];
   return ids.slice(1).every(id=>v.parts.get(id).pivot.quaternion.equals(v.parts.get(ids[0]).pivot.quaternion));
  });
  assert.equal(sameRotor,true);
  await p.getByRole('button',{name:'Pause',exact:true}).click();
  assert.equal(await viewer.getAttribute('data-flow'),'false');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  console.log(label+': axial front/rear, branch and foot exceptions, anchored clusters and reverse exact; drag to orbit and reset; 12 parts disjoint and selectable; reassemble restores Run and X-ray.');
  await p.close();
 }
}finally{await browser?.close();dev.kill();}
