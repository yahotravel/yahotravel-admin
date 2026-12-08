/**
 * @file sw.js
 * @description 설치(PWA)용 서비스 워커. 이 사이트의 화면 파일만 "네트워크 우선, 안 되면 저장본"으로 돌려준다.
 *   전국 도로 칸(data/roads/tiles)만 "저장본 우선" — 판 번호가 주소에 있어 내용이 바뀌지 않는다.
 *   Supabase(로그인 · DB) 등 다른 주소 요청과 데모 자료는 건드리지 않는다 — 고객 · 원가 자료는 캐시에 남기지 않는다.
 *   예외: 화면이 쓰는 공개 라이브러리(Supabase SDK · pdf.js · Leaflet — jsdelivr · unpkg)는 통신 없이도 열리도록 같은 방식으로 저장.
 *   미리 받기(js/offline.js)도 화면 파일 · 지도 자료를 이 캐시(yaho-plan-v1)에 넣는다. 홍보물 · 현장 서류 파일은 따로 yaho-files-v1 에 있다
 *     — 그쪽은 건드리지 않는다(로그아웃 · 귀국 7일 뒤 화면 쪽이 지움).
 *   통신이 안 되면 판 번호(?v=)가 달라도 같은 파일의 저장본을 쓴다 — 사이트를 고쳐 올린 뒤 오프라인이어도 열리게.
 *   옛 판 정리: 어떤 파일의 새 판(?v=)을 저장하면 그 파일의 옛 판을 지운다(save) — 판을 올릴 때마다 기기에 쌓이지 않게.
 *     새 판을 받지 못한 파일의 옛 판은 그대로 둔다 — 위의 오프라인 대비가 그것을 쓴다. 판 번호가 없는 주소는 같은 자리에 덮어쓰므로 쌓이지 않는다.
 *     이 정리가 생기기 전에 쌓인 것은 워커를 새로 설치할 때 한 번 쓸어낸다(sweep).
 */
const CACHE = "yaho-plan-v1", KEEP = [CACHE, "yaho-files-v1"];
const LIBS = /^https:\/\/(cdn\.jsdelivr\.net|unpkg\.com)\//;
const ver = url => new URL(url).searchParams.get("v");                       // 판 번호. 없으면 null
const fileOf = url => { const u = new URL(url); return u.origin + u.pathname; };   // 판 번호를 뺀 파일 주소

// 응답을 저장한다. 그 주소가 처음 저장되는 새 판이면 같은 파일의 다른 판을 지운다.
// 저장이 끝난 뒤에만 지우므로 어떤 파일이든 저장본 하나는 남는다. 이미 있던 주소면 찾아보지 않는다 — 평소에는 지울 것이 없다
function save(cc, req, res) {
  const v = ver(req.url);
  if (v === null) return cc.put(req, res);
  return cc.match(req).then(had => cc.put(req, res).then(() => had ? null
    : cc.keys(fileOf(req.url), { ignoreSearch: true, ignoreVary: true })
      .then(ks => Promise.all(ks.filter(k => ver(k.url) !== null && ver(k.url) !== v).map(k => cc.delete(k))))));
}
// 한 번 쓸기 — 파일마다 가장 늦게 저장한 판 하나만 남긴다 (keys() 는 저장한 순서로 나온다)
function sweep() {
  return caches.open(CACHE).then(cc => cc.keys().then(ks => {
    const last = new Map();
    ks.forEach(k => { if (ver(k.url) !== null) last.set(fileOf(k.url), k.url); });
    return Promise.all(ks.filter(k => ver(k.url) !== null && last.get(fileOf(k.url)) !== k.url).map(k => cc.delete(k)));
  }));
}

// 쓸기는 설치 단계에서 한다 — 여기서는 화면의 요청이 기다리지 않는다(활성화 단계에서 하면 끝날 때까지 요청이 멈춘다). 실패해도 설치는 계속
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(sweep().catch(() => {})); });
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => !KEEP.includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || (u.origin !== location.origin && !LIBS.test(u.href)) || /\/data\/demo-/.test(u.pathname)) return;
  // 저장(과 옛 판 지우기)이 끝날 때까지 워커가 꺼지지 않게 붙잡아 둔다. 저장에 실패해도(공간 부족 등) 응답은 그대로 돌려준다
  const keep = p => e.waitUntil(p.catch(() => {}));
  // 전국 도로 칸(data/roads/tiles)은 주소에 판 번호(?v=)가 붙어 내용이 바뀌지 않으므로 "저장본 우선" — 한 번 받으면 통신 없이 그린다
  if (/\/data\/roads\/tiles\//.test(u.pathname)) {
    e.respondWith(caches.open(CACHE).then(cc => cc.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) keep(save(cc, e.request, r.clone())); return r; })
      .catch(() => cc.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())))));
    return;
  }
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok || r.type === "opaque") { const c = r.clone(); keep(caches.open(CACHE).then(cc => save(cc, e.request, c))); }
    return r;
  }).catch(() => caches.match(e.request).then(r => r || caches.match(e.request, { ignoreSearch: true }))
    .then(r => r || (e.request.mode === "navigate" ? caches.match("./index.html", { ignoreSearch: true }) : undefined))
    .then(r => r || Response.error())));
});
