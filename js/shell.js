/**
 * @file js/shell.js
 * @description 화면 뼈대(레일 · 패널 · 헤더 · 탭)와 공통 도구. WebApp Common GUI 「화면」 규칙을 순수 HTML/JS로 옮겼다.
 *   레일: 무엇을 놓을지는 app.js 가 넘겨 준다(플랜 · 달력 · 지도 · 행사, 맨 아래 설정 · 로그인). 고객 공유 화면(share.html)은 레일 · 패널 없이(bare).
 *   화면 전환은 app.js 의 주소(#/...) 라우터가 맡고, 이 파일은 그릴 자리만 만든다.
 *   헤더 오른쪽: 페이지 공유 · 미리 받기 · 페이지 고정 아이콘, 지도 고정(일정 탭), 설정 창.
 *   이 기기에 기억하는 것(localStorage): 설정 project_settings_v1(테마 · 글자 크기 · 재생 속도 · 상호 표기 · 지도 고정),
 *     패널 열림 yaho_admin_panel_v1, 고정한 페이지 yaho_admin_home_v1(로그아웃하면 지운다).
 *   공통 계산 · 표기(금액 · 시각 · 날짜 · 전화 · 구글맵 주소 · 플랜 대표색 · CSV)도 여기에 둔다.
 */
window.AppVersion = "v0.2.0";
window.SiteVersion = "20261209v47";

window.Shell = (function () {
  const ICONS = {
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    "file-text": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    "log-out": '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    "chevron-left": '<path d="m15 18-6-6 6-6"/>',
    "chevron-right": '<path d="m9 18 6-6-6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"/>',
    "log-in": '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
    wallet: '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/><path d="M21 9h-6a3 3 0 0 0 0 6h6z"/>',
    map: '<path d="M9 3 3 6v15l6-3 6 3 6-3V3l-6 3-6-3zM9 3v15M15 6v15"/>',
    navigation: '<path d="M3 11 22 2l-9 19-2-8-8-2z"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    maximize: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    minimize: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
    layers: '<path d="M12 2 2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>',
    "rotate-ccw": '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    play: '<path d="M6 3l14 9-14 9V3z"/>',
    "skip-forward": '<path d="M5 4l10 8-10 8V4zM19 5v14"/>',
    "skip-back": '<path d="M19 20 9 12l10-8v16zM5 19V5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.1 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    car: '<path d="M5 17H3v-5l2-5h14l2 5v5h-2"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9.5 17h5M3 12h18"/>',
    plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
    utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/>',
    bed: '<path d="M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3zM12 9v4M12 17h.01"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    printer: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    "map-pin": '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
    external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    locate: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7"/>',
    hotspring: '<path d="M4 20h16M7 16c0-2 2-2 2-4s-2-2-2-4M12 16c0-2 2-2 2-4s-2-2-2-4M17 16c0-2 2-2 2-4s-2-2-2-4"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
    pin: '<path d="M12 17v5"/><path d="M9 3h6l-1 7 4 4H6l4-4-1-7z"/>',
    flag: '<path d="M4 22V4M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1"/>'
  };
  function icon(name, cls) {
    return `<svg class="ic ${cls || ""}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.info}</svg>`;
  }

  const SETTINGS_KEY = "project_settings_v1";
  const PANEL_KEY = "yaho_admin_panel_v1";
  const THEMES = [["system", "시스템"], ["light", "밝게"], ["dark", "어둡게"], ["gray", "스톤"], ["navy", "네이비"]];

  function readSettings() {
    try { return Object.assign({ theme: "system", fontScale: 1 }, JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}")); }
    catch (e) { return { theme: "system", fontScale: 1 }; }
  }
  function saveSettings(s) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (e) { /* 저장 실패해도 동작 */ } }
  function applySettings(s) {
    const root = document.documentElement;
    if (s.theme && s.theme !== "system") root.setAttribute("data-skin", s.theme); else root.removeAttribute("data-skin");
    root.style.setProperty("--font-scale", s.fontScale || 1);
  }
  applySettings(readSettings());

  let opts = null, app = null, tabHandler = null, toastTimer = null;
  const isNarrow = () => matchMedia("(max-width: 960px)").matches;

  /**
   * 뼈대를 그린다.
   * @param {object} o { rail:[{id,icon,label}], railFoot: () => html, onRail(id), bare: 레일 · 패널 없이 (고객 공유 화면), settingsExtra: () => html }
   */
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

  function mount(o) {
    opts = o;
    app = document.createElement("div");
    app.className = "app" + (o.bare ? " bare" : "");
    let panelOpen = true;
    try { panelOpen = localStorage.getItem(PANEL_KEY) !== "closed"; } catch (e) { /* 기본 열림 */ }
    if (!panelOpen) app.classList.add("panel-closed");
    app.innerHTML = `
      ${o.bare ? "" : `<nav class="rail" aria-label="주 메뉴">
        <a class="logo" href="#/plans" title="야호트래블 플랜 관리">Y</a>
        ${(o.rail || []).map(r => `<a class="rail-btn" data-rail="${r.id}" href="#/${r.id}" title="${r.label}" aria-label="${r.label}">${icon(r.icon)}<span class="rail-lbl">${r.label}</span></a>`).join("")}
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
            ${o.bare ? `<span class="brand">YAHO TRAVEL</span>` : `<button class="icon-btn" data-act="menu" title="메뉴" aria-label="메뉴">${icon("menu")}</button>`}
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
        <div class="content"><div class="content-inner" id="view"></div></div>
      </div>
      <div class="backdrop" data-act="drawer-close"></div>
      <div class="toast" role="status"></div>
      <div class="modal-bg" id="modal"><div class="modal"></div></div>`;
    document.body.prepend(app);
    if (o.railFoot) app.querySelector(".rail-foot").innerHTML = o.railFoot();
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
      if (e.key === "Escape") { closeModal(); document.getElementById("settings-pop").classList.remove("open"); app.classList.remove("drawer"); }
    });
    document.addEventListener("click", e => {
      const pop = document.getElementById("settings-pop");
      // composedPath: 창 안 버튼을 누르면 창을 다시 그려 그 버튼이 문서에서 떨어져도 「창 안」으로 본다
      const path = e.composedPath ? e.composedPath() : [];
      if (pop.classList.contains("open") && !path.includes(pop) && !e.target.closest("#settings-pop") && !e.target.closest('[data-act="settings"]')) pop.classList.remove("open");
    });
    document.getElementById("modal").addEventListener("click", e => { if (e.target.id === "modal") closeModal(); });
  }

  function refreshRailFoot() { if (opts && opts.railFoot && app.querySelector(".rail-foot")) app.querySelector(".rail-foot").innerHTML = opts.railFoot(); }
  // 화면을 옮길 때마다 레일 주소를 기본(#/<id>)으로 되돌린다. 지도처럼 플랜을 보는 화면은 setRailHref로 그 플랜 주소를 건다
  function setRail(id) { app.querySelectorAll("[data-rail]").forEach(b => { b.classList.toggle("on", b.dataset.rail === id); b.setAttribute("href", "#/" + b.dataset.rail); }); }
  function setRailHref(id, href) { const b = app.querySelector(`[data-rail="${id}"]`); if (b) b.setAttribute("href", href); }
  function setTitle(t) { app.querySelector(".header .title").textContent = t || ""; document.title = (t ? t + " — " : "") + "야호트래블 플랜"; }
  function setPanel(title, html) {
    if (!app.querySelector(".panel")) return;
    app.querySelector(".panel-title").textContent = title || "";
    app.querySelector(".panel-body").innerHTML = html || "";
  }
  function view() { return document.getElementById("view"); }

  /** 머리줄 탭. tabs: [{id,label}], cur: 지금 탭, onTab(id) */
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
      if (k === "share") {
        if (navigator.share && isNarrow()) navigator.share({ title: document.title, url: location.href }).catch(() => {});
        else copyText(location.href, "이 페이지 주소를 복사했습니다");
      } else if (k === "pin") {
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
  function themeHtml(s) {
    return `<div class="row" style="display:block"><div style="margin-bottom:6px">테마</div>
        <div class="themes">${THEMES.map(([v, l]) => `<button data-theme="${v}" class="${s.theme === v ? "on" : ""}">${l}</button>`).join("")}</div></div>`;
  }
  function allSettingsHtml(s) {
    return `${opts.settingsExtra ? opts.settingsExtra() : ""}
      <div class="row"><span>일정 재생 · 일정마다</span>
        <span class="seg">${[2, 3, 5, 8].map(v => `<button data-dwell="${v}" class="${(s.dwell || 3) == v ? "on" : ""}">${v}초</button>`).join("")}</span></div>
      <div class="row"><span>고정 안 하면 지금으로</span>
        <span class="seg">${[5, 10, 20, 30].map(v => `<button data-snap="${v}" class="${(s.snapBack || 10) == v ? "on" : ""}">${v}초</button>`).join("")}</span></div>
      <div class="row"><span>상호 표기</span>
        <span class="seg">${[["ja", "일본어"], ["ko", "한국어"]].map(([v, l]) => `<button data-pl="${v}" class="${(s.placeLang || "ja") === v ? "on" : ""}">${l}</button>`).join("")}</span></div>
      <div class="row"><span>글자 크기</span>
        <span class="seg">${[[0.9, "작게"], [1, "보통"], [1.15, "크게"]].map(([v, l]) => `<button data-fs="${v}" class="${(s.fontScale || 1) == v ? "on" : ""}">${l}</button>`).join("")}</span></div>
      ${themeHtml(s)}`;
  }
  // 버튼을 누르면 저장 · 적용하고 rerender()로 다시 그린다 (상호 표기는 화면을 다시 연다)
  function wireSettings(box, rerender) {
    const s = readSettings();
    const set = (k, v, apply) => { s[k] = v; saveSettings(s); if (apply) applySettings(s); rerender(); };
    box.querySelectorAll("[data-theme]").forEach(b => b.onclick = () => set("theme", b.dataset.theme, true));
    box.querySelectorAll("[data-fs]").forEach(b => b.onclick = () => set("fontScale", +b.dataset.fs, true));
    box.querySelectorAll("[data-dwell]").forEach(b => b.onclick = () => set("dwell", +b.dataset.dwell));
    box.querySelectorAll("[data-snap]").forEach(b => b.onclick = () => set("snapBack", +b.dataset.snap));
    box.querySelectorAll("[data-pl]").forEach(b => b.onclick = () => { s.placeLang = b.dataset.pl; saveSettings(s); document.getElementById("settings-pop").classList.remove("open"); window.dispatchEvent(new HashChangeEvent("hashchange")); });
    if (opts.onSettings) opts.onSettings(box);
  }
  function renderPop() {
    const pop = document.getElementById("settings-pop"), s = readSettings(), full = !opts.settingsPage;
    pop.innerHTML = actsHtml() + (full ? allSettingsHtml(s) : themeHtml(s))
      + (full ? `<div class="muted" style="font-size:12px;margin-top:8px">${window.AppVersion} · ${window.SiteVersion}</div>`
        : `<a class="pop-more" href="#/settings">상세 설정 ${icon("chevron-right", "ic-14")}</a>`);
    if (headerExtra) { headerExtra.classList.add("pop-extra"); pop.querySelector(".pop-acts").after(headerExtra); }
    wireSettings(pop, renderPop); wireActs(pop);
    const more = pop.querySelector(".pop-more"); if (more) more.onclick = () => pop.classList.remove("open");
  }
  function toggleSettings() {
    const pop = document.getElementById("settings-pop");
    if (!pop.classList.contains("open")) renderPop();
    pop.classList.toggle("open");
  }
  // 설정 페이지: 모든 설정 + 돌아가기(들어오기 전 화면으로)
  function settingsPage(el, backHref) {
    const draw = () => {
      el.innerHTML = `<div class="spread"><div><h1>설정</h1><p class="sub">이 기기(브라우저)에만 저장됩니다</p></div>
          <a class="btn" href="${esc(backHref || "#/plans")}">${icon("chevron-left", "ic-14")} 돌아가기</a></div>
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

  /* ---------- 공통 계산 ---------- */
  const won = n => n == null ? "—" : Math.round(n).toLocaleString("ko-KR") + "원";
  const yen = n => n == null ? "—" : Math.round(n).toLocaleString("ko-KR") + "엔";
  const num = n => n == null ? "—" : Math.round(n).toLocaleString("ko-KR");
  const toMin = hhmm => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
  const hhmm = min => { min = Math.max(0, Math.round(min)); return String(Math.floor(min / 60) % 24).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0"); };
  function dur(min) { min = Math.round(min); if (min < 60) return min + "분"; const h = Math.floor(min / 60), m = min % 60; return h + "시간" + (m ? " " + m + "분" : ""); }
  function haversine(a, b) {
    const R = 6371, r = Math.PI / 180;
    const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  function dayColor(d) { const p = (window.TRIP?.dayPalette || [4, 1, 3, 5])[d - 1] || 4; return { p, fill: `var(--sp${p}-fill)`, ink: `var(--sp${p}-ink)`, mid: `var(--sp${p}-mid)` }; }
  const KIND = { meet: ["flag", "집합"], task: ["check", "수속"], flight: ["plane", "항공"], move: ["car", "이동"], visit: ["camera", "관광"], meal: ["utensils", "식사"], hotel: ["bed", "숙소"], free: ["hotspring", "자유 · 휴식"] };
  function esc(s) { return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
  /* 구글맵 목적지는 좌표가 아니라 실제 상호명으로 — 현지 상호(일본어 ja)가 있으면 그것, 없으면 한국어 이름.
     같은 이름이 여러 곳일 수 있어 주소(addr)가 있으면 뒤에 붙인다. 이름 · 주소가 모두 없을 때만 좌표 */
  /* 상호 표기: 기본은 현지 상호(일본어 ja). 설정에서 「상호 한국어」를 고르면 한국어 이름 */
  function placeName(p) {
    if (!p) return "";
    const ko = (readSettings().placeLang || "ja") === "ko";
    return ko ? (p.name || p.ja || "") : (p.ja || p.name || "");
  }
  function placeQuery(p) {
    const name = (p.ja || p.name || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
    return [name, p.addr].filter(Boolean).join(" ") || `${p.lat},${p.lon}`;
  }
  function mapsLink(p) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeQuery(p))}`;
  }

  /** 전화 링크: 해외에서 누를 때를 위해 국제 번호(+81 · +82)를 쓴다 */
  function telHref(c) { const n = (c.intl || c.tel || "").replace(/[^\d+]/g, ""); return n ? "tel:" + n : null; }
  /** 전화번호를 모를 때: 구글에서 「일본어 상호 + 주소 電話番号」 검색 (검색 결과 상자에서 바로 전화 연결) */
  function telSearch(p) { return "https://www.google.com/search?q=" + encodeURIComponent(placeQuery(p) + " 電話番号"); }
  function dirLink(p) { return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(placeQuery(p))}&travelmode=driving`; }
  const fmtDate = (iso, withDow) => { if (!iso) return "—"; const d = new Date(iso + "T00:00:00"); const s = `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`; return withDow ? s + "(" + "일월화수목금토"[d.getDay()] + ")" : s; };
  // 오늘 날짜(YYYY-MM-DD), 한국 시간 기준 — 서류의 작성일 · 발행일 · 입금일 기본값.
  // new Date().toISOString() 은 UTC 날짜라 한국 오전 9시 전에는 어제 날짜가 나온다
  function todayIso() {
    const p = {};
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).forEach(x => { p[x.type] = x.value; });
    return `${p.year}-${p.month}-${p.day}`;
  }
  /* CSV 글 만들기 (엑셀에서 한글이 깨지지 않게 맨 앞에 BOM). rows: [[칸, …], …]
     글자 칸이 = + - @ (또는 탭 · 줄바꿈 문자)로 시작하면 엑셀이 수식으로 실행하므로 앞에 ' 를 붙여 글자로 읽히게 한다 —
     고객이 적어 낸 이름 · 메모가 그대로 들어가는 파일이라 필요하다. 숫자 칸은 그대로 둔다 */
  function csv(rows) {
    const cell = v => {
      let t = v == null ? "" : String(v);
      if (typeof v === "string" && /^[=+\-@\t\r]/.test(t)) t = "'" + t;
      return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    return "\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n");
  }
  const nights = p => Math.round((Date.parse(p.end_date) - Date.parse(p.start_date)) / 86400000);
  const STATUS = { draft: ["작성 중", ""], confirmed: ["확정", "p3"], done: ["종료", ""], cancelled: ["취소", "p5"] };
  // 플랜 대표색: 7가지(--pc1~7)를 출발일 순서대로 4칸씩 건너 돌려 쓴다 → 1 → 5 → 2 → 6 → 3 → 7 → 4 → 1 …
  // 바로 앞뒤 플랜끼리 색이 확 달라진다. 순서는 플랜 목록을 읽을 때(Store.listPlans) setPlanOrder로 정한다
  const PLAN_COLOR_N = 7, PLAN_COLOR_STEP = 4;
  let planOrder = new Map();
  function setPlanOrder(plans) {
    const sorted = plans.slice().sort((a, b) => a.start_date.localeCompare(b.start_date) || String(a.id).localeCompare(String(b.id)));
    planOrder = new Map(sorted.map((p, i) => [p.id, i]));
  }
  function planColor(p) {
    const i = planOrder.get(p.id);
    // 목록 없이 플랜 하나만 보는 화면(고객 · 공유)은 예전 색 번호로
    const c = i === undefined ? ((p.color || 1) - 1) % PLAN_COLOR_N + 1 : (i * PLAN_COLOR_STEP) % PLAN_COLOR_N + 1;
    return { p: c, fill: `var(--pc${c}-fill)`, ink: `var(--pc${c}-ink)`, mid: `var(--pc${c}-mid)` };
  }

  return { mount, setRail, setRailHref, setHeaderExtra, setMapFix, settingsPage, setPrefetch, pinnedHome, clearHome, setTitle, setPanel, view, setTabs, refreshRailFoot, icon, toast, modal, closeModal, copyText,
    won, yen, num, toMin, hhmm, dur, haversine, dayColor, KIND, esc, mapsLink, telHref, dirLink, fmtDate, todayIso, csv, nights, STATUS, planColor, setPlanOrder, readSettings, placeName, ck, telSearch };
})();
