import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const address='http://127.0.0.1:4175';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4175','--strictPort'],{stdio:'ignore'});
let browser;
try{
 for(let i=0;i<50;i++){
  try{if((await fetch(address)).ok)break}catch{}
  await new Promise(r=>setTimeout(r,100));
 }
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??(existsSync(chromium.executablePath()) ? chromium.executablePath() : undefined),args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 await mkdir('test-results',{recursive:true});
 for(const options of [
  {label:'desktop', viewport:{width:1350,height:860}},
  {label:'mobile',viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2},
 ]){
  const {label,...pageOptions}=options;
  const page=await browser.newPage(pageOptions);
  const errors=[], failures=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error') errors.push(message.text())});
  page.on('requestfailed',request=>failures.push(request.url()));
  await page.goto(address);
  const select=page.getByLabel('3D Model',{exact:true});
  await select.waitFor();
  assert.deepEqual(await select.locator('option').allTextContents(),['Centrifugal Pump']);
  const stage=page.locator('[data-viewer]');
  await page.locator('[data-viewer="ready"]').waitFor({timeout:15000});
  const press = locator => label==='mobile' ? locator.tap() : locator.click();
  const view = page.getByRole('button',{name:'View',exact:true});
  const inside = page.getByRole('button',{name:'Show inside',exact:true});
  await press(view);
  const toggleBox = await inside.boundingBox();
  assert.ok(toggleBox && toggleBox.height>=44 && toggleBox.y>=0 && toggleBox.x+toggleBox.width<=pageOptions.viewport.width);
  assert.equal(await inside.getAttribute('aria-pressed'),'false');
  await press(inside);
  assert.equal(await inside.getAttribute('aria-pressed'),'true');
  assert.equal(await stage.getAttribute('data-xray'),'true');
  assert.equal(await stage.getAttribute('data-flow'),'false');
  await page.screenshot({path:`test-results/${label}-view-menu.png`});
  await press(inside);
  assert.equal(await inside.getAttribute('aria-pressed'),'false');
  assert.equal(await stage.getAttribute('data-xray'),'false');
  await press(view);
  if(label==='desktop'){
   // Pixel coordinates deliberately fixed to the agreed framing at this viewport.
   await page.mouse.click(410,410);
   await page.getByRole('heading',{name:'Casing Cover',exact:true}).waitFor();
   assert.equal(await stage.getAttribute('data-xray'),'true');
   await page.mouse.click(490,525);
   await page.getByRole('heading',{name:'Impeller',exact:true}).waitFor();
   assert.equal(await stage.getAttribute('data-xray'),'true');
   await page.mouse.move(490,525);
   await page.mouse.down();
   await page.mouse.move(570,495,{steps:5});
   await page.mouse.up();
   assert.equal(await page.getByRole('heading',{name:'Impeller',exact:true}).count(),1);
   await page.getByRole('button',{name:'View',exact:true}).click();
   await page.getByRole('button',{name:'Reset View',exact:true}).click();
  } else {
   await page.touchscreen.tap(102,385);
   await page.getByRole('heading',{name:'Casing Cover',exact:true}).waitFor();
   assert.equal(await stage.getAttribute('data-xray'),'true');
   await page.touchscreen.tap(175,415);
   await page.getByRole('heading',{name:'Impeller',exact:true}).waitFor();
   assert.equal(await stage.getAttribute('data-xray'),'true');
   await page.getByRole('button',{name:'View',exact:true}).tap();
   await page.getByRole('button',{name:'Reset View',exact:true}).tap();
  }
  await page.getByRole('button',{name:'Parts',exact:true}).click();
  assert.equal(await page.locator('.parts-content li button').count(),12);
  await page.getByRole('button',{name:'Volute Casing',exact:true}).click();
  assert.equal(await stage.getAttribute('data-xray'),'true');
  await page.getByRole('button',{name:'Show solid casing',exact:true}).click();
  assert.equal(await stage.getAttribute('data-xray'),'false');
  await page.getByRole('button',{name:'Run',exact:true}).click();
  assert.equal(await stage.getAttribute('data-flow'),'true');
  assert.equal(await stage.getAttribute('data-xray'),'true');
  await press(view);
  assert.equal(await inside.getAttribute('aria-pressed'),'true');
  await press(inside);
  assert.equal(await stage.getAttribute('data-xray'),'false');
  assert.equal(await stage.getAttribute('data-flow'),'true');
  await press(inside);
  assert.equal(await stage.getAttribute('data-xray'),'true');
  await press(view);
  await page.getByRole('button',{name:'Parts',exact:true}).click();
  await page.getByRole('button',{name:'Impeller',exact:true}).click();
  await page.getByRole('heading',{name:'Impeller',exact:true}).waitFor();
  assert.equal(await page.getByText('Illustrative flow',{exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'1×',exact:true}).count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await page.screenshot({path:`test-results/${label}.png`});
  await page.getByRole('button',{name:'View',exact:true}).click();
  await page.getByLabel('Explode',{exact:true}).fill('100');
  assert.equal(await stage.getAttribute('data-flow'),'false');
  await page.getByLabel('Explode',{exact:true}).fill('0');
  assert.equal(await stage.getAttribute('data-flow'),'true');
  await page.getByRole('button',{name:'Assembly',exact:true}).click();
  assert.equal(await stage.getAttribute('data-flow'),'false');
  const next=page.getByRole('button',{name:'Next',exact:true});
  let steps=0;
  while(await next.isVisible() && steps++<12)await next.click();
  await page.getByRole('button',{name:'Finish',exact:true}).click();
  assert.equal(await stage.getAttribute('data-flow'),'true');
  await page.getByRole('button',{name:'Reset View',exact:true}).click();
  assert.equal(await stage.getAttribute('data-flow'),'false');
  assert.equal(await stage.getAttribute('data-xray'),'false');
  assert.deepEqual(errors,[]);
  assert.deepEqual(failures,[]);
  await page.close();
  console.log(`PASS ${label}: model load, 12 parts, part panel, View/menu X-ray paused and running, direct see-through, run, flow, explode, assembly, reset, no console/page or network errors`);
 }
 const broken=await browser.newPage();
 await broken.route('**/*.glb',route=>route.abort());
 await broken.goto(address);
 await broken.getByText('3D view unavailable',{exact:true}).waitFor();
 assert.equal(await broken.getByRole('button',{name:'Run',exact:true}).isDisabled(),true);
 await broken.getByRole('button',{name:'Parts',exact:true}).click();
 await broken.getByRole('button',{name:'Shaft',exact:true}).click();
 await broken.getByRole('heading',{name:'Shaft',exact:true}).waitFor();
 console.log('PASS missing model: vocabulary still accessible, Run disabled');
}finally{await browser?.close();server.kill()}
