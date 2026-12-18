/**
 * @file js/store.js
 * @description 자료 창구. 두 가지 방식이 같은 함수로 동작한다.
 *   - live: Supabase 로그인 후 실제 DB (권한은 DB의 RLS가 판단 — 관리자 admin/staff, TC 는 배정된 플랜만)
 *   - demo: 로그인 없이 data/demo-*.js 자료로 화면을 본다. 고친 내용은 이 브라우저(localStorage)에만 남는다.
 *   화면 코드는 Store.* 만 부르고 어느 방식인지 신경 쓰지 않는다.
 */
window.Store = (function () {
  const CFG = window.APP_CONFIG;
  const MODE_KEY = "yaho_admin_mode_v1";        // sessionStorage: "demo" 이면 데모
  const DEMO_KEY = "yaho_admin_demo_v1";        // localStorage: 데모에서 고친 내용
  const DEMO_ROLE_KEY = "yaho_admin_demo_role_v1";
  let sb = null, user = null, profile = null, mode = null, myPlans = null, offline = false;
  let myPlansErr = null;   // 참가 여행을 조회하다 난 오류(통신 등) — 「참가한 여행이 없다」와 구분해 알리려고 남긴다 (state().lookupFailed)

  /* ---------- 미리 받은 자료 (js/offline.js가 채운다) ----------
   * localStorage yaho_admin_offline_v1 = { who: 로그인한 사람(역할 · 이름), plans: { <id>: { plan, at, bytes, files, end } } }
   * 통신이 안 되면 로그인 · 플랜 목록 · 플랜 자료를 여기서 꺼낸다. 고객 명단 · 원가는 넣지 않는다.
   * 파일(홍보 PDF · 현장 서류)은 Cache Storage "yaho-files-v1"에 경로별로. 로그아웃하면 둘 다 지운다 */
  const OFF_KEY = "yaho_admin_offline_v1", FILES_CACHE = "yaho-files-v1";
  const fileKey = path => new URL("offline-file/" + encodeURIComponent(path), location.href).href;
  function snap() { try { return JSON.parse(localStorage.getItem(OFF_KEY) || "{}"); } catch (e) { return {}; } }
  function saveSnap(o) { try { localStorage.setItem(OFF_KEY, JSON.stringify(o)); return true; } catch (e) { return false; } }
  function snapPlan(p, meta) {
    const o = snap(); o.plans = o.plans || {};
    if (mode === "live" && !offline) o.who = { role: role(), name: state().name, email: user ? user.email : null, staff: !!profile };   // 데모는 오프라인 로그인 대상이 아니다
    o.plans[p.id] = Object.assign({}, o.plans[p.id], meta, { plan: p });
    return saveSnap(o);
  }
  function dropSnapPlan(id) { const o = snap(); if (o.plans) delete o.plans[id]; saveSnap(o); }
  /* 기기 사본 지우기 (Plans Common GUI 「설치와 기기 사본」) — 로그아웃 단추(signOut)와, 다른 계정이 로그인했을 때.
     마지막 계정은 LAST_UID_KEY 에 둔다. 세션이 저절로 끊긴 것만으로는 지우지 않는다(다시 로그인하면 그대로 쓴다) */
  const LAST_UID_KEY = "yaho_admin_last_uid";
  async function forgetOtherAccount(uid) {
    let last = null; try { last = localStorage.getItem(LAST_UID_KEY); } catch (e) { /* 기억 못 함 */ }
    if (last && last !== uid) await clearOffline();
    try { localStorage.setItem(LAST_UID_KEY, uid); } catch (e) { /* 무시 */ }
  }
  async function clearOffline() {
    localStorage.removeItem(OFF_KEY);
    if (window.caches) await caches.delete(FILES_CACHE).catch(() => {});
  }
  const snapRows = () => Object.values(snap().plans || {}).map(x => x.plan);
  const isNetErr = e => !navigator.onLine || e instanceof TypeError || /fetch|network|sdk|Failed/i.test(e && e.message || "");
  // 통신 없이 시작: 마지막으로 미리 받을 때 로그인했던 사람으로 연다 (DB 고치기는 안 된다)
  function enterOffline() {
    const w = snap().who; if (!w) return false;
    offline = true; mode = "live";
    user = { email: w.email };
    profile = w.staff ? { is_active: true, role: w.role, display_name: w.name } : null;
    myPlans = w.staff ? null : snapRows();
    return true;
  }

  /* ---------- Supabase 불러오기 ---------- */
  function loadSdk() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    // 못 받으면 "sdk" 오류로 알린다 — isNetErr 가 이 글자를 보고 「통신 안 됨」으로 알아본다
    return Shell.loadScript(CFG.supabaseJs).catch(() => { throw new Error("sdk"); });
  }
  async function client() {
    if (sb) return sb;
    await loadSdk();
    sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" } });
    return sb;
  }
  function check({ data, error }) { if (error) throw error; return data; }

  /* ---------- 데모 자료 ---------- */
  let demo = null;
  function demoDb() {
    if (demo) return demo;
    const base = JSON.parse(JSON.stringify(window.DEMO_PLANS || []));
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(DEMO_KEY) || "{}"); } catch (e) { /* 처음 */ }
    demo = base.map(b => saved[b.plan.id] ? Object.assign(b, saved[b.plan.id]) : b);
    return demo;
  }
  function demoSave() {
    const out = {};
    demo.forEach(d => { out[d.plan.id] = d; });
    try { localStorage.setItem(DEMO_KEY, JSON.stringify(out)); } catch (e) { /* 저장 공간 부족이어도 화면은 동작 */ }
  }
  const demoOf = id => demoDb().find(d => d.plan.id === id);
  const uid = () => "demo-" + Math.random().toString(36).slice(2, 10);

  /* ---------- 시작 · 로그인 ---------- */
  let oauthError = null;
  async function init() {
    // 구글 로그인에서 돌아오면 주소에 ?code=… (또는 ?error=…)가 붙어 온다. SDK가 세션으로 바꾼 뒤 주소에서 지운다.
    const q = new URLSearchParams(location.search);
    const fromOAuth = q.has("code") || q.has("error");
    if (q.has("error")) oauthError = q.get("error_description") || q.get("error");
    if (fromOAuth) sessionStorage.removeItem(MODE_KEY);
    if (sessionStorage.getItem(MODE_KEY) === "demo") { mode = "demo"; return state(); }
    if (!navigator.onLine && enterOffline()) return state();
    try {
      const c = await client();
      const { data } = await c.auth.getSession();
      if (data.session) { user = data.session.user; await forgetOtherAccount(user.id); await loadProfile(); mode = "live"; }
    } catch (e) {
      if (fromOAuth) oauthError = oauthError || e.message;
      else if (isNetErr(e) && enterOffline()) return state();   // 통신 안 됨 + 미리 받은 자료 있음 → 그것으로
      /* 그 밖에는 로그인 화면에서 데모 선택 가능 */
    }
    if (fromOAuth) history.replaceState(null, "", location.pathname + location.hash);
    return state();
  }
  // 구글 계정으로 로그인 — 구글 화면으로 갔다가 이 주소로 돌아온다 (Supabase › Auth › URL 허용 목록에 이 주소가 있어야 함)
  async function signInGoogle() {
    const c = await client();
    sessionStorage.removeItem(MODE_KEY);
    check(await c.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: "select_account" } } }));
  }
  const takeOAuthError = () => { const e = oauthError; oauthError = null; return e; };
  async function loadProfile() {
    const c = await client();
    const rows = check(await c.from("staff_profiles").select("id, display_name, role, is_active").eq("id", user.id));
    profile = rows[0] || null;
    myPlans = null; myPlansErr = null;
    // 직원이 아니면: 참가 고객인지 (plan_members.email = 인증된 로그인 이메일) — 참가한 플랜만 고객용 범위로 받는다
    if (!profile || !profile.is_active) {
      try { myPlans = check(await c.rpc("get_my_plans")) || []; } catch (e) { myPlans = []; myPlansErr = e; }
    }
  }
  async function signOut() {
    if (mode === "live") { try { await (await client()).auth.signOut(); } catch (e) { /* 이미 끊김 */ } }
    user = null; profile = null; mode = null; myPlans = null; myPlansErr = null; offline = false; sessionStorage.removeItem(MODE_KEY);
    await clearOffline();   // 이 기기에 받아 둔 일정 · 파일도 지운다
  }
  function startDemo() { sessionStorage.setItem(MODE_KEY, "demo"); mode = "demo"; return state(); }
  function setDemoRole(r) { localStorage.setItem(DEMO_ROLE_KEY, r); }
  function role() {
    if (mode === "demo") return localStorage.getItem(DEMO_ROLE_KEY) || "admin";
    if (profile && profile.is_active) return profile.role;
    return myPlans && myPlans.length ? "customer" : null;
  }
  function state() {
    return { mode, role: role(), name: mode === "demo" ? "데모" : profile ? profile.display_name : user ? user.email : null, email: user ? user.email : null, isStaffUser: !!profile, isCustomer: role() === "customer",
      lookupFailed: !!myPlansErr };   // 참가 여행 조회 실패 — 화면은 「여행 없음」 대신 「확인하지 못했습니다 · 다시 시도」를 보여 준다
  }
  const isOffice = () => ["admin", "staff"].includes(role());
  const isCustomer = () => role() === "customer";

  /* 고객에게 주는 범위 (DB 함수 get_my_plans · get_shared_plan 과 같은 규칙) — 데모에서 고객 역할로 볼 때 쓴다 */
  const CUST_KEYS = ["dates", "dateLabels", "dayPalette", "places", "areas", "bbox", "roads", "days", "flights", "meeting", "insurance", "appeal", "handout", "proofs", "promo"];
  function customerize(p) {
    const T = p.itinerary || {}, out = {};
    CUST_KEYS.forEach(k => { if (T[k] !== undefined) out[k] = T[k]; });
    out.items = (T.items || []).filter(it => it.kind !== "task");
    out.contacts = (T.contacts || []).filter(c => !c.tc);
    out.docs = (T.docs || []).filter(d => d.audience === "all");
    return Object.assign({}, p, { itinerary: out });
  }

  /* ---------- 플랜 ---------- */
  const LIST_COLS = "id, code, title, group_name, start_date, end_date, pax, status, color, pref_codes, muni_codes";
  const SUMMARY_COLS = ", leader_name, area_label, theme";   // 20261210000000_plan_summary_fields.sql
  let hasSummaryCols = true;
  async function listPlans() {
    let rows;
    if (mode === "demo") rows = demoDb().map(d => d.plan);
    else if (isCustomer()) rows = myPlans;
    else if (offline) rows = snapRows();
    else {
      const c = await client();
      let r = hasSummaryCols ? await c.from("plans").select(LIST_COLS + SUMMARY_COLS) : null;
      // 요약 칸 마이그레이션 전이면(열 없음 42703) 예전 칸만 읽는다
      if (!r || (r.error && r.error.code === "42703")) { hasSummaryCols = false; r = await c.from("plans").select(LIST_COLS); }
      try { rows = check(r); } catch (e) { if (!isNetErr(e) || !snapRows().length) throw e; rows = snapRows(); }
    }
    Shell.setPlanOrder(rows);   // 대표색은 출발일 순서로 정해진다
    return rows.slice().sort((a, b) => b.start_date.localeCompare(a.start_date));
  }
  async function getPlan(id) {
    if (mode === "demo") { const d = demoOf(id); if (!d) throw new Error("not found"); return isCustomer() ? customerize(d.plan) : d.plan; }
    if (isCustomer()) { const p = myPlans.find(x => x.id === id); if (!p) throw new Error("not found"); return p; }
    const saved = () => { const x = (snap().plans || {})[id]; return x && x.plan; };
    if (offline) { const p = saved(); if (!p) throw new Error("미리 받지 않은 플랜입니다 (통신 없음)"); return p; }
    let rows;
    try { rows = check(await (await client()).from("plans").select("*").eq("id", id)); }
    catch (e) { const p = isNetErr(e) && saved(); if (p) return p; throw e; }
    if (!rows[0]) throw new Error("not found");
    return rows[0];
  }
  // readAt: 화면이 읽었던 updated_at. 주면 그 뒤로 아무도 고치지 않았을 때만 저장한다 —
  //   일정(itinerary)처럼 통째로 덮어쓰는 칸이 그 사이 남이 고친 내용을 지우지 않게 한다.
  // 저장된 줄을 돌려준다(새 updated_at 포함). 부른 쪽은 화면 사본에 그대로 덮어써 내용 · 시각을 함께 맞춘다.
  // 고친 줄이 없으면(남이 먼저 고침 · 권한 없음 · 지워짐) 조용히 넘어가지 않고 오류를 낸다
  // patch.itin_note: 이번 일정 저장의 근거(선택) — DB 트리거가 일정 변경 이력으로 옮기고 비운다(일정 추적이 있는 DB만, itinTracked)
  async function savePlan(id, patch, readAt) {
    if (mode === "demo") { const { itin_note, ...rest } = patch; Object.assign(demoOf(id).plan, rest); demoSave(); return demoOf(id).plan; }
    const c = await client();
    let q = c.from("plans").update(patch).eq("id", id);
    if (readAt) q = q.eq("updated_at", readAt);
    const row = check(await q.select("*"))[0];
    if (row) return row;
    const cur = readAt ? check(await c.from("plans").select("updated_at").eq("id", id))[0] : null;
    if (cur && cur.updated_at !== readAt) throw new Error("그 사이 다른 곳에서 이 플랜을 고쳤습니다 — 저장하지 않았습니다. 새로 고친 뒤(F5) 다시 해 주세요");
    throw new Error("저장하지 못했습니다 — 권한이 없거나 지워진 플랜입니다");
  }
  async function createPlan(row) {
    if (mode === "demo") { const id = uid(); demoDb().push({ plan: { id, share_token: uid(), share_enabled: false, ...row }, finance: { fx: 9, price_per_person: 0, items: [] }, members: [], secrets: {}, payments: [], documents: [] }); demoSave(); return demoOf(id).plan; }
    const c = await client();
    const p = check(await c.from("plans").insert(row).select("*"))[0];
    check(await c.from("plan_finance").insert({ plan_id: p.id }));
    return p;
  }
  // 새 주소로 바꾼 플랜 줄을 돌려준다 — 주소를 바꾸면 updated_at 도 바뀌므로, 화면 사본이 내용 · 시각 모두 최신이 되게 통째로 다시 읽는다
  //   (시각만 맞추면 그 사이 남이 고친 일정을 모른 채 savePlan 의 충돌 검사를 지나가 버린다)
  async function rotateShare(id) {
    if (mode === "demo") { demoOf(id).plan.share_token = uid(); demoSave(); return demoOf(id).plan; }
    const c = await client();
    check(await c.rpc("rotate_plan_share_token", { p_plan: id }));
    const row = check(await c.from("plans").select("*").eq("id", id))[0];
    if (!row) throw new Error("not found");
    return row;
  }

  /* ---------- 비용 ---------- */
  async function getFinance(id) {
    if (mode === "demo") return demoOf(id).finance;
    const rows = check(await (await client()).from("plan_finance").select("*").eq("plan_id", id));
    return rows[0] || { plan_id: id, fx: 9, price_per_person: 0, items: [] };
  }
  // 비용은 한 줄(plan_finance)을 통째로 덮어쓴다. f.updated_at(화면이 읽었을 때의 시각)이 있으면 그 뒤로 아무도 고치지 않았을 때만 저장한다 —
  //   두 사람이 같은 플랜의 비용을 열어 두고 차례로 저장해도, 먼저 저장한 내용이 조용히 지워지지 않는다 (savePlan 과 같은 방식).
  // 저장된 줄을 돌려준다(새 updated_at 포함). 부른 쪽은 화면 사본에 덮어써 다음 저장의 기준 시각을 맞춘다.
  const FIN_CLASH = "그 사이 다른 곳에서 이 플랜의 비용을 고쳤습니다 — 저장하지 않았습니다. 새로 고친 뒤(F5) 다시 해 주세요";
  async function saveFinance(id, f) {
    if (mode === "demo") { demoOf(id).finance = f; demoSave(); return f; }
    const c = await client();
    const row = Object.assign({ fx: f.fx, price_per_person: f.price_per_person, items: f.items }, f.tiers ? { tiers: f.tiers } : {});
    if (!f.updated_at) {
      // 비용 줄이 아직 없던 플랜 — 새로 넣는다. 그 사이 남이 먼저 넣었으면(같은 플랜 줄이 이미 있음 23505) 덮어쓰지 않는다
      const r = await c.from("plan_finance").insert(Object.assign({ plan_id: id }, row)).select("*");
      if (r.error && r.error.code === "23505") throw new Error(FIN_CLASH);
      const made = check(r)[0];
      if (!made) throw new Error("저장하지 못했습니다 — 저장한 비용을 돌려받지 못했습니다");
      return made;
    }
    const saved = check(await c.from("plan_finance").update(row).eq("plan_id", id).eq("updated_at", f.updated_at).select("*"))[0];
    if (saved) return saved;
    const cur = check(await c.from("plan_finance").select("updated_at").eq("plan_id", id))[0];
    if (cur && cur.updated_at !== f.updated_at) throw new Error(FIN_CLASH);
    throw new Error("저장하지 못했습니다 — 권한이 없거나 지워진 플랜입니다");
  }

  /* ---------- 앱 설정 (사무실 전용) ----------
   * 모든 플랜에 같이 쓰는 값 — DB app_settings (key · value). 관리자 · 직원만 읽고, 관리자만 고친다(DB 정책).
   * 이 저장소와 배포 사이트는 공개라, 바깥에 보이면 안 되는 값(판매가 규칙의 이윤율 · 최소 수익)은 코드가 아니라 여기에 둔다.
   * getSetting: 값(없으면 null). 표가 아직 없는 DB(마이그레이션 전)면 hasSettings 가 false 가 되고 null 을 돌려준다.
   * 데모는 DB 가 없고 남에게 보여 주는 화면이므로 값을 읽지도 저장하지도 않는다 */
  let hasSettings = true;
  async function getSetting(key) {
    if (mode === "demo") return null;
    const r = await (await client()).from("app_settings").select("value").eq("key", key);
    if (r.error && ["PGRST205", "42P01"].includes(r.error.code)) { hasSettings = false; return null; }   // 표 없음 (PostgREST · Postgres)
    const row = check(r)[0];
    hasSettings = true;
    return row ? row.value : null;
  }
  async function saveSetting(key, value) {
    if (mode === "demo") throw new Error("데모에서는 설정을 저장할 수 없습니다 — 로그인 후 사용하세요");
    const r = await (await client()).from("app_settings").upsert({ key, value }, { onConflict: "key" }).select("value");
    if (r.error && r.error.code === "42501") throw new Error("저장하지 못했습니다 — 이 설정은 관리자만 고칠 수 있습니다");
    const saved = check(r)[0];
    if (!saved) throw new Error("저장하지 못했습니다 — 저장한 값을 돌려받지 못했습니다");
    return saved.value;
  }

  /* ---------- 고객 명단 ---------- */
  const MEMBER_COLS = ["seq", "email", "name_ko", "name_en", "gender", "birth_date", "phone", "emergency_contact", "room_label", "diet_note", "note", "is_leader"];
  async function members(id) {
    if (mode === "demo") return demoOf(id).members.slice().sort((a, b) => a.seq - b.seq);
    return check(await (await client()).from("plan_members").select("*").eq("plan_id", id).order("seq"));
  }
  async function saveMember(planId, m) {
    const row = {}; MEMBER_COLS.forEach(k => { row[k] = m[k] === "" || m[k] === undefined ? null : m[k]; });
    if (row.email) row.email = String(row.email).trim().toLowerCase() || null;
    row.is_leader = !!row.is_leader;   // DB 는 not null
    if (mode === "demo") {
      const list = demoOf(planId).members;
      let out;
      if (m.id) out = Object.assign(list.find(x => x.id === m.id), row); else { out = { id: uid(), ...row }; list.push(out); }
      demoSave(); return out;
    }
    const c = await client();
    if (m.id) {
      // 고친 줄이 없으면(권한 없음 · 이미 지워짐) 조용히 넘어가지 않는다 — 부른 쪽은 돌려받은 줄의 id 를 쓴다
      const out = check(await c.from("plan_members").update(row).eq("id", m.id).select("*"))[0];
      if (!out) throw new Error("저장하지 못했습니다 — 권한이 없거나 지워진 고객입니다");
      return out;
    }
    const made = check(await c.from("plan_members").insert({ plan_id: planId, ...row }).select("*"))[0];
    if (!made) throw new Error("저장하지 못했습니다 — 추가한 고객을 돌려받지 못했습니다");
    return made;
  }
  async function deleteMember(planId, mid) {
    if (mode === "demo") { const d = demoOf(planId); d.members = d.members.filter(x => x.id !== mid); delete d.secrets[mid]; demoSave(); return; }
    check(await (await client()).from("plan_members").delete().eq("id", mid));
  }
  async function secrets(planId, memberIds) {
    if (mode === "demo") return demoOf(planId).secrets;
    if (!memberIds.length) return {};
    const rows = check(await (await client()).from("plan_member_secrets").select("*").in("member_id", memberIds));
    return Object.fromEntries(rows.map(r => [r.member_id, r]));
  }
  async function saveSecret(planId, mid, s) {
    const row = { passport_no: s.passport_no || null, passport_expiry: s.passport_expiry || null };
    if (mode === "demo") { demoOf(planId).secrets[mid] = row; demoSave(); return; }
    check(await (await client()).from("plan_member_secrets").upsert({ member_id: mid, ...row }));
  }

  /* ---------- 입금 · 서류 ---------- */
  async function payments(id) {
    if (mode === "demo") return demoOf(id).payments.slice().sort((a, b) => a.paid_on.localeCompare(b.paid_on));
    return check(await (await client()).from("plan_payments").select("*").eq("plan_id", id).order("paid_on"));
  }
  async function savePayment(planId, p) {
    const row = { member_id: p.member_id || null, payer: p.payer, amount: +p.amount, paid_on: p.paid_on, method: p.method || "계좌이체", receipt_no: p.receipt_no || null, note: p.note || null };
    if (mode === "demo") { const l = demoOf(planId).payments; if (p.id) Object.assign(l.find(x => x.id === p.id), row); else l.push({ id: uid(), ...row }); demoSave(); return; }
    const c = await client();
    if (p.id) return check(await c.from("plan_payments").update(row).eq("id", p.id));
    return check(await c.from("plan_payments").insert({ plan_id: planId, ...row }));
  }
  async function deletePayment(planId, pid) {
    if (mode === "demo") { const d = demoOf(planId); d.payments = d.payments.filter(x => x.id !== pid); demoSave(); return; }
    check(await (await client()).from("plan_payments").delete().eq("id", pid));
  }
  async function documents(id) {
    if (mode === "demo") return demoOf(id).documents.slice().sort((a, b) => b.issued_on.localeCompare(a.issued_on));
    return check(await (await client()).from("plan_documents").select("*").eq("plan_id", id).order("issued_on", { ascending: false }));
  }
  async function addDocument(planId, d) {
    const row = { kind: d.kind, doc_no: d.doc_no, issued_on: d.issued_on, title: d.title || null, payload: d.payload || {}, file_path: d.file_path || null };
    if (mode === "demo") { demoOf(planId).documents.push({ id: uid(), ...row }); demoSave(); return row; }
    return check(await (await client()).from("plan_documents").insert({ plan_id: planId, ...row }).select("*"))[0];
  }

  /* ---------- 증빙 파일 ---------- */
  // folder: 없으면 관리자 전용 증빙, "field/all" · "field/tc" 는 현장 서류 (고객 · TC 가 읽음)
  async function uploadFile(planId, file, folder) {
    if (mode === "demo") throw new Error("데모에서는 파일을 올릴 수 없습니다 — 로그인 후 사용하세요");
    const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-80);
    const path = `${planId}/${folder ? folder + "/" : ""}${Date.now()}_${safe}`;
    check(await (await client()).storage.from("plan-files").upload(path, file, { upsert: false }));
    return path;
  }
  // 저장소(plan-files)의 파일을 지운다 — 목록에서 뺀 서류 · 홍보물 · 증빙, 바꿔 올려 쓸모없어진 옛 파일, 저장에 실패해 어디에도 걸리지 않은 방금 올린 파일.
  //   되돌릴 수 없으므로 부르는 쪽은 그 파일이 더 이상 어디에도 걸려 있지 않다는 것(DB 저장이 끝남 · 저장이 실패함)을 안 뒤에만 부른다.
  //   이 기기에 미리 받아 둔 사본(yaho-files-v1)도 같이 지운다. 실제로 지운 개수를 돌려준다 — 권한이 없으면 오류 없이 0 이 온다.
  //   데모는 저장소가 없으므로 모두 지운 것으로 친다
  async function removeFiles(paths) {
    paths = [...new Set((paths || []).filter(p => typeof p === "string" && p))];
    if (!paths.length || mode === "demo") return paths.length;
    const gone = check(await (await client()).storage.from("plan-files").remove(paths)) || [];
    if (window.caches) await caches.open(FILES_CACHE).then(c => Promise.all(paths.map(p => c.delete(fileKey(p))))).catch(() => {});
    return gone.length;
  }
  // 미리 받은 파일이 있으면 그것(통신 없이), 없으면 5분짜리 주소.
  // 미리 받은 파일로 만든 주소(blob:)도 5분 뒤 거둔다 — 그냥 두면 창을 닫을 때까지 파일이 메모리에 잡혀 있다
  const FILE_URL_MS = 300000;
  async function cachedFile(path) {
    if (!window.caches) return null;
    const r = await caches.open(FILES_CACHE).then(c => c.match(fileKey(path))).catch(() => null);
    return r ? r.blob() : null;
  }
  async function storeFile(path, blob) { const c = await caches.open(FILES_CACHE); await c.put(fileKey(path), new Response(blob, { headers: { "Content-Type": blob.type || "application/octet-stream" } })); }
  async function dropFiles(prefix) {
    if (!window.caches) return;
    const c = await caches.open(FILES_CACHE), ks = await c.keys(), pre = fileKey(prefix);
    await Promise.all(ks.filter(k => k.url.startsWith(pre)).map(k => c.delete(k)));
  }
  async function fileUrl(path) {
    const hit = await cachedFile(path);
    if (hit) { const u = URL.createObjectURL(hit); setTimeout(() => URL.revokeObjectURL(u), FILE_URL_MS); return u; }
    if (mode === "demo") return null;
    return check(await (await client()).storage.from("plan-files").createSignedUrl(path, FILE_URL_MS / 1000)).signedUrl;
  }

  /* ---------- TC 배정 ---------- */
  async function staffList() {
    if (mode === "demo") return [{ id: "demo-tc", display_name: "데모 TC", role: "tc", is_active: true }];
    return check(await (await client()).from("staff_profiles").select("id, display_name, role, is_active").order("display_name"));
  }
  async function assignments(planId) {
    if (mode === "demo") return demoOf(planId).assign || [];
    return check(await (await client()).from("plan_assignments").select("staff_id").eq("plan_id", planId)).map(r => r.staff_id);
  }
  async function setAssignment(planId, staffId, on) {
    if (mode === "demo") { const d = demoOf(planId); d.assign = (d.assign || []).filter(x => x !== staffId); if (on) d.assign.push(staffId); demoSave(); return; }
    const c = await client();
    if (on) check(await c.from("plan_assignments").upsert({ plan_id: planId, staff_id: staffId }));
    else check(await c.from("plan_assignments").delete().eq("plan_id", planId).eq("staff_id", staffId));
  }

  /* ---------- 데모 일정을 DB로 가져오기 (가짜 참가자는 빼고) ---------- */
  async function importDemo(demoId) {
    const d = JSON.parse(JSON.stringify((window.DEMO_PLANS || []).find(x => x.plan.id === demoId)));
    const c = await client();
    const { id, share_token, share_enabled, ...row } = d.plan;
    const exist = check(await c.from("plans").select("id").eq("code", row.code));
    if (exist[0]) throw new Error(`코드 ${row.code} 플랜이 이미 있습니다`);
    // 데모 증빙 서류(가짜 파일)는 빼고, 이 PC 의 홍보물 원본(data/promo/…)은 저장소에 올려서 붙인다
    const T = row.itinerary || {}, promo = T.promo || [];
    delete T.proofs; delete T.promo;
    const p = check(await c.from("plans").insert(row).select("*"))[0];
    if (promo.length) {
      const out = [];
      for (const x of promo) {
        if (x.file) { out.push(x); continue; }
        if (!x.url) continue;
        const blob = await (await fetch(x.url)).blob();
        const file = await uploadFile(p.id, new File([blob], x.url.split("/").pop(), { type: blob.type || "application/pdf" }), "promo");
        const { url, ...rest } = x; out.push(Object.assign(rest, { file }));
      }
      p.itinerary = Object.assign({}, p.itinerary, { promo: out });
      check(await c.from("plans").update({ itinerary: p.itinerary }).eq("id", p.id));
    }
    check(await c.from("plan_finance").insert(Object.assign({ plan_id: p.id, fx: d.finance.fx, price_per_person: d.finance.price_per_person, items: d.finance.items }, d.finance.tiers ? { tiers: d.finance.tiers } : {})));
    return p;
  }

  /* ---------- 일정 판 번호 · 변경 이력 · 직원용 읽기 주소 ----------
   * DB(20261218000000_itinerary_versioning.sql)가 정한다: 일정 항목 번호 · 판 번호(plans.itin_version)는 트리거가 붙이고 올린다.
   * itinTracked(plan): 그 DB 칸이 있는 플랜 줄인지 — 마이그레이션 전 DB · 데모에서는 이력 · 직원 주소 화면을 숨긴다 */
  const itinTracked = plan => mode !== "demo" && !!plan && typeof plan.itin_version === "number";
  // 이력: 새 판부터. 이전 · 이후는 일정 범위 통째라 크다 — 한 번에 limit 줄씩
  async function itinHistory(planId, opts) {
    if (mode === "demo") return [];
    const o = Object.assign({ limit: 20, before: null }, opts);
    let qy = (await client()).from("plan_itin_history").select("id, version, before, after, note, changed_by, changed_name, changed_via, changed_at")
      .eq("plan_id", planId).order("version", { ascending: false }).limit(o.limit);
    if (o.before != null) qy = qy.lt("version", o.before);
    return check(await qy);
  }
  async function staffLinks(planId) {
    if (mode === "demo") return [];
    return check(await (await client()).from("plan_staff_links").select("id, staff_id, token, created_at, revoked_at").eq("plan_id", planId).order("created_at", { ascending: false }));
  }
  // 주소 만들기 — 배정된 활동 중인 직원만(DB 가 확인). 이미 살아 있는 주소가 있으면 그것이 온다
  async function issueStaffLink(planId, staffId) {
    if (mode === "demo") throw new Error("데모에서는 직원용 주소를 만들 수 없습니다 — 로그인 후 사용하세요");
    return check(await (await client()).rpc("issue_staff_link", { p_plan: planId, p_staff: staffId }));
  }
  async function revokeStaffLink(linkId) {
    if (mode === "demo") return false;
    return check(await (await client()).rpc("revoke_staff_link", { p_link: linkId }));
  }
  // 직원용 읽기 주소: GET 한 번으로 JSON 이 오는 주소(로그인 · 머리글 없이). publishable 키는 공개 키라 주소에 넣어도 된다.
  //   &p_since=<가진 판 번호> 를 붙이면 판이 그대로일 때 { version, changed_at, unchanged: true } 만 온다
  const staffFeedUrl = token => `${CFG.supabaseUrl}/rest/v1/rpc/get_staff_plan?p_token=${encodeURIComponent(token)}&apikey=${encodeURIComponent(CFG.supabaseKey)}`;

  /* ---------- 고객 공유 ---------- */
  async function sharedPlan(token) {
    if (/^demo/.test(token) || sessionStorage.getItem(MODE_KEY) === "demo") {
      const d = demoDb().find(x => x.plan.share_token === token) || demoDb()[0];
      return d ? d.plan : null;
    }
    const c = await client();
    return check(await c.rpc("get_shared_plan", { p_token: token }));
  }

  return { get offline() { return offline; }, snap, snapPlan, dropSnapPlan, cachedFile, storeFile, dropFiles,
    init, signInGoogle, takeOAuthError, signOut, startDemo, setDemoRole, role, state, isOffice, isCustomer, get mode() { return mode; },
    get hasSummaryCols() { return mode === "demo" || hasSummaryCols; },
    listPlans, getPlan, savePlan, createPlan, rotateShare, getFinance, saveFinance,
    getSetting, saveSetting, get hasSettings() { return hasSettings; },
    members, saveMember, deleteMember, secrets, saveSecret, payments, savePayment, deletePayment, documents, addDocument,
    uploadFile, removeFiles, fileUrl, staffList, assignments, setAssignment, importDemo, sharedPlan,
    itinTracked, itinHistory, staffLinks, issueStaffLink, revokeStaffLink, staffFeedUrl };
})();
