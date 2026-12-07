/**
 * @file js/offline.js
 * @description 플랜 미리 받기 — 와이파이에서 받아 두면 통신 없이도 일정 · 지도 · 홍보 PDF · 현장 서류를 연다.
 *   받는 것: 화면 파일(이 페이지가 쓰는 js · css · Supabase · pdf.js), 그 플랜 지역의 시정촌 경계 · 이동 경로 · 도로 칸,
 *            플랜 자료(일정 · 장소 — Store가 localStorage에), 홍보물 · 현장 서류 파일(Cache Storage yaho-files-v1).
 *   받지 않는 것: 고객 명단 · 원가 · 증빙 서류(세금계산서 등). 고객이 받으면 고객용 범위(일정 · 공개 서류)만.
 *   자동: 와이파이를 알려 주는 기기(안드로이드 크롬)에서 출발 7일 전 ~ 귀국일 사이 플랜을 하루 한 번 받는다.
 *   지우기: 로그아웃(Store.signOut) · 귀국 7일 뒤(cleanup).
 */
window.Offline = (function () {
  const CACHE = "yaho-plan-v1";                 // sw.js와 같은 이름 — 화면 파일 · 지도 자료
  const DAY = 86400000;
  const today = () => new Date(new Date().toDateString()).getTime();
  const dateMs = s => Date.parse(s + "T00:00:00");
  const PDFJS = ["https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.min.js", "https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js"];

  // 와이파이(또는 유선)인지 — 알 수 없는 기기(아이폰 · 데스크톱 등)는 false
  const onWifi = () => { const c = navigator.connection; return !!c && (c.type === "wifi" || c.type === "ethernet"); };

  // failed: 마지막으로 받을 때 못 받은 개수 (0이면 다 받음)
  function status(id) {
    const x = (Store.snap().plans || {})[id];
    return x && x.at ? { at: x.at, bytes: x.bytes || 0, files: x.files || 0, failed: x.failed || 0 } : null;
  }

  function prefBox(codes) {
    let w = 999, e = -999, s = 999, n = -999;
    (codes || []).forEach(c => (window.JAPAN_PREFS[c]?.rings || []).forEach(r => r.forEach(([x, y]) => { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); })));
    return w < 999 ? { w, e, s, n } : null;
  }

  // 화면 파일 + 지도 자료 주소. 돌려주는 것: { list, missed } — missed 는 주소조차 알아내지 못한 묶음 수(도로 칸 목록을 못 받았을 때 1)
  async function siteUrls(p) {
    const T = p.itinerary || {}, v = window.SiteVersion;
    const urls = new Set([location.href.split("#")[0], "./", "./index.html", "manifest.webmanifest", "sw.js", window.APP_CONFIG.supabaseJs]);
    document.querySelectorAll("script[src]").forEach(s => { if (!/\/data\/demo-/.test(s.src)) urls.add(s.src); });
    document.querySelectorAll('link[rel="stylesheet"]').forEach(l => urls.add(l.href));
    if ((T.promo || []).some(x => /\.pdf$/i.test(x.file_name || x.file || ""))) PDFJS.forEach(u => urls.add(u));
    (p.pref_codes || []).forEach(c => urls.add(`data/munis/${c}.js?v=${v}`));
    [p.code, T.roads].filter(Boolean).forEach(k => urls.add(`data/roads/${k}.js?v=${v}`));
    const bb = T.bbox || prefBox(p.pref_codes);
    const tiles = bb ? await TripMap.tileUrlsIn({ w: bb.w - 0.2, e: bb.e + 0.2, s: bb.s - 0.2, n: bb.n + 0.2 }) : [];
    (tiles || []).forEach(u => urls.add(u));
    return { list: [...urls].map(u => new URL(u, location.href).href), missed: tiles ? 0 : 1 };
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
