import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
 proxy:process.env.HTTPS_PROXY?{server:process.env.HTTPS_PROXY}:undefined,
 args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
 const p=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1120,height:760},reducedMotion:'reduce'});
 const files=[]; p.on('response',r=>{if(r.ok()&&r.url().includes('/models/'))files.push(new URL(r.url()).pathname);});
 await p.goto('https://mechatlas-3d.vercel.app/',{waitUntil:'domcontentloaded',timeout:35000});
 const stage=p.locator('[data-viewer=ready]'); await stage.waitFor({timeout:30000});
 assert.ok(files.includes('/models/centrifugal-pump-v5.glb'));
 assert.ok(files.includes('/models/pump-contract-v5.json'));
 await p.getByRole('button',{name:'Run',exact:true}).click(); assert.equal(await stage.getAttribute('data-flow'),'true');
 await p.getByRole('button',{name:'View',exact:true}).click();
 await p.getByRole('button',{name:'Show inside',exact:true}).click(); assert.equal(await stage.getAttribute('data-xray'),'true');
 await p.getByRole('button',{name:'Pause',exact:true}).click();assert.equal(await stage.getAttribute('data-flow'),'false');
 await p.getByRole('button',{name:'Parts',exact:true}).click();assert.equal(await p.locator('.parts-content li button').count(),12);
 console.log('LIVE PASS, v5 asset/menu/run/pause/12 parts; source:',await p.locator('.app').getAttribute('data-catalog-source'));
} finally { await browser.close(); }
