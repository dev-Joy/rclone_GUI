---
id: INT-20261229-065653
title: "'다시 비교' 뒤 초점·비교 실패 표시와 창의 이중 스크롤 막대 고치기"
status: done
priority: P2
created: 2026-12-29
updated: 2026-12-29
updated_at: 2026-12-29T06:56:53+09:00
---

# Intent: '다시 비교' 뒤 초점·비교 실패 표시와 창의 이중 스크롤 막대 고치기

## 문제 (Problem)
- P1 초점: 실행 실패·차단 알림의 '다시 비교'(`#run-recompare`)를 키보드로 누르면 단추가 바로 사라지고 초점을 옮기는 코드가 없다. 키보드·스크린 리더 사용자가 있던 자리를 잃는다.
- P2 옛 결과: 마지막 실제 실행 뒤에 돌린 비교가 실패하면 새 비교 오류 대신 옛 실행 결과·오류가 화면에 남는다. 새 오류는 토스트로만 나오고 '자세히'는 볼 곳이 없다. 실행이 실패·차단일 때뿐 아니라 성공·부분·취소일 때도 같다.
- P3 스크롤: 설정처럼 내용이 긴 창에 세로 스크롤 막대가 두 개 보인다.

## 제안 결과 (Proposed outcome)
- R1 '다시 비교'를 누르면 초점이 결과 영역(탭 본문)으로 가고, 비교 중과 끝난 뒤에도 그 자리에 있다.
- R2 비교가 실패하면 그 오류가 결과 영역에 보인다. 그 뒤에 새 실행이 끝나거나 실행 시작이 실패하면 새 실행 쪽이 다시 보인다.
- R3 내용이 긴 창에도 세로 스크롤 막대가 하나만 보인다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: 앱 사용자. R1은 특히 키보드·스크린 리더 사용자.
- 코드: renderer만 해당한다. `src/stores/compare-store.ts`, `src/lib/job-steps.ts`, `src/pages/JobWorkspace.tsx`와 CSS, `src/components/ZBCModal.css`, `src/pages/HistoryDetail.module.css`.
- 테스트: `tests/unit`, `tests/e2e`.
- 문서: `docs/CHANGELOG.md`, `docs/specs/MVP_SPEC.md`, `docs/code-asset-index/COMPONENTS.md`, `docs/works/`.

## 제약 (Constraints)
- `src/main`, `src/preload`, `src/shared` 변경 0. 의존성 추가 0.
- 비교 시작 조건(`canStartCompare`와 실행 중 차단)은 그대로 둔다.
- BUSY로 거부된 비교는 지금처럼 결과를 유지하고 경고 토스트만 띄운다.
- AGENTS.md 1장 안전 규칙과 4장 컨벤션을 지킨다.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: "후속 intent로 등록하고 구현까지 진행해줘" (출처: 대화 요청 2026-12-29)
  - 앞선 질문은 "1~3번을 묶어 후속 intent로 등록할까요?"였고, 1~3번은 INT-20261228-212952의 비차단 후속 과제 가운데 위 세 문제다.
- D-01: 분해 — 그룹 1/1: P1·P2·P3 묶음, 근거: 사용자 지시 / 폐기 대안: 화면 흐름(P1·P2)과 공용 창(P3)으로 분리
- D-02: 초점은 탭 본문 요소(`role="tabpanel"`)로 옮긴다. `tabIndex={-1}`, `preventScroll`을 쓰고 `#run-recompare`에서만 한다 — 근거: 비교 중·성공·실패·BUSY 내내 남아 있는 같은 요소다 / 폐기 대안: `#job-tab-files`(탭 이름만 읽혀 맥락이 약함), `#job-stop`(끝나면 또 사라지고 Enter를 이어 누르면 비교가 멈춤), `#job-compare`(비교 중 disabled)
- D-03: 비교 실패 시각을 저장하고, 실행 시작 실패와 마지막 실행 종료보다 나중일 때만 비교 오류를 보인다. 지금 작업의 오류만 본다 — 근거: 비교 실패 뒤 자동 실행이 끝나면 새 실행 결과가 보여야 한다 / 폐기 대안: 실패 여부(boolean)만 넘기기(새 실행 결과가 옛 비교 오류에 가려짐), 비교 시작 때 run-store의 `last`·`error` 지우기(취소·BUSY 때 돌아갈 결과가 사라짐)
- D-04: 비교 취소(`CANCELED`)는 실패로 보지 않고 지금처럼 이전 실행 결과로 돌아간다 — 근거: 사용자가 스스로 멈춘 것이라 오류로 덮을 이유가 없다 / 폐기 대안: 취소도 비교 오류로 표시
- D-05: 공용 창 본문의 최대 높이를 `calc(100vh - 50px)`로 줄이고 `HistoryDetail`의 국소 규칙을 지운다 — 근거: 원인이 공용 창의 테두리 2px 계산 오차다 / 폐기 대안: dialog에 `overflow: hidden`(오차를 숨기고 낮은 창에서 내용이 잘림), 본문 `max-height: 100%`(dialog 높이가 정해지지 않아 안쪽 스크롤이 깨짐)
- 참조: `src/pages/RunView.tsx:105-116` `#run-recompare` 단추, `:112` `onClick={recompare.onSelect}`
- 참조: `src/pages/JobWorkspace.tsx:229-232` `h_Compare`, `:498` 단추에 넘기는 곳, `:478-483` tabpanel div
- 참조: `src/pages/JobWorkspace.tsx:177-186` `runPanelShown` 호출(비교 오류를 넘기지 않음), `:486` RunView·CompareView 선택
- 참조: `src/lib/job-steps.ts:231-254` `runPanelShown`, `:242` 비교 중이면 false, `:253` 마지막 실행의 status를 보지 않음
- 참조: `src/stores/compare-store.ts:84` 비교 시작 때 오류를 비움, `:97-100` BUSY, `:101` 실패·취소 저장, `:73` 다른 작업으로 가면 오류를 지움
- 참조: `src/stores/run-store.ts:168` 시작 실패 시각 `at: new Date().toISOString()`, `:146-150` 실행이 끝나면 `compare.show(같은 작업)`
- 참조: `src/pages/CompareView.tsx:168-177` 비교 오류 화면
- 참조: `src/shared/schemas/run.ts:95` `finishedAt`은 nullable
- 참조: `src/components/ZBCModal.css:9` dialog `max-height: calc(100vh - 48px)`, `:11` 테두리 1px, `:49` 본문 `max-height: calc(100vh - 48px)`; `src/components/themes/default.css:86-90` 전역 `border-box`
- 참조: `src/pages/HistoryDetail.module.css:8-11` 같은 원인의 국소 수정 `calc(100vh - 50px)`
- 참조: P3은 모달을 처음 만든 `0e9782e`(2026-10-28)부터 있었고, 국소 수정은 `544d101`(2026-12-26)
- 참조: `tests/e2e/job-menu.spec.ts:118-161` 차단 결과의 '다시 비교' E2E, `tests/e2e/auto-history.spec.ts:83-115` `f_ExpectFits`, `tests/e2e/app-harness.ts:152` `openSettings`
- 참조: `tests/unit/job-steps.test.ts:283-358` `runPanelShown`, `tests/unit/renderer/compare-store.test.ts:71-105` 실패·취소·BUSY
- 범위 밖·전제: `#job-compare`를 키보드로 누른 뒤의 초점, `PlanDriftModal`의 '다시 비교' 뒤 초점, 다른 작업에 갔다 오면 비교 오류가 사라지는 것, 실행 기록이 없을 때 취소가 빨간 알림으로 보이는 것, `RemoteConfigEditor`의 `70vh` 안쪽 스크롤, `config-rename-session` 시간 초과, README 데모 GIF, `scripts/` 변경은 하지 않는다.
- 환경·재현: 저장소 HEAD 8067ac4. Windows PowerShell에서 실행한다. P1·P2는 차단·실패한 작업에서 '다시 비교'(P2는 먼저 원본 폴더를 없앰), P3은 설정 창을 열면 보인다. 초점의 실제 위치와 스크롤 픽셀 값은 아직 재지 않았다(코드·캡처로 확인).
- 인계 지시: plan.md Phase 1부터 구현한다. Phase마다 검증을 통과하면 커밋한다.
- 관련 intent: INT-20261228-212952

## 미해결 질문 (Open questions)
- 없음

## 작업 (Tasks)
- [x] T-01 [P2] 비교 실패 표시와 '다시 비교' 뒤 초점 — plan Phase 1 (R1, R2) (2026-12-29)
- [x] T-02 [P2] 공용 창 높이와 문서·전체 검증 — plan Phase 2 (R3, 완료 기준) (depends: T-01) (2026-12-29)

## 결과
- 완료일: 2026-12-29. `다시 비교`·`비교 중지` 뒤 초점, 비교 실패 표시, 긴 창의 이중 스크롤 막대를 고쳤다.
- 단위 1,842·E2E 40·build:win 통과, 정합성 최종 PASS_WITH_NOTES(차단 0건).
- 상세: [result.md](result.md)
