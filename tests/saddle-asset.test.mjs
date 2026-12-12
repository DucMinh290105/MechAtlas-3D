import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';

const json=name=>readFile(new URL('../public/models/'+name,import.meta.url),'utf8').then(JSON.parse);
const glb=async version=>{
 const file=await readFile(new URL('../public/models/centrifugal-pump-v'+version+'.glb',import.meta.url));
 assert.equal(file.toString('ascii',0,4),'glTF');
 return JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)));
};
test('removing the square posts keeps the saddle, part IDs and water contract',async()=>{
 const [v4,v5,oldAsset,newAsset]=await Promise.all([json('pump-contract-v4.json'),json('pump-contract-v5.json'),glb(4),glb(5)]);
 assert.deepEqual(v5.partIds,v4.partIds);
 assert.deepEqual(v5.rotationAxis,v4.rotationAxis);
 assert.deepEqual(v5.flowPath,v4.flowPath);
 assert.deepEqual(v5.voluteSaddle,v4.voluteSaddle);
 assert.equal(v4.partIds.length,12);
 const partIds=x=>x.nodes.map(n=>n.name).filter(n=>/^part_/.test(n)).sort();
 assert.deepEqual(partIds(newAsset),partIds(oldAsset));
 const foot=newAsset.nodes.find(n=>n.name==='part_mounting_foot');
 assert.ok(foot?.children?.length,'foot retains separately selectable mounting geometry');
 assert.ok(foot.children.some(i=>/volute_saddle/i.test(newAsset.nodes[i].name)),'saddle belongs to existing foot ID');
 assert.ok(!newAsset.nodes.some(n=>/adapter_shroud/i.test(n.name)),'previous outer shaft shroud removed');
});
