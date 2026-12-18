// 캐시 태그(판 번호 YYYYMMDDvN)를 한 곳에서 올리고 검사한다. 원본은 js/shell.js 의 window.SiteVersion 한 줄이고,
// index.html · share.html 의 ?v= 와 <meta name="build"> 는 이 도구가 거기에 맞춘다 (손으로 고치지 않는다).
//   node tools/version.mjs               다음 태그로 올린다 — 날짜는 오늘과 지금 태그 중 늦은 쪽, 뒤 번호는 늘 1 올린다 (날짜가 바뀌어도 1 로 돌아가지 않는다)
//   node tools/version.mjs 20270105v60   그 태그로 맞춘다
//   node tools/version.mjs --check       고치지 않고 검사만 한다. 어긋나면 종료 코드 1 — 배포(.github/workflows/pages.yml)가 올리기 전에 돌린다
// --check 가 보는 것 (올리거나 맞춘 뒤에도 같은 검사를 한다)
//   1) index.html · share.html 안의 태그가 모두 SiteVersion 과 같은지
//   2) 그 두 파일이 부르는 이 사이트의 스크립트 · 스타일 주소 끝에 ?v=태그 가 붙어 있는지 (빠지면 고쳐 올려도 기기에 옛 파일이 남는다)
//   3) 화면 폭 기준이 js/util.js 의 Shell.BP 값만 쓰는지 — css 의 @media (max-width) 는 그 값, (min-width) 는 그 값 + 1.
//      js 에서는 Shell.mq · Shell.BP 로만 잰다 (matchMedia · innerWidth 에 숫자를 직접 쓰면 걸린다)
import fs from "fs";

const ROOT = new URL("../", import.meta.url);
const read = f => fs.readFileSync(new URL(f, ROOT), "utf8");
const write = (f, text) => fs.writeFileSync(new URL(f, ROOT), text);
const SRC = "js/shell.js", HTML = ["index.html", "share.html"];
const TAG = /\b\d{8}v\d+\b/g, LINE = /(window\.SiteVersion\s*=\s*")(\d{8}v\d+)(")/;

const current = () => {
  const m = read(SRC).match(LINE);
  if (!m) { console.error(`${SRC} 에서 window.SiteVersion 줄을 찾지 못했습니다`); process.exit(1); }
  return m[2];
};

// 폴더 안의 파일을 하위 폴더까지 모은다 (확장자로 거른다)
const walk = (dir, ext) => fs.readdirSync(new URL(dir + "/", ROOT), { withFileTypes: true })
  .flatMap(d => d.isDirectory() ? walk(`${dir}/${d.name}`, ext) : d.name.endsWith(ext) ? [`${dir}/${d.name}`] : []);
const lines = f => read(f).split("\n").map((text, i) => ({ text, at: `${f}:${i + 1}` }));

function check() {
  const cur = current(), bad = [];
  // 1) 태그 · 2) ?v=
  for (const f of HTML) {
    const html = read(f), tags = html.match(TAG) || [], off = [...new Set(tags.filter(t => t !== cur))];
    if (!tags.length) bad.push(`${f}: 캐시 태그가 하나도 없습니다`);
    if (off.length) bad.push(`${f}: 태그 ${off.join(", ")} 가 ${SRC} 의 ${cur} 와 다릅니다`);
    const urls = [...html.matchAll(/<script\b[^>]*?\bsrc="([^"]+)"/g)].map(m => m[1]);
    for (const [link] of html.matchAll(/<link\b[^>]*>/g)) {
      const href = link.match(/\bhref="([^"]+)"/);
      if (/\brel="stylesheet"/.test(link) && href) urls.push(href[1]);
    }
    urls.filter(u => !/^(https?:)?\/\//.test(u) && !u.endsWith(`?v=${cur}`)).forEach(u => bad.push(`${f}: ${u} — 주소 끝에 ?v=${cur} 가 없습니다`));
  }
  // 3) 화면 폭 기준
  const bm = read("js/util.js").match(/const BP\s*=\s*\{([^}]*)\}/);
  const bp = bm ? [...bm[1].matchAll(/:\s*(\d+)/g)].map(m => +m[1]) : [];
  if (!bp.length) bad.push("js/util.js: 화면 폭 기준(const BP = { … })을 읽지 못했습니다");
  for (const f of [...walk("css", ".css"), ...HTML]) for (const { text, at } of lines(f)) {
    if (!text.includes("@media") && !text.includes("@container")) continue;   // 창 폭(@media)과 상자 폭(@container) 모두 같은 기준값만
    for (const [cond, kind, val] of text.matchAll(/\((max|min)-width:\s*([^)]*)\)/g)) {
      const n = /^\d+px$/.test(val.trim()) ? parseInt(val, 10) : NaN;
      if (!bp.includes(kind === "max" ? n : n - 1)) bad.push(`${at}: ${cond} — Shell.BP 에 없는 값입니다 (max-width 는 ${bp.join(" · ")}, min-width 는 거기에 1 을 더한 값)`);
    }
    if (/\bwidth\s*[<>]|[<>]=?\s*width\b/.test(text)) bad.push(`${at}: 범위 문법(width <= …)은 쓰지 않습니다 — max-width · min-width 로 씁니다`);
  }
  for (const f of [...walk("js", ".js"), ...HTML]) for (const { text, at } of lines(f)) {
    if (/matchMedia\([^)]*\d+px/.test(text) || /innerWidth\s*[<>]=?\s*\d|\d\s*[<>]=?\s*innerWidth/.test(text))
      bad.push(`${at}: 화면 폭을 숫자로 직접 잽니다 — Shell.mq("이름") · Shell.BP.이름 을 씁니다`);
  }
  if (bad.length) { console.error(`검사 실패 ${bad.length}건\n  ${bad.join("\n  ")}`); return false; }
  console.log(`검사 통과 — 캐시 태그 ${cur}, 화면 폭 기준 ${bp.join(" · ")}px`);
  return true;
}

function next(cur) {
  const d = new Date(), today = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const [date, n] = cur.split("v");
  return `${today > date ? today : date}v${+n + 1}`;
}

// 원본 한 줄과, 두 HTML 안의 태그를 모두 새 태그로 바꾼다 (다른 글자는 건드리지 않는다 — 줄 끝 문자도 그대로다)
function set(to) {
  const cur = current(), done = [];
  write(SRC, read(SRC).replace(LINE, `$1${to}$3`)); done.push(`${SRC} 1곳`);
  for (const f of HTML) { const html = read(f); write(f, html.replace(TAG, to)); done.push(`${f} ${(html.match(TAG) || []).length}곳`); }
  console.log(`캐시 태그 ${cur} → ${to}\n  ${done.join(" · ")}`);
}

const arg = process.argv[2];
if (arg === "--check") process.exit(check() ? 0 : 1);
if (arg !== undefined && !/^\d{8}v\d+$/.test(arg)) {
  console.error("쓰는 법: node tools/version.mjs [--check | YYYYMMDDvN]   (아무것도 안 주면 다음 태그로 올린다)");
  process.exit(1);
}
set(arg || next(current()));
process.exit(check() ? 0 : 1);
