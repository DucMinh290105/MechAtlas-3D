"""Reproduce the English lesson catalog and import-ready Google Sheets tabs."""
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MACHINE = "centrifugal_pump"
machines = [
    dict(id=MACHINE, name="Centrifugal Pump", modelUrl="/models/centrifugal-pump-v1.glb",
         status="active", contractUrl="/models/pump-contract.json"),
    dict(id="gate_valve", name="Gate Valve", modelUrl="", status="draft", contractUrl=""),
]
# Offsets are pedagogical exploded poses, in glTF coordinates (meters).
rows = [
    ("volute_casing","Volute Casing","The spiral housing collects fluid leaving the impeller and guides it toward the discharge outlet.","Flow path", "", 4, (0,0,0.37),False),
    ("suction_inlet","Suction Inlet","The axial opening guides incoming fluid toward the center of the impeller.","Flow path", "casing_cover", None, (0,0,0),False),
    ("discharge_outlet","Discharge Outlet","The outlet directs pressurized fluid from the casing into the discharge pipe.","Flow path", "volute_casing", None, (0,0,0),False),
    ("impeller","Impeller","The rotating wheel transfers energy to the fluid and drives it outward.","Rotating assembly", "", 3, (0.16,0.16,0.22),True),
    ("shaft","Shaft","The shaft transmits rotation from the drive coupling to the impeller.","Rotating assembly", "", 1, (0,0,-0.19),True),
    ("mechanical_seal","Mechanical Seal","The seal limits leakage where the rotating shaft passes through the pump casing.","Sealing", "", 2, (-0.24,0.06,0.10),False),
    ("casing_cover","Casing Cover","The removable front cover closes the hydraulic chamber and supports the suction inlet.","Housing", "", 5, (-0.36,-0.06,0.08),False),
    ("wear_ring","Wear Ring","The replaceable ring maintains a small clearance near the impeller inlet to limit internal recirculation.","Sealing", "", 6, (0.32,0.05,0.46),False),
    ("bearing","Bearing","The bearing supports the shaft and helps maintain alignment as it rotates.","Drive support", "", 7, (0.25,0.20,-0.29),False),
    ("bearing_housing","Bearing Housing","The housing locates and protects the bearings that support the shaft.","Drive support", "", 8, (-0.17,0,-0.39),False),
    ("shaft_coupling","Shaft Coupling","The coupling transmits torque from the motor to the pump shaft.","Rotating assembly", "", 9, (0,0,-0.53),True),
    ("mounting_foot","Mounting Foot","The foot supports and secures the assembly to its mounting surface.","Housing","bearing_housing",None,(0,0,0),False),
]
def pid(s):
    return "part_" + s
parts = [dict(machineId=MACHINE,id=pid(k),name=n,description=d,group=g,detachable=o is not None,
              **({"parentId":pid(p)} if p else {}), **({"assemblyOrder":o} if o is not None else {}),
              explode=e,rotates=r) for k,n,d,g,p,o,e,r in rows]
with (ROOT/"public/data/catalog.json").open("w") as f:
    json.dump({"machines":machines,"parts":parts},f,indent=2)
    f.write("\n")
with (ROOT/"cms/machines.csv").open("w",newline="") as f:
    w=csv.writer(f); w.writerow("id name model_url status contract_url".split())
    w.writerows((m["id"],m["name"],m["modelUrl"],m["status"],m["contractUrl"]) for m in machines)
with (ROOT/"cms/parts.csv").open("w",newline="") as f:
    w=csv.writer(f)
    w.writerow("machine_id id name description group detachable parent_id assembly_order explode_x explode_y explode_z rotates".split())
    w.writerows((p["machineId"],p["id"],p["name"],p["description"],p["group"],
                 str(p["detachable"]).lower(),p.get("parentId",""),p.get("assemblyOrder",""),
                 *p["explode"],str(p["rotates"]).lower()) for p in parts)
