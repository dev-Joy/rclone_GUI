---
id: INT-20261228-212952
title: AI 특유의 장식 제거와 UI/UX 사용성 개선
status: done
priority: P2
created: 2026-12-28
updated: 2026-12-29
updated_at: 2026-12-28T21:29:52+09:00
---

# Intent: AI 특유의 장식 제거와 UI/UX 사용성 개선

## 문제 (Problem)
- 앱 사용자가 AI가 만든 티가 나는 장식과 약한 정보 위계 때문에 중요한 경고와 주요 동작을 알아보기 어렵다.
- 왼쪽 색 띠: `border-left: 3px`가 CSS 18개 파일 25곳에 있다. 사이드바 선택 항목도 왼쪽 띠(`box-shadow: inset 3px 0 0 var(--accent)`)로 표시한다.
- 경고 과다 강조: 경고 하나에 테두리·색 띠·배경색을 함께 써서 중요한 경고가 묻힌다.
- 같은 모양의 다른 역할: 알약 모양 `border-radius: 999px`가 5곳이고, 필터·전환·일반 버튼이 같은 모양이라 역할이 구분되지 않는다.
- 약한 글자 위계: 전체 CSS에서 `font-size: 12px`가 155곳, 14px 이상이 9곳이다.
- 위험 동작 상시 노출: 가끔 쓰는 작업 '삭제'가 빨간 채움 버튼으로 늘 보인다.
- 문자·이모지 아이콘: `📁 ▾ ▸ ⋯ ↑ ↓`와 정렬 `▲▼`를 아이콘으로 쓴다.
- 동작 없는 요소: '보기' 선택 상자는 선택지가 '상태별' 하나뿐이고 동작이 없다.

## 제안 결과 (Proposed outcome)
- R1 색 띠 제거: 왼쪽 색 띠가 0곳이다. 사이드바 선택 항목은 줄 전체 배경색으로 표시한다(시안은 `--accent-weak`).
- R2 알림 통일: 공용 컴포넌트 하나로 통일한다. 안내·경고·성공은 상자 없이 상태 아이콘+글자, 오류와 삭제 경고만 연한 배경(`--danger-weak`)으로 보이고 테두리는 없다.
- R3 필터·상태·전환
  - 필터 칩은 알약·상태 배경색 대신 아이콘+이름+개수로 보이고, 켠 것은 중립 배경이다.
  - 표의 상태는 배지 대신 아이콘+색 글자다. 색만으로 상태를 구분하지 않는다.
  - 트리/평면 전환은 6px 모서리의 중립 전환 버튼, 모두 펼치기/접기는 테두리 없는 글자 버튼이다.
- R4 작업 헤더: '편집'과 ⋯만 둔다. ⋯ 메뉴에는 복제·미리보기 실행·비교 명령 복사·동기화 명령 복사·구분선·작업 삭제…(빨간 글자)를 둔다. 삭제 확인 모달은 그대로 뜬다.
- R5 '보기' 선택 상자와 라벨이 없다.
- R6 아이콘: 문자·이모지 아이콘이 내장 SVG 선 아이콘(16px, `currentColor`) 한 벌로 바뀐다.
- R7 글자 위계: 작업 제목 18px, 사이드바 경로·하위 문구 12px, 묶음 제목의 자간(`letter-spacing`) 제거. 상단 rclone 상태는 알약 대신 글자로 보이고, 누르면 설정이 열리는 동작은 유지한다.
- R8 실행 실패 화면: 제목·원인·시작 시각 옆에 '다시 비교' 버튼이 있다. 기존 비교 시작 조건을 그대로 따른다.
- R9 시안에 없는 화면(설정·모달·기록 등)에도 같은 규칙을 적용한다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: 앱 사용자.
- 코드: renderer만 해당한다. `src/components`, `src/pages`, 필요 시 `src/lib`.
- E2E: `tests/e2e/smoke.spec.ts` 수정 필요, `tests/e2e/compare-copy.spec.ts` 확인 필요(위치는 아래 참조).
- 확인 도구: `scripts/dev/drive-app.mjs`가 헤더의 복제·삭제 버튼을 직접 누른다(위치는 아래 참조).
- 문서: `docs/CHANGELOG.md`, 필요 시 `USER_GUIDE.md`.

## 제약 (Constraints)
- 화면 배치, 동기화 버튼 문구, 삭제 확인 절차와 확인란은 변경 금지.
- AGENTS.md 1장 안전 규칙 유지: 실행·삭제 판정 로직, main·IPC 변경 없음.
- 외부 아이콘 라이브러리·의존성 추가 없음.
- AGENTS.md 4.3~4.5 규칙 준수(ZBC 접두사, `ZBC.css` `@import`, CSS layer).
- 라이트·다크 모두 지원.
- 표 행 높이 30px 유지: `CompareTable.tsx`의 `ROW_HEIGHT`와 맞아야 한다.
- 접근성 유지: role, `aria-live`, `aria-pressed`, 키보드 초점.
- `모두 펼치기` 버튼 이름 유지: E2E가 이 이름으로 찾는다.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: "AI 특유의 디자인이 보여 왼쪽 border에만 색이 칠해졌다던가 그런 특유의 AI UI/UX를 제거하고 사용하기 좋게 UI/UX 개선할 방법이 있을까?" (출처: 대화 요청 2026-12-28)
  - 이후 질문 카드 4건에 답했고, 시안을 본 뒤 "바뀐 시안이 마음에 들어"라며 intent 생성을 요청했다.
- D-01: 범위는 모양+버튼 위계 — 근거: 색 띠는 모양 문제지만 버튼 문제는 배치까지 바꿔야 풀린다 / 폐기 대안: 모양만, 화면 구조까지 재설계
- D-02: 알림은 아이콘+글자 중심 — 근거: 색 면적을 줄여야 심각한 오류가 눈에 띈다 / 폐기 대안: 연한 배경 상자, 옅은 회색 테두리 상자
- D-03: 시안 확인 후 intent 등록 — 근거: 모양은 실제로 보면 생각이 바뀌기 쉬워 시안을 먼저 보는 편이 재작업이 적다 / 폐기 대안: 바로 등록, 정리만
- D-04: rcloud 모양(INT-008·INT-011)과 충돌하면 사용성 우선 — 근거: 목표가 '사용하기 좋게'이므로 기능 없는 요소를 남기면 목표와 어긋난다 / 폐기 대안: rcloud 모양 우선
- D-05: 분해 — 그룹 1/1: 알림·버튼·아이콘 등 전체 묶음, 근거: 공용 아이콘·알림 컴포넌트 의존과 같은 파일 변경(④③) / 폐기 대안: 알림/버튼/아이콘별 분리
- 참조: 승인된 시안 https://claude.ai/artifact/E6JwFxwkEdddEJ6XCekaS8 — 비공개(소유자만 열람), `read_artifact`로 읽을 수 있음. 현재/개선 전환, 화면 3개(비교 결과·실행 실패·삭제 확인). 파일·경로·수치는 예시
- 참조: `border-left: 3px` 25곳(모두 `src/pages/`)
  - `CompareView.module.css:18,61`
  - `DeleteConfirmModal.module.css:52`
  - `DryRunSummary.module.css:14`
  - `ExcludeChangeConfirmModal.module.css:30,57`
  - `HistoryDetail.module.css:23,61,76`
  - `HomePage.module.css:27`
  - `JobActivityBar.module.css:14`
  - `JobEditor.module.css:39`
  - `OnboardingBanner.module.css:14`
  - `PathField.module.css:36`
  - `PlanDriftModal.module.css:22`
  - `RemoteAuthModal.module.css:75`
  - `RemoteBookmarksPanel.module.css:98`
  - `RemoteConfigEditor.module.css:32`
  - `RemoteConfigPanel.module.css:101`
  - `RemoteDeleteModal.module.css:67`
  - `RemoteRenameModal.module.css:92`
  - `RunView.module.css:19,33,73,88`
- 참조: `src/pages/JobSidebar.module.css:169` 사이드바 선택 항목의 `box-shadow: inset 3px 0 0 var(--accent)`
- 참조: `src/pages/RunView.module.css:84` 부근, 경고에 테두리·색 띠·배경색을 함께 쓰는 예
- 참조: `border-radius: 999px` 5곳 — `src/components/ZBCTabs.css:53`, `src/pages/CompareToolbar.module.css:28,116,153`, `src/pages/TopBar.module.css:22`
- 참조: `src/pages/JobWorkspace.tsx:316` 부근, 작업 '삭제' 빨간 채움 버튼
- 참조: 문자·이모지 아이콘 — `CompareTree.tsx:51,152`, `JobSidebar.tsx:252`, `FileDiffModal.tsx:491,500`, `CompareHead.tsx:52`, `JobWorkspace.tsx:325`의 ⋯ (모두 `src/pages/`)
- 참조: `src/pages/CompareToolbar.tsx:45` `VIEW_OPTIONS`, `:92` `id="compare-view"` — `#compare-view`를 쓰는 테스트는 없음
- 참조: `src/pages/CompareTable.tsx:37` `ROW_HEIGHT = 30`
- 참조: `tests/e2e/smoke.spec.ts:185,194` 복제 버튼을 헤더에서 직접 누름(수정 필요)
- 참조: `tests/e2e/compare-copy.spec.ts:47-48` ⋯ 메뉴를 사용(확인 필요)
- 참조: `tests/e2e/compare-tree.spec.ts:81,88`, `tests/e2e/compare-virtual.spec.ts:117` `모두 펼치기` 버튼 이름을 사용
- 참조: `scripts/dev/drive-app.mjs:703,766,787` 헤더의 '복제' 비활성 확인과 '복제'·'삭제' 클릭(intent 작성 중 확인)
- 범위 밖·전제: 화면 구조 재설계, 파일 내용 비교 화면의 diff 색·밑줄 표현, 새 기능은 하지 않는다.
- 환경·재현: 저장소 HEAD dd260aa. `test:e2e`·`build:win`은 Windows PowerShell에서 실행. 완료 기준은 AGENTS.md 6장(check, format:check, test:e2e, build:win, CHANGELOG, works)
- 인계 지시: 구현 전 `z_skill_intent_to_specplan`을 실행한다. 시안을 기준으로 하되 실제 코드·토큰을 우선 확인한다.

## 미해결 질문 (Open questions)
- 없음

## 작업 (Tasks)
- [x] T-01 [P2] 공용 부품 — plan Phase 1 (R2, R4, R6) (2026-12-28)
- [x] T-02 [P2] 색 띠 제거·알림 통일 — plan Phase 2 (R1, R2, R9) (depends: T-01) (2026-12-29)
- [x] T-03 [P2] 작업 화면 정리 — plan Phase 3 (R3~R8) (depends: T-02) (2026-12-29)
- [x] T-04 [P2] 문서·전체 검증 — plan Phase 4 (완료 기준) (depends: T-03) (2026-12-29)

## 결과
- 완료일: 2026-12-29. 왼쪽 색 띠를 모두 없애고 알림을 아이콘+글자 부품으로 통일했으며, 작업 화면의 버튼·상태 표시·글자 위계를 정리했다.
- 단위 1,837·E2E 37·drive-app 115 통과, 정합성 2-pass 최종 PASS_WITH_NOTES(차단 0건). 비차단 후속 과제는 남겼다.
- 상세: [result.md](result.md)
