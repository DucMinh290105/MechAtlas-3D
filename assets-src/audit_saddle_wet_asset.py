"""Independent triangle-level verification of the generated v2 casting's principal wet sections.
Run blender -b -P assets-src/audit_wet_asset.py. To produce a visual set use WET_RENDER_DIR.
These are sampled engineering checks, not CFD or a guarantee at every point in the fluid."""
import bpy,json,math,os
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from struct import unpack_from
root=Path(__file__).resolve().parents[1]; p=root/'public/models/centrifugal-pump-v4.glb'
raw=p.read_bytes(); size=unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+size]);setup=json.loads((p.parent/'pump-contract-v4.json').read_text())
assert {g['nodes'][i]['name'] for i in g['scenes'][g['scene']]['nodes']}==set(setup['partIds'])
tri=sum(g['accessors'][x['indices']]['count']//3 for m in g['meshes'] for x in m['primitives'])
assert len(setup['partIds'])==12 and tri<=50000 and len(raw)<=2500000
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(p))
trees={}
for o in bpy.context.scene.objects:
 if o.type!='MESH':continue
 mesh=o.data; mesh.calc_loop_triangles(); v=[tuple(o.matrix_world@q.co) for q in mesh.vertices];f=[tuple(q.vertices) for q in mesh.loop_triangles]
 trees[o.name]=BVHTree.FromPolygons(v,f,all_triangles=True)
def coord(x,y,z):return Vector((x,-z,y))
def clearance(points,label,lower):
 result=(1e8,'?',None)
 for k in points:
  p=coord(*k)
  for name,bvh in trees.items():
   _,_,_,d=bvh.find_nearest(p)
   if d is not None and d<result[0]:result=(d,name,k)
 print('SECTION',label,round(result[0]*1000,3),'mm to',result[1],flush=True);assert result[0]>lower,(label,result)
def orbit(r,z,n=144):
 return [(r*math.cos(2*math.pi*i/n),r*math.sin(2*math.pi*i/n),z) for i in range(n)]
clearance([(r*math.cos(a*math.pi/18),r*math.sin(a*math.pi/18),z/1000) for r in [.028,.030,.032] for z in range(45,61,2) for a in range(36)],'wet eye annulus',.0015)
clearance(sum((orbit(.149+.008*t/20,0) for t in range(21)),[]),'all collector center radii incl. bolt sectors',.012)
clearance([(0.158+0.022*math.cos(a*math.pi/24), y/1000, .022*math.sin(a*math.pi/24)) for y in range(-2,292,2) for a in range(48)],'tangent to outlet bore skin',.003)
print('OK: groups',len(setup['partIds']),'meshes',len(g['meshes']),'triangles',tri,'bytes',len(raw),flush=True)
if os.getenv('WET_RENDER_DIR'):
 out=Path(os.environ['WET_RENDER_DIR']);out.mkdir(exist_ok=True,parents=True);sc=bpy.context.scene
 cam=bpy.data.cameras.new('PumpQA');o=bpy.data.objects.new('PumpQA',cam);sc.collection.objects.link(o);sc.camera=o;o.location=(.79,-1.05,.45);o.rotation_euler=(Vector((0,.09,.02))-o.location).to_track_quat('-Z','Y').to_euler();cam.type='ORTHO';cam.ortho_scale=.81
 sc.render.engine='CYCLES';sc.cycles.samples=12;sc.cycles.use_denoising=False;sc.world=bpy.data.worlds.new('softbox');sc.world.use_nodes=True;sc.world.node_tree.nodes['Background'].inputs[0].default_value=(.72,.76,.82,1)
 for pos,e in [((.5,-.7,.9),46),((-.8,-.2,.4),18)]:
  bpy.ops.object.light_add(type='AREA',location=pos);l=bpy.context.object;l.rotation_euler=(-l.location).to_track_quat('-Z','Y').to_euler();l.data.energy=e;l.data.size=.65
 sc.render.resolution_x=500;sc.render.resolution_y=430;sc.render.resolution_percentage=100;sc.render.filepath=str(out/'saddle-v4-solid.png');bpy.ops.render.render(write_still=True)
 for o in bpy.context.scene.objects:
  if o.parent and o.parent.name in ('part_casing_cover','part_suction_inlet'):o.hide_render=True
 sc.render.filepath=str(out/'saddle-v4-open.png');bpy.ops.render.render(write_still=True)
