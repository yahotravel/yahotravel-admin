# yahotravel-admin 아키텍처 규칙

## 기술 구성
- 순수 HTML · JS · CSS, 빌드 단계 없음. 모듈은 `window.*`(Shell · Store · App · TcView · Itin · CalendarView · TripMap …)에 붙는다.
- 주소는 해시 라우터(`#/…`, `js/app.js`). 백엔드는 Supabase(`js/store.js`), 로그인은 구글 계정만.
- 배포는 GitHub Pages(`.github/workflows/pages.yml`), 도메인은 `CNAME`. 서비스 워커는 `sw.js`.
- 실제 원가 · 견적이 든 데모 자료(`data/demo-*.js`)는 커밋하지 않는다(CI가 막음).

## 일정 자료 규칙 (DB 가 정한다)
- DB 정의 SQL은 이 저장소가 아니라 `C:\git\yahotravel\supabase\migrations`에 있다(실제 DB와 다를 수 있으니 바꾸기 전에 SQL Editor로 확인).
- 일정은 `plans.itinerary`(jsonb) 한 칸. **일정 범위** = `dates · dateLabels · items · places · days · flights · meeting`
  (DB `private.itin_schedule`, 화면 `Itin.SCHEDULE_KEYS` — 둘을 같이 고친다). 서류 체크 · 홍보물 · 안내문 · 연락처는 범위 밖.
- 일정 항목 고정 번호 `items[].id`: 플랜 안 일련번호. 번호 없이 저장하면 DB 트리거가 붙이고, 붙은 번호는 바뀌지 않으며 지운 번호는
  다시 쓰지 않는다(`plans.itin_next_id`). 다른 시스템(plans)이 이 번호로 같은 일정을 알아보므로 화면은 번호를 지우거나 다시 매기지 않는다.
- 일정 판 번호 `plans.itin_version`: 일정 범위가 바뀔 때만 트리거가 1 올린다(`updated_at`과 다름). 바뀔 때마다 이력
  `plan_itin_history`(이전 · 이후 · 고친 사람 · 때 · 근거)가 남고, 플랜이 있는 동안 모두 둔다. 근거는 저장할 때 `itin_note`로 보낸다.
- 직원용 읽기 주소 `plan_staff_links`: 플랜 · 직원마다 하나, 배정된 활동 중인 직원만 읽힌다. 읽기는 DB 함수 `get_staff_plan`
  (토큰, GET 한 번으로 JSON — `Store.staffFeedUrl`). 만들기 · 끊기는 `issue_staff_link` · `revoke_staff_link`.
- 2026-12-18 사용자 결정: 번호는 플랜 안 일련번호, 판 번호 · 이력은 일정 범위만, 이력은 플랜이 있는 동안 모두, 주소는 플랜 · 직원마다 하나.

## 판매가 규칙 (비용 화면의 권장 판매가)
- 2026-12-19 사용자 결정: 판매 총액 = 원가 + 원가 × 이윤율. 그 수익이 최소 수익(팀 전체)에 못 미치면 최소 수익이 되도록 판매 총액을 올린다.
  1인 판매가 = 판매 총액 ÷ 인원을 올림 단위로 올린다. 원가는 비용 화면의 예측 원가(실제 값이 있으면 실제, 없으면 견적 × 환율).
- 세 값(이윤율 · 최소 수익 · 올림 단위)은 **코드 · 문서 · 커밋에 숫자로 적지 않는다** — 이 저장소와 배포 사이트는 공개라 누구나 읽는다.
  DB `app_settings`의 `price_rule`에 두고(`Store.getSetting` · `saveSetting` — 관리자 · 직원만 읽고 관리자만 고친다) 비용 화면 규칙 상자의
  「값 고치기」에서 바꾼다. 모든 플랜에 같은 값이다. 표가 없는 DB · 값이 아직 없을 때 · 데모에서는 권장값을 내지 않는다.
  바깥에 보이면 안 되는 다른 사업 값이 생기면 같은 표에 key 를 더해 둔다.
- 권장값은 비용 화면에 보여 주기만 한다(「권장값 넣기」도 화면 사본만 고친다). 실제 판매가(`price_per_person` · `tiers`)는 사람이 정해 저장한다.
  팀별 요금(`tiers`)이 있는 플랜은 1인 권장값 없이 총액만 견준다.
- 화면의 「예상 수익 %」는 판매 총액 대비이고 규칙의 이윤율은 원가 대비다. 규칙 상자에는 「원가 대비」라고 따로 적는다.

## CSS 스타일링 정책
- **단일 중앙 집중형 CSS**: `css/tokens.css`(WebApp Common GUI 토큰 사본) + `css/app.css`(앱 전체).
- 색 값은 직접 쓰지 않고 역할 토큰(`--bg`, `--fg`, `--line`, `--alert` …)을 쓴다.
- 화면 폭 기준은 `js/util.js`의 `Shell.BP` 한 곳. CSS의 `@media (max-width)`는 그 값, `(min-width)`는 값 + 1, JS는 `Shell.mq` · `Shell.BP`로만 잰다.

## 버전 관리와 캐시 버스팅 (이원화)
- `window.AppVersion`(SemVer, `js/shell.js`): **사용자가 승인할 때만** 올린다.
- `window.SiteVersion`(캐시 태그 `YYYYMMDDvN`, `js/shell.js`): 코드를 고칠 때마다 `node tools/version.mjs`로 올린다.
  index.html · share.html의 `?v=`와 `<meta name="build">`는 이 도구가 맞춘다(손으로 고치지 않음). `--check`로 검사.
