// 일본 전국 큰길(고속 m · 국도 t · 주요지방도 p)을 칸(1°×1°) 파일로 만든다.
//   node tools/roads-japan.mjs fetch   — Overpass에서 지역(1°×1°)별로 받아 원본을 tools/roads-src/에 보관 (이미 받은 지역은 건너뜀, OVERPASS_URL로 미러 지정)
//   (Overpass가 바쁘면) python tools/roads-pbf.py <일본 전체 .osm.pbf> — Geofabrik 일본 파일에서 큰길만 골라 같은 원본 형식으로 쓴다
//   node tools/roads-japan.mjs build   — 원본으로 가벼운(lite) 칸 파일 data/roads/tiles/{main,detail}/<위도>_<경도>.json 과 index.json 을 만든다
// 원본(tools/roads-src/, gitignore)은 OSM 좌표 그대로(교차로마다 끊긴 길 단위) 보관하고, 사이트에는 이어 붙이고 단순화한 lite만 올린다.
//   main = 고속 · 국도 (넓게 볼 때, 여유 있을 때 전부 미리 받아 둔다) / detail = 주요지방도 (가까이 확대할 때 그 칸만)
import fs from "fs"; import path from "path"; import vm from "vm"; import zlib from "zlib";
import { joinLines, simplify } from "./road-join.mjs";
const SRC = "tools/roads-src", OUT = "data/roads/tiles";
const CHUNK = 1, TILE = 1;   // 받는 지역도 1°×1° — 공용 서버가 바쁠 때 큰 요청은 중간에 끊긴다
const LITE = { m: 0.0004, t: 0.0004, p: 0.0003 };   // 단순화 허용 오차(°) — 약 30~40m
const CLS = { motorway: "m", trunk: "t", primary: "p" };
const cmd = process.argv[2];

// 땅이 걸치는 지역만: 도도부현 외곽선으로 판단
const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(fs.readFileSync("data/japan.js", "utf8"), ctx);
const landCells = new Set();
for (const pf of Object.values(ctx.window.JAPAN_PREFS)) for (const r of pf.rings) for (const [x, y] of r) landCells.add(Math.floor(y) + "_" + Math.floor(x));
const chunks = [];
for (let s = 24; s < 46; s += CHUNK) for (let w = 122; w < 154; w += CHUNK) {
  let land = false; for (let y = s; y < s + CHUNK; y++) for (let x = w; x < w + CHUNK; x++) if (landCells.has(y + "_" + x)) land = true;
  if (land) chunks.push([s, w]);
}

async function fetchAll() {
  fs.mkdirSync(SRC, { recursive: true });
  // 지금 플랜이 있는 지역(간토 · 간사이 · 규슈 북부 · 시코쿠 · 홋카이도 남부)부터 받는다
  const first = ["35_139", "35_140", "34_135", "33_130", "33_129", "32_129", "32_130", "33_132", "33_133", "34_132", "34_133", "42_140", "42_141", "43_141", "43_140", "43_142", "42_142", "32_131", "33_131"];
  chunks.sort((a, b) => (first.indexOf(a.join("_")) + 1 || 99) - (first.indexOf(b.join("_")) + 1 || 99));
  for (const [s, w] of chunks) {
    const file = path.join(SRC, `${s}_${w}.json.gz`);
    if (fs.existsSync(file)) continue;
    const q = `[out:json][timeout:600][maxsize:1073741824];way["highway"~"^(motorway|trunk|primary)$"](${s},${w},${s + CHUNK},${w + CHUNK});out geom;`;
    for (let t = 1; ; t++) {
      try {
        const r = await fetch(process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter", { method: "POST", body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "plan-map-builder/1.0" } });
        const txt = await r.text();
        if (!r.ok || txt[0] !== "{") throw new Error(r.status + " " + txt.slice(0, 120).replace(/\s+/g, " "));
        const data = JSON.parse(txt);
        if (data.remark) throw new Error("remark " + data.remark.slice(0, 120));
        // 원본: 길(way) id → [종류, OSM 좌표 그대로]
        const ways = {};
        for (const el of data.elements) if (el.type === "way" && CLS[el.tags.highway] && el.geometry) ways[el.id] = [CLS[el.tags.highway], el.geometry.map(g => [g.lon, g.lat])];
        fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(ways)));
        console.log(`${s}_${w}`, Object.keys(ways).length, "ways");
        break;
      } catch (e) {
        console.log(`${s}_${w} try ${t} 실패: ${e.message}`);
        if (t >= 30) throw e;                                                   // 공용 서버가 바쁠 때가 많아 오래 기다린다
        await new Promise(r => setTimeout(r, Math.min(60000 * t, 300000)));
      }
    }
    await new Promise(r => setTimeout(r, 5000));   // 공용 서버 배려
  }
  console.log("fetch done", chunks.length, "chunks");
}

function build() {
  const all = new Map();   // way id → [cls, pts] (지역 경계에 걸친 길은 두 지역에 다 있으니 id로 한 번만)
  for (const f of fs.readdirSync(SRC).filter(f => f.endsWith(".json.gz"))) {
    const ways = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(SRC, f))));
    for (const [id, v] of Object.entries(ways)) all.set(id, v);
  }
  const lines = joinLines([...all.values()]);
  const r4 = p => [+p[0].toFixed(4), +p[1].toFixed(4)];
  const tiles = { main: new Map(), detail: new Map() };
  const put = (lvl, key, c, pts) => { const m = tiles[lvl]; (m.get(key) || m.set(key, []).get(key)).push([c, pts]); };
  for (const [c, raw] of lines) {
    const pts = simplify(raw, LITE[c]).map(r4);
    const lvl = c === "p" ? "detail" : "main";
    // 칸 경계에서 자른다 — 경계를 넘는 점은 양쪽 조각에 같이 넣어 선이 끊기지 않게
    let key = null, piece = [];
    for (let i = 0; i < pts.length; i++) {
      const k = Math.floor(pts[i][1] / TILE) + "_" + Math.floor(pts[i][0] / TILE);
      if (key !== null && k !== key) { piece.push(pts[i]); if (piece.length > 1) put(lvl, key, c, piece); piece = [pts[i - 1]]; }
      key = k; piece.push(pts[i]);
    }
    if (piece.length > 1) put(lvl, key, c, piece);
  }
  const index = { tile: TILE, ver: new Date().toISOString().slice(0, 10).replace(/-/g, "") + "-" + Date.now().toString(36), main: {}, detail: {} };   // ver: 칸 주소 판 번호
  for (const lvl of ["main", "detail"]) {
    const dir = path.join(OUT, lvl); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    for (const [k, ls] of tiles[lvl]) { const s = JSON.stringify(ls); fs.writeFileSync(path.join(dir, k + ".json"), s); index[lvl][k] = s.length; }
  }
  fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index));
  const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  console.log("ways", all.size, "→ lines", lines.length, "| main", Object.keys(index.main).length, "tiles", sum(index.main), "B | detail", Object.keys(index.detail).length, "tiles", sum(index.detail), "B");
}

if (cmd === "fetch") await fetchAll();
else if (cmd === "build") build();
else console.log("usage: node tools/roads-japan.mjs fetch|build");
