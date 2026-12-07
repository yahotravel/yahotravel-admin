// 플랜 이동 경로만 만든다. usage: node tools/roads.mjs <demo.js[,demo2.js]> <code> <outDir>   (저장소 맨 위에서 실행)
// 큰길 자료: roads-cache/<code>.json(Overpass 결과)이 있으면 그것, 없으면 일본 전체 원본(tools/roads-src, python tools/roads-pbf.py), 둘 다 없으면 Overpass에서 받는다
// 큰길(motorway·trunk·primary)을 Overpass(OSM)에서 받아 플랜 범위 도로선과 이동 구간 경로(가장 가까운 큰길 → 큰길 따라 → 도착)를 만든다.
// 받기 예: curl -A "plan-map-builder/1.0" --data-urlencode "data@q.txt" https://overpass-api.de/api/interpreter -o roads-cache/1208.json
//   q.txt: [out:json][timeout:300];way["highway"~"^(motorway|trunk|primary|motorway_link|trunk_link|primary_link)$"](s,w,n,e);out body;>;out skel qt;
import fs from "fs"; import path from "path"; import vm from "vm"; import zlib from "zlib";
const PBF_MAIN = "tools/roads-src/japan-pbf.json.gz", PBF_LINKS = "tools/roads-src/links/japan-links.json.gz";   // python tools/roads-pbf.py 결과 (Overpass 대신)
import { joinLines, simplify } from "./road-join.mjs";
const [demoFile, code, outDir] = process.argv.slice(2);
const ctx = { window: {} }; vm.createContext(ctx);
for (const f of demoFile.split(",")) vm.runInContext(fs.readFileSync(f, "utf8"), ctx);
const plan = ctx.window.DEMO_PLANS.find(d => d.plan.code === code).plan;
const T = plan.itinerary, B = T.bbox;
const m = 0.05, bb = [B.s - m, B.w - m, B.n + m, B.e + m].map(v => v.toFixed(3)).join(",");
const cache = `roads-cache/${code}.json`;
let data;
if (fs.existsSync(cache)) data = JSON.parse(fs.readFileSync(cache, "utf8"));
else if (fs.existsSync(PBF_MAIN)) data = fromPbf();   // 일본 전체 원본(tools/roads-pbf.py)에서 플랜 범위만
else {
  const q = `[out:json][timeout:300];way["highway"~"^(motorway|trunk|primary|motorway_link|trunk_link|primary_link)$"](${bb});out body;>;out skel qt;`;
  const r = await fetch(process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter",   // 본 서버가 바쁘면 OVERPASS_URL로 미러 지정
    { method: "POST", body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "plan-map-builder/1.0" } });
  if (!r.ok) throw new Error("overpass " + r.status + " " + (await r.text()).slice(0, 300));
  data = await r.json(); fs.writeFileSync(cache, JSON.stringify(data));
}
// 일본 전체 원본(큰길 + 연결로)을 Overpass 결과와 같은 모양({elements: 노드 · 길})으로 바꾼다. 같은 좌표 = 같은 노드(교차점)
function fromPbf() {
  const [s, w, n, e] = bb.split(",").map(Number), HW = { m: "motorway", t: "trunk", p: "primary", ml: "motorway_link", tl: "trunk_link", pl: "primary_link" };
  const nodeId = new Map(), elements = [];
  const idOf = pt => { const k = pt[0] + "," + pt[1]; let id = nodeId.get(k); if (!id) { id = nodeId.size + 1; nodeId.set(k, id); elements.push({ type: "node", id, lon: pt[0], lat: pt[1] }); } return id; };
  for (const f of [PBF_MAIN, PBF_LINKS]) {
    if (!fs.existsSync(f)) continue;
    for (const [wid, [c, pts]] of Object.entries(JSON.parse(zlib.gunzipSync(fs.readFileSync(f)))))
      if (pts.some(([x, y]) => x >= w && x <= e && y >= s && y <= n)) elements.push({ type: "way", id: +wid, tags: { highway: HW[c] }, nodes: pts.map(idOf) });
  }
  return { elements };
}
const nodes = new Map(); const ways = [];
for (const e of data.elements) { if (e.type === "node") nodes.set(e.id, [e.lon, e.lat]); else if (e.type === "way") ways.push(e); }
console.log("ways", ways.length, "nodes", nodes.size);
const R = 6371, rad = Math.PI / 180;
const dist = (a, b) => { const x = (b[0] - a[0]) * rad * Math.cos((a[1] + b[1]) / 2 * rad), y = (b[1] - a[1]) * rad; return Math.sqrt(x * x + y * y) * R; };
// 그래프 (양방향, 큰 길일수록 싸게)
const W = { motorway: 0.55, trunk: 0.75, primary: 1, motorway_link: 0.8, trunk_link: 0.9, primary_link: 1.1 };
const adj = new Map(); const add = (a, b, w) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push([b, w]); };
for (const w of ways) { const f = W[w.tags.highway] || 1; for (let i = 1; i < w.nodes.length; i++) { const a = w.nodes[i - 1], b = w.nodes[i]; if (!nodes.has(a) || !nodes.has(b)) continue; const d = dist(nodes.get(a), nodes.get(b)) * f; add(a, b, d); add(b, a, d); } }
// 가장 큰 연결 덩어리만
const comp = new Map(); let best = -1, bestN = 0, cid = 0;
for (const s of adj.keys()) { if (comp.has(s)) continue; const st = [s]; comp.set(s, cid); let n = 0; while (st.length) { const u = st.pop(); n++; for (const [v] of adj.get(u)) if (!comp.has(v)) { comp.set(v, cid); st.push(v); } } if (n > bestN) { bestN = n; best = cid; } cid++; }
const main = [...adj.keys()].filter(k => comp.get(k) === best);
console.log("main component", main.length);
const nearest = p => { let bn = null, bd = 1e9; for (const k of main) { const d = dist(p, nodes.get(k)); if (d < bd) { bd = d; bn = k; } } return [bn, bd]; };
function dijkstra(s, t) {
  const D = new Map([[s, 0]]), P = new Map(), done = new Set(); const h = [[0, s]];
  const push = x => { h.push(x); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
  const pop = () => { const top = h[0], last = h.pop(); if (h.length) { h[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return top; };
  while (h.length) { const [d, u] = pop(); if (done.has(u)) continue; done.add(u); if (u === t) break; for (const [v, w] of adj.get(u)) { const nd = d + w; if (nd < (D.get(v) ?? 1e18)) { D.set(v, nd); P.set(v, u); push([nd, v]); } } }
  if (!done.has(t)) return null; const out = [t]; let u = t; while (P.has(u)) { u = P.get(u); out.push(u); } return out.reverse();
}
// simplify는 tools/road-join.mjs (roads-wide.mjs와 같이 쓴다)
const r4 = p => [+p[0].toFixed(4), +p[1].toFixed(4)];
const span = Math.max(B.e - B.w, B.n - B.s), tol = span / 2500;
// 도로선 (link 제외, 클래스별)
const CLS = { motorway: "m", trunk: "t", primary: "p" };
const lines = [];
const raw = [];
for (const w of ways) { const c = CLS[w.tags.highway]; if (!c) continue; const pts = w.nodes.map(n => nodes.get(n)).filter(Boolean); if (pts.length < 2) continue; raw.push([c, pts]); }
// 교차로마다 끊긴 길을 먼저 이어 붙인 뒤 단순화 · 반올림 (조각 수만 개 → 수천 개, 파일도 작아진다)
for (const [c, pts] of joinLines(raw)) lines.push([c, simplify(pts, tol).map(r4)]);
// 이동 구간
const pl = T.places, routes = {};
for (const it of T.items.filter(i => i.kind === "move")) {
  const seq = [it.from, it.via, it.to].filter(Boolean); const key = seq.join(">"); if (routes[key]) continue;
  let pts = [];
  for (let i = 1; i < seq.length; i++) {
    const a = [pl[seq[i - 1]].lon, pl[seq[i - 1]].lat], b = [pl[seq[i]].lon, pl[seq[i]].lat];
    const direct = dist(a, b); const [na, da] = nearest(a), [nb, db] = nearest(b);
    let seg = null;
    if (direct > 2 && da + db < direct) { const r = dijkstra(na, nb); if (r) seg = [a, ...r.map(n => nodes.get(n)), b]; }
    seg = seg || [a, b];
    pts = pts.concat(i > 1 ? seg.slice(1) : seg);
  }
  routes[key] = simplify(pts, tol / 2).map(r4);
  console.log(key, routes[key].length, "pts");
}
// 도로선은 전국 도로 칸(data/roads/tiles)을 쓴다. 칸이 없을 때를 대비해 플랜 파일에도 도로선을 넣으려면 WITH_LINES=1
const keepLines = process.env.WITH_LINES === "1";   // 전국 도로 칸이 있으니 기본은 이동 경로만
const out = `/* 出典：© OpenStreetMap contributors (ODbL) — 플랜 ${code} ${keepLines ? "큰길과 " : ""}이동 경로(큰길 따라) */
window.TRIP_ROADS=Object.assign(window.TRIP_ROADS||{},{${JSON.stringify(code)}:${JSON.stringify({ lines: keepLines ? lines : [], routes })}});
`;
fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(path.join(outDir, code + ".js"), out);
console.log("lines", lines.length, "bytes", out.length);
