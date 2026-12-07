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
    const c = planColor(p), st = STATUS[p.status] || ["", ""], L = summaryLines(p);   // 지도 보기와 같은 3줄
    return `<a class="plan-row" href="#/plans/${p.id}">
      <span class="bar6" style="background:${c.mid}"></span>
      <span class="pr-txt" title="${esc(p.title)}"><span class="t">${esc(L[0])}</span>
        <div class="m">${esc(L[1])}</div>
        <div class="m">${esc(L[2])} · ${nights(p)}박 ${nights(p) + 1}일 · ${p.pax}명</div></span>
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
  document.addEventListener("click", e => {
    const sm = e.target.closest && e.target.closest("summary[data-href]"); if (!sm) return;
    if (!sm.classList.contains("on")) { e.preventDefault(); sm.parentElement.open = true; treeOpen && treeOpen.add(sm.parentElement.dataset.key); location.hash = sm.dataset.href; }
  });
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
  // group: { href: key => 주소, cur: 지금 고른 묶음 키 } — 지도 보기에서 연도 · 월 줄을 누르면 그 묶음의 플랜을 함께 칠한다
  function planTree(plans, curId, item, group) {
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
      const g = k => group ? ` data-href="${group.href(k)}" class="${group.cur === k ? "on" : ""}"` : "";
      return `<details class="ptree-y" data-key="${y}" ${treeOpen.has(y) ? "open" : ""}><summary${g(y)}>${y}년<span class="cnt">${n}</span></summary>`
        + Object.keys(months).sort().reverse().map(m => `<details class="ptree-m" data-key="${m}" ${treeOpen.has(m) ? "open" : ""}><summary${g(m)}>${+m.slice(5)}월<span class="cnt">${months[m].length}</span></summary>`
          + months[m].sort((a, b) => b.start_date.localeCompare(a.start_date)).map(p => item(p, p.id === curId, p.id === near)).join("") + `</details>`).join("")
        + `</details>`;
    }).join("");
  }
  // 목록 · 달력 · 지도 사이드바 모두 같은 3줄(대표자+테마 / 위치 / 날짜). 사이드바가 좁으면 줄마다 「…」로 줄여 한 줄에 둔다
  function navItem(p, on, near, href) {
    const [l1, l2, l3] = summaryLines(p);
    // 플랜 대표색 = 제목줄 밑줄 색, 제목줄 맨 오른쪽 ● (지도에서 그 플랜 방문 지역을 칠하는 색과 같다)
    const col = planColor(p).mid;
    return `<a class="nav-item plan-nav ${on ? "on cur" : ""} ${near ? "near" : ""}" href="${href}" ${on ? 'aria-current="page"' : ""} title="${esc(l1)} · ${esc(l2)} · ${esc(l3)}">
      <span class="ptxt"><span class="l1"><span class="t" style="text-decoration-color:${col}">${esc(l1)}</span><i class="pdot" style="background:${col}" aria-hidden="true"></i></span><small>${esc(l2)}</small><small>${esc(l3)}</small></span></a>`;
  }
  function panelList(plans, curId) {
    return planTree(plans, curId, (p, on, near) => navItem(p, on, near, `#/plans/${p.id}`));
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
  function mapPanelList(plans, curId, groupKey) {
    return planTree(plans, curId, (p, on, near) => navItem(p, on, near, `#/map/${p.id}`), { href: k => `#/map/g/${k}`, cur: groupKey });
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
        <div class="full row-actions"><button class="btn primary">만들기</button><button type="button" class="btn" onclick="Shell.closeModal()">취소</button></div>
      </form>`);
    m.querySelector("#np").onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      if (f.end_date < f.start_date) return Shell.toast("귀국일이 출발일보다 빠릅니다");
      try {
        const n = Math.round((parse(f.end_date) - parse(f.start_date)) / DAY) + 1;
        const dates = [...Array(n)].map((_, i) => iso(new Date(parse(f.start_date).getTime() + i * DAY)));
        const p = await Store.createPlan({ ...f, pax: +f.pax, color: 1, status: "draft",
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
          return `<a class="cal-bar ${g.contL ? "cont-l" : ""} ${g.contR ? "cont-r" : ""}" href="#/plans/${g.p.id}" title="${esc(summaryLines(g.p).join(" · "))}"
            style="left:calc(${(g.s / 7) * 100}% + ${g.contL ? 0 : 3}px);width:calc(${((g.e - g.s + 1) / 7) * 100}% - ${(g.contL ? 0 : 3) + (g.contR ? 0 : 3)}px);top:${24 + g.lane * 26}px;background:${c.fill};color:${c.ink};border-color:${c.mid}">${g.contL ? "… " : ""}${esc(summaryLines(g.p).slice(0, 2).join(" · "))}</a>`;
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
        ${yearGrid(list, y, m)}`;
    };
    el.onclick = e => {
      const b = e.target.closest("[data-c],[data-go],[data-ym]"); if (!b) return;
      if (b.dataset.ym) { const [yy, mm] = b.dataset.ym.split("-"); calMonth = new Date(+yy, +mm, 1); }   // 1년 표에서 월 누르면 그 달로
      else if (b.dataset.go) { const d = parse(b.dataset.go); calMonth = new Date(d.getFullYear(), d.getMonth(), 1); }
      else if (+b.dataset.c === 0) { const t = today(); calMonth = new Date(t.getFullYear(), t.getMonth(), 1); }
      else calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + +b.dataset.c, 1);
      draw();
    };
    draw();
  }

  // 1년 한눈에 (GitHub 작업 표시 방식): 열 = 주, 행 = 요일, 칸 = 하루. 플랜이 있는 날은 플랜 대표색
  function yearGrid(list, y, curM) {
    const jan1 = new Date(y, 0, 1), start = new Date(y, 0, 1 - jan1.getDay());
    const dec31 = new Date(y, 11, 31);
    const weeks = Math.ceil((Math.round((dec31 - start) / DAY) + 1) / 7);
    const ys = `${y}-01-01`, ye = `${y}-12-31`;
    const inYear = list.filter(p => p.start_date <= ye && p.end_date >= ys).sort((a, b) => a.start_date.localeCompare(b.start_date));
    const byDay = new Map();   // 날짜 → 그날 플랜들
    inYear.forEach(p => { for (let d = parse(p.start_date); d <= parse(p.end_date); d = new Date(d.getTime() + DAY)) { const k = iso(d); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(p); } });
    const tIso = iso(today());
    let cells = "", months = "";
    for (let w = 0; w < weeks; w++) {
      for (let r = 0; r < 7; r++) {
        const d = new Date(start.getTime() + (w * 7 + r) * DAY), k = iso(d);
        if (d.getFullYear() !== y) { cells += `<i class="yg-c out" style="grid-column:${w + 2};grid-row:${r + 2}"></i>`; continue; }
        const ps = byDay.get(k) || [], top = ps[ps.length - 1];   // 겹치면 늦게 출발한 플랜 색
        const tip = `${fmtDate(k)}${ps.length ? " · " + ps.map(q => summaryLines(q)[0]).join(", ") : ""}`;
        const cls = `yg-c ${d.getMonth() === curM ? "cur" : ""} ${k === tIso ? "today" : ""} ${ps.length > 1 ? "multi" : ""}`;
        cells += top
          ? `<a class="${cls}" href="#/plans/${top.id}" style="grid-column:${w + 2};grid-row:${r + 2};background:${planColor(top).mid}" title="${esc(tip)}" aria-label="${esc(tip)}"></a>`
          : `<i class="${cls}" style="grid-column:${w + 2};grid-row:${r + 2}" title="${esc(tip)}"></i>`;
      }
    }
    for (let mm = 0; mm < 12; mm++) {
      const w = Math.floor((Math.round((new Date(y, mm, 1) - start) / DAY)) / 7);
      months += `<button class="yg-m ${mm === curM ? "on" : ""}" data-ym="${y}-${mm}" style="grid-column:${w + 2} / span 4">${mm + 1}월</button>`;
    }
    const dow = ["", "월", "", "수", "", "금", ""].map((t, r) => `<span class="yg-d" style="grid-row:${r + 2}">${t}</span>`).join("");
    const days = byDay.size;
    const legend = inYear.map(p => `<a href="#/plans/${p.id}"><i class="pdot" style="background:${planColor(p).mid}"></i>${esc(summaryLines(p)[0])}</a>`).join("");
    return `<section class="yg">
        <div class="yg-head"><b>${y}년 한눈에</b><span class="muted">플랜 ${inYear.length}개 · 여행 ${days}일</span></div>
        <div class="yg-scroll"><div class="yg-grid" style="grid-template-columns:22px repeat(${weeks}, 1fr)">${months}${dow}${cells}</div></div>
        ${legend ? `<div class="yg-legend">${legend}</div>` : ""}
      </section>`;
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
    const P = (lon, lat) => [ox + (lon - bb.w) * k * sc, oy + (bb.n - lat) * sc];
    P.inv = (x, y) => ({ lon: bb.w + (x - ox) / (k * sc), lat: bb.n - (y - oy) / sc });   // 화면 → 경위도
    return P;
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
    // 묶음 보기(#/map/g/2026 · #/map/g/2026-12): 그 연도 · 월의 플랜들을 각자 대표색으로 함께 칠한다
    let group = ctx.group && /^\d{4}(-\d{2})?$/.test(ctx.group) ? ctx.group : null;
    if (ctx.planId && ctx.planId !== "g") { const i = list.findIndex(p => p.id === ctx.planId); if (i >= 0) jpIdx = i; }
    if (jpIdx === null) jpIdx = Math.max(0, list.indexOf(nearestPlan(list)));
    if (jpIdx >= list.length) jpIdx = 0;
    Shell.setPanel("지도", mapPanelList(list, group ? null : list[jpIdx]?.id, group));
    el.innerHTML = `<div class="jp-head">
        <button class="btn" data-j="-1" ${list.length < 2 ? "disabled" : ""}>${icon("chevron-left", "ic-14")} 최근</button>
        <div class="now" id="jp-now"></div>
        <button class="btn" data-j="1" ${list.length < 2 ? "disabled" : ""}>이전 ${icon("chevron-right", "ic-14")}</button></div>
      <div class="jp-wrap"><div class="jp-map" id="jp-all"></div><div class="jp-map" id="jp-zoom"></div></div>
      <p class="muted" style="font-size:12px">出典：「国土数値情報（行政区域データ）」（国土交通省）をもとに加工 · 도로 © OpenStreetMap contributors · 먼 태평양 섬 생략</p>`;
    el.onclick = e => { const b = e.target.closest("[data-j]"); if (!b || !list.length) return;
      if (group) { location.hash = `#/map/${list[jpIdx].id}`; return; }   // 묶음 보기에서 좌우 버튼 → 플랜 하나씩 보기로
      jpIdx = (jpIdx + +b.dataset.j + list.length) % list.length; draw(); };
    if (group) return drawGroup(el, list.filter(p => p.start_date.startsWith(group)), group);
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
      drawAll(el.querySelector("#jp-all"), p ? [p] : []);
      let itin = null;
      if (p) {
        // 일정을 받는 동안 시정촌 경계 · 도로(대부분 플랜 코드와 같은 이름)도 같이 받기 시작한다 — 차례로 기다리지 않게
        const pre = [loadMunis(p.pref_codes), TripMap.loadRoads(p.code), TripMap.loadTiles(zoomBox(el.querySelector("#jp-zoom"), p), "main")];
        try { itin = (await Store.getPlan(p.id)).itinerary; } catch (err) { /* 목록만 */ }
        if (itin && itin.roads && itin.roads !== p.code) pre.push(TripMap.loadRoads(itin.roads));
        await Promise.all(pre);
      }
      if (list[jpIdx] !== p) return;
      drawZoom(el.querySelector("#jp-zoom"), [p], itin);
    };
    draw();
    TripMap.prefetchMain();   // 여유 있을 때 전국 고속 · 국도 칸 미리 받기
  }

  async function drawGroup(el, plans, key) {
    const label = key.length === 4 ? `${key}년` : `${key.slice(0, 4)}년 ${+key.slice(5)}월`;
    const prefs = [...new Set(plans.flatMap(p => p.pref_codes || []))];
    el.querySelector("#jp-now").innerHTML = `<b>${label}</b><span class="loc">${prefs.map(c => PREF_KO[+c - 1]).filter(Boolean).join(" · ") || "방문 지역 없음"}</span>`
      + `<span class="jp-legend">${plans.map(p => `<a href="#/map/${p.id}"><i class="pdot" style="background:${planColor(p).mid}"></i>${esc(summaryLines(p)[0])}</a>`).join("")}</span>`;
    drawAll(el.querySelector("#jp-all"), plans);
    const box = el.querySelector("#jp-zoom");
    if (!prefs.length) { drawZoom(box, plans, null); return; }
    await Promise.all([loadMunis(prefs), TripMap.loadTiles(zoomBox(box, { pref_codes: prefs }), "main")]);
    if (box.isConnected) drawZoom(box, plans, null);
  }

  // 시정촌 경계는 도도부현별 파일(data/munis/NN.js)을 처음 볼 때만 불러온다
  const loaded = {};
  function loadMunis(codes) {
    return Promise.all((codes || []).map(c => loaded[c] || (loaded[c] = new Promise(res => {
      const s = document.createElement("script"); s.src = `data/munis/${c}.js?v=${window.SiteVersion}`;
      s.onload = res; s.onerror = res; document.head.appendChild(s);
    }))));
  }

  // 경계선용 고리 묶음 (같은 배열을 돌려줘야 uniqueEdges가 한 번만 계산한다)
  let PREF_RINGS = null;
  const allPrefRings = () => PREF_RINGS || (PREF_RINGS = Object.values(window.JAPAN_PREFS).flatMap(pf => pf.rings));
  const MUNI_RINGS = {};
  function muniRings(codes, munis) {
    const k = codes.slice().sort().join(",") + ":" + munis.length;
    return MUNI_RINGS[k] || (MUNI_RINGS[k] = munis.flatMap(([, m]) => m.rings));
  }
  // 확대 지도에 보이는 경위도 범위 (+반 화면 여유: 칸을 넉넉히 받아 둔다)
  function zoomView(P, W, H) {
    const a = P.inv(-W / 2, -H / 2), b = P.inv(W * 1.5, H * 1.5);
    return { w: a.lon, e: b.lon, n: a.lat, s: b.lat };
  }
  function zoomBox(box, p) {   // drawZoom과 같은 투영을 미리 계산 (칸을 받기 전에)
    const W = box.clientWidth || 600, H = box.clientHeight || 600;
    return zoomView(proj(prefBox(p.pref_codes), { x: 14, y: 30, w: W - 28, h: H - 44 }), W, H);
  }

  function drawAll(box, plans) {
    const W = box.clientWidth || 600, H = box.clientHeight || 600;
    // 도도부현 → 칠할 색. 여러 플랜이 같은 곳을 가면 출발일이 늦은 플랜 색
    const fillOf = {};
    plans.slice().sort((a, b) => a.start_date.localeCompare(b.start_date)).forEach(p => (p.pref_codes || []).forEach(c => { fillOf[c] = planColor(p).mid; }));
    // 바탕 지도(47개 도도부현 + 경계선)는 크기가 같으면 다시 만들지 않고, 플랜이 바뀌면 칠만 바꾼다
    if (box.dataset.size !== `${W}x${H}` || !box.querySelector("svg")) {
      const P = proj(MAIN, { x: 10, y: 10, w: W - 20, h: H - 20 });
      const ib = { x: W * 0.62, y: H * 0.74, w: W * 0.34, h: H * 0.22 };
      const PS = proj(SOUTH, ib);
      let out = `<rect x="${ib.x}" y="${ib.y}" width="${ib.w}" height="${ib.h}" class="jp-inset" rx="6"/>`;
      // 테두리 굵기를 고르게: 면(채우기)을 먼저 모두 그리고, 경계선은 맨 위에 한 겹으로 그린다.
      // (도도부현마다 테두리를 따로 그리면 나중에 그린 이웃 면이 앞 테두리의 절반을 덮어 굵기가 들쭉날쭉해진다)
      // 공유 경계는 한 번씩만 그린다(TripMap.uniqueEdges) — 두 번 그리면 진해지고, 점을 다르게 덜면 이중선이 된다
      Object.entries(window.JAPAN_PREFS).forEach(([code, pf]) => {
        const d = pf.rings.map(r => ringPath(r, r[0][1] < 30 ? PS : P)).join("");
        out += `<path class="jp-pref" data-code="${code}" d="${d}"><title>${pf.name}</title></path>`;
      });
      const edges = TripMap.uniqueEdges(allPrefRings()).map(l => TripMap.thinPath(l, l[0][1] < 30 ? PS : P, false)).join("");
      out += `<path class="jp-edge" d="${edges}"/>`;
      box.innerHTML = `<div class="jp-title">일본 전체 · 도도부현</div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="일본 도도부현 지도">${out}</svg>`;
      box.dataset.size = `${W}x${H}`;
    }
    box.querySelectorAll(".jp-pref").forEach(el => {
      const f = fillOf[el.dataset.code];
      el.classList.toggle("on", !!f); el.style.fill = f || "";
    });
  }

  // plans: 플랜 하나(일정 · 이동 경로 · 지역 이름까지) 또는 묶음(방문 시정촌만 각 플랜 대표색으로)
  function drawZoom(box, plans, itin) {
    const W = box.clientWidth || 600, H = box.clientHeight || 600;
    plans = plans.filter(Boolean);
    const one = plans.length === 1 ? plans[0] : null;
    const prefCodes = [...new Set(plans.flatMap(q => q.pref_codes || []))];
    if (!prefCodes.length) { box.innerHTML = `<div class="empty" style="margin:20px">방문 지역이 아직 없습니다</div>`; return; }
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
    let bb = prefBox(p.pref_codes);
    const vm = munis.filter(([code]) => visit.has(code));
    if (vm.length) {
      let w = 999, e = -999, s = 999, n = -999;
      vm.forEach(([, m]) => m.rings.forEach(r => r.forEach(([x, y]) => { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); })));
      const px = Math.max((e - w) * 0.35, 0.15), py = Math.max((n - s) * 0.35, 0.12);
      bb = { w: w - px, e: e + px, s: s - py, n: n + py };
    }
    const P = proj(bb, { x: 14, y: 30, w: W - 28, h: H - 44 });
    let out = "", edges = "", muniEdges = "";
    // 면을 먼저, 경계선(도도부현 · 시정촌)은 한 겹으로 맨 위에 — drawAll 과 같은 까닭
    // 방문하지 않는 이웃 도도부현도 화면에 걸치면 땅으로 그린다 — 안 그리면 그 위를 지나는 도로가 바다 위에 떠 보인다
    Object.values(window.JAPAN_PREFS).forEach(pf => { const d = pf.rings.map(r => ringPath(r, P, W, H)).join(""); if (d) out += `<path class="jp-pref" d="${d}"/>`; });
    edges = TripMap.uniqueEdges(allPrefRings()).map(l => TripMap.thinPath(l, P, false, W, H)).join("");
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
    if (!munis.length) note = `<div class="muted" style="position:absolute;left:12px;bottom:10px;font-size:11px">시정촌 경계 자료를 아직 넣지 않아 방문 지역을 점으로 표시합니다</div>`;
    // 큰길: 전국 도로 칸(고속 · 국도)에서 화면 범위만 — 넓게 보는 지도라 주요지방도는 그리지 않는다
    out += TripMap.roadPaths(TripMap.linesIn(zoomView(P, W, H), "main"), P, W, H, TripMap.MAIN_ROADS);
    // 이동 경로 (data/roads/<코드>.js의 routes, 없으면 직선) — 일자별 색
    const rd = itin && (window.TRIP_ROADS || {})[itin.roads || p.code];
    const segs = [];
    if (itin) {
      (itin.items || []).filter(it => it.kind === "move").forEach(it => {
        const seq = [it.from, it.via, it.to].filter(Boolean), r = rd && rd.routes[seq.join(">")];
        const pts = r || seq.map(id => itin.places[id]).filter(Boolean).map(q => [q.lon, q.lat]);
        const dc = Shell.dayColor(it.d);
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
    box.innerHTML = `<div class="jp-title">${p.pref_codes.map(c2 => window.JAPAN_PREFS[c2]?.name).join(" · ")} · 방문 시정촌 ${visit.size}곳</div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="방문 지역 확대 지도">${out}</svg>${note}`;
    // 아직 못 받은 도로 칸이 있으면 받아서 한 번 더 그린다
    TripMap.loadTiles(zoomView(P, W, H), "main").then(fresh => { if (fresh && box.isConnected && box.dataset.plan === p.id) drawZoom(box, plans, itin); });
  }

  return { plans, calendar, japan, panelList };
})();
