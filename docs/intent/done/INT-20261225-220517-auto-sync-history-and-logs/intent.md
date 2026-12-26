---
id: INT-20261225-220517
title: 상단 막대 자동 실행 기록 모아보기 및 rclone 로그 열람
status: done
priority: P2
created: 2026-12-25
updated: 2026-12-26
updated_at: 2026-12-25T22:13:31+09:00
---

# Intent: 상단 막대 자동 실행 기록 모아보기 및 rclone 로그 열람

## 문제 (Problem)
- 상단 막대(`TopBar`) 우측에 다음 자동 실행 일정 1개와 일시정지 버튼만 표시되어, 여러 작업에서 앱 내 스케줄러(`scheduler`)와 Windows 작업 스케줄러(`os-scheduler`)로 실행된 자동 동기화 이력과 rclone 로그를 한곳에 모아서 확인할 수 없다(또한 변경 사항 없음 `noop`으로 끝난 자동 실행은 현재 `run_records` DB와 `logs/run-*.log` 파일에 남지 않고 `job.lastRun`만 갱신된다).

## 제안 결과 (Proposed outcome)
- 상단 막대의 자동 실행 영역에 자동 실행 기록 보기 버튼을 추가하여 클릭 시 전체 작업의 자동 실행(`scheduler` + `os-scheduler`) 기록만 모아서 조회하고, 각 실행의 상세 정보와 저장된 `logs/run-*.log` rclone 로그를 바로 열람할 수 있다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 자동 동기화(앱 내 예약·Windows 작업 스케줄러) 사용 사용자; `src/pages/TopBar.tsx`, `src/pages/TopBar.module.css`, `src/lib/history-view.ts`, `src/stores/history-store.ts`, `src/pages/HistoryView.tsx`, `src/pages/HistoryDetail.tsx`, `src/main/store/history-store.ts`, `src/main/services/run-service.ts`, `src/shared/schemas/history.ts`.

## 제약 (Constraints)
- 작업 화면의 단일 작업용 `기록` 탭(`HistoryView.tsx`가 구독하는 `useHistoryStore` 상태 및 `<HistoryDetail />` 모달 마운트)과 스토어 상태·모달이 충돌하지 않아야 하며, 로그 파일에는 `AGENTS.md §1.4`·`§1.6`에 따라 민감 정보나 `rclone.conf` 내용을 노출하지 않고 기존 `retentionDays`(기본 `30`일)·`historyLimit`(기본 `500`건) 보관 정책과 조화되어야 한다.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: 토스트 알림 자동 닫힘 미동작, 비교 후 13분 경과 시 재비교 요구 시점 불명확 및 비교 유효 시간 지정, 상단 다음 자동실행 일정·일시정지 영역의 자동실행 기록 모아보기 및 rclone 로그 확인, sync 시 대상 폴더의 삭제 대상 파일·폴더 미삭제 잔류 원인 확인 및 개선 (출처: 대화 요청) (공통 — INT-20261225-220515)
- D-01: AGENTS.md §1 안전 규칙(spawn/execFile shell: false, run-service.ts spawnTransfer 단일 전송 진입점, command-builder.ts BLOCKED_FLAGS, rclone.conf·실사용자 경로 비노출)을 전 그룹 불변 제약으로 유지한다 — 근거: AGENTS.md §1 예외 없는 안전 계약 준수 / 폐기 대안: 안전 게이트 우회 직접 실행 (공통 — INT-20261225-220515)
- D-02: 분해 — 그룹 3/4(원자 3: 상단 막대 자동 실행 기록 모아보기 및 rclone 로그 열람) 독립 분리, 근거: ① 독립 결과·② 단독 완료 가능·③ 영향 경계(TopBar 및 이력 조회/모달 계층)·④ 의존 0·⑤ 독립 검증 가능 / 폐기 대안: 타 기능과 단일 intent 병합
- D-03: 사전 확인(preflight) 또는 실제 전송(real)이 시작된 자동 실행은 이미 %APPDATA%\\rcloneGUI\\logs\\run-*.log가 생성·연결되므로 기존 run-*.log 및 HistoryDetail 로그 뷰어를 재사용한다 — 근거: run-service.ts:999-1008에서 spawnTransfer 진입 시 clsRunLogFile.open()으로 이미 rclone 로그를 기록 중임 / 폐기 대안: 전송 실행에 대해 별도 중복 로그 수집기 신설
- 참조: `src/pages/TopBar.tsx:65-101` 및 `src/pages/TopBar.module.css:1-62` 상단 막대 우측 `.auto` 영역(`output.autoText` + 자동 실행 일시정지/재개 버튼)
- 참조: `src/lib/history-view.ts:67-83` `filterHistory`(`"auto"`=`scheduler`, `"os"`=`os-scheduler` 분리) 및 `src/lib/history-view.ts:116-127` `nextAutoRunText`
- 참조: `src/shared/schedule.ts:227-238` `nextAutoRun`은 `backend === "app"` 작업만 집계(`backend === "os"`는 `nextRunAt: null`)
- 참조: `src/main/store/db-schema.ts:42-52` `run_records` 테이블, `src/shared/schemas/run.ts:81-116` `zRunRecord`(`trigger: "manual" | "scheduler" | "os-scheduler"`)
- 참조: `src/shared/schemas/history.ts:13-20` `zHistoryListInput`(`jobId` optional) 및 `src/main/store/history-store.ts:103-109` `SQL_LIST_ALL` 전체 작업 최신순 조회 이미 지원
- 참조: `src/stores/history-store.ts:68-86` 단일 전역 스토어(`HistoryView.tsx:64-69, 189` 단일 작업 `기록` 탭과 공유 시 충돌 주의) 및 `src/pages/HistoryDetail.tsx:26-164` 상세/로그 모달
- 참조: `src/main/services/run-service.ts:701-703` 및 `src/main/services/run-service.ts:751-761` 자동 실행 `noop`은 `recorded = false`로 `run_records` 미생성(`job.lastRun`만 갱신)
- 참조: `src/main/services/run-service.ts:999-1008` `spawnTransfer` 진입 시 `clsRunLogFile.open()`으로 `logs/run-*.log` 생성, `src/main/services/log-retention.ts:39-67` `retentionDays`(기본 `30`일)·`historyLimit`(기본 `500`건) 정리
- 범위 밖·전제: 수동 실행(`trigger === "manual"`) 전용 통합 뷰 신설은 범위 밖이며 상단 진입점은 자동 실행(`scheduler`·`os-scheduler`) 모아보기에 집중한다.
- 환경·재현: Windows 데스크톱 Electron + electron-vite + React + TypeScript 앱(WSL/Windows 병행 개발, 검증 명령 pnpm run check 및 pnpm run format:check) (공통 — INT-20261225-220515)
- 인계 지시: `## 미해결 질문`(`noop` 이력 기록 포함 여부 및 비교 단계 로그 생성 여부) 확정 후 `z_skill_intent_to_specplan`으로 SQL/IPC 필터·스토어 분리·모달 구성을 명세화한다.
- 관련 intent: INT-20261225-220515, INT-20261225-220516, INT-20261225-220518

## 미해결 질문 (Open questions)
- [x] 자동 실행 비교 결과 변경 사항이 없었던 경우(noop)도 자동 실행 기록에 남길까요? (권장: noop도 가벼운 요약 이력으로 기록(별도 rclone 로그 파일 생략) + 모달 내 '변경 없음 숨기기' 필터 제공 vs 실제 전송·차단·실패 건만 표시 vs noop 비교 요약 로그 파일까지 별도 생성) → 답변: 변경 없음(noop)도 자동실행 기록에 요약 저장(별도 rclone 로그 파일은 생략) + 모달 내 '변경 없음 숨기기' 필터 제공 (2026-12-25)

## 작업 (Tasks)
- [x] T-01 [P2] 자동 실행 `noop` 요약 레코드 저장 및 단위·통합 테스트 갱신 (2026-12-26)
- [x] T-02 [P2] `zHistoryListInput`·`clsHistoryStore.list` 상수 SQL `triggers` 필터 구현 (2026-12-26)
- [x] T-03 [P2] `history-view.ts` `noop` 상태 및 자동 이력 전용 필터 구현 (depends: T-02) (2026-12-26)
- [x] T-04 [P2] 자동 이력 격리 스토어 및 모달 열림 UI 상태 구현 (depends: T-02, T-03) (2026-12-26)
- [x] T-05 [P2] 상단 `자동 기록` 버튼·모아보기 모달·중첩 상세/로그 뷰 연동 (depends: T-04) (2026-12-26)
- [x] T-06 [P2] Electron E2E·Windows 패키징·CHANGELOG/워크로그 마감 (depends: T-01, T-05) (2026-12-26)

## 결과
- 2026-12-26 완료: 자동 실행 `noop` 요약 이력(`logFile: null`), `history:list` `triggers` 필터(상수 SQL, 스키마 버전 유지), 상단 `자동 기록` 단추·`AutoHistoryModal`(필터 4종, 중첩 상세·로그)과 격리 스토어를 구현하고, 사용자 추가 요청인 상세 창 가로 넘침·이중 스크롤과 목록 열 잘림을 해소했다.
- Windows 검증(`check` 90파일 1,535·`format:check` 409파일·`test:e2e` 30 콘솔 오류 0·`build:win` 0.1.92, `test:int` 80(+19 skip)은 화면 수정 전 실행) 통과, 정합성은 1차 `FAIL`(문서 2건) 수정 후 재판정 `PASS_WITH_NOTES`.
- 상세: [result.md](result.md)
