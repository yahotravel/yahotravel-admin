/**
 * @file js/itinerary.js
 * @description 일정 자료(itinerary) 공용 — 일정 목록 그리기와 저장 전 검사.
 *   Itin.day(T, d, { now, links }) → 일정 자료 T 의 d 일차 타임라인 HTML (일정 탭 tc.js 가 쓴다).
 *     now: { d, min } 이면 지난 일정 · 지금 일정을 표시한다. links: 줄마다 구글맵(이동은 길 안내) 단추.
 *     일정 탭은 직원 · TC 만 본다(app.js tabsFor) — 고객용으로 줄을 거르는 일은 여기서 하지 않는다.
 *   Itin.check(T) → 저장하면 화면이 멈출 곳을 적은 글 목록 (비었으면 통과) — 관리자 › 일정 자료가 저장 전에 부른다.
 */
window.Itin = (function () {
  const { esc, icon, toMin, dayColor, KIND, kindOf, kindClass } = Shell;

  function dayHead(T, d) {
    const c = dayColor(d, T.dayPalette), info = T.days[d - 1];
    return `<div class="day-head"><span class="day-dot" style="background:${c.fill};color:${c.ink}">${d}</span>
      <div><b>${d}일차 · ${esc(T.dateLabels[d - 1])}</b><div class="muted" style="font-size:13px">${esc(info.summary)}</div></div></div>`;
  }

  function mealsLine(T, d) {
    const info = T.days[d - 1];
    const hotel = info.hotel ? T.places[info.hotel] : null;
    return `<div class="muted" style="font-size:13px;margin:6px 0 0 4px;display:flex;flex-wrap:wrap;gap:4px 14px">
      <span>${icon("utensils", "ic-14")} 조 ${esc(info.meals[0])} · 중 ${esc(info.meals[1])} · 석 ${esc(info.meals[2])}</span>
      <span>${icon("bed", "ic-14")} ${hotel ? esc(Shell.placeName(hotel)) : "귀국"}</span></div>`;
  }

  function day(T, d, o) {
    o = o || {};
    const its = T.items.filter(it => it.d === d);
    const rows = its.map(it => {
      const k = kindOf(it.kind);
      let cls = kindClass(it.kind);
      if (o.now && o.now.d === d) {
        if (toMin(it.e) <= o.now.min) cls += " past";
        else if (toMin(it.s) <= o.now.min) cls += " now";
      } else if (o.now && o.now.d > d) cls += " past";
      const extra = [];
      // 소요 시간(min)을 안 적은 이동도 있다 — 없으면 거리만
      if (it.kind === "move" && it.km) extra.push(`약 ${it.km}km${typeof it.min === "number" ? " · " + Shell.dur(it.min) : ""}${it.via ? " · " + Shell.placeName(T.places[it.via]) + " 경유" : ""}`);
      const pl = it.place ? T.places[it.place] : null;
      // 들르는 곳의 상호 (기본 일본어 — 설정 「상호 표기」)
      if (pl && it.kind !== "move" && !pl.offmap) { const n = Shell.placeName(pl); if (n && n !== it.title) extra.push(n); }
      if (pl && pl.tbd) extra.push(pl.tbd);
      if (it.note) extra.push(it.note);
      // TC: 장소마다 구글맵 (이동은 길 안내)
      let link = "";
      if (o.links) {
        const tgt = it.kind === "move" ? T.places[it.to] : pl;
        if (tgt && !tgt.offmap) link = `<a class="tl-link" target="_blank" rel="noopener" href="${it.kind === "move" ? Shell.dirLink(tgt) : Shell.mapsLink(tgt)}" title="구글맵">${icon(it.kind === "move" ? "navigation" : "map-pin", "ic-14")}${it.kind === "move" ? "길안내" : "지도"}</a>`;
      }
      return `<li class="${cls}" data-item="${T.items.indexOf(it)}">
        <span class="time ${it.kind === "move" || it.kind === "flight" ? "span" : ""}"><span class="ts">${esc(it.s)}</span><span class="sep">–</span><span class="te">${esc(it.e)}</span></span>
        <span class="pip" style="border-color:${dayColor(d, T.dayPalette).mid}"></span>
        <span class="what"><span class="t${Shell.ck(it.title)}">${icon(k[0], "ic-14")} ${esc(it.title)}</span>

          ${extra.length ? `<div class="n${Shell.ck(extra.join(" · "))}">${extra.map(esc).join(" · ")}</div>` : ""}</span>${link}</li>`;
    }).join("");
    return `<section data-day="${d}">${dayHead(T, d)}<ul class="tl">${rows}</ul>${mealsLine(T, d)}</section>`;
  }

  /* ---------- 저장 전 검사 ----------
   * 일정 자료(JSON)를 저장하기 전에 「이대로면 화면이 멈추는」 모양만 골라낸다.
   * 내용이 맞는지(시각 순서 · 좌표 · 날짜 값)는 보지 않는다 — 막는 것은 화면 코드가 그대로 읽다가 멈추는 모양뿐이다.
   * 그래서 규칙을 더할 때는 그 모양을 읽다 멈추는 화면이 실제로 있는지 먼저 확인한다(괄호 안이 그 화면).
   * 돌려주는 것: 고칠 곳을 적은 글 목록. 비었으면 통과. */
  function check(T) {
    const out = [], isArr = Array.isArray;
    const isObj = v => !!v && typeof v === "object" && !isArr(v), isStr = v => typeof v === "string";
    const nth = (k, i, name) => `${k} ${i + 1}번째${isStr(name) && name ? `(「${name}」)` : ""}`;
    if (!isObj(T)) return ["자료 전체가 { } 로 감싼 묶음이어야 합니다"];
    if (!isArr(T.items)) out.push("items(일정)는 [ ] 배열이어야 합니다");
    if (!isObj(T.places)) out.push("places(장소)는 { } 묶음이어야 합니다");
    if (out.length) return out;
    const PL = T.places, inPL = id => isStr(id) && Object.prototype.hasOwnProperty.call(PL, id) && isObj(PL[id]);
    const list = k => isArr(T[k]) ? T[k] : [];
    const each = (k, f) => list(k).forEach((x, i) => { if (!isObj(x)) out.push(`${nth(k, i)}는 { } 묶음이어야 합니다`); else if (f) f(x, i); });
    const str = (o, keys, where) => keys.forEach(k => { if (o[k] != null && !isStr(o[k])) out.push(`${where}: ${k} 는 따옴표로 감싼 글자여야 합니다`); });

    // 목록은 있으면 배열 (모든 화면이 .map · .filter 로 읽는다)
    ["dates", "dateLabels", "days", "flights", "contacts", "docs", "promo", "proofs", "rooms", "checks", "areas", "mapLabels"]
      .forEach(k => { if (T[k] && !isArr(T[k])) out.push(`${k} 는 [ ] 배열이어야 합니다`); });

    // 장소: 값은 모두 { } (지도 · 길 안내 · 호텔 전화). 이름 · 전화는 글자
    Object.keys(PL).forEach(id => { if (!isObj(PL[id])) out.push(`places 의 "${id}" 는 { } 묶음이어야 합니다`); else str(PL[id], ["name", "ja", "tel"], `places 의 "${id}"`); });

    // 일정 줄 (지금 · 일정 탭, 지도)
    T.items.forEach((it, i) => {
      if (!isObj(it)) { out.push(`${nth("items", i)}는 { } 묶음이어야 합니다`); return; }
      const w = nth("items", i, it.title);
      if (!Object.prototype.hasOwnProperty.call(KIND, it.kind)) out.push(`${w}: kind "${it.kind}" 는 없는 종류입니다 — ${Object.keys(KIND).join(" · ")} 중 하나`);
      if (!isStr(it.s) || !isStr(it.e)) out.push(`${w}: s · e(시작 · 끝 시각)는 "09:30" 같은 글자여야 합니다`);
      str(it, ["title"], w);
      if (it.kind === "move") {
        if (!it.to) out.push(`${w}: 이동(move)에는 to(도착 장소)가 있어야 합니다`);
        ["from", "via", "to"].forEach(k => { if (it[k] && !inPL(it[k])) out.push(`${w}: ${k} "${it[k]}" 가 places 에 없습니다`); });
      }
    });
    // 일정이 있으면 지금 · 일정 탭이 날짜 · 일자 요약 · 지도 범위를 그대로 읽는다
    if (T.items.length) {
      const n = isArr(T.dates) ? T.dates.length : 0;
      if (!n) out.push("일정(items)이 있으면 dates(날짜 배열)에 날짜가 하나 이상 있어야 합니다");
      if (!isArr(T.dateLabels)) out.push("일정(items)이 있으면 dateLabels(날짜 이름 배열)가 있어야 합니다");
      if (!isArr(T.days) || T.days.length < n) out.push(`일정(items)이 있으면 days(일자 요약)가 날짜 수(${n})만큼 있어야 합니다 — 지금 ${isArr(T.days) ? T.days.length : 0}개`);
      if (!isObj(T.bbox)) out.push("일정(items)이 있으면 bbox(지도 범위 { w, e, s, n })가 있어야 합니다");
    }
    // 일자 요약 (고객 안내 · 견적서 · 일정 탭)
    each("days", (d, i) => {
      const w = nth("days", i);
      if (!isArr(d.meals)) out.push(`${w}: meals 는 [조식, 중식, 석식] 배열이어야 합니다`);
      str(d, ["summary"], w);
      if (d.hotel && !inPL(d.hotel)) out.push(`${w}: hotel "${d.hotel}" 가 places 에 없습니다`);
    });
    // 지역 묶음 (지도)
    each("areas", (a, i) => {
      const w = nth("areas", i, a.name);
      if (!isArr(a.places)) { out.push(`${w}: places 는 장소 이름표(id) 배열이어야 합니다`); return; }
      a.places.forEach(id => { if (!inPL(id)) out.push(`${w}: 장소 "${id}" 가 places 에 없습니다`); });
    });
    list("mapLabels").forEach((m, i) => { if (!isArr(m)) out.push(`${nth("mapLabels", i)}는 [위도, 경도, "이름"] 배열이어야 합니다`); });
    // 항공 · 연락처 · 서류 · 홍보물 · 증빙 · 확인 사항 (긴급 탭 · 관리자 화면)
    each("flights"); each("promo"); each("proofs"); each("checks");
    each("contacts", (c, i) => str(c, ["tel", "intl"], nth("contacts", i, c.role)));
    each("docs", (d, i) => str(d, ["title"], nth("docs", i)));
    if (isObj(T.insurance)) str(T.insurance, ["tel", "intl"], "insurance");
    // 호텔 예약번호 (고객정보 탭 · 객실 배정표)
    each("rooms", (h, i) => {
      const w = nth("rooms", i);
      if (!isArr(h.list)) out.push(`${w}: list 는 [ ] 배열이어야 합니다`);
      else h.list.forEach((r, j) => { if (!isObj(r)) out.push(`${w}: list ${j + 1}번째는 { } 묶음이어야 합니다`); });
    });
    // 상품 소개 (고객 안내)
    const A = T.appeal;
    if (isObj(A)) {
      ["highlights", "includes", "excludes", "notices", "pack"].forEach(k => { if (A[k] && !isArr(A[k])) out.push(`appeal 의 ${k} 는 [ ] 배열이어야 합니다`); });
      if (isArr(A.highlights)) A.highlights.forEach((h, i) => { if (!isObj(h)) out.push(`appeal 의 highlights ${i + 1}번째는 { } 묶음이어야 합니다`); });
      if (isArr(A.pack)) A.pack.forEach((x, i) => { if (!isArr(x)) out.push(`appeal 의 pack ${i + 1}번째는 ["준비물", "설명"] 배열이어야 합니다`); });
    }
    // 나눠 준 안내문 (고객 안내)
    const sec = (s, w) => {
      if (!isObj(s)) { out.push(`${w}는 { } 묶음이어야 합니다`); return; }
      if (s.list && !isArr(s.list)) out.push(`${w}: list 는 [ ] 배열이어야 합니다`);
      if (s.table && !(isObj(s.table) && isArr(s.table.head) && isArr(s.table.rows) && s.table.rows.every(isArr))) out.push(`${w}: table 은 { head: [ ], rows: [[ ], …] } 모양이어야 합니다`);
      if (s.cols && !isArr(s.cols)) out.push(`${w}: cols 는 [ ] 배열이어야 합니다`);
      else if (s.cols) s.cols.forEach((c, j) => sec(c, `${w}의 cols ${j + 1}번째`));
    };
    if (isObj(T.handout)) {
      if (T.handout.sections && !isArr(T.handout.sections)) out.push("handout 의 sections 는 [ ] 배열이어야 합니다");
      else (T.handout.sections || []).forEach((s, i) => sec(s, `handout 의 sections ${i + 1}번째`));
    }
    return out;
  }

  return { day, check };
})();
