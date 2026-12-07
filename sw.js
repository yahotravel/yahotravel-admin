/**
 * @file sw.js
 * @description 설치(PWA)용 서비스 워커. 이 사이트의 화면 파일만 "네트워크 우선, 안 되면 저장본"으로 돌려준다.
 *   전국 도로 칸(data/roads/tiles)만 "저장본 우선" — 판 번호가 주소에 있어 내용이 바뀌지 않는다.
 *   Supabase(로그인 · DB) 등 다른 주소 요청과 데모 자료는 건드리지 않는다 — 고객 · 원가 자료는 캐시에 남기지 않는다.
 *   예외: 화면이 쓰는 공개 라이브러리(Supabase SDK · pdf.js · Leaflet — jsdelivr · unpkg)는 통신 없이도 열리도록 같은 방식으로 저장.
 *   미리 받기(js/offline.js)가 받은 파일은 따로 yaho-files-v1 에 있다 — 지우지 않는다(로그아웃 · 귀국 7일 뒤 화면 쪽이 지움).
 *   통신이 안 되면 판 번호(?v=)가 달라도 같은 파일의 저장본을 쓴다 — 사이트를 고쳐 올린 뒤 오프라인이어도 열리게.
 */
const CACHE = "yaho-plan-v1", KEEP = [CACHE, "yaho-files-v1"];
const LIBS = /^https:\/\/(cdn\.jsdelivr\.net|unpkg\.com)\//;
self.addEventListener("install", e => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => !KEEP.includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || (u.origin !== location.origin && !LIBS.test(u.href)) || /\/data\/demo-/.test(u.pathname)) return;
  // 전국 도로 칸(data/roads/tiles)은 주소에 판 번호(?v=)가 붙어 내용이 바뀌지 않으므로 "저장본 우선" — 한 번 받으면 통신 없이 그린다
  if (/\/data\/roads\/tiles\//.test(u.pathname)) {
    e.respondWith(caches.open(CACHE).then(cc => cc.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) cc.put(e.request, r.clone()); return r; })
      .catch(() => cc.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())))));
    return;
  }
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok || r.type === "opaque") { const c = r.clone(); caches.open(CACHE).then(cc => cc.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request).then(r => r || caches.match(e.request, { ignoreSearch: true }))
    .then(r => r || (e.request.mode === "navigate" ? caches.match("./index.html", { ignoreSearch: true }) : undefined))
    .then(r => r || Response.error())));
});
