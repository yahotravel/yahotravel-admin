/**
 * @file js/views/tc.js
 * @description 참가자 화면 (TC · 고객) — 휴대폰에서 한 손으로 보는 것을 기준으로 만든다.
 *   플랜 탭(탭 줄은 app.js 가 그린다): 지금(모두) | 고객정보(TC) | 일정(모두) | 긴급 · 서류(모두)
 *     고객 안내 탭은 customer.js, 홍보물 탭은 promo.js.
 *   고객으로 로그인하면 TC 할 일 · 내부 일정(task) · TC 전용 연락처 · TC 서류가 오지 않는다 (DB 함수 get_my_plans)
 *   - 지금(now): 실제 시각(JST)만 (시뮬레이션 없음) — 가장 가까운 일정 · 다음 이동 · 지도를 한 화면에. 수속 안내는 수속이 필요한 일정에만
 *   - 일정(schedule): 재생 막대 · 지도 · 전체 일정. 일정 줄마다 구글맵(이동은 길 안내) 버튼
 *   - 고객정보(people): 이름 · 전화(누르면 바로 걸기) · 객실 · 식이 · 비상연락 (여권번호는 관리자만 — TC 화면에 없음)
 *   - 긴급 · 서류(sos): 현장 서류 · 항공편 · 보험사 · 현지 전화 (+81 국제 번호로 바로 걸기)
 *   같은 정보를 여러 하위 화면에 겹쳐 싣지 않는다.
 *   TcView.render 는 화면을 떠날 때 부를 치우기 함수(타이머 · 위치 추적 · 지도 · 리스너)를 돌려준다.
 */
window.TcView = (function () {
  const { esc, icon, toMin, hhmm, dur, haversine, kindOf, dayColor, telHref, fmtDate, dirLink, mapsLink } = Shell;
  const DAY = 1440;
  const TODO = {
    meet: "인원 · 여권 소지 확인", task: "여권 · 탑승권 · 수하물 확인", flight: "탑승구 앞 인원 확인 후 탑승",
    move: "출발 전 인원 · 짐 · 안전벨트 확인", visit: "주차 위치 · 다시 모이는 시간 공지 · 미끄럼 주의",
    meal: "식당 예약 · 인원 · 알레르기 확인", hotel: "체크인 · 객실 배정 · 식사 시간 안내", free: "다시 모이는 시간 · 장소 공지"
  };
  /* 수속이 필요한 일정 (집결 · 공항 수속 · 항공 · 체크인 · 렌터카 인수 등) — 지금 탭에서 이런 일정에만 수속 안내를 붙인다 */
  const PROC_RE = /수속|심사|세관|체크인|체크아웃|인수|반납|집결|탑승/;
  const needsProc = it => ["meet", "task", "flight", "hotel"].includes(it.kind) || PROC_RE.test(it.title || "");
  function procText(it) {
    const t = it.title || "", out = [];
    if (/입국|세관/.test(t)) out.push("여권 · Visit Japan Web QR (입국 · 세관) 준비");
    else if (/출국|탑승 수속/.test(t)) out.push(Store.isCustomer() ? "여권 · 탑승권 · 위탁 수하물 준비" : "여권 · 탑승권 · 수하물 인원별 확인");
    if (/인수/.test(t)) out.push("차량 흠집 사진 · 연료 · 비상연락처 확인");
    if (/반납/.test(t)) out.push("연료 가득 · 두고 내린 짐 확인");
    if (/체크아웃/.test(t)) out.push(Store.isCustomer() ? "객실 열쇠 반납 · 두고 온 물건 확인" : "객실 열쇠 · 미니바 정산 확인");
    if (out.length) return out.join(" / ");
    return Store.isCustomer() ? CUST_PROC[it.kind] || "인솔자 안내에 따라 진행합니다" : TODO[it.kind] || "인원 확인";
  }
  const CUST_PROC = { meet: "여권 지참 · 집결 시간 엄수", flight: "여권 · 탑승권 준비, 인솔자 안내에 따라 탑승", hotel: "체크인 · 객실 열쇠 받기 · 식사 시간 확인", task: "여권 · 탑승권 · 수하물 준비" };

  async function render(el, plan, sub) {
    const T = plan.itinerary;
    if (sub === "people") return people(el, plan);
    if (sub === "sos") return sos(el, plan);
    sub = sub === "schedule" ? "schedule" : "now";
    if (!T.items || !T.items.length) { el.innerHTML = `<div class="empty">아직 일정이 없습니다</div>`; return; }
    return live(el, plan, sub);
  }

  /* ---------- 지금 · 일정 지도 (시뮬레이션) ---------- */
  function live(el, plan, sub) {
    const T = plan.itinerary, PL = T.places;
    const ITEMS = T.items.map((it, i) => ({ ...it, i, a: (it.d - 1) * DAY + toMin(it.s), b: (it.d - 1) * DAY + toMin(it.e) }));
    const END = ITEMS[ITEMS.length - 1].b, NDAYS = T.dates.length;
    const CUST = Store.isCustomer();
    const NOW = sub === "now"; // 지금 탭: 시뮬레이션 없이 실제 시각(JST)만 — 가장 가까운 일정 · 다음 이동 · 지도를 한 화면에
    // 일정 탭: 평소에는 지금 시각을 따라가고(live), 사용자가 이전 · 다음 · 날짜 · 재생을 누르면 그 시각을 보여 준다(sim).
    //   고정(pin)하지 않으면 손을 뗀 뒤 설정한 초(기본 10초)가 지나면 다시 지금으로 돌아온다.
    //   재생: 일정마다 설정한 초(기본 3초)씩 머물며 다음 일정으로 — 재생 → ×2 → ×4 → 중지
    let st = { mode: "live", t: 0, pin: false, lvl: 0, lastAct: 0 };
    const ACT_EVENTS = ["pointerdown", "wheel", "keydown", "touchstart"];   // 손을 댔는지 알아보는 이벤트 — 떠날 때 거둔다
    const SPEEDS = [0, 1, 2, 4];
    let playing = false, timer = null, liveTimer = null, gpsPos = null, gpsWatch = null, map = null;
    const cfg = () => { const c = Shell.readSettings ? Shell.readSettings() : {}; return { dwell: c.dwell || 3, snap: c.snapBack || 10 }; };
    const DOCS = (T.docs || []).filter(d => d && d.title && (!CUST || d.audience === "all"));
    // 일정 제목에 서류 제목의 첫 낱말(입국 · 세관 · 온천 · 방문 …)이 들어 있으면 그 서류를 바로 열 수 있게 한다
    const docsFor = it => DOCS.map((d, i) => [d, i]).filter(([d]) => { const k = d.title.split(/[\s·()]/)[0]; return k.length >= 2 && (it.title || "").includes(k); });

    el.innerHTML = NOW ? `<div class="now2">
        <div class="now-side">
          <div class="now-clock"><span class="clock" id="clock"></span>
            <button class="btn sm" id="gps" title="휴대폰 위치로 다음 장소까지 직선거리 계산">${icon("locate", "ic-14")} 내 위치</button></div>
          <div class="card now-card" id="cur"></div>
          <div class="card now-card" id="mv"></div>
        </div>
        <div id="map" class="now-map"></div></div>` : `
      <div class="full-grid"><div id="map"></div><div class="card side list-box" id="all-days"></div></div>`;
    // 재생 막대(날짜 · 이전 · 재생 · 다음 · 지금 · 고정): PC는 지도 위 그대로, 휴대폰(960px 이하)만 헤더 설정 창(톱니) 안에. 헤더에 「지도 고정」(일정 탭)
    const bar = document.createElement("div");   // 재생 막대를 잠시 담는 그릇 (막대 자체는 sbar — 설정 창으로 옮겨 다닌다)
    if (!NOW) { bar.innerHTML = `<div class="card simbar2" id="simbar">
        <div class="sb-title"><button class="sb-date" id="sb-date" title="날짜 바꾸기"></button><span class="sb-name" id="sb-name"></span></div>
        <div class="sb-btns">
          <button class="icon-btn" id="prev" title="이전 일정" aria-label="이전 일정">${icon("skip-back")}</button>
          <button class="icon-btn sb-play" id="play" title="재생" aria-label="재생"></button>
          <button class="icon-btn" id="next" title="다음 일정" aria-label="다음 일정">${icon("skip-forward")}</button>
          <button class="icon-btn" id="tonow" title="현재 일정으로" aria-label="현재 일정으로">${icon("clock")}</button>
          <button class="icon-btn" id="pin" title="고정 (안 하면 잠시 뒤 지금으로 돌아옴)" aria-label="고정">${icon("pin")}</button>
        </div>
        <div class="sb-days" id="sb-days" hidden>${T.dates.map((dt, i) => `<button data-d="${i + 1}">${esc(T.dateLabels[i] || dt)} · ${i + 1}일차</button>`).join("")}</div>
      </div>`; }
    const sbar = bar.firstElementChild || bar;
    const narrowQ = Shell.mq("drawer");
    function placeBar() {
      if (NOW || !el.isConnected) return;
      if (narrowQ.matches) { Shell.setHeaderExtra(sbar); if (sbar.parentElement === el) sbar.remove(); }
      else { Shell.setHeaderExtra(null); sbar.classList.remove("pop-extra"); const g = el.querySelector(".full-grid"); if (g && sbar.nextElementSibling !== g) g.before(sbar); }
    }
    placeBar();
    narrowQ.addEventListener("change", placeBar);
    Shell.setMapFix(!NOW);

    const $ = s => el.querySelector(s) || (sbar.matches(s) ? sbar : sbar.querySelector(s));
    function liveT() {
      const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
      const g = k => parts.find(p => p.type === k).value;
      const date = `${g("year")}-${g("month")}-${g("day")}`, min = (+g("hour") % 24) * 60 + +g("minute");
      return { t: Math.round((Date.parse(date) - Date.parse(T.dates[0])) / 86400000) * DAY + min, min };
    }
    const curT = () => st.mode === "live" ? liveT().t : st.t;
    // 이동 중 위치: 지도에 그린 도로 경로(data/roads) 위를 따라간다. 경로가 없으면 출발 · 경유 · 도착을 잇는 직선
    function along(it, f) {
      const path = TripMap.movePath(plan, it);
      const pts = path && path.length > 1 ? path.map(([lon, lat]) => ({ lat, lon })) : [it.from, it.via, it.to].filter(Boolean).map(p => PL[p]);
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
      const at = x => x ? (x.kind === "move" ? x.to : x.place || x.to) : null;      // 일정이 끝난 곳
      const from = x => x ? (x.kind === "move" ? x.from : x.place || x.from) : null; // 일정이 시작하는 곳
      const onMap = p => p && PL[p] && !PL[p].offmap;
      if (cur && cur.kind === "move") { frac = (t - cur.a) / (cur.b - cur.a); pos = along(cur, frac); }
      else if (cur && cur.kind === "flight") frac = (t - cur.a) / (cur.b - cur.a);
      else {
        const ref = cur || prev, pid = ref ? at(ref) : null;
        pos = onMap(pid) ? PL[pid] : null;
        // 일정 사이(밤사이 · 자유시간 뒤)에 장소가 바뀌면: 앞 일정이 끝난 뒤 최대 30분 동안 경로를 따라 옮겨 간다
        // (예: 스스키노 자유시간 → 다음 날 호텔 조식 — 밤에 호텔로 돌아가는 길)
        const b = !cur && next && prev ? from(next) : null;
        if (b && onMap(pid) && onMap(b) && pid !== b) {
          const win = Math.min(30, Math.max(1, next.a - prev.b));
          pos = t >= prev.b + win ? PL[b] : along({ from: pid, to: b }, (t - prev.b) / win);
        }
      }
      return { cur, next, prev, nextMove, pos, frac };
    }
    const until = m => m <= 0 ? "지금" : `${dur(m)} 전`;
    const DOW = "일월화수목금토";
    const dateOf = t => { const x = new Date(Date.parse(T.dates[0] + "T00:00:00Z") + Math.floor(t / DAY) * 86400000); return `${String(x.getUTCMonth() + 1).padStart(2, "0")}/${String(x.getUTCDate()).padStart(2, "0")}(${DOW[x.getUTCDay()]})`; };
    // 공항 일정에 붙일 바로가기: 항공편 시각(운항 상태) · 위치 · e티켓
    const isAirport = it => ["meet", "task", "flight"].includes(it.kind) || /공항|탑승|출국|입국|수속/.test(it.title || "") || /공항/.test((PL[it.place] || {}).name || "");
    function airportLinks(it) {
      const date = T.dates[it.d - 1], fl = (T.flights || []).filter(f => f.date === date);
      const p = PL[it.place || it.from];
      const et = DOCS.map((d, i) => [d, i]).filter(([d]) => /e.?티켓|이티켓|항공권|e-?ticket/i.test(d.title));
      const out = fl.map(f => `<a class="chip" target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(f.no + " flight status")}">${icon("plane", "ic-14")} ${esc(f.no)} ${esc(f.dep)}→${esc(f.arr)}${f.team ? " · " + esc(f.team) : ""}</a>`);
      if (p && p.lat) out.push(`<a class="chip" target="_blank" rel="noopener" href="${mapsLink(p)}">${icon("map-pin", "ic-14")} ${esc(Shell.placeName(p))}</a>`);
      et.forEach(([d, i]) => out.push(`<button class="chip" data-doc="${i}">${icon("file-text", "ic-14")} ${esc(d.title)}</button>`));
      if (!et.length && !CUST) out.push(`<span class="chip off">${icon("file-text", "ic-14")} e티켓 미등록</span>`);
      return out.join("");
    }

    // 호텔 일정: 전화 (번호가 없으면 인터넷에서 찾아 연결) · 위치
    const hotelOf = it => it.kind === "hotel" && it.place && PL[it.place] ? it.place : null;
    function hotelLinks(it) {
      const id = hotelOf(it), p = PL[id], c = (T.contacts || []).find(c => c.hotel === id && (c.tel || c.intl)) || {};
      const tel = p.tel || c.tel, href = tel ? telHref({ tel, intl: c.intl || (/^0(?!120)/.test(tel) ? "+81" + tel.slice(1) : tel) }) : null;
      return (href ? `<a class="chip" href="${esc(href)}">${icon("phone", "ic-14")} ${esc(tel)}</a>`
          : `<a class="chip" target="_blank" rel="noopener" href="${Shell.telSearch(p)}">${icon("phone", "ic-14")} 전화번호 찾기</a>`)
        + (p.lat ? `<a class="chip" target="_blank" rel="noopener" href="${mapsLink(p)}">${icon("map-pin", "ic-14")} ${esc(Shell.placeName(p))}</a>` : "");
    }

    /* 일정 목록: 자기 상자 안에서만 스크롤한다 (페이지는 건드리지 않음).
       내용이 바뀔 때만 다시 그리고, 지금 일정이 바뀌면 상자 위쪽으로 올린다.
       사용자가 상자를 만진 뒤 6초 동안은 따라가지 않는다. */
    function setList(box, html) {
      if (!box) return;
      if (!box._wired) {
        box._wired = true;
        const touch = () => { box._userAt = Date.now(); };
        ["wheel", "touchstart", "pointerdown", "keydown"].forEach(ev => box.addEventListener(ev, touch, { passive: true }));
      }
      if (box._html !== html) { box._html = html; box.innerHTML = html; }
      const li = box.querySelector("li.now") || box.querySelector(".tl li:not(.past)");
      const key = li ? li.dataset.item || li.textContent.slice(0, 20) : "";
      if (key === box._key || box.scrollHeight <= box.clientHeight + 2) { box._key = key; return; }
      if (box._userAt && Date.now() - box._userAt < 6000) return;
      box._key = key;
      if (!li) return;
      const top = li.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      box.scrollTo({ top: Math.max(0, top - 36), behavior: playing ? "smooth" : "auto" });
    }

    function draw() {
      if (!el.isConnected) return dispose();
      const t = curT(), d = Math.min(NDAYS, Math.max(1, Math.floor(t / DAY) + 1)), tm = ((t % DAY) + DAY) % DAY;
      const S = situation(t), here = gpsPos || S.pos;
      if (!NOW) {
        // 제목: mm/dd(요일) hh:mm 일정 제목 — 날짜를 누르면 날짜를 바꾼다
        const it = S.cur || S.next;
        $("#sb-date").textContent = `${dateOf(t)} ${hhmm(tm)}`;
        $("#sb-name").textContent = it ? (S.cur ? "" : "다음 · ") + it.title : "일정 끝";
        $("#simbar").classList.toggle("sim", st.mode === "sim");
        const L = st.lvl;
        $("#play").innerHTML = L === 0 ? icon("play") : L === 3 ? icon("stop") : `<b>×${SPEEDS[L + 1]}</b>`;
        $("#play").title = L === 0 ? "재생" : L === 3 ? "중지" : `×${SPEEDS[L + 1]} 빠르게`;
        $("#play").classList.toggle("on", L > 0);
        $("#pin").classList.toggle("on", st.pin);
        $("#tonow").classList.toggle("on", st.mode === "live");
        $("#sb-days").querySelectorAll("button").forEach(b => b.classList.toggle("on", +b.dataset.d === d));
      } else {
        const L = liveT();
        $("#clock").innerHTML = `${dateOf(L.t)} ${hhmm(L.min)} <span class="muted" style="font-size:13px">JST${L.t < 0 ? " · 출발 D-" + Math.ceil(-L.t / DAY) : L.t > END ? " · 행사 종료" : ""}</span>`;
      }
      const nowRef = { d: Math.floor(t / DAY) + 1, min: tm };
      if (NOW) {
        // 가장 가까운 일정: 지금 하는 일정, 없으면 곧 시작할 일정 (이동 · 항공은 아래 "다음 이동" 카드가 맡는다)
        const isMv = x => x.kind === "move" || x.kind === "flight";
        const cur = S.cur && !isMv(S.cur) ? S.cur : null;
        const nx = cur || ITEMS.find(x => x.a > t && !isMv(x)) || null;
        const proc = nx && needsProc(nx) ? procText(nx) : "";
        const docs = nx ? docsFor(nx) : [];
        // 첫 줄: 일정 제목 · n일차 배지 · (오른쪽) 남은 시간. 비고("확정 전 (안)" 등)는 지금 화면에 싣지 않는다
        $("#cur").innerHTML = nx ? `<div class="now-head"><span class="big${Shell.ck(nx.title)}">${esc(nx.title)}</span><span class="badge p${dayColor(nx.d, T.dayPalette).p}">${esc(nx.d)}일차</span>
            <span class="now-left">${cur ? "지금 · " + dur(cur.b - t) + " 남음" : until(nx.a - t)}</span></div>
          <div class="meta">${icon(kindOf(nx.kind)[0], "ic-14")} <b style="color:var(--fg)">${esc(nx.s)} – ${esc(nx.e)}</b>${nx.place && PL[nx.place] ? " · " + esc(Shell.placeName(PL[nx.place])) : ""}</div>
          ${cur ? `<div class="bar"><span style="width:${((t - cur.a) / (cur.b - cur.a) * 100).toFixed(1)}%"></span></div>` : ""}
          ${proc ? `<div class="proc">${icon("check", "ic-14")} <b>수속</b> ${esc(proc)}</div>` : ""}
          ${isAirport(nx) || hotelOf(nx) || docs.length ? `<div class="chips">${isAirport(nx) ? airportLinks(nx) : ""}${hotelOf(nx) ? hotelLinks(nx) : ""}${docs.filter(([d]) => !/e.?티켓|이티켓|항공권/i.test(d.title)).map(([d, i]) => `<button class="chip" data-doc="${i}">${icon("file-text", "ic-14")} ${esc(d.title)}</button>`).join("")}</div>` : ""}`
          : `<div class="now-head"><span class="big">행사 종료 — 수고하셨습니다</span></div>`;
        wireDocs($("#cur"), plan);
        const mv = S.nextMove;
        if (mv && mv.kind === "move") {
          const to = PL[mv.to], moving = S.cur === mv;
          // 거리(km) · 소요(min)는 안 적은 이동 일정도 있다 — 없으면 「—」
          const km = typeof mv.km === "number" ? mv.km : null, left = km == null ? null : moving ? km * (1 - S.frac) : km;
          const eta = moving ? mv.b - t : typeof mv.min === "number" ? mv.min : null, etaTxt = eta == null ? "—" : dur(eta);
          const straight = here ? haversine(here, to) : null;
          $("#mv").innerHTML = `<div class="now-head"><span class="big${Shell.ck(Shell.placeName(PL[mv.from]) + " → " + Shell.placeName(to))}">${esc(Shell.placeName(PL[mv.from]))} → ${esc(Shell.placeName(to))}</span>
              <span class="now-left">${moving ? "이동 중" : until(mv.a - t)}</span></div>
            <div class="meta">${icon("car", "ic-14")} ${moving ? "이동 중" : "다음 이동"} · ${mv.d !== d ? esc(mv.d) + "일차 " : ""}${esc(mv.s)} 출발</div>
            ${mv.via ? `<div class="meta">${esc(Shell.placeName(PL[mv.via]))} 경유</div>` : ""}
            <div class="stat-row">
              <div class="stat"><div class="v">${left == null ? "—" : left.toFixed(left < 10 ? 1 : 0) + "km"}</div><div class="l">${moving ? "남은 거리" : "도로 거리"}</div></div>
              <div class="stat"><div class="v">${moving ? hhmm(((mv.b % DAY) + DAY) % DAY) : etaTxt}</div><div class="l">${moving ? "도착 (" + etaTxt + ")" : "소요"}</div></div>
              <div class="stat"><div class="v">${straight == null ? "—" : straight.toFixed(1) + "km"}</div><div class="l">${gpsPos ? "내 위치 직선" : "직선 거리"}</div></div></div>
            <a class="btn primary sm" style="margin-top:8px" target="_blank" rel="noopener" href="${dirLink(to)}">${icon("navigation", "ic-14")} 구글맵 길 안내</a>`;
        } else if (mv && mv.kind === "flight") {
          $("#mv").innerHTML = `<div class="now-head"><span class="big${Shell.ck(mv.title)}">${esc(mv.title)}</span><span class="now-left">${S.cur === mv ? "비행 중" : until(mv.a - t)}</span></div>
            <div class="meta">${icon("plane", "ic-14")} ${S.cur === mv ? "도착까지 " + dur(mv.b - t) : `${mv.d !== d ? esc(mv.d) + "일차 " : ""}${esc(mv.s)} – ${esc(mv.e)}`}</div>
            ${S.cur === mv ? "" : `<div class="proc">${icon("check", "ic-14")} <b>수속</b> 탑승 수속은 출발 2시간 전부터 · 여권 · 탑승권</div>`}`;
        } else $("#mv").innerHTML = `<div class="now-head"><span class="big">남은 이동 없음</span></div>`;
      } else {
        setList($("#all-days"), T.dates.map((_, i) => Itin.day(T, i + 1, { now: nowRef, links: true })).join(""));
      }
      const nx = S.next;
      map.update({ day: d, car: here ? { lat: here.lat, lon: here.lon } : null, focus: nx ? (nx.place || nx.to) : null });
    }

    // 재생: 지금 일정의 시작 → 다음 일정의 시작을 (머무는 초 ÷ 배속) 동안 지나간다 — 이동 일정이면 그동안 차가 경로를 따라 움직인다
    function tick() {
      const sec = cfg().dwell / SPEEDS[st.lvl], step = 0.1 / sec;
      let k = -1; for (let i = 0; i < ITEMS.length; i++) if (ITEMS[i].a <= st.t + 1e-6) k = i;
      if (k < 0) { st.t = ITEMS[0].a; draw(); return; }
      const nxt = ITEMS.slice(k + 1).find(x => x.a > ITEMS[k].a);
      const a = ITEMS[k].a, b = nxt ? nxt.a : ITEMS[k].b;
      st.t = Math.min(b, st.t + Math.max(1, b - a) * step);
      if (!nxt && st.t >= b) { st.t = b; return setLevel(0); }
      draw();
    }
    function setLevel(L) {
      st.lvl = L; act();
      if (L > 0) { if (st.mode === "live") { st.t = liveT().t; st.mode = "sim"; } if (!playing) { playing = true; timer = setInterval(tick, 100); } }
      else { playing = false; clearInterval(timer); }
      draw();
    }
    const stop = () => setLevel(0);
    function act() { st.lastAct = Date.now(); }
    function jump(t) { if (playing) stop(); st.mode = "sim"; st.t = t; act(); draw(); }
    function dispose() { clearInterval(timer); clearInterval(liveTimer); if (gpsWatch != null && navigator.geolocation) navigator.geolocation.clearWatch(gpsWatch); }

    if (!NOW) {
      const base = () => st.mode === "live" ? liveT().t : st.t;
      $("#prev").onclick = () => { const t0 = base(), p = [...ITEMS].reverse().find(x => x.a < t0 - 1); if (p) jump(p.a); };
      $("#next").onclick = () => { const t0 = base(), n = ITEMS.find(x => x.a > t0 + 1); if (n) jump(n.a); };
      $("#play").onclick = () => setLevel((st.lvl + 1) % 4);
      $("#tonow").onclick = () => { if (playing) stop(); st.mode = "live"; draw(); };
      $("#pin").onclick = () => { st.pin = !st.pin; act(); draw(); Shell.toast(st.pin ? "고정 — 지금으로 돌아가지 않습니다" : `고정 해제 — ${cfg().snap}초 뒤 지금으로 돌아갑니다`); };
      $("#sb-date").onclick = () => { $("#sb-days").hidden = !$("#sb-days").hidden; act(); };
      $("#sb-days").onclick = e => { const b = e.target.closest("button"); if (!b) return; $("#sb-days").hidden = true; const f = ITEMS.find(x => x.d === +b.dataset.d); if (f) jump(f.a); };
      ACT_EVENTS.forEach(ev => { el.addEventListener(ev, act, { passive: true }); sbar.addEventListener(ev, act, { passive: true }); });
    }
    if (NOW) $("#gps").onclick = () => {
      if (!navigator.geolocation) return Shell.toast("이 기기는 위치를 지원하지 않습니다");
      if (gpsWatch != null) { navigator.geolocation.clearWatch(gpsWatch); gpsWatch = null; gpsPos = null; $("#gps").classList.remove("on"); draw(); return; }
      gpsWatch = navigator.geolocation.watchPosition(p => { gpsPos = { lat: p.coords.latitude, lon: p.coords.longitude }; $("#gps").classList.add("on"); draw(); },
        () => Shell.toast("위치를 가져오지 못했습니다 (권한 · 실내)"), { enableHighAccuracy: true, maximumAge: 30000 });
    };
    el.onclick = e => {
      if (e.target.closest("a")) return;
      const li = e.target.closest(".tl li[data-item]"); if (NOW || !li) return;
      jump(ITEMS[+li.dataset.item].a);
    };
    map = TripMap.create($("#map"), { plan, onPick: (pid, a) => Shell.toast(a ? a.name : Shell.placeName(PL[pid])) });
    // 좁은 화면(지도 위 · 일정 아래): 재생 막대 · 지도 · 일정 상자가 한 화면에 들어가도록 일정 상자 높이를 맞춘다
    function fitList() {
      const sc = el.closest(".content");
      if (NOW) { // 지도가 화면 아래 끝까지 — 카드 · 지도가 한 화면에 들어가게
        const mb = el.querySelector("#map .map-body"); if (!mb || !sc || !el.isConnected) return;
        const h = sc.getBoundingClientRect().bottom - mb.getBoundingClientRect().top - 16;
        mb.style.height = Math.max(innerWidth > Shell.BP.nowStack ? 360 : 220, h) + "px"; return;
      }
      const box = $("#all-days"), grid = el.querySelector(".full-grid");
      if (!box || !grid || !sc || !el.isConnected) return;
      // 넓은 화면(지도 · 일정 나란히) 또는 지도 고정을 끈 좁은 화면: 상자 높이를 자르지 않는다 (페이지째 스크롤)
      if (innerWidth > Shell.BP.mapStack || !document.querySelector(".app.map-fixed")) { box.style.maxHeight = ""; return; }
      const gap = box.getBoundingClientRect().top - grid.getBoundingClientRect().top;
      box.style.maxHeight = Math.max(200, sc.clientHeight - gap - 12) + "px";
    }
    addEventListener("resize", fitList);
    // 화면을 떠날 때: 창 · 문서에 건 것(크기 바뀜 · 화면 폭 기준 · 타이머 · 위치 추적 · 지도)을 거둔다.
    // el 에 건 것(누름 · 손댐 알아보기)은 상자째 버려진다(화면마다 새 상자 — Shell.freshView). 그래도 손댐 알아보기는 함께 거둔다
    const oldDispose = dispose;
    dispose = function () {
      removeEventListener("resize", fitList); narrowQ.removeEventListener("change", placeBar);
      ACT_EVENTS.forEach(ev => el.removeEventListener(ev, act));
      if (map) { map.destroy(); map = null; }
      oldDispose();
    };
    draw();
    fitList();
    let lastLive = 0;
    liveTimer = setInterval(() => {
      // 고정하지 않았으면 손을 뗀 뒤 설정한 초가 지나면 지금으로 돌아온다
      if (!NOW && st.mode === "sim" && !playing && !st.pin && Date.now() - st.lastAct > cfg().snap * 1000) { st.mode = "live"; $("#sb-days").hidden = true; draw(); return; }
      if (st.mode === "live" && Date.now() - lastLive > 30000) { lastLive = Date.now(); draw(); }
    }, 1000);
    return dispose;
  }

  /* ---------- 고객 ---------- */
  async function people(el, plan) {
    el.innerHTML = `<div class="muted">불러오는 중…</div>`;
    let list = [];
    try { list = await Store.members(plan.id); } catch (e) { el.innerHTML = `<div class="note-box warn">명단을 불러오지 못했습니다: ${esc(e.message)}</div>`; return; }
    const T = plan.itinerary;
    const rooms = {};
    list.forEach(m => { const k = m.room_label || "미배정"; (rooms[k] = rooms[k] || []).push(m); });
    el.innerHTML = `
      <div class="spread"><h2 style="margin:0">고객 ${list.length}명</h2>
        <div class="row-actions">${Store.mode === "demo" ? '<span class="badge est">데모 — 가짜 이름</span>' : ""}
          ${list.length ? `<button class="btn" id="csv">${icon("download", "ic-14")} 명단 내려받기</button>` : ""}</div></div>
      <p class="muted" style="font-size:12px;margin:4px 0 0">배정된 행사의 명단만 보이고 내려받을 수 있습니다. 여권번호는 들어 있지 않습니다 — 받은 파일은 행사가 끝나면 지워 주세요.</p>
      ${list.length ? `<div class="grid" style="gap:8px;margin-top:10px">${list.map(m => `
        <div class="card" style="padding:12px 14px">
          <div class="spread"><div><span class="nm" style="font-weight:800;font-size:16px">${esc(m.name_ko)}</span>
            ${m.is_leader ? '<span class="badge p1">대표</span>' : ""} ${m.room_label ? `<span class="badge">객실 ${esc(m.room_label)}</span>` : ""}
            <div class="muted" style="font-size:12px">${esc(m.name_en || "")}${m.gender ? " · " + (m.gender === "M" ? "남" : "여") : ""}${m.birth_date ? " · " + esc(String(m.birth_date).slice(0, 4)) + "년생" : ""}</div></div>
            ${m.phone ? `<a class="btn primary" href="${telHref({ tel: "+82" + m.phone.replace(/^0/, "") })}">${icon("phone", "ic-14")} ${esc(m.phone)}</a>` : ""}</div>
          ${m.diet_note ? `<div class="note-box warn" style="margin:8px 0 0">${icon("alert", "ic-14")} ${esc(m.diet_note)}</div>` : ""}
          ${m.emergency_contact || m.note ? `<div class="muted" style="font-size:13px;margin-top:6px">${m.emergency_contact ? "국내 비상연락: " + esc(m.emergency_contact) : ""}${m.note ? " · " + esc(m.note) : ""}</div>` : ""}
        </div>`).join("")}</div>` : `<div class="empty" style="margin-top:10px">명단이 아직 없습니다 (관리자가 입력)</div>`}
      <h2>객실</h2>
      <div class="grid g2">${Object.entries(rooms).sort().map(([k, ms]) => `<div class="card"><b>객실 ${esc(k)}</b> <span class="muted">${ms.length}명</span><div>${ms.map(m => esc(m.name_ko)).join(", ")}</div></div>`).join("") || '<div class="muted">—</div>'}</div>
      ${(T.rooms || []).length ? `<details style="margin-top:10px" class="card"><summary><b>호텔 예약번호</b></summary>${T.rooms.map(h => `<div style="margin-top:8px"><b>${esc(h.night)}박 · ${esc(Shell.placeName(T.places[h.hotel]))}</b>
        ${h.list.map(r => `<div class="spread" style="font-size:13px;border-top:1px solid var(--line);padding:3px 0"><span style="font-family:var(--font-mono)">${esc(r.no)}</span><span>${esc(r.pax)}인${r.guide ? " · 인솔" : ""}</span></div>`).join("")}</div>`).join("")}</details>` : ""}`;
    const csv = el.querySelector("#csv");
    if (csv) csv.onclick = () => downloadRoster(plan, list);
  }

  // 고객 명단 CSV (Shell.csv — 한글이 깨지지 않게 BOM, 수식으로 읽힐 칸은 글자로) — 여권번호 · 이메일은 넣지 않는다
  function downloadRoster(plan, list) {
    const head = ["순번", "이름", "영문", "성별", "생년월일", "휴대폰", "객실", "대표", "알레르기·식이", "국내 비상연락", "메모"];
    const rows = list.map(m => [m.seq, m.name_ko, m.name_en, m.gender === "M" ? "남" : m.gender === "F" ? "여" : "", m.birth_date, m.phone, m.room_label, m.is_leader ? "대표" : "", m.diet_note, m.emergency_contact, m.note]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([Shell.csv([head, ...rows])], { type: "text/csv;charset=utf-8" }));
    a.download = `${plan.code}_고객명단.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  /* ---------- 현장 서류 (세관 · 입국 안내문, 초청장, 전자항공권 …) ----------
     itinerary.docs: [{ id, title, when, audience: "all"|"tc", lang, body, body_ko, file, file_name }]
       body    : 보여 줄 글 (예: 일본어 안내문) — 크게 표시
       body_ko : 한국어 뜻 (작게)
       file    : plan-files 버킷 경로 (<plan_id>/field/<all|tc>/…) — 누르면 5분짜리 주소로 연다 */
  function docCards(plan) {
    const docs = (plan.itinerary.docs || []).filter(d => d && d.title && (!Store.isCustomer() || d.audience === "all"));
    if (!docs.length) return "";
    return `<div class="sos-sec">필요 서류</div>
      <div class="grid g2">${docs.map((d, i) => `<button class="card doc-btn" data-doc="${i}">
        <span class="ic-wrap">${icon(d.file ? "file-text" : "info", "ic-14")}</span>
        <span><b>${esc(d.title)}</b>${d.audience !== "all" ? ' <span class="badge">TC 전용</span>' : ""}
          ${d.when ? `<small style="display:block">${esc(d.when)}</small>` : ""}</span></button>`).join("")}</div>`;
  }
  function wireDocs(el, plan) {
    const docs = (plan.itinerary.docs || []).filter(d => d && d.title && (!Store.isCustomer() || d.audience === "all"));
    el.querySelectorAll("[data-doc]").forEach(b => b.onclick = async () => {
      const d = docs[+b.dataset.doc];
      if (d.file && !d.body) return openFile(d);
      const md = Shell.modal(`<div class="doc-view">
        <div class="spread"><h3 style="margin:0">${esc(d.title)}</h3><button class="btn sm" onclick="Shell.closeModal()">닫기</button></div>
        ${d.when ? `<div class="muted" style="font-size:13px">${esc(d.when)}</div>` : ""}
        ${d.body ? `<div class="doc-body" lang="${esc(d.lang || "ja")}">${esc(d.body)}</div>` : ""}
        ${d.body_ko ? `<details open class="doc-ko"><summary>한국어 뜻</summary><div>${esc(d.body_ko)}</div></details>` : ""}
        ${d.file ? `<button class="btn primary" id="df">${icon("file-text", "ic-14")} ${esc(d.file_name || "첨부 파일")} 열기</button>` : ""}</div>`, true);
      const df = md.querySelector("#df"); if (df) df.onclick = () => openFile(d);
    });
  }
  async function openFile(d) {
    const w = window.open("", "_blank");
    try {
      const url = await Store.fileUrl(d.file);
      if (!url) { if (w) w.close(); return Shell.toast("데모에서는 파일을 열 수 없습니다"); }
      if (w) w.location = url; else location.href = url;
    } catch (e) { if (w) w.close(); Shell.toast("파일을 열지 못했습니다: " + e.message); }
  }

  /* ---------- TC 가 챙겨 갈 종이 서류 (itinerary.kit, 관리자 › 서류에서 체크) — TC · 관리자만. 고객 자료에는 kit 가 오지 않는다 */
  function kitList(plan) {
    const kit = Store.isCustomer() ? [] : (plan.itinerary.kit || []).filter(d => d && d.title);
    if (!kit.length) return "";
    const got = kit.filter(d => d.handed).length;
    return `<div class="sos-sec">챙겨 갈 종이 서류 · 받음 ${got}/${kit.length}</div>
      <div class="card kit-list">${kit.map(d => `<div class="kit-row${d.handed ? " on" : ""}">${icon(d.handed ? "check" : "clock", "ic-14")}
        <span><b>${esc(d.title)}</b>${d.qty ? ` <span class="muted">· ${esc(d.qty)}</span>` : ""}${d.note ? `<small>${esc(d.note)}</small>` : ""}</span>
        <span class="badge${d.handed ? " p3" : d.ready ? " p1" : ""}">${d.handed ? "받음" : d.ready ? "준비됨" : "준비 중"}</span></div>`).join("")}</div>
      ${got < kit.length ? '<p class="muted" style="font-size:12px;margin:6px 0 0">아직 못 받은 서류는 출발 전에 사무실에 확인하세요.</p>' : ""}`;
  }

  /* ---------- 긴급 ---------- */
  function sos(el, plan) {
    const T = plan.itinerary, ins = T.insurance || {};
    const cc = (c) => {
      const hp = c.hotel && T.places[c.hotel];
      if (!telHref(c) && hp) return `<a class="card call-find" target="_blank" rel="noopener" href="${Shell.telSearch(hp)}"><span class="ic-wrap">${icon("phone")}</span><span><b>${esc(c.role)}</b><small style="display:block">전화번호 인터넷에서 찾기 ↗</small></span></a>`;
      return CustomerView.callCard(c.role, c.tel, telHref(c), [c.intl && c.intl !== c.tel ? c.intl : "", c.note].filter(Boolean).join(" · "));
    };
    const grp = g => (T.contacts || []).filter(c => (c.group || "local") === g);
    const office = Store.isOffice(), local = grp("local");
    el.innerHTML = docCards(plan) + kitList(plan) + `
      <div class="sos-sec">항공</div>
      <div class="grid g2">${(T.flights || []).map((f, fi) => `<div class="card big-able" data-flight="${fi}">
        <div class="spread"><b style="font-size:18px">${esc(f.no)}</b><span class="muted" style="font-size:13px">${f.team ? esc(f.team) + " · " : ""}${esc(f.airline || "")} · ${fmtDate(f.date, true)}</span></div>
        <div class="flight-card" style="margin-top:6px"><div><div class="t">${esc(f.dep)}</div>${esc(f.from)}</div><div class="muted">${icon("plane")}</div><div><div class="t">${esc(f.arr)}</div>${esc(f.to)}</div></div>
        <a class="btn sm" style="margin-top:8px" target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(f.no + " flight status")}">${icon("external", "ic-14")} 운항 상태</a></div>`).join("")}</div>
      <div class="sos-sec">여행자보험</div>
      ${CustomerView.callCard(ins.company ? ins.company + " " + (ins.label || "해외 긴급지원") : "보험사 미입력", ins.phone, ins.phone ? telHref(ins) : null, ins.phone ? (ins.policy ? "증권번호 " + ins.policy : "24시간") : (ins.note || (office ? "관리자 화면 › 일정 자료에서 입력" : "출발 전에 안내드립니다")))}
      <div class="sos-sec">회사</div><div class="grid g2">${grp("company").map(cc).join("")}</div>
      ${local.length ? `<div class="sos-sec">현지 (차량 · 호텔)</div><div class="grid g2">${local.map(cc).join("")}</div>` : ""}
      <div class="sos-sec">일본 긴급</div><div class="grid g3">${grp("emergency").map(cc).join("")}</div>
      <p class="muted" style="font-size:12px">전화 버튼은 국제 번호(+81 · +82)로 걸립니다 — 한국 휴대폰 로밍 · 일본 유심 모두 그대로 연결됩니다.</p>`;
    wireDocs(el, plan);
    wireBig(el, plan);
  }

  /* 긴급 카드를 누르면 크게 — 직원 · 기사에게 화면을 보여 주거나 번호를 또렷이 읽을 때.
     전화 카드는 바로 걸지 않고 크게 띄운 뒤 「전화 걸기」 */
  function wireBig(el, plan) {
    const T = plan.itinerary;
    el.onclick = e => {  // onclick: 화면을 다시 그려도 한 번만
      if (e.target.closest("a.btn, button")) return;
      const call = e.target.closest(".card.call"), fl = e.target.closest("[data-flight]");
      if (call) {
        e.preventDefault();
        const label = call.querySelector("b")?.textContent || "", num = call.querySelector(".num")?.textContent || "", note = call.querySelector("small")?.textContent || "";
        const href = call.getAttribute("href");
        Shell.modal(`<div class="big-card">
          <div class="bc-label">${esc(label)}</div>
          ${num ? `<div class="bc-num">${esc(num)}</div>` : ""}
          ${note ? `<div class="bc-note">${esc(note)}</div>` : ""}
          <div class="row-actions" style="justify-content:center;margin-top:18px">${href ? `<a class="btn primary" href="${esc(href)}">${icon("phone", "ic-14")} 전화 걸기</a>` : ""}<button class="btn" onclick="Shell.closeModal()">닫기</button></div></div>`, true);
      } else if (fl) {
        const f = (T.flights || [])[+fl.dataset.flight]; if (!f) return;
        Shell.modal(`<div class="big-card">
          <div class="bc-label">${f.team ? esc(f.team) + " · " : ""}${esc(f.airline || "")} · ${fmtDate(f.date, true)}</div>
          <div class="bc-num">${esc(f.no)}</div>
          <div class="bc-flight"><div><b>${esc(f.dep)}</b><span>${esc(f.from)}</span></div><div class="muted">${icon("plane")}</div><div><b>${esc(f.arr)}</b><span>${esc(f.to)}</span></div></div>
          <div class="row-actions" style="justify-content:center;margin-top:18px"><a class="btn" target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(f.no + " flight status")}">${icon("external", "ic-14")} 운항 상태</a><button class="btn" onclick="Shell.closeModal()">닫기</button></div></div>`, true);
      }
    };
  }

  return { render };
})();
