import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const host='http://127.0.0.1:4217/';
const dev=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4217','--strictPort'],{stdio:'ignore'});
const views=[['desktop',1360,850,false,'no-preference'],['mobile',390,844,true,'reduce']];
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
  const run=p.getByRole('button',{name:'Run',exact:true}), view=p.getByRole('button',{name:'View',exact:true});
  const slider=p.getByRole('slider',{name:'Explode parts'});
  await run.click(); await p.waitForFunction(()=>window.__viewer.flowTime>.05);
  await view.click();await p.getByRole('button',{name:'Show inside',exact:true}).click();
  assert.equal(await viewer.getAttribute('data-xray'),'true');
  await p.getByRole('button',{name:'Exploded view',exact:true}).click();
  const snapshot=()=>p.evaluate(()=>Object.fromEntries([...window.__viewer.parts].map(([id,a])=>[id,a.pivot.position.clone().sub(a.position).toArray()])));
  const set=async amount=>{
   await slider.fill(String(amount));
   await p.waitForFunction(a=>window.__viewer.state.explodedAmount===a&&!window.__viewer.dirty,amount);
  };
  const count=state=>Object.values(state).filter(v=>Math.hypot(...v)>.000001).length;
  await p.waitForFunction(()=>window.__viewer.state.explodedAmount===0&&!window.__viewer.dirty);
  assert.equal(count(await snapshot()),0);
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
  assert.deepEqual(half.part_suction_inlet,half.part_discharge_outlet,'cluster moves as a unit');
  await set(100);const first=await snapshot();assert.equal(count(first),2);
  const length=v=>Math.hypot(...v);
  assert.ok(Math.abs(length(half.part_suction_inlet)-length(first.part_suction_inlet)/2)<1e-8);
  await set(150);const second=await snapshot();assert.equal(count(second),2);
  assert.deepEqual(second.part_suction_inlet,first.part_suction_inlet,'suction inlet holds its place as cluster anchor');
  assert.notDeepEqual(second.part_discharge_outlet,first.part_discharge_outlet);
  await set(200);const completePair=await snapshot();
  assert.ok(second.part_discharge_outlet.every((f,i)=>Math.abs(f-(first.part_discharge_outlet[i]+completePair.part_discharge_outlet[i])/2)<1e-8));
  for(const [amount,n] of [[200,2],[400,4],[600,6],[800,8],[1100,11]]){
   await set(amount);const pos=await snapshot();
   assert.equal(count(pos),n);
   assert.deepEqual(pos.part_volute_casing,[0,0,0]);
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
  await set(1050);assert.notDeepEqual(await readCameraAngle(),defaultAngle);
  await set(1100);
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
  assert.equal(count(await snapshot()),0);assert.equal(await viewer.getAttribute('data-xray'),'true');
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
  console.log(label+': cluster first, individual second, central volute fixed, reverse exact; drag to orbit and reset; 12 parts disjoint and selectable; reassemble restores Run and X-ray.');
  await p.close();
 }
}finally{await browser?.close();dev.kill();}
