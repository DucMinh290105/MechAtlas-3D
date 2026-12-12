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
  const next=p.getByRole('button',{name:'Next',exact:true}), back=p.getByRole('button',{name:'Back',exact:true});
  await run.click(); await p.waitForFunction(()=>window.__viewer.flowTime>.05);
  await view.click();await p.getByRole('button',{name:'Show inside',exact:true}).click();
  assert.equal(await viewer.getAttribute('data-xray'),'true');
  await p.getByRole('button',{name:'Exploded view',exact:true}).click();
  const snapshot=()=>p.evaluate(()=>Object.fromEntries([...window.__viewer.parts].map(([id,a])=>[id,a.pivot.position.clone().sub(a.position).toArray()])));
  const settle=()=>p.waitForFunction(()=>window.__viewer.explodeProgress===1&&!window.__viewer.dirty);
  const count=state=>Object.values(state).filter(v=>Math.hypot(...v)>.005).length;
  await settle();const first=await snapshot();
  assert.equal(count(first),2);assert.equal(await viewer.getAttribute('data-flow'),'false');
  assert.equal(await viewer.getAttribute('data-xray'),'false');
  assert.equal(await run.isDisabled(),true);assert.equal(await back.isDisabled(),true);
  for(const n of [4,6,8,12]){await next.click();await settle();assert.equal(count(await snapshot()),n);}
  assert.equal(await next.isDisabled(),true);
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
     const x=a.minX+(a.maxX-a.minX)*j/size,y=a.minY+(a.maxY-a.minY)*k/size;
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
  for(const n of [8,6,4,2]){await back.click();await settle();assert.equal(count(await snapshot()),n);}
  assert.deepEqual(await snapshot(),first);
  await p.getByRole('button',{name:'Reassemble',exact:true}).click();
  await p.waitForFunction(()=>window.__viewer.state.explodedStep==null&&!window.__viewer.dirty);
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
  console.log(label+': 2/4/6/8/12; 12 projected bounds disjoint, visible and ray-selectable; Back exact; reassemble restores Run and X-ray.');
  await p.close();
 }
}finally{await browser?.close();dev.kill();}
