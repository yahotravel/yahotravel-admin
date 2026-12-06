/**
 * @file js/views/tc.js
 * @description TC(인솔자) 화면 — 휴대폰에서 한 손으로 보는 것을 기준으로 만든다.
 *   하위 화면: 지금(실시간 · 시뮬레이션) | 일정 · 지도 | 고객 | 긴급
 *   - 지금: 현재 시각(JST) 또는 시뮬레이션 시각으로 지금 할 일 · 다음 일정 · 다음 이동(남은 거리 · 도착 시각 · 길 안내)
 *   - 일정 · 지도: 지도와 전체 일정. 일정 줄마다 구글맵(이동은 길 안내) 버튼
 *   - 고객: 이름 · 전화(누르면 바로 걸기) · 객실 · 식이 · 비상연락 (여권번호는 관리자만 — TC 화면에 없음)
 *   - 긴급: 항공편 · 보험사 · 현지 전화 (+81 국제 번호로 바로 걸기)
 *   같은 정보를 여러 하위 화면에 겹쳐 싣지 않는다.
 */
window.TcView = (function () {
  const { esc, icon, toMin, hhmm, dur, haversine, KIND, dayColor, telHref, fmtDate, dirLink, mapsLink } = Shell;
  const DAY = 1440;
  const TODO = {
    meet: "인원 · 여권 소지 확인", task: "여권 · 탑승권 · 수하물 확인", flight: "탑승구 앞 인원 확인 후 탑승",
    move: "출발 전 인원 · 짐 · 안전벨트 확인", visit: "주차 위치 · 다시 모이는 시간 공지 · 미끄럼 주의",
    meal: "식당 예약 · 인원 · 알레르기 확인", hotel: "체크인 · 객실 배정 · 식사 시간 안내", free: "다시 모이는 시간 · 장소 공지"
  };
  const SUBS = [["now", "clock", "지금"], ["schedule", "map", "일정"], ["people", "users", "고객"], ["sos", "phone", "긴급"]];

  function subnav(plan, cur) {
    return `<nav class="subnav">${SUBS.map(([id, ic, l]) => `<a href="#/plans/${plan.id}/tc/${id}" class="${id === cur ? "on" : ""} ${id === "sos" ? "sos" : ""}">${icon(ic, "ic-14")}${l}</a>`).join("")}</nav>`;
  }

  async function render(el, plan, sub) {
    sub = SUBS.some(s => s[0] === sub) ? sub : "now";
    const T = plan.itinerary;
    if (!T.items || !T.items.length) { el.innerHTML = subnav(plan, sub) + `<div class="empty">아직 일정이 없습니다</div>`; return; }
    if (sub === "people") return people(el, plan);
    if (sub === "sos") return sos(el, plan);
    return live(el, plan, sub);
  }

  /* ---------- 지금 · 일정 지도 (시뮬레이션) ---------- */
  function live(el, plan, sub) {
    const T = plan.itinerary, PL = T.places;
    const ITEMS = T.items.map((it, i) => ({ ...it, i, a: (it.d - 1) * DAY + toMin(it.s), b: (it.d - 1) * DAY + toMin(it.e) }));
    const END = ITEMS[ITEMS.length - 1].b, NDAYS = T.dates.length;
    const SKEY = "yaho_tc_sim_" + plan.code;
    let st = { mode: "sim", t: ITEMS[0].a - 20, speed: 300 };
    try { Object.assign(st, JSON.parse(localStorage.getItem(SKEY) || "{}")); } catch (e) { /* 기본값 */ }
    let playing = false, timer = null, liveTimer = null, gpsPos = null, gpsWatch = null, map = null;

    el.innerHTML = subnav(plan, sub) + `
      <div class="card simbar" id="simbar" data-mode="sim">
        <span class="seg" id="mode-seg"><button data-mode="live">실시간</button><button data-mode="sim">시뮬레이션</button></span>
        <span class="clock" id="clock"></span>
        <span class="grp sim-only seg" id="day-seg">${T.dateLabels.map((l, i) => `<button data-d="${i + 1}">${i + 1}일</button>`).join("")}</span>
        <input class="sim-only" type="range" id="t-range" min="0" max="1439" step="5" aria-label="시각">
        <span class="grp sim-only">
          <button class="icon-btn" id="prev" title="이전 일정" aria-label="이전 일정">${icon("skip-back")}</button>
          <button class="icon-btn" id="play" title="재생" aria-label="재생"></button>
          <button class="icon-btn" id="next" title="다음 일정" aria-label="다음 일정">${icon("skip-forward")}</button></span>
        <span class="seg sim-only" id="speed-seg"><button data-sp="60">×60</button><button data-sp="300">×300</button><button data-sp="900">×900</button></span>
        <button class="btn sm" id="gps" title="휴대폰 위치로 다음 장소까지 직선거리 계산">${icon("locate", "ic-14")} 내 위치</button>
      </div>
      ${sub === "now" ? `<div class="now-grid">
          <div class="grid" style="gap:12px"><div class="card now-card" id="cur"></div><div class="card now-card" id="mv"></div><div class="card now-card" id="nxt"></div></div>
          <div class="grid" style="gap:12px"><div class="card" id="today"></div><div id="map" class="now-map"></div></div></div>`
        : `<div class="full-grid"><div id="map"></div><div class="card side" id="all-days"></div></div>`}`;

    const $ = s => el.querySelector(s);
    function liveT() {
      const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
      const g = k => parts.find(p => p.type === k).value;
      const date = `${g("year")}-${g("month")}-${g("day")}`, min = (+g("hour") % 24) * 60 + +g("minute");
      return { t: Math.round((Date.parse(date) - Date.parse(T.dates[0])) / 86400000) * DAY + min, min };
    }
    const curT = () => st.mode === "live" ? liveT().t : st.t;
    function along(it, f) {
      const pts = [it.from, it.via, it.to].filter(Boolean).map(p => PL[p]);
      const segs = []; let tot = 0;
      for (let i = 1; i < pts.length; i++) { const l = haversine(pts[i - 1], pts[i]); segs.push(l); tot += l; }
      let goal = tot * f;
      for (let i = 0; i < segs.length; i++) {
        if (goal <= segs[i] || i === segs.length - 1) { const k = segs[i] ? Math.min(1, goal / segs[i]) : 0; return { lat: pts[i].lat + (pts[i + 1].lat - pts[i].lat) * k, lon: pts[i].lon + (pts[i + 1].lon - pts[i].lon) * k }; }
        goal -= segs[i];
      }
      return pts[pts.length - 1];
    }
    function situation(t) {
      const cur = ITEMS.find(x => x.a <= t && t < x.b) || null;
      const next = ITEMS.find(x => x.a > t && (!cur || x.i > cur.i)) || null;
      const prev = [...ITEMS].reverse().find(x => x.b <= t) || null;
      const nextMove = cur && (cur.kind === "move" || cur.kind === "flight") ? cur : ITEMS.find(x => x.a > t && (x.kind === "move" || x.kind === "flight")) || null;
      let pos = null, frac = 0;
      if (cur && cur.kind === "move") { frac = (t - cur.a) / (cur.b - cur.a); pos = along(cur, frac); }
      else if (cur && cur.kind === "flight") frac = (t - cur.a) / (cur.b - cur.a);
      else { const ref = cur || prev, pid = ref ? (ref.place || ref.to) : null; pos = pid && PL[pid] && !PL[pid].offmap ? PL[pid] : null; }
      return { cur, next, prev, nextMove, pos, frac };
    }
    const until = m => m <= 0 ? "지금" : m < 60 ? `${Math.round(m)}분 뒤` : `${dur(m)} 뒤`;

    function draw() {
      if (!el.isConnected) return dispose();
      const t = curT(), d = Math.min(NDAYS, Math.max(1, Math.floor(t / DAY) + 1)), tm = ((t % DAY) + DAY) % DAY;
      $("#simbar").dataset.mode = st.mode;
      el.querySelectorAll("#mode-seg button").forEach(b => b.classList.toggle("on", b.dataset.mode === st.mode));
      el.querySelectorAll("#speed-seg button").forEach(b => b.classList.toggle("on", +b.dataset.sp === st.speed));
      el.querySelectorAll("#day-seg button").forEach(b => b.classList.toggle("on", +b.dataset.d === d));
      $("#play").innerHTML = icon(playing ? "pause" : "play"); $("#play").classList.toggle("on", playing);
      if (document.activeElement !== $("#t-range")) $("#t-range").value = tm;
      if (st.mode === "live") {
        const L = liveT();
        $("#clock").innerHTML = L.t < 0 ? `${hhmm(L.min)} <span class="muted" style="font-size:13px">JST · 출발 D-${Math.ceil(-L.t / DAY)}</span>` : L.t > END ? `${hhmm(L.min)} <span class="muted" style="font-size:13px">행사 종료</span>` : `${d}일차 ${hhmm(tm)} JST`;
      } else $("#clock").textContent = `${T.dateLabels[d - 1]} ${hhmm(tm)}`;

      const S = situation(t), here = gpsPos || S.pos;
      const nowRef = { d: Math.floor(t / DAY) + 1, min: tm };
      if (sub === "now") {
        const cur = S.cur;
        $("#cur").innerHTML = cur ? `<div class="kicker">${icon(KIND[cur.kind][0], "ic-14")} 지금 · ${KIND[cur.kind][1]} <span class="badge p${dayColor(cur.d).p}">${cur.d}일차</span></div>
          <div class="big">${esc(cur.title)}</div>
          <div class="meta">${cur.s} – ${cur.e} · ${until(cur.b - t).replace("뒤", "남음")}${cur.place ? " · " + esc(PL[cur.place].name) : ""}</div>
          <div class="bar"><span style="width:${((t - cur.a) / (cur.b - cur.a) * 100).toFixed(1)}%"></span></div>
          ${cur.note ? `<div class="note-box" style="margin-top:10px">${esc(cur.note)}</div>` : ""}<ul class="todo"><li>${TODO[cur.kind]}</li></ul>`
          : `<div class="kicker">${icon("clock", "ic-14")} 지금</div><div class="big">${t < 0 ? "출발 전" : t > END ? "행사 종료 — 수고하셨습니다" : "일정 사이 · 자유 / 휴식"}</div>
             <div class="meta">${S.prev ? "직전: " + esc(S.prev.title) + " (" + S.prev.e + " 종료)" : ""}</div>`;
        const nx = S.next;
        $("#nxt").innerHTML = nx ? `<div class="kicker">${icon("skip-forward", "ic-14")} 다음 · ${KIND[nx.kind][1]}</div><div class="big">${esc(nx.title)}</div>
          <div class="meta"><b style="color:var(--fg)">${nx.d !== d ? nx.d + "일차 " : ""}${nx.s}</b> 시작 · ${until(nx.a - t)}${nx.place ? " · " + esc(PL[nx.place].name) : ""}</div>
          <ul class="todo"><li>${TODO[nx.kind]}</li>${nx.note ? `<li>${esc(nx.note)}</li>` : ""}</ul>` : `<div class="kicker">다음</div><div class="big">남은 일정 없음</div>`;
        const mv = S.nextMove;
        if (mv && mv.kind === "move") {
          const to = PL[mv.to], moving = S.cur === mv;
          const left = moving ? mv.km * (1 - S.frac) : mv.km, eta = moving ? mv.b - t : mv.min;
          const straight = here ? haversine(here, to) : null;
          $("#mv").innerHTML = `<div class="kicker">${icon("car", "ic-14")} ${moving ? "이동 중" : "다음 이동"} · ${mv.d !== d ? mv.d + "일차 " : ""}${mv.s} 출발</div>
            <div class="big">${esc(PL[mv.from].name)} → ${esc(to.name)}</div>
            ${mv.via || mv.note ? `<div class="meta">${mv.via ? esc(PL[mv.via].name) + " 경유 · " : ""}${esc(mv.note || "")}</div>` : ""}
            <div class="stat-row">
              <div class="stat"><div class="v">${left.toFixed(left < 10 ? 1 : 0)}km</div><div class="l">${moving ? "남은 도로 거리" : "도로 거리"}</div></div>
              <div class="stat"><div class="v">${moving ? hhmm(((mv.b % DAY) + DAY) % DAY) : dur(eta)}</div><div class="l">${moving ? "도착 예정 (" + dur(eta) + ")" : "소요"}</div></div>
              <div class="stat"><div class="v">${straight == null ? "—" : straight.toFixed(1) + "km"}</div><div class="l">${gpsPos ? "내 위치에서 직선" : "현재 지점에서 직선"}</div></div></div>
            <div class="row-actions" style="margin-top:10px"><a class="btn primary" target="_blank" rel="noopener" href="${dirLink(to)}">${icon("navigation", "ic-14")} 구글맵 길 안내</a>
              ${to.addr ? `<span class="muted" style="font-size:12px">${esc(to.addr)}</span>` : ""}</div>`;
        } else if (mv && mv.kind === "flight") {
          $("#mv").innerHTML = `<div class="kicker">${icon("plane", "ic-14")} ${S.cur === mv ? "비행 중" : "다음 항공"} · ${mv.s} 출발</div><div class="big">${esc(mv.title)}</div>
            <div class="meta">${S.cur === mv ? "도착까지 " + dur(mv.b - t) : "탑승 수속은 출발 2시간 전부터"}</div>`;
        } else $("#mv").innerHTML = `<div class="kicker">이동</div><div class="big">남은 이동 없음</div>`;
        $("#today").innerHTML = Itin.day(d, { now: nowRef, links: true });
      } else {
        $("#all-days").innerHTML = T.dates.map((_, i) => Itin.day(i + 1, { now: nowRef, links: true })).join("");
        const nowLi = el.querySelector("#all-days li.now");
        if (nowLi && playing) nowLi.scrollIntoView({ block: "nearest" });
      }
      const nx = S.next;
      map.update({ day: sub === "now" ? d : null, car: here ? { lat: here.lat, lon: here.lon } : null, focus: nx ? (nx.place || nx.to) : null });
      try { localStorage.setItem(SKEY, JSON.stringify({ mode: st.mode, t: st.t, speed: st.speed })); } catch (e) { /* 무시 */ }
    }

    function play() {
      playing = true;
      timer = setInterval(() => {
        st.t += st.speed * 0.25 / 60;
        const dEnd = Math.max(...ITEMS.filter(x => x.d === Math.floor(st.t / DAY) + 1).map(x => x.b), 0);
        if (st.t > dEnd + 30) { const n = ITEMS.find(x => x.a > st.t); if (n) st.t = n.a - 30; }
        if (st.t >= END) { st.t = END; stop(); }
        draw();
      }, 250);
      draw();
    }
    function stop() { playing = false; clearInterval(timer); draw(); }
    function dispose() { clearInterval(timer); clearInterval(liveTimer); if (gpsWatch != null && navigator.geolocation) navigator.geolocation.clearWatch(gpsWatch); }

    $("#mode-seg").onclick = e => { const b = e.target.closest("button"); if (!b) return; st.mode = b.dataset.mode; stop(); };
    $("#speed-seg").onclick = e => { const b = e.target.closest("button"); if (!b) return; st.speed = +b.dataset.sp; draw(); };
    $("#day-seg").onclick = e => { const b = e.target.closest("button"); if (!b) return; const f = ITEMS.find(x => x.d === +b.dataset.d); if (f) st.t = f.a - 10; draw(); };
    $("#t-range").oninput = e => { st.t = Math.floor(st.t / DAY) * DAY + +e.target.value; draw(); };
    $("#prev").onclick = () => { const p = [...ITEMS].reverse().find(x => x.a < st.t - 1); if (p) st.t = p.a; draw(); };
    $("#next").onclick = () => { const n = ITEMS.find(x => x.a > st.t); if (n) st.t = n.a; draw(); };
    $("#play").onclick = () => playing ? stop() : play();
    $("#gps").onclick = () => {
      if (!navigator.geolocation) return Shell.toast("이 기기는 위치를 지원하지 않습니다");
      if (gpsWatch != null) { navigator.geolocation.clearWatch(gpsWatch); gpsWatch = null; gpsPos = null; $("#gps").classList.remove("on"); draw(); return; }
      gpsWatch = navigator.geolocation.watchPosition(p => { gpsPos = { lat: p.coords.latitude, lon: p.coords.longitude }; $("#gps").classList.add("on"); draw(); },
        () => Shell.toast("위치를 가져오지 못했습니다 (권한 · 실내)"), { enableHighAccuracy: true, maximumAge: 30000 });
    };
    el.onclick = e => {
      if (e.target.closest("a")) return;
      const li = e.target.closest(".tl li[data-item]"); if (!li || st.mode !== "sim") return;
      st.t = ITEMS[+li.dataset.item].a; draw();
    };
    map = TripMap.create($("#map"), { onPick: (pid, a) => Shell.toast(a ? a.name : PL[pid].name) });
    draw();
    liveTimer = setInterval(() => { if (st.mode === "live") draw(); }, 30000);
    return dispose;
  }

  /* ---------- 고객 ---------- */
  async function people(el, plan) {
    el.innerHTML = subnav(plan, "people") + `<div class="muted">불러오는 중…</div>`;
    let list = [];
    try { list = await Store.members(plan.id); } catch (e) { el.innerHTML = subnav(plan, "people") + `<div class="note-box warn">명단을 불러오지 못했습니다: ${esc(e.message)}</div>`; return; }
    const T = plan.itinerary;
    const rooms = {};
    list.forEach(m => { const k = m.room_label || "미배정"; (rooms[k] = rooms[k] || []).push(m); });
    el.innerHTML = subnav(plan, "people") + `
      <div class="spread"><h2 style="margin:0">고객 ${list.length}명</h2>${Store.mode === "demo" ? '<span class="badge est">데모 — 가짜 이름</span>' : ""}</div>
      ${list.length ? `<div class="grid" style="gap:8px;margin-top:10px">${list.map(m => `
        <div class="card" style="padding:12px 14px">
          <div class="spread"><div><span class="nm" style="font-weight:800;font-size:16px">${esc(m.name_ko)}</span>
            ${m.is_leader ? '<span class="badge p1">대표</span>' : ""} ${m.room_label ? `<span class="badge">객실 ${esc(m.room_label)}</span>` : ""}
            <div class="muted" style="font-size:12px">${esc(m.name_en || "")}${m.gender ? " · " + (m.gender === "M" ? "남" : "여") : ""}${m.birth_date ? " · " + m.birth_date.slice(0, 4) + "년생" : ""}</div></div>
            ${m.phone ? `<a class="btn primary" href="${telHref({ tel: "+82" + m.phone.replace(/^0/, "") })}">${icon("phone", "ic-14")} ${esc(m.phone)}</a>` : ""}</div>
          ${m.diet_note ? `<div class="note-box warn" style="margin:8px 0 0">${icon("alert", "ic-14")} ${esc(m.diet_note)}</div>` : ""}
          ${m.emergency_contact || m.note ? `<div class="muted" style="font-size:13px;margin-top:6px">${m.emergency_contact ? "국내 비상연락: " + esc(m.emergency_contact) : ""}${m.note ? " · " + esc(m.note) : ""}</div>` : ""}
        </div>`).join("")}</div>` : `<div class="empty" style="margin-top:10px">명단이 아직 없습니다 (관리자가 입력)</div>`}
      <h2>객실</h2>
      <div class="grid g2">${Object.entries(rooms).sort().map(([k, ms]) => `<div class="card"><b>객실 ${esc(k)}</b> <span class="muted">${ms.length}명</span><div>${ms.map(m => esc(m.name_ko)).join(", ")}</div></div>`).join("") || '<div class="muted">—</div>'}</div>
      ${(T.rooms || []).length ? `<details style="margin-top:10px" class="card"><summary><b>호텔 예약번호</b></summary>${T.rooms.map(h => `<div style="margin-top:8px"><b>${h.night}박 · ${esc(T.places[h.hotel].name)}</b>
        ${h.list.map(r => `<div class="spread" style="font-size:13px;border-top:1px solid var(--line);padding:3px 0"><span style="font-family:var(--font-mono)">${esc(r.no)}</span><span>${r.pax}인${r.guide ? " · 인솔" : ""}</span></div>`).join("")}</div>`).join("")}</details>` : ""}`;
  }

  /* ---------- 긴급 ---------- */
  function sos(el, plan) {
    const T = plan.itinerary, ins = T.insurance || {};
    const cc = (c) => CustomerView.callCard(c.role, c.tel, telHref(c), [c.intl && c.intl !== c.tel ? c.intl : "", c.note].filter(Boolean).join(" · "));
    const grp = g => (T.contacts || []).filter(c => (c.group || "local") === g);
    el.innerHTML = subnav(plan, "sos") + `
      <div class="sos-sec">항공</div>
      <div class="grid g2">${(T.flights || []).map(f => `<div class="card">
        <div class="spread"><b style="font-size:18px">${esc(f.no)}</b><span class="muted" style="font-size:13px">${f.team ? esc(f.team) + " · " : ""}${esc(f.airline || "")} · ${fmtDate(f.date, true)}</span></div>
        <div class="flight-card" style="margin-top:6px"><div><div class="t">${f.dep}</div>${esc(f.from)}</div><div class="muted">${icon("plane")}</div><div><div class="t">${f.arr}</div>${esc(f.to)}</div></div>
        <a class="btn sm" style="margin-top:8px" target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(f.no + " flight status")}">${icon("external", "ic-14")} 운항 상태</a></div>`).join("")}</div>
      <div class="sos-sec">여행자보험</div>
      ${CustomerView.callCard(ins.company ? ins.company + " " + (ins.label || "해외 긴급지원") : "보험사 미입력", ins.phone, ins.phone ? telHref(ins) : null, ins.phone ? (ins.policy ? "증권번호 " + ins.policy : "24시간") : (ins.note || "관리자 화면 › 일정 자료에서 입력"))}
      <div class="sos-sec">회사</div><div class="grid g2">${grp("company").map(cc).join("")}</div>
      <div class="sos-sec">현지 (차량 · 호텔)</div><div class="grid g2">${grp("local").map(cc).join("")}</div>
      <div class="sos-sec">일본 긴급</div><div class="grid g3">${grp("emergency").map(cc).join("")}</div>
      <p class="muted" style="font-size:12px">전화 버튼은 국제 번호(+81 · +82)로 걸립니다 — 한국 휴대폰 로밍 · 일본 유심 모두 그대로 연결됩니다.</p>`;
  }

  return { render };
})();
