// 일본 공휴일 파일(data/holidays-jp.js)을 만든다.
//   curl -o syukujitsu.csv https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv   (내각부 「국민의 축일」, Shift_JIS)
//   node tools/holidays-jp.mjs syukujitsu.csv 2026
// 내각부는 다음 해 것까지 싣는다(보통 2월에 다음 해 추가). 새 해가 실리면 다시 만든다.
// 「休日」은 대체휴일이면 「대체휴일(대상 축일)」, 두 축일 사이에 끼인 날이면 「국민의 휴일」로 바꾼다.
import fs from "fs";
const [csv, from = "2026"] = process.argv.slice(2);
const KO = { "元日": "신정", "成人の日": "성인의 날", "建国記念の日": "건국기념일", "天皇誕生日": "천황탄생일", "春分の日": "춘분의 날",
  "昭和の日": "쇼와의 날", "憲法記念日": "헌법기념일", "みどりの日": "녹색의 날", "こどもの日": "어린이날", "海の日": "바다의 날",
  "山の日": "산의 날", "敬老の日": "경로의 날", "秋分の日": "추분의 날", "スポーツの日": "스포츠의 날", "体育の日": "체육의 날",
  "文化の日": "문화의 날", "勤労感謝の日": "근로감사의 날" };
// 휴일 칸을 누르면 오른쪽 위 알림에 붙이는 한 줄 설명
const INFO = { "신정": "양력 새해 첫날 — 연말연시(12/29~1/3)는 쉬는 가게 · 관공서가 많다", "성인의 날": "1월 둘째 월요일, 스무 살 성인을 축하하는 날",
  "건국기념일": "나라의 시작을 기념하는 날(2월 11일)", "천황탄생일": "지금 천황의 생일(2월 23일)", "춘분의 날": "춘분 — 자연과 생물을 기리는 날, 성묘하는 집이 많다",
  "쇼와의 날": "쇼와 천황 생일, 골든위크가 시작되는 날", "헌법기념일": "1947년 헌법 시행 기념, 골든위크", "녹색의 날": "자연을 가까이하는 날, 골든위크",
  "어린이날": "어린이를 위한 날, 골든위크 — 관광지 · 교통이 가장 붐빈다", "바다의 날": "7월 셋째 월요일, 바다의 은혜에 감사하는 날",
  "산의 날": "산을 가까이하는 날(8월 11일), 오봉 연휴 즈음", "경로의 날": "9월 셋째 월요일, 어르신을 공경하는 날", "추분의 날": "추분 — 조상을 기리는 날, 성묘하는 집이 많다",
  "스포츠의 날": "10월 둘째 월요일", "문화의 날": "자유와 평화, 문화를 기리는 날(11월 3일)", "근로감사의 날": "일하는 것에 서로 감사하는 날(11월 23일)",
  "국민의 휴일": "두 축일 사이에 낀 평일이라 쉬는 날" };
const text = new TextDecoder("shift_jis").decode(fs.readFileSync(csv));
const pad = s => s.padStart(2, "0");
const rows = text.split(/\r?\n/).slice(1).filter(Boolean).map(l => { const [d, n] = l.split(","); const [y, m, dd] = d.split("/"); return [`${y}-${pad(m)}-${pad(dd)}`, n.trim()]; })
  .filter(([d]) => d >= `${from}-01-01`);
const map = new Map(rows);
const day = s => new Date(s + "T00:00:00Z"), iso = t => t.toISOString().slice(0, 10), DAY = 864e5;
const out = {};
for (const [d, n] of rows) {
  if (n !== "休日") { if (!KO[n]) throw new Error("이름 없음: " + n); out[d] = KO[n]; continue; }
  // 거꾸로 이어진 축일을 따라가다 일요일인 축일을 만나면 그 축일의 대체휴일
  let t = day(d).getTime() - DAY, target = null;
  while (map.has(iso(new Date(t)))) { const k = iso(new Date(t)); if (new Date(t).getUTCDay() === 0 && map.get(k) !== "休日") { target = KO[map.get(k)]; break; } t -= DAY; }
  out[d] = target ? `대체휴일(${target})` : "국민의 휴일";
}
const body = Object.entries(out).map(([d, n]) => `  ${JSON.stringify(d)}: ${JSON.stringify(n)}`).join(",\n");
fs.writeFileSync("data/holidays-jp.js", `/* 일본 공휴일 (달력 한눈에 보기에서 옅은 파랑 바탕) — tools/holidays-jp.mjs 로 만든다
 * 출처: 内閣府「国民の祝日について」 syukujitsu.csv. 이름은 한국어로 옮겼다 */
window.JP_HOLIDAYS = {
${body}
};
window.JP_HOLIDAY_INFO = ${JSON.stringify(INFO)};
`);
console.log(Object.keys(out).length, "days", Object.entries(out).filter(([, n]) => n.includes("휴일")));
