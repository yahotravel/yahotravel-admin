/**
 * @file js/views/overview.js
 * @description 레일 세 화면: 플랜 목록 · 달력 · 지도.
 *   - 플랜: 출발일 늦은 것부터(시간 역순).
 *   - 달력: 플랜 기간을 날짜를 넘어 이어지는 줄로 그린다. 주가 바뀌면 줄을 다음 주 줄에서 이어 그린다. 색은 플랜 색.
 *   - 지도: 일본 도도부현. 좌우 버튼으로 플랜을 넘기면 그 플랜이 다니는 도도부현을 플랜 색으로 칠하고,
 *     그 지역으로 확대해 방문 시정촌(경계 자료가 있으면 경계, 없으면 지역 표시)을 보여 준다.
 */
window.Overview = (function () {
  const { esc, icon, fmtDate, nights, STATUS, planColor } = Shell;
  const DAY = 86400000;
  const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parse = s => new Date(s + "T00:00:00");

  function dday(p) {
    const t = today(), s = parse(p.start_date), e = parse(p.end_date);
    if (t < s) return `D-${Math.round((s - t) / DAY)}`;
    if (t <= e) return `여행 중 ${Math.round((t - s) / DAY) + 1}일차`;
    return "종료";
  }
  function planLine(p) {
    const c = planColor(p), st = STATUS[p.status] || ["", ""];
    return `<a class="plan-row" href="#/plans/${p.id}">
      <span class="bar6" style="background:${c.mid}"></span>
      <span><span class="t">${esc(p.title)}</span>
        <div class="m">${fmtDate(p.start_date, true)} ~ ${fmtDate(p.end_date, true)} · ${nights(p)}박 ${nights(p) + 1}일 · ${p.pax}명${p.group_name ? " · " + esc(p.group_name) : ""}</div></span>
      <span class="dd"><b>${dday(p)}</b><span class="badge ${st[1]}">${st[0]}</span></span></a>`;
  }
  /* ---------- 왼쪽 목록: 연도 › 월 › 플랜 트리 ----------
   * 처음에는 모두 접고, 오늘에서 가장 가까운 플랜(여행 중이면 그 플랜)의 연도 · 월만 펼친다.
   * 지금 보는 플랜(curId)의 연도 · 월도 펼친다. 사용자가 접고 편 상태는 이 창이 열려 있는 동안 기억한다. */
  let treeOpen = null;                       // 펼친 묶음 키("2027", "2027-04") — 처음 그릴 때 채운다
  document.addEventListener("toggle", e => {
    const g = e.target; if (!(g instanceof HTMLDetailsElement) || !g.dataset.key || !treeOpen) return;
    g.open ? treeOpen.add(g.dataset.key) : treeOpen.delete(g.dataset.key);
  }, true);
  function nearestPlan(plans) {
    const t = today().getTime();
    let best = null, bestD = Infinity;
    plans.forEach(p => {
      const s = parse(p.start_date).getTime(), e = parse(p.end_date).getTime();
      const d = t < s ? s - t : t > e ? (t - e) + 0.5 : 0;   // 같은 거리면 다가오는 쪽
      if (d < bestD) { bestD = d; best = p; }
    });
    return best;
  }
  function planTree(plans, curId, item) {
    if (!plans.length) return `<div class="muted" style="padding:6px 10px;font-size:13px">플랜이 없습니다</div>`;
    const keys = p => [p.start_date.slice(0, 4), p.start_date.slice(0, 7)];
    if (!treeOpen) { const n = nearestPlan(plans); treeOpen = new Set(n ? keys(n) : []); }
    const cur = plans.find(p => p.id === curId);
    if (cur) keys(cur).forEach(k => treeOpen.add(k));
    const tree = {};
    plans.forEach(p => { const [y, m] = keys(p); ((tree[y] = tree[y] || {})[m] = tree[y][m] || []).push(p); });
    const near = nearestPlan(plans)?.id;
    return Object.keys(tree).sort().reverse().map(y => {
      const months = tree[y], n = Object.values(months).reduce((a, l) => a + l.length, 0);
      return `<details class="ptree-y" data-key="${y}" ${treeOpen.has(y) ? "open" : ""}><summary>${y}년<span class="cnt">${n}</span></summary>`
        + Object.keys(months).sort().reverse().map(m => `<details class="ptree-m" data-key="${m}" ${treeOpen.has(m) ? "open" : ""}><summary>${+m.slice(5)}월<span class="cnt">${months[m].length}</span></summary>`
          + months[m].sort((a, b) => b.start_date.localeCompare(a.start_date)).map(p => item(p, p.id === curId, p.id === near)).join("") + `</details>`).join("")
        + `</details>`;
    }).join("");
  }
  function navItem(p, on, near, href, body) {
    return `<a class="nav-item ${on ? "on cur" : ""} ${near ? "near" : ""}" href="${href}" ${on ? 'aria-current="page"' : ""}>
      <span class="day-dot" style="width:12px;height:12px;background:${planColor(p).mid}"></span>
      <span>${body}</span></a>`;
  }
  function panelList(plans, curId) {
    return planTree(plans, curId, (p, on, near) => navItem(p, on, near, `#/plans/${p.id}`, `${esc(p.title)}<small>${fmtDate(p.start_date)} · ${p.pax}명</small>`));
  }

  /* ---------- 지도 보기용 3줄 요약: 대표자+테마 / 위치 / 날짜 ---------- */
  // 날짜: 같은 달이면 2027.4.12 - 15, 달이 다르면 2027.1.30 - 2.2, 해가 다르면 2026.12.30 - 2027.1.2
  function dateSpan(p) {
    const s = parse(p.start_date), e = parse(p.end_date);
    const head = `${s.getFullYear()}.${s.getMonth() + 1}.${s.getDate()}`;
    if (p.start_date === p.end_date) return head;
    const tail = s.getFullYear() !== e.getFullYear() ? `${e.getFullYear()}.${e.getMonth() + 1}.${e.getDate()}`
      : s.getMonth() !== e.getMonth() ? `${e.getMonth() + 1}.${e.getDate()}` : `${e.getDate()}`;
    return `${head} - ${tail}`;
  }
  // 위치 칸이 비었을 때 쓰는 도도부현 한국어 이름 (코드 순서 01~47)
  const PREF_KO = ("홋카이도 아오모리 이와테 미야기 아키타 야마가타 후쿠시마 이바라키 도치기 군마 사이타마 지바 도쿄 가나가와 니가타 도야마 이시카와 후쿠이 야마나시 나가노 "
    + "기후 시즈오카 아이치 미에 시가 교토 오사카 효고 나라 와카야마 돗토리 시마네 오카야마 히로시마 야마구치 도쿠시마 가가와 에히메 고치 후쿠오카 사가 나가사키 구마모토 오이타 미야자키 가고시마 오키나와").split(" ");
  function summaryLines(p) {
    const who = (p.leader_name || "").trim();
    // 대표자 칸은 저장된 그대로(「순영님」 · 단체명) 보이고, 비었으면 단체명
    const l1 = [who || (p.group_name || "").trim(), (p.theme || "").trim()].filter(Boolean).join(" ") || p.title;
    const l2 = (p.area_label || "").trim() || (p.pref_codes || []).map(c => PREF_KO[+c - 1] || window.JAPAN_PREFS?.[c]?.name).filter(Boolean).join(" · ") || "위치 미정";
    return [l1, l2, dateSpan(p)];
  }
  function mapPanelList(plans, curId) {
    return planTree(plans, curId, (p, on, near) => {
      const [l1, l2, l3] = summaryLines(p);
      return navItem(p, on, near, `#/map/${p.id}`, `${esc(l1)}<small>${esc(l2)}</small><small>${esc(l3)}</small>`);
    });
  }

  /* ---------- 플랜 목록 ---------- */
  async function plans(el, ctx) {
    const list = await Store.listPlans();
    Shell.setPanel("플랜", panelList(list));
    const byYear = {};
    list.forEach(p => { const y = p.start_date.slice(0, 4); (byYear[y] = byYear[y] || []).push(p); });
    const canEdit = Store.isOffice();
    el.innerHTML = `
      <div class="spread"><div><h1>플랜</h1><p class="sub">플랜 = 패키지 = 여행상품 1건 · 출발일이 늦은 것부터</p></div>
        ${canEdit ? `<div class="row-actions">${Store.mode === "live" ? (window.DEMO_PLANS || []).filter(d => !list.some(p => p.code === d.plan.code)).map(d => `<button class="btn" data-a="import" data-demo="${d.plan.id}">${icon("download", "ic-14")} ${esc(d.plan.code)} 자료 가져오기</button>`).join("") : ""}
          <button class="btn primary" data-a="new">${icon("plus", "ic-14")} 새 플랜</button></div>` : ""}</div>
      ${list.length ? Object.keys(byYear).sort().reverse().map(y => `<div class="year-head">${y}년</div><div class="plan-list">${byYear[y].map(p => `<div class="card">${planLine(p)}</div>`).join("")}</div>`).join("")
        : `<div class="empty">${Store.role() === "tc" ? "배정된 플랜이 없습니다. 관리자에게 배정을 요청하세요." : "아직 플랜이 없습니다."}</div>`}`;
    el.onclick = async e => {
      const b = e.target.closest("[data-a]"); if (!b) return;
      if (b.dataset.a === "new") newPlanModal();
      if (b.dataset.a === "import") {
        try { const p = await Store.importDemo(b.dataset.demo); Shell.toast("가져왔습니다 — 명단은 비어 있습니다"); location.hash = `#/plans/${p.id}/admin`; }
        catch (err) { Shell.toast(err.message || "가져오지 못했습니다"); }
      }
    };
  }

  function newPlanModal() {
    const m = Shell.modal(`<h3>새 플랜</h3>
      <form class="form" id="np">
        <label class="full">상품명<input class="inp" name="title" required maxlength="120" placeholder="예: 3월 도쿄 · 후지산 3박 4일"></label>
        <label>코드<input class="inp" name="code" required maxlength="40" placeholder="예: 0315"></label>
        <label>단체명<input class="inp" name="group_name" maxlength="120"></label>
        <label>출발일<input class="inp" type="date" name="start_date" required></label>
        <label>귀국일<input class="inp" type="date" name="end_date" required></label>
        <label>인원<input class="inp" type="number" name="pax" min="0" value="0"></label>
        <label>색<select class="inp" name="color">${[1, 2, 3, 4, 5].map(c => `<option value="${c}">색 ${c}</option>`).join("")}</select></label>
        <div class="full row-actions"><button class="btn primary">만들기</button><button type="button" class="btn" onclick="Shell.closeModal()">취소</button></div>
      </form>`);
    m.querySelector("#np").onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      if (f.end_date < f.start_date) return Shell.toast("귀국일이 출발일보다 빠릅니다");
      try {
        const n = Math.round((parse(f.end_date) - parse(f.start_date)) / DAY) + 1;
        const dates = [...Array(n)].map((_, i) => iso(new Date(parse(f.start_date).getTime() + i * DAY)));
        const p = await Store.createPlan({ ...f, pax: +f.pax, color: +f.color, status: "draft",
          itinerary: { dates, dateLabels: dates.map(d => `${+d.slice(5, 7)}/${+d.slice(8)}(${"일월화수목금토"[parse(d).getDay()]})`), dayPalette: [4, 1, 3, 5, 2], places: {}, items: [], days: dates.map((_, i) => ({ d: i + 1, summary: "", meals: ["", "", ""], hotel: null })), flights: [], contacts: [], checks: [], areas: [], appeal: {} } });
        Shell.closeModal(); location.hash = `#/plans/${p.id}/admin`;
      } catch (err) { Shell.toast(err.message || "만들지 못했습니다"); }
    };
  }

  /* ---------- 달력 ---------- */
  let calMonth = null;
  async function calendar(el, ctx) {
    const list = await Store.listPlans();
    Shell.setPanel("달력", panelList(list));
    if (!calMonth) {
      const next = list.filter(p => p.end_date >= iso(today())).sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
      const t = today();
      calMonth = new Date(t.getFullYear(), t.getMonth(), 1);
      if (next && parse(next.start_date) > new Date(t.getFullYear(), t.getMonth() + 1, 0) && ctx.firstCal !== false) { /* 이번 달은 그대로, 다음 플랜은 안내로 */ }
    }
    const draw = () => {
      const y = calMonth.getFullYear(), m = calMonth.getMonth();
      const first = new Date(y, m, 1), start = new Date(y, m, 1 - first.getDay());
      const last = new Date(y, m + 1, 0);
      const weeks = Math.ceil((first.getDay() + last.getDate()) / 7);
      const tIso = iso(today());
      let html = `<div class="cal-dow">${"일월화수목금토".split("").map(d => `<div>${d}</div>`).join("")}</div>`;
      for (let w = 0; w < weeks; w++) {
        const ws = new Date(start.getTime() + w * 7 * DAY), we = new Date(ws.getTime() + 6 * DAY);
        const segs = list.filter(p => parse(p.start_date) <= we && parse(p.end_date) >= ws)
          .sort((a, b) => a.start_date.localeCompare(b.start_date))
          .map(p => {
            const s = Math.max(0, Math.round((parse(p.start_date) - ws) / DAY)), e = Math.min(6, Math.round((parse(p.end_date) - ws) / DAY));
            return { p, s, e, contL: parse(p.start_date) < ws, contR: parse(p.end_date) > we };
          });
        // 줄(lane) 나누기: 겹치는 플랜은 아래 줄로
        const lanes = [];
        segs.forEach(g => { let l = 0; while ((lanes[l] || []).some(x => !(g.e < x.s || g.s > x.e))) l++; (lanes[l] = lanes[l] || []).push(g); g.lane = l; });
        const cells = [...Array(7)].map((_, i) => {
          const d = new Date(ws.getTime() + i * DAY);
          return `<div class="${d.getMonth() !== m ? "out" : ""} ${iso(d) === tIso ? "today" : ""}" style="${lanes.length > 2 ? `min-height:${30 + lanes.length * 26}px` : ""}"><span class="n">${d.getDate()}</span></div>`;
        }).join("");
        const bars = segs.map(g => {
          const c = planColor(g.p);
          return `<a class="cal-bar ${g.contL ? "cont-l" : ""} ${g.contR ? "cont-r" : ""}" href="#/plans/${g.p.id}" title="${esc(g.p.title)} · ${fmtDate(g.p.start_date)} ~ ${fmtDate(g.p.end_date)}"
            style="left:calc(${(g.s / 7) * 100}% + ${g.contL ? 0 : 3}px);width:calc(${((g.e - g.s + 1) / 7) * 100}% - ${(g.contL ? 0 : 3) + (g.contR ? 0 : 3)}px);top:${24 + g.lane * 26}px;background:${c.fill};color:${c.ink};border-color:${c.mid}">${g.contL ? "… " : ""}${esc(g.p.title)}</a>`;
        }).join("");
        html += `<div class="cal-week"><div class="cells">${cells}</div>${bars}</div>`;
      }
      const upcoming = list.filter(p => p.start_date > iso(last)).sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
      el.innerHTML = `<div class="cal-nav">
          <button class="icon-btn" data-c="-1" title="이전 달" aria-label="이전 달">${icon("chevron-left")}</button>
          <h1>${y}년 ${m + 1}월</h1>
          <button class="icon-btn" data-c="1" title="다음 달" aria-label="다음 달">${icon("chevron-right")}</button>
          <button class="btn sm" data-c="0">오늘</button>
          ${upcoming ? `<button class="btn sm" data-go="${upcoming.start_date}" style="margin-left:auto">다음 플랜 ${fmtDate(upcoming.start_date)} →</button>` : ""}</div>
        <div class="cal">${html}</div>
        <p class="muted" style="font-size:13px">줄을 누르면 그 플랜으로 갑니다. 줄 색은 플랜 색입니다.</p>`;
    };
    el.onclick = e => {
      const b = e.target.closest("[data-c],[data-go]"); if (!b) return;
      if (b.dataset.go) { const d = parse(b.dataset.go); calMonth = new Date(d.getFullYear(), d.getMonth(), 1); }
      else if (+b.dataset.c === 0) { const t = today(); calMonth = new Date(t.getFullYear(), t.getMonth(), 1); }
      else calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + +b.dataset.c, 1);
      draw();
    };
    draw();
  }

  /* ---------- 일본 지도 ---------- */
  // 본토 범위 · 남쪽 섬(북위 30도 아래)은 오른쪽 아래 상자에 따로 그린다
  const MAIN = { w: 129.3, e: 146.0, s: 30.9, n: 45.6 };
  const SOUTH = { w: 122.9, e: 131.4, s: 24.0, n: 29.9 };
  function proj(bb, box) {
    const k = Math.cos(((bb.s + bb.n) / 2) * Math.PI / 180);
    const bw = (bb.e - bb.w) * k, bh = bb.n - bb.s;
    const sc = Math.min(box.w / bw, box.h / bh);
    const ox = box.x + (box.w - bw * sc) / 2, oy = box.y + (box.h - bh * sc) / 2;
    return (lon, lat) => [ox + (lon - bb.w) * k * sc, oy + (bb.n - lat) * sc];
  }
  // 점 덜기는 map.js 의 공용 thinPath (화면 1.2px보다 가까운 점은 건너뜀)
  const ringPath = (r, P, W, H) => TripMap.thinPath(r, P, true, W, H);   // W·H를 주면 화면 밖 고리는 뺀다
  function prefBox(codes) {
    let w = 999, e = -999, s = 999, n = -999;
    codes.forEach(c => (window.JAPAN_PREFS[c]?.rings || []).forEach(r => r.forEach(([x, y]) => { if (y < 30 && c !== "47") return; w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); })));
    const px = (e - w) * 0.06, py = (n - s) * 0.06;
    return { w: w - px, e: e + px, s: s - py, n: n + py };
  }

  let jpIdx = null;                          // 처음 열 때는 오늘에서 가장 가까운 플랜
  async function japan(el, ctx) {
    const list = await Store.listPlans();
    if (ctx.planId) { const i = list.findIndex(p => p.id === ctx.planId); if (i >= 0) jpIdx = i; }
    if (jpIdx === null) jpIdx = Math.max(0, list.indexOf(nearestPlan(list)));
    if (jpIdx >= list.length) jpIdx = 0;
    Shell.setPanel("지도", mapPanelList(list, list[jpIdx]?.id));
    el.innerHTML = `<div class="jp-head">
        <button class="btn" data-j="-1" ${list.length < 2 ? "disabled" : ""}>${icon("chevron-left", "ic-14")} 최근</button>
        <div class="now" id="jp-now"></div>
        <button class="btn" data-j="1" ${list.length < 2 ? "disabled" : ""}>이전 ${icon("chevron-right", "ic-14")}</button></div>
      <div class="jp-wrap"><div class="jp-map" id="jp-all"></div><div class="jp-map" id="jp-zoom"></div></div>
      <p class="muted" style="font-size:12px">出典：「国土数値情報（行政区域データ）」（国土交通省）をもとに加工 · 도로 © OpenStreetMap contributors · 먼 태평양 섬 생략</p>`;
    el.onclick = e => { const b = e.target.closest("[data-j]"); if (!b || !list.length) return; jpIdx = (jpIdx + +b.dataset.j + list.length) % list.length; draw(); };
    const draw = async () => {
      const p = list[jpIdx];
      const L = p && summaryLines(p);
      el.querySelector("#jp-now").innerHTML = p ? `<b>${esc(L[0])}</b><span class="loc">${esc(L[1])}</span><span>${esc(L[2])} · ${jpIdx + 1} / ${list.length}</span> <a href="#/plans/${p.id}" class="btn sm" style="margin-left:6px">열기</a>` : `<b>플랜 없음</b>`;
      // 목록에서 지금 플랜 강조 — 접힌 묶음 안이면 펼쳐서 보이게
      document.querySelectorAll(".panel .nav-item").forEach(a => {
        const on = !!p && a.getAttribute("href") === `#/map/${p.id}`;
        a.classList.toggle("on", on); a.classList.toggle("cur", on);
        if (on) { a.closest(".ptree-m")?.setAttribute("open", ""); a.closest(".ptree-y")?.setAttribute("open", ""); a.scrollIntoView({ block: "nearest" }); }
      });
      drawAll(el.querySelector("#jp-all"), p);
      let itin = null;
      if (p) { try { itin = (await Store.getPlan(p.id)).itinerary; } catch (err) { /* 목록만 */ } }
      if (p) await Promise.all([loadMunis(p.pref_codes), TripMap.loadRoads((itin && itin.roads) || p.code)]);
      if (list[jpIdx] !== p) return;
      drawZoom(el.querySelector("#jp-zoom"), p, itin);
    };
    draw();
  }

  // 시정촌 경계는 도도부현별 파일(data/munis/NN.js)을 처음 볼 때만 불러온다
  const loaded = {};
  function loadMunis(codes) {
    return Promise.all((codes || []).map(c => loaded[c] || (loaded[c] = new Promise(res => {
      const s = document.createElement("script"); s.src = `data/munis/${c}.js?v=${window.SiteVersion}`;
      s.onload = res; s.onerror = res; document.head.appendChild(s);
    }))));
  }

  function drawAll(box, p) {
    const W = box.clientWidth || 600, H = box.clientHeight || 600;
    const on = new Set(p ? p.pref_codes : []), c = p ? planColor(p) : null;
    // 바탕 지도(47개 도도부현 + 경계선)는 크기가 같으면 다시 만들지 않고, 플랜이 바뀌면 칠만 바꾼다
    if (box.dataset.size !== `${W}x${H}` || !box.querySelector("svg")) {
      const P = proj(MAIN, { x: 10, y: 10, w: W - 20, h: H - 20 });
      const ib = { x: W * 0.62, y: H * 0.74, w: W * 0.34, h: H * 0.22 };
      const PS = proj(SOUTH, ib);
      let out = `<rect x="${ib.x}" y="${ib.y}" width="${ib.w}" height="${ib.h}" class="jp-inset" rx="6"/>`;
      // 테두리 굵기를 고르게: 면(채우기)을 먼저 모두 그리고, 경계선은 맨 위에 한 겹으로 그린다.
      // (도도부현마다 테두리를 따로 그리면 나중에 그린 이웃 면이 앞 테두리의 절반을 덮어 굵기가 들쭉날쭉해진다)
      let edges = "";
      Object.entries(window.JAPAN_PREFS).forEach(([code, pf]) => {
        const d = pf.rings.map(r => ringPath(r, r[0][1] < 30 ? PS : P)).join("");
        out += `<path class="jp-pref" data-code="${code}" d="${d}"><title>${pf.name}</title></path>`;
        edges += d;
      });
      out += `<path class="jp-edge" d="${edges}"/>`;
      box.innerHTML = `<div class="jp-title">일본 전체 · 도도부현</div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="일본 도도부현 지도">${out}</svg>`;
      box.dataset.size = `${W}x${H}`;
    }
    box.querySelectorAll(".jp-pref").forEach(el => {
      const hit = on.has(el.dataset.code);
      el.classList.toggle("on", hit); el.style.fill = hit ? c.mid : "";
    });
  }

  function drawZoom(box, p, itin) {
    const W = box.clientWidth || 600, H = box.clientHeight || 600;
    if (!p || !p.pref_codes.length) { box.innerHTML = `<div class="empty" style="margin:20px">방문 지역이 아직 없습니다</div>`; return; }
    const c = planColor(p), visit = new Set(p.muni_codes || []);
    const munis = window.JAPAN_MUNIS ? Object.entries(window.JAPAN_MUNIS).filter(([code]) => p.pref_codes.includes(code.slice(0, 2))) : [];
    // 방문 시정촌이 있으면 그 범위(+여백)로, 없으면 도도부현 전체로 확대
    let bb = prefBox(p.pref_codes);
    const vm = munis.filter(([code]) => visit.has(code));
    if (vm.length) {
      let w = 999, e = -999, s = 999, n = -999;
      vm.forEach(([, m]) => m.rings.forEach(r => r.forEach(([x, y]) => { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); })));
      const px = Math.max((e - w) * 0.35, 0.15), py = Math.max((n - s) * 0.35, 0.12);
      bb = { w: w - px, e: e + px, s: s - py, n: n + py };
    }
    const P = proj(bb, { x: 14, y: 30, w: W - 28, h: H - 44 });
    let out = "", edges = "";
    // 면을 먼저, 경계선(도도부현 · 시정촌)은 한 겹으로 맨 위에 — drawAll 과 같은 까닭
    // 방문하지 않는 이웃 도도부현도 화면에 걸치면 땅으로 그린다 — 안 그리면 그 위를 지나는 도로가 바다 위에 떠 보인다
    Object.values(window.JAPAN_PREFS).forEach(pf => { const d = pf.rings.map(r => ringPath(r, P, W, H)).join(""); if (d) { out += `<path class="jp-pref" d="${d}"/>`; edges += d; } });
    let note = "";
    if (munis.length) {
      munis.forEach(([code, m]) => {
        const on = visit.has(code), d = m.rings.map(r => ringPath(r, P, W, H)).join("");
        if (!d) return;
        out += `<path class="jp-muni ${on ? "on" : ""}" style="${on ? `fill:${c.fill}` : ""}" d="${d}"><title>${m.name}${on ? " · 방문" : ""}</title></path>`;
        edges += d;
      });
    }
    out += `<path class="jp-edge" d="${edges}"/>`;
    if (!munis.length) note = `<div class="muted" style="position:absolute;left:12px;bottom:10px;font-size:11px">시정촌 경계 자료를 아직 넣지 않아 방문 지역을 점으로 표시합니다</div>`;
    // 큰길과 이동 경로 (data/roads/<코드>.js가 있을 때) — 일자별 색
    const rd = itin && (window.TRIP_ROADS || {})[itin.roads || p.code];
    if (rd) {
      out += TripMap.roadPaths(rd, P, W, H);
      (itin.items || []).filter(it => it.kind === "move").forEach(it => {
        const seq = [it.from, it.via, it.to].filter(Boolean), r = rd.routes[seq.join(">")];
        const pts = r || seq.map(id => itin.places[id]).filter(Boolean).map(q => [q.lon, q.lat]);
        const dc = Shell.dayColor(it.d);
        out += `<polyline points="${pts.map(q => P(q[0], q[1]).map(v => v.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="${dc.mid}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>`;
      });
    }
    // 방문 지역 이름 (일정의 지역 묶음)
    if (itin && itin.areas) {
      itin.areas.forEach((a, i) => {
        const ps = a.places.map(id => itin.places[id]).filter(Boolean);
        if (!ps.length) return;
        const [x, y] = P(ps.reduce((s, q) => s + q.lon, 0) / ps.length, ps.reduce((s, q) => s + q.lat, 0) / ps.length);
        out += `<circle cx="${x}" cy="${y}" r="${a.small ? 4 : 6}" fill="${c.fill}" stroke="${c.ink}" stroke-width="2"/>
          ${a.small ? "" : `<text class="map-label" x="${x + 9}" y="${y + 4}">${esc(a.name)}</text>`}`;
      });
    }
    box.innerHTML = `<div class="jp-title">${p.pref_codes.map(c2 => window.JAPAN_PREFS[c2]?.name).join(" · ")} · 방문 시정촌 ${visit.size}곳</div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="방문 지역 확대 지도">${out}</svg>${note}`;
  }

  return { plans, calendar, japan, panelList };
})();
