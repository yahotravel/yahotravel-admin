/**
 * @file js/itinerary.js
 * @description 일정 자료(itinerary) 공용 — 일정 목록 그리기와 저장 전 검사.
 *   Itin.timeline(T, { t, sel, detail }) → 일정 자료 T 전체의 타임라인 HTML (plans.iseohyun.com 과 같은 모양 — 일정 화면 tc.js 가 쓴다).
 *   Itin.drawGraph(상자) → 그린 타임라인 위에 갈래 그래프를 줄 위치에 맞춰 그린다 (너비가 바뀌면 다시 부른다).
 *     고객은 DB 함수 get_my_plans 가 내부 일정(task)을 빼고 주므로 여기서 줄을 거르지 않는다.
 *   Itin.check(T) → 저장하면 화면이 멈출 곳을 적은 글 목록 (비었으면 통과) — 관리자 › 일정 자료가 저장 전에 부른다.
 */
window.Itin = (function () {
  const { esc, icon, toMin, KIND } = Shell;

  /* ---------- 일정 타임라인 (plans.iseohyun.com 의 타임라인과 같은 모양) ----------
   * 날짜가 바뀌면 「12/11(금) · 1일차 · 5개」 줄, 일정은 갈래 세로선 위의 점, 그날 밤 숙소는 날짜 사이에 「🛏 상호」 줄.
   * 갈래는 둘뿐: 가까운 곳을 오간 일정은 한 구간으로 묶고, 길게 옮겨 간 곳에서만 다른 갈래로 건너간다(git 기록 그래프처럼).
   * 구간 이름(지역 묶음 T.areas 의 이름)은 그 구간 옆에 세로로 한 번 적는다.
   * 줄은 보통 흐름으로 놓고(글이 길면 줄이 높아진다), 그래프는 그린 뒤 줄 위치를 재서 겹친다(Itin.drawGraph).
   * timeline(T, o): o.t = 여행 첫날 0시부터 지금까지(분, 일정 화면의 지금 · 재생 시각) — 지난 일정 흐리게 · 지금 일정 강조
   *                 o.sel = 고른 일정 번호(T.items 안) — 그 줄 아래에 o.detail(it) 이 돌려준 내용을 펼친다 */
  const DAYM = 1440, LANE_GAP = 34, PAD_L = 12, PAD_R = 22, AREA_DX = 13, DOT_R = 6, NIGHT_FROM = 22 * 60;
  const WEEK = "일월화수목금토";
  function dayLabel(iso) {
    const [y, m, d] = String(iso || "").split("-").map(Number);
    if (!y || !m || !d) return iso || "";
    return `${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}(${WEEK[new Date(y, m - 1, d).getDay()]})`;
  }
  // 일정이 찍히는 장소: 이동은 도착지, 나머지는 장소
  const spotOf = it => it.kind === "move" ? it.to : it.place;
  // 구간 나누기 — plans 의 areaGroups 와 같은 규칙: 지역 묶음(T.areas)에 든 장소는 그 이름끼리, 그 밖은 거리로
  // (여행 전체 크기의 ¼, 1.5 ~ 20km 안이면 같은 구간). 위치가 없는 일정은 앞 구간(맨 앞이면 뒤 구간)을 따른다
  function areaGroups(T) {
    const PL = T.places || {}, its = T.items;
    const pt = it => { const p = PL[spotOf(it)]; return p && !p.offmap && typeof p.lat === "number" ? p : null; };
    const areaName = it => { const id = spotOf(it); const a = (T.areas || []).find(x => (x.places || []).includes(id)); return a ? a.name : null; };
    const pts = its.map(pt).filter(Boolean);
    let extent = 0;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) extent = Math.max(extent, Shell.haversine(pts[i], pts[j]));
    const limit = Math.min(20, Math.max(1.5, extent / 4));
    const groups = [], idx = [];
    for (const it of its) {
      const p = pt(it), manual = areaName(it) || undefined, cur = groups[groups.length - 1];
      if (!p && !manual) { idx.push(cur ? groups.length - 1 : -1); continue; }
      let same = false;
      if (cur && (cur.n > 0 || cur.manual)) {
        if (manual || cur.manual) same = manual === cur.manual;
        else same = Shell.haversine(cur, p) <= limit;
      }
      if (!same) groups.push({ manual, lat: 0, lon: 0, n: 0, names: [] });
      const g = groups[groups.length - 1];
      if (p) { g.lat = (g.lat * g.n + p.lat) / (g.n + 1); g.lon = (g.lon * g.n + p.lon) / (g.n + 1); g.n += 1; }
      idx.push(groups.length - 1);
    }
    if (!groups.length) return its.map(() => ({ group: 0, area: "" }));
    return idx.map(i => { const g = i < 0 ? 0 : i; return { group: g, area: groups[g].manual || "" }; });
  }
  // 지금 강조할 것 (plans 와 같은 규칙, 이 앱은 끝 시각이 있어 먼저 「지금 하는 일정」):
  //   지금 하는 일정 → 없으면 그날 시작 시각이 지난 마지막 일정. 단 그 일정이 22시 전에 시작했고 지금이 22시를 넘었으면 그날 밤 숙소.
  //   그날 아직 시작한 일정이 없으면(아침) 지난밤 숙소.
  function nowOf(T, ITEMS, t) {
    if (t == null || t < 0 || t >= T.dates.length * DAYM) return {};
    const d = Math.floor(t / DAYM) + 1, tm = t - (d - 1) * DAYM;
    const cur = ITEMS.find(x => x.a <= t && t < x.b);
    if (cur) return { item: cur.i };
    let last = null; for (const x of ITEMS) if (x.d === d && x.a <= t) last = x;
    const stayOn = n => (T.days[n - 1] || {}).hotel ? n : null;
    if (tm >= NIGHT_FROM && (!last || last.a - (d - 1) * DAYM < NIGHT_FROM) && stayOn(d)) return { stay: d };
    if (!last) return stayOn(d - 1) ? { stay: d - 1 } : {};
    return { item: last.i };
  }
  function timeline(T, o) {
    o = o || {};
    const PL = T.places || {};
    const ITEMS = T.items.map((it, i) => ({ ...it, i, a: (it.d - 1) * DAYM + toMin(it.s), b: (it.d - 1) * DAYM + toMin(it.e) }));
    const G = areaGroups(T);
    let lane = 0;
    const lanes = G.map((g, i) => { if (i > 0 && g.group !== G[i - 1].group) lane = 1 - lane; return lane; });
    const gutter = PAD_L + PAD_R + (lanes.includes(1) ? LANE_GAP : 0);
    const now = nowOf(T, ITEMS, o.t);
    const rows = [];
    ITEMS.forEach((it, k) => {
      if (k === 0 || ITEMS[k - 1].d !== it.d) {
        const n = ITEMS.filter(x => x.d === it.d).length;
        rows.push(`<div class="ptl-row ptl-date" data-day="${it.d}"><span class="ptl-dlab">${esc(dayLabel(T.dates[it.d - 1]))} <span class="ptl-cnt">· ${it.d}일차 · ${n}개</span></span></div>`);
      }
      const pl = PL[it.place], mv = it.kind === "move" || it.kind === "flight";
      const past = o.t != null && it.b <= o.t && now.item !== it.i;
      const cls = `ptl-row ptl-entry${past ? " past" : ""}${now.item === it.i ? " now" : ""}${o.sel === it.i ? " sel" : ""}`;
      // 시각: 이동 · 항공은 출발(왼쪽) 아래 줄에 「~도착」(오른쪽), 나머지는 시작 시각
      const time = mv ? `<span class="ptl-time ptl-range"><span>${esc(it.s)}</span><span class="ptl-tend">~${esc(it.e)}</span></span>` : `<span class="ptl-time">${esc(it.s)}</span>`;
      let title;
      if (mv) {
        // 교통: 종류 그림 · 경로(굵게) · 아래 줄에 거리 · 시간 · 경유(흐리게)
        const route = it.kind === "move" && it.from && it.to ? `${Shell.placeName(PL[it.from])} → ${Shell.placeName(PL[it.to])}` : it.title;
        const sub = [it.kind === "move" && route !== it.title ? it.title : "", it.km ? `약 ${it.km}km` : "", typeof it.min === "number" ? Shell.dur(it.min) : "", it.via ? Shell.placeName(PL[it.via]) + " 경유" : ""].filter(Boolean).join(" · ");
        title = `<span class="ptl-title ptl-tr">${icon(it.kind === "flight" ? "plane" : "car", "ic-14")}<span class="ptl-trtxt"><span class="ptl-trroute">${esc(route)}</span>${sub ? `<span class="ptl-trsub">${esc(sub)}</span>` : ""}</span></span>`;
      } else {
        const where = pl && !pl.offmap ? Shell.placeName(pl) : "";
        title = `${it.kind === "meal" ? icon("utensils", "ic-14 ptl-meal") : ""}<span class="ptl-title">${esc(it.title)}${where && where !== it.title ? `<span class="ptl-place">${esc(where)}</span>` : ""}</span>`;
      }
      rows.push(`<div class="${cls}" data-item="${it.i}" data-lane="${lanes[k]}" data-group="${G[k].group}" data-area="${esc(G[k].area)}"><button type="button" class="ptl-ebtn" aria-pressed="${o.sel === it.i}">${time}<span class="ptl-line"></span>${title}</button></div>`);
      if (o.sel === it.i && o.detail) rows.push(`<div class="ptl-row ptl-detail">${o.detail(it)}</div>`);
      // 그날 마지막 일정 뒤: 그날 밤 숙소
      const next = ITEMS[k + 1];
      if (!next || next.d !== it.d) {
        const h = (T.days[it.d - 1] || {}).hotel, hp = h && PL[h];
        if (hp) rows.push(`<div class="ptl-row ptl-stay${now.stay === it.d ? " now" : ""}" data-stay="${it.d}"><span class="ptl-staybtn" title="${esc(dayLabel(T.dates[it.d - 1]))} 밤">${icon("bed", "ic-14")}<span class="ptl-stayname">${esc(Shell.placeName(hp))}</span></span></div>`);
      }
    });
    return `<div class="ptl" data-ptl style="--ptl-gutter:${gutter}px"><svg class="ptl-graph" aria-hidden="true"></svg>${rows.join("")}</div>`;
  }
  // 그래프(갈래 선 · 점 · 구간 이름)를 줄 위치에 맞춰 그린다 — 줄을 그린 뒤, 너비가 바뀌어 줄 높이가 달라질 때마다 다시 부른다
  function laneSwitch(ax, ay, bx, by) {
    const r = Math.abs(bx - ax) / 2, dir = bx > ax ? 1 : -1;
    const y0 = Math.max(ay, Math.min((ay + by) / 2 - r, by - 2 * r));
    return `M${ax},${ay}V${y0}A${r},${r} 0 0 ${dir > 0 ? 0 : 1} ${ax + dir * r},${y0 + r}A${r},${r} 0 0 ${dir > 0 ? 1 : 0} ${bx},${y0 + 2 * r}V${by}`;
  }
  function drawGraph(root) {
    const box = root && root.querySelector("[data-ptl]"); if (!box) return;
    const svg = box.querySelector(".ptl-graph"), gutter = parseFloat(box.style.getPropertyValue("--ptl-gutter")) || PAD_L + PAD_R;
    const laneX = l => PAD_L + l * LANE_GAP;
    const pts = [...box.querySelectorAll(".ptl-entry")].map(r => ({
      x: laneX(+r.dataset.lane), y: r.offsetTop + Math.min(r.offsetHeight, 40) / 2, lane: +r.dataset.lane, group: r.dataset.group, area: r.dataset.area,
      on: r.classList.contains("sel"), now: r.classList.contains("now") }));
    const H = box.offsetHeight;
    svg.setAttribute("width", gutter); svg.setAttribute("height", H);
    let out = "";
    // 같은 구간이 이어지는 동안 그 옆에 구간 이름을 세로로 한 번 (왼쪽 갈래면 오른쪽에, 오른쪽 갈래면 왼쪽에 — 늘 두 갈래 사이)
    const spans = [];
    pts.forEach((p, i) => { const last = spans[spans.length - 1]; if (last && i > 0 && pts[i - 1].group === p.group) last.y2 = p.y; else spans.push({ area: p.area, x: p.x, y1: p.y, y2: p.y }); });
    spans.forEach(s => { if (!s.area) return; const x = s.x <= laneX(0) ? s.x + AREA_DX : s.x - AREA_DX, y = (s.y1 + s.y2) / 2; out += `<text class="ptl-area" x="${x}" y="${y}" transform="rotate(90 ${x} ${y})">${esc(s.area)}</text>`; });
    pts.slice(1).forEach((b, i) => { const a = pts[i]; out += `<path class="ptl-seg${a.on || b.on ? " on" : ""}" d="${a.x === b.x ? `M${a.x},${a.y}V${b.y}` : laneSwitch(a.x, a.y, b.x, b.y)}"/>`; });
    pts.forEach(p => { out += `<line class="ptl-conn${p.on ? " on" : ""}" x1="${p.x + DOT_R + 2}" x2="${gutter}" y1="${p.y}" y2="${p.y}"/><circle class="ptl-dot${p.on ? " on" : ""}${p.now ? " now" : ""}" cx="${p.x}" cy="${p.y}" r="${p.on || p.now ? DOT_R + 1.5 : DOT_R}"/>`; });
    svg.innerHTML = out;
  }

  /* ---------- 저장 전 검사 ----------
   * 일정 자료(JSON)를 저장하기 전에 「이대로면 화면이 멈추는」 모양만 골라낸다.
   * 내용이 맞는지(시각 순서 · 좌표 · 날짜 값)는 보지 않는다 — 막는 것은 화면 코드가 그대로 읽다가 멈추는 모양뿐이다.
   * 그래서 규칙을 더할 때는 그 모양을 읽다 멈추는 화면이 실제로 있는지 먼저 확인한다(괄호 안이 그 화면).
   * 돌려주는 것: 고칠 곳을 적은 글 목록. 비었으면 통과. */
  function check(T) {
    const out = [], isArr = Array.isArray;
    const isObj = v => !!v && typeof v === "object" && !isArr(v), isStr = v => typeof v === "string";
    const nth = (k, i, name) => `${k} ${i + 1}번째${isStr(name) && name ? `(「${name}」)` : ""}`;
    if (!isObj(T)) return ["자료 전체가 { } 로 감싼 묶음이어야 합니다"];
    if (!isArr(T.items)) out.push("items(일정)는 [ ] 배열이어야 합니다");
    if (!isObj(T.places)) out.push("places(장소)는 { } 묶음이어야 합니다");
    if (out.length) return out;
    const PL = T.places, inPL = id => isStr(id) && Object.prototype.hasOwnProperty.call(PL, id) && isObj(PL[id]);
    const list = k => isArr(T[k]) ? T[k] : [];
    const each = (k, f) => list(k).forEach((x, i) => { if (!isObj(x)) out.push(`${nth(k, i)}는 { } 묶음이어야 합니다`); else if (f) f(x, i); });
    const str = (o, keys, where) => keys.forEach(k => { if (o[k] != null && !isStr(o[k])) out.push(`${where}: ${k} 는 따옴표로 감싼 글자여야 합니다`); });

    // 목록은 있으면 배열 (모든 화면이 .map · .filter 로 읽는다)
    ["dates", "dateLabels", "days", "flights", "contacts", "docs", "promo", "proofs", "rooms", "checks", "areas", "mapLabels"]
      .forEach(k => { if (T[k] && !isArr(T[k])) out.push(`${k} 는 [ ] 배열이어야 합니다`); });

    // 장소: 값은 모두 { } (지도 · 길 안내 · 호텔 전화). 이름 · 전화는 글자
    Object.keys(PL).forEach(id => { if (!isObj(PL[id])) out.push(`places 의 "${id}" 는 { } 묶음이어야 합니다`); else str(PL[id], ["name", "ja", "tel"], `places 의 "${id}"`); });

    // 일정 줄 (지금 · 일정 탭, 지도)
    T.items.forEach((it, i) => {
      if (!isObj(it)) { out.push(`${nth("items", i)}는 { } 묶음이어야 합니다`); return; }
      const w = nth("items", i, it.title);
      if (!Object.prototype.hasOwnProperty.call(KIND, it.kind)) out.push(`${w}: kind "${it.kind}" 는 없는 종류입니다 — ${Object.keys(KIND).join(" · ")} 중 하나`);
      if (!isStr(it.s) || !isStr(it.e)) out.push(`${w}: s · e(시작 · 끝 시각)는 "09:30" 같은 글자여야 합니다`);
      str(it, ["title"], w);
      if (it.kind === "move") {
        if (!it.to) out.push(`${w}: 이동(move)에는 to(도착 장소)가 있어야 합니다`);
        ["from", "via", "to"].forEach(k => { if (it[k] && !inPL(it[k])) out.push(`${w}: ${k} "${it[k]}" 가 places 에 없습니다`); });
      }
    });
    // 일정이 있으면 지금 · 일정 탭이 날짜 · 일자 요약 · 지도 범위를 그대로 읽는다
    if (T.items.length) {
      const n = isArr(T.dates) ? T.dates.length : 0;
      if (!n) out.push("일정(items)이 있으면 dates(날짜 배열)에 날짜가 하나 이상 있어야 합니다");
      if (!isArr(T.dateLabels)) out.push("일정(items)이 있으면 dateLabels(날짜 이름 배열)가 있어야 합니다");
      if (!isArr(T.days) || T.days.length < n) out.push(`일정(items)이 있으면 days(일자 요약)가 날짜 수(${n})만큼 있어야 합니다 — 지금 ${isArr(T.days) ? T.days.length : 0}개`);
      if (!isObj(T.bbox)) out.push("일정(items)이 있으면 bbox(지도 범위 { w, e, s, n })가 있어야 합니다");
    }
    // 일자 요약 (고객 안내 · 견적서 · 일정 탭)
    each("days", (d, i) => {
      const w = nth("days", i);
      if (!isArr(d.meals)) out.push(`${w}: meals 는 [조식, 중식, 석식] 배열이어야 합니다`);
      str(d, ["summary"], w);
      if (d.hotel && !inPL(d.hotel)) out.push(`${w}: hotel "${d.hotel}" 가 places 에 없습니다`);
    });
    // 지역 묶음 (지도)
    each("areas", (a, i) => {
      const w = nth("areas", i, a.name);
      if (!isArr(a.places)) { out.push(`${w}: places 는 장소 이름표(id) 배열이어야 합니다`); return; }
      a.places.forEach(id => { if (!inPL(id)) out.push(`${w}: 장소 "${id}" 가 places 에 없습니다`); });
    });
    list("mapLabels").forEach((m, i) => { if (!isArr(m)) out.push(`${nth("mapLabels", i)}는 [위도, 경도, "이름"] 배열이어야 합니다`); });
    // 항공 · 연락처 · 서류 · 홍보물 · 증빙 · 확인 사항 (긴급 탭 · 관리자 화면)
    each("flights"); each("promo"); each("proofs"); each("checks");
    each("contacts", (c, i) => str(c, ["tel", "intl"], nth("contacts", i, c.role)));
    each("docs", (d, i) => str(d, ["title"], nth("docs", i)));
    if (isObj(T.insurance)) str(T.insurance, ["tel", "intl"], "insurance");
    // 호텔 예약번호 (고객정보 탭 · 객실 배정표)
    each("rooms", (h, i) => {
      const w = nth("rooms", i);
      if (!isArr(h.list)) out.push(`${w}: list 는 [ ] 배열이어야 합니다`);
      else h.list.forEach((r, j) => { if (!isObj(r)) out.push(`${w}: list ${j + 1}번째는 { } 묶음이어야 합니다`); });
    });
    // 상품 소개 (고객 안내)
    const A = T.appeal;
    if (isObj(A)) {
      ["highlights", "includes", "excludes", "notices", "pack"].forEach(k => { if (A[k] && !isArr(A[k])) out.push(`appeal 의 ${k} 는 [ ] 배열이어야 합니다`); });
      if (isArr(A.highlights)) A.highlights.forEach((h, i) => { if (!isObj(h)) out.push(`appeal 의 highlights ${i + 1}번째는 { } 묶음이어야 합니다`); });
      if (isArr(A.pack)) A.pack.forEach((x, i) => { if (!isArr(x)) out.push(`appeal 의 pack ${i + 1}번째는 ["준비물", "설명"] 배열이어야 합니다`); });
    }
    // 나눠 준 안내문 (고객 안내)
    const sec = (s, w) => {
      if (!isObj(s)) { out.push(`${w}는 { } 묶음이어야 합니다`); return; }
      if (s.list && !isArr(s.list)) out.push(`${w}: list 는 [ ] 배열이어야 합니다`);
      if (s.table && !(isObj(s.table) && isArr(s.table.head) && isArr(s.table.rows) && s.table.rows.every(isArr))) out.push(`${w}: table 은 { head: [ ], rows: [[ ], …] } 모양이어야 합니다`);
      if (s.cols && !isArr(s.cols)) out.push(`${w}: cols 는 [ ] 배열이어야 합니다`);
      else if (s.cols) s.cols.forEach((c, j) => sec(c, `${w}의 cols ${j + 1}번째`));
    };
    if (isObj(T.handout)) {
      if (T.handout.sections && !isArr(T.handout.sections)) out.push("handout 의 sections 는 [ ] 배열이어야 합니다");
      else (T.handout.sections || []).forEach((s, i) => sec(s, `handout 의 sections ${i + 1}번째`));
    }
    return out;
  }

  return { timeline, drawGraph, dayLabel, check };
})();
