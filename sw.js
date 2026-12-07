/**
 * @file sw.js
 * @description 설치(PWA)용 서비스 워커. 이 사이트의 화면 파일만 "네트워크 우선, 안 되면 저장본"으로 돌려준다.
 *   전국 도로 칸(data/roads/tiles)만 "저장본 우선" — 판 번호가 주소에 있어 내용이 바뀌지 않는다.
 *   Supabase(로그인 · DB) 등 다른 주소 요청과 데모 자료는 건드리지 않는다 — 고객 · 원가 자료는 캐시에 남기지 않는다.
 */
const CACHE = "yaho-plan-v1";
self.addEventListener("install", e => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || /\/data\/demo-/.test(u.pathname)) return;
  // 전국 도로 칸(data/roads/tiles)은 주소에 판 번호(?v=)가 붙어 내용이 바뀌지 않으므로 "저장본 우선" — 한 번 받으면 통신 없이 그린다
  if (/\/data\/roads\/tiles\//.test(u.pathname)) {
    e.respondWith(caches.open(CACHE).then(cc => cc.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) cc.put(e.request, r.clone()); return r; }))));
    return;
  }
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then(cc => cc.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request).then(r => r || caches.match("./index.html"))));
});
