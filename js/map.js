/**
 * @file js/map.js
 * @description 행사 지도(일정 화면). Common GUI 「지도」의 두 방식을 한 카드에서 오간다.
 *   - 행정구역 보기(기본): 일본 도도부현 외곽선(data/japan.js, N03 가공) 위에 지역 묶음 표시 · 일자별 동선 · 큰길.
 *     바깥 서비스 없이 그린다(현장 통신이 약해도 보임).
 *   - 지도 API 보기: Leaflet + OpenStreetMap. 장소 하나하나를 실제 좌표로 찍고 확대 · 이동할 수 있다. 처음 누를 때만 불러온다.
 *   큰길은 전국 도로 칸(data/roads/tiles — 보이는 범위만 받는다), 이동 경로는 플랜별 파일(data/roads/<코드>.js)을 쓴다. 둘 다 OSM 가공.
 *   도도부현 외곽선(data/japan.js)은 지도를 그리는 화면이 처음 열릴 때만 불러온다(ready).
 *   투영(proj · viewRange) · 점 덜기(thinPath) · 이름표 자리(placeLabels) · 경계선(uniqueEdges · allRings) · 도로 칸은
 *   지도 보기(views/mapview.js) · 행사(views/events.js) · 미리 받기(offline.js)도 같이 쓴다.
 *   쓰는 법: const m = TripMap.create(el, { plan, onPick }); m.update({ day, car, focus }); 화면을 떠날 때 m.destroy();
 *     plan 은 플랜 한 줄(일정은 plan.itinerary) — 전역에 둔 플랜을 읽지 않는다.
 */
window.TripMap = (function () {
  /* ---------- 일본 지도 자료 (data/japan.js — 도도부현 외곽선, 340KB) ----------
   * 지도를 그리는 화면(일정 · 지금 · 지도 · 행사)이 처음 열릴 때만 불러온다 — 플랜 목록 · 관리자 화면만 볼 때는 받지 않는다.
   * ready() → 받았으면 true. 못 받았으면 false 이고 기억하지 않는다(다음에 부르면 다시 받는다) */
  let japanLoad = null;
  function ready() {
    if (window.JAPAN_PREFS) return Promise.resolve(true);
    return japanLoad || (japanLoad = Shell.loadScript(`data/japan.js?v=${window.SiteVersion}`)
      .then(() => !!window.JAPAN_PREFS, () => false).then(ok => { if (!ok) japanLoad = null; return ok; }));
  }

  // 지역 묶음과 그릴 범위는 플랜 자료(itinerary.areas · bbox)에 있다 — T 는 그 플랜의 일정 자료(plan.itinerary)
  function areaOf(T, pid) { return (T.areas || []).find(a => a.places.includes(pid)); }
  function areaCenter(T, a) {
    const ps = a.places.map(p => T.places[p]);
    return { lat: ps.reduce((s, p) => s + p.lat, 0) / ps.length, lon: ps.reduce((s, p) => s + p.lon, 0) / ps.length };
  }
  function areaDays(T, a) {
    const ds = new Set();
    T.items.forEach(it => { [it.place, it.from, it.to].forEach(p => { if (p && a.places.includes(p)) ds.add(it.d); }); });
    return [...ds].sort();
  }

  // 이동 경로: data/roads/<코드>.js (OpenStreetMap 가공, 만들 때 경로를 미리 계산) — 처음 볼 때만 불러온다
  // 못 받았을 때: 통신이 끊긴 채였으면 기억하지 않아 다음에 그릴 때 다시 받는다. 통신 중이었으면 그 플랜에 경로 파일이 없는 것으로 보고
  //   이 창에서는 다시 묻지 않되(없는 파일을 지도를 열 때마다 묻지 않게), 통신이 돌아오면(online) 그 기록을 지운다
  // 경로 파일 이름(k): 일정 자료가 따로 적어 둔 이름(itinerary.roads), 없으면 플랜 코드
  const roadsKey = plan => (plan.itinerary || {}).roads || plan.code;
  const roadLoads = {}, roadMiss = new Set();
  function loadRoads(k) {
    if (!k || (window.TRIP_ROADS || {})[k]) return Promise.resolve(!!k);
    return roadLoads[k] = roadLoads[k] || Shell.loadScript(`data/roads/${k}.js?v=${window.SiteVersion}`)
      .then(() => true, () => { if (navigator.onLine) roadMiss.add(k); else delete roadLoads[k]; return false; });
  }
  addEventListener("online", () => { roadMiss.forEach(k => { delete roadLoads[k]; }); roadMiss.clear(); });
  // 이동 일정 it 의 경로 [[lon, lat], …] — 받아 둔 도로 경로가 있으면 그것, 없으면 출발 · 경유 · 도착을 잇는 직선
  function movePath(plan, it) {
    const pl = plan.itinerary.places, seq = [it.from, it.via, it.to].filter(Boolean);
    const rd = (window.TRIP_ROADS || {})[roadsKey(plan)], r = rd && rd.routes && rd.routes[seq.join(">")];
    return r || seq.map(p => [pl[p].lon, pl[p].lat]);
  }
  const SRC = () => "出典：国土数値情報（行政区域データ）国土交通省 · 加工 / 道路 © OpenStreetMap contributors";

  /* ---------- 투영 · 보이는 범위 (지도 보기 · 행사 · 미리 받기도 같이 쓴다) ----------
   * proj(bb, box): 경위도 범위 bb({w,e,s,n})를 화면 상자 box({x,y,w,h}) 안에 비율을 지켜 가운데로 넣는다.
   *   P(lon, lat) → [x, y], P.inv(x, y) → { lon, lat }.
   * viewRange(P, W, H, margin): W×H 화면에 보이는 경위도 범위에 사방으로 화면의 margin 배(기본 0.5 = 반 화면)를 더한 것 —
   *   도로 칸은 이 범위로 받는다(화면 밖 반 화면까지 받아 두어 끌어 옮겨도 바로 보인다).
   * fitBox(W, H): 일정 지도(create)가 지도 범위를 넣는 상자 — 사방 28px 여백. */
  function proj(bb, box) {
    const k = Math.cos(((bb.s + bb.n) / 2) * Math.PI / 180);
    const bw = (bb.e - bb.w) * k, bh = bb.n - bb.s;
    const sc = Math.min(box.w / bw, box.h / bh);
    const ox = box.x + (box.w - bw * sc) / 2, oy = box.y + (box.h - bh * sc) / 2;
    const P = (lon, lat) => [ox + (lon - bb.w) * k * sc, oy + (bb.n - lat) * sc];
    P.inv = (x, y) => ({ lon: bb.w + (x - ox) / (k * sc), lat: bb.n - (y - oy) / sc });   // 화면 → 경위도
    return P;
  }
  function viewRange(P, W, H, margin) {
    const m = margin == null ? 0.5 : margin, a = P.inv(-W * m, -H * m), b = P.inv(W * (1 + m), H * (1 + m));
    return { w: a.lon, e: b.lon, n: a.lat, s: b.lat };
  }
  const fitBox = (W, H) => ({ x: 28, y: 28, w: W - 56, h: H - 56 });
  /* 미리 받기(js/offline.js)용 — 지도를 처음 열었을 때 받게 될 도로 칸의 범위를, 그릴 때와 같은 계산(proj · viewRange)으로 구한다.
   * 화면 크기는 기기마다 다르므로, 그 지도가 휴대폰에서 실제로 갖는 상자 모양들(boxes — [폭, 높이] 목록)의 범위를 합친다.
   *   FIRST_BOXES = 일정 지도: 전체 화면 세로(20:9 휴대폰), 가로로 돌렸을 때(전체 화면 · 화면 안 지도 — 높이 340px 이상),
   *                 세로에서 화면 안에 놓인 지도(CSS .full-grid .map-body — 높이 270px 안팎)
   * 폭이 좁을수록 · 모양이 길쭉할수록 요청 범위가 넓어지므로 가장 좁고 긴 상자들로 잰다 — 태블릿 · PC 의 더 크고 덜 길쭉한 상자는 대개 이 안에 든다.
   * 이보다 더 좁거나 납작한 상자(가로로 돌린 휴대폰의 일정 지도 등)는
   * 화면 밖 여유분의 바깥쪽이 빠질 수 있다 — 첫 화면에 보이는 범위(요청 범위의 절반)는 어느 모양에서나 다 든다.
   * fit(W, H) = 그 지도가 범위를 넣는 상자(fitBox 등), margin 은 viewRange 와 같다 */
  const FIRST_BOXES = [[360, 800], [800, 340], [360, 270]];
  function firstRange(bb, fit, margin, boxes) {
    return (boxes || FIRST_BOXES).map(([W, H]) => viewRange(proj(bb, fit(W, H)), W, H, margin))
      .reduce((a, b) => ({ w: Math.min(a.w, b.w), e: Math.max(a.e, b.e), s: Math.min(a.s, b.s), n: Math.max(a.n, b.n) }));
  }

  /* ---------- 가볍게 그리기 공용 (지도 보기 · 행사도 같이 쓴다) ----------
   * 경계 · 도로 자료는 화면 픽셀보다 훨씬 촘촘해 그대로 그리면 SVG가 수십만 자가 된다.
   * thinPath: 화면에서 MIN_PX보다 가까운 점은 건너뛰고, W·H를 주면 화면 밖에 있는 조각은 뺀다.
   * pts는 [lon, lat] 배열, P(lon, lat) → [x, y]. close면 닫힌 고리(Z). 그릴 것이 없으면 "". */
  const MIN_PX = 1.2, MARGIN = 20;
  function thinPath(pts, P, close, W, H, minLen) {
    const q = new Array(pts.length);
    let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const xy = q[i] = P(pts[i][0], pts[i][1]);
      if (xy[0] < w) w = xy[0]; if (xy[0] > e) e = xy[0]; if (xy[1] < s) s = xy[1]; if (xy[1] > n) n = xy[1];
    }
    if (W != null && (e < -MARGIN || w > W + MARGIN || n < -MARGIN || s > H + MARGIN)) return "";
    if (minLen && e - w < minLen && n - s < minLen) return "";
    let d = "", lx = NaN, ly = NaN, k = 0;
    for (let i = 0; i < q.length; i++) {
      const [x, y] = q[i];
      if (k && i < q.length - 1 && Math.abs(x - lx) < MIN_PX && Math.abs(y - ly) < MIN_PX) continue;
      d += (k ? "L" : "M") + Math.round(x * 10) / 10 + "," + Math.round(y * 10) / 10; lx = x; ly = y; k++;
    }
    return k < (close ? 3 : 2) ? "" : close ? d + "Z" : d;
  }

  /* ---------- 지점 이름표 ----------
   * shortName: 지도에는 「가와고에 (숙박 · 석식)」 → 「가와고에」처럼 괄호 부분을 뺀 이름만 쓴다.
   * placeLabels: 이름표마다 오른쪽 · 위 · 왼쪽 아래 등 여러 자리 중에서 다른 지점 · 이동 경로 · 먼저 놓은 이름표 ·
   *   화면 밖과 가장 덜 겹치는 자리를 고른다. marks: [{x, y, r, text}], segs: 이동 경로 선분 [[x1, y1, x2, y2], …].
   *   돌려주는 것: marks 순서대로 {x, y, anchor} (text 요소의 x · y · text-anchor). */
  const shortName = n => { const t = String(n || "").replace(/\s*[(（][^)）]*[)）]/g, "").trim(); return t || String(n || ""); };
  function placeLabels(marks, segs, W, H, fs) {
    fs = fs || 11;
    const textW = t => [...t].reduce((a, ch) => a + (/[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(ch) ? fs : fs * 0.6), 0) + 4;
    // 후보 자리: [dx 배수(r 기준), dy, anchor] — 앞쪽일수록 먼저 고려
    const cands = (r, w) => [
      // 오른쪽 → 왼쪽 아래 → 위 → 오른쪽 위 → 왼쪽 → 아래 → 오른쪽 아래 → 왼쪽 위
      [r + 5, fs * 0.35, "start"], [-(r + 3), r + fs * 0.9, "end"], [0, -(r + 4), "middle"], [r + 3, -(r + 1), "start"],
      [-(r + 5), fs * 0.35, "end"], [0, r + fs + 2, "middle"], [r + 3, r + fs * 0.9, "start"], [-(r + 3), -(r + 1), "end"]];
    const box = (x, y, a, w) => { const x0 = a === "start" ? x : a === "end" ? x - w : x - w / 2; return [x0, y - fs, x0 + w, y + fs * 0.3]; };
    const hit = (b, c) => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1];
    const segHit = (b, [x1, y1, x2, y2]) => {   // 선분이 사각형을 지나는지 (Liang–Barsky)
      let t0 = 0, t1 = 1; const dx = x2 - x1, dy = y2 - y1;
      for (const [p, q] of [[-dx, x1 - b[0]], [dx, b[2] - x1], [-dy, y1 - b[1]], [dy, b[3] - y1]]) {
        if (p === 0) { if (q < 0) return false; continue; }
        const t = q / p; if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
      }
      return true;
    };
    const placed = [];
    return marks.map(m => {
      if (!m.text) return null;                                                     // 이름표 없는 지점은 피할 대상으로만
      const w = textW(m.text); let best = null, bestS = Infinity;
      cands(m.r, w).forEach(([dx, dy, a], i) => {
        const x = m.x + dx, y = m.y + dy, b = box(x, y, a, w);
        let sc = i * 0.5;                                                           // 같은 조건이면 앞 후보
        if (b[0] < 2 || b[1] < 2 || b[2] > W - 2 || b[3] > H - 2) sc += 40;          // 화면 밖
        placed.forEach(p => { if (hit(b, p)) sc += 30; });                          // 다른 이름표
        marks.forEach(o => { if (o !== m && hit(b, [o.x - o.r - 2, o.y - o.r - 2, o.x + o.r + 2, o.y + o.r + 2])) sc += 20; });   // 다른 지점
        segs.forEach(sg => { if (segHit(b, sg)) sc += 6; });                        // 이동 경로
        if (sc < bestS) { bestS = sc; best = { x, y, anchor: a, b }; }
      });
      placed.push(best.b);
      return best;
    });
  }
  // 점 목록 → 선분 목록 (placeLabels용)
  const toSegs = pts => pts.slice(1).map((q, i) => [pts[i][0], pts[i][1], q[0], q[1]]);

  /* ---------- 경계선은 한 번씩만 ----------
   * 이웃한 두 영역은 경계 꼭짓점을 똑같이 공유한다. 고리마다 테두리를 그리면 공유 경계가 두 번 그려져 진해지고,
   * 점을 덜 때 양쪽이 다른 점을 건너뛰어 이중선이 된다. 그래서 고리를 선분으로 쪼개 같은 선분은 하나만 남기고,
   * 갈림점(셋 이상 만나는 점) 사이를 한 줄로 이어 돌려준다. 결과는 rings 배열마다 한 번만 계산해 둔다. */
  const edgeCache = new WeakMap();
  // 전국 도도부현 고리 묶음 — 늘 같은 배열을 돌려줘야 uniqueEdges 가 한 번만 계산한다. 지도 자료가 아직 없으면 빈 목록(기억하지 않는다)
  let ALL_RINGS = null;
  const allRings = () => ALL_RINGS || (window.JAPAN_PREFS ? (ALL_RINGS = Object.values(window.JAPAN_PREFS).flatMap(p => p.rings)) : []);
  function uniqueEdges(ringsList) {
    if (edgeCache.has(ringsList)) return edgeCache.get(ringsList);
    const key = q => q[0] + "," + q[1], pt = new Map(), seg = new Map(), adj = new Map();
    const link = (a, id) => { const l = adj.get(a); l ? l.push(id) : adj.set(a, [id]); };
    ringsList.forEach(r => { for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], ka = key(a), kb = key(b);
      if (ka === kb) continue;
      const id = ka < kb ? ka + "|" + kb : kb + "|" + ka;
      if (seg.has(id)) continue;
      seg.set(id, [ka, kb]); pt.set(ka, a); pt.set(kb, b); link(ka, id); link(kb, id);
    } });
    const used = new Set(), out = [];
    const walk = (start, id) => {
      const line = [pt.get(start)]; let cur = start;
      for (;;) {
        used.add(id); const [a, b] = seg.get(id); cur = a === cur ? b : a; line.push(pt.get(cur));
        const nx = adj.get(cur); if (nx.length !== 2) break;
        id = nx[0] === id ? nx[1] : nx[0]; if (used.has(id)) break;
      }
      out.push(line);
    };
    adj.forEach((ids, k) => { if (ids.length !== 2) ids.forEach(id => { if (!used.has(id)) walk(k, id); }); });
    seg.forEach(([a], id) => { if (!used.has(id)) walk(a, id); });   // 갈림점 없는 고리(섬 등)
    edgeCache.set(ringsList, out);
    return out;
  }

  /* ---------- 전국 도로 칸 (data/roads/tiles, tools/roads-japan.mjs가 만든 lite 자료) ----------
   * 1°×1° 칸. main = 고속 · 국도, detail = 주요지방도. 보이는 범위의 칸만 받고, 받은 칸은 기억해 둔다.
   * 여유 있을 때 main 칸을 전부 미리 받아 둔다(서비스 워커가 저장 → 다음부터 통신 없이). */
  const TILE_DIR = "data/roads/tiles";
  const TILE_RETRY_MS = 30000;   // 못 받은 목록 · 칸은 이 시간 동안 다시 묻지 않는다 (통신이 돌아오면 바로 묻는다)
  let tileIndex = null, indexFailAt = 0;
  const tileData = { main: new Map(), detail: new Map() }, tileLoads = {};
  // 칸 주소의 판 번호는 도로 자료를 새로 만들 때만 바뀐다(index.json의 ver) — 사이트를 고쳐 올려도 받아 둔 칸은 그대로 쓴다
  let tileVer = "";
  const tileUrl = (lvl, k) => `${TILE_DIR}/${lvl}/${k}.json?v=${tileVer}`;
  // 칸 목록(index.json). 못 받았으면 빈 목록으로 그리되(도로 없이) 기억하지 않는다 — 기억해 두면 통신이 돌아와도 창을 닫을 때까지 도로가 안 나온다
  const NO_INDEX = { tile: 1, main: {}, detail: {} };
  function loadIndex() {
    if (tileIndex) return tileIndex;
    if (Date.now() - indexFailAt < TILE_RETRY_MS) return Promise.resolve(NO_INDEX);
    const p = tileIndex = fetch(`${TILE_DIR}/index.json?v=${window.SiteVersion}`)
      .then(r => { if (!r.ok) throw new Error("index " + r.status); return r.json(); })
      .then(ix => { tileVer = ix.ver || ""; return ix; })
      .catch(() => { if (tileIndex === p) tileIndex = null; indexFailAt = Date.now(); return NO_INDEX; });
    return p;
  }
  function tileKeys(bb, ix) {
    const t = ix.tile || 1, ks = [];
    for (let y = Math.floor(bb.s / t) * t; y < bb.n; y += t) for (let x = Math.floor(bb.w / t) * t; x < bb.e; x += t) ks.push(`${y}_${x}`);
    return ks;
  }
  // 범위 bb({w,e,s,n})의 칸을 받는다. 새로 받은 칸이 하나라도 있을 때만 true — 부른 쪽은 그때만 다시 그린다.
  // 못 받은 칸은 TILE_RETRY_MS 동안 다시 묻지 않는다: "받았다"고 돌려주면 통신이 없을 때 받기 → 다시 그리기를 끝없이 되풀이한다
  const tileFail = {};
  addEventListener("online", () => { indexFailAt = 0; Object.keys(tileFail).forEach(k => { delete tileFail[k]; }); });   // 통신이 돌아오면 다음에 그릴 때 바로 다시 묻는다
  async function loadTiles(bb, lvl) {
    const ix = await loadIndex(), now = Date.now();
    const need = tileKeys(bb, ix).filter(k => ix[lvl][k] && !tileData[lvl].has(k) && !(tileFail[lvl + k] > now));
    await Promise.all(need.map(k => tileLoads[lvl + k] || (tileLoads[lvl + k] = fetch(tileUrl(lvl, k))
      .then(r => { if (!r.ok) throw new Error("tile " + r.status); return r.json(); })
      .then(ls => { tileData[lvl].set(k, ls); })
      .catch(() => { tileFail[lvl + k] = Date.now() + TILE_RETRY_MS; })
      .finally(() => { delete tileLoads[lvl + k]; }))));
    return need.some(k => tileData[lvl].has(k));
  }
  // 미리 받기(js/offline.js): 범위 bb에 걸친 칸 주소 (levels: 받을 종류 — 기본 main · detail, 목록 index.json 포함). 목록을 못 받았으면 null
  async function tileUrlsIn(bb, levels) {
    indexFailAt = 0;   // 사람이 누른 받기라 잠깐 쉬는 시간 없이 바로 다시 묻는다
    const ix = await loadIndex(); if (ix === NO_INDEX) return null;
    const ks = tileKeys(bb, ix);
    return [`${TILE_DIR}/index.json?v=${window.SiteVersion}`, ...(levels || ["main", "detail"]).flatMap(l => ks.filter(k => ix[l] && ix[l][k]).map(k => tileUrl(l, k)))];
  }
  // 지금 기억하고 있는 칸 중 bb에 걸친 선 (그리기는 동기로)
  function linesIn(bb, lvl) {
    const out = [];
    if (!tileData[lvl].size) return out;
    tileKeys(bb, { tile: 1 }).forEach(k => { const ls = tileData[lvl].get(k); if (ls) for (const l of ls) out.push(l); });
    return out;
  }
  // 여유 있을 때 main 칸 전부 미리 받기 — 한 번에 하나씩, 화면이 한가할 때만
  let prefetching = false;
  function prefetchMain() {
    if (prefetching) return; prefetching = true;
    const idle = window.requestIdleCallback || (f => setTimeout(f, 300));
    loadIndex().then(ix => {
      if (ix === NO_INDEX) { prefetching = false; return; }   // 목록을 못 받았다 — 다음에 지도를 열 때 다시
      const keys = Object.keys(ix.main).filter(k => !tileData.main.has(k));
      const step = () => { const k = keys.shift(); if (!k) return;
        idle(() => { if (tileData.main.has(k) || tileLoads["main" + k]) return step();
          fetch(tileUrl("main", k)).then(r => r.ok && r.blob()).catch(() => {}).then(() => setTimeout(step, 200)); }, { timeout: 5000 }); };
      step();
    });
  }

  function create(el, options) {
    options = options || {};
    const plan = options.plan, T = plan.itinerary, AREAS = T.areas || [];
    const dayColor = d => Shell.dayColor(d, T.dayPalette);
    const state = { mode: "svg", day: null, car: null, focus: null, legend: !Shell.mq("mapNote").matches, full: false, hand: false };   // hand: 손바닥(끌기 · 휠 · 두 손가락) — 처음엔 멈춤   // 휴대폰은 범례를 처음에 숨김
    el.classList.add("map-card");
    el.innerHTML = `
      <div class="map-body">
        <svg class="map" role="img" aria-label="일정 지도"></svg>
        <div class="leaflet-host" hidden></div>
        <div class="map-src">出典：国土数値情報（行政区域データ）国土交通省 · 加工</div>
        <div class="map-ctrl" role="toolbar" aria-label="지도 리모컨">
          <button class="icon-btn" data-m="hand" title="손바닥 — 켜야 지도를 끌고 확대합니다" aria-label="손바닥" aria-pressed="false">${Shell.icon("hand")}</button>
          <button class="icon-btn map-zbtn" data-m="zin" title="확대" aria-label="확대">${Shell.icon("plus")}</button>
          <button class="icon-btn map-zbtn" data-m="zout" title="축소" aria-label="축소">${Shell.icon("minus")}</button>
          <button class="icon-btn" data-m="reset" title="전체 보기" aria-label="전체 보기">${Shell.icon("rotate-ccw")}</button>
          <span class="map-ctrl-sep" aria-hidden="true"></span>
          <button class="icon-btn${state.legend ? "" : " on"}" data-m="legend" title="범례" aria-label="범례">${Shell.icon("info")}</button>
          <button class="icon-btn" data-m="api" title="지도 바꾸기 (행정경계 ↔ 거리 지도)" aria-label="지도 바꾸기">${Shell.icon("layers")}</button>
          <button class="icon-btn" data-m="full" title="크게 보기" aria-label="크게 보기">${Shell.icon("maximize")}</button>
        </div>
        <div class="map-tip"></div>
        <div class="map-legend"${state.legend ? "" : " hidden"}>${T.dateLabels.map((l, i) => `<div><i style="background:${dayColor(i + 1).mid}"></i>${i + 1}일차 ${Shell.esc(l)}</div>`).join("")}
          <div><i style="background:var(--fg);height:10px;width:10px;border-radius:50%"></i>현재 위치</div></div>
      </div>`;
    const svg = el.querySelector("svg.map");
    const tip = el.querySelector(".map-tip");
    const host = el.querySelector(".leaflet-host");
    let leaflet = null, lLayers = null, gone = false, landMiss = false;   // landMiss: 도도부현 외곽선(data/japan.js)을 못 받았다

    el.querySelector(".map-ctrl").addEventListener("click", e => {
      const b = e.target.closest("[data-m]"); if (!b) return;
      const m = b.dataset.m;
      if (m === "hand") { setHand(!state.hand); return; }
      if (m === "full") {
        state.full = !state.full; el.classList.toggle("full", state.full);
        b.innerHTML = Shell.icon(state.full ? "minimize" : "maximize"); b.classList.toggle("on", state.full);
        redraw();
      } else if (m === "api") {
        state.mode = state.mode === "svg" ? "api" : "svg"; b.classList.toggle("on", state.mode === "api"); redraw();
      } else if (m === "legend") {
        state.legend = !state.legend; el.querySelector(".map-legend").hidden = !state.legend; b.classList.toggle("on", !state.legend);
      } else if (m === "zin" || m === "zout") {
        if (state.mode === "api" && leaflet) { m === "zin" ? leaflet.zoomIn() : leaflet.zoomOut(); return; }
        const r = svg.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, m === "zin" ? 1.6 : 1 / 1.6);
      } else if (m === "reset") {
        state.focus = null; view.z = 1; view.tx = 0; view.ty = 0; if (options.onReset) options.onReset(); redraw(true);
      }
    });
    /* 손바닥 잠금 (Plans Common GUI 「지도」 › 리모컨과 손바닥 잠금) — 꺼져 있으면 지도 위에서도 화면이 굴러가고,
       켜면 끌기 · 휠 · 두 손가락 · 두 번 눌러 확대를 받는다. 확대 · 축소 · 전체 보기 단추는 꺼져 있어도 된다 */
    function setHand(on) {
      state.hand = on; el.classList.toggle("hand-on", on);
      const hb = el.querySelector('[data-m="hand"]'); hb.classList.toggle("on", on); hb.setAttribute("aria-pressed", on);
      if (leaflet) ["dragging", "scrollWheelZoom", "touchZoom", "doubleClickZoom"].forEach(k => leaflet[k] && leaflet[k][on ? "enable" : "disable"]());
    }
    // 끝까지 확대 · 축소했으면 그 단추를 흐리게
    function zoomEnds() {
      const zi = el.querySelector('[data-m="zin"]'), zo = el.querySelector('[data-m="zout"]');
      if (state.mode === "api" && leaflet) { zi.disabled = leaflet.getZoom() >= leaflet.getMaxZoom(); zo.disabled = leaflet.getZoom() <= leaflet.getMinZoom(); }
      else { zi.disabled = view.z >= 40; zo.disabled = view.z <= 1; }
    }
    // 문서에 거는 단축키 · 크기 지켜보기는 destroy() 에서 거둔다 (안 거두면 지도를 열 때마다 하나씩 쌓인다)
    const onKey = e => { if (e.key === "Escape" && state.full) el.querySelector('[data-m="full"]').click(); };
    document.addEventListener("keydown", onKey);
    const sizeWatch = new ResizeObserver(() => { if (state.mode === "svg") drawSvg(); else if (leaflet) leaflet.invalidateSize(); });
    sizeWatch.observe(el.querySelector(".map-body"));

    /* ---------- 확대 · 이동 (행정구역 보기) — 휠 · 두 손가락 · 끌기 · +/- 버튼. 글자 · 점 크기는 그대로 ---------- */
    const view = { z: 1, tx: 0, ty: 0 };
    let settle = 0, dragged = false, drawn = { z: 1, tx: 0, ty: 0 };
    // 끌기 · 확대 중에는 그려 둔 그림을 transform으로만 옮기고(가벼움), 손을 멈추면 한 번 새로 그린다(글자 · 점 크기 원래대로)
    const redrawSoon = () => {
      const g = svg.querySelector("g.vw");
      if (g) { const k = view.z / drawn.z; g.setAttribute("transform", `translate(${view.tx - drawn.tx * k},${view.ty - drawn.ty * k}) scale(${k})`); }
      clearTimeout(settle); settle = setTimeout(drawSvg, 140);
    };
    function zoomAt(px, py, f) {
      const z = Math.min(40, Math.max(1, view.z * f)); f = z / view.z;
      view.tx = px - (px - view.tx) * f; view.ty = py - (py - view.ty) * f; view.z = z;
      if (z === 1) { view.tx = 0; view.ty = 0; }
      redrawSoon(); zoomEnds();
    }
    svg.addEventListener("wheel", e => {
      if (state.mode !== "svg" || !state.hand) return;
      e.preventDefault(); const r = svg.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    const ptrs = new Map(); let pinch = null;
    svg.addEventListener("dblclick", e => { if (state.mode !== "svg" || !state.hand) return; const r = svg.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, 1.8); });
    svg.addEventListener("pointerdown", e => { if (!state.hand) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); dragged = false; if (ptrs.size === 2) pinch = null; });
    svg.addEventListener("pointermove", e => {
      const p = ptrs.get(e.pointerId); if (!p) return;
      if (ptrs.size === 1) {
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        if (!dragged && Math.hypot(dx, dy) < 4) return;
        if (!dragged) { dragged = true; try { svg.setPointerCapture(e.pointerId); } catch (er) { /* 무시 */ } }
        view.tx += dx; view.ty += dy; p.x = e.clientX; p.y = e.clientY; redrawSoon();
      } else if (ptrs.size === 2) {
        p.x = e.clientX; p.y = e.clientY;
        const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = svg.getBoundingClientRect();
        if (pinch) zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, d / pinch);
        pinch = d; dragged = true;
      }
    });
    const up = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; };
    svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up);
    svg.addEventListener("click", e => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);

    /* ---------- 행정구역 보기 (SVG) ---------- */
    // 기본 투영(지도 범위를 상자에 맞춤) 위에 배율 z · 이동 (tx, ty). 여기 P 는 (lat, lon) 순서로 받는다
    function projector(W, H) {
      const P0 = proj(T.bbox, fitBox(W, H));
      const P = (lat, lon) => { const [x, y] = P0(lon, lat); return [x * view.z + view.tx, y * view.z + view.ty]; };
      // 화면 (x, y) → 경위도. 보이는 범위(도로 칸 고르기)에 쓴다
      P.inv = (x, y) => P0.inv((x - view.tx) / view.z, (y - view.ty) / view.z);
      return P;
    }

    function drawSvg() {
      const W = svg.clientWidth || 800, H = svg.clientHeight || 550;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      const P = projector(W, H);
      const pt = p => P(p.lat, p.lon);
      let out = `<rect class="map-sea" x="0" y="0" width="${W}" height="${H}"/>`;
      // 외곽선
      // 지나가기만 하는 현(예: 1208의 도쿄)도 땅으로 보이게, 화면 범위에 걸치는 도도부현을 모두 그린다
      // 화면 밖 고리는 thinPath가 빼므로 전국을 넘겨도 된다 (끌어서 옮겨도 땅이 이어진다)
      const prefs = Object.keys(window.JAPAN_PREFS || {});
      // 면은 테두리 없이 한 경로로, 경계선은 그 위에 한 겹 — 굵기가 고르고 가볍다
      const PL = (lon, lat) => P(lat, lon);
      const land = prefs.flatMap(c => (window.JAPAN_PREFS[c] || { rings: [] }).rings).map(r => thinPath(r, PL, true, W, H)).join("");
      // 경계선은 공유 경계를 한 번씩만 (uniqueEdges) — 굵기가 고르고 이중선이 없다
      const edge = uniqueEdges(allRings()).map(l => thinPath(l, PL, false, W, H)).join("");
      out += `<g class="vw"><path class="map-land" d="${land}"/><path class="map-land-edge" d="${edge}"/>`;
      // 바다 이름 (방향 잡기용)
      const lbl = (lat, lon, t, cls) => { const [x, y] = P(lat, lon); return `<text class="map-label ${cls || "small"}" x="${x}" y="${y}" text-anchor="middle">${Shell.esc(t)}</text>`; };
      (T.mapLabels || []).forEach(([la, lo, t]) => { out += lbl(la, lo, t, "small"); });

      // 큰길 (고속 · 국도 · 주요지방도) — 굵은 길이 위로 오게 p → t → m 순서
      // 보이는 범위(+반 화면 여유)의 칸 자료. 아직 없는 칸은 받아 와서 다시 그린다. 2배 이상 확대하면 주요지방도까지
      const vb = viewRange(P, W, H);
      const detail = view.z >= DETAIL_ZOOM;
      const rl = linesIn(vb, "main").concat(detail ? linesIn(vb, "detail") : []);
      out += roadPaths(rl, PL, W, H, detail ? ALL_ROADS : MAIN_ROADS);
      Promise.all([loadTiles(vb, "main"), detail ? loadTiles(vb, "detail") : false]).then(([a, b]) => { if ((a || b) && el.isConnected && state.mode === "svg") redrawSoon(); });

      // 동선 — 도로 자료가 있으면 큰길을 따라, 없으면 직선
      const segs = [];
      T.items.filter(it => it.kind === "move").forEach(it => {
        const c = dayColor(it.d);
        const pts = movePath(plan, it).map(([lon, lat]) => P(lat, lon));
        segs.push(...toSegs(pts));
        const dim = state.day && state.day !== it.d;
        out += `<polyline points="${pts.map(p => p.map(v => Math.round(v * 10) / 10).join(",")).join(" ")}" fill="none" stroke="${c.mid}" stroke-width="${dim ? 3 : 4.5}" stroke-linecap="round" stroke-linejoin="round" opacity="${dim ? 0.4 : 0.95}"/>`;
      });

      // 지역 표시
      // 이름표 자리: 다른 지점 · 이동 경로를 가리지 않는 쪽으로 (괄호 부분은 빼고)
      const marks = AREAS.map(a => { const [x, y] = pt(areaCenter(T, a)); return { x, y, r: a.small ? 6 : 10, text: shortName(a.name) }; });
      const labels = placeLabels(marks, segs, W, H);
      AREAS.forEach((a, i) => {
        const days = areaDays(T, a), lb = labels[i];
        const on = !state.day || days.includes(state.day);
        const [x, y] = pt(areaCenter(T, a));
        const c = dayColor(state.day && days.includes(state.day) ? state.day : days[0]);
        const focus = state.focus && a.places.includes(state.focus);
        const r = a.small ? 6 : 10;
        out += `<g class="area" data-area="${i}" style="cursor:pointer" opacity="${on ? 1 : 0.55}">
          <circle cx="${x}" cy="${y}" r="${r + (focus ? 6 : 0)}" fill="${c.fill}" stroke="${focus ? "var(--fg)" : c.ink}" stroke-width="${focus ? 3 : 2}"/>
          ${a.small ? "" : `<text x="${x}" y="${y + 4}" text-anchor="middle" font-size="11" font-weight="800" fill="${c.ink}" style="pointer-events:none">${i + 1}</text>`}
          <text class="map-label" x="${lb.x}" y="${lb.y}" text-anchor="${lb.anchor}"><title>${Shell.esc(a.name)}</title>${Shell.esc(marks[i].text)}</text>
        </g>`;
      });
      // 현재 위치 (시뮬레이션 · GPS)
      if (state.car) {
        const [x, y] = pt(state.car);
        out += `<circle cx="${x}" cy="${y}" r="16" fill="var(--fg)" opacity=".15"/><circle cx="${x}" cy="${y}" r="7" fill="var(--fg)" stroke="var(--surface)" stroke-width="3"/>`;
      }
      svg.innerHTML = out + "</g>";
      drawn = { z: view.z, tx: view.tx, ty: view.ty };
    }
    // 지역 표시의 말풍선 · 클릭은 svg 하나에 한 번만 건다 (다시 그릴 때마다 걸지 않음)
    // (data-area 는 지역 묶음의 순번 — 자료의 id 는 빠졌거나 겹칠 수 있어 쓰지 않는다)
    const areaAt = e => { const g = e.target.closest && e.target.closest(".area"); return g && AREAS[+g.dataset.area]; };
    svg.addEventListener("mouseover", e => { const a = areaAt(e); if (!a) return; tip.style.display = "block"; tip.textContent = `${a.name} · ${areaDays(T, a).map(d => d + "일차").join(", ")}`; });
    svg.addEventListener("mouseout", e => { if (areaAt(e) && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest(".area"))) tip.style.display = "none"; });
    svg.addEventListener("click", e => { if (dragged) return; const a = areaAt(e); if (a && options.onPick) options.onPick(a.places[0], a); });

    /* ---------- 지도 API 보기 (Leaflet + OSM) ---------- */
    function loadLeaflet() {
      if (window.L) return Promise.resolve();
      const C = window.APP_CONFIG;
      if (!document.getElementById("leaflet-css")) { const css = document.createElement("link"); css.id = "leaflet-css"; css.rel = "stylesheet"; css.href = C.leafletCss; document.head.appendChild(css); }
      return Shell.loadScript(C.leafletJs);
    }
    function drawApi(fit) {
      loadLeaflet().then(() => {
        if (gone) return;   // 불러오는 사이에 화면을 떠났다
        if (!leaflet) {
          leaflet = L.map(host, { zoomControl: false, attributionControl: true });   // 확대 · 축소는 우리 리모컨으로
          setHand(state.hand); leaflet.on("zoomend", zoomEnds);
          L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap contributors" }).addTo(leaflet);
          lLayers = L.layerGroup().addTo(leaflet);
          fit = true;
        }
        lLayers.clearLayers();
        const pl = T.places;
        T.items.filter(it => it.kind === "move").forEach(it => {
          const dim = state.day && state.day !== it.d;
          L.polyline(movePath(plan, it).map(([lon, lat]) => [lat, lon]),
            { color: getComputedStyle(document.documentElement).getPropertyValue(`--sp${dayColor(it.d).p}-m`).trim(), weight: dim ? 3 : 5, opacity: dim ? 0.4 : 0.9 }).addTo(lLayers);
        });
        const bounds = [];
        Object.entries(pl).forEach(([id, p]) => {
          if (p.offmap) return;
          const days = T.items.filter(it => [it.place, it.from, it.to].includes(id)).map(it => it.d);
          const dimP = state.day && !days.includes(state.day);
          bounds.push([p.lat, p.lon]);
          L.circleMarker([p.lat, p.lon], { radius: id === state.focus ? 11 : dimP ? 6 : 8, color: "#fff", weight: 2, opacity: dimP ? 0.5 : 1, fillColor: getComputedStyle(document.documentElement).getPropertyValue(`--sp${dayColor(days[0] || 1).p}-d`).trim(), fillOpacity: dimP ? 0.45 : 1 })
            .bindTooltip(Shell.esc(`${Shell.placeName(p)}${p.tbd ? " (" + p.tbd + ")" : ""}`)).addTo(lLayers)   // 말풍선은 HTML 로 들어간다
            .on("click", () => options.onPick && options.onPick(id, areaOf(T, id)));
        });
        if (state.car) L.circleMarker([state.car.lat, state.car.lon], { radius: 9, color: "#fff", weight: 3, fillColor: "#111", fillOpacity: 1 }).bindTooltip("현재 위치").addTo(lLayers);
        if (state.focus && pl[state.focus] && !pl[state.focus].offmap) leaflet.panTo([pl[state.focus].lat, pl[state.focus].lon]);
        else if (fit && bounds.length) leaflet.fitBounds(bounds, { padding: [20, 20] });
        setTimeout(() => leaflet.invalidateSize(), 50);
      }).catch(() => { Shell.toast("실제 지도를 불러오지 못했습니다 — 통신 상태를 확인하세요"); state.mode = "svg"; el.querySelector('[data-m="api"]').classList.remove("on"); redraw(); });
    }

    function redraw(fit) {
      const api = state.mode === "api";
      svg.style.display = api ? "none" : "block";
      host.hidden = !api;
      el.querySelector(".map-src").textContent = api ? "" : landMiss ? "지도 바탕을 불러오지 못했습니다 — 통신 상태를 확인한 뒤 다시 열어 주세요" : SRC();
      if (api) drawApi(fit); else drawSvg();
      zoomEnds();
    }

    redraw();
    // 도도부현 외곽선이 아직 없으면(이 창에서 지도를 처음 연다) 받아서 다시 그린다 — 일정 · 경로는 기다리지 않고 먼저 보인다
    if (!window.JAPAN_PREFS) ready().then(ok => { landMiss = !ok; if (el.isConnected && !gone) redraw(); });
    loadRoads(roadsKey(plan)).then(ok => { if (ok && el.isConnected) redraw(); });   // 이동 경로(routes)
    prefetchMain();                                                      // 여유 있을 때 전국 고속 · 국도 칸 미리 받기
    return {
      update(o) { const dayChanged = "day" in o && o.day !== state.day; Object.assign(state, o); redraw(dayChanged); },
      get state() { return state; },
      // 화면을 떠날 때 부른다: 문서 단축키 · 크기 지켜보기 · 다시 그리기 예약 · 실제 지도(Leaflet)를 거둔다
      destroy() {
        gone = true;
        document.removeEventListener("keydown", onKey); sizeWatch.disconnect(); clearTimeout(settle);
        if (leaflet) { try { leaflet.remove(); } catch (e) { /* 이미 치워짐 */ } leaflet = null; }
      }
    };
  }

  // 도로선(m 고속 · t 국도 · p 주요지방도) SVG 경로 — 지도 화면(mapview.js)에서도 같이 쓴다.
  // lines: [[종류, [[lon, lat], …]], …] (linesIn으로 얻은 칸 자료), P(lon, lat) → [x, y], W·H는 화면 크기
  // 화면 밖 선은 빼고 점은 thinPath로 덜어낸다. cls: 그릴 종류 (넓게 볼 때 MAIN_ROADS, 가까이 볼 때 ALL_ROADS)
  const ALL_ROADS = ["p", "t", "m"], MAIN_ROADS = ["t", "m"], DETAIL_ZOOM = 2;
  function roadPaths(lines, P, W, H, cls) {
    return (cls || ALL_ROADS).map(c => {
      const d = lines.filter(l => l[0] === c).map(l => thinPath(l[1], P, false, W, H)).join("");
      return d ? `<path class="map-road ${c}" d="${d}"/>` : "";
    }).join("");
  }

  return { create, ready, loadRoads, roadPaths, movePath, proj, viewRange, fitBox, firstRange, thinPath, uniqueEdges, allRings, loadTiles, tileUrlsIn, linesIn, prefetchMain, MAIN_ROADS, ALL_ROADS, DETAIL_ZOOM, shortName, placeLabels, toSegs };
})();
