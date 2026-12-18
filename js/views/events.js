/**
 * @file js/views/events.js
 * @description 행사 (레일 「행사」 · #/events/YYYY-MM) — 일본 지역 행사를 달별로 본다.
 *   머리줄(맨 위 줄) 가운데 한 줄: [YYYY MM] [국기 = 한글 / 일본어 보기 바꾸기] … [돋보기]
 *     연월을 누르면 달 고르기 보드(연도 ‹ ›, 12개월, 이번 달로, 닫기).
 *     돋보기를 누르면 입력칸이 펼쳐지고(행사 이름 · 장소 · 도도부현, 한글 · 일본어), 그 아래 보드에 찾은 행사가 있는 달과 기간 · 성격 거르기.
 *   본문: 일본 도도부현 지도(그달 행사가 많을수록 짙은 주황) + 그달 행사 목록, 아래에 올해 · 작년 1년 보기.
 *   자료: data/events-jp.js (tools/events-jp.mjs 로 만듦 — 지자체 오픈데이터 + 큰 행사 수작업 목록). 처음 열 때만 불러온다.
 *   같이 쓰는 것: 전국 바탕 지도(mapview.js MapView.baseMap), 1년 보기 뼈대 · 공휴일 칸 글자(calendar.js CalendarView.yearFrame · holMark),
 *     도도부현 한국어 이름(overview.js), 일본 지도 자료 받기(map.js TripMap.ready), 날짜 도우미 · 스크립트 받기 등 공통 도구(util.js), 알림 · 머리줄(shell.js).
 *   내보내는 것: EventsView.render(el, { ym }) — 화면을 떠날 때 부를 치우기 함수를 돌려준다.
 */
window.EventsView = (function () {
  const { esc, icon, DAY_MS: DAY, isoDate: iso, parseDate: parse } = Shell;   // 날짜 도우미는 util.js 한 곳
  const LONG_DAYS = 14;   // 이보다 긴 행사(전시 · 캠페인)는 1년 보기에서 시작일에만 센다 — 칸이 온통 칠해지지 않게
  const LEVELS = 5;

  // 행사 자료(data/events-jp.js)는 이 화면을 처음 열 때만 받는다.
  // 못 받았으면 기억하지 않는다 — 다시 시도를 누르거나 이 화면을 다시 열면 새로 받는다
  let loading = null;
  function loadData() {
    if (window.JP_EVENTS) return Promise.resolve();
    return loading || (loading = Shell.loadScript(`data/events-jp.js?v=${window.SiteVersion}`).catch(() => { loading = null; }));
  }

  /* ---------- 행사 성격 · 기간 (거르기) ----------
   * 성격은 일본어 이름의 낱말로 나눈다(자료에 분류 열이 없다). 한 행사가 여러 성격에 들 수 있고, 아무것도 안 맞으면 「기타」. */
  const CATS = [
    ["major", "큰 행사", null],
    ["fest", "축제 · 마쓰리", /祭|まつり|マツリ|フェスタ|フェスティバル|カーニバル|くんち|山笠|どんたく|盆踊|エイサー|祭典|縁日|イルミネーション|ライトアップ/],
    ["fire", "불꽃놀이", /花火/],
    ["show", "공연 · 음악", /コンサート|演奏|ライブ|音楽|公演|落語|演劇|ミュージカル|上映|映画|寄席|ステージ|合唱|吹奏楽/],
    ["expo", "전시 · 박람회", /展|博覧会|EXPO|エキスポ|ギャラリー|フェア|見本市/],
    ["sport", "스포츠", /マラソン|ウォーク|ウォーキング|スポーツ|競技|ゴルフ|サッカー|野球|駅伝|体操|ランニング|ヨガ|テニス|水泳|トレイル|サイクリング/],
    ["food", "마켓 · 먹거리", /マルシェ|朝市|市場|フリーマーケット|フリマ|物産|グルメ|マーケット|バザー|即売|直売/],
    ["class", "강좌 · 체험", /講座|教室|講演|セミナー|体験|ワークショップ|相談|説明会|研修|講習|学習|づくり|作り|サロン|学校/],
    ["etc", "기타", null],
  ];
  const DURS = [["d1", "하루", n => n === 1], ["d7", "2~7일", n => n >= 2 && n <= 7], ["dl", "8일 이상", n => n >= 8]];
  function tag(x) {
    const cats = CATS.filter(([id, , re]) => re && re.test(x.nameJa)).map(c => c[0]);
    if (x.major) cats.unshift("major");
    if (!cats.length) cats.push("etc");
    x.cats = cats;
    const n = Math.round((parse(x.end) - parse(x.start)) / DAY) + 1;
    x.dur = DURS.find(d => d[2](n))[0];
    return x;
  }
  const flt = { dur: new Set(), cat: new Set(), q: [] };   // 비면 전부. q = 찾을 낱말들(띄어쓰기로 나눔, 모두 들어 있어야 맞음)
  // 찾는 대상: 행사 이름 · 장소(한글 · 일본어) + 도도부현 이름(한글 · 일본어). 처음 찾을 때 한 번만 만든다
  const hay = x => x.hay || (x.hay = [x.nameJa, x.nameKo, x.placeJa, x.placeKo, Overview.PREF_KO[+x.pref - 1], window.JAPAN_PREFS?.[x.pref]?.name]
    .filter(Boolean).join(" ").toLowerCase());
  const matchQ = x => !flt.q.length || flt.q.every(w => hay(x).includes(w));
  const pass = x => (!flt.dur.size || flt.dur.has(x.dur)) && (!flt.cat.size || x.cats.some(c => flt.cat.has(c))) && matchQ(x);
  const fltOn = () => flt.dur.size + flt.cat.size + flt.q.length > 0;
  const setQ = v => { flt.q = v.trim().toLowerCase().split(/\s+/).filter(Boolean); };

  // 한 줄 → 객체 (data/events-jp.js 머리말의 열 순서)
  let EV = null;
  const all = () => EV || (EV = (window.JP_EVENTS || []).map(([pref, start, end, nameJa, placeJa, url, src, major, nameKo, placeKo]) =>
    tag({ pref, start, end: end || start, nameJa, placeJa, nameKo: nameKo || nameJa, placeKo: placeKo || placeJa, url, src, major: !!major })))
    .map((x, i) => (x.id = i, x));

  /* 회차: 같은 도도부현 + 이름(第N回 · 연도 · 令和N年度 · 괄호 · 띄어쓰기 뺀 것)이 같으면 한 행사의 다른 회차.
   * 한 해에 SERIES_MAX번을 넘게 열리면 상시 프로그램(체험 · 식사 시간 등)으로 보고 묶지 않는다. */
  const SERIES_MAX = 10;
  const seriesKey = x => x.pref + "|" + x.nameJa
    .replace(/第?\s*[0-9０-９一二三四五六七八九十百]+\s*回(目)?/g, "")
    .replace(/(20|２０)[0-9０-９]{2}\s*年?度?/g, "").replace(/令和\s*[0-9０-９元]+\s*年度?/g, "")
    .replace(/[\s　「」『』【】()（）〈〉《》・･\-－~～!！]/g, "");
  let SERIES = null;
  function seriesOf(x) {
    if (!SERIES) {
      SERIES = new Map();
      const g = new Map();
      for (const e of all()) { const k = seriesKey(e); (g.get(k) || g.set(k, []).get(k)).push(e); }
      for (const list of g.values()) {
        const uniq = [...new Map(list.map(e => [e.start, e])).values()].sort((a, b) => a.start.localeCompare(b.start));
        if (uniq.length < 2) continue;
        const perYear = {}; uniq.forEach(e => perYear[e.start.slice(0, 4)] = (perYear[e.start.slice(0, 4)] || 0) + 1);
        if (Math.max(...Object.values(perYear)) > SERIES_MAX) continue;
        list.forEach(e => SERIES.set(e.id, uniq));
      }
    }
    return SERIES.get(x.id) || null;
  }
  const events = () => all().filter(pass);

  // 한글로 보기(기본) / 일본어로 보기 — 행사 이름 · 장소 · 도도부현 · 출처 단체. 화면 글자는 한국어 그대로. 이 브라우저에 기억
  const LANG_KEY = "yaho_admin_ev_lang_v1";
  let lang = (() => { try { return localStorage.getItem(LANG_KEY) === "ja" ? "ja" : "ko"; } catch (e) { return "ko"; } })();
  const nm = x => lang === "ja" ? x.nameJa : x.nameKo;
  const pl = x => lang === "ja" ? x.placeJa : x.placeKo;
  const prefName = c => lang === "ja" ? (window.JAPAN_PREFS[c]?.name || c) : (Overview.PREF_KO[+c - 1] || c);
  const srcName = i => { const s = (window.JP_EVENT_SOURCES || [])[i] || [""]; return lang === "ja" ? s[0] : (s[3] || s[0]); };

  // 국기(색): 태극기 · 일장기 — 지금 보이는 언어의 국기를 보여 주고, 누르면 다른 쪽으로
  const FLAG = {
    ko: `<svg class="ev-flag-svg" viewBox="0 0 36 24" aria-hidden="true"><rect width="36" height="24" fill="#fff"/>
      <g transform="rotate(33.7 18 12)"><circle cx="18" cy="12" r="6" fill="#0047A0"/><path d="M12 12a6 6 0 0 1 12 0a3 3 0 0 1-6 0a3 3 0 0 0-6 0z" fill="#CD2E3A"/></g>
      <g fill="#000">${[[7, 5, 33.7], [29, 19, 33.7], [29, 5, -33.7], [7, 19, -33.7]].map(([x, y, r]) =>
        `<g transform="rotate(${r} ${x} ${y})"><rect x="${x - 2.6}" y="${y - 2.2}" width="5.2" height="1"/><rect x="${x - 2.6}" y="${y - 0.5}" width="5.2" height="1"/><rect x="${x - 2.6}" y="${y + 1.2}" width="5.2" height="1"/></g>`).join("")}</g>
      <rect width="36" height="24" fill="none" stroke="rgba(0,0,0,.25)"/></svg>`,
    ja: `<svg class="ev-flag-svg" viewBox="0 0 36 24" aria-hidden="true"><rect width="36" height="24" fill="#fff"/><circle cx="18" cy="12" r="7.2" fill="#BC002D"/>
      <rect width="36" height="24" fill="none" stroke="rgba(0,0,0,.25)"/></svg>`,
  };
  const SEARCH_SVG = `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;

  // 그달과 겹치는 행사
  function inMonth(ym) {
    const s = `${ym}-01`, e = `${ym}-31`;
    return events().filter(x => x.start <= e && x.end >= s);
  }
  // 날짜 → 그날 행사들 (긴 행사는 시작일에만)
  function byDay() {
    const m = new Map();
    for (const x of events()) {
      const long = (parse(x.end) - parse(x.start)) / DAY >= LONG_DAYS;
      const last = long ? parse(x.start) : parse(x.end);
      for (let d = parse(x.start); d <= last; d = new Date(d.getTime() + DAY)) { const k = iso(d); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
    }
    return m;
  }
  // 수 → 짙기 1~5 (가장 많은 곳 기준 로그 눈금 — 한두 곳만 많아도 나머지가 보이게)
  const level = (n, max) => n ? Math.max(1, Math.ceil(LEVELS * Math.log(1 + n) / Math.log(1 + max))) : 0;

  let ym = null, selPref = null, selItem = null, days = null;
  // 주소에 상태를 담는다 — 달을 바꿀 때만 방문 기록을 남기고(pushState), 지역 · 항목은 바꾸기만(replaceState)
  const evUrl = () => `#/events/${ym}${selPref || selItem ? "?" + new URLSearchParams(Object.entries({ region: selPref, item: selItem }).filter(([, v]) => v)) : ""}`;
  const syncUrl = push => { const u = evUrl(); if (u !== location.hash) history[push ? "pushState" : "replaceState"](null, "", u); };
  const hdr = () => document.querySelector(".header");
  const pop = id => document.getElementById(id);

  async function render(el, ctx) {
    const now = new Date();
    if (ctx.ym && /^\d{4}-\d{2}$/.test(ctx.ym)) ym = ctx.ym;
    if (!ym) ym = iso(now).slice(0, 7);
    // 한눈에 보기의 같이 쓰는 상태 (WebApp Common GUI 「한눈에 보기」): 달은 경로, 지역 · 고른 항목은 ?region= · ?item=
    selPref = ctx.region && /^\d{2}$/.test(ctx.region) ? ctx.region : null;
    selItem = ctx.item || null;
    el.innerHTML = `<div class="empty" style="margin:20px">행사 자료를 불러오는 중…</div>`;
    await Promise.all([loadData(), TripMap.ready()]);   // 행사 자료와 일본 지도 자료(data/japan.js)를 같이 받는다
    if (!el.isConnected) return null;
    if (!window.JP_EVENTS || !window.JAPAN_PREFS) {
      el.innerHTML = `<div class="note-box warn" style="margin:20px">${window.JP_EVENTS ? "지도" : "행사"} 자료를 불러오지 못했습니다 — 통신 상태를 확인한 뒤 다시 시도해 주세요.
        <div style="margin-top:10px"><button class="btn sm" id="ev-retry">다시 시도</button></div></div>`;
      el.querySelector("#ev-retry").onclick = () => App.refresh();
      return null;
    }
    days = byDay();
    // 머리줄: 왼쪽 「행사」 글자 자리에 [‹ YYYY MM ›] [국기], 오른쪽 맨 앞에 [입력칸 · 돋보기]. 보드 둘은 머리줄 아래로 펼친다
    // 다른 화면으로 가면 dispose(아래 return)가 모두 치운다
    const H = hdr();
    H.querySelectorAll(".ev-hd, .ev-pop").forEach(p => p.remove());
    H.classList.add("ev-mode");
    H.querySelector(".left").insertAdjacentHTML("beforeend", `<div class="ev-bar ev-hd">
        <button type="button" class="icon-btn" data-m="-1" title="이전 달" aria-label="이전 달">${icon("chevron-left")}</button>
        <button type="button" class="ev-ym" id="ev-ym" data-pick="1" aria-haspopup="dialog" title="달 고르기"></button>
        <button type="button" class="icon-btn" data-m="1" title="다음 달" aria-label="다음 달">${icon("chevron-right")}</button>
        <button type="button" class="ev-flag" id="ev-flag" data-lang-toggle="1"></button></div>`);
    H.querySelector(".right").insertAdjacentHTML("afterbegin", `<div class="ev-search ev-hd${flt.q.length ? " open" : ""}" id="ev-search">
        <input type="search" class="ev-q" id="ev-q" placeholder="행사 · 장소 · 지역" aria-label="행사 찾기" autocomplete="off" enterkeyhint="search" value="${esc(flt.q.join(" "))}">
        <button type="button" class="icon-btn ev-sbtn" id="ev-sbtn" data-filter="1" aria-haspopup="dialog" aria-expanded="false" title="찾기 · 거르기" aria-label="찾기 · 거르기">${SEARCH_SVG}<i class="ev-fdot"></i></button></div>`);
    H.insertAdjacentHTML("beforeend", `<div class="ev-pop ev-pop-l" id="ev-pick" role="dialog" aria-label="달 고르기" hidden></div>
      <div class="ev-pop ev-pop-r" id="ev-filter" role="dialog" aria-label="찾기 · 거르기" hidden></div>`);
    el.innerHTML = `<div class="jp-wrap ev-wrap">
        <div class="jp-map ev-map" id="ev-map"></div>
        <section class="ev-list" id="ev-list"></section>
      </div>
      <div class="yg-list ev-years" id="ev-years"></div>
      <p class="muted ev-src">${sourceNote()}</p>`;
    const years = () => drawYears(el, true);

    const onClick = e => {
      const t = e.target;
      // ‹ › → 앞뒤 달
      const mv = t.closest("[data-m]");
      if (mv) { const d = parse(`${ym}-01`); d.setMonth(d.getMonth() + +mv.dataset.m); go(el, iso(d).slice(0, 7)); return; }
      // 링크 아이콘(링크 여럿) → 아래 서랍 펼치기 / 접기
      const lk = t.closest("[data-links]");
      if (lk) { const li = lk.closest("li"); const open = li.classList.toggle("open"); lk.setAttribute("aria-expanded", String(open)); return; }
      // 회차 아이콘 → 아래 회차 서랍, 회차 이름 → 그 회차의 달로 옮겨 그 줄을 보여 준다
      const sb = t.closest("[data-series]");
      if (sb) { const li = sb.closest("li"); const open = li.classList.toggle("sopen"); sb.setAttribute("aria-expanded", String(open)); return; }
      const gt = t.closest("[data-goto]");
      if (gt) { showEvent(el, all()[+gt.dataset.goto]); return; }
      // 연월 → 달 고르기 보드
      if (t.closest("[data-pick]")) { toggle("ev-pick", () => openPick(+ym.slice(0, 4))); syncSearch(); return; }
      const py = t.closest("[data-pick-y]"); if (py) { openPick(+py.dataset.pickY); return; }
      const pm = t.closest("[data-pick-m]"); if (pm) { pop("ev-pick").hidden = true; go(el, pm.dataset.pickM); return; }
      // 국기 → 언어 바꾸기
      if (t.closest("[data-lang-toggle]")) {
        lang = lang === "ko" ? "ja" : "ko";
        try { localStorage.setItem(LANG_KEY, lang); } catch (err) { /* 기억 못 해도 화면은 바뀐다 */ }
        years(); paint(el); return;
      }
      // 돋보기 → 입력칸을 펼치고 아래에 찾기 · 거르기 보드 (다시 누르면 닫기, 찾는 말이 남아 있으면 입력칸은 그대로)
      if (t.closest("[data-filter]")) { toggle("ev-filter", openFilter); syncSearch(true); return; }
      const fc = t.closest("[data-fk]");
      if (fc) { const s = flt[fc.dataset.fk]; s.has(fc.dataset.fv) ? s.delete(fc.dataset.fv) : s.add(fc.dataset.fv); refilter(); return; }
      if (t.closest("[data-freset]")) { flt.dur.clear(); flt.cat.clear(); setQ(""); pop("ev-q").value = ""; refilter(); return; }
      if (t.closest("[data-close]")) { t.closest(".ev-pop").hidden = true; syncSearch(); return; }
      // 지도 · 사이드바 · 목록
      const p = t.closest("[data-pref]"); if (p) { selPref = selPref === p.dataset.pref ? null : p.dataset.pref; syncUrl(); paint(el); return; }
      if (t.closest("[data-allpref]")) { selPref = null; syncUrl(); paint(el); return; }
      // 1년 보기: 월 글자 → 그달, 날짜 칸 → 그날 행사 알림 + 그달
      const mo = t.closest("[data-ym]"); if (mo) { go(el, mo.dataset.ym); return; }
      const c = t.closest("[data-day]");
      if (c) {
        const k = c.dataset.day;
        Shell.toast(dayNote(k, days.get(k) || []), { corner: true, ms: 6000 });
        if (k.slice(0, 7) !== ym) go(el, k.slice(0, 7));
      }
    };
    function refilter() { days = byDay(); openFilter(); years(); paint(el); }
    el.onclick = onClick;
    H.querySelectorAll(".ev-hd, .ev-pop").forEach(n => { n.onclick = onClick; });
    // 찾기 입력: 치는 동안 잠깐 멈추면 거른다. Enter = 바로, Esc = 지우기(비어 있으면 닫기)
    const q = pop("ev-q");
    let qTimer = 0;
    const applyQ = () => { clearTimeout(qTimer); const before = flt.q.join(" "); setQ(q.value); if (flt.q.join(" ") !== before) refilter(); };
    q.oninput = () => { clearTimeout(qTimer); qTimer = setTimeout(applyQ, 250); };
    q.onkeydown = e => {
      if (e.key === "Enter") { e.preventDefault(); applyQ(); }
      else if (e.key === "Escape") {
        e.preventDefault();
        if (q.value) { q.value = ""; applyQ(); }
        else { pop("ev-filter").hidden = true; syncSearch(); q.blur(); }
      }
    };
    paint(el);
    if (selItem) { const x = all().find(e => String(e.id) === selItem); if (x) showEvent(el, x); else { selItem = null; syncUrl(); } }
    const onNarrow = () => drawYears(el, true);   // 화면 폭이 560px 위아래로 바뀌면 1년 보기를 다시 나눈다
    NARROW.addEventListener("change", onNarrow);
    syncSearch();
    return () => { NARROW.removeEventListener("change", onNarrow); const h = hdr(); if (!h) return; h.querySelectorAll(".ev-hd, .ev-pop").forEach(p => p.remove()); h.classList.remove("ev-mode"); };
  }
  // 보드 하나만 열기 (다시 누르면 닫기)
  function toggle(id, open) {
    const box = pop(id), was = !box.hidden;
    document.querySelectorAll(".ev-pop").forEach(p => { p.hidden = true; });
    if (!was) open();
  }
  // 입력칸은 보드가 열려 있거나 찾는 말이 있을 때만 펼친다. focus = 돋보기로 막 열었을 때 입력칸에 커서
  function syncSearch(focus) {
    const box = pop("ev-search"), open = !pop("ev-filter").hidden;
    if (!box) return;
    box.classList.toggle("open", open || flt.q.length > 0);
    pop("ev-sbtn").setAttribute("aria-expanded", String(open));
    if (focus && open) pop("ev-q").focus();
  }
  const closeBtn = `<button type="button" class="btn sm ev-pop-x" data-close="1" aria-label="닫기">${icon("x", "ic-14")}</button>`;

  // 달 고르기 보드: 그해 12개월(행사 수를 작게), 지금 보는 달 · 이번 달 표시
  function openPick(py) {
    const box = pop("ev-pick"), cur = iso(new Date()).slice(0, 7);
    const cnt = {}; events().forEach(x => { const k = x.start.slice(0, 7); if (k.startsWith(`${py}-`)) cnt[k] = (cnt[k] || 0) + 1; });
    box.innerHTML = `<div class="ev-pop-head">
        <button type="button" class="btn sm" data-pick-y="${py - 1}" aria-label="이전 해">${icon("chevron-left", "ic-14")}</button>
        <b>${py}년</b>
        <button type="button" class="btn sm" data-pick-y="${py + 1}" aria-label="다음 해">${icon("chevron-right", "ic-14")}</button>${closeBtn}</div>
      <div class="ev-pick-grid">${Array.from({ length: 12 }, (_, i) => {
        const k = `${py}-${String(i + 1).padStart(2, "0")}`;
        return `<button type="button" class="ev-pick-m ${k === ym ? "on" : ""} ${k === cur ? "now" : ""}" data-pick-m="${k}">${i + 1}월<small>${cnt[k] ? cnt[k] + "건" : "&nbsp;"}</small></button>`;
      }).join("")}</div>
      <button type="button" class="btn sm ev-pick-today" data-pick-m="${cur}">이번 달로 (${+cur.slice(0, 4)}년 ${+cur.slice(5)}월)</button>`;
    box.hidden = false;
  }
  // 찾기 · 거르기 보드: 찾는 말이 있으면 맨 위에 찾은 행사가 있는 달(누르면 그달로), 아래에 기간 · 성격 칩(그달 건수).
  // 칩은 아무것도 안 고르면 전부, 고른 것 중 하나라도 맞으면 보인다
  function openFilter() {
    const box = pop("ev-filter");
    const s = `${ym}-01`, e = `${ym}-31`, month = all().filter(x => x.start <= e && x.end >= s && matchQ(x));
    const n = (k, v) => month.filter(x => k === "dur" ? x.dur === v : x.cats.includes(v)).length;
    const chips = (k, list) => list.map(([v, label]) => `<button type="button" class="ev-chip ${flt[k].has(v) ? "on" : ""}" data-fk="${k}" data-fv="${v}" aria-pressed="${flt[k].has(v)}">${label}<small>${n(k, v)}</small></button>`).join("");
    let found = "";
    if (flt.q.length) {
      const hit = events(), byM = {};
      hit.forEach(x => { const k = x.start.slice(0, 7); byM[k] = (byM[k] || 0) + 1; });
      const months = Object.keys(byM).sort(), MAX_M = 24;
      found = `<div class="ev-fsec"><span>「${esc(flt.q.join(" "))}」 ${hit.length}건${months.length ? ` · ${months.length}개월` : ""}</span>
        ${months.length ? `<div class="ev-chips">${months.slice(0, MAX_M).map(k =>
          `<button type="button" class="ev-chip ${k === ym ? "on" : ""}" data-ym="${k}">${k.slice(2, 4)}.${+k.slice(5)}월<small>${byM[k]}</small></button>`).join("")}</div>`
          + (months.length > MAX_M ? `<p class="muted ev-fnote">… 외 ${months.length - MAX_M}개월 — 낱말을 더 넣어 좁혀 보세요</p>` : "")
          : `<p class="muted ev-fnote">맞는 행사가 없습니다</p>`}</div>`;
    }
    box.innerHTML = `<div class="ev-pop-head"><b>찾기 · 거르기</b><button type="button" class="btn sm" data-freset="1" ${fltOn() ? "" : "disabled"}>모두 보기</button>${closeBtn}</div>
      ${found}
      <div class="ev-fsec"><span>기간</span><div class="ev-chips">${chips("dur", DURS)}</div></div>
      <div class="ev-fsec"><span>성격</span><div class="ev-chips">${chips("cat", CATS)}</div></div>
      <p class="muted ev-fnote">숫자는 ${+ym.slice(5)}월 건수. 성격은 행사 이름의 낱말로 나눈 것이라 어긋날 수 있습니다.</p>`;
    box.hidden = false;
  }
  // 한 행사로 건너가기: 그달로 옮기고 목록에서 그 줄을 가운데로 · 잠깐 강조 (거르기 · 200건 제한에 걸려 안 보이면 알림)
  function showEvent(el, x) {
    if (!x) return;
    go(el, x.start.slice(0, 7));
    selItem = String(x.id); syncUrl();
    const li = el.querySelector(`.ev-items > li[data-id="${x.id}"]`);
    if (!li) { Shell.toast(`${ymd(x.start)} ${nm(x)} — 지금 거르기 조건이나 목록 개수 제한 때문에 목록에 보이지 않습니다`, { corner: true, ms: 5000 }); return; }
    li.scrollIntoView({ block: "center", behavior: "smooth" });
    li.classList.add("ev-flash"); setTimeout(() => li.classList.remove("ev-flash"), 1800);
  }
  function go(el, next) {
    // 달을 옮겨도 지역과 거르기는 남는다. 고른 항목은 그달에 없으면 푼다
    const moved = next !== ym; ym = next;
    if (selItem && !inMonth(ym).some(x => String(x.id) === selItem)) selItem = null;
    syncUrl(moved);   // 다시 그리지 않고 주소만 (스크롤 유지) — 뒤로 가기로 앞 달로 돌아온다
    if (!pop("ev-filter").hidden) openFilter();
    paint(el);
  }

  // 머리줄 · 지도 · 목록 · 사이드바 순위를 그달로 다시 칠한다
  function paint(el) {
    const list = inMonth(ym);
    const cnt = {}; list.forEach(x => cnt[x.pref] = (cnt[x.pref] || 0) + 1);
    const max = Math.max(0, ...Object.values(cnt));
    const ymBtn = pop("ev-ym"); if (ymBtn) ymBtn.textContent = `${ym.slice(0, 4)} ${ym.slice(5)}`;
    const fl = pop("ev-flag");
    if (fl) {
      const tip = lang === "ko" ? "한글로 보는 중 — 누르면 일본어로" : "일본어로 보는 중 — 누르면 한글로";
      fl.innerHTML = FLAG[lang]; fl.title = tip; fl.setAttribute("aria-label", tip);
    }
    pop("ev-sbtn")?.classList.toggle("on", fltOn());
    drawMap(el.querySelector("#ev-map"), cnt, max);
    drawYears(el);
    el.querySelectorAll(".ev-years .yg-m").forEach(m => m.classList.toggle("on", m.dataset.ym === ym));
    // 사이드바: 그달 도도부현 순위
    const rank = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
    Shell.setPanel(`행사 · ${ym.slice(0, 4)}년 ${+ym.slice(5)}월`, rank.length
      ? `<a class="nav-item ${selPref ? "" : "on"}" data-allpref="1" href="javascript:void 0">전체 <span class="muted">${list.length}</span></a>`
        + rank.map(([c, n]) => `<a class="nav-item ${selPref === c ? "on" : ""}" data-pref="${c}" href="javascript:void 0"><i class="ev-sw l${level(n, max)}"></i>${esc(prefName(c))} <span class="muted">${n}</span></a>`).join("")
      : `<div class="muted" style="padding:8px 4px">이달 행사 자료가 없습니다</div>`);
    // 사이드바는 본문 밖 — 같은 처리로 연결
    document.querySelector(".panel-body")?.querySelectorAll("[data-pref],[data-allpref]").forEach(a => a.onclick = ev => { ev.preventDefault(); el.onclick({ target: a }); });
    // 목록 (큰 행사 먼저)
    const shown = (selPref ? list.filter(x => x.pref === selPref) : list)
      .sort((a, b) => (b.major - a.major) || a.start.localeCompare(b.start) || a.pref.localeCompare(b.pref));
    const LIMIT = 200;
    const empty = flt.q.length ? "이달에는 찾는 행사가 없습니다 — 돋보기 보드에서 다른 달을 골라 보세요" : fltOn() ? "거르기 조건에 맞는 행사가 없습니다" : selPref ? "이 지역은 이달 행사 자료가 없습니다" : "이달 행사 자료가 없습니다";
    el.querySelector("#ev-list").innerHTML = `<div class="ev-list-head"><b>${selPref ? esc(prefName(selPref)) : "전체"}</b><span class="muted">${shown.length}건${fltOn() ? " · 거르는 중" : ""}</span>
        ${selPref ? `<button class="btn sm" data-allpref="1">전체 보기</button>` : ""}</div>`
      + (shown.length ? `<ol class="ev-items">${shown.slice(0, LIMIT).map(item).join("")}</ol>` + (shown.length > LIMIT ? `<div class="muted" style="font-size:12px">… 외 ${shown.length - LIMIT}건 — 지도에서 도도부현을 눌러 좁혀 보세요</div>` : "")
        : `<div class="muted" style="padding:10px 0">${empty}</div>`);
  }
  const span = x => {
    const f = s => `${+s.slice(5, 7)}/${+s.slice(8)}`;
    return x.end !== x.start ? `${f(x.start)}~${f(x.end)}` : f(x.start);
  };
  /* 링크: 제목 = 공식 링크(오픈데이터 URL, 없으면 검색으로 찾은 [공식]). 그 밖의 [공식] · [기사] · [홍보]는 제목 옆 링크 아이콘.
   * 하나면 아이콘이 바로 그 링크, 여럿이면 아이콘을 눌러 아래 서랍에 종류 · 설명(설명에 링크)으로 펼친다.
   * 검색 링크: window.JP_EVENT_LINKS[일본어 이름] = [[종류, 설명, URL], …] (tools/events-src/links.json 에서) */
  const okUrl = u => /^https?:\/\//.test(u || "");
  const LINK_ORDER = { "공식": 0, "기사": 1, "홍보": 2 };
  const ownLinks = x => ((window.JP_EVENT_LINKS || {})[x.nameJa] || []).filter(l => okUrl(l[2]));
  function linksOf(x) {
    let found = ownLinks(x), from = "";
    // 이 회차에 찾은 링크가 없으면 가까운 다른 회차(먼저 지난 회차)의 링크를 「YYYY년」 표시와 함께 빌려 온다
    if (!found.length) {
      const near = (seriesOf(x) || []).filter(e => e.start !== x.start && ownLinks(e).length)
        .sort((a, b) => (a.start > x.start) - (b.start > x.start) || Math.abs(parse(a.start) - parse(x.start)) - Math.abs(parse(b.start) - parse(x.start)))[0];
      if (near) { found = ownLinks(near); from = near.start.slice(0, 4); }
    }
    found = [...found].sort((a, b) => (LINK_ORDER[a[0]] ?? 9) - (LINK_ORDER[b[0]] ?? 9));
    const main = okUrl(x.url) ? x.url : from ? "" : (found.find(l => l[0] === "공식") || [])[2] || "";
    return { main, from, extra: found.filter(l => l[2] !== main) };
  }
  const SERIES_SVG = `<svg class="ic ic-14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg>`;
  const ymd = s => `${s.slice(0, 4)}.${+s.slice(5, 7)}.${+s.slice(8)}`;
  function item(x) {
    const { main, from, extra } = linksOf(x);
    const fromTag = from ? `<span class="ev-from">${from}년</span>` : "";
    const sr = seriesOf(x);
    const srBtn = sr ? `<button type="button" class="ev-lk ev-sr" data-series="1" aria-expanded="false" title="다른 회차 ${sr.length - 1}개" aria-label="회차 ${sr.length}개 펼치기">${SERIES_SVG}<small>${sr.length}회</small></button>` : "";
    const srDrawer = sr ? `<ul class="ev-drawer ev-sd">${sr.map(e => e.start === x.start
      ? `<li class="now"><span class="ev-lt">${ymd(e.start)}</span><span>${esc(nm(e))} <em>지금 보는 회차</em></span></li>`
      : `<li><span class="ev-lt">${ymd(e.start)}</span><a href="javascript:void 0" data-goto="${e.id}">${esc(nm(e))}</a></li>`).join("")}</ul>` : "";
    const name = main ? `<a href="${esc(main)}" target="_blank" rel="noopener" title="공식 안내">${esc(nm(x))}</a>` : esc(nm(x));
    const one = extra.length === 1 ? extra[0] : null;
    const lkIcon = !extra.length ? ""
      : one ? `<a class="ev-lk" href="${esc(one[2])}" target="_blank" rel="noopener" title="${from ? from + "년 회차 " : ""}[${esc(one[0])}] ${esc(one[1])}" aria-label="${from ? from + "년 회차 " : ""}[${esc(one[0])}] ${esc(one[1])}">${icon("link", "ic-14")}${fromTag}</a>`
      : `<button type="button" class="ev-lk" data-links="1" aria-expanded="false" title="${from ? from + "년 회차의 " : ""}관련 링크 ${extra.length}개" aria-label="관련 링크 ${extra.length}개 펼치기">${icon("link", "ic-14")}<small>${extra.length}</small>${fromTag}</button>`;
    const drawer = extra.length > 1 ? `<ul class="ev-drawer ev-ld">${from ? `<li class="muted">${from}년 회차에서 찾은 링크</li>` : ""}${extra.map(([t, d, u]) =>
      `<li><span class="ev-lt t${LINK_ORDER[t] ?? 9}">[${esc(t)}]</span><a href="${esc(u)}" target="_blank" rel="noopener">${esc(d || u)}</a></li>`).join("")}</ul>` : "";
    return `<li class="${x.major ? "major" : ""}" data-id="${x.id}"><span class="ev-when">${span(x)}</span><span class="ev-what">${x.major ? `<span class="badge ev-major">큰 행사</span> ` : ""}${name}${lkIcon}${srBtn}
      <small>${esc(prefName(x.pref))}${pl(x) ? " · " + esc(pl(x)) : ""}${x.major ? "" : " · " + esc(srcName(x.src))}</small>${drawer}${srDrawer}</span></li>`;
  }

  /* 지도: 지도 화면과 같은 바탕 지도(MapView.baseMap — 같은 투영 · 남쪽 섬 상자 · 경계선 한 겹), 칠은 그달 행사 수 */
  function drawMap(box, cnt, max) {
    const W = box.clientWidth || 600, H = box.clientHeight || 600;
    if (box.dataset.size !== `${W}x${H}` || !box.querySelector("svg")) {
      const m = MapView.baseMap(W, H, (code, pf, d) => `<path class="jp-pref ev-pref" data-pref="${code}" d="${d}"><title></title></path>`);
      box.innerHTML = `<div class="jp-title">일본 전체 · 도도부현별 행사 수</div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="도도부현별 행사 수 지도">${m.svg}</svg>
        <div class="ev-legend" aria-hidden="true">적음${[1, 2, 3, 4, 5].map(l => `<i class="ev-sw l${l}"></i>`).join("")}많음</div>`;
      box.dataset.size = `${W}x${H}`;
    }
    box.querySelectorAll(".ev-pref").forEach(p => {
      const c = p.dataset.pref, n = cnt[c] || 0;
      p.setAttribute("class", `jp-pref ev-pref l${level(n, max)}${selPref === c ? " sel" : ""}`);
      p.querySelector("title").textContent = `${prefName(c)} · 행사 ${n}건`;
    });
  }

  /* 1년 보기 — 달력(calendar.js)과 같은 뼈대(열 = 주, 행 = 요일 — CalendarView.yearFrame), 칠은 그날 행사 수 */
  /* 1년 보기 두 장: 보고 있는 달의 해(위)와 그다음 해(아래). 앞뒤 달로 해가 바뀌면 두 장도 따라 옮긴다
   * (2026년 보기 → 2026 · 2027, 2027년으로 넘어가면 → 2027 · 2028). force = 거르기 · 언어가 바뀌어 다시 그릴 때 */
  function drawYears(el, force) {
    const box = el.querySelector("#ev-years"), by = +ym.slice(0, 4);
    if (!box || (!force && box.dataset.y === String(by))) return;
    box.dataset.y = by;
    box.innerHTML = [by, by + 1].map(yy => eventGrid(days, yy)).join("");
  }
  /* 좁은 화면(560px 이하): 한 줄에 53주를 넣으면 칸이 4px 남짓이라 반년씩 두 줄(1~6월 · 7~12월)로 나누고
   * 요일 글자(월 · 수 · 금)를 빼고, 월 글자는 숫자만. 화면 폭이 바뀌면 render의 matchMedia가 다시 그린다 */
  const NARROW = Shell.mq("phone");   // 560px — 화면 폭 기준은 util.js 의 Shell.BP 한 곳
  function eventGrid(days, y) {
    let max = 0, active = 0;
    for (const [k, l] of days) if (k.startsWith(`${y}-`)) { max = Math.max(max, l.length); active++; }
    const narrow = NARROW.matches;
    const grids = (narrow ? [[0, 5], [6, 11]] : [[0, 11]]).map(([m0, m1]) => yearBlock(days, y, m0, m1, max, narrow)).join("");
    return `<section class="yg ${narrow ? "ev-narrow" : ""}">
        <div class="yg-head"><b>${y}년</b><span class="muted">행사 있는 날 ${active}일 · 하루 최다 ${max}건${fltOn() ? " · 거르는 중" : ""}</span>
          <span class="yg-key ev-key">적음${[1, 2, 3, 4, 5].map(l => `<i class="ev-sw l${l}"></i>`).join("")}많음 <i class="ev-sw big"></i>큰 행사 <i class="ev-sw jph"></i>일본 공휴일</span></div>
        ${grids}
      </section>`;
  }
  // m0월 ~ m1월(0부터) 한 덩어리 — 칸을 놓는 뼈대는 달력과 같은 것(CalendarView.yearFrame), 여기서는 칸 하나와 월 글자만 만든다
  function yearBlock(days, y, m0, m1, max, narrow) {
    const tIso = iso(new Date());
    return CalendarView.yearFrame(y, m0, m1, !narrow, (d, k, pos) => {   // 넓은 화면만 첫 열에 요일 글자
      const l = days.get(k) || [], big = l.some(x => x.major);
      // 일본 공휴일(data/holidays-jp.js): 달력 보기와 같은 칸 글자(이름 첫 글자) + 파란 테두리
      const jh = (window.JP_HOLIDAYS || {})[k];
      const tip = `${k}${jh ? " · 일본 " + jh : ""} · 행사 ${l.length}건${big ? " (큰 행사 " + l.filter(x => x.major).map(nm).join(", ") + ")" : ""}`;
      return `<i class="yg-c ev-c l${level(l.length, max)} ${big ? "big" : ""} ${jh ? "jph" : ""} ${k === tIso ? "today" : ""}" ${l.length || jh ? `data-day="${k}"` : ""} style="${pos}" title="${esc(tip)}">${jh ? `<span class="mk">${esc(CalendarView.holMark(jh))}</span>` : ""}</i>`;
    }, (mm, pos) => {
      const key = `${y}-${String(mm + 1).padStart(2, "0")}`;
      return `<a class="yg-m ev-m ${key === ym ? "on" : ""}" data-ym="${key}" href="javascript:void 0" style="${pos}" title="${y}년 ${mm + 1}월">${narrow ? mm + 1 : `${mm + 1}월`}</a>`;
    });
  }
  function dayNote(k, list) {
    const d = parse(k), out = [`${+k.slice(5, 7)}월 ${+k.slice(8)}일(${"일월화수목금토"[d.getDay()]}) · 행사 ${list.length}건`];
    const jh = (window.JP_HOLIDAYS || {})[k];
    if (jh) { const base = (jh.match(/^대체휴일\((.+)\)$/)?.[1] || jh), info = (window.JP_HOLIDAY_INFO || {})[base]; out.push(`일본 공휴일 ${jh}${info ? " — " + info : ""}`); }
    list.slice().sort((a, b) => b.major - a.major).slice(0, 8).forEach(x => out.push(`${x.major ? "★ " : ""}${prefName(x.pref)} · ${nm(x)}`));
    if (list.length > 8) out.push(`… 외 ${list.length - 8}건`);
    return out.join("\n");
  }
  function sourceNote() {
    const n = (window.JP_EVENT_SOURCES || []).length;
    return `출처: 각 지자체 오픈데이터 「イベント一覧」(BODIK · 東京都オープンデータカタログ, 대부분 CC BY 4.0) ${Math.max(0, n - 1)}곳 · 큰 행사 수작업 목록 · ${esc(window.JP_EVENTS_UPDATED || "")} 기준.
      오픈데이터를 올리는 지자체만 잡히므로 색이 없는 곳도 행사가 없다는 뜻은 아닙니다. 지도: 「国土数値情報（行政区域データ）」（国土交通省）をもとに加工`;
  }

  return { render };
})();
