/**
 * @file js/views/admin.js
 * @description 관리자 화면 (admin · staff). 비용 정보와 서류가 있는 화면이라 넓은 화면을 기준으로 만든다.
 *   하위 화면: 요약 | 비용 | 명단 | 입금 | 서류 | 일정 자료 | 일정 이력   (발행 서류 한 장은 docs.js — #/plans/<id>/admin/doc/<종류>)
 *   일정 자료는 저장 전에 Itin.check(itinerary.js)로 화면이 멈출 모양을 걸러 낸다. 계산(calc · priceText)은 docs.js 도 같이 쓴다.
 *   일정 항목 번호 · 판 번호 · 이력은 DB 가 정한다(itinerary.js 머리글). 화면은 판 번호를 보여 주고, 저장할 때 근거(itin_note)를 함께 보내며,
 *     일정 이력(Itin.diff)과 직원용 읽기 주소(요약 — 배정된 직원마다 하나, 만들기 · 끊기)를 다룬다. 이 칸이 없는 DB · 데모에서는 숨긴다(Store.itinTracked).
 *   저장소 파일(plan-files): 목록에서 지우거나 새 파일로 바꾸면 DB 저장이 끝난 뒤 옛 파일을 저장소에서도 지운다(saveList · 비용 「저장」).
 *     저장이 실패하면 방금 올린 파일을 도로 지운다. 「일정 자료」 글상자(JSON)로 목록을 고친 것은 파일을 지우지 않는다 — 통째로 붙여 넣는 도구라 되돌릴 수 없는 삭제를 걸지 않는다.
 */
window.AdminView = (function () {
  const { esc, icon, won, yen, num, fmtDate, STATUS, pick, planColor } = Shell;
  const SUBS = [["summary", "home", "요약"], ["budget", "wallet", "비용"], ["members", "users", "명단"], ["payments", "check", "입금"], ["docs", "file-text", "서류"], ["data", "edit", "일정 자료"], ["history", "clock", "일정 이력"]];
  // DB 시각(timestamptz) → 이 기기 시각 「2026.12.18 14:03」
  const when = ts => { const d = new Date(ts); return ts && !isNaN(d) ? `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : "—"; };
  const ST = { receipt: ["결제 완료", "p3"], booked: ["예약 · 현장 결제", "p1"], onsite: ["현장 정산 예정", ""], unverified: ["증빙 없음", "p5"] };
  // 비용 항목 상태 배지 — 표에 없는 상태는 저장된 글자를 그대로(이스케이프해서) 보여 준다
  const stBadge = k => { const st = pick(ST, k, null); return `<span class="badge ${st ? st[1] : ""}">${st ? st[0] : esc(k)}</span>`; };

  /* ---------- 저장소 파일 뒷정리 ---------- */
  const MAX_FILE = 10 * 1024 * 1024;   // 저장소(plan-files) 한도와 같다
  // 이 플랜 폴더에 있는 파일만 센다 — 다른 플랜 자료를 옮겨 붙인 경로는 건드리지 않는다
  const ownFiles = (plan, paths) => [...new Set(paths.filter(p => typeof p === "string" && p.startsWith(plan.id + "/")))];
  const finFiles = (plan, items) => ownFiles(plan, (items || []).map(it => it && it.file_path));
  const itinFiles = (plan, T) => ownFiles(plan, ["docs", "proofs", "promo"].flatMap(k => ((T || {})[k] || []).map(x => x && x.file)));
  // 저장소에서 파일을 지우고, 지우지 못한 개수를 돌려준다(0 = 모두 지움). 뒷정리라 실패해도 앞의 저장 결과는 그대로다
  async function dropFiles(paths) {
    if (!paths.length) return 0;
    try { return Math.max(0, paths.length - await Store.removeFiles(paths)); } catch (e) { return paths.length; }
  }
  const savedText = left => left ? `저장했습니다 — 다만 더 쓰지 않는 파일 ${left}개는 저장소에서 지우지 못했습니다` : "저장했습니다";
  // 일정 자료의 목록 하나(key: docs · proofs · promo)를 바꿔 저장하고, 그 결과 어디에도 걸리지 않게 된 파일을 저장소에서 지운다.
  //   fresh: 이번에 새로 올린 파일 — 저장이 실패하면 도로 지운다(그냥 두면 목록에 없는 파일이 저장소에 남는다).
  //   돌려주는 것: 지우지 못한 파일 수
  async function saveList(plan, key, list, fresh) {
    const before = itinFiles(plan, plan.itinerary);
    try {
      Object.assign(plan, await Store.savePlan(plan.id, { itinerary: Object.assign({}, plan.itinerary, { [key]: list }) }, plan.updated_at));   // 읽은 뒤 남이 고쳤으면 저장하지 않는다 (store.js savePlan)
    } catch (e) { if (fresh) await dropFiles([fresh]); throw e; }
    const after = itinFiles(plan, plan.itinerary);
    return dropFiles(before.filter(p => !after.includes(p)));
  }

  function subnav(plan, cur) {
    // 일정 이력은 일정 판 번호가 있는 DB 에서만 (데모 · 마이그레이션 전 DB 에서는 탭을 숨긴다)
    const subs = SUBS.filter(([id]) => id !== "history" || Store.itinTracked(plan));
    return `<nav class="subnav">${subs.map(([id, ic, l]) => `<a href="#/plans/${plan.id}/admin/${id}" class="${id === cur ? "on" : ""}">${icon(ic, "ic-14")}${l}</a>`).join("")}</nav>`;
  }

  /* ---------- 계산 ---------- */
  function calc(plan, fin) {
    const fx = +fin.fx || 9;
    const krw = it => it.cur === "JPY" ? (v => v == null ? null : v * fx) : (v => v);
    const rows = (fin.items || []).map(it => {
      const k = krw(it), est = k(it.est), act = k(it.act), fore = act != null ? act : est;
      return { ...it, estW: est, actW: act, foreW: fore };
    });
    const sum = f => rows.reduce((s, r) => s + (r[f] || 0), 0);
    // 팀별 요금(fin.tiers)이 있으면 그 합, 없으면 1인 판매가 × 인원
    const revenue = (fin.tiers || []).length ? fin.tiers.reduce((s, t) => s + (t.price || 0) * (t.pax || 0), 0) : (fin.price_per_person || 0) * (plan.pax || 0);
    const estCost = sum("estW"), foreCost = sum("foreW");
    return { fx, rows, revenue, estCost, foreCost, estProfit: revenue - estCost, foreProfit: revenue - foreCost };
  }
  function priceText(plan, fin) {
    return (fin.tiers || []).length ? fin.tiers.map(t => `${esc(t.label)} ${won(t.price)} × ${esc(t.pax)}명`).join(" + ") : `${won(fin.price_per_person)} × ${esc(plan.pax)}명`;
  }

  /* ---------- 판매가 규칙 ----------
   * 2026-12-19 사용자 결정: 판매 총액 = 원가 + 원가 × 이윤율. 그 수익이 최소 수익에 못 미치면 최소 수익이 되도록 판매 총액을 올린다.
   *   1인 판매가는 판매 총액 ÷ 인원을 올림 단위로 올린다. 원가는 예측 원가(calc 의 foreCost — 실제 값이 있으면 실제, 없으면 견적).
   * 세 값(이윤율 · 최소 수익 · 올림 단위)은 코드에 두지 않는다 — 이 저장소와 배포 사이트는 공개라 누구나 읽는다.
   *   DB app_settings 의 price_rule 에 두고(Store.getSetting — 관리자 · 직원만 읽고 관리자만 고친다) 비용 화면의 「값 고치기」에서 바꾼다. 모든 플랜에 같은 값.
   * 권장값은 비용 화면에 보여 주기만 한다. 실제 판매가(price_per_person · tiers)는 사람이 정해 저장한다. */
  const RULE_KEY = "price_rule";
  const RULE_UNITS = [1000, 5000, 10000, 50000, 100000];   // 「값 고치기」에서 고르는 올림 단위(원)
  // DB 에서 읽은 값 → 규칙 { rate: 이윤율(0~1), minProfit: 최소 수익(원, 팀 전체), unit: 1인 판매가 올림 단위(원) }. 값이 없거나 모양이 틀리면 null
  function ruleOf(v) {
    if (!v || typeof v !== "object" || ![v.rate, v.minProfit, v.unit].every(x => typeof x === "number" && isFinite(x))) return null;
    const R = { rate: v.rate, minProfit: Math.round(v.minProfit), unit: Math.round(v.unit) };
    return R.rate >= 0 && R.rate <= 1 && R.minProfit >= 0 && R.unit >= 1 ? R : null;
  }
  // 규칙 읽기 — 못 읽어도 비용 화면은 그대로 쓴다. 돌려주는 것: { R: 규칙(없으면 null), err: 못 읽은 까닭(읽었으면 "") }
  async function loadRule() {
    try { return { R: ruleOf(await Store.getSetting(RULE_KEY)), err: "" }; } catch (e) { return { R: null, err: (e && e.message) || String(e) }; }
  }
  // R: 규칙, cost: 원가(원), pax: 인원 → { profit: 규칙이 바라는 수익, total: 권장 판매 총액, per: 권장 1인 판매가(인원이 없으면 0), raised: 최소 수익에 맞춰 올렸는지 }
  //   원가가 아직 없으면 null. 원 단위 정수로 맞춘 뒤 센다 — 곱셈의 소수 오차 때문에 올림이 한 단위 더 올라가지 않게
  function priceRule(R, cost, pax) {
    const c = Math.round(+cost || 0);
    if (c <= 0) return null;
    const byRate = Math.round(c * R.rate), profit = Math.max(byRate, R.minProfit), total = c + profit;
    return { profit, total, per: pax > 0 ? Math.ceil(total / (pax * R.unit)) * R.unit : 0, raised: byRate < R.minProfit };
  }
  // 수익 ÷ 원가 (%) — 규칙의 이윤율과 견주는 비율. 화면의 다른 % 는 판매 총액에 대한 비율이라 따로 적는다
  const costPct = C => C.foreCost > 0 ? (C.foreProfit / C.foreCost * 100).toFixed(1) : "";
  // 비용 화면의 판매가 규칙 상자 — 규칙으로 낸 권장값과 지금 수익을 견준다. rule: loadRule 이 돌려준 것
  //   팀별 요금(tiers)이 있으면 팀마다 요금이 달라 1인 권장값을 내지 않고 총액만 견준다. 「권장값 넣기」는 화면 사본만 고친다(「저장」을 눌러야 저장된다)
  //   데모는 남에게 보여 주는 화면이라 상자를 그리지 않는다. 값은 관리자만 고친다(「값 넣기」 · 「값 고치기」)
  function ruleBox(plan, fin, C, rule) {
    if (Store.mode === "demo") return "";
    const R = rule.R, canEdit = Store.role() === "admin" && Store.hasSettings && !rule.err;
    const edit = label => canEdit ? `<button class="btn sm" id="rule-edit">${icon("edit", "ic-14")} ${label}</button>` : "";
    if (!R) {
      const why = rule.err ? `규칙 값을 불러오지 못했습니다 — ${esc(rule.err)}`
        : !Store.hasSettings ? "규칙 값을 둘 DB 표(app_settings)가 아직 없습니다. 표를 만들고 값을 넣으면 권장 판매가를 계산합니다."
        : canEdit ? "아직 규칙 값이 없습니다. 「값 넣기」에서 이윤율 · 최소 수익 · 올림 단위를 정하면 권장 판매가를 계산합니다."
        : "아직 규칙 값이 없습니다. 관리자가 값을 넣으면 권장 판매가를 계산합니다.";
      return `<div class="note-box"><div class="spread"><div><b>판매가 규칙</b><br><span class="muted">${why}</span></div><div class="row-actions">${edit("값 넣기")}</div></div></div>`;
    }
    const tiered = (fin.tiers || []).length > 0, pax = tiered ? 0 : +plan.pax || 0;
    const head = `<b>판매가 규칙</b> <span class="muted">원가 + ${+(R.rate * 100).toFixed(2)}% · 최소 수익 ${won(R.minProfit)} · 1인 판매가는 ${num(R.unit)}원 단위로 올림</span>`;
    const S = priceRule(R, C.foreCost, pax);
    if (!S) return `<div class="note-box"><div class="spread"><div>${head}<br><span class="muted">원가 항목을 넣으면 권장 판매가를 계산합니다.</span></div><div class="row-actions">${edit("값 고치기")}</div></div></div>`;
    const want = `권장 판매 총액 <b>${won(S.total)}</b>${S.raised ? " (최소 수익에 맞춰 올림)" : ""}`
      + (S.per ? ` → 1인 <b>${won(S.per)}</b> × ${num(pax)}명 = ${won(S.per * pax)}`
        : `<span class="muted"> · ${tiered ? "팀별 요금이라 총액만 견줍니다" : "인원을 넣으면 1인 판매가를 계산합니다"}</span>`);
    const P = Math.round(C.foreProfit), gap = S.profit - P, short = C.revenue > 0 && gap > 0;
    const target = S.raised ? `최소 수익 ${won(S.profit)}` : `규칙의 수익 ${won(S.profit)}`;
    const now = !(C.revenue > 0) ? "아직 판매가가 없습니다."
      : short ? `${icon("alert", "ic-14")} 지금 수익 ${won(P)}(원가 대비 ${costPct(C)}%) — ${target}보다 ${won(gap)} 적습니다.`
        + (P < 0 ? " 원가가 판매 총액보다 큽니다." : !S.raised && P < R.minProfit ? ` 최소 수익 ${won(R.minProfit)}에도 못 미칩니다.` : "")
      : `지금 수익 ${won(P)} · 원가 대비 ${costPct(C)}% — 규칙을 채웁니다.`;
    const fill = S.per && +fin.price_per_person !== S.per ? `<button class="btn sm" id="use-rule" data-per="${S.per}">권장값 넣기</button>` : "";
    return `<div class="note-box ${short ? "warn" : ""}"><div class="spread"><div>${head}<br>${want}<br>${now}</div><div class="row-actions">${fill}${edit("값 고치기")}</div></div></div>`;
  }

  async function render(el, plan, sub, rest) {
    if (sub === "doc") return Docs.render(el, plan, rest);
    sub = SUBS.some(s => s[0] === sub) ? sub : "summary";
    el.innerHTML = subnav(plan, sub) + `<div id="sub" class="muted">불러오는 중…</div>`;
    const box = el.querySelector("#sub");
    try {
      if (sub === "summary") await summary(box, plan);
      else if (sub === "budget") await budget(box, plan);
      else if (sub === "members") await members(box, plan);
      else if (sub === "payments") await payments(box, plan);
      else if (sub === "docs") await docs(box, plan);
      else if (sub === "data") data(box, plan);
      else if (sub === "history") await history(box, plan);
      box.classList.remove("muted");
    } catch (e) { box.innerHTML = `<div class="note-box warn">불러오지 못했습니다: ${esc(e.message)}</div>`; }
  }

  /* ---------- 요약 ---------- */
  async function summary(box, plan) {
    const [fin, mem, pays] = await Promise.all([Store.getFinance(plan.id), Store.members(plan.id), Store.payments(plan.id)]);
    const C = calc(plan, fin), T = plan.itinerary;
    const paid = pays.reduce((s, p) => s + p.amount, 0);
    const shareUrl = new URL("share.html#" + plan.share_token, location.href).href;
    let staff = [], assigned = [];
    try { [staff, assigned] = await Promise.all([Store.staffList(), Store.assignments(plan.id)]); } catch (e) { /* 권한 없음 */ }
    const tcs = staff.filter(s => s.is_active);
    box.innerHTML = `
      <div class="grid g4">
        <div class="card kpi"><div class="label">판매 총액</div><div class="value">${won(C.revenue)}</div><div class="note">${priceText(plan, fin)}</div></div>
        <div class="card kpi"><div class="label">원가 (실제 · 예측)</div><div class="value">${won(C.foreCost)}</div><div class="note">견적 ${won(C.estCost)} · 100엔 = ${num(C.fx * 100)}원</div></div>
        <div class="card kpi"><div class="label">예상 수익</div><div class="value">${won(C.foreProfit)}</div><div class="note">${C.revenue ? (C.foreProfit / C.revenue * 100).toFixed(1) : 0}% · 견적 ${won(C.estProfit)}</div></div>
        <div class="card kpi"><div class="label">입금</div><div class="value">${won(paid)}</div><div class="note">미수 ${won(C.revenue - paid)} · 명단 ${mem.length}/${esc(plan.pax)}명</div></div>
      </div>
      <h2>출발 전 확인 필요</h2>
      ${(T.checks || []).map(c => `<div class="note-box ${c.level === "warn" ? "warn" : ""}">${c.level === "warn" ? icon("alert", "ic-14") + " " : ""}${esc(c.text)}</div>`).join("") || '<div class="muted">없음</div>'}
      <div class="grid g2" style="margin-top:18px">
        <div class="card"><h3>${icon("link", "ic-14")} 고객 공유 링크</h3>
          <p class="muted" style="font-size:13px;margin:0 0 8px">로그인 없이 이 주소로 고객 화면만 열립니다. 원가 · 명단 · TC 연락처는 보이지 않습니다.</p>
          <div class="row-actions">
            <label style="display:flex;gap:6px;align-items:center;font-size:14px"><input type="checkbox" id="share-on" ${plan.share_enabled ? "checked" : ""}> 공유 켜기</label>
            <button class="btn sm" id="share-copy" ${plan.share_enabled ? "" : "disabled"}>${icon("copy", "ic-14")} 주소 복사</button>
            <a class="btn sm" href="${esc(shareUrl)}" target="_blank" rel="noopener">${icon("external", "ic-14")} 열어 보기</a>
            <button class="btn sm danger" id="share-rotate" title="예전 주소는 더 이상 열리지 않습니다">새 주소로 바꾸기</button></div></div>
        <div class="card"><h3>${icon("users", "ic-14")} TC 배정</h3>
          <p class="muted" style="font-size:13px;margin:0 0 8px">배정된 TC만 이 플랜의 TC · 고객 화면과 고객 명단(여권 제외)을 봅니다.</p>
          ${tcs.length ? tcs.map(s => `<label style="display:flex;gap:8px;align-items:center;font-size:14px;padding:3px 0"><input type="checkbox" data-assign="${esc(s.id)}" ${assigned.includes(s.id) ? "checked" : ""}> ${esc(s.display_name)} <span class="badge">${esc(s.role)}</span></label>`).join("") : '<div class="muted" style="font-size:13px">직원 목록을 볼 수 없습니다</div>'}
        </div>
      </div>
      ${Store.itinTracked(plan) ? '<div class="card" id="staff-links" style="margin-top:12px"></div>' : ""}
      <h2>플랜 정보</h2>
      <div class="card"><form class="form" id="pf">
        <label class="full">상품명<input class="inp" name="title" value="${esc(plan.title)}" maxlength="120"></label>
        <label>단체명<input class="inp" name="group_name" value="${esc(plan.group_name || "")}"></label>
        ${Store.hasSummaryCols ? `<label>대표자 (보이는 그대로)<input class="inp" name="leader_name" value="${esc(plan.leader_name || "")}" maxlength="50" placeholder="예: 홍길동님 · ○○회 1팀 (비우면 단체명)"></label>
        <label>테마<input class="inp" name="theme" value="${esc(plan.theme || "")}" maxlength="120" placeholder="예: 가족여행 · 온천여행 · 사물놀이 공연"></label>
        <label class="full">위치<input class="inp" name="area_label" value="${esc(plan.area_label || "")}" maxlength="120" placeholder="예: 오사카 · 교토 · USJ (비우면 방문 도도부현 이름)"></label>` : ""}
        <label>인원<input class="inp" type="number" name="pax" value="${esc(plan.pax)}" min="0"></label>
        <label>상태<select class="inp" name="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${plan.status === k ? "selected" : ""}>${v[0]}</option>`).join("")}</select></label>
        <label>색<select class="inp" name="color">${[1, 2, 3, 4, 5].map(c => `<option value="${c}" ${plan.color === c ? "selected" : ""}>색 ${c}</option>`).join("")}</select></label>
        <label>방문 도도부현 코드<input class="inp" name="pref_codes" value="${esc((plan.pref_codes || []).join(","))}" placeholder="01,13"></label>
        <label>방문 시정촌 코드<input class="inp" name="muni_codes" value="${esc((plan.muni_codes || []).join(","))}" placeholder="01230,01584"></label>
        <div class="full"><button class="btn primary">저장</button></div></form></div>`;

    box.querySelector("#share-on").onchange = async e => {
      const cb = e.target;
      try { Object.assign(plan, await Store.savePlan(plan.id, { share_enabled: cb.checked })); box.querySelector("#share-copy").disabled = !plan.share_enabled; Shell.toast(plan.share_enabled ? "공유를 켰습니다" : "공유를 껐습니다 — 링크가 열리지 않습니다"); }
      catch (err) { cb.checked = !!plan.share_enabled; Shell.toast(err.message); }   // 저장하지 못했으면 스위치를 실제 상태로 되돌린다
    };
    box.querySelector("#share-copy").onclick = () => Shell.copyText(shareUrl, "고객 공유 주소를 복사했습니다");
    box.querySelector("#share-rotate").onclick = async e => {
      // 되돌릴 수 없다 — 이미 보낸 주소가 모두 죽으므로 한 번 더 묻는다
      if (!confirm("공유 주소를 새로 만들까요?\n지금 주소를 받은 고객은 더 이상 열 수 없습니다 — 새 주소를 다시 보내야 합니다.")) return;
      const b = e.currentTarget; b.disabled = true;
      try { Object.assign(plan, await Store.rotateShare(plan.id)); Shell.toast("새 주소로 바꿨습니다"); summary(box, plan); }
      catch (err) { b.disabled = false; Shell.toast(err.message); }
    };
    const linksBox = box.querySelector("#staff-links");
    if (linksBox) staffLinks(linksBox, plan, staff);
    box.querySelectorAll("[data-assign]").forEach(c => c.onchange = async () => {
      try { await Store.setAssignment(plan.id, c.dataset.assign, c.checked); Shell.toast("배정을 바꿨습니다"); }
      catch (err) { Shell.toast(err.message); c.checked = !c.checked; }
      if (linksBox) staffLinks(linksBox, plan, staff);   // 배정이 바뀌면 직원용 주소 목록도 (배정에서 빼면 그 사람 주소는 DB 가 막는다)
    });
    box.querySelector("#pf").onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const arr = s => s.split(/[,\s]+/).map(x => x.trim()).filter(Boolean);
      try {
        const summary = Store.hasSummaryCols ? { leader_name: (f.leader_name || "").trim() || null, theme: (f.theme || "").trim() || null, area_label: (f.area_label || "").trim() || null } : {};
        Object.assign(plan, await Store.savePlan(plan.id, { title: f.title, group_name: f.group_name || null, ...summary, pax: +f.pax, status: f.status, color: +f.color, pref_codes: arr(f.pref_codes), muni_codes: arr(f.muni_codes) }));
        Shell.toast("저장했습니다"); App.refresh();
      } catch (err) { Shell.toast(err.message); }
    };
  }

  /* ---------- 직원용 읽기 주소 (요약 안의 카드) ----------
   * plans 같은 다른 프로그램이 이 주소로 플랜의 일정(일정 범위, 내부 일정 포함)과 판 번호를 읽어 간다(DB 함수 get_staff_plan).
   * 배정된 직원마다 하나. 끊으면 바로 읽히지 않고 되살리지 않는다(필요하면 새로 만든다).
   * 배정에서 빼거나 직원을 비활성으로 바꾸면 그 사람의 주소는 DB 가 저절로 막는다 — 여기서는 지금 배정된 직원만 보여 준다. */
  async function staffLinks(el, plan, staff) {
    const head = `<h3>${icon("link", "ic-14")} 직원용 읽기 주소 <span class="muted" style="font-weight:400;font-size:13px">· 일정 판 ${esc(plan.itin_version)}</span></h3>`;
    let assigned, links;
    try { [assigned, links] = await Promise.all([Store.assignments(plan.id), Store.staffLinks(plan.id)]); }
    catch (e) { el.innerHTML = head + `<div class="note-box warn">불러오지 못했습니다: ${esc(e.message)}</div>`; return; }
    const people = staff.filter(s => assigned.includes(s.id));
    const live = id => links.find(l => l.staff_id === id && !l.revoked_at);
    const cut = links.filter(l => l.revoked_at).length;
    el.innerHTML = head + `
      <p class="muted" style="font-size:13px;margin:0 0 8px">plans 같은 다른 프로그램이 이 주소로 일정(내부 일정 포함)과 판 번호를 읽어 갑니다. 원가 · 명단 · 연락처는 들어 있지 않습니다.
        배정된 직원마다 따로 만들고, 끊으면 바로 읽히지 않습니다. 주소는 받을 사람에게만 보내 주세요.</p>
      ${people.length ? people.map(s => { const l = live(s.id); return `<div class="spread" style="padding:6px 0;border-top:1px solid var(--line)">
          <span style="font-size:14px">${esc(s.display_name)} <span class="badge">${esc(s.role)}</span>${s.is_active ? "" : ' <span class="badge p5">비활성 — 읽히지 않음</span>'}${l ? ` <span class="muted" style="font-size:12px">${esc(when(l.created_at))} 만듦</span>` : ""}</span>
          <span class="row-actions">${l ? `<button class="btn sm" data-link-copy="${esc(l.id)}">${icon("copy", "ic-14")} 주소 복사</button><a class="btn sm" href="${esc(Store.staffFeedUrl(l.token))}" target="_blank" rel="noopener">${icon("external", "ic-14")} 열어 보기</a><button class="btn sm danger" data-link-cut="${esc(l.id)}">끊기</button>`
            : `<button class="btn sm" data-link-new="${esc(s.id)}" ${s.is_active ? "" : "disabled"}>${icon("plus", "ic-14")} 주소 만들기</button>`}</span></div>`; }).join("")
        : '<div class="muted" style="font-size:13px">배정된 직원이 없습니다 — 위 「TC 배정」에서 먼저 배정하세요</div>'}
      ${cut ? `<div class="muted" style="font-size:12px;margin-top:6px">끊은 주소 ${cut}개 — 다시 읽히지 않습니다</div>` : ""}`;
    const nameOf = id => (staff.find(s => s.id === id) || {}).display_name || "";
    el.querySelectorAll("[data-link-copy]").forEach(b => b.onclick = () => { const l = links.find(x => x.id === b.dataset.linkCopy); if (l) Shell.copyText(Store.staffFeedUrl(l.token), "직원용 읽기 주소를 복사했습니다 — 받을 사람에게만 보내 주세요"); });
    el.querySelectorAll("[data-link-new]").forEach(b => b.onclick = async () => {
      b.disabled = true;
      try { await Store.issueStaffLink(plan.id, b.dataset.linkNew); Shell.toast(`${nameOf(b.dataset.linkNew)}의 주소를 만들었습니다 — 「주소 복사」로 보내 주세요`); }
      catch (err) { Shell.toast(err.message); }
      staffLinks(el, plan, staff);
    });
    el.querySelectorAll("[data-link-cut]").forEach(b => b.onclick = async () => {
      const l = links.find(x => x.id === b.dataset.linkCut); if (!l) return;
      // 되돌릴 수 없다 — 이 주소로 읽던 프로그램(plans 등)은 「원본에 닿지 않음」이 된다
      if (!confirm(`${nameOf(l.staff_id)}의 직원용 읽기 주소를 끊을까요?\n이 주소로는 더 이상 일정을 읽을 수 없습니다 — 되돌릴 수 없고, 필요하면 새 주소를 만들어 다시 보내야 합니다.`)) return;
      b.disabled = true;
      try { Shell.toast(await Store.revokeStaffLink(l.id) ? "주소를 끊었습니다 — 이제 읽히지 않습니다" : "이미 끊긴 주소입니다"); }
      catch (err) { Shell.toast(err.message); }
      staffLinks(el, plan, staff);
    });
  }

  /* ---------- 비용 ----------
   * 화면 사본(fin)을 고치다가 「저장」에서 한 번에 보낸다. 증빙 파일도 그때 올린다 —
   *   「적용」에서 바로 올리면 저장하지 않고 화면을 떠났을 때 어디에도 걸리지 않은 파일이 저장소에 남는다.
   * 저장이 끝나면 더 쓰지 않는 파일(지운 항목 · 바꿔 올린 옛 파일)을 저장소에서 지우고, 저장이 실패하면 이번에 올린 파일을 도로 지운다. */
  async function budget(box, plan) {
    // 화면 사본 — 「저장」 전에는 원본을 건드리지 않는다 (데모는 Store 가 가진 자료를 그대로 돌려주므로 베껴 쓴다)
    const [fin0, rule0] = await Promise.all([Store.getFinance(plan.id), loadRule()]);
    const fin = JSON.parse(JSON.stringify(fin0));
    let rule = rule0;   // 판매가 규칙 (DB 설정) — 「값 고치기」에서 저장하면 바뀐다
    fin.items = fin.items || [];
    let kept = finFiles(plan, fin.items);   // 마지막으로 저장된 상태에 걸려 있는 증빙 파일
    let saveErr = "";                        // 저장 실패 안내 — 알림이 사라진 뒤에도 표 위에 남긴다 (충돌이면 새로 고쳐야 한다)
    const draw = () => {
      const C = calc(plan, fin);
      const cats = [...new Set(C.rows.map(r => r.cat))];
      box.innerHTML = `
        <div class="spread" style="margin-bottom:10px"><div class="row-actions">
          <label class="muted" style="font-size:13px">환율 (원/1엔) <input class="inp" id="fx" type="number" step="0.01" value="${esc(fin.fx)}" style="width:90px"></label>
          ${(fin.tiers || []).length ? fin.tiers.map((t, i) => `<label class="muted" style="font-size:13px">${esc(t.label)} 1인 <input class="inp" data-tier="${i}" type="number" step="1000" value="${esc(t.price)}" style="width:120px"> × ${esc(t.pax)}명</label>`).join("")
            : `<label class="muted" style="font-size:13px">1인 판매가 <input class="inp" id="price" type="number" step="1000" value="${esc(fin.price_per_person)}" style="width:130px"></label>`}</div>
          <div class="row-actions"><button class="btn" id="add">${icon("plus", "ic-14")} 항목</button><button class="btn primary" id="save">저장</button></div></div>${saveErr ? `<div class="note-box warn">${icon("alert", "ic-14")} ${esc(saveErr)}</div>` : ""}
        ${ruleBox(plan, fin, C, rule)}
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>항목</th><th>상태</th><th class="num">견적</th><th class="num">실제 · 예약</th><th class="num">원화 (예측)</th><th class="num">차이</th><th>업체 · 인보이스 · 증빙</th><th></th></tr></thead>
          <tbody>${cats.map(cat => `<tr class="cat"><td colspan="8">${esc(cat)}</td></tr>` + C.rows.map((r, i) => r.cat !== cat ? "" : `<tr>
            <td>${esc(r.name)}<div class="small">${esc(r.basis || "")}</div></td>
            <td>${stBadge(r.status)}</td>
            <td class="num">${r.cur === "JPY" ? yen(r.est) : won(r.est)}</td>
            <td class="num">${r.act == null ? '<span class="muted">—</span>' : r.cur === "JPY" ? yen(r.act) : won(r.act)}</td>
            <td class="num">${won(r.foreW)}</td>
            <td class="num ${r.actW == null ? "" : r.actW < r.estW ? "down" : r.actW > r.estW ? "up" : ""}">${r.actW == null ? "" : (r.actW - r.estW > 0 ? "+" : "") + num(r.actW - r.estW)}</td>
            <td class="small">${esc([r.vendor, r.invoice_no, r.paid_on ? "결제 " + r.paid_on : "", r.evidence].filter(Boolean).join(" · "))}
              ${r._file ? `<span class="badge p1" title="위 「저장」을 누르면 올라갑니다">올릴 파일 · ${esc(r._file.name)}</span>` : r.file_path ? `<a href="#" data-file="${esc(r.file_path)}">${icon("file-text", "ic-14")} 증빙</a>` : ""}</td>
            <td><button class="btn sm" data-edit="${C.rows.indexOf(r)}">${icon("edit", "ic-14")}</button></td></tr>`).join("")).join("")}
            <tr class="sum"><td colspan="2">합계</td><td class="num">${won(C.estCost)}</td><td></td><td class="num">${won(C.foreCost)}</td><td class="num">${num(C.foreCost - C.estCost)}</td><td colspan="2"></td></tr>
            <tr><td colspan="4">판매 ${priceText(plan, fin)}</td><td class="num"><b>${won(C.revenue)}</b></td><td colspan="3"></td></tr>
            <tr class="sum"><td colspan="4">예상 수익</td><td class="num">${won(C.foreProfit)}</td><td class="num" title="판매 총액 대비">${C.revenue ? (C.foreProfit / C.revenue * 100).toFixed(1) + "%" : ""}</td><td colspan="2" class="small">견적 기준 ${won(C.estProfit)}</td></tr>
          </tbody></table></div>
        <p class="muted" style="font-size:13px">실제 금액이 없는 항목은 견적값으로 예측합니다. 엔화 항목은 위 환율로 원화 환산합니다.</p>`;
      box.querySelector("#fx").onchange = e => { fin.fx = +e.target.value || fin.fx; draw(); };
      const pr = box.querySelector("#price"); if (pr) pr.onchange = e => { fin.price_per_person = +e.target.value || 0; draw(); };
      // 권장값 넣기 — 화면 사본의 1인 판매가만 바꾼다 (저장은 「저장」에서)
      const ur = box.querySelector("#use-rule"); if (ur) ur.onclick = () => { fin.price_per_person = +ur.dataset.per; draw(); Shell.toast(`1인 판매가를 ${won(fin.price_per_person)}으로 바꿨습니다 — 「저장」을 눌러야 저장됩니다`); };
      const re = box.querySelector("#rule-edit"); if (re) re.onclick = editRule;
      box.querySelectorAll("[data-tier]").forEach(inp => inp.onchange = e => { fin.tiers[+inp.dataset.tier].price = +e.target.value || 0; draw(); });
      box.querySelector("#save").onclick = save;
      box.querySelector("#add").onclick = () => editItem(-1);
      box.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => editItem(+b.dataset.edit));
      box.querySelectorAll("[data-file]").forEach(a => a.onclick = async e => { e.preventDefault(); try { const u = await Store.fileUrl(a.dataset.file); if (u) window.open(u, "_blank", "noopener"); } catch (err) { Shell.toast(err.message); } });
    };
    async function save() {
      // 저장이 끝날 때까지 이 화면의 단추 · 입력을 잠근다 — 두 번 보내거나, 보내는 사이 고친 것이 돌려받은 값에 덮이지 않게
      box.querySelectorAll("button, input").forEach(x => { x.disabled = true; });
      const fresh = [];   // 이번에 새로 올린 파일 — 저장이 실패하면 도로 지운다
      try {
        const items = [];
        for (const it of fin.items) {
          const { _file, ...row } = it;   // _file: 「적용」에서 골라 둔 파일 (아직 올리지 않음)
          if (_file) { row.file_path = await Store.uploadFile(plan.id, _file); fresh.push(row.file_path); }
          items.push(row);
        }
        const saved = await Store.saveFinance(plan.id, Object.assign({}, fin, { items }));
        Object.assign(fin, JSON.parse(JSON.stringify(saved))); fin.items = fin.items || [];   // 돌려받은 줄(새 updated_at 포함)로 화면 사본을 맞춘다
        const now = finFiles(plan, fin.items), stale = kept.filter(p => !now.includes(p));
        kept = now; saveErr = "";
        Shell.toast(savedText(await dropFiles(stale)));
      } catch (err) {
        await dropFiles(fresh);   // 골라 둔 파일(_file)은 항목에 그대로 남아 있어, 다시 「저장」하면 다시 올린다
        saveErr = err.message; Shell.toast(err.message);
      }
      draw();
    }
    // 판매가 규칙 값 고치기 (관리자) — 저장하면 DB 설정이 바뀌어 모든 플랜의 비용 화면에 같이 적용된다. 이 화면에서 고치던 비용(fin)은 그대로 둔다
    function editRule() {
      const R = rule.R || {}, units = [...new Set(RULE_UNITS.concat(R.unit || []))].sort((a, b) => a - b);
      const md = Shell.modal(`<h3>판매가 규칙 값</h3>
        <p class="muted" style="font-size:13px">권장 판매 총액 = 원가 + 원가 × 이윤율. 그 수익이 최소 수익보다 적으면 최소 수익이 되도록 올립니다.<br>모든 플랜의 비용 화면에 같이 적용되고, 관리자 · 직원만 볼 수 있습니다.</p>
        <form class="form" id="rf">
        <label>이윤율 (원가 대비 %)<input class="inp" type="number" name="pct" min="0" max="100" step="0.01" required value="${R.rate != null ? esc(+(R.rate * 100).toFixed(2)) : ""}"></label>
        <label>최소 수익 (원 · 팀 전체)<input class="inp" type="number" name="minProfit" min="0" step="1" required value="${R.minProfit != null ? esc(R.minProfit) : ""}"></label>
        <label class="full">1인 판매가 올림 단위 (원)<select class="inp" name="unit" required><option value="">고르기</option>${units.map(u => `<option value="${u}" ${u === R.unit ? "selected" : ""}>${num(u)}</option>`).join("")}</select></label>
        <div class="row-actions" style="grid-column:1 / -1"><button class="btn primary">저장</button><button type="button" class="btn" onclick="Shell.closeModal()">취소</button>
          <span class="muted" id="rfmsg" style="font-size:13px"></span></div></form>`, true);
      const msg = md.querySelector("#rfmsg");
      let busy = false;   // 저장하는 사이 또 누르지 않게
      md.querySelector("#rf").onsubmit = async e => {
        e.preventDefault();
        if (busy) return;
        const o = Object.fromEntries(new FormData(e.target));
        const next = o.pct === "" || o.minProfit === "" || o.unit === "" ? null : ruleOf({ rate: Math.round(+o.pct * 100) / 10000, minProfit: +o.minProfit, unit: +o.unit });
        if (!next) { msg.textContent = "값을 다시 확인해 주세요 — 이윤율은 0~100%, 최소 수익은 0원 이상입니다"; return; }
        busy = true; msg.textContent = "저장하는 중…";
        try {
          rule = { R: ruleOf(await Store.saveSetting(RULE_KEY, next)), err: "" };
          Shell.closeModal(); Shell.toast("판매가 규칙을 저장했습니다 — 모든 플랜의 비용 화면에 적용됩니다"); draw();
        } catch (err) { msg.textContent = err.message; }
        busy = false;
      };
    }
    function editItem(i) {
      const it = i >= 0 ? fin.items[i] : { cat: "기타", name: "", cur: "KRW", est: 0, act: null, status: "unverified" };
      const has = it._file ? `올릴 파일: ${it._file.name}` : it.file_path ? "올려 둔 파일 있음" : "";
      const m = Shell.modal(`<h3>${i >= 0 ? "비용 항목 고치기" : "비용 항목 추가"}</h3><form class="form" id="it">
        <label>분류<input class="inp" name="cat" value="${esc(it.cat)}"></label>
        <label>통화<select class="inp" name="cur"><option ${it.cur === "KRW" ? "selected" : ""}>KRW</option><option ${it.cur === "JPY" ? "selected" : ""}>JPY</option></select></label>
        <label class="full">항목<input class="inp" name="name" value="${esc(it.name)}" required></label>
        <label>견적<input class="inp" type="number" name="est" value="${esc(it.est ?? "")}"></label>
        <label>실제 · 예약 (없으면 비움)<input class="inp" type="number" name="act" value="${esc(it.act ?? "")}"></label>
        <label>상태<select class="inp" name="status">${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${it.status === k ? "selected" : ""}>${v[0]}</option>`).join("")}</select></label>
        <label>업체<input class="inp" name="vendor" value="${esc(it.vendor || "")}"></label>
        <label>인보이스 번호<input class="inp" name="invoice_no" value="${esc(it.invoice_no || "")}"></label>
        <label>결제일<input class="inp" type="date" name="paid_on" value="${esc(it.paid_on || "")}"></label>
        <label class="full">근거 · 메모<input class="inp" name="basis" value="${esc(it.basis || "")}"></label>
        <label class="full">증빙 파일 (PDF · 사진, 10MB까지)${has ? ` — ${esc(has)} · 새 파일을 고르면 저장할 때 지금 파일은 지워집니다` : ""}<input class="inp" type="file" name="file" accept=".pdf,image/*"></label>
        <div class="full row-actions"><button class="btn primary">적용</button>${i >= 0 ? '<button type="button" class="btn danger" id="del">삭제</button>' : ""}<button type="button" class="btn" onclick="Shell.closeModal()">취소</button>
          <span class="muted" style="font-size:12px">적용 후 위 「저장」을 눌러야 저장됩니다 (파일도 그때 올라갑니다)</span></div></form>`, true);
      m.querySelector("#it").onsubmit = e => {
        e.preventDefault();
        const f = new FormData(e.target), o = Object.fromEntries(f);
        const file = f.get("file");
        const next = { ...it, cat: o.cat, cur: o.cur, name: o.name, est: o.est === "" ? 0 : +o.est, act: o.act === "" ? null : +o.act, status: o.status, vendor: o.vendor, invoice_no: o.invoice_no, paid_on: o.paid_on || null, basis: o.basis };
        if (file && file.size) {
          // 파일은 「저장」 때 올린다 — 여기서는 올릴 수 있는 파일인지만 먼저 본다
          if (Store.mode === "demo") return Shell.toast("데모에서는 파일을 올릴 수 없습니다 — 로그인 후 사용하세요");
          if (file.size > MAX_FILE) return Shell.toast("파일이 10MB 를 넘습니다 — 줄여서 다시 골라 주세요");
          next._file = file;
        }
        if (i >= 0) fin.items[i] = next; else fin.items.push(next);
        Shell.closeModal(); draw();
      };
      const del = m.querySelector("#del");
      if (del) del.onclick = () => {
        if (it.file_path && !confirm(`「${it.name}」 항목을 지울까요?\n올려 둔 증빙 파일도 「저장」할 때 저장소에서 지워집니다 — 되돌릴 수 없습니다.`)) return;
        fin.items.splice(i, 1); Shell.closeModal(); draw();
      };
    }
    draw();
  }
  /* ---------- 명단 ---------- */
  async function members(box, plan) {
    const list = await Store.members(plan.id);
    const sec = await Store.secrets(plan.id, list.map(m => m.id));
    box.innerHTML = `
      <div class="spread" style="margin-bottom:10px"><div class="muted" style="font-size:13px">${list.length}/${esc(plan.pax)}명 · 여권번호는 관리자만 봅니다 (TC 화면에는 이름 · 전화 · 객실 · 식이만) · 로그인 이메일을 넣으면 그 고객은 본인 여행만 봅니다</div>
        <div class="row-actions"><button class="btn" id="paste">${icon("upload", "ic-14")} 표에서 붙여넣기</button><button class="btn primary" id="add">${icon("plus", "ic-14")} 고객 추가</button></div></div>
      ${Store.mode === "demo" ? '<div class="note-box">데모 자료는 가짜 이름입니다. 로그인 후 실제 명단을 입력하세요.</div>' : ""}
      <div class="tbl-wrap"><table class="tbl people">
        <thead><tr><th>#</th><th>이름</th><th>영문 (여권)</th><th>성별</th><th>생년월일</th><th>전화</th><th>여권번호 · 만료</th><th>객실</th><th>식이 · 메모</th><th></th></tr></thead>
        <tbody>${list.map(m => `<tr><td>${esc(m.seq)}</td><td class="nm">${esc(m.name_ko)}${m.is_leader ? ' <span class="badge p1">대표</span>' : ""}${m.email ? `<div class="small muted" title="고객 로그인 이메일">${esc(m.email)}</div>` : ""}</td><td>${esc(m.name_en || "")}</td>
          <td>${m.gender === "M" ? "남" : m.gender === "F" ? "여" : ""}</td><td>${esc(m.birth_date || "")}</td><td>${esc(m.phone || "")}</td>
          <td>${sec[m.id] ? esc(sec[m.id].passport_no || "") + (sec[m.id].passport_expiry ? ` <span class="small">~${esc(sec[m.id].passport_expiry)}</span>` : "") : '<span class="muted">—</span>'}</td>
          <td>${esc(m.room_label || "")}</td><td class="small">${esc([m.diet_note, m.note].filter(Boolean).join(" · "))}</td>
          <td><button class="btn sm" data-edit="${esc(m.id)}">${icon("edit", "ic-14")}</button></td></tr>`).join("") || `<tr><td colspan="10" class="muted">아직 명단이 없습니다</td></tr>`}</tbody></table></div>`;
    const edit = m => {
      m = m || { seq: list.length + 1 };
      const s = sec[m.id] || {};
      const md = Shell.modal(`<h3>${m.id ? "고객 정보" : "고객 추가"}</h3><form class="form" id="mf">
        <label>순번<input class="inp" type="number" name="seq" value="${esc(m.seq || "")}"></label>
        <label>단체 대표 (총무)<select class="inp" name="is_leader"><option value="false">아니오</option><option value="true" ${m.is_leader ? "selected" : ""}>예</option></select></label>
        <label>이름<input class="inp" name="name_ko" value="${esc(m.name_ko || "")}" required maxlength="50"></label>
        <label class="full">로그인 이메일 (고객이 이 구글 계정으로 들어오면 이 여행만 보임)<input class="inp" type="email" name="email" value="${esc(m.email || "")}" placeholder="name@gmail.com" autocomplete="off"></label>
        <label>영문 (여권 표기)<input class="inp" name="name_en" value="${esc(m.name_en || "")}" style="text-transform:uppercase"></label>
        <label>성별<select class="inp" name="gender"><option value="">—</option><option value="F" ${m.gender === "F" ? "selected" : ""}>여</option><option value="M" ${m.gender === "M" ? "selected" : ""}>남</option></select></label>
        <label>생년월일<input class="inp" type="date" name="birth_date" value="${esc(m.birth_date || "")}"></label>
        <label>휴대폰<input class="inp" name="phone" value="${esc(m.phone || "")}" placeholder="010-0000-0000"></label>
        <label>객실 묶음<input class="inp" name="room_label" value="${esc(m.room_label || "")}" placeholder="A"></label>
        <label>여권번호 (관리자만)<input class="inp" name="passport_no" value="${esc(s.passport_no || "")}" style="text-transform:uppercase"></label>
        <label>여권 만료일<input class="inp" type="date" name="passport_expiry" value="${esc(s.passport_expiry || "")}"></label>
        <label class="full">국내 비상연락 (이름 · 관계 · 번호)<input class="inp" name="emergency_contact" value="${esc(m.emergency_contact || "")}"></label>
        <label class="full">알레르기 · 식이<input class="inp" name="diet_note" value="${esc(m.diet_note || "")}"></label>
        <label class="full">메모<input class="inp" name="note" value="${esc(m.note || "")}"></label>
        <div class="full row-actions"><button class="btn primary">저장</button>${m.id ? '<button type="button" class="btn danger" id="del">삭제</button>' : ""}<button type="button" class="btn" onclick="Shell.closeModal()">취소</button></div></form>`, true);
      md.querySelector("#mf").onsubmit = async e => {
        e.preventDefault();
        const o = Object.fromEntries(new FormData(e.target));
        try {
          // 여권 정보는 방금 저장한 바로 그 사람(돌려받은 id)에게 붙인다 — 목록 맨 끝 사람으로 짐작하지 않는다
          const mid = (await Store.saveMember(plan.id, { ...o, id: m.id, seq: +o.seq || 0, is_leader: o.is_leader === "true", name_en: (o.name_en || "").toUpperCase() })).id;
          if (o.passport_no || o.passport_expiry || sec[mid]) await Store.saveSecret(plan.id, mid, { passport_no: (o.passport_no || "").toUpperCase(), passport_expiry: o.passport_expiry });
          Shell.closeModal(); Shell.toast("저장했습니다"); members(box, plan);
        } catch (err) { Shell.toast(err.message); }
      };
      const del = md.querySelector("#del");
      if (del) del.onclick = async () => { if (!confirm(`${m.name_ko} 님을 명단에서 지울까요? 되돌릴 수 없습니다.`)) return; try { await Store.deleteMember(plan.id, m.id); Shell.closeModal(); members(box, plan); } catch (err) { Shell.toast(err.message); } };
    };
    box.querySelector("#add").onclick = () => edit(null);
    box.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => edit(list.find(x => x.id === b.dataset.edit)));
    box.querySelector("#paste").onclick = () => {
      const md = Shell.modal(`<h3>엑셀 표에서 붙여넣기</h3>
        <p class="muted" style="font-size:13px">엑셀에서 아래 순서의 열을 복사해 붙여넣으세요 (탭으로 구분, 머리줄 없이).<br><b>이름 · 영문 · 성별(남/여) · 생년월일(YYYY-MM-DD) · 휴대폰 · 여권번호 · 여권만료 · 객실</b></p>
        <textarea class="inp" id="tsv" rows="8" style="width:100%;font-family:var(--font-mono);font-size:12px"></textarea>
        <div class="row-actions" style="margin-top:10px"><button class="btn primary" id="go">추가</button><button class="btn" onclick="Shell.closeModal()">취소</button>
          <span class="muted" id="pmsg" style="font-size:13px"></span></div>`, true);
      const ta = md.querySelector("#tsv"), go = md.querySelector("#go"), pmsg = md.querySelector("#pmsg");
      let n = list.length;   // 지금까지 매긴 순번 — 일부만 들어간 뒤 다시 눌러도 이어서 매긴다
      go.onclick = async () => {
        const lines = ta.value.split(/\r?\n/).filter(l => l.split("\t")[0].trim());
        if (!lines.length) { pmsg.textContent = "붙여넣은 줄이 없습니다"; return; }
        go.disabled = true;   // 저장이 끝나기 전에 또 누르면 같은 사람이 두 번 들어간다
        let added = 0, half = "";   // half: 이름은 들어갔는데 여권 정보를 넣다 멈춘 사람
        try {
          for (const line of lines) {
            pmsg.textContent = `추가하는 중… ${added} / ${lines.length}`;
            // 열이 모자란 줄(뒤쪽 칸을 비운 줄)도 받는다 — 없는 칸은 빈 값
            const [ko = "", en = "", g = "", b = "", ph = "", pp = "", pe = "", room = ""] = line.split("\t").map(x => (x || "").trim());
            const saved = await Store.saveMember(plan.id, { seq: n + 1, name_ko: ko, name_en: en.toUpperCase(), gender: g === "남" || g === "M" ? "M" : g === "여" || g === "F" ? "F" : "", birth_date: b, phone: ph, room_label: room, is_leader: false });
            n++; added++;
            if (pp || pe) { half = ko; await Store.saveSecret(plan.id, saved.id, { passport_no: pp.toUpperCase(), passport_expiry: pe }); half = ""; }
          }
          Shell.closeModal(); Shell.toast(`${added}명을 추가했습니다`); members(box, plan);
        } catch (err) {
          // 들어간 줄은 글상자에서 뺀다 — 고쳐서 다시 눌러도 앞사람이 두 번 들어가지 않게
          ta.value = lines.slice(added).join("\n");
          pmsg.textContent = `${added}명만 추가했습니다${half ? ` (${half} 님은 여권 정보가 빠졌습니다 — 명단에서 직접 넣어 주세요)` : ""}. 남은 ${lines.length - added}줄 첫 줄에서 멈췄습니다: ${err.message}`;
          go.disabled = false;
          if (added) members(box, plan);   // 뒤쪽 명단은 들어간 만큼 바로 보이게
        }
      };
    };
  }

  /* ---------- 입금 ---------- */
  async function payments(box, plan) {
    const [pays, mem, fin] = await Promise.all([Store.payments(plan.id), Store.members(plan.id), Store.getFinance(plan.id)]);
    const total = calc(plan, fin).revenue, paid = pays.reduce((s, p) => s + p.amount, 0);
    box.innerHTML = `
      <div class="grid g3"><div class="card kpi"><div class="label">받을 금액</div><div class="value">${won(total)}</div></div>
        <div class="card kpi"><div class="label">입금</div><div class="value">${won(paid)}</div></div>
        <div class="card kpi"><div class="label">미수</div><div class="value">${won(total - paid)}</div></div></div>
      <div class="spread" style="margin:16px 0 8px"><h2 style="margin:0">입금 기록</h2><button class="btn primary" id="add">${icon("plus", "ic-14")} 입금 기록</button></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>날짜</th><th>입금자</th><th>방법</th><th class="num">금액</th><th>메모</th><th>영수증</th><th></th></tr></thead>
        <tbody>${pays.map(p => `<tr><td>${esc(p.paid_on)}</td><td>${esc(p.payer)}</td><td>${esc(p.method)}</td><td class="num">${won(p.amount)}</td><td class="small">${esc(p.note || "")}</td>
          <td>${p.receipt_no ? `<a class="btn sm" href="#/plans/${plan.id}/admin/doc/receipt/${p.id}">${icon("printer", "ic-14")} ${esc(p.receipt_no)}</a>` : `<a class="btn sm" href="#/plans/${plan.id}/admin/doc/receipt/${p.id}">발행</a>`}</td>
          <td><button class="btn sm" data-edit="${esc(p.id)}">${icon("edit", "ic-14")}</button></td></tr>`).join("") || `<tr><td colspan="7" class="muted">아직 입금 기록이 없습니다</td></tr>`}</tbody></table></div>`;
    const edit = p => {
      p = p || { paid_on: Shell.todayIso(), method: "계좌이체" };   // 한국 날짜
      const md = Shell.modal(`<h3>입금 기록</h3><form class="form" id="pf">
        <label>입금자<input class="inp" name="payer" value="${esc(p.payer || "")}" required list="mlist"><datalist id="mlist">${mem.map(m => `<option value="${esc(m.name_ko)}">`).join("")}</datalist></label>
        <label>금액 (환불은 음수)<input class="inp" type="number" name="amount" value="${esc(p.amount || "")}" required></label>
        <label>날짜<input class="inp" type="date" name="paid_on" value="${esc(p.paid_on)}" required></label>
        <label>방법<select class="inp" name="method">${["계좌이체", "카드", "현금"].map(x => `<option ${p.method === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
        <label class="full">메모 (계약금 · 잔금 등)<input class="inp" name="note" value="${esc(p.note || "")}"></label>
        <div class="full row-actions"><button class="btn primary">저장</button>${p.id ? '<button type="button" class="btn danger" id="del">삭제</button>' : ""}<button type="button" class="btn" onclick="Shell.closeModal()">취소</button></div></form>`);
      md.querySelector("#pf").onsubmit = async e => {
        e.preventDefault();
        const o = Object.fromEntries(new FormData(e.target));
        const mm = mem.find(m => m.name_ko === o.payer);
        try { await Store.savePayment(plan.id, { ...p, ...o, member_id: mm ? mm.id : null }); Shell.closeModal(); payments(box, plan); } catch (err) { Shell.toast(err.message); }
      };
      const del = md.querySelector("#del");
      if (del) del.onclick = async () => { if (!confirm("이 입금 기록을 지울까요?")) return; try { await Store.deletePayment(plan.id, p.id); Shell.closeModal(); payments(box, plan); } catch (err) { Shell.toast(err.message); } };
    };
    box.querySelector("#add").onclick = () => edit(null);
    box.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => edit(pays.find(x => x.id === b.dataset.edit)));
  }

  /* ---------- 서류 ---------- */
  /* TC 전달 서류 (itinerary.kit): 출발 전 직원이 출력해서 TC 에게 넘기는 종이 서류 체크리스트.
     [{ id, title, qty, note, ready, handed }] — 고객에게는 주지 않는다 (Store.customerize · DB 함수 모두 목록에 없음).
     기본 목록은 1208 애광원 사이타마 시찰 때 실제로 챙긴 서류를 일반화한 것 */
  const KIT_TEMPLATE = [
    ["여권 명단 (한국어)", "", "TC 보관 · 인원 확인"],
    ["여권 명단 (일본어)", "", "현지 버스 회사 전달용"],
    ["항공사 요청사항", "", "휠체어 · 기내식 등 특별 요청"],
    ["항공 단체 예약정보", "", "공항 카운터 제시"],
    ["일정확인서 · 방문 기획서", "", "방문처 · 입국 심사 대비"],
    ["숙박 · 조식 안내", "", ""],
    ["여행 일정표 (가격 제거)", "", "고객 배포용"],
    ["식사 예약서", "", ""],
    ["현지 버스 정리표", "", "기사님 전달용"],
    ["호텔 예약 메일", "", "체크인 때 제시"]
  ];
  function kitHtml(plan) {
    const kit = plan.itinerary.kit || [];
    const n = k => kit.filter(x => x[k]).length;
    return `<div class="spread" style="margin-bottom:8px"><h2 style="margin:0">TC 전달 서류 (종이)</h2><div class="row-actions">
        ${kit.length ? "" : '<button class="btn" id="kit-tpl">기본 목록 넣기</button>'}
        <a class="btn" href="#/plans/${plan.id}/admin/doc/kit">${icon("printer", "ic-14")} 목록 인쇄</a>
        <button class="btn primary" id="kit-add">${icon("plus", "ic-14")} 추가</button></div></div>
      <p class="muted" style="font-size:13px;margin-top:0">출발 전에 출력해서 TC 에게 넘길 종이 서류입니다. 출력하면 「준비」, TC 에게 넘기면 「전달」을 체크하세요.
        TC 화면 「긴급」 탭에 목록과 받은 여부가 나옵니다 (고객에게는 안 보임). ${kit.length ? `<b id="kit-count">준비 ${n("ready")}/${kit.length} · 전달 ${n("handed")}/${kit.length}</b>` : ""}</p>
      <div class="tbl-wrap" style="margin-bottom:18px"><table class="tbl kit-tbl"><thead><tr><th>준비</th><th>전달</th><th>서류</th><th>매수</th><th>메모</th><th></th></tr></thead>
        <tbody>${kit.map((d, i) => `<tr class="${d.handed ? "done" : ""}">
          <td><input type="checkbox" data-kit="${i}:ready" ${d.ready ? "checked" : ""} aria-label="${esc(d.title)} 준비"></td>
          <td><input type="checkbox" data-kit="${i}:handed" ${d.handed ? "checked" : ""} aria-label="${esc(d.title)} 전달"></td>
          <td><b>${esc(d.title)}</b></td><td class="small">${esc(d.qty || "")}</td><td class="small">${esc(d.note || "")}</td>
          <td><button class="btn sm" data-kit-edit="${i}" aria-label="고치기">${icon("edit", "ic-14")}</button></td></tr>`).join("")
          || '<tr><td colspan="6" class="muted">아직 없습니다 — 「기본 목록 넣기」로 시작하거나 하나씩 추가하세요</td></tr>'}</tbody></table></div>`;
  }
  function wireKit(box, plan) {
    const kit = () => (plan.itinerary.kit || []).slice();
    const save = async list => { const it = Object.assign({}, plan.itinerary, { kit: list }); await Store.savePlan(plan.id, { itinerary: it }); plan.itinerary = it; };
    const again = () => docs(box, plan);
    const tpl = box.querySelector("#kit-tpl");
    if (tpl) tpl.onclick = async () => {
      try { await save(KIT_TEMPLATE.map(([title, qty, note], i) => Object.assign({ id: "kit-" + Date.now().toString(36) + i, title }, qty ? { qty } : {}, note ? { note } : {}))); again(); }
      catch (e) { Shell.toast(e.message); }
    };
    box.querySelectorAll("[data-kit]").forEach(cb => cb.onchange = async () => {
      const [i, k] = cb.dataset.kit.split(":"), list = kit();
      list[+i] = Object.assign({}, list[+i], { [k]: cb.checked });
      if (k === "handed" && cb.checked) list[+i].ready = true;   // 넘겼으면 준비된 것
      if (k === "ready" && !cb.checked) list[+i].handed = false;
      try { await save(list); again(); } catch (e) { cb.checked = !cb.checked; Shell.toast(e.message); }
    });
    const edit = i => {
      const d = i == null ? {} : kit()[i];
      const md = Shell.modal(`<h3>${i == null ? "TC 전달 서류 추가" : "TC 전달 서류"}</h3><form class="form" id="kf">
        <label class="full">서류<input class="inp" name="title" value="${esc(d.title || "")}" required maxlength="80" placeholder="여권 명단 (일본어)"></label>
        <label>매수<input class="inp" name="qty" value="${esc(d.qty || "")}" maxlength="30" placeholder="2페이지 · 2매씩 8장"></label>
        <label>메모<input class="inp" name="note" value="${esc(d.note || "")}" maxlength="80" placeholder="현지 버스 회사 전달용"></label>
        <div class="full row-actions"><button class="btn primary">저장</button>${i != null ? '<button type="button" class="btn danger" id="kdel">삭제</button>' : ""}<button type="button" class="btn" onclick="Shell.closeModal()">취소</button></div></form>`, true);
      md.querySelector("#kf").onsubmit = async e => {
        e.preventDefault();
        const o = Object.fromEntries(new FormData(e.target)), list = kit();
        const out = Object.assign({}, d, { id: d.id || "kit-" + Date.now().toString(36), title: o.title.trim(), qty: o.qty.trim(), note: o.note.trim() });
        ["qty", "note"].forEach(k => { if (!out[k]) delete out[k]; });
        if (i == null) list.push(out); else list[i] = out;
        try { await save(list); Shell.closeModal(); again(); } catch (err) { Shell.toast(err.message); }
      };
      const del = md.querySelector("#kdel");
      if (del) del.onclick = async () => {
        if (!confirm(`「${d.title}」을 목록에서 지울까요?`)) return;
        try { await save(kit().filter((_, k) => k !== i)); Shell.closeModal(); again(); } catch (err) { Shell.toast(err.message); }
      };
    };
    box.querySelector("#kit-add").onclick = () => edit(null);
    box.querySelectorAll("[data-kit-edit]").forEach(b => b.onclick = () => edit(+b.dataset.kitEdit));
  }

  async function docs(box, plan) {
    const issued = await Store.documents(plan.id);
    const field = plan.itinerary.docs || [];
    box.innerHTML = kitHtml(plan) + `<div class="spread" style="margin-bottom:8px"><h2 style="margin:0">현장 서류</h2><button class="btn primary" id="fd-add">${icon("plus", "ic-14")} 서류 추가</button></div>
      <p class="muted" style="font-size:13px;margin-top:0">세관 · 입국 안내문, 초청장, 전자항공권처럼 현장에서 바로 꺼내 보여 줄 서류입니다. TC · 고객 화면의 「긴급」 탭 맨 위에 나옵니다.
        <b>여권번호 같은 개인정보는 넣지 마세요.</b></p>
      <div class="tbl-wrap" style="margin-bottom:18px"><table class="tbl"><thead><tr><th>제목</th><th>언제</th><th>보는 사람</th><th>내용</th><th></th></tr></thead>
        <tbody>${field.map((d, i) => `<tr><td><b>${esc(d.title || "")}</b></td><td class="small">${esc(d.when || "")}</td>
          <td>${d.audience === "all" ? '<span class="badge p2">고객 · TC</span>' : '<span class="badge">TC만</span>'}</td>
          <td class="small">${d.body ? "글" : ""}${d.body && d.file ? " · " : ""}${d.file ? "파일 " + esc(d.file_name || "") : ""}</td>
          <td><button class="btn sm" data-fd="${i}">${icon("edit", "ic-14")}</button></td></tr>`).join("") || '<tr><td colspan="5" class="muted">아직 없습니다</td></tr>'}</tbody></table></div>
      ${fileListHtml(plan, "proofs")}
      ${fileListHtml(plan, "promo")}
      <h2>발행 서류</h2>
      <div class="doc-cards">${Docs.KINDS.map(([k, ic, t, d]) => `<div class="card"><b>${icon(ic, "ic-14")} ${t}</b><div class="muted" style="font-size:13px">${d}</div>
        <div class="row-actions"><a class="btn sm" href="#/plans/${plan.id}/admin/doc/${k}">${k === "receipt" ? "입금 목록에서 발행" : "열기 · 인쇄"}</a>
        <span class="muted" style="font-size:12px">발행 ${issued.filter(x => x.kind === k).length}건</span></div></div>`).join("")}</div>
      <h2>발행 기록</h2>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>발행일</th><th>종류</th><th>번호</th><th>제목</th></tr></thead>
        <tbody>${issued.map(x => `<tr><td>${esc(x.issued_on)}</td><td>${esc((Docs.KINDS.find(k => k[0] === x.kind) || [, , x.kind])[2])}</td><td style="font-family:var(--font-mono)">${esc(x.doc_no)}</td><td>${esc(x.title || "")}</td></tr>`).join("") || '<tr><td colspan="4" class="muted">아직 발행한 서류가 없습니다</td></tr>'}</tbody></table></div>`;
    if (box.querySelector('[href$="/doc/receipt"]')) box.querySelector('[href$="/doc/receipt"]').href = `#/plans/${plan.id}/admin/payments`;
    const editField = i => {
      const d = i == null ? { audience: "tc", lang: "ja" } : Object.assign({}, field[i]);
      const md = Shell.modal(`<h3>${i == null ? "현장 서류 추가" : "현장 서류"}</h3><form class="form" id="ff">
        <label class="full">제목<input class="inp" name="title" value="${esc(d.title || "")}" required maxlength="60" placeholder="세관 직원 안내문 (단체 시찰 물품)"></label>
        <label>언제 쓰나<input class="inp" name="when" value="${esc(d.when || "")}" maxlength="60" placeholder="입국 세관 검사 때"></label>
        <label>보는 사람<select class="inp" name="audience"><option value="tc" ${d.audience !== "all" ? "selected" : ""}>TC · 관리자만</option><option value="all" ${d.audience === "all" ? "selected" : ""}>고객 · TC 모두</option></select></label>
        <label>보여 줄 글의 언어<select class="inp" name="lang">${[["ja", "일본어"], ["en", "영어"], ["ko", "한국어"]].map(([v, l]) => `<option value="${v}" ${d.lang === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="full">보여 줄 글 (크게 표시)<textarea class="inp" name="body" rows="7">${esc(d.body || "")}</textarea></label>
        <label class="full">한국어 뜻 (작게 표시)<textarea class="inp" name="body_ko" rows="4">${esc(d.body_ko || "")}</textarea></label>
        <label class="full">첨부 파일 (PDF · 사진, 10MB 이하)${d.file ? ` — 지금: ${esc(d.file_name || d.file)} (새 파일을 고르면 지금 파일은 지워집니다)` : ""}<input class="inp" type="file" name="upload" accept="application/pdf,image/*"></label>
        <div class="full row-actions"><button class="btn primary">저장</button>${i != null ? '<button type="button" class="btn danger" id="fdel">삭제</button>' : ""}<button type="button" class="btn" onclick="Shell.closeModal()">취소</button>
          <span class="muted" id="fmsg" style="font-size:13px"></span></div></form>`, true);
      const msg = md.querySelector("#fmsg");
      let busy = false;   // 올리고 저장하는 사이 또 누르면 같은 파일이 두 번 올라간다
      md.querySelector("#ff").onsubmit = async e => {
        e.preventDefault();
        if (busy) return;
        const f = new FormData(e.target), o = Object.fromEntries(f), up = f.get("upload"), hasUp = !!(up && up.size);
        const out = { id: d.id || "doc-" + Date.now().toString(36), title: o.title.trim(), when: o.when.trim(), audience: o.audience === "all" ? "all" : "tc", lang: o.lang,
          body: o.body.replace(/\s+$/, ""), body_ko: o.body_ko.replace(/\s+$/, ""), file: d.file || "", file_name: d.file_name || "" };
        // 올리기 전에 먼저 거른다 — 걸러질 저장에 파일부터 올리지 않게
        if (!hasUp && out.file && !out.file.includes("/field/" + out.audience + "/")) { Shell.toast("보는 사람을 바꾸면 파일을 다시 올려야 합니다"); return; }
        if (!out.body && !out.file && !hasUp) { msg.textContent = "글이나 파일 중 하나는 있어야 합니다"; return; }
        busy = true;
        let fresh = "";   // 이번에 올린 파일 — 저장이 실패하면 saveList 가 도로 지운다
        try {
          if (hasUp) { msg.textContent = "파일 올리는 중…"; fresh = out.file = await Store.uploadFile(plan.id, up, "field/" + out.audience); out.file_name = up.name; }
          Object.keys(out).forEach(k => { if (out[k] === "") delete out[k]; });
          const list = field.slice(); if (i == null) list.push(out); else list[i] = out;
          const left = await saveList(plan, "docs", list, fresh);   // 바꿔 올렸으면 옛 파일은 여기서 지워진다
          Shell.closeModal(); Shell.toast(savedText(left)); App.refresh();
        } catch (err) { msg.textContent = err.message; }
        busy = false;
      };
      const del = md.querySelector("#fdel");
      if (del) del.onclick = async () => {
        if (busy || !confirm(`「${d.title}」을 목록에서 지울까요?${ownFiles(plan, [d.file]).length ? "\n올려 둔 파일도 저장소에서 지워집니다 — 되돌릴 수 없습니다." : ""}`)) return;
        busy = true;
        try {
          const left = await saveList(plan, "docs", field.filter((_, k) => k !== i));
          Shell.closeModal(); Shell.toast(left ? `목록에서 지웠습니다 — 다만 저장소의 파일 ${left}개는 지우지 못했습니다` : "지웠습니다"); App.refresh();
        } catch (err) { busy = false; Shell.toast(err.message); }
      };
    };    box.querySelector("#fd-add").onclick = () => editField(null);
    box.querySelectorAll("[data-fd]").forEach(b => b.onclick = () => editField(+b.dataset.fd));
    wireFileList(box, plan, "proofs"); wireFileList(box, plan, "promo");
    wireKit(box, plan);
  }

  /* 고객 증빙 서류(itinerary.proofs) · 홍보물(itinerary.promo) — 파일을 올리면 고객 탭 · 홍보 탭에 그대로 나온다 */
  const FL = {
    proofs: { h: "고객 증빙 서류", folder: "proof", accept: "application/pdf,image/*",
      help: "세금계산서 · 현금영수증 · 영수증 · 견적서 · 계약서 · 보험 가입증명처럼 고객이 요구하는 증빙을 올리면, 이 플랜 참가 고객이 「고객」 탭에서 내려받습니다. (공유 링크에는 나오지 않습니다)" },
    promo: { h: "홍보물", folder: "promo", accept: "application/pdf,image/*",
      help: "고객에게 홍보한 자료(어필 PDF · 포스터 · 카드뉴스 그림)를 받은 그대로 올리세요. 「홍보」 탭에서 그대로 보여 주고, 원본 내려받기 · 그림으로 공유(카카오톡 등)를 할 수 있습니다." }
  };
  function fileListHtml(plan, key) {
    const c = FL[key], list = plan.itinerary[key] || [];
    return `<div class="spread" style="margin-bottom:8px"><h2 style="margin:0">${c.h}</h2><button class="btn primary" data-fl-add="${key}">${icon("plus", "ic-14")} 올리기</button></div>
      <p class="muted" style="font-size:13px;margin-top:0">${c.help}</p>
      <div class="tbl-wrap" style="margin-bottom:18px"><table class="tbl"><thead><tr><th>제목</th>${key === "proofs" ? "<th>종류</th><th>발행일</th>" : "<th>설명</th>"}<th>파일</th><th></th></tr></thead>
        <tbody>${list.map((d, i) => `<tr><td><b>${esc(d.title || "")}</b></td>${key === "proofs" ? `<td>${esc(d.kind || "")}</td><td class="small">${esc(d.issued_on || "")}</td>` : `<td class="small">${esc(d.caption || "")}</td>`}
          <td class="small">${esc(d.file_name || "")}</td><td><button class="btn sm" data-fl-edit="${key}:${i}">${icon("edit", "ic-14")}</button></td></tr>`).join("") || `<tr><td colspan="5" class="muted">아직 없습니다</td></tr>`}</tbody></table></div>`;
  }
  function wireFileList(box, plan, key) {
    const c = FL[key], list = plan.itinerary[key] || [];
    const edit = i => {
      const d = i == null ? { issued_on: Shell.todayIso() } : Object.assign({}, list[i]);   // 한국 날짜
      const md = Shell.modal(`<h3>${c.h}${i == null ? " 올리기" : ""}</h3><form class="form" id="flf">
        <label class="full">제목<input class="inp" name="title" value="${esc(d.title || "")}" required maxlength="80" placeholder="${key === "proofs" ? "세금계산서 (단체 여행경비)" : "북해도 온천 3박 4일 일정 어필"}"></label>
        ${key === "proofs" ? `<label>종류<select class="inp" name="kind">${PromoView.PROOF_KINDS.map(k => `<option ${d.kind === k ? "selected" : ""}>${k}</option>`).join("")}</select></label>
          <label>발행일<input class="inp" type="date" name="issued_on" value="${esc(d.issued_on || "")}"></label>
          <label class="full">메모 (고객에게 보임)<input class="inp" name="note" value="${esc(d.note || "")}" maxlength="80" placeholder="공급가액 · 사업자 이름 등"></label>`
        : `<label class="full">설명 (고객에게 보임)<input class="inp" name="caption" value="${esc(d.caption || "")}" maxlength="120"></label>`}
        <label class="full">파일 (PDF · 그림, 10MB 이하)${d.file ? ` — 지금: ${esc(d.file_name || d.file)} (새 파일을 고르면 지금 파일은 지워집니다)` : ""}<input class="inp" type="file" name="upload" accept="${c.accept}" ${d.file || d.url ? "" : "required"}></label>
        <div class="full row-actions"><button class="btn primary">저장</button>${i != null ? '<button type="button" class="btn danger" id="fldel">삭제</button>' : ""}<button type="button" class="btn" onclick="Shell.closeModal()">취소</button>
          <span class="muted" id="flmsg" style="font-size:13px"></span></div></form>`, true);
      const msg = md.querySelector("#flmsg");
      let busy = false;   // 올리고 저장하는 사이 또 누르면 같은 파일이 두 번 올라간다
      md.querySelector("#flf").onsubmit = async e => {
        e.preventDefault();
        if (busy) return;
        busy = true;
        const f = new FormData(e.target), o = Object.fromEntries(f), up = f.get("upload");
        const out = Object.assign({}, d, { id: d.id || key + "-" + Date.now().toString(36), title: o.title.trim() });
        if (key === "proofs") Object.assign(out, { kind: o.kind, issued_on: o.issued_on, note: o.note.trim() }); else out.caption = o.caption.trim();
        let fresh = "";   // 이번에 올린 파일 — 저장이 실패하면 saveList 가 도로 지운다
        try {
          if (up && up.size) { msg.textContent = "파일 올리는 중…"; fresh = out.file = await Store.uploadFile(plan.id, up, c.folder); out.file_name = up.name; }
          Object.keys(out).forEach(k => { if (out[k] === "") delete out[k]; });
          const arr = list.slice(); if (i == null) arr.push(out); else arr[i] = out;
          const left = await saveList(plan, key, arr, fresh);   // 바꿔 올렸으면 옛 파일은 여기서 지워진다
          Shell.closeModal(); Shell.toast(savedText(left)); App.refresh();
        } catch (err) { msg.textContent = err.message; }
        busy = false;
      };
      const del = md.querySelector("#fldel");
      if (del) del.onclick = async () => {
        if (busy || !confirm(`「${d.title}」을 목록에서 지울까요?${ownFiles(plan, [d.file]).length ? "\n올려 둔 파일도 저장소에서 지워집니다 — 되돌릴 수 없습니다." : ""}`)) return;
        busy = true;
        try {
          const left = await saveList(plan, key, list.filter((_, k) => k !== i));
          Shell.closeModal(); Shell.toast(left ? `목록에서 지웠습니다 — 다만 저장소의 파일 ${left}개는 지우지 못했습니다` : "지웠습니다"); App.refresh();
        } catch (err) { busy = false; Shell.toast(err.message); }
      };
    };
    box.querySelectorAll(`[data-fl-add="${key}"]`).forEach(b => b.onclick = () => edit(null));
    box.querySelectorAll("[data-fl-edit]").forEach(b => { const [k, i] = b.dataset.flEdit.split(":"); if (k === key) b.onclick = () => edit(+i); });
  }
  /* ---------- 일정 자료 ---------- */
  function data(box, plan) {
    const tracked = Store.itinTracked(plan);   // 일정 항목 번호 · 판 번호 · 이력이 있는 DB
    box.innerHTML = `<p class="muted" style="font-size:13px;margin-top:0">일정 · 장소 · 항공 · 연락처 · 보험 · 고객 안내문이 모두 이 자료 하나에 있습니다. 여기를 고치면 TC · 고객 화면이 같이 바뀝니다.
      <b>개인정보(고객 이름 · 여권 · 전화)는 넣지 마세요</b> — 명단은 「명단」에서 따로 관리합니다. 항목별 입력 화면은 다음 단계에서 붙입니다.</p>
      ${tracked ? `<div class="note-box" style="font-size:13px">일정 판 <b>${esc(plan.itin_version)}</b> · ${esc(when(plan.itin_changed_at))}에 바뀜 · <a href="#/plans/${esc(plan.id)}/admin/history">일정 이력 보기</a>
        <div class="muted" style="margin-top:4px">일정 항목(items)의 <code>"id"</code>는 고정 번호입니다 — 지우거나 바꾸지 마세요. 새 일정은 번호 없이 넣으면 저장할 때 붙습니다.
          일정 · 장소 · 일자(숙소 · 식사) · 날짜 · 항공 · 집결을 고치면 판이 오르고 이력이 남습니다.</div></div>` : ""}
      <div class="row-actions" style="margin-bottom:8px">
        <button class="btn" data-q="insurance">보험 정보 칸으로</button><button class="btn" data-q="contacts">연락처 칸으로</button><button class="btn" data-q="meeting">집결 칸으로</button></div>
      <textarea class="inp" id="json" rows="28" style="width:100%;font-family:var(--font-mono);font-size:12px" spellcheck="false">${esc(JSON.stringify(plan.itinerary, null, 2))}</textarea>
      <div class="row-actions" style="margin-top:8px">${tracked ? '<input class="inp" id="note" maxlength="200" placeholder="근거 (선택) — 예: 일정표 12/18판, 호텔 변경 메일" style="flex:1;min-width:220px">' : ""}<button class="btn primary" id="save">저장</button><span class="muted" id="msg" style="font-size:13px"></span></div>
      <div id="errs"></div>`;
    const ta = box.querySelector("#json"), readAt = plan.updated_at;   // readAt: 이 글상자를 채운 때의 판 — 그 뒤 남이 고쳤으면 저장하지 않는다
    const msg = box.querySelector("#msg"), errs = box.querySelector("#errs"), saveBtn = box.querySelector("#save");
    const MAX_SHOWN = 12;   // 고칠 곳은 이만큼만 보여 준다 (하나를 고치면 여럿이 같이 풀리는 일이 많다)
    box.querySelectorAll("[data-q]").forEach(b => b.onclick = () => { const i = ta.value.indexOf(`"${b.dataset.q}"`); if (i >= 0) { ta.focus(); ta.setSelectionRange(i, i + b.dataset.q.length + 2); ta.scrollTop = ta.value.slice(0, i).split("\n").length * 15 - 60; } });
    // 저장 결과 알림: 판이 올랐는지, DB 가 새로 번호를 붙인 일정이 있는지 (트리거는 항목 순서를 바꾸지 않으므로 자리끼리 견준다)
    const savedNote = (sentIds, was) => {
      if (!tracked) return "저장했습니다";
      const got = (Array.isArray(plan.itinerary.items) ? plan.itinerary.items : []).map(it => it && it.id);
      const fresh = got.filter((id, i) => id != null && String(id) !== String(sentIds[i]));
      return `저장했습니다 · ${plan.itin_version === was ? `일정 판 ${plan.itin_version} 그대로(일정 범위는 바뀌지 않음)` : `일정 판 ${was} → ${plan.itin_version}`}`
        + (fresh.length ? ` · 새 일정 ${fresh.length}개에 번호를 붙였습니다(${fresh.slice(0, 5).map(x => "#" + x).join(", ")}${fresh.length > 5 ? " …" : ""})` : "");
    };
    const save = async v => {
      saveBtn.disabled = true;   // 저장이 끝나기 전에 또 누르면 두 번째는 「남이 고쳤다」로 막힌다
      const note = tracked ? box.querySelector("#note").value.trim() : "";
      const sentIds = (Array.isArray(v.items) ? v.items : []).map(it => it && it.id), was = plan.itin_version;
      try { Object.assign(plan, await Store.savePlan(plan.id, Object.assign({ itinerary: v }, note ? { itin_note: note } : {}), readAt)); Shell.toast(savedNote(sentIds, was), { ms: 6000 }); App.refresh(); }
      catch (e) { saveBtn.disabled = false; msg.textContent = e.message; Shell.toast(e.message); }   // 충돌 안내는 사라지지 않게 버튼 옆에도 남긴다
    };
    saveBtn.onclick = () => {
      let v; errs.innerHTML = "";
      try { v = JSON.parse(ta.value); } catch (e) { msg.textContent = "JSON 형식 오류: " + e.message; return; }
      // 저장 전 검사: 이대로면 TC · 고객 화면이 멈추는 모양을 걸러 낸다 (itinerary.js Itin.check)
      const bad = Itin.check(v);
      if (!bad.length) { msg.textContent = ""; return save(v); }
      msg.textContent = `저장하지 않았습니다 — 이대로면 화면이 멈추는 곳이 ${bad.length}군데 있습니다`;
      // 뼈대(items 배열 · places 묶음)가 맞으면 「그래도 저장」을 둔다 — 검사가 현장의 급한 수정을 막아서는 안 된다
      const canForce = !!v && Array.isArray(v.items) && !!v.places && typeof v.places === "object" && !Array.isArray(v.places);
      errs.innerHTML = `<div class="note-box warn"><b>고칠 곳</b>
        <ul style="margin:6px 0 0;padding-left:18px">${bad.slice(0, MAX_SHOWN).map(x => `<li>${esc(x)}</li>`).join("")}</ul>
        ${bad.length > MAX_SHOWN ? `<div class="muted" style="font-size:13px;margin-top:4px">… 외 ${bad.length - MAX_SHOWN}곳</div>` : ""}
        ${canForce ? `<div class="row-actions" style="margin-top:8px"><button class="btn sm danger" id="force">그래도 저장</button><span class="muted" style="font-size:12px">고친 뒤 「저장」을 다시 누르는 것이 안전합니다</span></div>` : ""}</div>`;
      const force = errs.querySelector("#force");
      if (force) force.onclick = () => { if (confirm("고칠 곳이 남은 채로 저장하면 TC · 고객 화면이 열리지 않을 수 있습니다.\n그래도 저장할까요?")) { errs.innerHTML = ""; save(v); } };
    };
  }

  /* ---------- 일정 이력 ----------
   * 일정 범위(일정 · 장소 · 일자 · 날짜 · 항공 · 집결)가 바뀔 때마다 DB 트리거가 남긴 이력(plan_itin_history). 새 판부터 20판씩.
   * 한 판에서 바뀐 것은 Itin.diff 로 항목 단위로 보여 준다 — 일정 항목은 고정 번호(#)로 짝지어 「추가 · 바뀜 · 빠짐」. */
  const OP = { add: ["추가", "p3"], chg: ["바뀜", "p1"], del: ["빠짐", "p5"], etc: ["그 밖", ""] };
  const VIA = { service_role: "서버 작업", sql: "SQL 직접" };
  function histCard(h) {
    const ch = Itin.diff(h.before, h.after);
    const who = [h.changed_name, VIA[h.changed_via]].filter(Boolean).join(" · ") || "누군지 모름";
    return `<div class="card hist-card">
      <div class="spread"><b>판 ${esc(h.version)}</b><span class="muted" style="font-size:13px">${esc(when(h.changed_at))} · ${esc(who)}</span></div>
      ${h.note ? `<div class="hist-note">근거: ${esc(h.note)}</div>` : ""}
      ${ch.length ? `<ul class="hist-list">${ch.map(c => `<li><span class="badge ${OP[c.op][1]}">${OP[c.op][0]}</span> <span class="muted">${esc(c.area)}</span> ${c.id != null ? `<b>#${esc(c.id)}</b> ` : ""}${esc(c.label)}
          ${c.fields && c.fields.length ? `<div class="hist-fields">${c.fields.map(f => `${esc(f.name)}: <s>${esc(f.from)}</s> → ${esc(f.to)}`).join("<br>")}</div>` : ""}</li>`).join("")}</ul>`
        : '<div class="muted" style="font-size:13px;margin-top:6px">바뀐 칸을 찾지 못했습니다(값의 모양만 바뀜)</div>'}
    </div>`;
  }
  async function history(box, plan) {
    if (!Store.itinTracked(plan)) {
      box.innerHTML = `<div class="note-box">${Store.mode === "demo" ? "데모에는 일정 이력이 없습니다 — 로그인해서 보세요." : "이 DB 에는 아직 일정 판 번호가 없습니다(마이그레이션 20261218000000 전)."}</div>`;
      return;
    }
    const PAGE = 20;
    const rows = await Store.itinHistory(plan.id, { limit: PAGE });
    box.innerHTML = `<div class="spread" style="margin-bottom:12px"><div><b>일정 판 ${esc(plan.itin_version)}</b> <span class="muted" style="font-size:13px">· ${esc(when(plan.itin_changed_at))}에 바뀜</span></div>
        <span class="muted" style="font-size:12px">일정 · 장소 · 일자(숙소 · 식사) · 날짜 · 항공 · 집결이 바뀔 때마다 남습니다. 서류 체크 · 홍보물 · 연락처 · 결제 · 명단은 남지 않습니다.</span></div>
      <div id="hist"></div><div id="hist-more" style="text-align:center;margin-top:14px"></div>`;
    const list = box.querySelector("#hist"), more = box.querySelector("#hist-more");
    const START = `<div class="muted" style="font-size:13px;text-align:center">이력의 처음입니다 — 판 1은 플랜을 만든 때나 일정 판 번호를 처음 붙인 때(2026-12-18)이고, 그 전의 변경은 남아 있지 않습니다.</div>`;
    const add = page => {
      list.insertAdjacentHTML("beforeend", page.map(histCard).join(""));
      // 이보다 옛 판이 더 있을 수 있다 — 이력의 가장 옛 줄은 판 2(판 1 → 2)다
      const last = page[page.length - 1], left = page.length === PAGE && last.version > 2 ? last.version : null;
      more.innerHTML = left ? `<button class="btn" id="more-btn">더 보기 (판 ${esc(left - 1)}부터)</button>` : START;
      const b = more.querySelector("#more-btn");
      if (b) b.onclick = async () => {
        b.disabled = true;
        try { add(await Store.itinHistory(plan.id, { limit: PAGE, before: left })); }
        catch (e) { b.disabled = false; Shell.toast(e.message); }
      };
    };
    if (!rows.length) { list.innerHTML = `<div class="muted" style="font-size:14px">아직 바뀐 적이 없습니다 — 「일정 자료」에서 일정을 고치면 여기에 남습니다.</div>`; return; }
    add(rows);
  }

  return { render, calc, priceText };
})();
