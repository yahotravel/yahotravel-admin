/**
 * @file js/config.js
 * @description 한 곳에서 정하는 값: Supabase 연결 정보, 바깥에서 불러오는 라이브러리 주소(판 번호 포함), 회사 대표 전화, 이 PC 데모 자료 코드.
 *   Supabase 키는 publishable(공개) 키만 둔다 — 이 키는 RLS 정책 안에서만 동작하므로 화면에 있어도 된다.
 *   secret(service_role) 키는 절대 여기에 넣지 않는다.
 *   라이브러리 주소를 바꾸면(판 올리기) 여기만 고친다 — 화면(map.js · views/promo.js) · 미리 받기(offline.js)가 모두 이 값을 읽는다.
 */
window.APP_CONFIG = {
  supabaseUrl: "https://ivttimadgczyiofopyzs.supabase.co",
  supabaseKey: "sb_publishable_mQTDWq61RZRVfVoa47l3Lw_EnWC--0E",
  supabaseJs: "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.js",
  // 홍보물 PDF 를 그림으로 그리는 pdf.js (홍보 탭에서 처음 쓸 때만 불러온다)
  pdfJs: "https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.min.js",
  pdfWorker: "https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js",
  // 실제 지도 보기 Leaflet (일정 지도에서 「실제 지도」를 처음 누를 때만 불러온다)
  leafletJs: "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
  leafletCss: "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
  // 화면 안내문에 적는 회사 대표 전화
  tel: "055-736-6068",
  // 이 PC(localhost)에서만 싣는 데모 자료 data/demo-<코드>.js 의 코드 — 배포판에는 파일 자체가 없다(.gitignore)
  demoCodes: ["1116", "1208", "1210", "0112", "0119", "0131", "0212", "0214", "0224", "0412"]
};
