/**
 * @file js/views/overview.js
 * @description 플랜 목록 화면(레일 「플랜」)과, 플랜을 한 줄 · 한 묶음으로 보여 주는 공용 도우미.
 *   - 플랜(plans): 출발일 늦은 것부터(시간 역순). 「새 플랜」 만들기 · 이 PC 데모 자료 가져오기.
 *   - 왼쪽 패널의 연 › 월 › 플랜 트리(planTree · navItem · panelList)와 3줄 요약(summaryLines)은
 *     달력(calendar.js) · 지도(mapview.js) · 플랜 화면(app.js)이 같이 쓴다. 도도부현 한국어 이름(PREF_KO)은 행사 화면(events.js)도 쓴다.
 *   내보내는 것: Overview.plans(el) · panelList · planTree · navItem · nearestPlan · summaryLines · dday · PREF_KO
 */
window.Overview = (function () {
  const { esc, icon, nights, statusOf, planColor } = Shell;
  const { DAY_MS: DAY, todayLocal: today, isoDate: iso, parseDate: parse } = Shell;   // 날짜 도우미는 util.js 한 곳

  function dday(p) {
    const t = today(), s = parse(p.start_date), e = parse(p.end_date);
    if (t < s) return `D-${Math.round((s - t) / DAY)}`;
    if (t <= e) return `여행 중 ${Math.round((t - s) / DAY) + 1}일차`;
    return "종료";
  }
  function planLine(p) {
    const c = planColor(p), st = statusOf(p.status), L = summaryLines(p);   // 지도 보기와 같은 3줄
    return `<a class="plan-row" href="#/plans/${p.id}">
      <span class="bar6" style="background:${c.mid}"></span>
      <span class="pr-txt" title="${esc(p.title)}"><span class="t">${esc(L[0])}</span>
        <div class="m">${esc(L[1])}</div>
        <div class="m">${esc(L[2])} · ${nights(p)}박 ${nights(p) + 1}일 · ${esc(p.pax)}명</div></span>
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

  /* ---------- 플랜 3줄 요약: 대표자+테마 / 위치 / 날짜 (목록 · 달력 · 지도가 같이 쓴다) ---------- */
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

  /* ---------- 플랜 목록 ---------- */
  async function plans(el, ctx) {
    const list = await Store.listPlans();
    if (!el.isConnected) return;   // 기다리는 사이 다른 화면으로 넘어갔다 — 지금 화면의 패널 · 제목을 건드리지 않는다
    Shell.setPanel("플랜", panelList(list));
    const byYear = {};
    list.forEach(p => { const y = p.start_date.slice(0, 4); (byYear[y] = byYear[y] || []).push(p); });
    const canEdit = Store.isOffice();
    el.innerHTML = `
      <div class="spread"><div><h1>플랜</h1><p class="sub">플랜 = 패키지 = 여행상품 1건 · 출발일이 늦은 것부터</p></div>
        ${canEdit ? `<div class="row-actions">${Store.mode === "live" ? (window.DEMO_PLANS || []).filter(d => !list.some(p => p.code === d.plan.code)).map(d => `<button class="btn" data-a="import" data-demo="${esc(d.plan.id)}">${icon("download", "ic-14")} ${esc(d.plan.code)} 자료 가져오기</button>`).join("") : ""}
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

  return { plans, panelList, planTree, navItem, nearestPlan, summaryLines, dday, PREF_KO };
})();
