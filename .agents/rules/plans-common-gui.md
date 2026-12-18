# Plans Common GUI 동기화 기록

- 기준 판(처음 따른 판): v0.1.0 (2026-12-14)
- 확인한 판: 아직 없음 — 판 이력으로 항목별 확인을 한 적이 없다. 다음 동기화 때 모든 항목을 묻는다.
- 원본: 홈페이지 저장소의 `sh-standard/plans-common-gui/` (rules/*.md, icons.svg)
- 견본 앱: plans.iseohyun.com (`C:\git\plans`). 이 앱은 견본을 보고 맞추는 쪽이다. WebApp Common GUI 기록은 `common-gui.md`에 따로 둔다.

## 이 앱이 Plans Common GUI와 다르게 한 것

아래는 아직 맞추지 않은 상태다(표준 `overview.md` 「두 앱의 지금 모습」 기준). 동기화 때 항목마다 적용 여부를 정한다.

| 항목 | 이 앱 (2026-12-14) | 까닭 |
| :--- | :--- | :--- |
| 사이드바 | 왼쪽 레일 · 패널 | 아직 맞추지 않음 (`right-sidebar`) |
| 읽기 · 편집 모드 | 없음 | 아직 맞추지 않음 (`read-edit-mode`) |
| 아래 서랍 · 공유 서랍 | 없음. 헤더의 페이지 공유, 고객 공유 화면 `share.html` | 아직 맞추지 않음 (`bottom-sheet` · `share-sheet`) |
| 지도 리모컨 · 손바닥 잠금 | Leaflet 행사 지도, 헤더의 「지도 고정」 | 아직 맞추지 않음 (`map-remote`) |

## 항목별 결정

| 항목 ID | 판 | 결정 | 날짜 | 메모 |
| :--- | :--- | :--- | :--- | :--- |
| no-header-tabs | v0.1.0 | 적용 | 2026-12-14 | 플랜 탭을 레일 칸으로 옮김(커밋 29d8f24). home 한 화면 배치는 아직 |
| timeline-rows | v0.1.0 | 적용 | 2026-12-14 | 일정 화면을 plans 식 타임라인으로(커밋 29d8f24) |
