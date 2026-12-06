/**
 * @file js/itinerary.js
 * @description 일정 목록 그리기 (고객 전체 일정 · TC 전체 일정이 함께 씀).
 *   Itin.day(d, { now, audience }) → 그날의 타임라인 HTML. now: { d, min } 이면 지난 일정 · 지금 일정을 표시한다.
 *   audience "customer" 는 수속 · 예비 같은 운영용 줄을 숨기고, 추정 시간 표시를 '예정'으로만 적는다.
 */
window.Itin = (function () {
  const { esc, icon, toMin, dayColor, KIND } = Shell;

  function dayHead(d) {
    const c = dayColor(d), info = TRIP.days[d - 1];
    const hotel = info.hotel ? TRIP.places[info.hotel] : null;
    return `<div class="day-head"><span class="day-dot" style="background:${c.fill};color:${c.ink}">${d}</span>
      <div><b>${d}일차 · ${TRIP.dateLabels[d - 1]}</b><div class="muted" style="font-size:13px">${esc(info.summary)}</div></div></div>`;
  }

  function mealsLine(d) {
    const info = TRIP.days[d - 1];
    const hotel = info.hotel ? TRIP.places[info.hotel] : null;
    return `<div class="muted" style="font-size:13px;margin:6px 0 0 4px;display:flex;flex-wrap:wrap;gap:4px 14px">
      <span>${icon("utensils", "ic-14")} 조 ${esc(info.meals[0])} · 중 ${esc(info.meals[1])} · 석 ${esc(info.meals[2])}</span>
      <span>${icon("bed", "ic-14")} ${hotel ? esc(Shell.placeName(hotel)) : "귀국"}</span></div>`;
  }

  function day(d, o) {
    o = o || {};
    const cust = o.audience === "customer";
    const its = TRIP.items.filter(it => it.d === d && !(cust && it.kind === "task"));
    const rows = its.map(it => {
      const k = KIND[it.kind];
      let cls = "kind-" + it.kind;
      if (o.now && o.now.d === d) {
        if (toMin(it.e) <= o.now.min) cls += " past";
        else if (toMin(it.s) <= o.now.min) cls += " now";
      } else if (o.now && o.now.d > d) cls += " past";
      const extra = [];
      if (it.kind === "move" && it.km) extra.push(`약 ${it.km}km · ${Shell.dur(it.min)}${it.via ? " · " + Shell.placeName(TRIP.places[it.via]) + " 경유" : ""}`);
      const pl = it.place ? TRIP.places[it.place] : null;
      // 들르는 곳의 상호 (기본 일본어 — 설정 「상호 표기」)
      if (pl && it.kind !== "move" && !pl.offmap) { const n = Shell.placeName(pl); if (n && n !== it.title) extra.push(n); }
      if (pl && pl.tbd && !cust) extra.push(pl.tbd);
      if (it.note) extra.push(it.note);
      // TC: 장소마다 구글맵 (이동은 길 안내)
      let link = "";
      if (o.links) {
        const tgt = it.kind === "move" ? TRIP.places[it.to] : pl;
        if (tgt && !tgt.offmap) link = `<a class="tl-link" target="_blank" rel="noopener" href="${it.kind === "move" ? Shell.dirLink(tgt) : Shell.mapsLink(tgt)}" title="구글맵">${icon(it.kind === "move" ? "navigation" : "map-pin", "ic-14")}${it.kind === "move" ? "길안내" : "지도"}</a>`;
      }
      return `<li class="${cls}" data-item="${TRIP.items.indexOf(it)}">
        <span class="time ${it.kind === "move" || it.kind === "flight" ? "span" : ""}"><span class="ts">${it.s}</span><span class="sep">–</span><span class="te">${it.e}</span></span>
        <span class="pip" style="border-color:${dayColor(d).mid}"></span>
        <span class="what"><span class="t${Shell.ck(it.title)}">${icon(k[0], "ic-14")} ${esc(it.title)}</span>

          ${extra.length ? `<div class="n${Shell.ck(extra.join(" · "))}">${extra.map(esc).join(" · ")}</div>` : ""}</span>${link}</li>`;
    }).join("");
    return `<section data-day="${d}">${dayHead(d)}<ul class="tl">${rows}</ul>${mealsLine(d)}</section>`;
  }

  return { day, dayHead };
})();
