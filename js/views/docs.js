/**
 * @file js/views/docs.js
 * @description 관리자 서류: 화면에서 만들어 바로 인쇄(PDF 저장)한다. 「발행 기록 남기기」를 누르면 번호를 매겨 plan_documents 에 남긴다.
 *   견적서 · 여행계약서(확정서) · 항공 명단 · 보험 명단 · 객실 배정표 · 정산서 · 영수증 · 현지 업체 인보이스 대장
 *   명단 3종은 CSV 로도 내려받는다 (항공사 · 보험사 · 호텔 전달용, Shell.csv).
 *   발행 번호는 <종류 글자><YYMMDD>-<플랜 코드>-<그 종류의 몇 번째>. 같은 번호는 DB 가 받지 않는다(doc_no · receipt_no 고유).
 */
window.Docs = (function () {
  const { esc, icon, won, yen, num, fmtDate, nights } = Shell;
  const CO = {
    name: "야호트래블 (YAHO TRAVEL)", ceo: "진대원", bizNo: "338-18-02626", tourNo: "국내외여행업 제2026-000001호",
    addr: "경상남도 거제시 고현로11길 24, 5층 502호(고현동, 삼덕빌딩)", tel: window.APP_CONFIG.tel, email: "info.yahotravel@gmail.com",
    guarantee: "관광사업 인허가보증보험 3,000만 원 가입"
  };
  const KINDS = [
    ["quote", "file-text", "견적서", "판매가 · 포함/불포함 · 일정 요약"],
    ["contract", "shield", "여행계약서 · 확정서", "여행 조건 · 항공 · 숙박 · 취소 수수료 · 서명"],
    ["roster_air", "plane", "항공 명단", "영문 이름 · 성별 · 생년월일 · 여권 (CSV)"],
    ["roster_ins", "shield", "보험 명단", "이름 · 생년월일 · 성별 · 여행 기간 (CSV)"],
    ["rooming", "bed", "객실 배정표", "호텔별 객실 · 투숙객 (CSV)"],
    ["settlement", "wallet", "정산서", "판매 · 입금 · 원가 · 수익"],
    ["receipt", "check", "영수증", "입금 건별 발행"],
    ["invoice", "briefcase", "현지 업체 인보이스 대장", "업체 · 번호 · 금액 · 결제일 · 증빙"],
    ["kit", "luggage", "TC 전달 서류 목록", "출발 전 TC 에게 넘길 종이 서류 · 받은 사람 서명"]
  ];
  const PREFIX = { quote: "Q", contract: "C", roster_air: "LA", roster_ins: "LI", rooming: "RM", settlement: "S", receipt: "R", invoice: "IV", kit: "TK" };
  const CANCEL = [["여행 개시 30일 전까지", "계약금 전액 환급"], ["여행 개시 29일 ~ 20일 전", "여행요금의 10%"], ["여행 개시 19일 ~ 10일 전", "여행요금의 15%"],
    ["여행 개시 9일 ~ 8일 전", "여행요금의 20%"], ["여행 개시 7일 ~ 1일 전", "여행요금의 30%"], ["여행 당일 통보 또는 연락 없이 불참", "여행요금의 50%"]];
  const today = () => Shell.todayIso();   // 한국 날짜 — 작성일 · 발행일 · 발행 번호에 쓴다
  const coBlock = () => `<div class="co"><b>${CO.name}</b> · 대표 ${CO.ceo}<br>사업자등록번호 ${CO.bizNo} · ${CO.tourNo}<br>${CO.addr}<br>전화 ${CO.tel} · ${CO.email}<br><span class="small">${CO.guarantee}</span></div>`;
  const period = p => `${fmtDate(p.start_date, true)} ~ ${fmtDate(p.end_date, true)} (${nights(p)}박 ${nights(p) + 1}일)`;
  // 숙박하는 날 목록 — 장소 목록에 없는 호텔 이름표(자료 오타)는 건너뛴다
  const hotelsOf = T => (T.days || []).filter(d => d.hotel && (T.places || {})[d.hotel]).map(d => ({ d: d.d, date: (T.dateLabels || [])[d.d - 1], h: T.places[d.hotel] }));

  function download(name, text) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function render(el, plan, rest) {
    const [kind, id] = rest || [];
    const K = KINDS.find(k => k[0] === kind);
    if (!K) { location.hash = `#/plans/${plan.id}/admin/docs`; return; }
    el.innerHTML = `<div class="muted">불러오는 중…</div>`;
    const [fin, mem, pays, issued] = await Promise.all([Store.getFinance(plan.id), Store.members(plan.id), Store.payments(plan.id), Store.documents(plan.id)]);
    const sec = ["roster_air", "roster_ins", "rooming"].includes(kind) ? await Store.secrets(plan.id, mem.map(m => m.id)) : {};
    const T = plan.itinerary, A = T.appeal || {};
    const C = AdminView.calc(plan, fin);
    const pay = kind === "receipt" ? pays.find(p => p.id === id) : null;
    const mine = issued.filter(x => x.kind === kind && (!pay || x.payload.payment_id === pay.id));
    const docNo = (mine[0] && mine[0].doc_no) || (pay && pay.receipt_no) || null;
    let body = "", csvRows = null, csvName = "";

    if (kind === "quote") {
      body = `<h1>견 적 서</h1><div class="meta"><span>견적번호 ${esc(docNo || "(발행 전)")}</span><span>견적일 ${fmtDate(today())} · 유효기간 14일</span></div>
        <p><b>${esc(plan.group_name || "고객")}</b> 귀하 — 아래와 같이 견적합니다.</p>
        <table><tr><th>상품명</th><td colspan="3">${esc(plan.title)}</td></tr><tr><th>여행 기간</th><td colspan="3">${period(plan)}</td></tr>
          ${(fin.tiers || []).length ? fin.tiers.map(t => `<tr><th>인원</th><td>${esc(t.label)} ${esc(t.pax)}명</td><th>1인 요금</th><td class="num">${won(t.price)}</td></tr>`).join("")
            : `<tr><th>인원</th><td>${esc(plan.pax)}명</td><th>1인 요금</th><td class="num">${won(fin.price_per_person)}</td></tr>`}
          <tr><th>합계</th><td colspan="3" class="num total">${won(C.revenue)}</td></tr></table>
        <h2>일정 요약</h2><table>${(T.days || []).map(d => `<tr><th>${esc(d.d)}일차 ${esc((T.dateLabels || [])[d.d - 1] || "")}</th><td>${esc(d.summary)}<div class="small">식사 조 ${esc(d.meals[0])} · 중 ${esc(d.meals[1])} · 석 ${esc(d.meals[2])} · 숙박 ${d.hotel && (T.places || {})[d.hotel] ? esc(T.places[d.hotel].name) : "—"}</div></td></tr>`).join("")}</table>
        <h2>포함 · 불포함</h2><table><tr><th style="width:50%">포함</th><th>불포함</th></tr><tr><td><ul>${(A.includes || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul></td><td><ul>${(A.excludes || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul></td></tr></table>
        <p class="small">항공 요금 · 환율 변동, 인원 변경 시 금액이 달라질 수 있습니다. 계약은 별도 여행계약서로 체결합니다.</p>${coBlock()}`;
    } else if (kind === "contract") {
      const leader = mem.find(m => m.is_leader);
      const paid = pays.reduce((s, p) => s + p.amount, 0);
      body = `<h1>여행계약서 · 확정서</h1><div class="meta"><span>계약번호 ${esc(docNo || "(발행 전)")}</span><span>작성일 ${fmtDate(today())}</span></div>
        <p class="small">이 계약은 공정거래위원회 「국외여행 표준약관」에 따르며, 이 서면에 적지 않은 사항은 표준약관과 회사 환불정책을 따릅니다.</p>
        <table><tr><th>여행자 (대표)</th><td>${esc(plan.group_name || "")}${leader ? " · 대표 " + esc(leader.name_ko) : ""}</td><th>인원</th><td>${esc(plan.pax)}명</td></tr>
          <tr><th>상품명</th><td colspan="3">${esc(plan.title)}</td></tr><tr><th>여행 기간</th><td colspan="3">${period(plan)}</td></tr>
          <tr><th>여행 요금</th><td>${AdminView.priceText(plan, fin)}</td><th>총액</th><td class="num"><b>${won(C.revenue)}</b></td></tr>
          <tr><th>입금 현황</th><td colspan="3">${won(paid)} 입금 · 잔액 ${won(C.revenue - paid)} (잔금은 출발 전까지)</td></tr>
          <tr><th>인솔</th><td colspan="3">야호트래블 인솔자 전 일정 동행</td></tr>
          ${T.vehicle ? `<tr><th>현지 차량</th><td colspan="3">${esc(T.vehicle)}</td></tr>` : ""}</table>
        <h2>항공</h2><table><tr><th>편명</th><th>날짜</th><th>출발</th><th>도착</th></tr>${(T.flights || []).map(f => `<tr><td>${esc(f.no)} ${esc(f.airline || "")}</td><td>${fmtDate(f.date, true)}</td><td>${esc(f.from)} ${esc(f.dep)}</td><td>${esc(f.to)} ${esc(f.arr)}</td></tr>`).join("")}</table>
        <h2>숙박</h2><table>${hotelsOf(T).map(x => `<tr><th>${esc(x.d)}박 ${esc(x.date || "")}</th><td>${esc(x.h.name)} <span class="small">${esc(x.h.ja || "")} · ${esc(x.h.addr || "")}</span></td></tr>`).join("")}</table>
        <h2>포함 · 불포함</h2><table><tr><th style="width:50%">포함</th><th>불포함</th></tr><tr><td><ul>${(A.includes || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul></td><td><ul>${(A.excludes || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul></td></tr></table>
        <h2>여행자 사정에 의한 취소 수수료</h2><table>${CANCEL.map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join("")}</table>
        <p class="small">회사 귀책으로 취소되면 납부액 전액과 위 표와 같은 비율의 배상금을 지급합니다. 천재지변 · 전쟁 · 질병 등 부득이한 사유는 표준약관에 따릅니다. 여행 중 일정은 기상 · 도로 사정으로 바뀔 수 있습니다.</p>
        <div class="sign"><div>여행자 (대표) : ${leader ? esc(leader.name_ko) : ""}　　　　　(서명)</div><div>여행사 : ${CO.name} 대표 ${CO.ceo}　　　(인)</div></div>${coBlock()}`;
    } else if (kind === "roster_air") {
      const head = ["No", "SURNAME", "GIVEN NAME", "SEX", "DATE OF BIRTH", "PASSPORT NO", "EXPIRY", "한글 이름"];
      const rows = mem.map((m, i) => { const [sur, ...given] = (m.name_en || "").split(/\s+/); return [i + 1, sur || "", given.join(" "), m.gender || "", m.birth_date || "", (sec[m.id] || {}).passport_no || "", (sec[m.id] || {}).passport_expiry || "", m.name_ko]; });
      csvRows = [head, ...rows]; csvName = `${plan.code}_항공명단.csv`;
      body = `<h1>항공 명단</h1><div class="meta"><span>${esc(plan.title)}</span><span>${(T.flights || []).map(f => `${esc(f.no)} ${fmtDate(f.date)}`).join(" / ")}</span></div>
        <table><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr>${rows.map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</table>
        <p class="small">여권번호가 들어 있는 문서입니다. 항공사 전달 후 출력물은 파기하세요.</p>${coBlock()}`;
    } else if (kind === "roster_ins") {
      const head = ["No", "이름", "영문", "성별", "생년월일", "여행 시작", "여행 종료", "여행지"];
      const rows = mem.map((m, i) => [i + 1, m.name_ko, m.name_en || "", m.gender === "M" ? "남" : m.gender === "F" ? "여" : "", m.birth_date || "", plan.start_date, plan.end_date, "일본"]);
      csvRows = [head, ...rows]; csvName = `${plan.code}_보험명단.csv`;
      body = `<h1>여행자보험 가입 명단</h1><div class="meta"><span>${esc(plan.title)}</span><span>${period(plan)}</span></div>
        <table><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr>${rows.map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</table>${coBlock()}`;
    } else if (kind === "rooming") {
      const groups = {};
      mem.forEach(m => { const k = m.room_label || "미배정"; (groups[k] = groups[k] || []).push(m); });
      const keys = Object.keys(groups).sort();
      csvRows = [["Room", "Guest (EN)", "Guest (KO)", "Sex"], ...keys.flatMap(k => groups[k].map(m => [k, m.name_en || "", m.name_ko, m.gender || ""]))];
      csvName = `${plan.code}_rooming.csv`;
      body = `<h1>객실 배정표 · ROOMING LIST</h1><div class="meta"><span>${esc(plan.title)}</span><span>${esc(plan.pax)}명 · ${keys.length}실</span></div>
        ${hotelsOf(T).map(x => { const rs = (T.rooms || []).find(r => r.hotel === Object.keys(T.places).find(id => T.places[id] === x.h)); return `<h2>${esc(x.d)}박 ${esc(x.date || "")} · ${esc(x.h.name)} <span class="small">${esc(x.h.ja || "")}</span></h2>
          <table><tr><th>객실</th><th>투숙객</th><th>인원</th>${rs ? "<th>예약번호 (참고)</th>" : ""}</tr>${keys.map((k, i) => `<tr><td>${esc(k)}</td><td>${groups[k].map(m => `${esc(m.name_en || "")} (${esc(m.name_ko)})`).join("<br>")}</td><td>${groups[k].length}</td>${rs ? `<td class="small">${esc((rs.list[i] || {}).no || "")}</td>` : ""}</tr>`).join("")}</table>`; }).join("")}
        <p class="small">예약번호는 객실 순서대로 참고로 붙였습니다. 실제 배정과 맞는지 확인하세요.</p>${coBlock()}`;
    } else if (kind === "settlement") {
      const paid = pays.reduce((s, p) => s + p.amount, 0);
      body = `<h1>정 산 서</h1><div class="meta"><span>${esc(plan.title)} · ${period(plan)}</span><span>작성일 ${fmtDate(today())} · 100엔 = ${num(C.fx * 100)}원</span></div>
        <table><tr><th>판매 총액</th><td class="num">${won(C.revenue)}</td><th>입금 합계</th><td class="num">${won(paid)}</td></tr>
          <tr><th>원가 (실제 · 예측)</th><td class="num">${won(C.foreCost)}</td><th>수익</th><td class="num total">${won(C.foreProfit)} <span class="small">(${C.revenue ? (C.foreProfit / C.revenue * 100).toFixed(1) : 0}%)</span></td></tr></table>
        <h2>원가 내역</h2><table><tr><th>분류</th><th>항목</th><th class="num">견적</th><th class="num">실제</th><th class="num">원화</th><th>증빙</th></tr>
          ${C.rows.map(r => `<tr><td>${esc(r.cat)}</td><td>${esc(r.name)}</td><td class="num">${r.cur === "JPY" ? yen(r.est) : won(r.est)}</td><td class="num">${r.act == null ? "예측" : r.cur === "JPY" ? yen(r.act) : won(r.act)}</td><td class="num">${won(r.foreW)}</td><td class="small">${esc([r.vendor, r.invoice_no, r.evidence].filter(Boolean).join(" · "))}</td></tr>`).join("")}
          <tr><th colspan="4">합계</th><td class="num"><b>${won(C.foreCost)}</b></td><td></td></tr></table>
        <h2>입금 내역</h2><table><tr><th>날짜</th><th>입금자</th><th>방법</th><th class="num">금액</th><th>영수증</th></tr>${pays.map(p => `<tr><td>${esc(p.paid_on)}</td><td>${esc(p.payer)}</td><td>${esc(p.method)}</td><td class="num">${won(p.amount)}</td><td>${esc(p.receipt_no || "")}</td></tr>`).join("")}</table>
        <p class="small">"예측"은 실제 금액이 없어 견적값을 쓴 항목입니다. 현지 정산 후 비용 화면에서 실제 금액을 넣으면 다시 계산됩니다.</p>${coBlock()}`;
    } else if (kind === "receipt") {
      if (!pay) { body = `<div class="empty">입금 기록을 찾을 수 없습니다. 입금 화면에서 고르세요.</div>`; }
      else body = `<h1>영 수 증</h1><div class="meta"><span>No. ${esc(pay.receipt_no || "(발행 전)")}</span><span>발행일 ${fmtDate(today())}</span></div>
        <p><b>${esc(pay.payer)}</b> 귀하</p>
        <table><tr><th>금액</th><td class="total">${won(pay.amount)} <span class="small">(일금 ${num(pay.amount)}원정)</span></td></tr>
          <tr><th>내용</th><td>${esc(plan.title)} 여행요금${pay.note ? " · " + esc(pay.note) : ""}</td></tr>
          <tr><th>여행 기간</th><td>${period(plan)}</td></tr><tr><th>입금일 · 방법</th><td>${fmtDate(pay.paid_on)} · ${esc(pay.method)}</td></tr></table>
        <p>위 금액을 정히 영수합니다.</p>
        <p class="small">이 영수증은 여행요금 입금 확인용입니다. 현금영수증 · 세금계산서는 별도 발행합니다.</p>${coBlock()}`;
    } else if (kind === "invoice") {
      const rows = C.rows.filter(r => r.vendor || r.invoice_no || r.status === "receipt" || r.status === "booked");
      body = `<h1>현지 업체 인보이스 대장</h1><div class="meta"><span>${esc(plan.title)}</span><span>작성일 ${fmtDate(today())}</span></div>
        <table><tr><th>분류</th><th>업체 · 항목</th><th>인보이스 번호</th><th>결제일</th><th class="num">금액</th><th>상태</th><th>증빙</th></tr>
          ${rows.map(r => `<tr><td>${esc(r.cat)}</td><td>${esc(r.vendor || "")} ${esc(r.name)}</td><td>${esc(r.invoice_no || "")}</td><td>${esc(r.paid_on || "")}</td><td class="num">${r.act == null ? "" : r.cur === "JPY" ? yen(r.act) : won(r.act)}</td><td>${r.status === "receipt" ? "결제 완료" : r.status === "booked" ? "현장 결제" : esc(r.status)}</td><td class="small">${r.file_path ? "파일 있음" : esc(r.evidence || "없음")}</td></tr>`).join("")}</table>
        <p class="small">업체 · 인보이스 번호 · 증빙 파일은 비용 화면에서 항목을 눌러 입력합니다.</p>${coBlock()}`;
    } else if (kind === "kit") {
      // 출발 전 직원 → TC 종이 서류 인계 목록 (itinerary.kit). 출력해서 함께 확인하고 서명한다.
      const kit = T.kit || [];
      let tcs = [];
      try { const [staff, ids] = await Promise.all([Store.staffList(), Store.assignments(plan.id)]); tcs = staff.filter(s => ids.includes(s.id)).map(s => s.display_name); } catch (e) { /* 권한 없음 */ }
      const box = on => on ? "☑" : "☐";
      body = `<h1>TC 전달 서류 목록</h1><div class="meta"><span>${esc(plan.title)} · ${period(plan)}</span><span>인솔 ${esc(tcs.join(", ") || "—")}</span></div>
        <table><tr><th style="width:36px">No</th><th>서류</th><th style="width:110px">매수</th><th>메모</th><th style="width:44px">준비</th><th style="width:44px">받음</th></tr>
          ${kit.map((d, i) => `<tr><td>${i + 1}</td><td><b>${esc(d.title)}</b></td><td>${esc(d.qty || "")}</td><td class="small">${esc(d.note || "")}</td><td style="text-align:center">${box(d.ready)}</td><td style="text-align:center">${box(d.handed)}</td></tr>`).join("")
            || '<tr><td colspan="6">목록이 비어 있습니다 — 서류 화면에서 항목을 넣으세요</td></tr>'}</table>
        <p class="small">개인정보(여권 · 복지카드 등)가 든 출력물은 행사 후 회수해 파기합니다.</p>
        <div class="sign"><div>전달한 사람 (직원) :　　　　　　　(서명)</div><div>받은 사람 (TC) : ${esc(tcs.join(", "))}　　　　　(서명)</div><div>전달일 :　　　　년　　월　　일</div></div>${coBlock()}`;
    }

    el.innerHTML = `<div class="doc-tools">
        <a class="btn" href="#/plans/${plan.id}/admin/${kind === "receipt" ? "payments" : "docs"}">${icon("chevron-left", "ic-14")} 돌아가기</a>
        <button class="btn primary" id="print">${icon("printer", "ic-14")} 인쇄 · PDF</button>
        ${csvRows ? `<button class="btn" id="csv">${icon("download", "ic-14")} CSV</button>` : ""}
        ${(kind !== "receipt" || pay) ? `<button class="btn" id="issue">${docNo ? "다시 발행 기록" : "발행 기록 남기기"}</button>` : ""}
        <span class="muted" style="font-size:13px">${mine.length ? `최근 발행 ${esc(mine[0].doc_no)} · ${esc(mine[0].issued_on)}` : "아직 발행 기록 없음"}</span>
        ${Store.mode === "demo" && ["roster_air", "roster_ins", "rooming", "receipt"].includes(kind) ? '<span class="badge est">데모 — 가짜 명단</span>' : ""}</div>
      <div class="doc">${body}</div>`;
    el.querySelector("#print").onclick = () => window.print();
    if (csvRows) el.querySelector("#csv").onclick = () => download(csvName, Shell.csv(csvRows));   // 수식으로 읽힐 칸은 글자로 바꿔 준다
    const iss = el.querySelector("#issue");
    if (iss) iss.onclick = async () => {
      iss.disabled = true;   // 저장이 끝나기 전에 또 누르면 같은 번호로 두 번 발행된다
      const ymd = today().slice(2).replace(/-/g, "");
      const no = `${PREFIX[kind]}${ymd}-${plan.code}-${String(issued.filter(x => x.kind === kind).length + 1).padStart(2, "0")}`;
      try {
        if (pay && !pay.receipt_no) await Store.savePayment(plan.id, { ...pay, receipt_no: no });
        await Store.addDocument(plan.id, { kind, doc_no: pay && pay.receipt_no ? pay.receipt_no + "-" + (mine.length + 1) : no, issued_on: today(), title: K[2] + (pay ? " · " + pay.payer : ""),
          payload: { payment_id: pay ? pay.id : null, revenue: C.revenue, cost: C.foreCost, profit: C.foreProfit, price: fin.price_per_person, pax: plan.pax, members: ["roster_air", "roster_ins", "rooming"].includes(kind) ? mem.length : undefined } });
        Shell.toast("발행 기록을 남겼습니다");
        if (iss.isConnected) render(el, plan, rest);   // 저장하는 사이 다른 화면으로 갔으면 그 화면을 덮지 않는다
      } catch (e) {
        iss.disabled = false;
        // 23505 = 같은 번호가 이미 있다 (다른 사람이 방금 발행했거나, 이 화면을 연 뒤 기록이 늘었다)
        Shell.toast(e.code === "23505" ? "같은 번호의 발행 기록이 이미 있습니다 — 새로 고친 뒤(F5) 다시 발행해 주세요" : e.message, { ms: 6000 });
      }
    };
  }

  return { render, KINDS };
})();
