# yahotravel-admin 아키텍처 규칙

## 기술 구성
- 순수 HTML · JS · CSS, 빌드 단계 없음. 모듈은 `window.*`(Shell · Store · App · TcView · Itin · CalendarView · TripMap …)에 붙는다.
- 주소는 해시 라우터(`#/…`, `js/app.js`). 백엔드는 Supabase(`js/store.js`), 로그인은 구글 계정만.
- 배포는 GitHub Pages(`.github/workflows/pages.yml`), 도메인은 `CNAME`. 서비스 워커는 `sw.js`.
- 실제 원가 · 견적이 든 데모 자료(`data/demo-*.js`)는 커밋하지 않는다(CI가 막음).

## CSS 스타일링 정책
- **단일 중앙 집중형 CSS**: `css/tokens.css`(WebApp Common GUI 토큰 사본) + `css/app.css`(앱 전체).
- 색 값은 직접 쓰지 않고 역할 토큰(`--bg`, `--fg`, `--line`, `--alert` …)을 쓴다.
- 화면 폭 기준은 `js/util.js`의 `Shell.BP` 한 곳. CSS의 `@media (max-width)`는 그 값, `(min-width)`는 값 + 1, JS는 `Shell.mq` · `Shell.BP`로만 잰다.

## 버전 관리와 캐시 버스팅 (이원화)
- `window.AppVersion`(SemVer, `js/shell.js`): **사용자가 승인할 때만** 올린다.
- `window.SiteVersion`(캐시 태그 `YYYYMMDDvN`, `js/shell.js`): 코드를 고칠 때마다 `node tools/version.mjs`로 올린다.
  index.html · share.html의 `?v=`와 `<meta name="build">`는 이 도구가 맞춘다(손으로 고치지 않음). `--check`로 검사.
