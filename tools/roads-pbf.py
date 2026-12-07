# 일본 전체 OSM 파일(.osm.pbf)에서 큰길(고속 m · 국도 t · 주요지방도 p)만 골라
# tools/roads-japan.mjs build 가 읽는 원본 형식(tools/roads-src/<이름>.json.gz = {way id: [종류, [[경도, 위도], …]]})으로 쓴다.
#   pip install osmium   (가상환경 권장)
#   python tools/roads-pbf.py tools/roads-src/pbf/japan-261206.osm.pbf
#   node tools/roads-japan.mjs build
# 두 번 읽는다: ① 큰길 way와 그 노드 id ② 그 노드 좌표만 (일본 전체 노드를 메모리에 다 올리지 않으려고)
import gzip, json, sys, osmium
CLS = {"motorway": "m", "trunk": "t", "primary": "p"}
# 이동 경로(tools/roads.mjs)를 찾을 때 고속도로 출입로가 있어야 이어지므로 연결로(link)도 따로 쓴다 (칸 파일에는 넣지 않는다)
LINK = {"motorway_link": "ml", "trunk_link": "tl", "primary_link": "pl"}
src = sys.argv[1]
ways, need = {}, set()
for w in osmium.FileProcessor(src, osmium.osm.WAY).with_filter(osmium.filter.KeyFilter("highway")):
    c = CLS.get(w.tags.get("highway")) or LINK.get(w.tags.get("highway"))
    if not c: continue
    ids = [n.ref for n in w.nodes]
    ways[w.id] = (c, ids); need.update(ids)
print("ways", len(ways), "nodes", len(need), flush=True)
loc = {}
for n in osmium.FileProcessor(src, osmium.osm.NODE).with_filter(osmium.filter.IdFilter(need)):
    loc[n.id] = (round(n.location.lon, 7), round(n.location.lat, 7))
import os
out, links = {}, {}
for wid, (c, ids) in ways.items():
    pts = [loc[i] for i in ids if i in loc]
    if len(pts) >= 2: (links if len(c) == 2 else out)[wid] = [c, pts]
os.makedirs("tools/roads-src/links", exist_ok=True)
for dst, d in (("tools/roads-src/japan-pbf.json.gz", out), ("tools/roads-src/links/japan-links.json.gz", links)):
    with gzip.open(dst, "wt", encoding="utf-8") as f: json.dump(d, f, separators=(",", ":"))
    print("written", dst, len(d), "ways")
