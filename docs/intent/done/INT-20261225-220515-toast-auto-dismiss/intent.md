---
id: INT-20261225-220515
title: 토스트 알림 자동 닫힘 지원
status: done
priority: P2
created: 2026-12-25
updated: 2026-12-26
updated_at: 2026-12-25T22:12:08+09:00
---

# Intent: 토스트 알림 자동 닫힘 지원

## 문제 (Problem)
- 토스트 알림(`ZBCToast`)이 표시된 뒤 자동으로 닫히는 타이머가 없어, 저장·비교·실행 완료 알림이 뜰 때마다 사용자가 매번 `×` 닫기 버튼을 직접 클릭해 닫아야 한다(`MAX_TOASTS = 5` 초과 전까지 화면 상단 중앙에 계속 유지됨).

## 제안 결과 (Proposed outcome)
- 토스트 알림이 심각도 정책에 따라 일정 시간 뒤 자동으로 소멸하여 반복적인 수동 닫기 클릭 없이 알림이 정리되며, 사용자가 원할 때 수동(`×`)으로도 즉시 닫을 수 있다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 데스크톱 앱 전체 사용자; `src/stores/toast-store.ts`, `src/components/ZBCToast.tsx`, `src/components/ZBCToast.css`, `src/pages/HomePage.tsx`, `tests/e2e/app-harness.ts`.

## 제약 (Constraints)
- `<dialog>` 모달 위 Top-layer 재승격(`popover="manual"`) 동작과 `aria-live="polite"` 접근성을 깨뜨리지 않아야 하며, E2E 하네스(`tests/e2e/app-harness.ts:171-175` `dismissToasts`) 클릭 레이스가 발생하지 않도록 타이머·정리 로직이 안전해야 한다.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: 토스트 알림 자동 닫힘 미동작, 비교 후 13분 경과 시 재비교 요구 시점 불명확 및 비교 유효 시간 지정, 상단 다음 자동실행 일정·일시정지 영역의 자동실행 기록 모아보기 및 rclone 로그 확인, sync 시 대상 폴더의 삭제 대상 파일·폴더 미삭제 잔류 원인 확인 및 개선 (출처: 대화 요청)
- D-01: AGENTS.md §1 안전 규칙(spawn/execFile shell: false, run-service.ts spawnTransfer 단일 전송 진입점, command-builder.ts BLOCKED_FLAGS, rclone.conf·실사용자 경로 비노출)을 전 그룹 불변 제약으로 유지한다 — 근거: AGENTS.md §1 예외 없는 안전 계약 준수 / 폐기 대안: 안전 게이트 우회 직접 실행
- D-02: 분해 — 그룹 1/4(원자 1: 토스트 알림 자동 닫힘) 독립 분리, 근거: ① 독립 결과·② 단독 완료 가능·③ 영향 경계(toast-store·ZBCToast 한정)·④ 의존 0·⑤ 독립 검증 가능 / 폐기 대안: 타 기능 개선과 단일 거대 intent로 병합
- 참조: `src/stores/toast-store.ts:10-33` `typToastLevel = "info" | "success" | "warning" | "error"`, `MAX_TOASTS = 5`, `push`·`dismiss(id)`만 있고 자동 닫힘 타이머 없음
- 참조: `src/components/ZBCToast.tsx:25-30` `LEVEL_LABEL`(`info`/`success`/`warning`/`error`) 정의 및 `src/components/ZBCToast.tsx:44-91` `popover="manual"` Top-layer 재승격·수동 닫기 버튼 렌더링
- 참조: `src/components/ZBCToast.css:26-40` 기본 `.zbcToastItem`과 `[data-level="error"]` 색상 스타일 정의
- 참조: `src/pages/HomePage.tsx:64-66` 토스트 스토어 구독, `src/pages/HomePage.tsx:112` `onAppNotify` 자동 실행 알림 연결, `src/pages/HomePage.tsx:179` `<ZBCToast>` 마운트
- 참조: `tests/e2e/app-harness.ts:171-175` `dismissToasts(page)` 루프 클릭 및 `tests/e2e/app-harness.ts:189` `createJob` 저장 토스트 검증
- 범위 밖·전제: OS 네이티브 `Notification`(창 비포커스·숨김·헤드리스 시 발송) 동작 변경은 범위 밖이며 앱 내 `ZBCToast`에 한정한다.
- 환경·재현: Windows 데스크톱 Electron + electron-vite + React + TypeScript 앱(WSL/Windows 병행 개발, 검증 명령 pnpm run check 및 pnpm run format:check)
- 인계 지시: `## 미해결 질문` 확정 후 `z_skill_intent_to_specplan`으로 심각도별 타이머(호버 일시정지·언마운트 정리·E2E 안정성 포함) 명세(`spec.md`·`plan.md`)를 작성한다.
- 관련 intent: INT-20261225-220516, INT-20261225-220517, INT-20261225-220518

## 미해결 질문 (Open questions)
- [x] 토스트 심각도별 자동 닫힘 정책을 어떻게 적용할까요? (권장: info·success 4초, warning 8초 뒤 자동 닫힘 및 error는 수동 닫기 유지 vs 모든 심각도 자동 닫힘) → 답변: info·success는 4초, warning은 8초 뒤 자동 닫힘 / error는 수동 닫기 유지 (2026-12-25)

## 작업 (Tasks)
- [x] T-01 [P2] toast-store.ts 심각도별 자동 닫힘 정책·순수 타이머 컨트롤러 및 toast-store.test.ts 단위 테스트 구현 (2026-12-26)
- [x] T-02 [P2] ZBCToast.tsx 타이머 생명주기·호버/포커스 일시정지 연동 및 popover="manual"·접근성 유지 (depends: T-01) (2026-12-26)
- [x] T-03 [P2] app-harness.ts dismissToasts 자동 닫힘 경합 방어 및 Electron E2E 자동 소멸 검증 (depends: T-02) (2026-12-26)
- [x] T-04 [P2] 전체 검증(check·format:check·test:e2e·build:win) 및 CHANGELOG·docs/works/ 기록 (depends: T-03) (2026-12-26)

## 결과
- 2026-12-26 완료: `toast-store.ts` 심각도별 자동 닫힘 정책(`info`·`success` 4초, `warning` 8초, `error` 수동 유지) 및 순수 타이머 컨트롤러와 `ZBCToast.tsx` 호버/포커스 일시정지·언마운트 정리를 구현하고, `dismissToasts` E2E 경합 방어 및 단위 17건·E2E 자동 소멸 검증을 추가했다.
- Windows PowerShell 전수 검증(`check` 89파일 1,513·`format:check` 403파일·`test:e2e` 27/27 콘솔 오류 0·`build:win` 0.1.89)과 정합성 검증 1-pass `PASS`(26/26 요구 ID·13/13 SSOT)를 통과했다.
- 상세: [result.md](result.md)
