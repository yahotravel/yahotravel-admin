/**
 * @file js/views/overview.js
 * @description 레일 세 화면: 플랜 목록 · 달력 · 지도.
 *   - 플랜(plans): 출발일 늦은 것부터(시간 역순). 패널의 연 · 월 묶음 목록(panelList)도 여기서 만든다.
 *   - 달력(calendar): 한 해를 월(세로) × 일(가로) 표로 그리고, 플랜 기간을 칸마다 플랜 색으로 칠해 대표 이름을 한 글자씩 쓴다.
 *     한국 · 일본 휴일 표시는 켜고 끌 수 있다. #/calendar/<id> 로 열면 그 플랜을 강조한다.
 *   - 지도(japan): 일본 전체 지도와 확대 지도. 플랜을 고르면 그 플랜이 다니는 도도부현을 플랜 색으로 칠하고,
 *     그 지역으로 확대해 방문 시정촌 경계 · 큰길 · 이동 경로를 보여 준다. #/map/g/<연 또는 연-월> 은 그 기간 플랜을 한꺼번에.
 *   - 행사 화면(events.js)이 지도 투영 · 휴일 표시 등을 같이 쓴다(맨 아래 내보내는 목록).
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
    // 대표자 칸은 저장된 그대로(「○○님」 · 단체명) 보이고, 비었으면 단체명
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

  /* ---------- 달력: 연도별 1년 보기 ----------
   * 플랜이 있는 해(그리고 올해)를 늦은 해부터 위에서 아래로. 칸 = 하루, 플랜이 있는 날은 대표색.
   * 사이드바나 표에서 플랜을 누르면(#/calendar/<id>) 그 플랜 칸이 3초마다 흐려졌다 돌아오고, 아래에 플랜 요약이 나온다. */
  async function calendar(el, ctx) {
    const list = await Store.listPlans();
    const sel = list.find(p => p.id === ctx.planId) || nearestPlan(list);
    Shell.setPanel("달력", planTree(list, sel?.id, (p, on, near) => navItem(p, on, near, `#/calendar/${p.id}`)));
    // 머리줄 = 「달력: 플랜 이름」 (지도와 같게), 레일의 플랜 · 지도도 이 플랜으로 열리게
    if (sel) { Shell.setTitle(`달력: ${summaryLines(sel)[0]}`); Shell.setRailHref("plans", `#/plans/${sel.id}`); Shell.setRailHref("map", `#/map/${sel.id}`); }
    const years = new Set([today().getFullYear()]);
    list.forEach(p => { years.add(+p.start_date.slice(0, 4)); years.add(+p.end_date.slice(0, 4)); });
    const grids = () => [...years].sort((x, y) => y - x).map(y => yearGrid(list, y, sel?.id)).join("");
    el.innerHTML = `<div class="yg-list" id="yg-list">${grids()}</div>
      <section class="yg-sum" id="yg-sum">${sel ? planSummary(sel) : `<div class="muted">플랜이 없습니다</div>`}</section>`;
    // 한국 공휴일 · 일본 공휴일 · 플랜 이름 켜기 / 끄기 (이 브라우저에 기억)
    el.onclick = e => {
      const h = e.target.closest("[data-hol]");
      if (h) Shell.toast(holidayNote(h.dataset.hol), { corner: true, ms: 5000 });   // 플랜 칸이면 알림과 함께 그 플랜으로 간다
      const b = e.target.closest("[data-tog]"); if (!b) return;
      ygShow[b.dataset.tog] = !ygShow[b.dataset.tog];
      try { localStorage.setItem(YG_SHOW_KEY, JSON.stringify(ygShow)); } catch (err) { /* 기억 못 해도 화면은 바뀐다 */ }
      el.querySelector("#yg-list").innerHTML = grids();
    };
    if (!sel) return;
    if (ctx.planId) el.querySelector(`.yg-c.sel`)?.scrollIntoView({ block: "nearest" });
    // 일자별 요약은 플랜 전체를 읽어야 있다 — 다 읽으면 요약 아래에 덧붙인다
    Store.getPlan(sel.id).then(full => {
      const box = el.querySelector("#yg-days"); if (!box || !box.isConnected) return;
      const T = full.itinerary || {}, days = (T.days || []).filter(d => (d.summary || "").trim());
      box.innerHTML = days.length ? days.map(d => `<li><b>${d.d}일차</b><small>${esc((T.dateLabels || [])[d.d - 1] || "")}</small><span>${esc(d.summary)}</span></li>`).join("") : "";
    }).catch(() => {});
  }
  // 아래쪽 플랜 요약
  function planSummary(p) {
    const c = planColor(p), st = STATUS[p.status] || ["", ""], L = summaryLines(p);
    return `<div class="yg-sum-head" style="border-left-color:${c.mid}">
        <div class="ys-txt"><b>${esc(L[0])}</b><span>${esc(L[1])}</span><span>${esc(L[2])} · ${nights(p)}박 ${nights(p) + 1}일 · ${p.pax}명</span>${p.title && p.title !== L[0] ? `<small>${esc(p.title)}</small>` : ""}</div>
        <div class="ys-side"><b>${dday(p)}</b><span class="badge ${st[1]}">${st[0]}</span></div>
      </div>
      <ol class="yg-days" id="yg-days"></ol>
      <div class="yg-sum-act"><a class="btn sm" href="#/plans/${p.id}">플랜 열기</a><a class="btn sm" href="#/map/${p.id}">지도에서 보기</a></div>`;
  }
  const YG_SHOW_KEY = "yaho_admin_yg_show_v1";
  const ygShow = (() => { try { return Object.assign({ kr: true, jp: true, names: true }, JSON.parse(localStorage.getItem(YG_SHOW_KEY) || "{}")); } catch (e) { return { kr: true, jp: true, names: true }; } })();
  // 플랜 칸에 쓰는 대표 이름 — 첫날부터 한 칸에 한 글자, 남는 칸은 비운다
  //   규칙: 대표자(없으면 단체명)에서 괄호를 빼고, 낱말 「일행 · 가족 · 지인」은 뺀다.
  //         칸 수(여행 일수)보다 길면 낱말이 잘리지 않게 들어가는 낱말까지만(○○님 가족 → ○○님, △△님 지인(골프) → △△님).
  //         첫 낱말부터 안 들어가면 그 낱말을 칸 수만큼 자른다.
  //   예외: 규칙으로 나오지 않는 이름은 플랜 코드로 정한다(PLAN_SHORT).
  const PLAN_SHORT = { "0224": "해수온천" };   // 단체명이 길어 규칙으로는 알아볼 이름이 나오지 않는 플랜
  const NAME_DROP = new Set(["일행", "가족", "지인"]);
  function planName(p) {
    if (PLAN_SHORT[p.code]) return PLAN_SHORT[p.code];
    const days = nights(p) + 1;
    const raw = ((p.leader_name || "").trim() || (p.group_name || "").trim() || p.title || "").replace(/[(（][^)）]*[)）]/g, " ");
    const words = raw.split(/\s+/).filter(w => w && !NAME_DROP.has(w));
    let out = "";
    for (const w of words) { if ([...(out + w)].length > days) break; out += w; }
    return out || [...(words[0] || "")].slice(0, days).join("");
  }
  // 휴일 알림 글: 날짜, 나라별 이름과 한 줄 설명 (대체공휴일 · 연휴는 본래 축일 설명)
  function holidayNote(k) {
    const d = parse(k), out = [`${fmtDate(k)}(${"일월화수목금토"[d.getDay()]})`];
    const base = n => (n.match(/^대체(?:공휴일|휴일)\((.+)\)$/)?.[1] || n).replace(/ 연휴$/, "").split(" · ")[0];
    const line = (who, n, info) => { const i = (info || {})[base(n)]; out.push(`${who} ${n}${i ? " — " + i : ""}`); };
    const kh = (window.KR_HOLIDAYS || {})[k], jh = (window.JP_HOLIDAYS || {})[k];
    if (kh && ygShow.kr) line("한국", kh, window.KR_HOLIDAY_INFO);
    if (jh && ygShow.jp) line("일본", jh, window.JP_HOLIDAY_INFO);
    return out.join("\n");
  }
  // 공휴일 칸 글자: 이름 첫 글자(설날 → 설, 개천절 → 개), 대체공휴일은 대상 축일의 첫 글자(대체공휴일(광복절) → 광), 3·1절만 「31」
  function holMark(name) {
    const m = name.match(/^대체(?:공휴일|휴일)\((.+)\)$/);
    const t = (m ? m[1] : name).split(" · ")[0];
    return t === "3·1절" ? "31" : t[0];
  }
  // 1년 보기 (GitHub 작업 표시 방식): 열 = 주, 행 = 요일, 칸 = 하루. 플랜이 있는 날은 플랜 대표색
  function yearGrid(list, y, selId) {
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
        const pos = `grid-column:${w + 2};grid-row:${r + 2}`;
        if (d.getFullYear() !== y) { cells += `<i class="yg-c out" style="${pos}"></i>`; continue; }
        const ps = byDay.get(k) || [];
        // 겹치는 날은 고른 플랜이 있으면 그 플랜, 아니면 늦게 출발한 플랜 색
        const top = ps.find(q => q.id === selId) || ps[ps.length - 1];
        // 쉬는 날: 한국 = 공휴일(data/holidays-kr.js) · 일요일 → 빨강, 일본 = 공휴일(data/holidays-jp.js) → 파랑, 둘 다면 왼쪽 반 빨강 · 오른쪽 반 파랑
        // 일요일은 공휴일이 아니라 늘 빨강으로 칠한다. 위 「한국 공휴일」 · 「일본 공휴일」 글자를 눌러 끄면 그 나라 공휴일만 빠진다
        const kh = ygShow.kr ? (window.KR_HOLIDAYS || {})[k] : null, jh = ygShow.jp ? (window.JP_HOLIDAYS || {})[k] : null;
        const kr = !!kh || d.getDay() === 0, jp = !!jh;
        const hol = kh || jh ? ` data-hol="${k}"` : "";   // 누르면 오른쪽 위에 그 휴일 설명
        // 칸 글자: 플랜 이름(켜져 있으면) > 한국 공휴일 > 일본 공휴일. 겹치는 날도 한국 글자가 기본
        const nm = top && ygShow.names ? [...planName(top)][Math.round((d - parse(top.start_date)) / DAY)] || "" : "";
        const mk = nm ? `<span class="nm">${esc(nm)}</span>` : kh ? `<span class="mk kr">${holMark(kh)}</span>` : jh ? `<span class="mk jp">${holMark(jh)}</span>` : "";
        const tip = `${fmtDate(k)}${kh ? " · 한국 " + kh : ""}${jh ? " · 일본 " + jh : ""}${ps.length ? " · " + ps.map(q => summaryLines(q)[0]).join(", ") : ""}`;
        const cls = `yg-c ${k === tIso ? "today" : ""} ${ps.length > 1 ? "multi" : ""} ${top && top.id === selId ? "sel" : ""} ${kr ? "kr" : ""} ${jp ? "jp" : ""}`;
        cells += top
          ? `<a class="${cls}" href="#/calendar/${top.id}"${hol} style="${pos};background-color:${planColor(top).mid}" title="${esc(tip)}" aria-label="${esc(tip)}">${mk}</a>`
          : `<i class="${cls}"${hol} style="${pos}" title="${esc(tip)}">${mk}</i>`;
      }
    }
    for (let mm = 0; mm < 12; mm++) {
      const w = Math.floor((Math.round((new Date(y, mm, 1) - start) / DAY)) / 7);
      months += `<span class="yg-m" style="grid-column:${w + 2} / span 4">${mm + 1}월</span>`;
    }
    const dow = ["", "월", "", "수", "", "금", ""].map((t, r) => `<span class="yg-d" style="grid-row:${r + 2}">${t}</span>`).join("");
    const legend = inYear.map(p => `<a class="${p.id === selId ? "on" : ""}" href="#/calendar/${p.id}"><i class="pdot" style="background:${planColor(p).mid}"></i>${esc(summaryLines(p)[0])}</a>`).join("");
    return `<section class="yg">
        <div class="yg-head"><b>${y}년</b><span class="muted">플랜 ${inYear.length}개 · 여행 ${byDay.size}일</span>
          <span class="yg-key">${[["kr", "한국 공휴일", "한국 공휴일 칠하기"], ["jp", "일본 공휴일", "일본 공휴일 칠하기"], ["names", "플랜 이름", "플랜 칸에 대표 이름 쓰기"]]
            .map(([t, label, tt]) => `<button type="button" class="yg-tog ${t} ${ygShow[t] ? "on" : ""}" data-tog="${t}" aria-pressed="${ygShow[t]}" title="${tt} 켜기 / 끄기">${t === "names" ? "" : `<i class="yg-c ${t}"></i>`}${label}</button>`).join("")}</span></div>
        <div class="yg-grid" style="grid-template-columns:22px repeat(${weeks}, 1fr)">${months}${dow}${cells}</div>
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
      if (list[jpIdx] !== p) return;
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
    return Promise.all((codes || []).map(c => loaded[c] || (loaded[c] = new Promise(res => {
      const s = document.createElement("script"); s.src = `data/munis/${c}.js?v=${window.SiteVersion}`;
      s.onload = () => { muniMiss.delete(c); res(true); };
      s.onerror = () => { s.remove(); delete loaded[c]; muniMiss.add(c); res(false); };
      document.head.appendChild(s);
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
      box._P = P; box._PS = PS;   // 작은 지도가 보는 영역 테두리(markView)용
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
    box.addEventListener("wheel", e => { if (!e.target.closest("svg")) return; e.preventDefault(); const [x, y] = at(e.clientX, e.clientY); zoomAt(x, y, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    box.addEventListener("pointerdown", e => { if (!e.target.closest("svg")) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); dragged = false; if (ptrs.size === 2) pinch = null; });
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
      const svg = box.querySelector("svg"), W = svg.viewBox.baseVal.width, H = svg.viewBox.baseVal.height;
      if (b.dataset.z === "reset") { Object.assign(box._v, { k: 1, tx: 0, ty: 0 }); box._redraw(); }
      else zoomAt(W / 2, H / 2, b.dataset.z === "in" ? 1.6 : 1 / 1.6);
    }, true);
    box.addEventListener("dblclick", e => { if (!e.target.closest("svg")) return; const [x, y] = at(e.clientX, e.clientY); zoomAt(x, y, 1.8); });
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
    let bb = prefBox(p.pref_codes);
    const vm = munis.filter(([code]) => visit.has(code));
    if (vm.length) {
      let w = 999, e = -999, s = 999, n = -999;
      vm.forEach(([, m]) => m.rings.forEach(r => r.forEach(([x, y]) => { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); })));
      const px = Math.max((e - w) * 0.35, 0.15), py = Math.max((n - s) * 0.35, 0.12);
      bb = { w: w - px, e: e + px, s: s - py, n: n + py };
    }
    // 끌기 · 확대: 기본 투영(P0) 위에 배율 k · 이동 (tx, ty). 다른 플랜 · 묶음으로 바뀌면 처음 크기로
    if (!box._v || box._v.plan !== p.id) box._v = { plan: p.id, k: 1, tx: 0, ty: 0 };
    const v = box._v, P0 = proj(bb, { x: 14, y: 30, w: W - 28, h: H - 44 });
    const P = (lon, lat) => { const [x, y] = P0(lon, lat); return [x * v.k + v.tx, y * v.k + v.ty]; };
    P.inv = (x, y) => P0.inv((x - v.tx) / v.k, (y - v.ty) / v.k);
    box._drawn = { k: v.k, tx: v.tx, ty: v.ty }; box._P0 = P0;
    box._redraw = () => drawZoom(box, plans, itin);
    const detail = v.k >= ZOOM_DETAIL;   // 많이 확대하면 주요지방도까지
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
    if (p.pref_codes.some(c => muniMiss.has(c))) note = `<div class="muted" style="position:absolute;left:12px;bottom:10px;font-size:11px">시정촌 경계를 불러오지 못했습니다 — 통신 상태를 확인한 뒤 지도를 다시 열어 주세요</div>`;
    // 큰길: 전국 도로 칸(고속 · 국도)에서 화면 범위만. 주요지방도는 많이 확대했을 때만
    const vb = zoomView(P, W, H);
    out += TripMap.roadPaths(TripMap.linesIn(vb, "main").concat(detail ? TripMap.linesIn(vb, "detail") : []), P, W, H, detail ? TripMap.ALL_ROADS : TripMap.MAIN_ROADS);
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
    box.innerHTML = `<div class="jp-title">${p.pref_codes.map(c2 => window.JAPAN_PREFS[c2]?.name).join(" · ")} · 방문 시정촌 ${visit.size}곳</div><svg class="jp-zsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="방문 지역 확대 지도 — 끌어서 옮기고 휠 · 두 손가락으로 확대"><g class="vw">${out}</g></svg>${note}
      <div class="jp-zctl"><button type="button" class="icon-btn" data-z="in" title="확대" aria-label="확대">+</button><button type="button" class="icon-btn" data-z="out" title="축소" aria-label="축소">−</button><button type="button" class="icon-btn" data-z="reset" title="처음 크기로" aria-label="처음 크기로" ${v.k === 1 && !v.tx && !v.ty ? "disabled" : ""}>⟲</button></div>`;
    bindZoomPan(box); markView(box);
    // 아직 못 받은 도로 칸이 있으면 받아서 한 번 더 그린다
    Promise.all([TripMap.loadTiles(vb, "main"), detail ? TripMap.loadTiles(vb, "detail") : false]).then(([a, b2]) => { if ((a || b2) && box.isConnected && box.dataset.plan === p.id) drawZoom(box, plans, itin); });
  }

  return { plans, calendar, japan, panelList, PREF_KO, proj, MAIN, SOUTH, allPrefRings, holMark };   // PREF_KO 뒤는 행사 화면(events.js)이 같이 쓴다 (지도 · 휴일 칸 글자)
})();
