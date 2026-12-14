---
id: INT-20261213-214800
title: sync 실행 시 대상 폴더 삭제 대상 미삭제 원인 규명 및 대응
status: done
priority: P2
created: 2026-12-13
updated: 2026-12-14
updated_at: 2026-12-13T21:59:40+09:00
---

# Intent: sync 실행 시 대상 폴더 삭제 대상 미삭제 원인 규명 및 대응

## 문제 (Problem)
- sync 실행 시 대상 폴더에서 삭제되어야 할 파일이나 폴더가 지워지지 않고 남아, 사용자가 대상 폴더 전체를 수동 삭제한 뒤 다시 sync해야 정상화되는 현상이 발생한다.
- 원인이 rclone 자체 동작/제약인지 rcloneGUI의 명령 생성·비교·실행 로직 결함인지 확인되지 않았다.
- 영향 사용자: rcloneGUI로 sync 작업을 반복 실행하는 사용자.

## 제안 결과 (Proposed outcome)
- 임시 폴더 기반 비교 테스트(안전 규칙 유지 조건 vs 미적용 조건 2회 비교) 및 코드 분석으로 대상 폴더 삭제 대상 잔류 원인을 rclone 자체 동작 vs rcloneGUI 결함으로 규명한다.
- rcloneGUI 결함이면 해당 결함을 수정해 sync 시 삭제 대상이 정상 삭제되도록 한다.
- rclone 자체 동작 특성(IO 오류 시 삭제 생략, 제외 패턴 매칭과 `--delete-excluded` 차단, `--max-delete` 한도 초과 exit 7, 빈 폴더 잔류 등)이면 사용자가 원인을 바로 파악하고 대응할 수 있는 안내·대응 기능을 구현한다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 영향 사용자: rcloneGUI로 sync 작업을 반복 실행하는 사용자.
- 영향 모듈: `src/main/rclone/command-builder.ts`, `src/main/services/compare-service.ts`, `src/main/services/run-service.ts`, `src/main/services/job-context.ts`, `src/main/parsers/run-output.ts`, `src/main/parsers/log-parser.ts`, `src/shared/diff-engine.ts`, `src/shared/run-plan.ts`, `src/shared/run-gates.ts`, `src/shared/exclude-patterns.ts`, 실행/이력 화면, `docs/knowhow/rclone-notes.md`.

## 제약 (Constraints)
- 제품 코드의 `AGENTS.md` 안전 규칙 1~6 준수(실제 전송은 `run-service.ts`의 `spawnTransfer` 한 곳 유지, 테스트 결과를 확인하기 전까지 위험 옵션 차단 목록 임의 완화 금지, 테스트·예제·로그에 실제 사용자 경로 및 `rclone.conf` 내용 금지, 임시 폴더만 사용).
- 새로 확인된 rclone 동작은 `docs/knowhow/rclone-notes.md`에 기록(날짜·rclone 버전·OS·명령·결과·앱에 준 영향).

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: "내가 계속 써보고 있는데 대상 폴더에 삭제 대상이 지워지지 않는 경우가 있어서 파일이나 폴더가 남아서 대상 폴더를 다 지워 버리고 다시 sync하면 되는 경우가 있었어. rclone 자체의 문제인지 내가 만든 rclone GUI 문제인지 확인은 못했어" (출처: 대화 요청) / 선택된 제안 결과: "(a) 원인 규명(rclone 자체 동작 vs rcloneGUI 결함) 후, GUI 문제면 수정하고 rclone 동작 특성(IO 오류 시 삭제 생략, 제외 패턴, --max-delete 한도 등)이면 사용자가 원인을 바로 알 수 있게 안내/대응 기능까지 구현".
- D-01: 원인 규명과 대응(GUI 결함 수정 또는 rclone 동작 안내·대응 기능 구현)을 하나의 intent로 진행 — 근거: 사용자 선택 (a) — 원인 규명 후 실제 수정 또는 사용자 안내·대응까지 완결 / 폐기 대안: (b) 원인 규명·재현 리포트만 별도 수행.
- D-02: 원인 규명용 임시 폴더 테스트(probe)는 ① 기존 안전 규칙 유지 조건(rcloneGUI 현행 옵션)과 ② 안전 규칙 미적용 조건(`--delete-excluded`, `--ignore-errors` 등 포함) 2회 비교 테스트로 수행하고, 제품 코드 안전 규칙은 테스트 결과 확인 전까지 유지 — 근거: 사용자 요청 — 안전 규칙이 삭제 잔류 원인인지 격리 확인하기 위함 / 폐기 대안: 기존 안전 규칙 유지 조건 단일 테스트만 수행.
- 참조:
  - `src/main/rclone/command-builder.ts:51-83` (`BLOCKED_FLAGS`: `--delete-excluded`, `--no-check-dest`, `--max-delete -1`, `--dump*`, 백업 없는 `sync --ignore-errors` 차단)
  - `src/main/rclone/command-builder.ts:345-372` (`buildTransferArgs`: 실제 `sync` 시 `--max-delete <N>` 필수, `--delete-during`/`--delete-after`/`--delete-before` 미명시로 rclone 기본 `--delete-after` 동작, `scope === "all"`일 때만 `--create-empty-src-dirs`)
  - `src/main/rclone/command-builder.ts:375-378` (`--filter-from` 전달)
  - `src/shared/exclude-patterns.ts:92-110` (제외 패턴 `- <패턴>` 변환)
  - `src/main/services/compare-service.ts:383-400`, `src/main/services/compare-service.ts:571-580` (`lsjson --recursive` + `--filter-from`, `scope === "files"`면 `--files-only`)
  - `src/shared/diff-engine.ts:247-248, 277-280, 290-298, 308-332` (`summary.deleteFiles`, `summary.deleteDirs` 산출)
  - `src/shared/run-plan.ts:22-37` (`planFromCompare`), `src/shared/run-plan.ts:102-126` (`checkPreflight`: `PLAN_DRIFT` 판정)
  - `src/shared/run-gates.ts:58-84` (`checkPlanSafety`), `src/shared/run-gates.ts:87-96` (`needsPreflight`)
  - `src/main/services/run-service.ts:225-264` (`f_CheckRealGate`), `src/main/services/run-service.ts:272-328` (`f_CheckAutoGate`), `src/main/services/run-service.ts:356-358` (`f_MaxDelete`: `plan.deleteFiles` 전달, 폴더 수 미포함), `src/main/services/run-service.ts:473-482` (취소), `src/main/services/run-service.ts:893-956` (`runPreflight`), `src/main/services/run-service.ts:959-1008` (`spawnTransfer`), `src/main/services/run-service.ts:1036-1069` (`onLine` 로그/stats 수집)
  - `src/main/services/job-context.ts:149-156` (`assertBackupMovable`)
  - `src/main/parsers/run-output.ts:165-248` (`decideRunOutcome`: `exitCode === 7` → `MAX_DELETE_EXCEEDED`, `exitCode === 0 && stats.errors > 0` → `partial / RCLONE_FAILED`)
  - `src/main/parsers/log-parser.ts:166-188` (`parseLogLine`)
  - `docs/knowhow/rclone-notes.md:22-27` (#3), `docs/knowhow/rclone-notes.md:92-97` (#15), `docs/knowhow/rclone-notes.md:106-110` (#17), `docs/knowhow/rclone-notes.md:141-144` (#23), `docs/knowhow/rclone-notes.md:146-149` (#24), `docs/knowhow/rclone-notes.md:151-154` (#25), `docs/knowhow/rclone-notes.md:177-190` (#29~#31)
- 범위 밖·전제:
  - 범위 밖: 비교 테스트 결과 확인 및 사용자 합의 전 제품 코드에서 위험 옵션(`--delete-excluded`, 백업 없는 `--ignore-errors`, `--max-delete -1` 등)을 무조건 허용하는 변경.
  - 전제: rclone 동작 검증은 임시 폴더 기반 probe·통합 테스트로 사실 확인.
- 환경·재현: rcloneGUI(Electron + TypeScript, Windows 대상)에서 sync 실행 중 대상 폴더의 삭제 대상 파일/폴더가 남으며, 대상 폴더 전체 삭제 후 재-sync 시 정상 동작. 사용자는 당시 원본→대상 종류·실행 이력 상태·잔류 항목 패턴을 기억하지 못하므로, 원인 규명 시 앱 코드 분석 및 임시 폴더 2회 비교 테스트로 후보 원인 전체(IO 오류 시 삭제 생략, `--max-delete` 한도 초과, 제외 패턴/`--delete-excluded`, `scope` 빈 폴더, 취소/외부 종료 등)를 망라해 검증한다.
- 인계 지시: 미해결 질문 1건 확정(`z_skill_grill_me`) 후 `z_skill_intent_to_specplan`으로 `spec.md`·`plan.md` 산출. 착수 시 임시 폴더 2회 비교 테스트(안전 규칙 유지 vs 미적용) 및 코드 분석으로 rclone 자체 동작 vs rcloneGUI 결함을 먼저 판정한 뒤 수정 또는 안내/대응 기능을 구현한다.

## 미해결 질문 (Open questions)
- [x] 비교 테스트 결과 기존 안전 규칙(--delete-excluded 차단 또는 백업 없는 --ignore-errors 차단)으로 인해 삭제 대상이 남는 케이스가 확인될 경우, 제품에서는 원인 안내만 제공할까요 아니면 명시적 확인 절차 후 옵션 허용까지 검토할까요? → 답변: 원인 안내·진단 강화만 우선 제공 (안전 규칙 유지, 위험 옵션 완화 필요 시 별도 합의로 분리) (2026-12-13)

## 작업 (Tasks)
- [x] T-01 [P1] 임시 폴더 2회 비교 프로브 실행·원인 규명 및 `rclone-notes.md` 기록
- [x] T-02 [P1] 판정된 rcloneGUI 결함 수정 및 회귀 테스트(결함 확인 시) (depends: T-01)
- [x] T-03 [P1] `zRunRecord` optional 진단 스키마 및 `delete-residual` 안내 헬퍼 구현 (depends: T-01)
- [x] T-04 [P1] `log-parser`·`run-output`·`run-service`·`scheduler` 진단 연계 및 단위/통합 테스트 (depends: T-03)
- [x] T-05 [P2] `RunView`·`RunStatsGrid`·`HistoryDetail`·`run-store` 안내 및 폴더 삭제 수 표시 보강 (depends: T-04)
- [x] T-06 [P2] 전체 검증(`check`·`format:check`·`test:int`·`test:e2e`·`build:win`) 및 `CHANGELOG`/`works` 기록 (depends: T-05)

## 결과
- 2026-12-14 완료: S1~S5 9케이스 비교 프로브(`rclone-probes.mjs --only=stale-delete`, fixture 27개)와 코드 대조로 rcloneGUI 결함 없음·rclone 동작 특성을 규명(`rclone-notes.md` #64)하고, 안전 규칙 1~6(`command-builder.ts` diff 0줄)을 유지한 채 `zDeleteDiagnostic`·파서·실행/이력/토스트/자동 알림 진단 안내와 폴더 삭제 수 표시를 구현했다.
- Windows PowerShell 전수 검증(`check` 88파일 1,496·`format:check` 402파일·`test:int` 79/19 skip·`test:e2e` 26 콘솔 오류 0·`build:win` 0.1.88) 및 Tier 3 2-pass 정합성 검증을 통과했다.
- 상세: [result.md](result.md)
