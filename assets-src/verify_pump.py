"""Independent GLB binary/scene structural checks. No Blender/dependencies required."""
import json
from pathlib import Path
from struct import unpack_from

folder=Path(__file__).resolve().parents[1]/'public/models'
raw=(folder/'centrifugal-pump-v1.glb').read_bytes()
assert unpack_from('<4sII',raw)==(b'glTF',2,len(raw))
size,kind=unpack_from('<I4s',raw,12)
assert kind==b'JSON'
doc=json.loads(raw[20:20+size])
setup=json.loads((folder/'pump-contract.json').read_text())
nodes=doc['nodes']
roots=[nodes[i] for i in doc['scenes'][doc.get('scene',0)]['nodes']]
assert len(roots)==len(setup['partIds'])==12
assert set(n['name'] for n in roots)==set(setup['partIds'])
seen=set()
for group in roots:
    assert group.get('children') and 'translation' not in group and 'rotation' not in group
    for i in group['children']:
        assert 'mesh' in nodes[i] and i not in seen
        seen.add(i)
triangles=sum(doc['accessors'][prim['indices']]['count']//3 for mesh in doc['meshes'] for prim in mesh['primitives'])
assert triangles<=50_000 and len(raw)<=2_500_000
assert setup['rotationAxis']==[0,0,1]
assert setup['flow'][0][2]>.26 and setup['flow'][-1][1]>.29
print(f'OK: {len(roots)} GLB group roots, {len(seen)} meshes, {triangles:,} triangles, {len(raw):,} bytes.')
