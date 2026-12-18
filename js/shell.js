/**
 * @file js/shell.js
 * @description 화면 뼈대(레일 · 패널 · 헤더 · 탭 · 설정 창 · 모달 · 알림). WebApp Common GUI 「화면」 규칙을 순수 HTML/JS로 옮겼다.
 *   계산 · 표기 같은 공통 도구는 js/util.js 에 있다(먼저 불러온다). 이 파일은 같은 Shell 이름에 뼈대 함수를 더한다.
 *   레일: 무엇을 놓을지는 app.js 가 넘겨 준다(플랜 · 달력 · 지도 · 행사, 맨 아래 설정 · 로그인). 고객 공유 화면(share.html)은 레일 · 패널 없이(bare).
 *   화면 전환은 app.js 의 주소(#/...) 라우터가 맡고, 이 파일은 그릴 자리만 만든다.
 *   헤더 오른쪽: 페이지 공유 · 미리 받기 · 페이지 고정 아이콘, 지도 고정(일정 탭), 설정 창.
 *   이 기기에 기억하는 것(localStorage): 패널 열림 yaho_admin_panel_v1, 고정한 페이지 yaho_admin_home_v1(로그아웃하면 지운다).
 *     설정(project_settings_v1)은 util.js 가 읽고 쓰며, 여기서는 설정 창 · 설정 페이지를 그린다.
 *   캐시 태그(window.SiteVersion)의 원본이 아래 한 줄이다. 판을 올릴 때는 손으로 고치지 않고 node tools/version.mjs 를 돌린다
 *     — 이 줄과 index.html · share.html 의 ?v= 를 함께 바꾸고, 어긋난 곳이 없는지 검사한다.
 */
window.AppVersion = "v0.2.0";
window.SiteVersion = "20261219v59";

Object.assign(window.Shell, (function () {
  const { icon, esc, readSettings, saveSettings, applySettings, mq } = Shell;
  const PANEL_KEY = "yaho_admin_panel_v1";
  const THEMES = [["system", "시스템"], ["light", "밝게"], ["dark", "어둡게"], ["gray", "스톤"], ["navy", "네이비"]];
  const LOGO_SVG = `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="25" fill="none" stroke="var(--brand-navy)" stroke-width="2.2"/><path d="M 10.2 44 Q 22 38.5 28 23 L 36 23 Q 42 38.5 53.8 44" fill="none" stroke="var(--brand-navy)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M 23.7 31.9 Q 27 34.4 29.4 31.8 Q 32 29.5 34.6 31.8 Q 37 34.4 40.3 31.9" fill="none" stroke="var(--brand-navy)" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"/><circle cx="43.5" cy="19.5" r="3.5" fill="none" stroke="var(--brand-accent)" stroke-width="2.2"/><path d="M 21 49.2 Q 32 47.4 43 49.2" fill="none" stroke="var(--brand-accent)" stroke-width="2.2" stroke-linecap="round"/></svg>`;

  let opts = null, app = null, tabHandler = null, toastTimer = null;
  const isNarrow = () => mq("drawer").matches;

  /* 긴 글 줄임: 5줄을 넘으면 … 으로 줄이고, 누르면 원문 전체 · 다시 누르면 접기.
     ck(text) 를 class 에 붙인다 — 펼친 글은 기억해 두어 화면을 다시 그려도(30초마다 등) 펼친 채로 */
  const CLAMP_OPEN = new Set();
  const ck = text => " clamp5" + (CLAMP_OPEN.has(String(text).trim()) ? " open" : "");
  document.addEventListener("click", e => {
    const c = e.target.closest(".clamp5"); if (!c) return;
    const open = c.classList.contains("open");
    if (!open && c.scrollHeight <= c.clientHeight + 1) return;   // 줄어들지 않았으면 원래 동작대로
    e.stopPropagation(); e.preventDefault();
    c.classList.toggle("open", !open);
    const key = c.textContent.trim(); if (open) CLAMP_OPEN.delete(key); else CLAMP_OPEN.add(key);
  }, true);

  /**
   * 뼈대를 그린다.
   * @param {object} o { rail:[{id,icon,label}], railFoot: () => html, onRail(id), bare: 레일 · 패널 없이 (고객 공유 화면), settingsExtra: () => html }
   */
  function mount(o) {
    opts = o;
    app = document.createElement("div");
    app.className = "app" + (o.bare ? " bare" : "");
    let panelOpen = true;
    try { panelOpen = localStorage.getItem(PANEL_KEY) !== "closed"; } catch (e) { /* 기본 열림 */ }
    if (!panelOpen) app.classList.add("panel-closed");
    app.innerHTML = `
      ${o.bare ? "" : `<nav class="rail" aria-label="주 메뉴">
        <a class="logo" href="#/plans" title="야호트래블 플랜 관리" aria-label="야호트래블 플랜 관리">${LOGO_SVG}</a>
        ${(o.rail || []).map(r => `<a class="rail-btn" data-rail="${r.id}" href="#/${r.id}" title="${r.label}" aria-label="${r.label}">${icon(r.icon)}<span class="rail-lbl">${r.label}</span></a>`).join("")}
        ${(o.planRail || []).length ? `<div class="rail-sep" hidden></div>` + o.planRail.map(r => `<a class="rail-btn ${r.cls || ""}" data-prail="${r.id}" href="#/plans" title="${r.label}" aria-label="${r.label}" hidden>${icon(r.icon)}<span class="rail-lbl">${r.label}</span></a>`).join("") : ""}
        <div class="spacer"></div>
        ${o.settingsPage ? `<a class="rail-btn" data-rail="settings" href="#/settings" title="설정" aria-label="설정">${icon("gear")}<span class="rail-lbl">설정</span></a>` : ""}
        <div class="rail-foot"></div>
      </nav>
      <aside class="panel" aria-label="패널">
        <div class="panel-head"><span class="panel-title"></span>
          <button class="icon-btn" data-act="panel" title="패널 닫기" aria-label="패널 닫기">${icon("x")}</button></div>
        <div class="panel-body"></div>
        <div class="panel-foot">${window.AppVersion} · ${window.SiteVersion}</div>
      </aside>`}
      <div class="main">
        <header class="header">
          <div class="left">
            ${o.bare ? `<span class="brand"><span class="brand-mark">${LOGO_SVG}</span><span>YAHO TRAVEL</span></span>` : `<button class="icon-btn" data-act="menu" title="메뉴" aria-label="메뉴">${icon("menu")}</button>`}
            <span class="title"></span>
          </div>
          <div class="tabs-wrap"><div class="tabs" role="tablist"></div></div>
          <div class="right">
            <span class="hdr-acts"></span>
            <button class="icon-btn" data-act="mapfix" title="지도 고정" aria-label="지도 고정" hidden>${icon("map")}</button>
            <button class="icon-btn" data-act="settings" title="설정" aria-label="설정">${icon("gear")}</button>
          </div>
          <div class="pop" id="settings-pop"></div>
        </header>
        <div class="pop-scrim" aria-hidden="true"></div>
        <div class="content"><div class="content-inner" id="view"></div></div>
      </div>
      <div class="backdrop" data-act="drawer-close"></div>
      <div class="toast" role="status"></div>
      <div class="modal-bg" id="modal"><div class="modal"></div></div>`;
    document.body.prepend(app);
    if (o.railFoot) app.querySelector(".rail-foot").innerHTML = installBtn() + o.railFoot();
    refreshActs(); window.addEventListener("hashchange", refreshActs);   // 고정 표시는 주소마다 다르다

    app.addEventListener("click", e => {
      const a = e.target.closest("[data-act]");
      if (a) {
        const act = a.dataset.act;
        if (act === "menu") { if (isNarrow()) app.classList.add("drawer"); else togglePanel(); }
        else if (act === "panel") { if (isNarrow()) app.classList.remove("drawer"); else togglePanel(); }
        else if (act === "drawer-close") app.classList.remove("drawer");
        else if (act === "settings") toggleSettings();
        else if (act === "mapfix") { const s = readSettings(); s.mapFixed = !s.mapFixed; saveSettings(s); applyMapFix(); Shell.toast(s.mapFixed ? "지도 고정 — 일정만 아래 상자 안에서 넘깁니다" : "지도 고정 해제 — 화면을 밀면 지도가 위로 올라갑니다"); }
        return;
      }
      // 패널 · 레일 안의 링크를 누르면 휴대폰 서랍은 닫는다
      if (e.target.closest(".panel a, .panel .nav-item, .rail a")) app.classList.remove("drawer");
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") { closeModal(); closeSettings(); app.classList.remove("drawer"); }
    });
    document.addEventListener("click", e => {
      const pop = document.getElementById("settings-pop");
      // composedPath: 창 안 버튼을 누르면 창을 다시 그려 그 버튼이 문서에서 떨어져도 「창 안」으로 본다
      const path = e.composedPath ? e.composedPath() : [];
      if (pop.classList.contains("open") && !path.includes(pop) && !e.target.closest("#settings-pop") && !e.target.closest('[data-act="settings"]')) closeSettings();
    });
    document.getElementById("modal").addEventListener("click", e => { if (e.target.id === "modal") closeModal(); });
    watchUpdate();
    // 본문 상자 폭(WebApp Common GUI 「한눈에 보기」 › 폭 기준은 한 곳에): css 의 @container body 와 같은 기준값(Shell.BP.side)으로
    //   .app.stacked(지도와 목록이 위아래로)를 붙인다 — 헤더의 「지도 고정」처럼 본문 밖에서 상자 폭을 알아야 하는 것이 읽는다
    const content = app.querySelector(".content");
    if (content && window.ResizeObserver) new ResizeObserver(() => {
      const v = view() || content, cs = getComputedStyle(v);   // @container 은 안쪽 여백을 뺀 폭으로 잰다
      const w = v.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), on = w <= Shell.BP.side;
      if (app.classList.contains("stacked") !== on) { app.classList.toggle("stacked", on); window.dispatchEvent(new Event("resize")); }
    }).observe(content);
  }

  /* 새 판 알림 (WebApp Common GUI 「화면」 › 오류 경계와 버전) — 앱을 연 직후 · 화면이 다시 보일 때 · 30분마다
   * 서버의 index.html 을 캐시 없이 받아 <meta name="build"> 를 지금 판(window.SiteVersion)과 견준다.
   * 더 새 판이면 화면 아래 가운데에 「새 버전이 있습니다 · 새로 고침 · 닫기」. 저절로 다시 불러오지 않는다.
   * 닫은 판은 다시 알리지 않고(이 기기에 기억), 그 뒤의 새 판은 다시 알린다.
   * 통신이 안 되면 서비스 워커가 저장본을 줄 수 있어, 「더 새 판」일 때만 알린다(같거나 옛 판이면 조용히) */
  const UPD_SKIP_KEY = "yaho_admin_upd_skip_v1", UPD_EVERY = 30 * 60 * 1000;
  const verKey = v => { const m = /^(\d{8})v(\d+)$/.exec(v || ""); return m ? [+m[1], +m[2]] : null; };
  const newer = (a, b) => { const x = verKey(a), y = verKey(b); return !!x && !!y && (x[0] > y[0] || (x[0] === y[0] && x[1] > y[1])); };
  let updBusy = false;
  async function checkUpdate() {
    if (updBusy || !navigator.onLine) return;
    updBusy = true;
    try {
      const r = await fetch(new URL("index.html", location.href).pathname + "?_=" + Date.now(), { cache: "no-store" });
      if (!r.ok) return;
      const m = /<meta name="build" content="([^"]+)"/.exec(await r.text()), build = m && m[1];
      let skip = ""; try { skip = localStorage.getItem(UPD_SKIP_KEY) || ""; } catch (e) { /* 기억 못 해도 알림은 뜬다 */ }
      if (build && newer(build, window.SiteVersion) && build !== skip) showUpdate(build);
    } catch (e) { console.info("새 판 확인을 건너뜀:", e.message || e); }
    finally { updBusy = false; }
  }
  function showUpdate(build) {
    let bar = document.querySelector(".upd-bar");
    if (!bar) { bar = document.createElement("div"); bar.className = "upd-bar"; bar.setAttribute("role", "status"); document.body.appendChild(bar); }
    bar.innerHTML = `<span>새 버전이 있습니다</span>
      <button class="btn sm primary" data-upd="reload">새로 고침</button>
      <button class="icon-btn" data-upd="close" title="닫기" aria-label="닫기">${icon("x")}</button>`;
    bar.querySelector('[data-upd="reload"]').onclick = () => location.reload();
    bar.querySelector('[data-upd="close"]').onclick = () => { try { localStorage.setItem(UPD_SKIP_KEY, build); } catch (e) { /* 무시 */ } bar.remove(); };
  }
  function watchUpdate() {
    checkUpdate();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkUpdate(); });
    setInterval(checkUpdate, UPD_EVERY);
  }

  function refreshRailFoot() { if (opts && opts.railFoot && app.querySelector(".rail-foot")) app.querySelector(".rail-foot").innerHTML = installBtn() + opts.railFoot(); }

  /* 앱 설치 단추 (Plans Common GUI 「설치와 기기 사본」) — 레일 맨 아래. 설치해서 연 창(standalone)에서는 숨긴다.
     크롬 · 엣지 · 안드로이드: beforeinstallprompt 를 받아 두었다가 누르면 설치 창. iOS 사파리: 「공유 → 홈 화면에 추가」 안내 */
  let installEvt = null;
  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  function installBtn() {
    if (standalone() || !(installEvt || isIos())) return "";
    return `<button class="rail-btn" data-shell="install" title="앱 설치" aria-label="앱 설치">${icon("download")}<span class="rail-lbl">설치</span></button>`;
  }
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; refreshRailFoot(); });
  addEventListener("appinstalled", () => { installEvt = null; refreshRailFoot(); toast("설치했습니다 — 홈 화면에서 여세요"); });
  document.addEventListener("click", async e => {
    if (!e.target.closest('[data-shell="install"]')) return;
    if (installEvt) { const ev = installEvt; installEvt = null; ev.prompt(); try { await ev.userChoice; } catch (er) { /* 닫음 */ } refreshRailFoot(); return; }
    modal(`<div style="text-align:center"><h3 style="margin:0 0 8px">홈 화면에 추가</h3>
      <p>사파리 아래쪽의 <b>공유</b> 단추(${icon("share", "ic-14")})를 누르고<br><b>「홈 화면에 추가」</b>를 고르세요.</p>
      <p class="muted" style="font-size:12px">설치하면 주소창 없이 열리고, 미리 받은 일정은 통신 없이도 볼 수 있습니다</p>
      <div class="row-actions" style="justify-content:center;margin-top:14px"><button class="btn" onclick="Shell.closeModal()">닫기</button></div></div>`, true);
  });
  // 화면을 옮길 때마다 레일 주소를 기본(#/<id>)으로 되돌린다. 지도처럼 플랜을 보는 화면은 setRailHref로 그 플랜 주소를 건다
  function setRail(id) { app.querySelectorAll("[data-rail]").forEach(b => { b.classList.toggle("on", b.dataset.rail === id); b.setAttribute("href", "#/" + b.dataset.rail); }); }
  /* 플랜 안에서만 보이는 레일 칸(일정 · 관리자 · 고객정보 · 고객 · 홍보 · 긴급 — app.js 가 planRail 로 넘긴다).
     planId 가 없으면 모두 숨긴다. ids: 이 역할이 볼 수 있는 칸, cur: 지금 칸(강조) */
  function setPlanRail(planId, ids, cur) {
    let any = false;
    app.querySelectorAll("[data-prail]").forEach(b => {
      const show = !!planId && ids.includes(b.dataset.prail);
      b.hidden = !show; any = any || show;
      b.classList.toggle("on", show && b.dataset.prail === cur);
      if (show) b.setAttribute("href", `#/plans/${planId}/${b.dataset.prail}`);
    });
    const sep = app.querySelector(".rail-sep"); if (sep) sep.hidden = !any;
  }
  function setRailHref(id, href) { const b = app.querySelector(`[data-rail="${id}"]`); if (b) b.setAttribute("href", href); }
  function setTitle(t) { app.querySelector(".header .title").textContent = t || ""; document.title = (t ? t + " — " : "") + "야호트래블 플랜"; }
  function setPanel(title, html) {
    if (!app.querySelector(".panel")) return;
    app.querySelector(".panel-title").textContent = title || "";
    app.querySelector(".panel-body").innerHTML = html || "";
  }
  function view() { return document.getElementById("view"); }
  /* 화면을 바꿀 때마다(app.js route) 그릴 상자를 새로 만든다.
     앞 화면이 상자에 걸어 둔 것(누름 · 손댐 알아보기 · 표시)이 다음 화면에 남지 않고,
     앞 화면이 늦게 끝낸 작업은 자기 상자가 문서에서 떨어진 것(el.isConnected === false)을 보고 「이미 떠난 화면」임을 안다.
     새 화면이 그려질 때까지 빈 화면이 깜박이지 않게 앞 화면의 그림만(동작 없이) 옮겨 둔다 */
  function freshView() {
    const old = view(), el = document.createElement("div");
    el.id = "view"; el.className = "content-inner";
    old.childNodes.forEach(n => el.appendChild(n.cloneNode(true)));
    old.replaceWith(el);
    return el;
  }

  /** 머리줄 탭. tabs: [{id,label}], cur: 고른 탭, onTab(id) — 플랜 화면은 탭 대신 레일 칸(setPlanRail)을 쓴다 */
  function setTabs(tabs, cur, onTab) {
    tabHandler = onTab;
    const bar = app.querySelector(".tabs");
    bar.innerHTML = (tabs || []).map(t => `<button class="tab ${t.id === cur ? "on" : ""} ${t.cls || ""}" data-tab="${t.id}" role="tab">${t.label}</button>`).join("");
    bar.querySelectorAll(".tab").forEach(b => b.onclick = () => tabHandler && tabHandler(b.dataset.tab));
    const on = bar.querySelector(".tab.on");
    // scrollIntoView 는 overflow:hidden 인 바깥 뼈대까지 밀어 버리므로 탭 줄만 직접 민다
    if (on) bar.scrollLeft = on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
  }

  function togglePanel() {
    app.classList.toggle("panel-closed");
    try { localStorage.setItem(PANEL_KEY, app.classList.contains("panel-closed") ? "closed" : "open"); } catch (e) { /* 무시 */ }
  }

  /* 설정 화면 구성
   *  · 헤더 설정 창(톱니): 테마 + (화면이 넣어 준 것: 일정 탭의 재생 막대) + 맨 아래 「상세 설정 ›」
   *  · 설정 페이지(#/settings, 레일 톱니): 모든 설정
   *  · 고객 공유 화면(bare)은 설정 페이지가 없으니 헤더 창에 모든 설정 */
  let headerExtra = null;   // 헤더 설정 창 맨 위에 넣을 요소 (setHeaderExtra)
  function setHeaderExtra(node) { headerExtra = node || null; }
  /* 설정 창 1행 = 추가 기능 아이콘: 페이지 공유 · 미리 받기(플랜 화면만 — setPrefetch) · 페이지 고정(다시 열 때 이 화면, 앱에 하나만) */
  const HOME_KEY = "yaho_admin_home_v1";
  const pinnedHome = () => { try { return localStorage.getItem(HOME_KEY) || ""; } catch (e) { return ""; } };
  const isPinnedHere = () => { const h = pinnedHome(); return !!h && h === location.hash; };
  // 로그아웃할 때: 고정한 페이지를 지운다 — 같은 기기로 다음 사람이 들어왔을 때 앞사람의 플랜 주소로 열리지 않게
  function clearHome() { try { localStorage.removeItem(HOME_KEY); } catch (e) { /* 무시 */ } refreshActs(); }
  let prefetch = null, dlBusy = null;   // prefetch: { run(onProgress) → Promise<{ failed }>, status() → { at, bytes, files, failed } | null }
  function setPrefetch(o) { prefetch = o || null; refreshActs(); }
  function dlTitle() {
    if (dlBusy) return `미리 받는 중… ${dlBusy[0]} / ${dlBusy[1]}`;
    const st = prefetch && prefetch.status();
    if (st && st.failed) return `일부만 받음 — ${st.failed}개를 못 받았습니다 (누르면 다시 받기)`;
    return st ? "미리 받음 (누르면 다시 받기)" : "미리 받기 — 일정 · 지도 · 파일을 기기에 받아 두면 통신 없이 열립니다";
  }
  // 아이콘만: 공유 · 미리 받기(플랜 화면만, 다 받았으면 녹색 · 일부만 받았으면 주황) · 페이지 고정. PC는 헤더에, 휴대폰은 설정 창 1행에 (css가 고른다)
  function actsInner() {
    const pinned = isPinnedHere(), bare = !opts.settingsPage, st = prefetch && prefetch.status();
    const b = (k, ic, title, cls) => `<button type="button" class="icon-btn pa ${cls || ""}" data-pa="${k}" title="${esc(title)}" aria-label="${esc(title)}">${icon(ic)}</button>`;
    return b("share", "share", "이 페이지 주소 공유")
      + (!bare && prefetch ? b("dl", "download", dlTitle(), dlBusy ? "busy" : st ? (st.failed ? "part" : "done") : "") : "")
      + (!bare ? b("pin", "pin", pinned ? "고정됨 — 누르면 풀기 (다시 열면 기본 화면)" : "페이지 고정 — 다시 열 때 이 화면으로 시작 (하나만)", pinned ? "on" : "") : "");
  }
  const actsHtml = () => `<div class="pop-acts">${actsInner()}</div>`;
  // 헤더 · 설정 창의 아이콘을 지금 상태로 다시 그린다 (화면 이동 · 받기 진행 · 고정 바꿈)
  function refreshActs() {
    if (!app) return;
    const h = app.querySelector(".hdr-acts"); if (h) { h.innerHTML = actsInner(); wireActs(h); }
    const p = app.querySelector("#settings-pop .pop-acts"); if (p) { p.innerHTML = actsInner(); wireActs(p); }
  }
  function wireActs(box) {
    box.querySelectorAll("[data-pa]").forEach(b => b.onclick = async () => {
      const k = b.dataset.pa;
      if (k === "share") { closeSettings(); shareSheet(); }
      else if (k === "pin") {
        const on = isPinnedHere();
        try { if (on) localStorage.removeItem(HOME_KEY); else localStorage.setItem(HOME_KEY, location.hash); } catch (e) { /* 무시 */ }
        toast(on ? "고정을 풀었습니다 — 다시 열면 기본 화면" : "고정했습니다 — 다시 열면 이 화면으로 시작합니다 (앞의 고정은 풀림)");
        refreshActs();
      } else if (k === "dl" && prefetch && !dlBusy) {
        const pf = prefetch; dlBusy = [0, 0]; refreshActs(); toast("미리 받기를 시작했습니다");
        try {
          const r = await pf.run((d, t) => { dlBusy = [d, t]; app.querySelectorAll('[data-pa="dl"]').forEach(x => { x.title = dlTitle(); }); });
          dlBusy = null;
          // 못 받은 것이 있으면 「받았다」고 하지 않는다 — 통신 없이 열었을 때 지도 · 파일 일부가 비어 보인다
          if (r && r.failed) toast(`일부만 받았습니다 — ${r.failed}개를 받지 못했습니다. 통신이 좋은 곳에서 다시 눌러 주세요`, { ms: 6000 });
          else toast("미리 받았습니다 — 통신 없이도 열립니다");
        } catch (e) { dlBusy = null; toast("미리 받지 못했습니다: " + (e.message || e)); }
        refreshActs();
      }
    });
  }
  /* 설정 (Plans Common GUI 「설정」) — 둘로 나눈다
   *  · 현재 화면 설정 판(헤더 톱니): 1행 추가 기능 아이콘(휴대폰) → 「이 화면」 → 테마 디스크 → 「설정 페이지로 →」
   *    헤더 바로 아래에서 0.25초에 내려오고, 판 밖은 흐리게(blur 6px) 덮는다 — 헤더는 흐리게 하지 않는다
   *  · 설정 페이지(#/settings, 레일 톱니): 공통 항목(테마 · 지도 앱 · 글자 크기 · 글꼴 · 강조색) → 앱 고유 항목
   *  · 고객 공유 화면(bare)은 설정 페이지가 없으니 판에 모든 설정
   *  모든 값은 고르는 즉시 적용하고 이 기기에만 기억한다(util.js readSettings · saveSettings) */
  const FONT_OPTS = [["base", "기본"], ["system", "시스템 고딕"], ["serif", "명조"]];
  const ACCENT_OPTS = [["base", "기본(테마)", "var(--fg)"], ["blue", "파랑", "#2456a6"], ["orange", "주황", "#c4621a"], ["purple", "보라", "#6b3fa0"], ["red", "빨강", "#b3261e"]];
  const SIZE_OPTS = [[0.92, "작게"], [1, "보통"], [1.12, "크게"]];
  const sizeOf = v => SIZE_OPTS.reduce((b, o) => Math.abs(o[0] - (v || 1)) < Math.abs(b[0] - (v || 1)) ? o : b)[0];   // 예전 값(0.9 · 1.15)은 가까운 칸으로
  function themeHtml(s) {
    return `<div class="set-sec">테마</div>
        <div class="discs">${THEMES.map(([v, l]) => `<button type="button" data-theme="${v}" class="disc-btn ${(s.theme || "system") === v ? "on" : ""}" aria-pressed="${(s.theme || "system") === v}">
          <span class="disc disc-${v}"></span><span class="disc-l">${l}</span></button>`).join("")}</div>`;
  }
  function commonHtml(s) {
    const app = s.mapApp || "naver";
    return themeHtml(s)
      + `<div class="set-sec">지도 앱 <small class="muted">위치를 누르면 이 앱으로 엽니다</small></div>
        <div class="apps">${Shell.MAP_APPS.map(([v, l, ch, col]) => `<button type="button" data-mapapp="${v}" class="app-btn ${app === v ? "on" : ""}" aria-pressed="${app === v}">
          <span class="app-dot" style="background:${col}">${ch}</span><span>${l}</span></button>`).join("")}</div>
      <div class="row"><span>글자 크기</span>
        <span class="seg">${SIZE_OPTS.map(([v, l]) => `<button data-fs="${v}" class="${sizeOf(s.fontScale) === v ? "on" : ""}">${l}</button>`).join("")}</span></div>
      <div class="row"><span>글꼴</span>
        <span class="seg">${FONT_OPTS.map(([v, l]) => `<button data-font="${v}" class="${(s.font || "base") === v ? "on" : ""}">${l}</button>`).join("")}</span></div>
      <div class="set-sec">강조색</div>
        <div class="accents">${ACCENT_OPTS.map(([v, l, c]) => `<button type="button" data-accent="${v}" class="acc ${(s.accent || "base") === v ? "on" : ""}" title="${l}" aria-label="${l}" aria-pressed="${(s.accent || "base") === v}"><span style="background:${c}"></span></button>`).join("")}</div>`;
  }
  function appHtml(s) {
    return `${opts.settingsExtra ? opts.settingsExtra() : ""}
      <div class="row"><span>일정 재생 · 일정마다</span>
        <span class="seg">${[2, 3, 5, 8].map(v => `<button data-dwell="${v}" class="${(s.dwell || 3) == v ? "on" : ""}">${v}초</button>`).join("")}</span></div>
      <div class="row"><span>고정 안 하면 지금으로</span>
        <span class="seg">${[5, 10, 20, 30].map(v => `<button data-snap="${v}" class="${(s.snapBack || 10) == v ? "on" : ""}">${v}초</button>`).join("")}</span></div>
      <div class="row"><span>상호 표기</span>
        <span class="seg">${[["ja", "일본어"], ["ko", "한국어"]].map(([v, l]) => `<button data-pl="${v}" class="${(s.placeLang || "ja") === v ? "on" : ""}">${l}</button>`).join("")}</span></div>`;
  }
  const allSettingsHtml = s => commonHtml(s) + `<div class="set-sec">이 앱</div>` + appHtml(s);
  // 버튼을 누르면 저장 · 적용하고 rerender()로 다시 그린다 (상호 표기 · 지도 앱은 화면을 다시 연다 — 링크가 바뀐다)
  function wireSettings(box, rerender) {
    const s = readSettings();
    const set = (k, v, apply) => { s[k] = v; saveSettings(s); if (apply) applySettings(s); rerender(); };
    const reopen = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
    box.querySelectorAll("[data-theme]").forEach(b => b.onclick = () => set("theme", b.dataset.theme, true));
    box.querySelectorAll("[data-fs]").forEach(b => b.onclick = () => set("fontScale", +b.dataset.fs, true));
    box.querySelectorAll("[data-font]").forEach(b => b.onclick = () => set("font", b.dataset.font, true));
    box.querySelectorAll("[data-accent]").forEach(b => b.onclick = () => set("accent", b.dataset.accent, true));
    box.querySelectorAll("[data-mapapp]").forEach(b => b.onclick = () => { set("mapApp", b.dataset.mapapp); if (!location.hash.startsWith("#/settings")) reopen(); });
    box.querySelectorAll("[data-dwell]").forEach(b => b.onclick = () => set("dwell", +b.dataset.dwell));
    box.querySelectorAll("[data-snap]").forEach(b => b.onclick = () => set("snapBack", +b.dataset.snap));
    box.querySelectorAll("[data-pl]").forEach(b => b.onclick = () => { s.placeLang = b.dataset.pl; saveSettings(s); closeSettings(); rerender(); reopen(); });
    if (opts.onSettings) opts.onSettings(box);
  }
  function renderPop() {
    const pop = document.getElementById("settings-pop"), s = readSettings(), full = !opts.settingsPage;
    pop.innerHTML = actsHtml()
      + (full ? allSettingsHtml(s) + `<div class="muted" style="font-size:12px;margin-top:8px">${window.AppVersion} · ${window.SiteVersion}</div>`
        : `<div class="set-sec">이 화면</div><div class="pop-here">${headerExtra ? "" : `<p class="muted" style="font-size:13px;margin:2px 0 4px">이 화면에만 해당하는 설정은 없습니다</p>`}</div>`
          + themeHtml(s) + `<a class="pop-more" href="#/settings">설정 페이지로 ${icon("chevron-right", "ic-14")}</a>`);
    if (headerExtra && !full) { headerExtra.classList.add("pop-extra"); pop.querySelector(".pop-here").appendChild(headerExtra); }
    else if (headerExtra) { headerExtra.classList.add("pop-extra"); pop.querySelector(".pop-acts").after(headerExtra); }
    wireSettings(pop, renderPop); wireActs(pop);
    const more = pop.querySelector(".pop-more"); if (more) more.onclick = () => closeSettings();
  }
  function closeSettings() { const pop = document.getElementById("settings-pop"); if (pop) pop.classList.remove("open"); app && app.classList.remove("pop-open"); }
  function toggleSettings() {
    const pop = document.getElementById("settings-pop");
    if (pop.classList.contains("open")) return closeSettings();
    renderPop(); pop.classList.add("open"); app.classList.add("pop-open");
  }
  // 설정 페이지: 제목 줄 오른쪽 끝에 되돌아가기(들어오기 전 화면, 없으면 플랜 목록) · 모든 설정은 고르는 즉시 적용
  function settingsPage(el, backHref) {
    const draw = () => {
      el.innerHTML = `<div class="spread"><div><h1>설정</h1><p class="sub">이 기기(브라우저)에만 저장됩니다 · 고르는 즉시 적용</p></div>
          <a class="icon-btn" href="${esc(backHref || "#/plans")}" title="돌아가기" aria-label="돌아가기">${icon("chevron-left")}</a></div>
        <div class="card set-page">${allSettingsHtml(readSettings())}</div>
        <p class="muted" style="font-size:12px">${window.AppVersion} · ${window.SiteVersion}</p>`;
      wireSettings(el.querySelector(".set-page"), draw);
    };
    draw();
  }
  /* 헤더 「지도 고정」 (일정 탭, 지도 위 · 일정 아래로 쌓이는 좁은 화면에서만 버튼이 보인다 — css)
   *  · 끔(기본): 지도와 일정이 한 페이지로 이어져, 화면을 밀면 지도가 위로 올라가고 일정은 상자 안 스크롤 없이 전부 펼친다
   *  · 켬: 지도를 화면 위에 두고 일정만 아래 상자 안에서 넘긴다 (재생하며 지도를 계속 볼 때) */
  function setMapFix(on) { const b = app && app.querySelector('[data-act="mapfix"]'); if (b) b.hidden = !on; applyMapFix(); }
  function applyMapFix() {
    if (!app) return;
    const b = app.querySelector('[data-act="mapfix"]'), fixed = !!readSettings().mapFixed && b && !b.hidden;
    app.classList.toggle("map-fixed", fixed);
    if (b) { b.classList.toggle("on", fixed); b.title = fixed ? "지도 고정 풀기" : "지도 고정"; b.setAttribute("aria-label", b.title); }
    window.dispatchEvent(new Event("resize"));
  }

  /* 아래 서랍 (Plans Common GUI 「서랍」 › 아래 서랍) — document.body 에 붙는다(portal). 하나만 열린다.
   *  처음 높이(peek) = 주요 칸(main) 아래 20px까지. 손잡이 · 머리를 위로 반 넘게 끌면 자세히(전체), 자세히에서 내리면 peek,
   *  peek 에서 90px 넘게 더 내리면 닫힌다. 바깥(--scrim)을 누르거나 Esc 로도 닫는다. 끄는 동안 글은 선택되지 않는다.
   *  o: { title, main: 주요 칸 html, more: 자세히 html, wire(box), onClose } → { el, close } */
  let curSheet = null;
  function sheet(o) {
    if (curSheet) curSheet.close(true);
    const scrim = document.createElement("div"), sh = document.createElement("div");
    scrim.className = "sheet-scrim"; sh.className = "sheet"; sh.setAttribute("role", "dialog"); sh.setAttribute("aria-label", o.title || "자세히");
    sh.innerHTML = `<div class="sheet-grip" aria-hidden="true"><span></span></div>
      <div class="sheet-head"><b class="sheet-title">${esc(o.title || "")}</b>
        <button class="icon-btn" data-sheet="close" title="닫기" aria-label="닫기">${icon("x")}</button></div>
      <div class="sheet-body"><div class="sheet-main">${o.main || ""}</div>${o.more ? `<div class="sheet-more">${o.more}</div>` : ""}</div>`;
    document.body.append(scrim, sh);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let full = 0, peek = 0, y = 0, state = "peek", closed = false;
    const place = (v, anim) => { y = Math.max(0, Math.min(full, v)); sh.style.transition = anim && !reduce ? "transform .25s ease" : "none"; sh.style.transform = `translateY(${y}px)`; };
    function measure() {
      full = sh.offsetHeight;
      const m = sh.querySelector(".sheet-main");
      const p = m.offsetTop + m.offsetHeight + 20 + sh.querySelector(".sheet-body").offsetTop;
      peek = Math.min(full, p);
      return full - peek;   // peek 일 때 내려가 있는 거리
    }
    function close(now) {
      if (closed) return; closed = true; curSheet = null;
      document.removeEventListener("keydown", onKey);
      const done = () => { scrim.remove(); sh.remove(); if (o.onClose) o.onClose(); };
      if (now || reduce) return done();
      scrim.classList.remove("show"); place(full + 40, true); setTimeout(done, 250);
    }
    const onKey = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    scrim.onclick = () => close();
    sh.querySelector('[data-sheet="close"]').onclick = () => close();
    // 끌기: 손잡이 · 머리에서 시작
    let drag = null;
    const down = e => { if (e.target.closest("button, a")) return; drag = { y0: e.clientY, from: y }; sh.classList.add("dragging"); sh.setPointerCapture(e.pointerId); };
    const move = e => { if (drag) place(drag.from + (e.clientY - drag.y0)); };
    const up = e => {
      if (!drag) return;
      const dy = e.clientY - drag.y0, peekY = full - peek; drag = null; sh.classList.remove("dragging");
      if (state === "peek") {
        if (dy > 90) return close();
        if (dy < -peekY / 2) { state = "full"; place(0, true); } else place(peekY, true);
      } else {
        if (dy > peekY + 90) return close();
        if (dy > 40) { state = "peek"; place(peekY, true); } else place(0, true);
      }
    };
    [".sheet-grip", ".sheet-head"].forEach(s => sh.querySelector(s).addEventListener("pointerdown", down));
    sh.addEventListener("pointermove", move); sh.addEventListener("pointerup", up); sh.addEventListener("pointercancel", up);
    if (o.wire) o.wire(sh);
    // 아래에서 올라오며 peek 자리에 선다
    place(sh.offsetHeight + 40); const peekY = measure();
    requestAnimationFrame(() => { scrim.classList.add("show"); place(peekY, true); });
    curSheet = { el: sh, close };
    return curSheet;
  }
  const closeSheet = () => { if (curSheet) curSheet.close(); };

  /* 공유 서랍 (Plans Common GUI 「서랍」 › 공유 서랍) — 헤더 · 설정 판의 공유 아이콘
   *  1 지금 주소 · (고객 공유 화면 주소) · 2 주소 복사 · 3 다른 앱으로 공유(되는 브라우저만) · 4 공유 범위 안내
   *  화면이 setShareInfo({ note, extra: [{ label, url }] }) 로 안내 · 덧붙일 주소를 넘긴다(화면을 옮기면 app.js 가 비운다) */
  let shareInfo = null;
  function setShareInfo(o) { shareInfo = o || null; }
  function shareSheet() {
    const url = location.href, info = shareInfo || {};
    const line = (label, u, k) => `<div class="share-url"><span class="muted">${esc(label)}</span><span class="u" title="${esc(u)}">${esc(u)}</span>
        <button class="btn sm" data-copy="${k}">${icon("copy", "ic-14")} 주소 복사</button></div>`;
    const urls = [url, ...(info.extra || []).map(x => x.url)];
    sheet({
      title: "이 페이지 공유",
      main: line("이 화면", url, 0) + (info.extra || []).map((x, i) => line(x.label, x.url, i + 1)).join("")
        + (navigator.share ? `<button class="btn" data-share>${icon("share", "ic-14")} 다른 앱으로 공유</button>` : "")
        + `<p class="muted share-note">${esc(info.note || "로그인한 사람 중 이 화면을 볼 수 있는 사람만 열 수 있습니다")}</p>`,
      wire: box => {
        box.querySelectorAll("[data-copy]").forEach(b => b.onclick = () => copyText(urls[+b.dataset.copy], "복사했습니다"));
        const sb = box.querySelector("[data-share]"); if (sb) sb.onclick = () => navigator.share({ title: document.title, url }).catch(() => {});
      }
    });
  }

  function copyText(text, okMsg) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
      .then(() => toast(okMsg || "복사했습니다"))
      .catch(() => modal(`<h3>복사하기</h3><p class="muted" style="font-size:13px">자동 복사가 막혀 있습니다. 아래 글자를 길게 눌러 복사하세요.</p><textarea class="inp" rows="3" style="width:100%" readonly>${esc(text)}</textarea><div style="margin-top:10px"><button class="btn" onclick="Shell.closeModal()">닫기</button></div>`));
  }

  function modal(html, wide) {
    const m = document.getElementById("modal");
    m.querySelector(".modal").innerHTML = html;
    m.querySelector(".modal").classList.toggle("wide", !!wide);
    m.classList.add("open");
    return m.querySelector(".modal");
  }
  function closeModal() { document.getElementById("modal")?.classList.remove("open"); }

  // opts.corner: 오른쪽 위에 여러 줄로(\n 줄바꿈), opts.ms: 보이는 시간(기본 2.4초)
  function toast(msg, opts) {
    opts = opts || {};
    const t = document.querySelector(".toast");
    t.textContent = msg; t.classList.toggle("corner", !!opts.corner); t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), opts.ms || 2400);
  }

  return { mount, closeSettings, sheet, closeSheet, setShareInfo, setRail, setRailHref, setPlanRail, setHeaderExtra, setMapFix, settingsPage, setPrefetch, pinnedHome, clearHome, setTitle, setPanel, view, freshView, setTabs, refreshRailFoot, toast, modal, closeModal, copyText, ck };
})());
