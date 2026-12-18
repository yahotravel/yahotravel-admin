/**
 * @file js/views/calendar.js
 * @description 달력 화면(레일 「달력」 · #/calendar[/<id>]) — 한 해를 주(가로) × 요일(세로) 칸으로 그리고,
 *   플랜 기간을 칸마다 플랜 대표색으로 칠해 대표 이름을 한 글자씩 쓴다.
 *   휴대폰(560px 이하)에서는 돌리지 않고 반년씩 두 줄로 — 요일 글자 없이, 월은 숫자만, 칸은 정사각형으로 폭을 꽉 채운다.
 *   한국 · 일본 공휴일 표시와 플랜 이름은 켜고 끌 수 있다(이 브라우저에 기억). #/calendar/<id> 로 열면 그 플랜을 강조하고 아래에 요약을 보여 준다.
 *   같이 쓰는 것: 플랜 트리 · 3줄 요약(overview.js), 공휴일 자료(data/holidays-kr.js · holidays-jp.js), 공통 도구 · 화면 뼈대(util.js · shell.js).
 *   내보내는 것: CalendarView.render(el, { planId }) · yearFrame(1년 보기 뼈대 — 행사 화면도 쓴다) · holMark(공휴일 칸 글자 — 행사 화면도 쓴다)
 */
window.CalendarView = (function () {
  const { esc, fmtDate, nights, statusOf, planColor } = Shell;
  const { DAY_MS: DAY, todayLocal: today, isoDate: iso, parseDate: parse } = Shell;
  const { planTree, navItem, nearestPlan, summaryLines, dday } = Overview;

  /* ---------- 달력: 연도별 1년 보기 ----------
   * 플랜이 있는 해(그리고 올해)를 늦은 해부터 위에서 아래로. 칸 = 하루, 플랜이 있는 날은 대표색.
   * 사이드바나 표에서 플랜을 누르면(#/calendar/<id>) 그 플랜 칸이 3초마다 흐려졌다 돌아오고, 아래에 플랜 요약이 나온다. */
  async function render(el, ctx) {
    const list = await Store.listPlans();
    if (!el.isConnected) return;   // 기다리는 사이 다른 화면으로 넘어갔다
    const sel = list.find(p => p.id === ctx.planId) || nearestPlan(list);
    Shell.setPanel("달력", planTree(list, sel?.id, (p, on, near) => navItem(p, on, near, `#/calendar/${p.id}`)));
    // 머리줄 = 「달력: 플랜 이름」 (지도와 같게), 레일의 플랜 · 지도도 이 플랜으로 열리게
    if (sel) { Shell.setTitle(`달력: ${summaryLines(sel)[0]}`); Shell.setRailHref("plans", `#/plans/${sel.id}`); Shell.setRailHref("map", `#/map/${sel.id}`); }
    const years = new Set([today().getFullYear()]);
    list.forEach(p => { years.add(+p.start_date.slice(0, 4)); years.add(+p.end_date.slice(0, 4)); });
    const grids = () => [...years].sort((x, y) => y - x).map(y => yearGrid(list, y, sel?.id)).join("");
    el.innerHTML = `<div class="yg-list" id="yg-list">${grids()}</div>
      <section class="yg-sum" id="yg-sum">${sel ? planSummary(sel) : `<div class="muted">플랜이 없습니다</div>`}</section>
      <p class="muted ev-src">${LAYER_SRC}</p>`;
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
    if (ctx.planId) [...el.querySelectorAll(`.yg-c.sel`)].find(c => c.offsetParent)?.scrollIntoView({ block: "nearest" });
    // 일자별 요약은 플랜 전체를 읽어야 있다 — 다 읽으면 요약 아래에 덧붙인다
    Store.getPlan(sel.id).then(full => {
      const box = el.querySelector("#yg-days"); if (!box || !box.isConnected) return;
      const T = full.itinerary || {}, days = (T.days || []).filter(d => (d.summary || "").trim());
      box.innerHTML = days.length ? days.map(d => `<li><b>${esc(d.d)}일차</b><small>${esc((T.dateLabels || [])[d.d - 1] || "")}</small><span>${esc(d.summary)}</span></li>`).join("") : "";
    }).catch(() => {});
  }
  // 아래쪽 플랜 요약
  function planSummary(p) {
    const c = planColor(p), st = statusOf(p.status), L = summaryLines(p);
    return `<div class="yg-sum-head" style="border-left-color:${c.mid}">
        <div class="ys-txt"><b>${esc(L[0])}</b><span>${esc(L[1])}</span><span>${esc(L[2])} · ${nights(p)}박 ${nights(p) + 1}일 · ${esc(p.pax)}명</span>${p.title && p.title !== L[0] ? `<small>${esc(p.title)}</small>` : ""}</div>
        <div class="ys-side"><b>${dday(p)}</b><span class="badge ${st[1]}">${st[0]}</span></div>
      </div>
      <ol class="yg-days" id="yg-days"></ol>
      <div class="yg-sum-act"><a class="btn sm" href="#/plans/${p.id}">플랜 열기</a><a class="btn sm" href="#/map/${p.id}">지도에서 보기</a></div>`;
  }
  /* 일정 층 (WebApp Common GUI 「달력」 › 일정 층): 플랜(DB) · 한국 공휴일 · 일본 공휴일 — 층마다 켜고 끄며(이 브라우저에 기억)
     화면 아래 출처 줄에 층마다 출처 · 이용 조건을 적는다 (공휴일 파일은 tools/holidays-*.mjs 로 만든 정적 파일) */
  const LAYER_SRC = "층 출처: 플랜 — 야호트래블 행사 관리 DB · "
    + "한국 공휴일 — Nager.Date 공휴일 API(MIT)에 빠진 대체공휴일을 보탬 · "
    + "일본 공휴일 — 内閣府「国民の祝日について」(syukujitsu.csv, 정부 표준 이용 약관)";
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
  /* 1년 보기 뼈대 (GitHub 작업 표시 방식 — 달력과 행사 화면이 같이 쓴다): 열 = 주(일요일 시작), 행 = 요일, 칸 = 하루.
   * y년 m0월 ~ m1월(0부터)을 한 덩어리로 그린다. labels: 첫 열에 요일 글자(월 · 수 · 금)를 둘지.
   * cell(d, k, pos) → 그날 칸 HTML (d: Date, k: "YYYY-MM-DD", pos: 놓일 자리 style), month(mm, pos) → 월 글자 HTML.
   * 덩어리 밖 날짜(앞뒤 달 · 앞뒤 해)는 빈칸으로 둔다 */
  function yearFrame(y, m0, m1, labels, cell, month) {
    const first = new Date(y, m0, 1), last = new Date(y, m1 + 1, 0), start = new Date(y, m0, 1 - first.getDay());
    const weeks = Math.ceil((Math.round((last - start) / DAY) + 1) / 7), c0 = labels ? 2 : 1;
    let cells = "", months = "";
    for (let w = 0; w < weeks; w++) {
      for (let r = 0; r < 7; r++) {
        const d = new Date(start.getTime() + (w * 7 + r) * DAY), pos = `grid-column:${w + c0};grid-row:${r + 2}`;
        cells += d < first || d > last ? `<i class="yg-c out" style="${pos}"></i>` : cell(d, iso(d), pos);
      }
    }
    for (let mm = m0; mm <= m1; mm++) {
      const w = Math.floor(Math.round((new Date(y, mm, 1) - start) / DAY) / 7);
      months += month(mm, `grid-column:${w + c0} / span 4`);
    }
    const dow = labels ? ["", "월", "", "수", "", "금", ""].map((t, r) => `<span class="yg-d" style="grid-row:${r + 2}">${t}</span>`).join("") : "";
    return `<div class="yg-grid" style="grid-template-columns:${labels ? "22px " : ""}repeat(${weeks}, 1fr)">${months}${dow}${cells}</div>`;
  }
  // 달력의 한 해: 플랜이 있는 날은 플랜 대표색
  function yearGrid(list, y, selId) {
    const ys = `${y}-01-01`, ye = `${y}-12-31`;
    const inYear = list.filter(p => p.start_date <= ye && p.end_date >= ys).sort((a, b) => a.start_date.localeCompare(b.start_date));
    const byDay = new Map();   // 날짜 → 그날 플랜들
    inYear.forEach(p => { for (let d = parse(p.start_date); d <= parse(p.end_date); d = new Date(d.getTime() + DAY)) { const k = iso(d); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(p); } });
    const tIso = iso(today());
    const cell = (d, k, pos) => {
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
      const mk = nm ? `<span class="nm">${esc(nm)}</span>` : kh ? `<span class="mk kr">${esc(holMark(kh))}</span>` : jh ? `<span class="mk jp">${esc(holMark(jh))}</span>` : "";
      const tip = `${fmtDate(k)}${kh ? " · 한국 " + kh : ""}${jh ? " · 일본 " + jh : ""}${ps.length ? " · " + ps.map(q => summaryLines(q)[0]).join(", ") : ""}`;
      const cls = `yg-c ${k === tIso ? "today" : ""} ${ps.length > 1 ? "multi" : ""} ${top && top.id === selId ? "sel" : ""} ${kr ? "kr" : ""} ${jp ? "jp" : ""}`;
      return top
        ? `<a class="${cls}" href="#/calendar/${top.id}"${hol} style="${pos};background-color:${planColor(top).mid}" title="${esc(tip)}" aria-label="${esc(tip)}">${mk}</a>`
        : `<i class="${cls}"${hol} style="${pos}" title="${esc(tip)}">${mk}</i>`;
    };
    // 넓은 화면: 1년을 한 줄로(요일 글자 월 · 수 · 금, 「1월」). 휴대폰(560px 이하): 돌리지 않고 반년(1 ~ 6월 · 7 ~ 12월)씩 두 줄로,
    // 요일 글자 없이 월은 숫자만, 칸은 정사각형으로 폭을 꽉 채운다. 둘 다 그려 두고 화면 폭으로 고른다(css .yg-full · .yg-half)
    const mFull = (mm, pos) => `<span class="yg-m" style="${pos}">${mm + 1}월</span>`, mNum = (mm, pos) => `<span class="yg-m" style="${pos}">${mm + 1}</span>`;
    const grid = `<div class="yg-full">${yearFrame(y, 0, 11, true, cell, mFull)}</div>`
      + `<div class="yg-half">${yearFrame(y, 0, 5, false, cell, mNum)}${yearFrame(y, 6, 11, false, cell, mNum)}</div>`;
    const legend = inYear.map(p => `<a class="${p.id === selId ? "on" : ""}" href="#/calendar/${p.id}"><i class="pdot" style="background:${planColor(p).mid}"></i>${esc(summaryLines(p)[0])}</a>`).join("");
    return `<section class="yg">
        <div class="yg-head"><b>${y}년</b><span class="muted">플랜 ${inYear.length}개 · 여행 ${byDay.size}일</span>
          <span class="yg-key">${[["kr", "한국 공휴일", "한국 공휴일 칠하기"], ["jp", "일본 공휴일", "일본 공휴일 칠하기"], ["names", "플랜 이름", "플랜 칸에 대표 이름 쓰기"]]
            .map(([t, label, tt]) => `<button type="button" class="yg-tog ${t} ${ygShow[t] ? "on" : ""}" data-tog="${t}" aria-pressed="${ygShow[t]}" title="${tt} 켜기 / 끄기">${t === "names" ? "" : `<i class="yg-c ${t}"></i>`}${label}</button>`).join("")}</span></div>
        ${grid}
        ${legend ? `<div class="yg-legend">${legend}</div>` : ""}
      </section>`;
  }

  return { render, yearFrame, holMark };
})();
