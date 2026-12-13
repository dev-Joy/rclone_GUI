---
id: INT-011
title: rcloud 참고 UI 전면 리디자인 (표현 계층 현대화)
status: done
priority: P2
created: 2026-12-13
updated: 2026-12-13
updated_at: 2026-12-13T22:07:59+09:00
---

# Intent: rcloud 참고 UI 전면 리디자인 (표현 계층 현대화)

## 문제 (Problem)
- 현재 rcloneGUI 화면은 `src/pages/`에 46개 `.tsx`(레이아웃·뷰·모달)와 대응 CSS Module이 기능별로 누적되며, 밀도·색·컴포넌트 표현이 화면마다 달라 같은 앱 안에서도 시각 규칙이 일관되지 않고 정보 밀도가 낮다.
- 참고 구현 `D:\dev-Joy\rcloud`(동일 개발자의 rclone 데스크톱 앱)는 12~13px 본문·28/30px 표 행·250px 고정 사이드바·상태색 배경/전경 쌍(add/change/delete/same)으로 정리되어 있다. rcloneGUI는 INT-008에서 1차 정렬(13px·상단 막대+250px 목록)을 마쳤으나 토큰 명명·표 행 높이·배지/모달 톤·화면별 여백은 여전히 어긋난다.
- 영향 사용자: 앱을 매일 쓰는 단일 사용자(작성자 본인). 화면마다 다른 밀도 때문에 훑어보는 속도가 떨어진다.

## 제안 결과 (Proposed outcome)
- 모든 화면이 rcloud와 같은 시각 언어(상태색 팔레트, 표 밀도, 여백/타이포 스케일, 모달·배지 톤)로 표시된다.
- 화면 전환과 조작 흐름은 지금과 동일하게 동작한다(기능 100% 보존, 표현만 변경).
- `pnpm run check`·`pnpm run format:check`·`test:e2e`(콘솔 오류 0)가 리디자인 후에도 통과한다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 토큰: `src/components/themes/default.css:8-31`(라이트/다크/data-theme, 22토큰 — `--success/--danger/--warning` + `-weak` 쌍 보유, `--zbc-*` 네임스페이스 아님) ↔ rcloud 동일 파일의 `--zbc-bg/surface/surface-2/border/text/muted/accent` + 상태쌍(add `#1a7f4b`/`#e6f5ec`, change `#b45f06`/`#fdf1e0`, delete `#c62828`/`#fdeaea`, same `#7a8394`/`#eef0f4`).
- 골격: `src/pages/AppLayout.tsx:22-34`(슬롯 props) + `AppLayout.module.css:8-35`(이미 `topbar` + `[250px sidebar | main]` flex — INT-008 반영) ↔ rcloud `src/pages/AppLayout.tsx:120-154`(상단바 1행 + 사이드바|작업화면 flex).
- 공용 컴포넌트: rcloneGUI 11종(`ZBCBadge`·`ZBCButton`·`ZBCCheckbox`·`ZBCDot`·`ZBCField`·`ZBCInput`·`ZBCModal`·`ZBCSelect`·`ZBCTabs`·`ZBCTextarea`·`ZBCToast`) ↔ rcloud 9종. rcloud만 보유: `ZBCTreeTable`(가상 스크롤 트리 그리드, `@tanstack/react-virtual` 사용). rcloneGUI만 보유: `ZBCSelect`·`ZBCTabs`·`ZBCToast`.
- 밀도 기준(rcloud): 본문 13px/1.5(`src/components/ZBC.css:34`), 실사용 12px 우세, 표 머리글 28px·행 30px, 사이드바 250px, radius 6px 우세·모달 10px, 아이콘 라이브러리 0건(유니코드 글리프 `▾▸→✕⋯`).
- 화면군: `src/pages/` 46개 `.tsx` 중 레이아웃·뷰(`AppLayout`·`HomePage`·`TopBar`·`CompareView`·`CompareTable`·`RunView`·`RunStatsGrid`·`HistoryView`·리모트 7종·`SettingsPage`)와 대응 `.module.css` — 모두 표현 계층 변경 대상.

## 제약 (Constraints)
- `AGENTS.md` 1장 안전 규칙 불변: renderer에서 Node API 금지, `contextIsolation`/`sandbox` 유지, rclone 실행 경로(`spawnTransfer`)·IPC 계약(`src/shared/ipc-contract.ts`)·main 프로세스 로직 변경 0건.
- 의존성 신규 도입 금지(사용자 승인 없음) → `@tanstack/react-virtual` 도입하지 않고 기존 `src/lib/virtual-rows.ts`·`src/lib/use-virtual-rows.ts` 재사용.
- 아이콘·폰트·UI 라이브러리 추가 금지(유니코드 글리프·시스템 글꼴 유지, `THIRD_PARTY_NOTICES.md` 변경 없음).
- E2E 셀렉터는 역할·이름·id 기반이므로 유지(화면 구조 변경 시 함께 갱신 금지 — 기능 100% 보존 조건).
- CSS 규약 준수: CSS Module + Cascade Layers(`base < components < layouts < pages`), 공용 `ZBC*` 접두, 페이지 CSS 중첩 들여쓰기, 4칸 공백·큰따옴표·LF.
- 범위 밖: 신규 기능·화면 추가, main/preload 로직 변경, macOS/Linux 대응, rclone 옵션 확장.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: `D:\dev-Joy\rcloud 참고해서 해당 UI처럼 만들고 싶어` — 확정: 전체 화면 일괄 리디자인·기능 100% 보존·P2 (출처: 대화 요청, 2026-11-18).
- D-01: 참고 원본은 `D:\dev-Joy\rcloud`(동일 개발자 프로젝트, UI만 참고) — 근거: 사용자 확정 / 폐기 대안: 외부 디자인 시스템 도입.
- D-02: 기능 100% 보존·표현만 변경 — 근거: 사용자 확정 / IPC 계약·E2E 셀렉터·화면 흐름 불변.
- D-03: 우선순위 P2 — 근거: 사용자 확정(현재 active INT-004보다 후순위).
- D-04: 의존성·아이콘 라이브러리 신규 도입 금지, 기존 자산 재사용 — 폐기 대안: `@tanstack/react-virtual` 도입 후 `ZBCTreeTable` 이식(번들·규약 검증 비용 대비 이득 없음).
- D-05: `ZBCTabs`·`ZBCToast`·`ZBCSelect`는 rcloud에 없지만 유지 — 폐기 대안: rcloud 자체 탭 버튼으로 통합(사용처 12건 재작업 대비 이득 없음).
- 참조: `src/components/themes/default.css:8-31` 22토큰 구조·`-weak` 상태쌍 확인, `src/pages/AppLayout.module.css:8-35` 250px flex 골격 이미 적용(INT-008).
- 범위 밖·전제: INT-008(1세대 UI 정렬)·INT-009/010(diff 뷰어) 완료분 위에서 토큰 명명·표 밀도(28/30px)·배지/모달 톤을 맞춘다. 신규 요소 `ZBCTreeTable`은 이번 범위 밖.
- 환경·재현: Windows x64(Electron)·pnpm, `pnpm run dev`로 화면 대조, rcloud 저장소는 UI 참고용으로만 열람.
- 인계 지시: Spec/Plan Gate(`z_skill_intent_to_specplan`) 통과 후 표현 계층만 수정, 기능 회귀 0 목표.

## 미해결 질문 (Open questions)
- [x] 토큰 네임스페이스: rcloud 값만 이식하고 현행 `--bg/--panel/--accent` 이름을 유지할지, `--zbc-*` 체계로 전면 치환할지 (권장: 값만 이식 — CSS Module 전체 치환은 회귀 위험 대비 이득 낮음) → 답변: 값만 이식 (현행 --bg/--panel/--accent 유지 + 상태쌍 추가) (2026-12-13)
- [x] 레이아웃 골격: 현행 슬롯 `AppLayout` 유지 + rcloud 밀도(250px·28/30px·6~8px 여백) 이식 vs rcloud flex 2열 구조로 교체 (권장: 현행 유지 + 밀도 이식) → 답변: 현행 슬롯 AppLayout 유지 + rcloud 밀도 이식 (2026-12-13)
- [x] rcloud 전용 요소 `ZBCTreeTable`(폴더 트리 표) 도입 여부 — `ZBCDot`은 이미 도입됨(`src/components/ZBCDot.css`) (권장: 트리 표는 별도 후속) → 답변: 이번 범위에서 제외 (별도 후속) (2026-12-13)
- [x] 다크 모드: 현행 `data-theme` 수동 토글 유지 vs rcloud처럼 `prefers-color-scheme` 전용 (권장: 수동 토글 유지) → 답변: 현행 data-theme 수동 토글 유지 (2026-12-13)

## 작업 (Tasks)
- [x] T-01 [P2] 토큰·상태색 팔레트 확장 (`src/components/themes/default.css`) (2026-12-13)
- [x] T-02 [P2] 공용 컴포넌트 톤·밀도 정렬 (`src/components/*.css`, 신규 요소 미확정분 제외) (2026-12-13)
- [x] T-03 [P2] 셸·상단바·사이드바 밀도 정렬 (`src/pages/AppLayout.*`, `HomePage.*`, `TopBar.*`) (2026-12-13)
- [x] T-04 [P2] 비교·실행·이력 화면 표현 정렬 (`CompareView`/`CompareTable`/`RunView`/`HistoryView` 계열) (2026-12-13)
- [x] T-05 [P2] 리모트·설정 화면 표현 정렬 (`RcloneSetupPanel`·`RemoteConfigPanel`·`SettingsPage`) (2026-12-13)
- [x] T-06 [P2] 검증: `pnpm run check`·`format:check`·`test:e2e`(콘솔 오류 0)·`build:win` (2026-12-13)

## 결과
- 2026-12-13 완료: rcloud 시각 언어에 맞춰 총 43개 CSS 파일(`default.css` 1·`ZBC*.css` 7·`src/pages/*.module.css` 35)의 표현 계층을 일괄 정렬하고 금지 경로 변경 0건으로 기능·IPC·E2E 셀렉터를 100% 보존했다.
- Windows PowerShell 전수 검증(`check` 86파일 1,481·`format:check` 398파일·`test:e2e` 25건 콘솔 오류 0·`build:win` 0.1.87)과 Tier 3 2-pass 정합성 검증(20/20·SSOT 13/13·결함 0건, `PASS_WITH_NOTES`)을 통과했다.
- 상세: [result.md](result.md)
