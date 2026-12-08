/**
 * @file js/app.js
 * @description 주소(#/...)로 화면을 고르는 라우터와 로그인.
 *   #/login                       로그인
 *   #/plans                       플랜 목록 (레일 1)
 *   #/plans/<id>/<tab>/<sub>/...  플랜 상세 — tab: admin(관리자) · now(지금) · people(고객정보) · schedule(일정) · customer(고객) · promo(홍보) · sos(긴급)
 *   #/calendar[/<id>]             달력 (레일 2) — id 를 주면 그 플랜을 강조
 *   #/map[/<id>]                  지도 (레일 3) · #/map/g/<연 또는 연-월> 은 그 기간 플랜을 한꺼번에
 *   #/events[/<YYYY-MM>]          행사 (레일 4)
 *   #/settings                    설정 페이지 (레일 아래 톱니) — 「돌아가기」는 들어오기 전 화면으로
 *   볼 수 있는 플랜: 관리자 · 내부직원 = 전체 / TC = 배정된 플랜 / 고객 = 본인이 참가한 플랜 (DB 권한이 판단)
 *   볼 수 있는 탭:   관리자 · 내부직원 = 전부 / TC = 관리자 빼고 전부 / 고객 = 지금 · 고객 · 홍보 · 긴급 (tabsFor)
 *   화면이 치우기 함수를 돌려주면 keep() 이 맡았다가 다음 화면으로 갈 때 부른다(타이머 · 리스너 · 임시 주소 정리).
 *   화면마다 그릴 상자(el)를 새로 만들어 넘긴다(Shell.freshView) — 화면은 기다린 뒤 el.isConnected 로 아직 자기 차례인지 확인한다.
 *   플랜 자료는 전역에 두지 않고 화면 함수에 plan 을 넘긴다(일정은 plan.itinerary).
 */
window.App = (function () {
  const { esc, icon } = Shell;
  const TABS = { admin: "관리자", now: "지금", people: "고객정보", schedule: "일정", customer: "고객", promo: "홍보", sos: "긴급" };
  const GOOGLE_G = '<svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true" style="background:#fff;border-radius:50%;padding:1px"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/><path fill="#FBBC05" d="M10.6 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.1 1.4-4.9 2.3-8.2 2.3-6.2 0-11.5-4.2-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';
  const ROLE_LABEL = { admin: "관리자", staff: "내부직원", tc: "인솔자 (TC)", customer: "고객" };
  let planCache = new Map(), dispose = null, seq = 0, backHash = "#/plans";   // planCache: 주소의 id → 플랜 (Map — 주소에 무엇이 와도 그 이름으로만 찾는다) · backHash: 설정 페이지의 「돌아가기」 = 들어오기 전 화면

  function tabsFor(role) {
    if (["admin", "staff"].includes(role)) return ["admin", "now", "people", "schedule", "customer", "promo", "sos"];
    if (role === "tc") return ["now", "people", "schedule", "customer", "promo", "sos"];
    if (role === "customer") return ["now", "customer", "promo", "sos"];
    return [];
  }
  const OLD_TC = { now: "now", schedule: "schedule", people: "people", sos: "sos" };   // 예전 주소 #/plans/<id>/tc/<sub>

  function railFoot() {
    const s = Store.state();
    if (!s.mode) return `<a class="rail-btn" href="#/login" title="로그인" aria-label="로그인">${icon("log-in")}</a>`;
    const roleName = Shell.pick(ROLE_LABEL, s.role, "");   // 표에 있는 역할 이름만 — 모르는 역할은 저장된 글자를 그대로(이스케이프해서)
    return `<div class="who" title="${esc(s.name || "")} · ${roleName}">${esc((s.name || "").slice(0, 6))}<br>${s.mode === "demo" ? "데모" : esc(roleName || s.role || "")}</div>
      <button class="rail-btn" data-app="logout" title="${s.mode === "demo" ? "데모 끝내기" : "로그아웃"}" aria-label="로그아웃">${icon("log-out")}</button>`;
  }
  function settingsExtra() {
    if (Store.mode !== "demo") return "";
    const r = Store.role();
    return `<div class="row"><span>데모 역할</span><span class="seg">${[["admin", "관리자"], ["tc", "TC"], ["customer", "고객"]].map(([v, l]) => `<button data-role="${v}" class="${r === v ? "on" : ""}">${l}</button>`).join("")}</span></div>`;
  }

  async function start() {
    Shell.mount({ rail: [{ id: "plans", icon: "list", label: "플랜" }, { id: "calendar", icon: "calendar", label: "달력" }, { id: "map", icon: "map", label: "지도" }, { id: "events", icon: "flag", label: "행사" }],
      railFoot, settingsExtra, settingsPage: true,
      onSettings: pop => pop.querySelectorAll("[data-role]").forEach(b => b.onclick = () => { Store.setDemoRole(b.dataset.role); pop.classList.remove("open"); Shell.refreshRailFoot(); route(); }) });
    document.addEventListener("click", async e => {
      const b = e.target.closest("[data-app]"); if (!b) return;
      // 고정해 둔 페이지도 지운다 — 같은 기기로 다음 사람이 들어왔을 때 앞사람이 보던 플랜 주소로 열리지 않게
      if (b.dataset.app === "logout") { await Store.signOut(); Shell.clearHome(); planCache.clear(); Shell.refreshRailFoot(); location.hash = "#/login"; }
    });
    Shell.view().innerHTML = `<div class="muted">불러오는 중…</div>`;
    await Store.init();
    Shell.refreshRailFoot();
    // 페이지 고정: 기본 주소(#/plans · 빈 주소)로 열면 고정해 둔 화면으로. 공유 링크처럼 주소를 콕 집어 열면 그대로
    const home = Shell.pinnedHome();
    if (home && ["", "#", "#/", "#/plans"].includes(location.hash) && home !== location.hash) history.replaceState(null, "", home);
    if (Store.offline) Shell.toast("통신이 안 됩니다 — 미리 받은 자료로 엽니다");
    window.addEventListener("hashchange", route);
    route();
    setTimeout(() => Offline.auto().catch(() => {}), 5000);   // 와이파이면 다가오는 플랜 미리 받기 · 지난 플랜 지우기
  }

  function refresh() { planCache.clear(); route(); }

  async function route() {
    const my = ++seq;
    if (dispose) { try { dispose(); } catch (e) { /* 무시 */ } dispose = null; }
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    const el = Shell.freshView();   // 화면마다 새 상자 — 앞 화면이 걸어 둔 것은 옛 상자와 함께 사라진다
    document.querySelector(".content").scrollTop = 0;
    const s = Store.state();
    if (!s.mode || parts[0] === "login") return login(el);
    if (s.mode === "live" && !tabsFor(s.role).length) return noStaff(el, s);
    const top = parts[0] || "plans";
    Shell.setRail(top);
    Shell.setTabs([]);
    Shell.setHeaderExtra(null); Shell.setMapFix(false); Shell.setPrefetch(null);   // 화면마다 새로 (일정 탭이 재생 막대 · 지도 고정을 다시 건다)
    if (top !== "settings") backHash = location.hash || "#/plans";
    try {
      if (top === "plans" && parts[1]) return await plan(el, parts.slice(1), my);
      if (top === "settings") { Shell.setTitle("설정"); Shell.setPanel("설정", ""); return Shell.settingsPage(el, backHash); }
      if (top === "plans") { Shell.setTitle("플랜"); return await Overview.plans(el, {}); }
      if (top === "calendar") { Shell.setTitle("달력"); return await CalendarView.render(el, { planId: parts[1] }); }
      if (top === "map") { Shell.setTitle("지도"); return await MapView.render(el, { planId: parts[1], group: parts[1] === "g" ? parts[2] : null }); }
      if (top === "events") { Shell.setTitle("행사"); return keep(await EventsView.render(el, { ym: parts[1] }), my); }   // dispose: 머리줄 아래 보드 치우기
      location.hash = "#/plans";
    } catch (e) {
      if (my !== seq) return;   // 이미 떠난 화면의 오류 — 지금 화면을 덮지 않는다
      el.innerHTML = `<div class="note-box warn">화면을 열지 못했습니다: ${esc(e.message || e)}</div>`;
    }
  }
  // 화면이 돌려준 정리 함수를 맡는다. 기다리는 사이 다른 화면으로 넘어갔으면(my !== seq) 맡지 않고 바로 치운다
  function keep(d, my) {
    if (my === seq) dispose = d;
    else if (d) { try { d(); } catch (e) { /* 무시 */ } }
  }

  async function plan(el, [id, tab, sub, ...rest], my) {
    if (tab === "tc") { location.replace(`#/plans/${id}/${OLD_TC[sub] || "now"}`); return; }
    // 지도가 있는 탭(일정 · 지금)은 일본 지도 자료(data/japan.js)를 플랜 자료와 같이 받기 시작한다 — 차례로 기다리지 않게
    if (tab === "schedule" || tab === "now") TripMap.ready();
    if (!planCache.has(id)) planCache.set(id, await Store.getPlan(id));
    if (my !== seq) return;
    const p = planCache.get(id);
    const allowed = tabsFor(Store.role());
    // 플랜에 들어오면 기본은 일정 탭 (일정 탭이 없는 고객은 지금 탭)
    if (!allowed.includes(tab)) { location.replace(`#/plans/${id}/${allowed.includes("schedule") ? "schedule" : "now"}`); return; }
    Shell.setTitle(p.title);
    Shell.setPrefetch({ run: cb => Offline.prefetchPlan(id, cb), status: () => Offline.status(id) });   // 설정 창 「미리 받기」
    Shell.setTabs(allowed.map(t => ({ id: t, label: TABS[t], cls: t === "sos" ? "sos" : "" })), tab, t => { location.hash = `#/plans/${id}/${t}`; });
    const list = await Store.listPlans();
    if (my !== seq) return;   // 목록을 기다리는 사이 다른 화면으로 넘어갔다 — 늦게 온 이 화면이 지금 화면을 덮지 않게
    // 왼쪽 목록에서 지금 보는 플랜은 테두리로 강조 (따로 「이 플랜」 칸은 두지 않는다)
    Shell.setPanel("플랜", `<a class="nav-item" href="#/plans">${icon("chevron-left", "ic-14")} 플랜 목록</a>` + Overview.panelList(list, id));
    const onItem = document.querySelector(".nav-item.cur"); if (onItem) onItem.scrollIntoView({ block: "nearest" });
    if (tab === "admin") return AdminView.render(el, p, sub, rest);
    if (tab === "promo") return keep(PromoView.render(el, p), my);   // dispose: 그리던 PDF 멈추기 · 임시 주소 풀기
    if (tab === "customer" && Store.isCustomer()) { el.innerHTML = `<div id="proofs"></div><div id="cust"></div>`; custWithProofs(el, p); return; }
    if (tab !== "customer") return keep(await TcView.render(el, p, tab), my);
    {
      const shareUrl = new URL("share.html#" + p.share_token, location.href).href;
      el.innerHTML = `<div class="preview-bar">${icon("user", "ic-14")} 고객에게 보이는 화면입니다 (참가 고객 로그인 · 공유 링크).
          ${Store.isOffice() ? (p.share_enabled ? `<button class="btn sm" id="cp">${icon("copy", "ic-14")} 공유 주소 복사</button>` : `<span class="badge p5">공유 꺼짐</span> <a href="#/plans/${p.id}/admin/summary">관리자 › 요약에서 켜기</a>`) : ""}</div><div id="proofs"></div><div id="cust"></div>`;
      custWithProofs(el, p);
      const cp = el.querySelector("#cp"); if (cp) cp.onclick = () => Shell.copyText(shareUrl, "고객 공유 주소를 복사했습니다");
    }
  }

  // 고객 탭: 증빙 서류(세금계산서 등 내려받기) → 안내문 / 상품 소개
  function custWithProofs(el, p) {
    el.querySelector("#proofs").innerHTML = PromoView.proofsHtml(p); PromoView.wireProofs(el, p);
    CustomerView.render(el.querySelector("#cust"), p);
  }

  function login(el) {
    Shell.setRail(""); Shell.setTabs([]); Shell.setTitle("로그인");
    Shell.setPanel("야호트래블", `<div style="padding:8px 10px;font-size:13px" class="muted">직원 · 인솔자 · 참가 고객이 로그인합니다. 고객은 신청할 때 알려 주신 이메일의 구글 계정으로 들어오면 본인 여행만 보입니다.</div>`);
    el.innerHTML = `<div class="login"><h1>야호트래블 플랜</h1><p class="sub">직원 · 인솔자(TC) · 참가 고객 로그인</p>
      <div class="card" style="margin-bottom:12px"><button class="btn primary" id="google" style="width:100%;justify-content:center;padding:10px">${GOOGLE_G} Google 계정으로 로그인</button>
        <div class="muted" id="gmsg" style="font-size:13px;margin-top:6px">직원 · 인솔자는 회사에 등록된 계정, 고객은 신청 때 알려 주신 이메일의 구글 계정으로 들어옵니다.</div></div>
      <form class="card" id="lf">
        <label class="muted" style="font-size:13px">이메일<input class="inp" type="email" name="email" autocomplete="username" required></label>
        <label class="muted" style="font-size:13px">비밀번호<input class="inp" type="password" name="password" autocomplete="current-password" required></label>
        <button class="btn primary" style="justify-content:center;padding:10px">로그인</button>
        <div class="muted" id="lmsg" style="font-size:13px"></div></form>
      ${(window.DEMO_PLANS || []).length ? `<div class="card" style="margin-top:12px"><b>데모로 둘러보기</b><p class="muted" style="font-size:13px;margin:4px 0 10px">로그인 없이 0112 북해도 자료로 화면을 봅니다. 참가자는 가짜 이름이고, 고친 내용은 이 브라우저에만 남습니다.</p>
        <button class="btn" id="demo">데모 시작</button></div>` : ""}</div>`;
    const gerr = Store.takeOAuthError();
    if (gerr) el.querySelector("#gmsg").textContent = "구글 로그인 실패: " + gerr;
    el.querySelector("#google").onclick = async () => {
      el.querySelector("#gmsg").textContent = "구글로 이동 중…";
      try { await Store.signInGoogle(); } catch (err) { el.querySelector("#gmsg").textContent = "구글 로그인을 시작하지 못했습니다: " + err.message; }
    };
    el.querySelector("#lf").onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      el.querySelector("#lmsg").textContent = "확인 중…";
      try { await Store.signIn(f.email, f.password); Shell.refreshRailFoot(); location.hash = "#/plans"; route(); }
      catch (err) { el.querySelector("#lmsg").textContent = /Invalid login/i.test(err.message) ? "이메일 또는 비밀번호가 맞지 않습니다" : "로그인 실패: " + err.message; }
    };
    const dm = el.querySelector("#demo"); if (dm) dm.onclick = () => { Store.startDemo(); Shell.refreshRailFoot(); location.hash = "#/plans"; route(); };
  }

  function noStaff(el, s) {
    // 참가 여행을 조회하다 실패한 것(통신 등)은 「여행이 없다」와 다르다 — 다시 시도하게 한다
    if (s.lookupFailed) {
      Shell.setTitle("확인하지 못함");
      el.innerHTML = `<div class="login"><div class="card"><h3>참가하신 여행을 확인하지 못했습니다</h3>
        <p class="muted" style="font-size:14px">${esc(s.email || "")} 계정으로 로그인됐지만, 참가 여행을 조회하다 오류가 났습니다. 통신 상태를 확인한 뒤 다시 시도해 주세요.<br>
          계속 안 되면 야호트래블(${esc(window.APP_CONFIG.tel)})로 알려 주세요.</p>
        <div class="row-actions"><button class="btn primary" onclick="location.reload()">다시 시도</button><button class="btn" data-app="logout">로그아웃</button></div></div></div>`;
      return;
    }
    Shell.setTitle("권한 없음");
    el.innerHTML = `<div class="login"><div class="card"><h3>연결된 여행이 없는 계정입니다</h3>
      <p class="muted" style="font-size:14px">${esc(s.email || "")} 계정은 로그인됐지만 직원으로 등록돼 있지 않고, 이 이메일로 참가 신청된 여행도 없습니다.<br>
        고객이시면 신청할 때 알려 주신 이메일 계정으로 다시 로그인하시거나 야호트래블(${esc(window.APP_CONFIG.tel)})에 이메일 등록을 요청하세요.</p>
      <button class="btn" data-app="logout">로그아웃</button></div></div>`;
  }

  return { start, refresh };
})();
App.start();
