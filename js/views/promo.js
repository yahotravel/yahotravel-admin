/**
 * @file js/views/promo.js
 * @description 홍보 탭 (모두) + 고객 탭의 증빙 서류 목록.
 *   홍보물 itinerary.promo = [{ id, title, caption, file, file_name, url }]
 *     - 고객에게 홍보한 자료(어필 PDF · 포스터 · 카드뉴스 그림)를 손대지 않고 그대로 보여 준다.
 *     - PDF 는 쪽마다 그림으로 그려서 보여 주고(pdf.js), 「원본 내려받기」는 받은 파일 그대로,
 *       「그림으로 공유」는 휴대폰 공유 서랍(카카오톡 · 문자 …)으로 그 쪽 그림(PNG)을 보낸다.
 *   증빙 서류 itinerary.proofs = [{ id, kind, title, issued_on, note, file, file_name }]
 *     - 세금계산서 · 현금영수증 · 영수증 · 견적서 · 계약서 · 인보이스 · 보험 가입증명 … 관리자가 올리면 참가 고객이 고객 탭에서 받는다.
 *   파일은 plan-files 버킷 <plan_id>/promo/… , <plan_id>/proof/… (참가 고객 · TC 읽기 — DB 함수 can_read_plan_file)
 *   url 은 이 PC 데모 자료(data/promo/…)에서만 쓴다.
 *   PromoView.render 는 화면을 떠날 때 부를 치우기 함수를 돌려준다(그리던 PDF 멈추기 · 그림에 쓴 임시 주소 풀기).
 */
window.PromoView = (function () {
  const { esc, icon } = Shell;
  const PROOF_KINDS = ["세금계산서", "현금영수증", "영수증", "견적서", "계약서", "인보이스", "보험 가입증명", "여행 확인서", "기타"];

  async function srcOf(it) {
    if (it.url) return it.url;
    if (!it.file) return null;
    return Store.fileUrl(it.file);
  }
  const isPdf = it => /\.pdf$/i.test(it.file_name || it.file || it.url || "");

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.min.js";
      s.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = "https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js"; res(pdfjsLib); };
      s.onerror = rej; document.head.appendChild(s);
    });
  }
  // PDF 쪽을 그림(PNG blob)으로. stop() 이 참이면(화면을 떠났다) 남은 쪽은 그리지 않는다
  async function pdfPages(url, stop) {
    const lib = await loadPdfJs();
    // isEvalSupported: false — pdf.js 4.2.67 전 판은 조작된 글꼴이 든 PDF로 스크립트가 실행될 수 있다(CVE-2024-4367). 올리기 전까지 이 옵션으로 막는다
    const pdf = await lib.getDocument({ url, isEvalSupported: false }).promise, out = [];
    try {
      for (let n = 1; n <= Math.min(pdf.numPages, 20); n++) {
        if (stop && stop()) break;
        const page = await pdf.getPage(n), vp = page.getViewport({ scale: 2 });
        const cv = document.createElement("canvas"); cv.width = vp.width; cv.height = vp.height;
        await page.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise;
        out.push(await new Promise(r => cv.toBlob(r, "image/png")));
      }
    } finally { Promise.resolve().then(() => pdf.destroy()).catch(() => {}); }   // 다 그렸거나 멈췄으면 문서가 쥔 메모리 · 일꾼(worker)을 돌려준다
    return out;
  }

  async function shareImage(blob, name, title) {
    const file = new File([blob], name, { type: blob.type || "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title }); } catch (e) { if (e.name !== "AbortError") Shell.toast("공유하지 못했습니다"); }
      return;
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    Shell.toast("이 기기는 공유 서랍이 없어 그림 파일로 내려받았습니다");
  }

  // 돌려주는 것: 화면을 떠날 때 부를 치우기 함수 (홍보물이 없으면 null)
  function render(el, plan) {
    const list = (plan.itinerary.promo || []).filter(x => x && (x.file || x.url));
    if (!list.length) {
      el.innerHTML = `<div class="empty">아직 올린 홍보물이 없습니다${Store.isOffice() ? `<br><a href="#/plans/${plan.id}/admin/docs">관리자 › 서류 › 홍보물에서 올리기</a>` : ""}</div>`;
      return null;
    }
    el.innerHTML = `<div class="promo-list">${list.map((it, i) => `<section class="promo" data-i="${i}">
        <div class="spread promo-head"><div style="min-width:0"><b class="${Shell.ck(it.title || it.file_name || "홍보물").trim()}">${esc(it.title || it.file_name || "홍보물")}</b>${it.caption ? `<div class="muted${Shell.ck(it.caption)}" style="font-size:13px">${esc(it.caption)}</div>` : ""}</div>
          <div class="row-actions"><button class="btn sm" data-dl="${i}">${icon("download", "ic-14")} 원본 내려받기</button></div></div>
        <div class="promo-pages" id="pp-${i}"><div class="muted">불러오는 중…</div></div></section>`).join("")}</div>`;
    // 내려받기 단추는 그림을 다 그리기 전에도 눌리게 먼저 건다
    el.querySelectorAll("[data-dl]").forEach(b => b.onclick = () => openFile(list[+b.dataset.dl], true));
    // 그림 그리기는 뒤에서 차례로. 그리는 사이 다른 화면으로 가면(gone) 멈춘다 —
    //   상자는 미리 잡아 둔다: el(#view)은 다음 화면이 그대로 써서, 나중에 찾으면 없는 상자(null)를 건드려 오류가 난다
    const boxes = list.map((_, i) => el.querySelector("#pp-" + i));
    const urls = []; let gone = false;
    (async () => {
      for (let i = 0; i < list.length && !gone; i++) {
        const it = list[i], box = boxes[i];
        try {
          const url = await srcOf(it);
          if (gone) return;
          if (!url) { box.innerHTML = `<div class="muted">데모에서는 이 파일을 열 수 없습니다</div>`; continue; }
          let blobs;
          if (isPdf(it)) blobs = await pdfPages(url, () => gone);
          else { const r = await fetch(url); if (!r.ok) throw new Error("file " + r.status); blobs = [await r.blob()]; }
          if (gone) return;
          const srcs = blobs.map(b => { const u = URL.createObjectURL(b); urls.push(u); return u; });   // 떠날 때 풀 임시 주소
          box.innerHTML = blobs.map((b, n) => `<figure class="promo-page"><img src="${srcs[n]}" alt="${esc(it.title || "")} ${blobs.length > 1 ? n + 1 + "쪽" : ""}">
            <button class="btn sm promo-share" data-sh="${n}">${icon("share", "ic-14")} 그림으로 공유${blobs.length > 1 ? ` (${n + 1}쪽)` : ""}</button></figure>`).join("");
          const base = (it.title || "yahotravel").replace(/[^\w가-힣.-]+/g, "_");
          box.querySelectorAll("[data-sh]").forEach(b => b.onclick = () => shareImage(blobs[+b.dataset.sh], `${base}${blobs.length > 1 ? "_" + (+b.dataset.sh + 1) : ""}.png`, it.title || ""));
        } catch (e) { if (!gone) box.innerHTML = `<div class="muted">파일을 그리지 못했습니다 — 「원본 내려받기」로 보세요</div>`; }
      }
    })();
    return () => { gone = true; urls.forEach(u => URL.revokeObjectURL(u)); urls.length = 0; };
  }

  async function openFile(it, download) {
    const w = it.url ? null : window.open("", "_blank");
    try {
      const url = await srcOf(it);
      if (!url) { if (w) w.close(); return Shell.toast("데모에서는 파일을 열 수 없습니다"); }
      if (it.url) { const a = document.createElement("a"); a.href = url; if (download) a.download = it.file_name || ""; a.target = "_blank"; a.click(); return; }
      if (w) w.location = url; else location.href = url;
    } catch (e) { if (w) w.close(); Shell.toast("파일을 열지 못했습니다: " + e.message); }
  }

  /* 고객 탭: 증빙 서류 (세금계산서 등) */
  function proofsHtml(plan) {
    const list = (plan.itinerary.proofs || []).filter(x => x && x.title);
    return `<section class="proofs no-print"><h2>${icon("file-text")} 증빙 서류</h2>
      ${list.length ? `<div class="grid g2">${list.map((d, i) => `<button class="card doc-btn" data-proof="${i}">
          <span class="ic-wrap">${icon("download", "ic-14")}</span>
          <span><b>${esc(d.title)}</b> <span class="badge">${esc(d.kind || "서류")}</span>
            <small style="display:block">${esc([d.issued_on, d.note].filter(Boolean).join(" · "))}</small></span></button>`).join("")}</div>`
        : `<p class="muted" style="font-size:14px">아직 올라온 서류가 없습니다.</p>`}
      <p class="muted" style="font-size:13px">세금계산서 · 현금영수증 · 여행 확인서 등 다른 서류가 필요하시면 야호트래블(055-736-6068)로 말씀해 주세요. 발행해서 이곳에 올려 드립니다.</p></section>`;
  }
  function wireProofs(el, plan) {
    const list = (plan.itinerary.proofs || []).filter(x => x && x.title);
    el.querySelectorAll("[data-proof]").forEach(b => b.onclick = () => openFile(list[+b.dataset.proof], true));
  }

  return { render, proofsHtml, wireProofs, PROOF_KINDS };
})();
