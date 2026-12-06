// usage: node tools/roads.mjs <demo.js[,demo2.js]> <code> <outDir>   (먼저 tools/roads-cache/<code>.json 에 Overpass 결과를 받아 둔다)
// 큰길(motorway·trunk·primary)을 Overpass(OSM)에서 받아 플랜 범위 도로선과 이동 구간 경로(가장 가까운 큰길 → 큰길 따라 → 도착)를 만든다.
// 받기 예: curl -A "plan-map-builder/1.0" --data-urlencode "data@q.txt" https://overpass-api.de/api/interpreter -o roads-cache/1208.json
//   q.txt: [out:json][timeout:300];way["highway"~"^(motorway|trunk|primary|motorway_link|trunk_link|primary_link)$"](s,w,n,e);out body;>;out skel qt;
import fs from "fs"; import path from "path"; import vm from "vm";
const [demoFile, code, outDir] = process.argv.slice(2);
const ctx = { window: {} }; vm.createContext(ctx);
for (const f of demoFile.split(",")) vm.runInContext(fs.readFileSync(f, "utf8"), ctx);
const plan = ctx.window.DEMO_PLANS.find(d => d.plan.code === code).plan;
const T = plan.itinerary, B = T.bbox;
const m = 0.05, bb = [B.s - m, B.w - m, B.n + m, B.e + m].map(v => v.toFixed(3)).join(",");
const cache = `roads-cache/${code}.json`;
let data;
if (fs.existsSync(cache)) data = JSON.parse(fs.readFileSync(cache, "utf8"));
else {
  const q = `[out:json][timeout:300];way["highway"~"^(motorway|trunk|primary|motorway_link|trunk_link|primary_link)$"](${bb});out body;>;out skel qt;`;
  const r = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "plan-map-builder/1.0" } });
  if (!r.ok) throw new Error("overpass " + r.status + " " + (await r.text()).slice(0, 300));
  data = await r.json(); fs.writeFileSync(cache, JSON.stringify(data));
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
function simplify(pts, tol) {
  if (pts.length < 3) return pts; const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let md = 0, mi = -1; const [x1, y1] = pts[a], [x2, y2] = pts[b], dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) { const [x, y] = pts[i]; let t = L ? ((x - x1) * dx + (y - y1) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); const ex = x1 + t * dx - x, ey = y1 + t * dy - y, d = ex * ex + ey * ey; if (d > md) { md = d; mi = i; } }
    if (md > tol * tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return pts.filter((_, i) => keep[i]);
}
const r4 = p => [+p[0].toFixed(4), +p[1].toFixed(4)];
const span = Math.max(B.e - B.w, B.n - B.s), tol = span / 2500;
// 도로선 (link 제외, 클래스별)
const CLS = { motorway: "m", trunk: "t", primary: "p" };
const lines = [];
for (const w of ways) { const c = CLS[w.tags.highway]; if (!c) continue; const pts = w.nodes.map(n => nodes.get(n)).filter(Boolean); if (pts.length < 2) continue; lines.push([c, simplify(pts, tol).map(r4)]); }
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
const out = `/* 出典：© OpenStreetMap contributors (ODbL) — 큰길(고속 · 국도 · 주요지방도)과 이동 경로, 플랜 ${code} */\nwindow.TRIP_ROADS=Object.assign(window.TRIP_ROADS||{},{${JSON.stringify(code)}:${JSON.stringify({ lines, routes })}});\n`;
fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(path.join(outDir, code + ".js"), out);
console.log("lines", lines.length, "bytes", out.length);
