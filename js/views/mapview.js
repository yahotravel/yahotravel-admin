/**
 * @file js/views/mapview.js
 * @description 지도 화면(레일 「지도」 · #/map[/<id>] · #/map/g/<연 또는 연-월>) — 일본 전체 지도와 확대 지도.
 *   플랜을 고르면 그 플랜이 다니는 도도부현을 플랜 색으로 칠하고, 그 지역으로 확대해 방문 시정촌 경계 · 큰길 · 이동 경로를 보여 준다.
 *   묶음 보기(#/map/g/…)는 그 기간 플랜들을 각자 대표색으로 한꺼번에 칠한다.
 *   같이 쓰는 것: 투영 · 점 덜기 · 경계선 · 도로 칸(map.js TripMap), 플랜 트리 · 3줄 요약(overview.js), 공통 도구 · 화면 뼈대(util.js · shell.js).
 *     일본 지도 자료(data/japan.js)는 TripMap.ready() 로 이 화면을 처음 열 때 받는다. 시정촌 경계(data/munis/NN.js)는 보는 도도부현 것만 받는다.
 *   내보내는 것: MapView.render(el, { planId, group }) · baseMap(전국 바탕 지도 — 행사 화면도 쓴다) ·
 *     prefBox · zoomFit · zoomBounds · ZOOM_BOXES · loadMunis (미리 받기 offline.js 가 지도와 같은 범위 계산으로 도로 칸을 고르려고 쓴다)
 */
window.MapView = (function () {
  const { esc, planColor } = Shell;
  const { planTree, navItem, nearestPlan, summaryLines } = Overview;

  // 본토 범위 · 남쪽 섬(북위 30도 아래)은 오른쪽 아래 상자에 따로 그린다
  const MAIN = { w: 129.3, e: 146.0, s: 30.9, n: 45.6 };
  const SOUTH = { w: 122.9, e: 131.4, s: 24.0, n: 29.9 };
  // 투영(TripMap.proj) · 보이는 범위(viewRange) · 점 덜기(thinPath)는 map.js 의 공용 함수 — 일정 지도 · 미리 받기와 같은 계산을 쓴다
  const ringPath = (r, P, W, H) => TripMap.thinPath(r, P, true, W, H);   // W·H를 주면 화면 밖 고리는 뺀다
  const mapPanelList = (plans, curId, groupKey) => planTree(plans, curId, (p, on, near) => navItem(p, on, near, `#/map/${p.id}`), { href: k => `#/map/g/${k}`, cur: groupKey });
  // 방문 도도부현 전체가 들어오는 범위(+6% 여백). 본토 현에 딸린 먼 남쪽 섬(북위 30도 아래)은 빼고 잰다 — 오키나와(47)만 그대로
  function prefBox(codes) {
    let w = 999, e = -999, s = 999, n = -999;
    codes.forEach(c => (window.JAPAN_PREFS[c]?.rings || []).forEach(r => r.forEach(([x, y]) => { if (y < 30 && c !== "47") return; w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); })));
    const px = (e - w) * 0.06, py = (n - s) * 0.06;
    return { w: w - px, e: e + px, s: s - py, n: n + py };
  }

  let jpIdx = null;                          // 처음 열 때는 오늘에서 가장 가까운 플랜
  async function render(el, ctx) {
    // 플랜 목록과 일본 지도 자료(data/japan.js — 지도를 처음 열 때만 받는다)를 같이 기다린다
    const [list, mapOk] = await Promise.all([Store.listPlans(), TripMap.ready()]);
    if (!el.isConnected) return;   // 기다리는 사이 다른 화면으로 넘어갔다
    // 묶음 보기(#/map/g/2026 · #/map/g/2026-12): 그 연도 · 월의 플랜들을 각자 대표색으로 함께 칠한다
    let group = ctx.group && /^\d{4}(-\d{2})?$/.test(ctx.group) ? ctx.group : null;
    if (ctx.planId && ctx.planId !== "g") { const i = list.findIndex(p => p.id === ctx.planId); if (i >= 0) jpIdx = i; }
    if (jpIdx === null) jpIdx = Math.max(0, list.indexOf(nearestPlan(list)));
    if (jpIdx >= list.length) jpIdx = 0;
    Shell.setPanel("지도", mapPanelList(list, group ? null : list[jpIdx]?.id, group));
    if (!mapOk) {
      el.innerHTML = `<div class="note-box warn" style="margin:20px">지도 자료를 불러오지 못했습니다 — 통신 상태를 확인한 뒤 다시 시도해 주세요.
        <div style="margin-top:10px"><button class="btn sm" id="jp-retry">다시 시도</button></div></div>`;
      el.querySelector("#jp-retry").onclick = () => App.refresh();
      return;
    }
    el.innerHTML = `
      <div class="jp-wrap"><div class="jp-map" id="jp-all"></div><div class="jp-map" id="jp-zoom"></div></div>
      <p class="muted jp-src" style="font-size:12px">出典：「国土数値情報（行政区域データ）」（国土交通省）をもとに加工 · 도로 © OpenStreetMap contributors · 먼 태평양 섬 생략</p>`;
    if (group) return drawGroup(el, list.filter(p => p.start_date.startsWith(group)), group);
    const draw = async () => {
      const p = list[jpIdx];
      const L = p && summaryLines(p);
      // 머리줄 = 「지도: 플랜 이름」, 레일의 플랜 · 달력도 이 플랜으로 열리게
      Shell.setTitle(p ? `지도: ${L[0]}` : "지도");
      if (p) { Shell.setRailHref("plans", `#/plans/${p.id}`); Shell.setRailHref("calendar", `#/calendar/${p.id}`); }
      // 목록에서 지금 플랜 강조 — 접힌 묶음 안이면 펼쳐서 보이게
      document.querySelectorAll(".panel .nav-item").forEach(a => {
        const on = !!p && a.getAttribute("href") === `#/map/${p.id}`;
        a.classList.toggle("on", on); a.classList.toggle("cur", on);
        if (on) { a.closest(".ptree-m")?.setAttribute("open", ""); a.closest(".ptree-y")?.setAttribute("open", ""); a.scrollIntoView({ block: "nearest" }); }
      });
      drawAll(el.querySelector("#jp-all"), p ? [p] : []);
      let itin = null;
      if (p) {
        // 일정을 받는 동안 시정촌 경계 · 도로(대부분 플랜 코드와 같은 이름)도 같이 받기 시작한다 — 차례로 기다리지 않게
        const pre = [loadMunis(p.pref_codes), TripMap.loadRoads(p.code), TripMap.loadTiles(zoomBox(el.querySelector("#jp-zoom"), p), "main")];
        try { itin = (await Store.getPlan(p.id)).itinerary; } catch (err) { /* 목록만 */ }
        if (itin && itin.roads && itin.roads !== p.code) pre.push(TripMap.loadRoads(itin.roads));
        await Promise.all(pre);
      }
      if (list[jpIdx] !== p || !el.isConnected) return;   // 그 사이 다른 플랜을 골랐거나 화면을 떠났다
      drawZoom(el.querySelector("#jp-zoom"), [p], itin);
    };
    draw();
    TripMap.prefetchMain();   // 여유 있을 때 전국 고속 · 국도 칸 미리 받기
  }

  async function drawGroup(el, plans, key) {
    const label = key.length === 4 ? `${key}년` : `${key.slice(0, 4)}년 ${+key.slice(5)}월`;
    const prefs = [...new Set(plans.flatMap(p => p.pref_codes || []))];
    Shell.setTitle(`지도: ${label}`);
    drawAll(el.querySelector("#jp-all"), plans);
    const box = el.querySelector("#jp-zoom");
    if (!prefs.length) { drawZoom(box, plans, null); return; }
    await Promise.all([loadMunis(prefs), TripMap.loadTiles(zoomBox(box, { pref_codes: prefs }), "main"), ...plans.map(p => TripMap.loadRoads(p.code))]);
    if (box.isConnected) drawZoom(box, plans, null);
  }

  // 시정촌 경계는 도도부현별 파일(data/munis/NN.js)을 처음 볼 때만 불러온다
  // 못 받은 것은 기억하지 않는다(다음에 지도를 그릴 때 다시 받는다) — 47개 도도부현 파일이 모두 있으므로 못 받았다면 통신 문제다.
  // muniMiss: 지금 못 받은 채인 도도부현 — 확대 지도가 이것을 보고 안내를 띄운다
  const loaded = {}, muniMiss = new Set();
  function loadMunis(codes) {
    return Promise.all((codes || []).map(c => loaded[c] || (loaded[c] = Shell.loadScript(`data/munis/${c}.js?v=${window.SiteVersion}`)
      .then(() => { muniMiss.delete(c); return true; }, () => { delete loaded[c]; muniMiss.add(c); return false; }))));
  }

  // 시정촌 경계선용 고리 묶음 (같은 배열을 돌려줘야 uniqueEdges가 한 번만 계산한다 — 전국 도도부현 고리는 TripMap.allRings)
  const MUNI_RINGS = {};
  function muniRings(codes, munis) {
    const k = codes.slice().sort().join(",") + ":" + munis.length;
    return MUNI_RINGS[k] || (MUNI_RINGS[k] = munis.flatMap(([, m]) => m.rings));
  }
  // 확대 지도가 지도 범위를 넣는 상자 (위쪽은 제목 자리)
  const zoomFit = (W, H) => ({ x: 14, y: 30, w: W - 28, h: H - 44 });
  // 확대 지도 상자가 휴대폰 · 태블릿에서 갖는 모양 [폭, 높이] — 창 폭 1100px 이하에서는 높이가 420px 로 고정이고(CSS .jp-map) 폭만 바뀐다.
  //   가장 좁은 폭과 가장 넓은 폭(가로로 돌린 큰 휴대폰)으로 재면 그 사이 폭이 요청하는 범위가 모두 든다. 전체 화면 보기는 없다.
  //   미리 받기가 이 지도의 첫 화면 범위를 잴 때 쓴다 (TripMap.firstRange 의 boxes). PC 의 두 칸 배치(1100px 초과)는 따로 재지 않는다
  const ZOOM_BOXES = [[320, 420], [900, 420]];
  // 확대 지도가 처음 보여 줄 범위: 방문 시정촌이 있으면(그 경계 자료를 받아 둔 때) 그 범위 + 여백, 없으면 도도부현 전체.
  //   visited(code) → 방문 시정촌인지. drawZoom 과 미리 받기(js/offline.js)가 같이 쓴다 — 미리 받는 도로 칸이 지도가 실제로 요청하는 칸과 어긋나지 않게
  function zoomBounds(prefCodes, visited) {
    const vm = window.JAPAN_MUNIS ? Object.entries(window.JAPAN_MUNIS).filter(([code]) => prefCodes.includes(code.slice(0, 2)) && visited(code)) : [];
    if (!vm.length) return prefBox(prefCodes);
    let w = 999, e = -999, s = 999, n = -999;
    vm.forEach(([, m]) => m.rings.forEach(r => r.forEach(([x, y]) => { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); })));
    const px = Math.max((e - w) * 0.35, 0.15), py = Math.max((n - s) * 0.35, 0.12);
    return { w: w - px, e: e + px, s: s - py, n: n + py };
  }
  // 도도부현 전체 범위로 보이는 경위도 범위(+반 화면 여유) — 일정을 받는 동안 도로 칸을 먼저 받기 시작하려고 쓴다
  function zoomBox(box, p) {
    const W = box.clientWidth || 600, H = box.clientHeight || 600;
    return TripMap.viewRange(TripMap.proj(prefBox(p.pref_codes), zoomFit(W, H)), W, H);
  }

  /* 일본 전체 바탕 지도 (지도 화면 · 행사 화면이 같이 쓴다): 47개 도도부현 면 + 남쪽 섬 상자 + 경계선 한 겹.
   * pref(code, pf, d) → 도도부현 면 하나의 <path> (화면마다 class · data 이름이 다르다). 돌려주는 것: { svg, P, PS } (P: 본토 투영, PS: 남쪽 섬 상자 투영)
   * 테두리 굵기를 고르게: 면(채우기)을 먼저 모두 그리고, 경계선은 맨 위에 한 겹으로 그린다.
   * (도도부현마다 테두리를 따로 그리면 나중에 그린 이웃 면이 앞 테두리의 절반을 덮어 굵기가 들쭉날쭉해진다)
   * 공유 경계는 한 번씩만 그린다(TripMap.uniqueEdges) — 두 번 그리면 진해지고, 점을 다르게 덜면 이중선이 된다 */
  function baseMap(W, H, pref) {
    const P = TripMap.proj(MAIN, { x: 10, y: 10, w: W - 20, h: H - 20 });
    const ib = { x: W * 0.62, y: H * 0.74, w: W * 0.34, h: H * 0.22 }, PS = TripMap.proj(SOUTH, ib);
    let svg = `<rect x="${ib.x}" y="${ib.y}" width="${ib.w}" height="${ib.h}" class="jp-inset" rx="6"/>`;
    Object.entries(window.JAPAN_PREFS).forEach(([code, pf]) => { svg += pref(code, pf, pf.rings.map(r => ringPath(r, r[0][1] < 30 ? PS : P)).join("")); });
    svg += `<path class="jp-edge" d="${TripMap.uniqueEdges(TripMap.allRings()).map(l => TripMap.thinPath(l, l[0][1] < 30 ? PS : P, false)).join("")}"/>`;
    return { svg, P, PS };
  }

  function drawAll(box, plans) {
    const W = box.clientWidth || 600, H = box.clientHeight || 600;
    // 도도부현 → 칠할 색. 여러 플랜이 같은 곳을 가면 출발일이 늦은 플랜 색
    const fillOf = {};
    plans.slice().sort((a, b) => a.start_date.localeCompare(b.start_date)).forEach(p => (p.pref_codes || []).forEach(c => { fillOf[c] = planColor(p).mid; }));
    // 바탕 지도(47개 도도부현 + 경계선)는 크기가 같으면 다시 만들지 않고, 플랜이 바뀌면 칠만 바꾼다
    if (box.dataset.size !== `${W}x${H}` || !box.querySelector("svg")) {
      const m = baseMap(W, H, (code, pf, d) => `<path class="jp-pref" data-code="${code}" d="${d}"><title>${pf.name}</title></path>`);
      box._P = m.P; box._PS = m.PS;   // 작은 지도가 보는 영역 테두리(markView)용
      box.innerHTML = `<div class="jp-title">일본 전체 · 도도부현</div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="일본 도도부현 지도">${m.svg}</svg>`;
      box.dataset.size = `${W}x${H}`;
    }
    box.querySelectorAll(".jp-pref").forEach(el => {
      const f = fillOf[el.dataset.code];
      el.classList.toggle("on", !!f); el.style.fill = f || "";
    });
  }

  /* 확대 지도 끌기 · 확대 (일정 지도 TripMap.create와 같은 방식): 손을 움직이는 동안은 그려 둔 그림을 transform으로만 옮기고,
   * 멈추면 0.14초 뒤 한 번 새로 그린다(선 굵기 · 글자 크기는 그대로, 새로 보이는 도로 칸은 그때 받는다) */
  const ZOOM_DETAIL = 2.5, ZOOM_MAX = 30;
  function bindZoomPan(box) {
    if (box._zpBound) return; box._zpBound = true;
    let settle = 0, dragged = false, pinch = null;
    const ptrs = new Map();
    const soon = () => {
      const v = box._v, d = box._drawn, g = box.querySelector("g.vw");
      if (g && d) { const k = v.k / d.k; g.setAttribute("transform", `translate(${v.tx - d.tx * k},${v.ty - d.ty * k}) scale(${k})`); }
      markView(box);
      clearTimeout(settle); settle = setTimeout(() => box._redraw && box._redraw(), 140);
    };
    const zoomAt = (px, py, f) => {
      const v = box._v, k = Math.min(ZOOM_MAX, Math.max(1, v.k * f)); f = k / v.k;
      v.tx = px - (px - v.tx) * f; v.ty = py - (py - v.ty) * f; v.k = k;
      if (k === 1) { v.tx = 0; v.ty = 0; }
      soon();
    };
    // svg 좌표(viewBox = 상자 크기)로 바꾼다
    const at = (cx, cy) => { const r = box.querySelector("svg").getBoundingClientRect(); return [cx - r.left, cy - r.top]; };
    // 손바닥 잠금 (Plans Common GUI 「지도」): 켰을 때만 끌기 · 휠 · 두 손가락 · 두 번 눌러 확대
    const hand = () => box.classList.contains("hand-on");
    box.addEventListener("wheel", e => { if (!e.target.closest("svg") || !hand()) return; e.preventDefault(); const [x, y] = at(e.clientX, e.clientY); zoomAt(x, y, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    box.addEventListener("pointerdown", e => { if (!e.target.closest("svg") || !hand()) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); dragged = false; if (ptrs.size === 2) pinch = null; });
    box.addEventListener("pointermove", e => {
      const q = ptrs.get(e.pointerId); if (!q) return;
      if (ptrs.size === 1) {
        const dx = e.clientX - q.x, dy = e.clientY - q.y;
        if (!dragged && Math.hypot(dx, dy) < 4) return;
        if (!dragged) { dragged = true; try { box.setPointerCapture(e.pointerId); } catch (er) { /* 무시 */ } }
        box._v.tx += dx; box._v.ty += dy; q.x = e.clientX; q.y = e.clientY; soon();
      } else if (ptrs.size === 2) {
        q.x = e.clientX; q.y = e.clientY;
        const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), [x, y] = at((a.x + b.x) / 2, (a.y + b.y) / 2);
        if (pinch) zoomAt(x, y, d / pinch);
        pinch = d; dragged = true;
      }
    });
    const up = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; };
    box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
    box.addEventListener("click", e => {
      if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; return; }
      const b = e.target.closest("[data-z]"); if (!b) return;
      if (b.dataset.z === "hand") { const on = !hand(); box.classList.toggle("hand-on", on); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); return; }
      const svg = box.querySelector("svg"), W = svg.viewBox.baseVal.width, H = svg.viewBox.baseVal.height;
      if (b.dataset.z === "reset") { Object.assign(box._v, { k: 1, tx: 0, ty: 0 }); box._redraw(); }
      else zoomAt(W / 2, H / 2, b.dataset.z === "in" ? 1.6 : 1 / 1.6);
    }, true);
    box.addEventListener("dblclick", e => { if (!e.target.closest("svg") || !hand()) return; const [x, y] = at(e.clientX, e.clientY); zoomAt(x, y, 1.8); });
  }

  // 큰 지도(#jp-all)에 작은 지도가 지금 보는 영역을 빨간 테두리로. 끌기 · 확대하는 동안에도 따라 움직인다
  function markView(zbox) {
    const all = zbox.parentElement && zbox.parentElement.querySelector("#jp-all"), svg = all && all.querySelector("svg");
    if (!svg || !all._P || !zbox._P0 || !zbox._v) return;
    const zs = zbox.querySelector("svg"); if (!zs) return;
    const W = zs.viewBox.baseVal.width, H = zs.viewBox.baseVal.height, v = zbox._v;
    const inv = (x, y) => zbox._P0.inv((x - v.tx) / v.k, (y - v.ty) / v.k);
    const a = inv(0, 0), b = inv(W, H), P = (a.lat + b.lat) / 2 < 30 ? all._PS : all._P;   // 오키나와 쪽은 오른쪽 아래 작은 칸
    let [x1, y1] = P(a.lon, a.lat), [x2, y2] = P(b.lon, b.lat);
    const MIN = 6;   // 너무 작아지면 보이도록 최소 크기
    if (x2 - x1 < MIN) { const c = (x1 + x2) / 2; x1 = c - MIN / 2; x2 = c + MIN / 2; }
    if (y2 - y1 < MIN) { const c = (y1 + y2) / 2; y1 = c - MIN / 2; y2 = c + MIN / 2; }
    let r = svg.querySelector("rect.jp-view");
    if (!r) { r = document.createElementNS("http://www.w3.org/2000/svg", "rect"); r.setAttribute("class", "jp-view"); svg.appendChild(r); }
    r.setAttribute("x", x1.toFixed(1)); r.setAttribute("y", y1.toFixed(1)); r.setAttribute("width", (x2 - x1).toFixed(1)); r.setAttribute("height", (y2 - y1).toFixed(1));
  }

  // plans: 플랜 하나(일정 · 이동 경로 · 지역 이름까지) 또는 묶음(방문 시정촌만 각 플랜 대표색으로)
  function drawZoom(box, plans, itin) {
    const W = box.clientWidth || 600, H = box.clientHeight || 600;
    plans = plans.filter(Boolean);
    const one = plans.length === 1 ? plans[0] : null;
    const prefCodes = [...new Set(plans.flatMap(q => q.pref_codes || []))];
    if (!prefCodes.length) { box.innerHTML = `<div class="empty" style="margin:20px">방문 지역이 아직 없습니다</div>`; box.parentElement?.querySelector("#jp-all rect.jp-view")?.remove(); return; }
    const p = { id: plans.map(q => q.id).join(","), code: one && one.code, pref_codes: prefCodes };   // 아래 코드가 쓰는 모양
    box.dataset.plan = p.id;
    const c = one ? planColor(one) : null;
    // 시정촌 → 칠할 색 (늦게 출발하는 플랜이 위)
    const visitFill = new Map();
    plans.slice().sort((a, b) => a.start_date.localeCompare(b.start_date)).forEach(q => (q.muni_codes || []).forEach(m => visitFill.set(m, one ? planColor(q).fill : planColor(q).mid)));   // 묶음 보기는 대표색(제목 밑줄 색) 그대로
    const visit = { has: k => visitFill.has(k), get size() { return visitFill.size; } };
    if (!one) itin = null;
    const munis = window.JAPAN_MUNIS ? Object.entries(window.JAPAN_MUNIS).filter(([code]) => p.pref_codes.includes(code.slice(0, 2))) : [];
    // 방문 시정촌이 있으면 그 범위(+여백)로, 없으면 도도부현 전체로 확대
    const bb = zoomBounds(p.pref_codes, code => visit.has(code));
    // 끌기 · 확대: 기본 투영(P0) 위에 배율 k · 이동 (tx, ty). 다른 플랜 · 묶음으로 바뀌면 처음 크기로
    if (!box._v || box._v.plan !== p.id) box._v = { plan: p.id, k: 1, tx: 0, ty: 0 };
    const v = box._v, P0 = TripMap.proj(bb, zoomFit(W, H));
    const P = (lon, lat) => { const [x, y] = P0(lon, lat); return [x * v.k + v.tx, y * v.k + v.ty]; };
    P.inv = (x, y) => P0.inv((x - v.tx) / v.k, (y - v.ty) / v.k);
    box._drawn = { k: v.k, tx: v.tx, ty: v.ty }; box._P0 = P0;
    box._redraw = () => drawZoom(box, plans, itin);
    const detail = v.k >= ZOOM_DETAIL;   // 많이 확대하면 주요지방도까지
    let out = "", edges = "", muniEdges = "";
    // 면을 먼저, 경계선(도도부현 · 시정촌)은 한 겹으로 맨 위에 — drawAll 과 같은 까닭
    // 방문하지 않는 이웃 도도부현도 화면에 걸치면 땅으로 그린다 — 안 그리면 그 위를 지나는 도로가 바다 위에 떠 보인다
    Object.values(window.JAPAN_PREFS).forEach(pf => { const d = pf.rings.map(r => ringPath(r, P, W, H)).join(""); if (d) out += `<path class="jp-pref" d="${d}"/>`; });
    edges = TripMap.uniqueEdges(TripMap.allRings()).map(l => TripMap.thinPath(l, P, false, W, H)).join("");
    let note = "";
    if (munis.length) {
      munis.forEach(([code, m]) => {
        const on = visit.has(code), d = m.rings.map(r => ringPath(r, P, W, H)).join("");
        if (!d) return;
        out += `<path class="jp-muni ${on ? "on" : ""}" style="${on ? `fill:${visitFill.get(code)}` : ""}" d="${d}"><title>${m.name}${on ? " · 방문" : ""}</title></path>`;
      });
      muniEdges = TripMap.uniqueEdges(muniRings(p.pref_codes, munis)).map(l => TripMap.thinPath(l, P, false, W, H)).join("");
    }
    // 시정촌 경계는 보일 듯 말 듯 약하게, 도도부현 경계는 그 위에 보통 굵기로
    out += `<path class="jp-edge muni" d="${muniEdges}"/><path class="jp-edge" d="${edges}"/>`;
    if (p.pref_codes.some(c => muniMiss.has(c))) note = `<div class="muted" style="position:absolute;left:12px;bottom:10px;font-size:11px">시정촌 경계를 불러오지 못했습니다 — 통신 상태를 확인한 뒤 지도를 다시 열어 주세요</div>`;
    // 큰길: 전국 도로 칸(고속 · 국도)에서 화면 범위만. 주요지방도는 많이 확대했을 때만
    const vb = TripMap.viewRange(P, W, H);
    out += TripMap.roadPaths(TripMap.linesIn(vb, "main").concat(detail ? TripMap.linesIn(vb, "detail") : []), P, W, H, detail ? TripMap.ALL_ROADS : TripMap.MAIN_ROADS);
    // 이동 경로 (data/roads/<코드>.js의 routes, 없으면 직선) — 일자별 색
    const rd = itin && (window.TRIP_ROADS || {})[itin.roads || p.code];
    const segs = [];
    if (itin) {
      (itin.items || []).filter(it => it.kind === "move").forEach(it => {
        const seq = [it.from, it.via, it.to].filter(Boolean), r = rd && rd.routes[seq.join(">")];
        const pts = r || seq.map(id => itin.places[id]).filter(Boolean).map(q => [q.lon, q.lat]);
        const dc = Shell.dayColor(it.d, itin.dayPalette);   // 이 플랜의 일자 색 (일정 지도와 같은 색)
        const sp = pts.map(q => P(q[0], q[1])); segs.push(...TripMap.toSegs(sp));
        out += `<polyline points="${sp.map(v => v.map(n => n.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="${dc.mid}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>`;
      });
    }
    // 방문 지역 이름 (일정의 지역 묶음)
    // 이름표는 다른 지점 · 이동 경로를 가리지 않는 자리로, 괄호 부분은 빼고 (TripMap.placeLabels)
    if (itin && itin.areas) {
      const marks = [];
      itin.areas.forEach(a => {
        const ps = a.places.map(id => itin.places[id]).filter(Boolean);
        if (!ps.length) return;
        const [x, y] = P(ps.reduce((s, q) => s + q.lon, 0) / ps.length, ps.reduce((s, q) => s + q.lat, 0) / ps.length);
        marks.push({ x, y, r: a.small ? 4 : 6, text: a.small ? "" : TripMap.shortName(a.name), full: a.name });   // 작은 지점은 이름 없이
      });
      const labels = TripMap.placeLabels(marks, segs, W, H);
      marks.forEach(m => { out += `<circle cx="${m.x}" cy="${m.y}" r="${m.r}" fill="${c.fill}" stroke="${c.ink}" stroke-width="2"/>`; });
      marks.forEach((m, i) => { const lb = labels[i]; if (lb) out += `<text class="map-label" x="${lb.x}" y="${lb.y}" text-anchor="${lb.anchor}"><title>${esc(m.full)}</title>${esc(m.text)}</text>`; });
    }
    box.innerHTML = `<div class="jp-title">${p.pref_codes.map(c2 => window.JAPAN_PREFS[c2]?.name).join(" · ")} · 방문 시정촌 ${visit.size}곳</div><svg class="jp-zsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="방문 지역 확대 지도 — 끌어서 옮기고 휠 · 두 손가락으로 확대"><g class="vw">${out}</g></svg>${note}
      <div class="jp-zctl"><button type="button" class="icon-btn${box.classList.contains("hand-on") ? " on" : ""}" data-z="hand" title="손바닥 — 켜야 지도를 끌고 확대합니다" aria-label="손바닥" aria-pressed="${box.classList.contains("hand-on")}">${Shell.icon("hand", "ic-14")}</button><button type="button" class="icon-btn map-zbtn" data-z="in" title="확대" aria-label="확대">+</button><button type="button" class="icon-btn map-zbtn" data-z="out" title="축소" aria-label="축소">−</button><button type="button" class="icon-btn" data-z="reset" title="처음 크기로" aria-label="처음 크기로" ${v.k === 1 && !v.tx && !v.ty ? "disabled" : ""}>⟲</button></div>`;
    bindZoomPan(box); markView(box);
    // 아직 못 받은 도로 칸이 있으면 받아서 한 번 더 그린다
    Promise.all([TripMap.loadTiles(vb, "main"), detail ? TripMap.loadTiles(vb, "detail") : false]).then(([a, b2]) => { if ((a || b2) && box.isConnected && box.dataset.plan === p.id) drawZoom(box, plans, itin); });
  }

  return { render, baseMap, prefBox, zoomFit, zoomBounds, ZOOM_BOXES, loadMunis };
})();
