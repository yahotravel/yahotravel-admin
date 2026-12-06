/**
 * @file js/config.js
 * @description Supabase 연결 정보. publishable(공개) 키만 둔다 — 이 키는 RLS 정책 안에서만 동작하므로 화면에 있어도 된다.
 *   secret(service_role) 키는 절대 여기에 넣지 않는다.
 */
window.APP_CONFIG = {
  supabaseUrl: "https://ivttimadgczyiofopyzs.supabase.co",
  supabaseKey: "sb_publishable_mQTDWq61RZRVfVoa47l3Lw_EnWC--0E",
  supabaseJs: "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.js"
};
