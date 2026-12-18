/**
 * @file js/util.js
 * @description 공통 도구 — 화면을 그리지 않는 계산 · 표기 · 읽기 도우미. Shell 이름으로 내놓는다(화면 뼈대 js/shell.js 가 같은 이름에 뼈대 함수를 더한다).
 *   index.html · share.html 에서 설정(js/config.js) 다음으로 먼저 불러온다 — 뒤의 모든 파일이 Shell.esc · Shell.icon 등을 쓴다.
 *   들어 있는 것: 아이콘(icon), 이 기기 설정 읽기 · 저장 · 적용(localStorage project_settings_v1 — 테마 · 글자 크기 · 재생 속도 · 상호 표기 · 지도 고정),
 *     화면 폭 기준(BP · mq), 금액 · 시각 · 거리 · 날짜 표기와 날짜 도우미, 일자 색 · 일정 종류 · 플랜 상태 · 플랜 대표색,
 *     HTML 이스케이프(esc), 스크립트 불러오기(loadScript), 상호 표기 · 구글맵 · 전화 주소, CSV.
 *   불러오는 즉시 하는 일은 저장된 테마 · 글자 크기 적용 하나뿐이다 (화면이 그려지기 전에 색이 정해지게).
 */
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
    hand: '<path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
    minus: '<path d="M5 12h14"/>',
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
  function readSettings() {
    try { return Object.assign({ theme: "system", fontScale: 1 }, JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}")); }
    catch (e) { return { theme: "system", fontScale: 1 }; }
  }
  function saveSettings(s) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (e) { /* 저장 실패해도 동작 */ } }
  /* 공통 설정 값 (Plans Common GUI 「설정」 › 공통 항목) — 고르는 즉시 적용, 이 기기에만 기억
       mapApp: 위치를 누를 때 여는 지도 앱 · font: 글꼴 · accent: 강조색(기본 = 테마의 글자색) */
  const FONTS = {
    base: "",   // tokens.css 의 기본(IBM Plex)
    system: "system-ui, -apple-system, 'Malgun Gothic', '맑은 고딕', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
    serif: "'Noto Serif KR', 'Nanum Myeongjo', 'Batang', '바탕', 'Yu Mincho', serif"
  };
  const ACCENTS = { base: "", blue: "#2456a6", orange: "#c4621a", purple: "#6b3fa0", red: "#b3261e" };
  function applySettings(s) {
    const root = document.documentElement;
    if (s.theme && s.theme !== "system") root.setAttribute("data-skin", s.theme); else root.removeAttribute("data-skin");
    root.style.setProperty("--font-scale", s.fontScale || 1);
    // 표에 직접 적은 이름만 (아래 pick 은 이 줄보다 늦게 정의되어 여기서는 쓰지 못한다)
    const own = (o, k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : "";
    const f = own(FONTS, s.font); if (f) root.style.setProperty("--font-body", f); else root.style.removeProperty("--font-body");
    const a = own(ACCENTS, s.accent);
    if (a) { root.style.setProperty("--accent", a); root.style.setProperty("--on-accent", "#ffffff"); }
    else { root.style.removeProperty("--accent"); root.style.removeProperty("--on-accent"); }
    syncThemeColor();
  }
  /* 폰 시스템 막대(WebApp Common GUI 「설치」 › 폰 시스템 막대): Android 위 막대 색 = 지금 테마의 헤더 바탕(--sunken).
     index.html 은 처음에 밝게 · 어둡게 두 줄(media)로 두고, 앱이 뜨면 지금 테마 값 한 줄로 바꾼다.
     테마가 「시스템」이면 기기의 밝게 · 어둡게가 바뀔 때 다시 맞춘다 */
  function syncThemeColor() {
    const c = getComputedStyle(document.documentElement).getPropertyValue("--sunken").trim();
    if (!c) return;
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    if (!metas.length) return;
    metas.forEach((m, i) => { if (i) m.remove(); });
    metas[0].removeAttribute("media"); metas[0].setAttribute("content", c);
  }
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncThemeColor);
  applySettings(readSettings());

  /* 폭 기준(px, 그 폭 이하일 때) — css/app.css 의 @media · @container 값과 같은 네 가지뿐이다 (tools/version.mjs --check 가 맞는지 본다)
     WebApp Common GUI 「한눈에 보기」 › 폭 기준은 한 곳에: 부분의 배치는 창이 아니라 그 부분이 놓인 상자(본문) 폭으로 바꾼다.
     phone: 휴대폰 한 줄 배치(창 폭) · mapNote: 지도 출처 글 숨김 · 범례 접음(창 폭) ·
     drawer: 레일 · 패널이 서랍으로(창 폭 — 화면 틀의 기준이라 창 폭 그대로)
     side: 본문 상자 폭 — 이보다 넓으면 지도와 목록을 나란히, 좁으면 위아래로(css @container body · Shell.stacked) */
  const BP = { phone: 560, mapNote: 600, side: 900, drawer: 960 };
  const mq = name => matchMedia(`(max-width: ${BP[name]}px)`);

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
  /* 일자 색: 그 플랜 자료의 dayPalette(색 번호 1~5 배열)에서 고른다 — palette 는 부르는 쪽이 자기 플랜 것을 넘긴다.
     번호가 그대로 CSS 변수 이름(--sp<번호>-…)에 들어가므로 1~5 가 아니면 기본 색(4)을 쓴다 */
  const DAY_PALETTE = [4, 1, 3, 5], DAY_COLORS = [1, 2, 3, 4, 5];
  function dayColor(d, palette) {
    const v = (Array.isArray(palette) ? palette : DAY_PALETTE)[d - 1], p = DAY_COLORS.includes(v) ? v : 4;
    return { p, fill: `var(--sp${p}-fill)`, ink: `var(--sp${p}-ink)`, mid: `var(--sp${p}-mid)` };
  }
  /* 일정 종류 → [아이콘, 이름]. 화면은 kindOf · kindClass 로 읽는다 — 자료에 없는 종류가 와도 멈추지 않고 「기타」로 그리고,
     종류 이름이 그대로 class 에 들어가지 않게 아는 이름만 쓴다 */
  const KIND = { meet: ["flag", "집합"], task: ["check", "수속"], flight: ["plane", "항공"], move: ["car", "이동"], visit: ["camera", "관광"], meal: ["utensils", "식사"], hotel: ["bed", "숙소"], free: ["hotspring", "자유 · 휴식"] };
  const own = (o, k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);
  // 저장된 값(상태 · 종류 이름)으로 표를 찾을 때 쓴다 — 표에 직접 적은 이름만 찾고(constructor 처럼 물려받은 이름은 없는 것으로 친다), 없으면 d
  const pick = (o, k, d) => own(o, k) ? o[k] : d;
  const kindOf = k => pick(KIND, k, ["info", "기타"]);
  const kindClass = k => "kind-" + (own(KIND, k) ? k : "etc");
  // HTML 에 넣을 글자(본문 · 속성값) 이스케이프. 저장된 값은 모두 이것을 거쳐 넣는다
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ESC[c]); }
  /* 스크립트 파일(자료 · 바깥 라이브러리)을 불러온다. 다 불러오면 풀리고, 못 받으면 붙였던 태그를 떼고 오류를 낸다 —
     태그가 남지 않아 같은 주소를 다시 불러 볼 수 있다. 한 번만 부르기(받은 것 기억하기)는 부르는 쪽이 한다 */
  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement("script"); s.src = src;
      s.onload = () => res();
      s.onerror = () => { s.remove(); rej(new Error("스크립트를 불러오지 못했습니다: " + src)); };
      document.head.appendChild(s);
    });
  }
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
  /* 지도 앱으로 열기 (Plans Common GUI 「지도」 › 지도 앱으로 열기) — 설정 「지도 앱」(기본 네이버)
     좌표가 있으면 좌표와 이름을, 없으면 주소 글을 넘긴다. 네이버는 안드로이드에서 앱(intent, 앱이 없으면 스토어), 그 밖에서는 웹 검색 */
  const MAP_APPS = [["naver", "네이버 지도", "N", "#03c75a"], ["kakao", "카카오맵", "K", "#fee500"], ["google", "구글 지도", "G", "#4285f4"]];
  const mapAppName = () => (MAP_APPS.find(a => a[0] === readSettings().mapApp) || MAP_APPS[0])[1];
  function mapsLink(p) {
    const app = (readSettings().mapApp || "naver"), q = placeQuery(p), enc = encodeURIComponent;
    const name = (p.ja || p.name || "").replace(/\s*\([^)]*\)\s*$/, "").trim() || q, hasPt = typeof p.lat === "number" && typeof p.lon === "number";
    if (app === "kakao") return hasPt ? `https://map.kakao.com/link/map/${enc(name)},${p.lat},${p.lon}` : `https://map.kakao.com/link/search/${enc(q)}`;
    if (app === "naver") {
      if (hasPt && /Android/i.test(navigator.userAgent))
        return `intent://place?lat=${p.lat}&lng=${p.lon}&name=${enc(name)}&appname=${enc(location.hostname)}#Intent;scheme=nmap;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;end`;
      return `https://map.naver.com/p/search/${enc(q)}`;
    }
    return `https://www.google.com/maps/search/?api=1&query=${enc(q)}`;
  }

  /** 전화 링크: 해외에서 누를 때를 위해 국제 번호(+81 · +82)를 쓴다 */
  function telHref(c) { const n = (c.intl || c.tel || "").replace(/[^\d+]/g, ""); return n ? "tel:" + n : null; }
  /** 전화번호를 모를 때: 구글에서 「일본어 상호 + 주소 電話番号」 검색 (검색 결과 상자에서 바로 전화 연결) */
  function telSearch(p) { return "https://www.google.com/search?q=" + encodeURIComponent(placeQuery(p) + " 電話番号"); }
  function dirLink(p) { return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(placeQuery(p))}&travelmode=driving`; }
  /* 날짜 도우미 — 이 기기 날짜(자정) 기준. isoDate: Date → "YYYY-MM-DD", parseDate: 그 반대, todayLocal: 오늘 0시 */
  const DAY_MS = 86400000;
  const isoDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parseDate = s => new Date(s + "T00:00:00");
  const todayLocal = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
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
  const nights = p => Math.round((Date.parse(p.end_date) - Date.parse(p.start_date)) / DAY_MS);
  const STATUS = { draft: ["작성 중", ""], confirmed: ["확정", "p3"], done: ["종료", ""], cancelled: ["취소", "p5"] };
  const statusOf = k => pick(STATUS, k, ["", ""]);   // [이름, 배지 색] — 모르는 상태는 빈 배지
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

  return { icon, readSettings, saveSettings, applySettings, BP, mq,
    MAP_APPS, mapAppName, won, yen, num, toMin, hhmm, dur, haversine, dayColor, KIND, kindOf, kindClass, pick, esc, loadScript, DAY_MS, isoDate, parseDate, todayLocal, mapsLink, telHref, dirLink, fmtDate, todayIso, csv, nights, STATUS, statusOf, planColor, setPlanOrder, placeName, telSearch };
})();
