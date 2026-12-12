import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const url='http://127.0.0.1:4205/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4205','--strictPort'],{stdio:'ignore'});
let browser;
try {
 for(let i=0;i<60;i++){try{if((await fetch(url)).ok) break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 await mkdir('evidence',{recursive:true});
 for(const [name, viewport,reducedMotion] of [['desktop',{width:1320,height:860},'no-preference'],['mobile-reduced',{width:390,height:844},'reduce']]){
  const page=await browser.newPage({viewport,reducedMotion,hasTouch:name!=='desktop',isMobile:name!=='desktop'});
  const files=[];page.on('response',r=>{if(r.ok())files.push(new URL(r.url()).pathname);});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/viewer.ts',async route=>{
   const response=await route.fetch();
   await route.fulfill({response,body:(await response.text())+'\nconst oldSet=ModelViewer.prototype.setState; ModelViewer.prototype.setState=function(...args){window.__observedPump=this; return oldSet.apply(this,args);};'});
  });
  await page.goto(url);await page.locator('[data-viewer="ready"]').waitFor();await page.waitForTimeout(150);
  assert.ok(files.includes('/models/centrifugal-pump-v3.glb'));
  assert.ok(files.includes('/models/pump-contract-v3.json'));
  assert.ok(!files.includes('/models/centrifugal-pump-v1.glb'));
  const snapshot=()=>page.evaluate(()=>{
   const v=window.__observedPump;
   const pose=Object.fromEntries([...v.parts].map(([id,p])=>[id,{q:p.pivot.quaternion.toArray(),s:p.pivot.scale.toArray(),p:p.pivot.position.toArray()}]));
   return {pose,angle:v.rotationAngle,flow:v.flow.visuals.visible, internal:v.flow.visuals.children[0].visible, markers:v.flow.visuals.children[0].children[0].count, time:v.flowTime};
  });
  const casing='part_volute_casing', rotors=['part_impeller','part_shaft','part_shaft_coupling'];
  const start=await snapshot();assert.equal(start.flow,false);
  await page.locator('canvas').screenshot({path:'evidence/'+name+'-off.png'});
  await page.getByRole('button',{name:'Run',exact:true}).click();await page.waitForFunction(()=>window.__observedPump.flow.visuals.visible && window.__observedPump.rotationAngle>.12);
  const running=await snapshot();assert.equal(running.flow,true);assert.equal(running.internal,false);assert.ok(running.angle>.12);
  for(const name of rotors){assert.notDeepEqual(running.pose[name].q,start.pose[name].q);assert.deepEqual(running.pose[name].q,running.pose[rotors[0]].q);assert.deepEqual(running.pose[name].p,start.pose[name].p);}
  assert.deepEqual(running.pose[casing],start.pose[casing]);
  assert.deepEqual(running.pose.part_bearing,start.pose.part_bearing);
  await page.locator('canvas').screenshot({path:'evidence/'+name+'-run.png'});
  await page.getByRole('button',{name:'View',exact:true}).click();
  await page.getByRole('button',{name:'Show inside',exact:true}).click();await page.waitForFunction(()=>window.__observedPump.flow.visuals.children[0].visible);
  const inside=await snapshot();assert.equal(inside.internal,true);assert.ok(inside.time>running.time);assert.ok(inside.markers>100);assert.deepEqual(inside.pose.part_impeller.s,[1,1,1]);
  await page.getByRole('button',{name:'View',exact:true}).click();
  await page.locator('canvas').screenshot({path:'evidence/'+name+'-inside.png'});
  await page.getByRole('button',{name:'Pause',exact:true}).click();await page.waitForFunction(()=>!window.__observedPump.flow.visuals.visible);
  const paused=await snapshot();assert.equal(paused.flow,false);
  await page.waitForTimeout(300);assert.deepEqual(await snapshot(),paused);
  await page.locator('canvas').screenshot({path:'evidence/'+name+'-paused.png'});
  await page.getByRole('button',{name:'Run',exact:true}).click();await page.waitForTimeout(125);
  await page.getByRole('button',{name:'View',exact:true}).click();
  await page.getByRole('button',{name:'Exploded view',exact:true}).click();await page.waitForFunction(()=>!window.__observedPump.flow.visuals.visible);
  assert.equal((await snapshot()).flow,false);assert.equal(await page.getByRole('button',{name:'Run',exact:true}).isDisabled(),true);
  assert.equal(errors.length,0);
  console.log(name+': rotor quaternions match, housing/bearing stationary, inside-only flow, no water/rotation while paused, explosion stops pumping.');
  await page.close();
 }
}finally{await browser?.close();server.kill();}
