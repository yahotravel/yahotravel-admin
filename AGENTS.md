# yahotravel-admin — 에이전트 안내 (어느 AI 도구로 열어도 먼저 읽는 문서)

야호트래블 행사 관리 웹앱(admin.yahotravel.co.kr). 순수 HTML · JS · CSS, 빌드 없음, GitHub Pages 배포, 백엔드 Supabase.
응답 · 주석 · 화면 글은 한국어로 쓴다.

## 따르는 표준 (SH Standard — iseohyun.com)

화면 · 동작 · 검사는 아래 표준을 기준으로 한다. 이 앱의 코드보다 표준이 우선이고, 표준과 다르게 하려면 사용자에게 묻고
그 결정을 `.agents/rules/`의 기록에 남긴다.

| 표준 | 로컬 원본 (우선) | 공개본 (로컬이 없을 때) | 이 앱의 기록 |
| :--- | :--- | :--- | :--- |
| WebApp Common GUI | `C:\git\html\sh-standard\webapp-common-gui\` | https://iseohyun.com/sh-standard/webapp-common-gui/rules/changes.md | `.agents/rules/common-gui.md` |
| Plans Common GUI (WebApp 위에 얹는 덧판) | `C:\git\html\sh-standard\plans-common-gui\` | https://iseohyun.com/sh-standard/plans-common-gui/rules/changes.md (2026-12-14 현재 아직 공개 전) | `.agents/rules/plans-common-gui.md` |
| 코드 전수 검사 기준 | `C:\git\html\sh-standard\full-code-review-checklist.md` | https://iseohyun.com/sh-standard/full-code-review-checklist.md | — |
| 서비스 개시 체크리스트 | `C:\git\html\sh-standard\service-launch\` | https://iseohyun.com/sh-standard/service-launch/intro.md | — |

- **두 GUI 묶음이 부딪히면 Plans Common GUI를 따른다** (예: 헤더 탭을 두지 않음, 사이드바 위치).
- **견본 앱은 plans.iseohyun.com** (저장소 `C:\git\plans`). 화면을 어떻게 만들지 애매하면 그 앱의 동작을 본다.
  이 앱은 견본을 「보고 맞추는」 쪽이다. 표준 문서 자체는 이 저장소에서 고치지 않는다.
- 화면(레일 · 패널 · 헤더 · 설정 · 지도 · 타임라인 · 달력 · 아이콘)을 고치기 전에 해당 규칙 문서(`rules/*.md`)를 읽는다.
  문서 지도: Plans는 `plans-common-gui/rules/overview.md`, WebApp은 `webapp-common-gui/rules/screen.md`부터.
- 새 판을 받아 올 때(「common gui 동기화」): 두 판 이력(`rules/changes.md`)을 모두 보고, 새 항목마다 적용 여부를 사용자에게
  물은 뒤 `.agents/rules/`의 두 기록을 따로 고친다. Claude Code에서는 `common-gui-sync` 스킬이 이 절차다.

## 이 앱의 규칙

- 구조 · 버전 · 데이터 규칙: `.agents/rules/project_architecture.md`
- 커밋은 사용자가 확인하고 요청할 때만, `git push`는 사용자가 명시적으로 말할 때만 한다.
- 커밋 전에 `node tools/version.mjs --check`와 바뀐 js의 `node --check`를 통과시킨다 (CI도 같은 검사를 한다).
