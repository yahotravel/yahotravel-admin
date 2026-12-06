/**
 * @file js/map.js
 * @description 행사 지도. Common GUI 「지도」의 두 방식을 한 카드에서 오간다.
 *   - 행정구역 보기(기본): 北海道 외곽선(N03) 위에 지역 묶음 표시와 일자별 동선. 바깥 서비스 없이 그린다(현장 통신이 약해도 보임).
 *   - 지도 API 보기: Leaflet + OpenStreetMap. 장소 하나하나를 실제 좌표로 찍고 확대 · 이동할 수 있다. 처음 누를 때만 불러온다.
 *   한국 지도와 김해 방향 표시는 그리지 않는다. 큰길과 이동 경로는 data/roads/<코드>.js (OSM 가공)를 쓴다.
 *   쓰는 법: const m = TripMap.create(el, { onPick }); m.update({ day, car, focus });
 */
window.TripMap = (function () {
  const T = () => window.TRIP;
  // 지역 묶음과 그릴 범위는 플랜 자료(itinerary.areas · bbox)에 있다
  const AREAS_OF = () => T().areas || [];
  const BB = () => T().bbox;
  let AREAS = [];
  function areaOf(pid) { return AREAS_OF().find(a => a.places.includes(pid)); }
  function areaCenter(a) {
    const ps = a.places.map(p => T().places[p]);
    return { lat: ps.reduce((s, p) => s + p.lat, 0) / ps.length, lon: ps.reduce((s, p) => s + p.lon, 0) / ps.length };
  }
  function areaDays(a) {
    const ds = new Set();
    T().items.forEach(it => { [it.place, it.from, it.to].forEach(p => { if (p && a.places.includes(p)) ds.add(it.d); }); });
    return [...ds].sort();
  }

  // 큰길 · 이동 경로: data/roads/<코드>.js (OpenStreetMap 가공, 빌드 때 경로를 미리 계산) — 처음 볼 때만 불러온다
  const roadsKey = () => T().roads || T()._code;
  const roads = () => (window.TRIP_ROADS || {})[roadsKey()];
  const roadLoads = {};
  function loadRoads(key) {
    const k = key || roadsKey();
    if (!k || (window.TRIP_ROADS || {})[k]) return Promise.resolve(!!k);
    return roadLoads[k] = roadLoads[k] || new Promise(res => {
      const s = document.createElement("script"); s.src = `data/roads/${k}.js?v=${window.SiteVersion}`;
      s.onload = () => res(true); s.onerror = () => res(false); document.head.appendChild(s);
    });
  }
  function movePath(it) {
    const pl = T().places, seq = [it.from, it.via, it.to].filter(Boolean);
    const r = roads() && roads().routes[seq.join(">")];
    return r || seq.map(p => [pl[p].lon, pl[p].lat]);
  }
  const SRC = () => "出典：国土数値情報（行政区域データ）国土交通省 · 加工" + (roads() ? " / 道路 © OpenStreetMap contributors" : "");

  function create(el, options) {
    options = options || {};
    AREAS = AREAS_OF();
    const state = { mode: "svg", day: null, car: null, focus: null, legend: true, full: false };
    el.classList.add("map-card");
    el.innerHTML = `
      <div class="map-body">
        <svg class="map" role="img" aria-label="일정 지도"></svg>
        <div class="leaflet-host" hidden></div>
        <div class="map-src">出典：国土数値情報（行政区域データ）国土交通省 · 加工</div>
        <div class="map-ctrl">
          <button class="icon-btn" data-m="full" title="전체 화면" aria-label="전체 화면">${Shell.icon("maximize")}</button>
          <button class="icon-btn" data-m="api" title="실제 지도 (OpenStreetMap)" aria-label="실제 지도">${Shell.icon("layers")}</button>
          <button class="icon-btn" data-m="legend" title="범례" aria-label="범례">${Shell.icon("info")}</button>
          <button class="icon-btn" data-m="zin" title="확대" aria-label="확대">${Shell.icon("plus")}</button>
          <button class="icon-btn" data-m="zout" title="축소" aria-label="축소"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg></button>
          <button class="icon-btn" data-m="reset" title="처음으로" aria-label="처음으로">${Shell.icon("rotate-ccw")}</button>
        </div>
        <div class="map-tip"></div>
        <div class="map-legend">${T().dateLabels.map((l, i) => `<div><i style="background:${Shell.dayColor(i + 1).mid}"></i>${i + 1}일차 ${l}</div>`).join("")}
          <div><i style="background:var(--fg);height:10px;width:10px;border-radius:50%"></i>현재 위치</div></div>
      </div>`;
    const svg = el.querySelector("svg.map");
    const tip = el.querySelector(".map-tip");
    const host = el.querySelector(".leaflet-host");
    let leaflet = null, lLayers = null;

    el.querySelector(".map-ctrl").addEventListener("click", e => {
      const b = e.target.closest("[data-m]"); if (!b) return;
      const m = b.dataset.m;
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
    document.addEventListener("keydown", e => { if (e.key === "Escape" && state.full) el.querySelector('[data-m="full"]').click(); });
    new ResizeObserver(() => { if (state.mode === "svg") drawSvg(); else if (leaflet) leaflet.invalidateSize(); }).observe(el.querySelector(".map-body"));

    /* ---------- 확대 · 이동 (행정구역 보기) — 휠 · 두 손가락 · 끌기 · +/- 버튼. 글자 · 점 크기는 그대로 ---------- */
    const view = { z: 1, tx: 0, ty: 0 };
    let raf = 0, dragged = false;
    const redrawSoon = () => { if (!raf) raf = setTimeout(() => { raf = 0; drawSvg(); }, 16); };
    function zoomAt(px, py, f) {
      const z = Math.min(40, Math.max(1, view.z * f)); f = z / view.z;
      view.tx = px - (px - view.tx) * f; view.ty = py - (py - view.ty) * f; view.z = z;
      if (z === 1) { view.tx = 0; view.ty = 0; }
      redrawSoon();
    }
    svg.addEventListener("wheel", e => {
      if (state.mode !== "svg") return;
      e.preventDefault(); const r = svg.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    const ptrs = new Map(); let pinch = null;
    svg.addEventListener("pointerdown", e => { ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); dragged = false; if (ptrs.size === 2) pinch = null; });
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
    function projector(W, H) {
      const BBOX = BB(), pad = 28, k = Math.cos(((BBOX.s + BBOX.n) / 2) * Math.PI / 180);
      const bw = (BBOX.e - BBOX.w) * k, bh = BBOX.n - BBOX.s;
      const sc = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
      const ox = (W - bw * sc) / 2, oy = (H - bh * sc) / 2;
      return (lat, lon) => [(ox + (lon - BBOX.w) * k * sc) * view.z + view.tx, (oy + (BBOX.n - lat) * sc) * view.z + view.ty];
    }

    function drawSvg() {
      const W = svg.clientWidth || 800, H = svg.clientHeight || 550;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      const P = projector(W, H);
      const pt = p => P(p.lat, p.lon);
      let out = `<rect class="map-sea" x="0" y="0" width="${W}" height="${H}"/>`;
      // 외곽선
      // 지나가기만 하는 현(예: 1208의 도쿄)도 땅으로 보이게, 화면 범위에 걸치는 도도부현을 모두 그린다
      const bx = BB(), inB = ([x, y]) => x > bx.w - 0.5 && x < bx.e + 0.5 && y > bx.s - 0.5 && y < bx.n + 0.5;
      const prefs = Object.keys(window.JAPAN_PREFS || {}).filter(c => window.JAPAN_PREFS[c].rings.some(r => r.some(inB)));
      out += prefs.flatMap(c => (window.JAPAN_PREFS[c] || { rings: [] }).rings).map(r => `<path class="map-land" d="M${r.map(([x, y]) => P(y, x).map(v => v.toFixed(1)).join(",")).join("L")}Z"/>`).join("");
      // 바다 이름 (방향 잡기용)
      const lbl = (lat, lon, t, cls) => { const [x, y] = P(lat, lon); return `<text class="map-label ${cls || "small"}" x="${x}" y="${y}" text-anchor="middle">${t}</text>`; };
      (T().mapLabels || []).forEach(([la, lo, t]) => { out += lbl(la, lo, t, "small"); });

      // 큰길 (고속 · 국도 · 주요지방도) — 굵은 길이 위로 오게 p → t → m 순서
      const rd = roads();
      if (rd) out += roadPaths(rd, (lon, lat) => P(lat, lon));

      // 동선 — 도로 자료가 있으면 큰길을 따라, 없으면 직선
      T().items.filter(it => it.kind === "move").forEach(it => {
        const c = Shell.dayColor(it.d);
        const pts = movePath(it).map(([lon, lat]) => P(lat, lon));
        const dim = state.day && state.day !== it.d;
        out += `<polyline points="${pts.map(p => p.map(v => v.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="${c.mid}" stroke-width="${dim ? 3 : 4.5}" stroke-linecap="round" stroke-linejoin="round" opacity="${dim ? 0.4 : 0.95}"/>`;
      });

      // 지역 표시
      AREAS.forEach((a, i) => {
        const days = areaDays(a);
        const on = !state.day || days.includes(state.day);
        const [x, y] = pt(areaCenter(a));
        const c = Shell.dayColor(state.day && days.includes(state.day) ? state.day : days[0]);
        const focus = state.focus && a.places.includes(state.focus);
        const r = a.small ? 6 : 10;
        out += `<g class="area" data-area="${a.id}" style="cursor:pointer" opacity="${on ? 1 : 0.55}">
          <circle cx="${x}" cy="${y}" r="${r + (focus ? 6 : 0)}" fill="${c.fill}" stroke="${focus ? "var(--fg)" : c.ink}" stroke-width="${focus ? 3 : 2}"/>
          ${a.small ? "" : `<text x="${x}" y="${y + 4}" text-anchor="middle" font-size="11" font-weight="800" fill="${c.ink}" style="pointer-events:none">${i + 1}</text>`}
          <text class="map-label" x="${x + r + 6}" y="${y + 4}">${a.name}</text>
        </g>`;
      });
      // 현재 위치 (시뮬레이션 · GPS)
      if (state.car) {
        const [x, y] = pt(state.car);
        out += `<circle cx="${x}" cy="${y}" r="16" fill="var(--fg)" opacity=".15"/><circle cx="${x}" cy="${y}" r="7" fill="var(--fg)" stroke="var(--surface)" stroke-width="3"/>`;
      }
      svg.innerHTML = out;
      svg.querySelectorAll(".area").forEach(g => {
        const a = AREAS.find(x => x.id === g.dataset.area);
        g.addEventListener("mouseenter", () => { tip.style.display = "block"; tip.textContent = `${a.name} · ${areaDays(a).map(d => d + "일차").join(", ")}`; });
        g.addEventListener("mouseleave", () => { tip.style.display = "none"; });
        g.addEventListener("click", () => options.onPick && options.onPick(a.places[0], a));
      });
    }

    /* ---------- 지도 API 보기 (Leaflet + OSM) ---------- */
    function loadLeaflet() {
      if (window.L) return Promise.resolve();
      return new Promise((res, rej) => {
        const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.appendChild(css);
        const s = document.createElement("script"); s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s);
      });
    }
    function drawApi(fit) {
      loadLeaflet().then(() => {
        if (!leaflet) {
          leaflet = L.map(host, { zoomControl: true, attributionControl: true });
          L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap contributors" }).addTo(leaflet);
          lLayers = L.layerGroup().addTo(leaflet);
          fit = true;
        }
        lLayers.clearLayers();
        const pl = T().places;
        T().items.filter(it => it.kind === "move").forEach(it => {
          const dim = state.day && state.day !== it.d;
          L.polyline(movePath(it).map(([lon, lat]) => [lat, lon]),
            { color: getComputedStyle(document.documentElement).getPropertyValue(`--sp${Shell.dayColor(it.d).p}-m`).trim(), weight: dim ? 3 : 5, opacity: dim ? 0.4 : 0.9 }).addTo(lLayers);
        });
        const bounds = [];
        Object.entries(pl).forEach(([id, p]) => {
          if (p.offmap) return;
          const days = T().items.filter(it => [it.place, it.from, it.to].includes(id)).map(it => it.d);
          const dimP = state.day && !days.includes(state.day);
          bounds.push([p.lat, p.lon]);
          L.circleMarker([p.lat, p.lon], { radius: id === state.focus ? 11 : dimP ? 6 : 8, color: "#fff", weight: 2, opacity: dimP ? 0.5 : 1, fillColor: getComputedStyle(document.documentElement).getPropertyValue(`--sp${Shell.dayColor(days[0] || 1).p}-d`).trim(), fillOpacity: dimP ? 0.45 : 1 })
            .bindTooltip(`${Shell.placeName(p)}${p.tbd ? " (" + p.tbd + ")" : ""}`).addTo(lLayers)
            .on("click", () => options.onPick && options.onPick(id, areaOf(id)));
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
      el.querySelector(".map-src").textContent = api ? "" : SRC();
      if (api) drawApi(fit); else drawSvg();
    }

    redraw();
    loadRoads().then(ok => { if (ok && el.isConnected) redraw(); });
    return {
      update(o) { const dayChanged = "day" in o && o.day !== state.day; Object.assign(state, o); redraw(dayChanged); },
      get state() { return state; }
    };
  }

  // 도로선(p·t·m) SVG 경로 — 지도 화면(overview)에서도 같이 쓴다. P(lon, lat) → [x, y]
  function roadPaths(rd, P) {
    return ["p", "t", "m"].map(c => {
      const d = rd.lines.filter(l => l[0] === c).map(l => "M" + l[1].map(q => P(q[0], q[1]).map(v => v.toFixed(1)).join(",")).join("L")).join("");
      return d ? `<path class="map-road ${c}" d="${d}"/>` : "";
    }).join("");
  }

  return { create, get AREAS() { return AREAS_OF(); }, areaOf, loadRoads, roadPaths, movePath };
})();
