"""Generate the original MechAtlas educational pump. Run: blender -b -P assets-src/build_pump.py"""
import bpy,json,math
from pathlib import Path
from mathutils import Vector, Matrix
from math import pi, sin, cos
root=Path(__file__).resolve().parents[1]; out=root/'public/models';out.mkdir(exist_ok=True,parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
def geo(p): x,y,z=p;return Vector((x,-z,y))
parts={}; materials={}; batches={}
def material(k,rgb,mt,rough):
 m=bpy.data.materials.new(k);m.diffuse_color=(*rgb,1);m.use_nodes=True;b=m.node_tree.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=(*rgb,1);b.inputs['Metallic'].default_value=mt;b.inputs['Roughness'].default_value=rough;materials[k]=m
material('Enamel',(.07,.17,.25),.43,.34);material('Edge',(.15,.28,.37),.48,.32);material('Steel',(.46,.51,.53),.77,.29);material('Brass',(.92,.42,.047),.63,.28);material('Iron',(.17,.22,.24),.68,.34);material('Elastomer',(.028,.038,.042),.03,.54)
def group(n):
 global g
 g='part_'+n;o=bpy.data.objects.new(g,None);bpy.context.collection.objects.link(o);parts[g]=o
def add(m,V,F,smooth=False):
 vs,fs,ss=batches.setdefault((g,m),([],[],[]));base=len(vs);vs.extend([geo(p) for p in V]);fs.extend(tuple(base+i for i in f) for f in F);ss.extend([smooth]*len(F))
def grid(m,lines,closed=False,smooth=True):
 n=len(lines[0]);v=sum(lines,[]);f=[]
 for j in range(len(lines) if closed else len(lines)-1):
  for i in range(n): a=j*n+i;b=j*n+(i+1)%n;c=((j+1)%len(lines))*n+(i+1)%n;d=((j+1)%len(lines))*n+i;f.append((a,b,c,d))
 add(m,v,f,smooth)
def ring(m,c,profile,axis='z',N=48):
 x,y,z=c
 def loop(r,h):
  if axis=='z':return [(x+r*cos(i*2*pi/N),y+r*sin(i*2*pi/N),z+h) for i in range(N)]
  return [(x+r*cos(i*2*pi/N),y+h,z-r*sin(i*2*pi/N)) for i in range(N)]
 for j,(a,b) in enumerate(profile):
  c1,d=profile[(j+1)%len(profile)];grid(m,[loop(a,b),loop(c1,d)],False,abs(b-d)>1e-8 and N>8)
def tube(m,c,ri,ro,h,axis='z',n=48):
 t=min((ro-ri)*.13,h*.12,.002);ring(m,c,[(ri,0),(ro-t,0),(ro,t),(ro,h-t),(ro-t,h),(ri,h)],axis,n)
def circle(m,c,r,h,axis='z',n=36):tube(m,c,.00004,r,h,axis,n)
def bolts(c,r,n,axis='z',scale=.010):
 x,y,z=c
 for i in range(n):
  a=(i+.5)*2*pi/n;p=(x+r*cos(a),y+r*sin(a),z) if axis=='z' else (x+r*cos(a),y,z+r*sin(a))
  circle('Iron',p,scale*1.25,.002,axis,16);q=tuple(p[j]+(.002 if j==(2 if axis=='z' else 1) else 0) for j in range(3));circle('Steel',q,scale,.006,axis,6)
def chamfer_block(m,c,d,r=.004):
 x,y,z=c;w,h,l=d;lines=[]
 for dz,s in [(-l/2,r),(-l/2+r,0),(l/2-r,0),(l/2,r)]:
  a=w/2-s;b=h/2-s;k=min(r,a*.35,b*.35);lines.append([(x+i,y+j,z+dz) for i,j in [(-a+k,-b),(a-k,-b),(a,-b+k),(a,b-k),(a-k,b),(-a+k,b),(-a,b-k),(-a,-b+k)]])
 grid(m,lines,False,False);add(m,lines[0]+lines[-1],[tuple(reversed(range(8))),tuple(range(8,16))])
def sweep(m,path,r,k=8):
 path=list(map(Vector,path));lines=[]
 for i,p in enumerate(path):
  t=(path[min(i+1,len(path)-1)]-path[max(0,i-1)]).normalized();u=t.cross(Vector((0,0,1)) if abs(t.z)<.9 else Vector((1,0,0))).normalized();v=t.cross(u);lines.append([p+r*(u*cos(2*pi*j/k)+v*sin(2*pi*j/k)) for j in range(k)])
 grid(m,lines)
group('volute_casing')
# Hollow expanding collector: circular bore and swept outer scroll, opening into a tangential neck.
lines=[]
for i in range(97):
 a=2*pi*i/96; sec=.016+.018*i/96; rc=.139+sec*.66; lines.append([((rc+sec*cos(2*pi*j/16))*cos(a),(rc+sec*cos(2*pi*j/16))*sin(a),.050*sin(2*pi*j/16)) for j in range(16)])
grid('Enamel',lines);tube('Edge',(0,0,-.051),.127,.161,.012);tube('Enamel',(0,0,-.049),.032,.147,.017)
for i in range(12):
 a=2*pi*(i+.5)/12;circle('Enamel',(.156*cos(a),.156*sin(a),-.047),.014,.093,n=20)
group('discharge_outlet')
# Socket emerges tangent to the scroll on its right-hand side.
ring('Enamel',(.157,0,0),[(.026,-.006),(.037,-.006),(.042,.068),(.041,.129),(.033,.208),(.033,.289),(.026,.289)],'y')
tube('Edge',(.157,.272,0),.026,.061,.019,'y');bolts((.157,.291,0),.046,8,'y',.0055)
group('casing_cover')
ring('Enamel',(0,0,0),[(.042,.105),(.052,.105),(.058,.089),(.122,.061),(.154,.059),(.160,.054),(.159,.045),(.139,.044),(.116,.048),(.049,.076)])
tube('Edge',(0,0,.050),.145,.161,.007);bolts((0,0,.057),.153,12,scale=.008)
group('suction_inlet')
ring('Enamel',(0,0,0),[(.039,.103),(.054,.103),(.051,.121),(.048,.147),(.048,.252),(.055,.267),(.039,.267)])
tube('Edge',(0,0,.262),.039,.077,.017);bolts((0,0,.279),.061,8,scale=.0065)
group('impeller')
ring('Brass',(0,0,0),[(.015,-.018),(.108,-.021),(.124,-.018),(.126,-.013),(.119,-.009),(.040,-.004),(.023,.013),(.015,.013)])
for blade in range(8):
 v=[];f=[]
 for i in range(21):
  t=i/20;rad=.035+.087*t;a=2*pi*blade/8+.92*t**.85
  for q,h in [(-1,-.013),(1,-.013),(1,.035-.014*t),(-1,.035-.014*t)]:
   an=a+q*.0024/rad;v.append((rad*cos(an),rad*sin(an),h))
 for i in range(20):
  for j in range(4):f.append((4*i+j,4*i+(j+1)%4,4*i+4+(j+1)%4,4*i+4+j))
 f.extend([(0,3,2,1),(80,81,82,83)]);add('Brass',v,f)
tube('Brass',(0,0,-.005),.014,.033,.046)
group('shaft');ring('Steel',(0,0,0),[(.0001,-.484),(.013,-.484),(.015,-.479),(.015,-.353),(.021,-.347),(.021,-.183),(.016,-.18),(.016,.044),(.011,.05),(.0001,.05)])
group('mechanical_seal');tube('Iron',(0,0,-.127),.016,.031,.013);tube('Elastomer',(0,0,-.081),.016,.033,.012);tube('Steel',(0,0,-.072),.016,.032,.008)
sweep('Steel',[(.025*cos(i*2*pi/18),.025*sin(i*2*pi/18),-.115+.035*i/108) for i in range(109)],.0023)
group('wear_ring');tube('Brass',(0,0,.045),.034,.041,.014)
group('bearing')
for z in [-.208,-.319]:
 tube('Steel',(0,0,z),.022,.029,.024);tube('Steel',(0,0,z),.040,.047,.024)
 for j in range(12):
  a=j*2*pi/12;rr=.035;x=rr*cos(a);y=rr*sin(a);ring('Iron',(x,y,z+.012),[(max(.00005,.0068*cos(b*pi/8)),.0068*sin(b*pi/8)) for b in range(-4,5)],N=12)
group('bearing_housing')
ring('Enamel',(0,0,0),[(.046,-.35),(.060,-.35),(.071,-.329),(.071,-.31),(.064,-.296),(.064,-.219),(.074,-.204),(.074,-.189),(.061,-.176),(.046,-.176)])
bolts((0,0,-.187),.059,6,scale=.0055)
for j in range(10):
 a=j*2*pi/10;sweep('Edge',[(.065*cos(a),.065*sin(a),-.30),(.065*cos(a),.065*sin(a),-.218)],.003)
circle('Steel',(0,.066,-.258),.009,.009,'y',6)
group('shaft_coupling')
for z in [-.452,-.398]:tube('Iron',(0,0,z),.016,.042,.037)
tube('Elastomer',(0,0,-.419),.016,.037,.024)
for i in range(6):
 a=i*pi/3;circle('Iron',(.033*cos(a),.033*sin(a),-.422),.008,.028,n=12)
group('mounting_foot')
for x in [-.115,.115]:
 chamfer_block('Enamel',(x,-.206,-.125),(.067,.022,.425))
 for z in [.050,-.297]:
  chamfer_block('Edge',(x,-.214,z),(.083,.019,.074));circle('Steel',(x,-.195,z+.019),.009,.007,'y',6)
for x in [-.101,.101]:chamfer_block('Enamel',(x,-.161,-.005),(.036,.083,.074))
chamfer_block('Enamel',(0,-.161,-.26),(.201,.078,.122));chamfer_block('Enamel',(0,-.096,-.26),(.082,.091,.094))
for (name,mat),(v,f,s) in batches.items():
 mesh=bpy.data.meshes.new(name+'_'+mat);mesh.from_pydata(v,[],f);mesh.update();ob=bpy.data.objects.new(name.replace('part_','')+'__'+mat,mesh);bpy.context.collection.objects.link(ob);ob.parent=parts[name];mesh.materials.append(materials[mat])
 import bmesh
 bm=bmesh.new();bm.from_mesh(mesh);bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=.000001);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(mesh);bm.free()
 for i,poly in enumerate(mesh.polygons):poly.use_smooth=s[i] if i<len(s) else False
flow=[[0,0,.299],[0,0,.220],[0,0,.115],[0,0,.050],[.017,.011,.014],[.040,.035,.009],[.036,.081,.006],[.003,.123,.004],[-.071,.128,0],[-.137,.059,0],[-.146,-.043,0],[-.081,-.133,0],[.026,-.156,0],[.121,-.097,0],[.155,-.030,0],[.157,.062,0],[.157,.164,0],[.157,.304,0]]
camera=[.79,.45,1.05];target=[0,.02,-.09]
data=dict(camera=camera,cameraPosition=camera,target=target,cameraTarget=target,flow=flow,flowPath=flow,rotationAxis=[0,0,1],partIds=list(parts),transparentIds=['part_volute_casing','part_casing_cover','part_suction_inlet','part_discharge_outlet'],units='metres',modelId='centrifugal-pump',description='Original educational end-suction pump. Path represents the direction of transport, not computed CFD.')
(out/'pump-contract.json').write_text(json.dumps(data,indent=2))
bpy.ops.export_scene.gltf(filepath=str(out/'centrifugal-pump-v1.glb'),export_format='GLB',export_yup=True)
