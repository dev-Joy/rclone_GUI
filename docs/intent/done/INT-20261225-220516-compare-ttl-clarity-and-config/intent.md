---
id: INT-20261225-220516
title: 비교 결과 유효 시간 기준 명확화 및 설정 접근성 개선
status: done
priority: P2
created: 2026-12-25
updated: 2026-12-26
updated_at: 2026-12-25T22:12:56+09:00
---

# Intent: 비교 결과 유효 시간 기준 명확화 및 설정 접근성 개선

## 문제 (Problem)
- 비교 후 `13분` 정도 지나 다시 비교하라는 안내(`PLAN_STALE`)가 뜰 때 비교 시작 시점 기준인지 완료 시점 기준인지 화면 문구만으로 알기 어렵고, 대용량 파일 동기화 사용자가 유효 시간을 조정하려 해도 기존 설정(`SettingsPage.tsx:87-93`의 `"비교 결과 유효 시간(분)"`, 기본값 `10`분, 범위 `1~1440`)의 존재와 위치를 작업 화면에서 바로 찾기 어렵다.

## 제안 결과 (Proposed outcome)
- 작업 화면과 만료 안내에서 비교 유효 시간이 **비교 완료 시점** 기준임을 명확히 안내하고, 유효 시간 설정(기본값 조정·만료 배너에서 설정 바로 열기 등 확정 범위)을 직관적으로 확인·변경할 수 있다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 대용량 폴더 비교·수동 동기화 사용자; `src/main/services/compare-service.ts`, `src/shared/defaults.ts`, `src/shared/schemas/settings.ts`, `src/lib/settings-form.ts`, `src/pages/SettingsPage.tsx`, `src/lib/compare-view.ts`, `src/lib/run-view.ts`, `src/lib/job-steps.ts`, `src/pages/JobWorkspace.tsx`, `src/lib/use-run-flow.ts`.

## 제약 (Constraints)
- 기존 SQLite `settings` 테이블 저장 JSON(`1~1440` 정수)과의 하위 호환을 100% 유지해 `zSettings.safeParse` 실패로 인한 `settings_unreadable` 초기화가 절대 발생하지 않아야 하며, 수동 실제 실행의 `requirePlan` 계획 토큰 검증 계약을 훼손하지 않는다.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: 토스트 알림 자동 닫힘 미동작, 비교 후 13분 경과 시 재비교 요구 시점 불명확 및 비교 유효 시간 지정, 상단 다음 자동실행 일정·일시정지 영역의 자동실행 기록 모아보기 및 rclone 로그 확인, sync 시 대상 폴더의 삭제 대상 파일·폴더 미삭제 잔류 원인 확인 및 개선 (출처: 대화 요청) (공통 — INT-20261225-220515)
- D-01: AGENTS.md §1 안전 규칙(spawn/execFile shell: false, run-service.ts spawnTransfer 단일 전송 진입점, command-builder.ts BLOCKED_FLAGS, rclone.conf·실사용자 경로 비노출)을 전 그룹 불변 제약으로 유지한다 — 근거: AGENTS.md §1 예외 없는 안전 계약 준수 / 폐기 대안: 안전 게이트 우회 직접 실행 (공통 — INT-20261225-220515)
- D-02: 분해 — 그룹 2/4(원자 2: 비교 결과 유효 시간 기준 안내 및 설정 개선) 독립 분리, 근거: ① 독립 결과·② 단독 완료 가능·③ 영향 경계(비교 만료 판정·안내·안전 설정 한정)·④ 의존 0·⑤ 독립 검증 가능 / 폐기 대안: 타 기능과 단일 intent 병합
- D-03: 비교 타임스탬프(createdAt) 기록 시점은 이미 비교 완료 직후(compare-service.ts:451)이므로 코어 타이밍 기록 위치는 유지하고 UI 기준 문구와 설정 경험 개선에 집중한다 — 근거: lsjson·diffFileLists 완료 직후 createdAt이 찍혀 비교 소요 시간 동안 만료가 흐르지 않음을 코드로 검증함 / 폐기 대안: 비교 타임스탬프 생성 시점 재설계
- 참조: `src/shared/defaults.ts:39` `createDefaultSettings().safety.compareMaxAgeMinutes = 10` 기본값 `10`분(`600,000 ms`)
- 참조: `src/shared/schemas/settings.ts:33` `compareMaxAgeMinutes: z.number().int().min(1).max(1440)` 및 `src/lib/settings-form.ts:32, 48` `1~1440` 정수 검증
- 참조: `src/pages/SettingsPage.tsx:87-93` `#settings-safety-compareMaxAgeMinutes`(`"비교 결과 유효 시간(분)"`) 입력 필드 이미 존재
- 참조: `src/main/services/compare-service.ts:313-319` `clsCompareService.requirePlan`의 `ageMs > settings.safety.compareMaxAgeMinutes * 60_000` 검사 및 `PLAN_STALE` 오류 반환
- 참조: `src/main/services/compare-service.ts:451` `lsjson` 목록 수집 및 `diffFileLists` 완료 직후 비교 완료 시점에 `createdAt` 기록
- 참조: `src/lib/compare-view.ts:197-209` `compareStaleReason`, `src/lib/run-view.ts:68-72` `canStartRun`, `src/lib/job-steps.ts:144-146` 안내 문구
- 참조: `src/pages/JobWorkspace.tsx:57` `STALE_TICK_MS = 30_000` 30초 주기 갱신 및 `src/pages/JobWorkspace.tsx:93`, `src/lib/use-run-flow.ts:64` 폴백 `?? 10`
- 범위 밖·전제: 자동 실행(`compareForAuto`)은 같은 실행 안에서 즉시 새 비교 결과를 만들어 실행하므로 수동 비교 유효 시간 설정의 영향을 받지 않는다.
- 환경·재현: Windows 데스크톱 Electron + electron-vite + React + TypeScript 앱(WSL/Windows 병행 개발, 검증 명령 pnpm run check 및 pnpm run format:check) (공통 — INT-20261225-220515)
- 인계 지시: `## 미해결 질문`(기본값 상향·무제한 허용 여부·설정 바로가기 범위) 확정 후 `z_skill_intent_to_specplan`을 실행한다.
- 관련 intent: INT-20261225-220515, INT-20261225-220517, INT-20261225-220518

## 미해결 질문 (Open questions)
- [x] 비교 결과 유효 시간 개선 범위를 어디까지 적용할까요? (권장: 기본값 30분 상향 + '비교 완료 후 N분 유효' 완료 시각 기준 명시 및 만료 안내에서 [설정 열기] 바로가기 추가(1~1440분 유지) vs '제한 없음(0)' 허용 포함 vs 기본값 10분 유지·문구만 보강) → 답변: 기본값을 30분으로 상향 + '비교 완료 후 N분 유효' 명시 및 만료 안내에 [설정 열기] 바로가기 추가(1~1440분 유지) (2026-12-25)

## 작업 (Tasks)
- [x] T-01 [P2] 기본값 `30`분 상향, 렌더러 폴백 `?? 10` 일원화 및 기존 저장 설정 하위 호환 보장 (`FR-1`, `FR-6`) (2026-12-26)
- [x] T-02 [P2] 시간 만료 판별 분리(`isCompareAgeExpired`) 및 비교 완료 시점 기준 문구 일관화 (`FR-2`, `FR-3`, `FR-5`) (2026-12-26)
- [x] T-03 [P2] 설정 모달 필드 포커스(`ui-store`·`SettingsPage`) 및 작업 화면 하단 유효 시간·만료 배너 `[설정 열기]` 연결 (`FR-2`, `FR-4`, `FR-5`) (2026-12-26)
- [x] T-04 [P2] 단위·E2E 테스트 갱신/보강, Windows 빌드 확인 및 프로젝트 문서 동기화 (`AC-1`~`AC-7`) (2026-12-26)

## 결과
- 2026-12-26 완료: `compareMaxAgeMinutes` 기본값 30분 상향·폴백 `?? 10` 3곳 제거(기존 저장값 하위 호환 유지), `isCompareAgeExpired` 분리·비교 완료 시점 기준 문구 일관화, 만료 배너 `[설정 열기]` → `#settings-safety-compareMaxAgeMinutes` 포커스 연동 및 단위·E2E·문서 동기화를 완료했다.
- Windows PowerShell 전수 검증(`format:check` 404파일·`check` 89파일 1,520·`test:int` 79(+19 skip)·`test:e2e` 29/29 콘솔 오류 0·`build:win` 0.1.91) 및 정합성 검증 1-pass `PASS`(요구 ID 23/23·SSOT 13/13)를 통과했다.
- 상세: [result.md](result.md)
