"""Blender headless: sample actual display paths against the exported GLB triangles.
Unsigned nearest distance checks finite-radius clearance, not CFD or a watertightness proof."""
import bpy, json, math, sys
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from collections import defaultdict

root=Path(__file__).resolve().parents[1]
samples=json.loads(Path(sys.argv[sys.argv.index('--')+1]).read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root/'public/models/centrifugal-pump-v5.glb'))
ids=tuple(o.name.removeprefix('part_') for o in bpy.data.objects if o.name.startswith('part_') and o.type=='EMPTY')
assert len(ids)==12, ids
trees=[]
for name in ids:
    obj=bpy.data.objects['part_'+name]
    for child in obj.children_recursive:
        if child.type!='MESH':continue
        vertices=[child.matrix_world@v.co for v in child.data.vertices]
        polygons=[tuple(p.vertices) for p in child.data.polygons]
        trees.append((name,BVHTree.FromPolygons(vertices,polygons)))

minimum={}
hits=defaultdict(int)
for x,y,z,angle,section in samples['results']:
    point=Vector((x,-z,y))
    c,s=math.cos(angle),math.sin(angle)
    local=Vector((x*c+y*s,-z,y*c-x*s))
    for name,tree in trees:
        p=local if name=='impeller' else point
        result=tree.find_nearest(p,.025)
        if result[0] is None:continue
        d=result[3]
        key=(section,name)
        if d<minimum.get(key,(1e3,))[0]:minimum[key]=(d,x,y,z,angle)
        if d<samples['radius']:hits[key]+=1
print(f"Checked {len(samples['results']):,} tracer centres against {len(trees)} submeshes; sphere radius {samples['radius']*1000:.3f} mm")
for key,v in sorted(minimum.items(),key=lambda kv:kv[1][0])[:15]:
    print(f"{'/'.join(key)}: {1000*v[0]:.3f} mm; station {tuple(round(1000*n,2) for n in v[1:4])}, intrusions={hits[key]}")
if any(hits.values()):
    print("FAIL",dict((str(k),v) for k,v in hits.items() if v))
    sys.exit(2)
print("PASS: no sampled tracer sphere intersects audited wetted surfaces.")
