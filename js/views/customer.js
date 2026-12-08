/**
 * @file js/views/customer.js
 * @description 고객 공유 화면 (휴대폰 한 장 스크롤). 관리자 · TC 화면의 "고객" 탭과 share.html 이 같이 쓴다.
 *   순서: 어필(상품 소개) → 출발 안내(집결 · 항공) → 간단 일정표(하루 한 줄) → 포함 · 불포함 → 준비물 · 유의사항 → 긴급 연락.
 *   원가 · 명단 · TC 전용 연락처는 이 화면에 오지 않는다 (share.html 은 DB 함수 get_shared_plan 이 걸러서 준다).
 */
window.CustomerView = (function () {
  const { esc, icon, fmtDate, nights, planColor, dayColor, telHref } = Shell;

  /* 고객에게 A4 로 나눠 준 안내문(설명회 자료)을 문구 · 순서 그대로 A4 한 장 모양으로 보여 준다 — itinerary.handout
     { brand, title, meta, sections: [{ h, text | list | table:{head,rows} | cols:[{h,text|list}] }], footer } */
  function handout(H) {
    const txt = s => esc(s || "").replace(/\n/g, "<br>");
    const block = s => `${s.h ? `<h3>${esc(s.h)}</h3>` : ""}
      ${s.text ? `<p>${txt(s.text)}</p>` : ""}
      ${s.list ? `<ul>${s.list.map(x => `<li>${txt(x)}</li>`).join("")}</ul>` : ""}
      ${s.table ? `<table><thead><tr>${s.table.head.map(x => `<th>${esc(x)}</th>`).join("")}</tr></thead>
        <tbody>${s.table.rows.map(r => `<tr>${r.map((x, i) => `<${i ? "td" : "th"}>${txt(x)}</${i ? "td" : "th"}>`).join("")}</tr>`).join("")}</tbody></table>` : ""}
      ${s.cols ? `<div class="ho-cols">${s.cols.map(cl => `<div>${block(cl)}</div>`).join("")}</div>` : ""}`;
    return `<div class="ho-wrap"><div class="ho-tools no-print"><span class="muted" style="font-size:13px">나눠 드린 안내문 (A4)</span>
        <button class="btn sm" onclick="window.print()">${icon("printer", "ic-14")} 인쇄</button></div>
      <article class="ho-page">
        <header><div class="ho-brand">${esc(H.brand || "YAHO TRAVEL · 야호트래블")}</div><h1>${esc(H.title || "")}</h1>${H.meta ? `<div class="ho-meta">${txt(H.meta)}</div>` : ""}</header>
        ${(H.sections || []).map(s => `<section>${block(s)}</section>`).join("")}
        ${H.footer ? `<footer>${txt(H.footer)}</footer>` : ""}
      </article></div>`;
  }

  function render(el, plan) {
    const T = plan.itinerary || {}, A = T.appeal || {}, c = planColor(plan);
    if (T.handout && (T.handout.sections || []).length) { el.innerHTML = handout(T.handout); return; }
    const places = T.places || {};
    const M = T.meeting;
    const contacts = (T.contacts || []).filter(x => !x.tc);
    const ins = T.insurance || {};
    // 가는 편 · 오는 편은 날짜로 가린다: 가장 이른 날 = 가는 편, 가장 늦은 날 = 오는 편 (팀마다 편이 달라 가는 편이 여럿일 수 있다).
    //   날짜가 없거나 모두 같은 날이면 예전처럼 첫 줄만 가는 편
    const fdates = (T.flights || []).map(f => f.date).filter(Boolean).sort(), goDate = fdates[0], backDate = fdates[fdates.length - 1];
    const leg = (f, i) => goDate && goDate !== backDate ? (f.date === goDate ? "가는 편" : f.date === backDate ? "오는 편" : "항공편") : (i ? "오는 편" : "가는 편");

    el.innerHTML = `<div class="cust">
      <section class="hero" style="background:${c.fill};color:${c.ink}">
        <div style="font-size:13px;font-weight:700;letter-spacing:.04em">YAHO TRAVEL · ${fmtDate(plan.start_date, true)} ~ ${fmtDate(plan.end_date, true)} · ${nights(plan)}박 ${nights(plan) + 1}일</div>
        <h1>${esc(A.headline || plan.title)}</h1>
        ${A.lead ? `<p>${esc(A.lead)}</p>` : ""}
        <p style="font-size:14px;opacity:.85">${esc(plan.group_name || "")}${plan.group_name ? " · " : ""}${esc(plan.pax)}명</p>
      </section>

      ${(A.highlights || []).length ? `<div class="hl">${A.highlights.map((h, i) => `<div class="card">
        <span class="day-dot" style="background:${c.fill};color:${c.ink}">${i + 1}</span>
        <div><b>${esc(h.title)}</b><div class="muted" style="font-size:14px;margin-top:2px">${esc(h.text)}</div></div></div>`).join("")}</div>` : ""}

      <h2>${icon("plane")} 출발 안내</h2>
      ${M ? `<div class="card" style="margin-bottom:10px">
        <div class="muted" style="font-size:13px">공항 집결</div>
        <div style="font-size:30px;font-weight:800;font-variant-numeric:tabular-nums">${esc(M.time)} ${M.confirmed ? "" : '<span class="badge est" style="font-size:13px;vertical-align:middle">확정 전</span>'}</div>
        <div style="font-weight:700">${fmtDate(M.date, true)}</div>
        <div style="margin-top:4px">${icon("map-pin", "ic-14")} ${esc(M.place)}</div>
        ${M.note ? `<div class="muted" style="font-size:13px;margin-top:6px">${esc(M.note)}</div>` : ""}</div>` : ""}
      <div class="grid g2">${(T.flights || []).map((f, i) => `<div class="card">
        <div class="muted" style="font-size:13px">${leg(f, i)}${f.team ? " · " + esc(f.team) : ""} · ${fmtDate(f.date, true)} · ${esc(f.no)}</div>
        <div class="flight-card"><div><div class="t">${esc(f.dep)}</div>${esc(f.from)}</div><div class="muted">${icon("plane")}</div><div><div class="t">${esc(f.arr)}</div>${esc(f.to)}</div></div></div>`).join("")}</div>

      <h2>${icon("calendar")} 일정 한눈에</h2>
      <div class="days">${(T.days || []).map(d => {
        const dc = dayColor(d.d, T.dayPalette), h = d.hotel ? places[d.hotel] : null;
        return `<div class="d"><div class="dl"><span style="color:${dc.ink};background:${dc.fill};padding:1px 8px;border-radius:999px">${esc(d.d)}일차</span><small>${esc((T.dateLabels || [])[d.d - 1] || "")}</small></div>
          <div><div>${esc(d.summary)}</div>
          <div class="m">${icon("utensils", "ic-14")} 조 ${esc(d.meals[0])} · 중 ${esc(d.meals[1])} · 석 ${esc(d.meals[2])}<br>${icon("bed", "ic-14")} ${h ? esc(Shell.placeName(h)) : "귀국"}</div></div></div>`;
      }).join("")}</div>
      <p class="muted" style="font-size:13px">날씨 · 도로 사정에 따라 순서가 바뀔 수 있으며, 현지에서 인솔자가 안내합니다.</p>

      ${(A.includes || A.excludes) ? `<h2>포함 · 불포함</h2>
      <div class="grid g2"><div class="card"><b>포함</b><ul>${(A.includes || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>
        <div class="card"><b>불포함</b><ul>${(A.excludes || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul></div></div>` : ""}

      ${(A.pack || []).length ? `<details><summary>준비물 (${A.pack.length})</summary><ul>${A.pack.map(([t, n]) => `<li><b>${esc(t)}</b>${n ? ` <span class="muted">— ${esc(n)}</span>` : ""}</li>`).join("")}</ul></details>` : ""}
      ${(A.notices || []).length ? `<details><summary>알아두실 점</summary><ul>${A.notices.map(x => `<li>${esc(x)}</li>`).join("")}</ul></details>` : ""}

      <h2>${icon("phone")} 긴급 연락</h2>
      <div class="grid" style="gap:8px">
        ${contacts.filter(x => x.group === "company").map(x => callCard(x.role, x.tel, telHref(x), x.note)).join("")}
        ${callCard(`여행자보험${ins.company ? " · " + ins.company : ""}`, ins.phone, ins.phone ? telHref(ins) : null, ins.phone ? (ins.label || "해외 긴급지원 (24시간)") : "보험사 안내는 출발 전에 드립니다")}
      </div>
      <p class="muted" style="font-size:12px;margin-top:24px">야호트래블 · 국내외여행업 제2026-000001호 · ${esc(window.APP_CONFIG.tel)}</p>
    </div>`;
  }

  function callCard(label, num, href, note) {
    return href ? `<a class="card call" href="${esc(href)}"><span class="ic-wrap">${icon("phone")}</span><span><b>${esc(label)}</b><span class="num" style="display:block">${esc(num)}</span>${note ? `<small>${esc(note)}</small>` : ""}</span></a>`
      : `<div class="card call missing"><span class="ic-wrap">${icon("phone")}</span><span><b>${esc(label)}</b>${note ? `<small>${esc(note)}</small>` : ""}</span></div>`;
  }

  return { render, callCard };
})();
