/**
 * @file js/offline.js
 * @description 플랜 미리 받기 — 와이파이에서 받아 두면 통신 없이도 일정 · 지도 · 홍보 PDF · 현장 서류를 연다.
 *   받는 것: 화면 파일(이 페이지가 쓰는 js · css · Supabase · pdf.js), 일본 지도 자료, 그 플랜 지역의 시정촌 경계 · 이동 경로,
 *            도로 칸(그 플랜의 지도가 처음 열릴 때 요청하는 범위 — mapRanges 가 지도와 같은 계산으로 구한다),
 *            플랜 자료(일정 · 장소 — Store가 localStorage에), 홍보물 · 현장 서류 파일(Cache Storage yaho-files-v1).
 *   받지 않는 것: 고객 명단 · 원가 · 증빙 서류(세금계산서 등). 고객이 받으면 고객용 범위(일정 · 공개 서류)만.
 *   자동: 와이파이를 알려 주는 기기(안드로이드 크롬)에서 출발 7일 전 ~ 귀국일 사이 플랜을 하루 한 번 받는다.
 *   지우기: 로그아웃(Store.signOut) · 귀국 7일 뒤(cleanup).
 */
window.Offline = (function () {
  const CACHE = "yaho-plan-v1";                 // sw.js와 같은 이름 — 화면 파일 · 지도 자료
  const DAY = Shell.DAY_MS;                     // 날짜 도우미는 util.js 한 곳
  const today = () => Shell.todayLocal().getTime();
  const dateMs = s => Shell.parseDate(s).getTime();

  // 와이파이(또는 유선)인지 — 알 수 없는 기기(아이폰 · 데스크톱 등)는 false
  const onWifi = () => { const c = navigator.connection; return !!c && (c.type === "wifi" || c.type === "ethernet"); };

  // failed: 마지막으로 받을 때 못 받은 개수 (0이면 다 받음)
  function status(id) {
    const x = (Store.snap().plans || {})[id];
    return x && x.at ? { at: x.at, bytes: x.bytes || 0, files: x.files || 0, failed: x.failed || 0 } : null;
  }

  /* 그 플랜의 지도가 처음 열릴 때 요청하는 도로 칸의 범위들 — 지도가 그릴 때와 같은 계산으로 구한다.
   * (받는 범위가 지도가 요청하는 범위보다 좁으면 통신 없는 곳에서 가장자리 도로가 빠진다.
   *  예전에는 일정 범위에 사방 0.2°만 더해 받았는데, 지도는 화면 밖 반 화면까지 요청한다)
   *   main(고속 · 국도): ① 일정 지도(「일정」 · 「지금」 탭)의 첫 화면 — TripMap.firstRange(일정 범위, fitBox)
   *                      ② 지도 화면(레일 「지도」)의 확대 지도 — 도도부현 전체 범위로 먼저 받고(MapView.prefBox) 방문 시정촌 범위로 그린다(zoomBounds)
   *                      화면 모양은 지도마다 휴대폰에서 실제로 갖는 상자로 잰다(TripMap.FIRST_BOXES · MapView.ZOOM_BOXES)
   *   detail(주요지방도): 일정 지도를 TripMap.DETAIL_ZOOM 배 넘게 확대했을 때만 그린다 — 첫 화면 안에서 확대하면 요청하게 되는 칸.
   *                      z 배로 확대하면 화면에 원래의 1/z 만 보이므로 덧받는 반 화면 여유도 첫 화면의 0.5/z 배다. 지도 화면(레일)의 확대분은 받지 않는다
   * 돌려주는 것: { main: [범위…], detail: [범위…], missed } — missed 는 일본 지도 자료가 없어 재지 못한 묶음 수 */
  async function mapRanges(p) {
    const T = p.itinerary || {}, prefs = p.pref_codes || [], main = [], detail = [];
    const ok = b => !!b && b.w < b.e && b.s < b.n;
    if (ok(T.bbox)) { main.push(TripMap.firstRange(T.bbox, TripMap.fitBox)); detail.push(TripMap.firstRange(T.bbox, TripMap.fitBox, 0.5 / TripMap.DETAIL_ZOOM)); }
    if (!prefs.length) return { main, detail, missed: 0 };
    if (!window.JAPAN_PREFS) return { main, detail, missed: 1 };
    await MapView.loadMunis(prefs);   // 방문 시정촌 범위를 재려면 그 경계 자료가 있어야 한다 (어차피 받아 둘 파일이다. 못 받으면 도도부현 전체 범위로 잰다)
    const visited = new Set(p.muni_codes || []);
    [MapView.prefBox(prefs), MapView.zoomBounds(prefs, c => visited.has(c))].forEach(b => { if (ok(b)) main.push(TripMap.firstRange(b, MapView.zoomFit, undefined, MapView.ZOOM_BOXES)); });
    return { main, detail, missed: 0 };
  }

  // 화면 파일 + 지도 자료 주소. 돌려주는 것: { list, missed } — missed 는 주소조차 알아내지 못한 묶음 수(도로 칸 목록 · 일본 지도 자료를 못 받았을 때)
  async function siteUrls(p) {
    const T = p.itinerary || {}, v = window.SiteVersion, C = window.APP_CONFIG;
    // 같은 파일을 두 번 받지 않게 모두 절대 주소로 맞춰 모은다 (script 태그에서 읽은 주소는 절대 주소, 여기서 적는 주소는 상대 주소다)
    const urls = new Set(), add = u => urls.add(new URL(u, location.href).href);
    [location.href.split("#")[0], "./", "./index.html", "manifest.webmanifest", "sw.js", C.supabaseJs, `data/japan.js?v=${v}`].forEach(add);
    document.querySelectorAll("script[src]").forEach(s => { if (!/\/data\/demo-/.test(s.src)) add(s.src); });
    document.querySelectorAll('link[rel="stylesheet"]').forEach(l => add(l.href));
    if ((T.promo || []).some(x => /\.pdf$/i.test(x.file_name || x.file || ""))) [C.pdfJs, C.pdfWorker].forEach(add);
    (p.pref_codes || []).forEach(c => add(`data/munis/${c}.js?v=${v}`));
    [p.code, T.roads].filter(Boolean).forEach(k => add(`data/roads/${k}.js?v=${v}`));
    const r = await mapRanges(p); let missed = r.missed;
    tiles: for (const lvl of ["main", "detail"]) for (const b of r[lvl]) {
      const got = await TripMap.tileUrlsIn(b, [lvl]);
      if (!got) { missed++; break tiles; }   // 도로 칸 목록(index.json)을 못 받았다 — 어느 칸이 있는지 알 수 없다
      got.forEach(add);
    }
    return { list: [...urls], missed };
  }
  // 파일: 홍보물 + 현장 서류 (증빙은 빼고, 고객이면 공개 서류만 — 고객용 자료는 이미 그렇게 걸러져 온다)
  function fileList(p) {
    const T = p.itinerary || {}, cust = Store.isCustomer();
    const docs = (T.docs || []).filter(d => d && d.file && (!cust || d.audience === "all"));
    return [...(T.promo || []).filter(x => x && x.file), ...docs].map(x => x.file);
  }

  const running = {};
  /** 플랜 하나 미리 받기. onProgress(done, total). 돌려주는 것: { bytes, files, total, failed } — failed 는 못 받은 개수 */
  function prefetchPlan(id, onProgress) {
    return running[id] || (running[id] = run(id, onProgress).finally(() => { delete running[id]; }));
  }
  async function run(id, onProgress) {
    if (!navigator.onLine) throw new Error("통신이 안 됩니다");
    const p = await Store.getPlan(id);
    await TripMap.ready();   // 일본 지도 자료(data/japan.js) — 지도 화면의 범위를 재는 데 쓴다. 못 받았으면 siteUrls 가 못 받은 것으로 센다
    const site = await siteUrls(p), urls = site.list, files = Store.mode === "demo" ? [] : fileList(p);
    const total = urls.length + files.length; let done = 0, bytes = 0, fileOk = 0, failed = site.missed;
    const tick = () => { done++; if (onProgress) onProgress(done, total); };
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const cache = window.caches ? await caches.open(CACHE) : null;
    // 한 번에 4개씩. 하나 실패해도 나머지는 계속 받고, 못 받은 개수를 세어 끝에 알린다.
    // 404 는 세지 않는다 — 그 플랜에 없는 자료(이동 경로 파일 등)라 다시 받아도 같다
    const queue = urls.slice();
    const worker = async () => { for (let u; (u = queue.shift());) {
      try {
        const r = await fetch(u, { cache: "no-cache" });
        if (r.ok) { const b = await r.clone().blob(); bytes += b.size; if (cache) await cache.put(u, r); }
        else if (r.status !== 404) failed++;
      } catch (e) { failed++; }
      tick();
    } };
    await Promise.all([worker(), worker(), worker(), worker()]);
    for (const f of files) {
      let got = false;
      try {
        let blob = await Store.cachedFile(f);
        if (!blob) { const u = await Store.fileUrl(f); const r = u && await fetch(u); if (r && r.ok) { blob = await r.blob(); await Store.storeFile(f, blob); } }
        if (blob) { bytes += blob.size; fileOk++; got = true; }
      } catch (e) { /* 아래에서 센다 */ }
      if (!got) failed++;
      tick();
    }
    const ok = Store.snapPlan(p, { at: Date.now(), bytes, files: fileOk, failed, end: p.end_date });
    if (!ok) throw new Error("기기 저장 공간이 부족합니다");
    return { bytes, files: fileOk, total, failed };
  }

  // 귀국 7일 뒤 지우기
  async function cleanup() {
    const plans = Store.snap().plans || {};
    for (const [id, x] of Object.entries(plans)) if (x.end && dateMs(x.end) + 7 * DAY < today()) { Store.dropSnapPlan(id); await Store.dropFiles(id + "/"); }
  }
  // 와이파이면 출발 7일 전 ~ 귀국일 플랜을 하루 한 번
  async function auto() {
    await cleanup().catch(() => {});
    if (!onWifi() || !Store.mode || Store.offline) return;
    let list = [];
    try { list = await Store.listPlans(); } catch (e) { return; }
    const t = today();
    for (const p of list) {
      if (!(dateMs(p.start_date) - 7 * DAY <= t && t <= dateMs(p.end_date))) continue;
      const st = status(p.id); if (st && Date.now() - st.at < DAY) continue;
      try { await prefetchPlan(p.id); } catch (e) { /* 다음 플랜 */ }
    }
  }

  return { prefetchPlan, status, auto };
})();
