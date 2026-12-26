---
id: INT-20261225-220518
title: sync 시 대상 폴더의 삭제 대상 파일·폴더 잔류 해소
status: done
priority: P2
created: 2026-12-25
updated: 2026-12-26
updated_at: 2026-12-25T22:13:58+09:00
---

# Intent: sync 시 대상 폴더의 삭제 대상 파일·폴더 잔류 해소

## 문제 (Problem)
- `sync`를 반복 사용할 때 원본에서 지운 파일이나 폴더가 대상 폴더에서 지워지지 않고 남아, 대상 폴더를 수동으로 통째로 삭제한 뒤 다시 `sync`해야 정리되는 현상이 발생한다. 코드 조사 결과 ① 새 작업 기본 제외(`DEFAULT_EXCLUDES`: `"node_modules/**"`, `"_session/**"`, `"_gsdata_/**"`, `".codegraph/daemon.sock"`)·사용자 제외 파일 및 `--skip-links`(`skipLinks: true`) 링크가 대상 폴더 안에 있으면 `--delete-excluded` 차단과 `rclone` `TryRmdir` `ENOTEMPTY` 무시(`exitCode === 0`, `run-output.ts:207-213`에서 `status === "success"` 시 경고 억제)로 상위 폴더까지 조용히 영구 잔류하고, ② 새 작업 기본값 `scope: "files"`에서는 대상에 빈 폴더만 남았을 때 `hasPlannedChanges === false`가 되어 `[동기화]` 버튼 비활성화 및 자동 실행 `noop` 스킵으로 빈 폴더를 지울 수 없으며, ③ 새 작업 기본값 `mode: "copy"`에서도 주 버튼이 `"동기화"`로 표시되어 삭제 미수행 혼동을 유발한다.

## 제안 결과 (Proposed outcome)
- `sync` 작업에서 빈 폴더 잔류 게이트 사각지대를 해소하고, 제외 파일·심볼릭 링크 등으로 인해 삭제되지 못하고 남은 대상 폴더/항목을 침묵 없이 명확히 처리(경고·가시화 또는 확정된 정리 정책 적용)하며, `copy`와 `sync` 실행 라벨을 명확히 구분해 대상 폴더를 통째로 수동 삭제해야 하는 불편을 없앤다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 폴더 동기화(`sync`) 사용 전체 사용자; `src/main/rclone/command-builder.ts`, `src/main/services/compare-service.ts`, `src/main/services/run-service.ts`, `src/main/parsers/run-output.ts`, `src/shared/defaults.ts`, `src/shared/delete-residual.ts`, `src/shared/run-plan.ts`, `src/shared/diff-engine.ts`, `src/shared/run-gates.ts`, `src/lib/run-view.ts`, `src/lib/job-steps.ts`, `src/pages/RunView.tsx`, `src/pages/HistoryDetail.tsx`.

## 제약 (Constraints)
- `AGENTS.md §1.2`·`§1.3` 안전 규칙(`spawnTransfer` 단일 경로, 비교 계획 토큰·사전 확인 dry-run·`--max-delete` 백스톱, `BLOCKED_FLAGS` 차단 목록)을 준수해야 하며, 만약 `--delete-excluded` 등 차단 목록 완화를 선택할 경우 `AGENTS.md §1.3` 안전 규칙 개정 및 사전 합의 없이는 절대 허용하지 않는다.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: 토스트 알림 자동 닫힘 미동작, 비교 후 13분 경과 시 재비교 요구 시점 불명확 및 비교 유효 시간 지정, 상단 다음 자동실행 일정·일시정지 영역의 자동실행 기록 모아보기 및 rclone 로그 확인, sync 시 대상 폴더의 삭제 대상 파일·폴더 미삭제 잔류 원인 확인 및 개선 (출처: 대화 요청) (공통 — INT-20261225-220515)
- D-01: AGENTS.md §1 안전 규칙(spawn/execFile shell: false, run-service.ts spawnTransfer 단일 전송 진입점, command-builder.ts BLOCKED_FLAGS, rclone.conf·실사용자 경로 비노출)을 전 그룹 불변 제약으로 유지한다 — 근거: AGENTS.md §1 예외 없는 안전 계약 준수 / 폐기 대안: 안전 게이트 우회 직접 실행 (공통 — INT-20261225-220515)
- D-02: 분해 — 그룹 4/4(원자 4: sync 시 대상 폴더의 삭제 대상 파일·폴더 잔류 해소) 독립 분리, 근거: ① 독립 결과·② 단독 완료 가능·③ 영향 경계(비교/실행 게이트·삭제 진단·명령 정책)·④ 의존 0·⑤ 독립 검증 가능 / 폐기 대안: UI 경량 개선 항목(그룹 1~3)과 단일 intent 병합
- D-03: 선행 INT-20261213-214800은 비정상 종료·IO 오류 사후 안내만 추가했고 exit 0 조용한 잔류(제외 파일·링크 ENOTEMPTY)와 scope:"files" 빈 폴더 실행 차단 게이트는 미해결 상태임을 확인하여 후속 개선 대상으로 확정한다 — 근거: INT-20261213-214800/result.md:6-36 및 command-builder.ts diff 0줄 확인 / 폐기 대안: 기존 INT-20261213-214800 안내만으로 충분하다는 가정 유지
- 참조: `docs/intent/done/INT-20261213-214800-sync-stale-deletions/result.md:6-36` 및 `docs/knowhow/rclone-notes.md:364-391` 선행 프로브 S1~S5 실측 및 사후 진단 안내만 구현(명령 빌더 무변경)
- 참조: `src/main/parsers/run-output.ts:192-222` `f_BuildDeleteDiagnostic`(`207-213`행에서 `status === "success"`이고 `skippedDirs === false`이면 `deletedDirs < plan.deleteDirs`여도 경고 미생성) 및 `src/shared/delete-residual.ts:1-110`
- 참조: `src/main/rclone/command-builder.ts:50-83` `BLOCKED_FLAGS`(`--delete-excluded`, `--max-delete -1`, 백업 없는 `--ignore-errors` 차단), `src/main/rclone/command-builder.ts:291` `scope === "files"` 시 `--files-only`, `src/main/rclone/command-builder.ts:345-372` `buildTransferArgs`
- 참조: `src/shared/defaults.ts:11-16` `DEFAULT_EXCLUDES`(`"node_modules/**"`, `"_session/**"`, `"_gsdata_/**"`, `".codegraph/daemon.sock"`), `src/shared/defaults.ts:28` `skipLinks: true`, `src/shared/defaults.ts:59-60` 기본 `mode: "copy"`·`scope: "files"`, `src/shared/defaults.ts:69` `autoSync.allowDeletes: false`
- 참조: `src/main/services/compare-service.ts:421`, `src/shared/run-plan.ts:59-68` `hasPlannedChanges`, `src/lib/run-view.ts:80-94` `canStartRun`, `src/main/services/run-service.ts:272-328` `f_CheckAutoGate`(`316-318` 빈 폴더만 남으면 수동 버튼 비활성·자동 `noop`)
- 참조: `src/lib/job-steps.ts:183-216` `syncButtonText`·`planFooterText`(`mode === "copy"`여도 `"동기화"` 라벨 표시)
- 참조: `src/shared/diff-engine.ts:62-65` 및 `src/shared/diff-engine.ts:264` 유니코드 NFC/NFD 차이를 `caseOnlyFiles`로 집계해 `src/shared/run-gates.ts:65-70` `SAFETY_BLOCKED` 차단, `src/shared/run-gates.ts:47-53` `10%` 대량 삭제 판정
- 범위 밖·전제: 리모트 백엔드 자체 제약(Google Drive 중복 이름 허용 등)의 원격 파일 강제 병합은 범위 밖이다.
- 환경·재현: Windows 데스크톱 Electron + electron-vite + React + TypeScript 앱(WSL/Windows 병행 개발, 검증 명령 pnpm run check 및 pnpm run format:check) (공통 — INT-20261225-220515)
- 인계 지시: `## 미해결 질문`(빈 폴더 정리 방식 및 `--delete-excluded` 안전 규칙 유지 vs 조건부 허용 여부) 확정 후 `z_skill_intent_to_specplan`으로 구체 설계·안전 게이트를 명세화한다.
- 관련 intent: INT-20261225-220515, INT-20261225-220516, INT-20261225-220517

## 미해결 질문 (Open questions)
- [x] 삭제 대상 파일·폴더 잔류 해결 범위를 어디까지 적용할까요? (권장: 빈 폴더 잔류 정리 지원(새 작업 기본 scope 'all' 전환 또는 빈 폴더 정리 허용) + 제외 파일·링크로 못 지운 폴더(ENOTEMPTY) 완료 후 경고·표시(--delete-excluded 차단은 유지) + copy 모드 버튼 '복사' 라벨 분리 vs 작업별 고급 위험 옵션으로 --delete-excluded 조건부 허용(안전 규칙 개정 포함)) → 답변: 빈 폴더 잔류 정리 지원(새 작업 기본 scope '전체' 전환 및 기존 sync 빈 폴더 정리 허용) + 제외 파일·링크 때문에 못 지운 폴더(ENOTEMPTY) 완료 후 경고·표시(--delete-excluded 차단은 유지) + copy 모드 버튼 '복사' 라벨 분리 (2026-12-25)

## 작업 (Tasks)
- [x] T-01 [P2] `ENOTEMPTY` 실측 프로브 추가 및 fixture·노하우 기록 (2026-12-26)
- [x] T-02 [P2] 새 작업 기본 `scope: "all"` 전환 및 `sync` 빈 폴더 비교 산출 체인 구현 (2026-12-26)
- [x] T-03 [P2] 빈 폴더 단독 삭제 수동·자동 실행 및 사전 확인 안전 게이트 통합 (2026-12-26) (depends: T-02)
- [x] T-04 [P2] `ENOTEMPTY` 미삭제 폴더 감지·진단 문구 및 자동 실행 알림 연계 (2026-12-26) (depends: T-01, T-03)
- [x] T-05 [P2] `copy` 모드 `'복사'` 라벨 분리 및 화면 연동 점검 (2026-12-26) (depends: T-04)
- [x] T-06 [P2] 단위·통합·E2E 테스트 보강 및 전수 검증 (2026-12-26) (depends: T-01, T-02, T-03, T-04, T-05)
- [x] T-07 [P2] Windows 패키징 빌드 및 변경 이력·워크로그 기록 (2026-12-26) (depends: T-06)

## 결과
- 2026-12-26 완료: `파일만` sync의 대상 전용 폴더 삭제를 계획·확인·자동 게이트에 포함하고, 새 작업 기본 범위를 `전체`로 바꿨다. 지우지 못한 폴더는 실행 뒤 대상 목록 대조로 찾아 `success`를 유지한 채 경고하며, copy 작업은 "복사"로 표시한다.
- Windows 검증(`check` 91파일 1,575·`format:check` 411파일·`test:int` 84(+19 skip)·`test:e2e` 32·`build:win` 0.1.93) 통과, 정합성은 문서 불일치 등 `FAIL`을 수정한 뒤 최종 확인 `PASS_WITH_NOTES`(차단 결함 0건).
- 상세: [result.md](result.md)
