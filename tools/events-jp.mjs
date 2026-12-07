// 일본 행사 파일(data/events-jp.js)을 만든다 — 행사 화면(레일 「행사」)의 지도 · 1년 보기에 쓴다.
//   node tools/events-jp.mjs            (올해 기준: 작년 1월 ~ 내년 12월 행사만 남긴다)
//   node tools/events-jp.mjs 2027       (기준 해를 정할 때)
// 출처 두 가지를 합친다.
//   1) 지자체 오픈데이터 「イベント一覧」 — BODIK ODCS(규슈 · 간사이 중심) · 도쿄도 오픈데이터 카탈로그의 CKAN API로 찾아 CSV를 받는다.
//      대부분 CC BY 4.0 → 화면에 출처(단체 이름)를 함께 보인다. 올리는 지자체가 적어 지역 편차가 크다.
//   2) 큰 행사 수작업 목록 tools/events-src/jp-major.json — 날짜 규칙이 해마다 같은 축제만. 바뀌는 행사는 확인한 날짜를 dates로 적는다.
// 받은 CSV는 tools/events-cache/ 에 둔다(다시 돌릴 때 하루 안에 받은 것은 다시 받지 않음, .gitignore).
import fs from "fs";
import path from "path";

const BASE_Y = +(process.argv[2] || new Date().getFullYear());
const FROM = `${BASE_Y - 1}-01-01`, TO = `${BASE_Y + 1}-12-31`;
const CACHE = "tools/events-cache";
const CATALOGS = [
  { id: "bodik", api: "https://data.bodik.jp/api/3/action/package_search", pref: null },
  { id: "tokyo", api: "https://catalog.data.metro.tokyo.lg.jp/api/3/action/package_search", pref: "13" },
];
const QUERIES = ["イベント", "祭り", "行事"];
const TITLE_OK = /イベント|祭り|まつり|行事|花火/;
const TITLE_NG = /会場|コロナ|中止|延期|写真|施設|実績|貸出|ライフイベント|白書|窯/;
const PREF_NAMES = ["北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県", "茨城県", "栃木県", "群馬県", "埼玉県", "千葉県", "東京都", "神奈川県",
  "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県", "岐阜県", "静岡県", "愛知県", "三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県",
  "鳥取県", "島根県", "岡山県", "広島県", "山口県", "徳島県", "香川県", "愛媛県", "高知県", "福岡県", "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県"];
const COL = {
  name: ["イベント名", "イベント名称", "行事・イベント名", "行事名", "名称", "催し名", "タイトル", "展示会名", "ページタイトル", "name", "Event"],
  start: ["開始日", "開催開始日", "開始年月日", "開始日付", "開催日", "開催日（開始）", "会期(開始)", "実施予定日（始期）", "開始日時*", "日付", "開催日時", "start_date", "Date"],
  end: ["終了日", "開催終了日", "終了年月日", "終了日付", "開催日（終了）", "会期(終了)", "実施予定日（終期）", "終了日時*", "end_date"],
  code: ["全国地方公共団体コード", "都道府県コード又は市区町村コード", "市区町村コード", "地方公共団体コード", "団体コード"],
  pref: ["都道府県名", "所在地_都道府県"],
  city: ["市区町村名", "地方公共団体名", "所在地_市区町村"],
  place: ["場所名称", "会場", "開催場所", "場所", "利用施設", "会場名"],
  url: ["URL", "コンテンツURL", "ホームページ", "独自ホームページ", "詳細URL"],
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); } catch (e) { /* 다시 */ }
    await sleep(1500);
  }
  throw new Error("받지 못함: " + url);
}
async function getFile(url) {
  fs.mkdirSync(CACHE, { recursive: true });
  const f = path.join(CACHE, url.replace(/^https?:\/\//, "").replace(/[^\w.-]+/g, "_").slice(-150));
  if (fs.existsSync(f) && Date.now() - fs.statSync(f).mtimeMs < 864e5) return fs.readFileSync(f);
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 30000);
  try {
    const r = await fetch(url, { signal: ac.signal, redirect: "follow" });
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    fs.writeFileSync(f, b); return b;
  } catch (e) { return null; } finally { clearTimeout(t); }
}

// 글자 판별: UTF-8로 읽혀야 UTF-8, 아니면 Shift_JIS(CP932)
function decode(buf) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, ""); }
  catch (e) { return new TextDecoder("shift_jis").decode(buf); }
}
// 따옴표 · 칸 안 줄바꿈까지 다루는 CSV 읽기
function parseCsv(t) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const z2h = s => String(s || "").replace(/[０-９／－：]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).trim();
// 날짜 → YYYY-MM-DD (2026-12-01 · 2026/12/1 · 2026年12月1日 · 令和8年12月1日 · 20261201). 못 읽으면 ""
function toIso(s) {
  s = z2h(s); if (!s) return "";
  let m = s.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (!m) { const r = s.match(/^(?:令和|R)\s*(\d{1,2}|元)[年.](\d{1,2})[月.](\d{1,2})/); if (r) m = [0, 2018 + (r[1] === "元" ? 1 : +r[1]), r[2], r[3]]; }
  if (!m) { const r = s.match(/^(\d{4})(\d{2})(\d{2})$/); if (r) m = r; }
  if (!m) return "";
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return "";
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
// 열 찾기: 이름이 같은 열. 끝이 * 이면 그 글자로 시작하는 열(寝屋川市는 「開始日時（システム用）」 머리가 깨져 올라온다)
const colIdx = (head, keys) => {
  for (const k of keys) {
    const i = head.findIndex(h => { h = h.replace(/\s/g, ""); return k.endsWith("*") ? h.startsWith(k.slice(0, -1)) : h === k; });
    if (i >= 0) return i;
  }
  return -1;
};
const MAX_DAYS = 183;   // 반년이 넘는 것(상담 창구 · 상설 전시 · 통년 캠페인)은 행사로 치지 않는다
const clip = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };

// 데이터셋 하나의 도도부현 짐작: 파일 이름 · 제목 · 설명 · 단체 이름 순
function prefGuess(pkg, catPref) {
  if (catPref) return catPref;
  const hay = [pkg.title, pkg.notes, pkg.organization?.title, pkg.organization?.description].join(" ");
  const i = PREF_NAMES.findIndex(n => hay.includes(n));
  if (i >= 0) return String(i + 1).padStart(2, "0");
  for (const r of pkg.resources || []) { const m = (r.url || "").match(/\/(\d{2})\d{4}_/); if (m && +m[1] >= 1 && +m[1] <= 47) return m[1]; }
  return "";
}

const sources = [], events = [], seen = new Set(), skipped = [];
function addSource(name, license, url) {
  const key = name + "|" + url; let i = sources.findIndex(s => s.key === key);
  if (i < 0) { sources.push({ key, name, license, url }); i = sources.length - 1; }
  return i;
}
function push(e) {
  if (!e.start || e.start > TO || (e.end || e.start) < FROM) return false;
  if (e.end && e.end < e.start) e.end = e.start;
  if (e.end && (new Date(e.end) - new Date(e.start)) / 864e5 > MAX_DAYS) return false;
  const k = `${e.pref}|${e.name}|${e.start}`;
  if (seen.has(k)) return false;
  seen.add(k); events.push(e); return true;
}

async function harvest(cat) {
  const pkgs = new Map();
  for (const q of QUERIES) {
    const j = await getJson(`${cat.api}?q=${encodeURIComponent(q)}&rows=1000`);
    for (const p of j.result.results) if (TITLE_OK.test(p.title) && !TITLE_NG.test(p.title)) pkgs.set(p.id, p);
  }
  console.log(`[${cat.id}] 데이터셋 ${pkgs.size}개`);
  for (const p of pkgs.values()) {
    const org = p.organization?.title || "";
    const res = (p.resources || []).filter(r => /csv/i.test(r.format || "") || /\.csv(\?|$)/i.test(r.url || ""))
      // 오래된 파일(작년보다 1년 넘게 전)은 범위 안 행사가 거의 없다 — 받지 않는다
      .filter(r => (r.last_modified || r.metadata_modified || r.created || p.metadata_modified || "") >= `${BASE_Y - 2}-07-01`)
      // 같은 이름으로 날마다 새로 올리는 곳(예: 三田市, 400개 넘음)은 이름마다 가장 최근 파일 하나만
      .reduce((acc, r) => { const k = r.name || r.url, t = r.last_modified || r.created || "", o = acc.get(k);
        if (!o || t > (o.last_modified || o.created || "")) acc.set(k, r); return acc; }, new Map());
    const resList = [...res.values()];
    let n = 0;
    for (const r of resList) {
      const buf = await getFile(r.url); if (!buf) { skipped.push(`${org} ${r.url} (받지 못함)`); continue; }
      const rows = parseCsv(decode(buf)).filter(x => x.some(c => c.trim()));
      if (rows.length < 2) continue;
      const head = rows[0].map(h => h.replace(/^﻿/, "").trim());
      const ix = Object.fromEntries(Object.entries(COL).map(([k, v]) => [k, colIdx(head, v)]));
      if (ix.name < 0 || ix.start < 0) { skipped.push(`${org} ${r.url} (열 이름 다름: ${head.slice(0, 6).join(",")})`); continue; }
      const src = addSource(cat.id === "tokyo" && !/東京/.test(org) ? `東京都 ${org}` : org, p.license_title || "", `${cat.api.replace(/\/api\/3.*$/, "")}/dataset/${p.name}`);
      const dsPref = prefGuess(p, cat.pref);
      for (const x of rows.slice(1)) {
        const code = ix.code >= 0 ? z2h(x[ix.code]).replace(/\D/g, "") : "";
        let pref = code.length >= 5 ? code.slice(0, 2) : "";
        if (!pref && ix.pref >= 0) { const i = PREF_NAMES.indexOf(z2h(x[ix.pref])); if (i >= 0) pref = String(i + 1).padStart(2, "0"); }
        pref = pref || dsPref;
        if (!pref || +pref < 1 || +pref > 47) continue;
        const start = toIso(x[ix.start]), end = ix.end >= 0 ? toIso(x[ix.end]) : "";
        const name = clip(x[ix.name], 60); if (!name) continue;
        if (push({ pref, start, end: end || start, name, place: clip([ix.city >= 0 ? x[ix.city] : "", ix.place >= 0 ? x[ix.place] : ""].filter(Boolean).join(" "), 40), url: ix.url >= 0 ? clip(x[ix.url], 200) : "", src })) n++;
      }
    }
    if (n) console.log(`  ${org} · ${p.title}: ${n}건`);
  }
}

// 큰 행사: 규칙을 작년 ~ 내년 날짜로 펼친다
function majorEvents() {
  const src = JSON.parse(fs.readFileSync("tools/events-src/jp-major.json", "utf8"));
  const si = addSource("야호트래블 정리(큰 행사)", "", "");
  const iso = d => d.toISOString().slice(0, 10), DAY = 864e5;
  let n = 0;
  for (const e of src.events) {
    const spans = [];
    for (let y = BASE_Y - 1; y <= BASE_Y + 1; y++) {
      const r = e.rule; if (!r) break;
      let d;
      if (r.d) d = new Date(Date.UTC(y, r.m - 1, r.d));
      else if (r.nth) { d = new Date(Date.UTC(y, r.m - 1, 1)); d = new Date(d.getTime() + (((r.dow - d.getUTCDay()) + 7) % 7 + (r.nth - 1) * 7) * DAY); }
      else if (r.last) { d = new Date(Date.UTC(y, r.m, 0)); d = new Date(d.getTime() - ((d.getUTCDay() - r.dow + 7) % 7) * DAY); }
      spans.push([iso(d), iso(new Date(d.getTime() + ((r.days || 1) - 1) * DAY))]);
    }
    for (const [s, t] of (e.dates || [])) spans.push([s, t || s]);
    for (const [s, t] of spans) if (push({ pref: e.pref, start: s, end: t, name: e.name, ja: e.ja, place: e.place || "", url: e.url || "", src: si, major: 1 })) n++;
  }
  console.log(`[major] ${n}건`);
}

majorEvents();
for (const c of CATALOGS) await harvest(c);
events.sort((a, b) => a.start.localeCompare(b.start) || a.pref.localeCompare(b.pref));
// 한글 이름: tools/events-src/ko.json (일본어 → 한국어 사전). 사전에 없는 글은 일본어 그대로 두고 ko-missing.json 에 적는다 — 번역해서 사전에 더한 뒤 다시 돌린다
const KO_FILE = "tools/events-src/ko.json", MISS_FILE = "tools/events-src/ko-missing.json";
const KO = fs.existsSync(KO_FILE) ? JSON.parse(fs.readFileSync(KO_FILE, "utf8")) : {};
const missing = new Set();
const ko = s => { if (!s) return ""; if (KO[s] !== undefined) return KO[s] === s ? "" : KO[s]; missing.add(s); return ""; };
// 한 줄 = [도도부현, 시작, 끝(같으면 ""), 이름(일본어), 장소(일본어), URL, 출처 번호, 큰 행사면 1, 이름(한국어), 장소(한국어)] — 한국어가 비면 일본어를 쓴다
const rows = events.map(e => e.major
  ? [e.pref, e.start, e.end === e.start ? "" : e.end, e.ja || e.name, e.place, e.url, e.src, 1, e.name, ""]
  : [e.pref, e.start, e.end === e.start ? "" : e.end, e.name, e.place, e.url, e.src, 0, ko(e.name), ko(e.place)]);
const srcRows = sources.map(({ name, license, url }, i) => [name, license, url, i === 0 ? "" : ko(name)]);
fs.writeFileSync(MISS_FILE, JSON.stringify([...missing], null, 1));
// 관련 링크: tools/events-src/links.json { 일본어 이름: [{type: 공식|기사|홍보, title: 한국어 설명, url}] } — 웹 검색으로 찾아 둔 것. 지금 자료에 있는 행사만 싣는다
const LINK_FILE = "tools/events-src/links.json";
const LINKS = fs.existsSync(LINK_FILE) ? JSON.parse(fs.readFileSync(LINK_FILE, "utf8")) : {};
const names = new Set(rows.map(r => r[3])), linkOut = {};
for (const [n, ls] of Object.entries(LINKS)) if (names.has(n) && ls.length) linkOut[n] = ls.map(l => [l.type, l.title, l.url]);
const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync("data/events-jp.js", `/* 일본 행사 (레일 「행사」 화면) — tools/events-jp.mjs 로 만든다. ${today} 기준, ${FROM} ~ ${TO}
 * 출처: 각 지자체 오픈데이터 「イベント一覧」(BODIK ODCS · 東京都オープンデータカタログ, 대부분 CC BY 4.0) + 큰 행사 수작업 목록(tools/events-src/jp-major.json)
 * 한 줄 = [도도부현 코드, 시작일, 종료일(하루면 ""), 이름(일본어), 장소(일본어), URL, 출처 번호(JP_EVENT_SOURCES), 큰 행사면 1, 이름(한국어), 장소(한국어)]
 * 한국어는 tools/events-src/ko.json 사전으로 붙인다(비면 일본어로 보인다). 출처 = [단체 이름, 라이선스, 주소, 한국어 이름] */
window.JP_EVENTS_UPDATED = ${JSON.stringify(today)};
window.JP_EVENT_SOURCES = ${JSON.stringify(srcRows)};
window.JP_EVENTS = [
${rows.map(r => "  " + JSON.stringify(r)).join(",\n")}
];
/* 관련 링크 (tools/events-src/links.json): 일본어 이름 → [[공식|기사|홍보, 설명, URL], …] */
window.JP_EVENT_LINKS = {
${Object.entries(linkOut).map(([n, ls]) => `  ${JSON.stringify(n)}: ${JSON.stringify(ls)}`).join(",\n")}
};
`);
console.log(`관련 링크: 행사 ${Object.keys(linkOut).length}개 · 링크 ${Object.values(linkOut).reduce((s, l) => s + l.length, 0)}개`);
const byPref = {}; events.forEach(e => byPref[e.pref] = (byPref[e.pref] || 0) + 1);
console.log(`한국어 사전에 없는 글 ${missing.size}개 → ${MISS_FILE}`);
console.log(`합계 ${events.length}건 · 출처 ${sources.length}곳 · 도도부현`, byPref);
if (skipped.length) console.log(`건너뜀 ${skipped.length}개:\n  ` + skipped.slice(0, 40).join("\n  "));
