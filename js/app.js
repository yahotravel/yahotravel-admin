/**
 * @file js/app.js
 * @description 주소(#/...)로 화면을 고르는 라우터와 로그인.
 *   #/plans                       플랜 목록 (레일 1)
 *   #/plans/<id>/<tab>/<sub>/...  플랜 상세 — tab: admin(관리자) · tc · customer(고객)
 *   #/calendar                    달력 (레일 2)
 *   #/map[/<id>]                  지도 (레일 3)
 *   볼 수 있는 탭: admin · staff → 관리자 · TC · 고객 / tc → TC · 고객 / 고객 → share.html 만
 */
window.App = (function () {
  const { esc, icon } = Shell;
  const TABS = { admin: "관리자", tc: "TC", customer: "고객" };
  const GOOGLE_G = '<svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true" style="background:#fff;border-radius:50%;padding:1px"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/><path fill="#FBBC05" d="M10.6 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.1 1.4-4.9 2.3-8.2 2.3-6.2 0-11.5-4.2-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';
  const ROLE_LABEL = { admin: "관리자", staff: "내부직원", tc: "인솔자 (TC)" };
  let planCache = {}, dispose = null, seq = 0;

  function tabsFor(role) { return ["admin", "staff"].includes(role) ? ["admin", "tc", "customer"] : role === "tc" ? ["tc", "customer"] : []; }

  function railFoot() {
    const s = Store.state();
    if (!s.mode) return `<a class="rail-btn" href="#/login" title="로그인" aria-label="로그인">${icon("log-in")}</a>`;
    return `<div class="who" title="${esc(s.name || "")} · ${ROLE_LABEL[s.role] || ""}">${esc((s.name || "").slice(0, 6))}<br>${s.mode === "demo" ? "데모" : esc(s.role || "")}</div>
      <button class="rail-btn" data-app="logout" title="${s.mode === "demo" ? "데모 끝내기" : "로그아웃"}" aria-label="로그아웃">${icon("log-out")}</button>`;
  }
  function settingsExtra() {
    if (Store.mode !== "demo") return "";
    const r = Store.role();
    return `<div class="row"><span>데모 역할</span><span class="seg">${[["admin", "관리자"], ["tc", "TC"]].map(([v, l]) => `<button data-role="${v}" class="${r === v ? "on" : ""}">${l}</button>`).join("")}</span></div>`;
  }

  async function start() {
    Shell.mount({ rail: [{ id: "plans", icon: "list", label: "플랜" }, { id: "calendar", icon: "calendar", label: "달력" }, { id: "map", icon: "map", label: "지도" }],
      railFoot, settingsExtra,
      onSettings: pop => pop.querySelectorAll("[data-role]").forEach(b => b.onclick = () => { Store.setDemoRole(b.dataset.role); pop.classList.remove("open"); Shell.refreshRailFoot(); route(); }) });
    document.addEventListener("click", async e => {
      const b = e.target.closest("[data-app]"); if (!b) return;
      if (b.dataset.app === "logout") { await Store.signOut(); planCache = {}; Shell.refreshRailFoot(); location.hash = "#/login"; }
    });
    Shell.view().innerHTML = `<div class="muted">불러오는 중…</div>`;
    await Store.init();
    Shell.refreshRailFoot();
    window.addEventListener("hashchange", route);
    route();
  }

  function refresh() { planCache = {}; route(); }

  async function route() {
    const my = ++seq;
    if (dispose) { try { dispose(); } catch (e) { /* 무시 */ } dispose = null; }
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    const el = Shell.view();
    el.onclick = null;
    document.querySelector(".content").scrollTop = 0;
    const s = Store.state();
    if (!s.mode || parts[0] === "login") return login(el);
    if (s.mode === "live" && !s.isStaffUser) return noStaff(el, s);
    if (s.mode === "live" && !tabsFor(s.role).length) return noStaff(el, s);
    const top = parts[0] || "plans";
    Shell.setRail(top);
    Shell.setTabs([]);
    try {
      if (top === "plans" && parts[1]) return await plan(el, parts.slice(1), my);
      if (top === "plans") { Shell.setTitle("플랜"); return await Overview.plans(el, {}); }
      if (top === "calendar") { Shell.setTitle("달력"); return await Overview.calendar(el, {}); }
      if (top === "map") { Shell.setTitle("지도"); return await Overview.japan(el, { planId: parts[1] }); }
      location.hash = "#/plans";
    } catch (e) {
      el.innerHTML = `<div class="note-box warn">화면을 열지 못했습니다: ${esc(e.message || e)}</div>`;
    }
  }

  async function plan(el, [id, tab, sub, ...rest], my) {
    if (!planCache[id]) planCache[id] = await Store.getPlan(id);
    if (my !== seq) return;
    const p = planCache[id];
    window.TRIP = Object.assign({}, p.itinerary, { _prefs: p.pref_codes, _code: p.code, title: p.title });
    const allowed = tabsFor(Store.role());
    if (!allowed.includes(tab)) { location.replace(`#/plans/${id}/${allowed[0]}`); return; }
    Shell.setTitle(p.title);
    Shell.setTabs(allowed.map(t => ({ id: t, label: TABS[t] })), tab, t => { location.hash = `#/plans/${id}/${t}`; });
    const list = await Store.listPlans();
    Shell.setPanel("플랜", `<a class="nav-item" href="#/plans">${icon("chevron-left", "ic-14")} 플랜 목록</a>
      <div class="panel-sec">이 플랜</div>
      <div style="padding:0 10px;font-size:13px;line-height:1.7">${Shell.fmtDate(p.start_date, true)} ~ ${Shell.fmtDate(p.end_date, true)}<br>${p.pax}명${p.group_name ? " · " + esc(p.group_name) : ""}<br>
        <a href="#/map/${p.id}">${icon("map", "ic-14")} 지도에서 보기</a></div>` + Overview.panelList(list, id));
    if (tab === "admin") return AdminView.render(el, p, sub, rest);
    if (tab === "tc") { dispose = await TcView.render(el, p, sub); return; }
    if (tab === "customer") {
      const shareUrl = new URL("share.html#" + p.share_token, location.href).href;
      el.innerHTML = `<div class="preview-bar">${icon("user", "ic-14")} 고객에게 보이는 화면입니다 (로그인 없이 공유 링크로 열림).
          ${Store.isOffice() ? (p.share_enabled ? `<button class="btn sm" id="cp">${icon("copy", "ic-14")} 공유 주소 복사</button>` : `<span class="badge p5">공유 꺼짐</span> <a href="#/plans/${id}/admin/summary">관리자 › 요약에서 켜기</a>`) : ""}</div><div id="cust"></div>`;
      CustomerView.render(el.querySelector("#cust"), p);
      const cp = el.querySelector("#cp"); if (cp) cp.onclick = () => Shell.copyText(shareUrl, "고객 공유 주소를 복사했습니다");
    }
  }

  function login(el) {
    Shell.setRail(""); Shell.setTabs([]); Shell.setTitle("로그인");
    Shell.setPanel("야호트래블", `<div style="padding:8px 10px;font-size:13px" class="muted">직원 · 인솔자 전용입니다. 고객은 받은 공유 링크로 보시면 됩니다.</div>`);
    el.innerHTML = `<div class="login"><h1>야호트래블 플랜</h1><p class="sub">관리자 · 내부직원 · 인솔자(TC) 로그인</p>
      <div class="card" style="margin-bottom:12px"><button class="btn primary" id="google" style="width:100%;justify-content:center;padding:10px">${GOOGLE_G} Google 계정으로 로그인</button>
        <div class="muted" id="gmsg" style="font-size:13px;margin-top:6px">회사에 등록된 직원 · 인솔자 구글 계정으로 들어옵니다.</div></div>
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
    Shell.setTitle("권한 없음");
    el.innerHTML = `<div class="login"><div class="card"><h3>직원으로 등록되지 않은 계정입니다</h3>
      <p class="muted" style="font-size:14px">${esc(s.email || "")} 계정은 로그인됐지만 직원 목록(staff_profiles)에 없거나 비활성입니다. 관리자에게 등록을 요청하세요.</p>
      <button class="btn" data-app="logout">로그아웃</button></div></div>`;
  }

  return { start, refresh, route };
})();
App.start();
