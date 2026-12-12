"""Validate the shipped catalog/GLB pairing before touching Vercel."""
from collections import Counter
from pathlib import Path
import csv
import json
import math
import struct

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
catalog = json.loads((PUBLIC / "data/catalog.json").read_text())
assert len({m["id"] for m in catalog["machines"]}) == len(catalog["machines"]), "duplicate machines"
for machine in (m for m in catalog["machines"] if m["status"] == "active"):
    parts = [p for p in catalog["parts"] if p["machineId"] == machine["id"]]
    by_id = {p["id"]:p for p in parts}
    assert len(by_id) == len(parts) == 12, "MVP vocabulary count or duplicate part"
    assert all(p["id"].startswith("part_") and p["group"] and p["description"] for p in parts)
    assert all(not p["detachable"] and p["parentId"] in by_id and by_id[p["parentId"]]["detachable"]
               and "assemblyOrder" not in p for p in parts if p.get("parentId"))
    ordered = sorted(p["assemblyOrder"] for p in parts if p["detachable"])
    assert ordered == list(range(1,len(ordered)+1)), "assembly orders must be contiguous"
    raw = (PUBLIC / machine["modelUrl"].lstrip("/")).read_bytes()
    assert len(raw) < 2_500_000, "GLB exceeds payload budget"
    magic, ver, size, chunk_size, chunk_type = struct.unpack("<4sIII4s",raw[:20])
    assert (magic,ver,size,chunk_type)==(b"glTF",2,len(raw),b"JSON")
    gltf = json.loads(raw[20:20+chunk_size])
    names = Counter(n.get("name") for n in gltf["nodes"])
    assert all(names[pid]==1 for pid in by_id), f"GLB absent/duplicate ids: {[p for p in by_id if names[p]!=1]}"
    allnodes = {n.get("name"):n for n in gltf["nodes"]}
    for pid in by_id:
        assert "mesh" in allnodes[pid] or allnodes[pid].get("children"), f"part with no geometry: {pid}"
    count=0
    for mesh in gltf["meshes"]:
        for prim in mesh["primitives"]:
            if prim.get("mode",4)==4:
                acc_index=prim["indices"] if "indices" in prim else prim["attributes"]["POSITION"]
                count+=gltf["accessors"][acc_index]["count"]//3
    assert 0 < count <= 50_000, f"triangle budget: {count}"
    contract=json.loads((PUBLIC / machine["contractUrl"].lstrip("/")).read_text())
    flow=contract["flowPath"]
    assert len(flow)>=8 and all(len(p)==3 and all(math.isfinite(x) for x in p) for p in flow)
    assert flow[0][2]>0 and flow[-1][1]>0, "check suction+Z and discharge+Y"
    for key in ("cameraPosition","cameraTarget"):
        assert len(contract[key])==3 and all(math.isfinite(x) for x in contract[key])
    with (ROOT/"cms/parts.csv").open() as f:
        csv_parts=[r for r in csv.DictReader(f) if r["machine_id"]==machine["id"]]
    assert {r["id"] for r in csv_parts}==set(by_id) and len(csv_parts)==len(by_id)
    assert all(by_id[r["id"]]["description"] == r["description"] for r in csv_parts)
    print(f'{machine["id"]}: {len(parts)} parts, {count:,} triangles, {len(raw):,} bytes, {len(flow)} flow waypoints.')
