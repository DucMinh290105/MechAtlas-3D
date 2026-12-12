import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readCsv, validateCatalog, parseContract, loadCatalog} from '../src/catalog.ts';

const json=async name=>JSON.parse(await readFile(new URL(name,import.meta.url),'utf8'));
const manifest=await json('../public/data/catalog.json');
const model=await json('../public/models/pump-contract-v4.json');

test('valid manifest: only active records selectable, 12 educational IDs match the GLB and contract',async()=>{
 const catalog=validateCatalog(manifest);
 const active=catalog.machines.filter(m=>m.status==='active');
 assert.deepEqual(active.map(m=>m.id),['centrifugal_pump']);
 const idSet=new Set(catalog.parts.filter(p=>p.machineId===active[0].id).map(p=>p.id));
 assert.equal(idSet.size,12);
 assert.deepEqual(idSet,new Set(model.partIds));
 const buffer=await readFile(new URL('../public'+active[0].modelUrl,import.meta.url));
 assert.equal(buffer.toString('ascii',0,4),'glTF');
 const gltf=JSON.parse(buffer.toString('utf8',20,20+buffer.readUInt32LE(12)));
 for(const id of idSet)assert.equal(gltf.nodes.filter(n=>n.name===id).length,1,id);
 for(const p of catalog.parts.filter(p=>p.parentId)){
  assert.equal(p.detachable,false);
  assert.equal(p.assemblyOrder,undefined);
  assert.ok(idSet.has(p.parentId));
 }
});
test('rejects invalid entries rather than partially applying a public update',()=>{
 const cases=[
  v=>v.parts.push(v.parts[0]),
  v=>v.parts[1].parentId='part_missing',
  v=>{v.parts[1].parentId=v.parts[2].id;v.parts[2].parentId=v.parts[1].id;},
  v=>{v.parts[1].detachable=true;v.parts[1].assemblyOrder=v.parts[0].assemblyOrder;},
  v=>v.machines[0].modelUrl='https://example.test/m.glb',
 ];
 for(const mutate of cases){const v=structuredClone(manifest);mutate(v);assert.throws(()=>validateCatalog(v))}
});
test('parses quoted public CSV descriptions',()=>{
 assert.equal(readCsv('id,description\r\npart_impeller,"Spinning vanes, curved."\r\n')[0].description,'Spinning vanes, curved.');
});
test('model contract starts at axial suction and exits up after approaching center',()=>{
 const c=parseContract(model);
 const [first,last]=[c.flowPath[0],c.flowPath.at(-1)];
 assert.ok(first[2]>.2 && Math.hypot(first[0],first[1])<.034);
 assert.ok(c.flowPath.some(p=>Math.hypot(p[0],p[1])<.04 && p[2]>.04 && p[2]<.065));
 assert.ok(last[1]>.25 && Math.abs(last[2])<.02);
 assert.throws(()=>parseContract({...model,rotationAxis:[0,0,0]}));
});
test('failed remote feed falls back atomically to bundled data',async()=>{
 const original=globalThis.fetch, urls=[];
 globalThis.fetch=async url=>{
  urls.push(String(url));
  if(String(url).endsWith('/data/catalog.json'))return Response.json(manifest);
  if(String(url).includes('gid=1'))return new Response('not,csv','text/plain');
  return new Response('Forbidden',{status:403});
 };
 try{
  const endpoint='https://docs.google.com/spreadsheets/d/e/2PACX-Example/pub?output=csv&gid=';
  const c=await loadCatalog(endpoint+'1',endpoint+'2');
  assert.equal(c.parts.length,12);
  assert.equal(urls.length,3);
 }finally{globalThis.fetch=original}
});

test('shows bundled data provisionally while the two Google tabs load',async()=>{
 const original=globalThis.fetch;
 const [machines,parts]=await Promise.all(['machines','parts'].map(n=>readFile(new URL('../cms/'+n+'.csv',import.meta.url),'utf8')));
 const pending=[];
 const seen=[];
 globalThis.fetch=async url=>{
  if(String(url).endsWith('/data/catalog.json'))return Response.json(manifest);
  return new Promise(resolve=>pending.push(()=>resolve(new Response(String(url).includes('gid=1')?machines:parts))));
 };
 try{
  const endpoint='https://docs.google.com/spreadsheets/d/e/2PACX-Example/pub?output=csv&gid=';
  const final=loadCatalog(endpoint+'1',endpoint+'2',data=>seen.push(data.source));
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(seen,['bundled']);
  assert.equal(pending.length,2);
  pending.forEach(finish=>finish());
  const c=await final;
  assert.equal(c.source,'sheet');
  assert.equal(c.parts.length,12);
 }finally{globalThis.fetch=original}
});
test('stale public pump URLs resolve to the matched v4 pair without changing vocabulary',()=>{
 const old=structuredClone(manifest), row=old.machines[0];
 const names=old.parts.map(p=>p.name);
 row.modelUrl='/models/centrifugal-pump-v1.glb';
 row.contractUrl='/models/pump-contract.json';
 const catalog=validateCatalog(old);
 assert.equal(catalog.machines[0].modelUrl,'/models/centrifugal-pump-v4.glb');
 assert.equal(catalog.machines[0].contractUrl,'/models/pump-contract-v4.json');
 assert.deepEqual(catalog.parts.map(p=>p.name),names);
 row.modelUrl='/models/centrifugal-pump-v2.glb';row.contractUrl='/models/pump-contract-v2.json';
 assert.equal(validateCatalog(old).machines[0].contractUrl,'/models/pump-contract-v4.json');
 row.modelUrl='/models/centrifugal-pump-v3.glb';row.contractUrl='/models/pump-contract-v3.json';
 assert.equal(validateCatalog(old).machines[0].contractUrl,'/models/pump-contract-v4.json');
 delete row.contractUrl;
 assert.equal(validateCatalog(old).machines[0].contractUrl,'/models/pump-contract-v4.json');
 row.modelUrl='/models/custom-pump.glb';
 assert.equal(validateCatalog(old).machines[0].modelUrl,row.modelUrl);
});
