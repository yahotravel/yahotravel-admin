# WebApp Common GUI 동기화 기록

- 기준 판(처음 만들 때 따른 판): v0.5.4 (`css/tokens.css` 머리말 기준)
- 확인한 판: v0.6.3 (2026-12-19)
- 화면 틀: 씀 (레일 · 패널 · 헤더 · 설정 창)
- 원본: 홈페이지 저장소의 `sh-standard/webapp-common-gui/` (rules/*.md, tokens.css, icons.svg)
- 이 앱은 Plans Common GUI도 따른다(`plans-common-gui.md`). 부딪히는 항목은 Plans를 따른다.

## 이 앱이 Common GUI와 다르게 한 것

| 항목 | 이 앱 | 까닭 |
| :--- | :--- | :--- |
| 헤더 탭 | 플랜 화면에서 쓰지 않음. 일정 · 관리자 · 고객정보 · 고객 · 홍보 · 긴급은 플랜 안에서만 보이는 레일 칸 | 사용자 결정(2026-12-14). Plans Common GUI `no-header-tabs`와 같은 방향 |

## 항목별 결정

| 항목 ID | 판 | 결정 | 날짜 | 메모 |
| :--- | :--- | :--- | :--- | :--- |
| install | v0.5.6 | 적용 | 2026-12-19 | 이미 있음 — 매니페스트 · 아이콘 3종 |
| year-view | v0.6.0 | 적용 | 2026-12-19 | 이미 있음 — 달력 1년 보기, 휴대폰 반년 두 줄 |
| map-zoom-pan | v0.6.0 | 적용 | 2026-12-19 | 이미 있음 — 행정구역 보기 휠 · 끌기 · 두 손가락 · +/- |
| map-edge-drawing | v0.6.0 | 적용 | 2026-12-19 | 이미 있음 — 공유 경계 한 번, 1.2px 점 덜기 |
| map-tiles-prefetch | v0.6.0 | 적용 | 2026-12-19 | 이미 있음 — 도로 칸 index.json · 30초 재시도 · online |
| map-offline | v0.6.0 | 적용 | 2026-12-19 | 이미 있음 — 플랜 미리 받기(offline.js) |
| map-pin | v0.6.0 | 적용 | 2026-12-19 | 이미 있음 — 헤더 「지도 고정」 |
| report | v0.5.5 | 해당 없음 | 2026-12-19 | 슬라이드 · 보고서 없음 |
| slide-keys | v0.5.6 | 해당 없음 | 2026-12-19 | 슬라이드 없음 |
| caption-lines | v0.5.7 | 해당 없음 | 2026-12-19 | 슬라이드 없음 |
| speech-words | v0.5.8 | 해당 없음 | 2026-12-19 | 읽어 주기 없음 |
| slide-rate-keys | v0.5.8 | 해당 없음 | 2026-12-19 | 슬라이드 없음 |
| slides-palette | v0.5.9 | 해당 없음 | 2026-12-19 | 슬라이드 없음 |
| item-cards | v0.5.9 | 해당 없음 | 2026-12-19 | 슬라이드 · 보고서 없음 |
| autoplay-scroll-end | v0.5.9 | 해당 없음 | 2026-12-19 | 슬라이드 없음 |
| sentence-dblclick | v0.6.1 | 해당 없음 | 2026-12-19 | 슬라이드 없음 |
| cue-circle | v0.6.1 | 해당 없음 | 2026-12-19 | 슬라이드 없음 |
| native-overlays | v0.5.9 | 해당 없음 | 2026-12-19 | 슬라이드 · 그림 보기 없음 |
| push | v0.5.7 | 해당 없음 | 2026-12-19 | 알림을 보내지 않음 |
| image-viewer | v0.5.5 | 해당 없음 | 2026-12-19 | 그림 크게 보기 없음 |
| icon-change | v0.6.3 | 적용 | 2026-12-19 | 아이콘 주소에 ?v=2 (index · share · 매니페스트). 이미 설치한 폰은 지우고 다시 설치해야 새 아이콘 |
| system-bars | v0.6.2 | 적용 | 2026-12-19 | viewport-fit=cover · safe-area 여백(헤더 · 레일 · 패널 · 맨 아래) · theme-color 를 헤더 바탕(--sunken)에 맞춤 · iOS black-translucent |
| update-notice | v0.5.6 | 적용 | 2026-12-19 | 시작 · 다시 볼 때 · 30분마다 index.html 의 build 를 읽어 새 판이면 아래 띠 「새 버전이 있습니다」(닫으면 그 판은 다시 안 물음) |
| container-breakpoints | v0.6.0 | 적용 | 2026-12-19 | 지도와 목록 나란히/위아래를 본문 상자 폭(@container body, 900px = Shell.BP.side)으로. 헤더 「지도 고정」은 ResizeObserver 가 붙이는 .app.stacked 로. 레일 · 패널 960px 는 창 폭. version.mjs --check 가 @container 값도 검사 |
| overview-screen | v0.6.0 | 적용 | 2026-12-19 | 행사 화면(#/events)이 이 구성. 지역 · 고른 항목을 주소(?region= · ?item=)에 담고, 달을 바꿀 때만 방문 기록(pushState), 달을 옮겨도 지역 유지 |
| schedule-layers | v0.6.0 | 적용 | 2026-12-19 | 달력의 층 = 플랜 · 한국 공휴일 · 일본 공휴일(켜고 끔 기억은 이미 있음). 화면 아래 층별 출처 줄을 더함. 행사 화면은 이미 출처 줄 있음 |
