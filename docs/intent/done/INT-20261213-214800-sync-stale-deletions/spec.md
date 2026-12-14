# Spec: sync 실행 시 대상 폴더 삭제 대상 미삭제 원인 규명 및 대응
- Intent: [INT-20261213-214800](intent.md) | Status: planned | 작성일: 2026-12-13
- Intent updated_at: 2026-12-13T21:59:40+09:00

## 1. 개요
- **원 요구(출처: 대화 요청)**: "내가 계속 써보고 있는데 대상 폴더에 삭제 대상이 지워지지 않는 경우가 있어서 파일이나 폴더가 남아서 대상 폴더를 다 지워 버리고 다시 sync하면 되는 경우가 있었어. rclone 자체의 문제인지 내가 만든 rclone GUI 문제인지 확인은 못했어"
- **목표**: rcloneGUI에서 `sync` 실행 시 대상 폴더에 삭제되어야 할 파일·폴더가 남는 현상의 원인을 임시 폴더 기반 2회 비교 테스트(안전 규칙 유지 조건 vs 안전 규칙 미적용 조건)와 코드 분석으로 규명하고, rcloneGUI 결함이면 수정하며 rclone 자체 동작 특성(IO 오류 시 삭제 생략, `--max-delete` 한도 초과 `exit 7`, 제외 패턴 매칭과 `--delete-excluded` 차단, `scope: "files"` 빈 폴더 잔류, 취소/중단 등)이면 사용자가 원인과 대응 행동을 즉시 파악할 수 있도록 진단·안내 기능을 구현한다.
- **확정 방향**: 미해결 질문 확정(2026-12-13)에 따라 안전 규칙을 유지한 채 **원인 안내·진단 강화만 우선 제공**한다(위험 옵션 완화가 필요하면 별도 합의로 분리).
- **인계 지시**: 착수 시 임시 폴더 2회 비교 테스트(안전 규칙 유지 vs 미적용) 및 코드 분석으로 rclone 자체 동작 vs rcloneGUI 결함을 먼저 판정한 뒤, 판정 결과에 따라 GUI 결함 수정(해당 시)과 삭제 잔류 진단·안내 강화를 순차 구현한다.

## 2. 범위 (In-scope / Out-of-scope)
- **In-scope**:
  1. **원인 규명 (2회 비교 테스트 및 코드 분석)**:
     - 임시 폴더(`mkdtempSync`)만 사용하는 프로브로 ① 기존 안전 규칙 유지 조건(rcloneGUI 현행 `buildTransferArgs` 옵션)과 ② 안전 규칙 미적용 조건(`--delete-excluded`, `--ignore-errors` 등 포함) 2회 비교 테스트 수행.
     - 후보 원인 전체(IO 오류 시 삭제 생략, `--max-delete` 한도 초과 및 `deleteDirs` 영향, 제외 패턴/`--delete-excluded`, `scope: "files"` vs `"all"` 빈 폴더 잔류, 취소/외부 종료 등) 검증 및 `docs/knowhow/rclone-notes.md` 기록.
  2. **rcloneGUI 결함 수정 (판정 시)**:
     - 비교 테스트 및 코드 분석 결과 rcloneGUI의 명령 생성·비교·실행 로직 결함이 확인되면 `AGENTS.md §1` 안전 규칙을 준수하며 수정 및 회귀 테스트 추가.
  3. **삭제 잔류 진단·안내 강화**:
     - `log-parser.ts`·`run-output.ts`에서 rclone JSON 로그의 `"not deleting"` 메시지(IO 오류로 인한 파일/디렉터리 삭제 생략) 및 삭제 잔류 원인 감지·구조화.
     - `zRunRecord` optional 진단 필드 추가(SQLite `run_records.data` JSON 컬럼 저장, DDL 마이그레이션 없음) 및 IPC(`run:event`) 전달.
     - 실행 화면(`RunView.tsx`, `RunStatsGrid.tsx`), 이력 화면(`HistoryView.tsx`, `HistoryDetail.tsx`), 완료 토스트(`run-store.ts`), 자동 실행 알림(`scheduler.ts`)에 삭제 잔류 원인·대응 안내 및 폴더 삭제 수(`plan.deleteDirs`, `stats.deletedDirs`) 표시 보강.
  4. **검증 및 문서화**: 단위·통합·E2E 테스트 추가, `pnpm run check`·`format:check`·`test:int`·`test:e2e`·`build:win` 통과, `docs/CHANGELOG.md`·`docs/works/` 갱신.
- **Out-of-scope**:
  1. 제품 코드에서 위험 옵션(`--delete-excluded`, 백업 없는 `--ignore-errors`, `--max-delete -1`, `--no-check-dest`, `--dump*`) 차단 목록을 완화하거나 사용자 허용 토글을 추가하는 변경(별도 합의로 분리).
  2. 실제 사용자 경로(`E:\…`, `\\wsl.localhost\…`, `GDRIVE-…`)나 `rclone.conf` 내용을 사용하는 테스트·예제·fixture.
  3. SQLite 테이블 DDL 변경 또는 파괴적 데이터 마이그레이션.
- **전제**:
  - rclone 동작 검증은 임시 폴더 기반 probe·통합 테스트로 사실 확인한다.
  - 기준 환경은 `rclone v1.75.1 · Windows 11 x64`(`docs/knowhow/rclone-notes.md` #3, #15, #17, #23~#25, #29~#31)이며, 실제 프로브 실행 시 설치된 rclone 버전을 함께 기록한다.

## 3. 영향 시스템 · 모듈 · 데이터
- **프로브 · 노하우**:
  - `scripts/probes/rclone-probes.mjs:1-160` (`--only=<group>` 묶음 실행, `mkdtempSync`, `f_Sanitize`, `tests/fixtures/rclone/`)
  - `docs/knowhow/rclone-notes.md:22-27` (#3), `docs/knowhow/rclone-notes.md:92-97` (#15), `docs/knowhow/rclone-notes.md:106-110` (#17), `docs/knowhow/rclone-notes.md:141-144` (#23), `docs/knowhow/rclone-notes.md:146-149` (#24), `docs/knowhow/rclone-notes.md:151-154` (#25), `docs/knowhow/rclone-notes.md:177-190` (#29~#31) (`rclone v1.75.1 · Windows 11 x64`)
- **Main (명령 생성 · 서비스 · 저장소)**:
  - `src/main/rclone/command-builder.ts:51-83` (`BLOCKED_FLAGS`: `--delete-excluded`, `--no-check-dest`, `--max-delete -1`, `--dump*`, 백업 없는 `sync --ignore-errors`)
  - `src/main/rclone/command-builder.ts:345-372` (`buildTransferArgs`: `scope === "all"` 시 `--create-empty-src-dirs`, 실제 `sync` 시 `--max-delete <N>` 필수, `--delete-during`/`--delete-after`/`--delete-before` 미명시 → rclone 기본 `--delete-after`, `-v --use-json-log --stats 1s -- <src> <dst>`)
  - `src/main/rclone/command-builder.ts:375-378` (`f_PushCommon`: `--config`, `--filter-from`)
  - `src/main/services/compare-service.ts:383-400`, `src/main/services/compare-service.ts:571-580` (`lsjson --recursive` + `--filter-from`, `scope === "files"`면 `--files-only`)
  - `src/main/services/run-service.ts:225-264` (`f_CheckRealGate`), `src/main/services/run-service.ts:272-328` (`f_CheckAutoGate`), `src/main/services/run-service.ts:356-358` (`f_MaxDelete`: `plan.deleteFiles` 파일 수만 전달), `src/main/services/run-service.ts:473-482` (`cancel`), `src/main/services/run-service.ts:893-956` (`runPreflight`), `src/main/services/run-service.ts:959-1008` (`spawnTransfer`), `src/main/services/run-service.ts:1036-1069` (`onLine`)
  - `src/main/services/job-context.ts:149-156` (`assertBackupMovable`)
  - `src/main/services/scheduler.ts:83-89` (`autoOutcomeNotice`)
  - `src/main/store/history-store.ts:30-66` (`run_records.data` JSON 컬럼 저장)
- **Main (파서)**:
  - `src/main/parsers/log-parser.ts:33-42` (`itfParsedLogLine`), `src/main/parsers/log-parser.ts:128-151` (`normalizeStats`: `deletes`, `deletedDirs`, `errors`, `fatalError`, `lastError`), `src/main/parsers/log-parser.ts:166-188` (`parseLogLine`)
  - `src/main/parsers/run-output.ts:79-97` (`itfRunOutcomeInput`, `itfRunOutcome`), `src/main/parsers/run-output.ts:165-248` (`decideRunOutcome`: `exit 7` → `MAX_DELETE_EXCEEDED`, `exit 0 && stats.errors > 0` → `partial / RCLONE_FAILED`; 현재 `src/` 내 `"not deleting"` 매칭 0건)
  - `src/main/parsers/rclone-env-parser.ts:131-149` (`hintForRcloneError`)
- **Shared (도메인 · 스키마 · 계약 · 안내)**:
  - `src/shared/exclude-patterns.ts:92-110` (`toFilterExcludeLine`, `buildFilterFileContent`)
  - `src/shared/diff-engine.ts:247-248, 277-280, 290-298, 308-332` (`onlyDest`, `summary.deleteFiles`/`deleteBytes`/`createDirs`/`deleteDirs`, `f_DiffDirs`)
  - `src/shared/run-plan.ts:22-37` (`planFromCompare`), `src/shared/run-plan.ts:102-126` (`checkPreflight`)
  - `src/shared/run-gates.ts:58-84` (`checkPlanSafety`), `src/shared/run-gates.ts:87-96` (`needsPreflight`)
  - `src/shared/errors.ts:7-46` (`ERROR_CODES`, `typErrorCode`), `src/shared/errors.ts:48-85` (`ERROR_MESSAGES`)
  - `src/shared/schemas/common.ts:20-30` (`zRunStatus`), `src/shared/schemas/common.ts:47-52` (`zAppErrorPayload`)
  - `src/shared/schemas/run.ts:22-37` (`zRunPlan`), `src/shared/schemas/run.ts:39-61` (`zRunStats`), `src/shared/schemas/run.ts:63-93` (`zRunRecord`)
  - `src/shared/ipc-contract.ts:61-131` (`runEvent: "run:event"`), `src/shared/types/run.ts:65-82` (`typRunEvent`)
  - `src/shared/partial-files.ts:1-44` (`mayLeavePartial`, `PARTIAL_LEFT_NOTICE`, `PARTIAL_LEFT_NOTICE_SHORT` — 기존 잔류물 경고 안내 선례)
- **Renderer (화면 · 상태 · 공용 자산)**:
  - `src/pages/RunView.tsx:103-201` (실행 결과·경고·`RunStatsGrid`·`RunLogTail`)
  - `src/pages/RunStatsGrid.tsx:39-55, 74` (`stats.deletes`만 표시, `stats.deletedDirs` 미표시)
  - `src/pages/HistoryView.tsx:45-47, 137-160`
  - `src/pages/HistoryDetail.tsx:60-150` (`rec.plan`에 `deleteFiles`만 표시, `deleteDirs` 미표시)
  - `src/stores/run-store.ts:95-99` (`f_FinishToast`)
  - `docs/code-asset-index/COMPONENTS.md` (`ZBC*` 공용 컴포넌트 및 `src/lib/run-view.ts`, `src/lib/history-view.ts`, `src/shared/partial-files.ts` 재사용)
- **테스트 · 픽스처**:
  - `tests/integration/run-harness.ts:1-160`, `tests/integration/run.sync.test.ts:1-120`
  - `tests/fixtures/rclone/*.stderr.txt` (9개 파일에 실제 rclone JSON 로그 `{"level":"error","msg":"not deleting directories as there were IO errors","object":"...","source":"sync/sync.go:1008"}` 존재)

## 4. 기능 요구사항 (FR-n)
- **FR-1 (임시 폴더 2회 비교 프로브 및 원인 규명)**:
  - `scripts/probes/rclone-probes.mjs`에 삭제 잔류 비교 프로브 묶음을 추가해 임시 폴더(`mkdtempSync`)에서 ① 기존 안전 규칙 유지 조건(rcloneGUI 현행 `buildTransferArgs` 옵션)과 ② 안전 규칙 미적용 조건(`--delete-excluded`, `--ignore-errors` 등 포함) 2회 비교 테스트를 실행한다.
  - 후보 원인 전체(IO 오류 발생 시 삭제 생략, `--max-delete` 한도 초과 및 `deleteDirs` 카운트 여부, 제외 패턴 매칭 파일의 대상 잔류, `scope: "files"` vs `"all"` 빈 폴더 잔류, 취소/중단 시 `--delete-after` 미도달)를 실측하고, 결과를 `tests/fixtures/rclone/`(경로 마스킹 적용)와 `docs/knowhow/rclone-notes.md`(날짜·rclone 버전·OS·명령·결과·앱에 준 영향)에 기록한다.
- **FR-2 (rcloneGUI 결함 판정 및 수정)**:
  - FR-1 실측 결과와 코드 분석(`command-builder.ts`, `compare-service.ts`, `diff-engine.ts`, `run-service.ts`, `run-plan.ts`, `run-gates.ts`)을 대조해 rcloneGUI 결함 유무를 판정한다.
  - 결함이 확인되면 `AGENTS.md §1` 안전 규칙 1~6을 위반하지 않는 최소 수정으로 결함을 고치고 단위·통합 회귀 테스트를 추가한다(결함이 없으면 프로브·코드 대조 근거로 "GUI 결함 없음"을 기록한다).
- **FR-3 (rclone 삭제 생략 로그 감지 및 진단 산출)**:
  - `log-parser.ts`(`parseLogLine`) 및 `run-service.ts`(`onLine`)에서 rclone JSON 로그의 `"not deleting"` 메시지(파일 삭제 생략: `"not deleting files as there were IO errors"`, 디렉터리 삭제 생략: `"not deleting directories as there were IO errors"` 등)를 감지한다.
  - `run-output.ts`(`decideRunOutcome`)와 순수 헬퍼를 통해 감지된 로그 신호, 종료 코드(`exit 7` → `MAX_DELETE_EXCEEDED`), 실행 상태(`cancelled`/`failed`/`partial`), 계획 삭제 수(`plan.deleteFiles`, `plan.deleteDirs`) 대비 실제 삭제 수(`stats.deletes`, `stats.deletedDirs`), 작업 설정(제외 패턴 유무, `scope === "files"`)을 종합해 삭제 잔류 가능 원인 목록을 산출한다.
  - 실제 `tests/fixtures/rclone/*.stderr.txt` 픽스처를 포함한 단위 테스트로 파서·판정 로직을 검증한다.
- **FR-4 (실행 기록·IPC 진단 데이터 영속화 및 전달)**:
  - `src/shared/schemas/run.ts`(`zRunRecord`)에 optional 삭제 잔류 진단 필드를 추가해 `run-service.ts` 종료 시 기록하고 `run:event` IPC와 `history-store.ts`(`run_records.data` JSON 컬럼)로 전달·저장한다.
  - 기존 DB에 저장된 레코드(신규 필드 미존재)를 읽을 때 zod 검증 및 화면 표시가 하위 호환되어야 한다.
- **FR-5 (실행·이력·알림 UI 원인 안내 및 폴더 삭제 수 표시)**:
  - `RunView.tsx`와 `HistoryDetail.tsx`에서 삭제 생략/잔류 진단이 감지된 경우, 기존 `src/shared/partial-files.ts` 경고 안내 패턴을 참고해 **일어날 일/원인**과 **권장 대응 행동**(오류 파일 확인 후 재실행, 삭제 한도 확인 후 다시 비교·실행, 제외 패턴/범위 설정 확인 등)을 한국어 안내로 표시한다.
  - `RunStatsGrid.tsx`에 실제 삭제된 폴더 수(`stats.deletedDirs`)를, `HistoryDetail.tsx`에 계획 삭제 폴더 수(`rec.plan.deleteDirs`)를 표시해 파일·폴더 삭제 현황을 한눈에 대조할 수 있게 한다.
  - `run-store.ts`(`f_FinishToast`)와 `scheduler.ts`(`autoOutcomeNotice`)에서 삭제 생략/잔류가 감지된 실행 종료 시 토스트 및 자동 실행 알림에 핵심 원인을 간결히 포함한다.
- **FR-6 (안전 규칙 불변 유지)**:
  - 제품 코드의 `BLOCKED_FLAGS`(`src/main/rclone/command-builder.ts:51-83`), `spawnTransfer` 단일 전송 경로(`src/main/services/run-service.ts:959-1008`), `shell: false`, `rclone.conf` 비열람 규칙을 유지한다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 (안전·보안)**: `AGENTS.md §1` 안전 규칙 1~6을 예외 없이 준수한다. 프로브·테스트·fixture·로그에 실제 사용자 경로(`E:\…`, `\\wsl.localhost\…`, `GDRIVE-…`)와 `rclone.conf` 내용을 남기지 않고 임시 폴더(`mkdtempSync`)와 `f_Sanitize`만 사용한다.
- **NFR-2 (하위 호환성)**: `zRunRecord` 신규 필드는 optional로 정의해 기존 `run_records.data` 레코드와 100% 호환되며 SQLite DDL 변경을 요구하지 않는다.
- **NFR-3 (코드 컨벤션·프로세스 경계)**: `AGENTS.md §4`·`§10` 준수 (`typ`/`itf`/`cls`/`f_`/`h_` 접두사, `src/shared` Node·DOM 금지, renderer Node API 금지, `@/` import, 공백 4칸·큰따옴표·LF, UI 문구는 일어날 일 중심 한국어).
- **NFR-4 (성능)**: `onLine` 로그 라인 검사 시 O(1) 부분 문자열/소문자 매칭만 수행해 대량 로그 스트림에서도 실행 성능 저하가 없어야 한다.
- **NFR-5 (환경·검증)**: Windows 11 x64 / `rclone v1.75.1` 기준(WSL 개발 환경 포함) `pnpm run check`, `pnpm run format:check`, `pnpm run test:int`, `pnpm run test:e2e`(콘솔 오류 0건), `pnpm run build:win` 통과.

## 6. 인터페이스 · 데이터 스키마
- **확정 (기존 계약 유지)**:
  - IPC 채널: `src/shared/ipc-contract.ts:61-131` (`runEvent: "run:event"`), `src/shared/types/run.ts:65-82` (`typRunEvent`) — 기존 채널명·응답 래퍼(`{ ok: true, data } | { ok: false, error }`) 불변.
  - 저장소: `src/main/store/history-store.ts:30-66` (`run_records.data` JSON 컬럼) — DDL 변경 없음.
  - 안전 차단 목록: `src/main/rclone/command-builder.ts:51-83` (`BLOCKED_FLAGS`) — 불변.
- **초안 (설계 단계에서 `zAgent-code-planner` 확정)**:
  - `typDeleteSkipReason` (`src/shared/schemas/run.ts` 또는 `src/shared/delete-residual.ts`):
    - `"io_errors_files"` (`not deleting files as there were IO errors` 감지)
    - `"io_errors_dirs"` (`not deleting directories as there were IO errors` 감지)
    - `"max_delete_exceeded"` (`exit 7` / `MAX_DELETE_EXCEEDED`)
    - `"cancelled"` (삭제 단계 완료 전 취소/중단)
    - `"plan_mismatch"` (계획 삭제 파일/폴더 수 대비 실제 삭제 수 부족)
    - *(프로브 실측 결과에 따라 `"excluded_by_filter"` / `"files_only_scope"` 등 보조 안내 사유 포함 여부 최종 확정)*
  - `zDeleteDiagnostic` (`src/shared/schemas/run.ts`):
    - `reasons: typDeleteSkipReason[]` (비어 있지 않을 때만 기록하거나 `reasons.length > 0`일 때 노출)
    - `skippedFilesByIoError: boolean`
    - `skippedDirsByIoError: boolean`
  - `zRunRecord` (`src/shared/schemas/run.ts:63-93`):
    - `deleteDiagnostic: zDeleteDiagnostic.optional()`
  - `itfRunOutcomeInput` / `itfRunOutcome` (`src/main/parsers/run-output.ts:79-97`):
    - 입력에 `skippedDeleteFiles?: boolean`, `skippedDeleteDirs?: boolean` 추가, 출력에 `deleteDiagnostic?: typDeleteDiagnostic` 추가.
  - 안내 문구 헬퍼 (`src/shared/delete-residual.ts`, 기존 `src/shared/partial-files.ts:1-44` 패턴 준용):
    - `describeDeleteDiagnostic(rec)` → `{ title: string; detail: string; action: string; shortNotice: string } | null` (한국어, 일어날 일 + 대응 행동 명시).

## 7. 예외 · 엣지 케이스
- **E-1 (IO 오류로 삭제 생략 + `exit 0` 또는 비0)**: rclone이 `{"level":"error","msg":"not deleting directories as there were IO errors",...}` 또는 `"not deleting files as there were IO errors"`를 출력하면, `exitCode === 0 && stats.errors > 0`인 `partial` 상태와 비0 `failed` 상태 모두에서 IO 오류 삭제 생략 진단을 기록하고 안내한다.
- **E-2 (`--max-delete` 한도 초과 `exit 7`)**: 계획 삭제 수(`plan.deleteFiles`)를 초과해 `MAX_DELETE_EXCEEDED`로 중단된 경우, 일부 삭제가 중단되어 대상에 잔류 항목이 남았음을 안내하고 다시 비교 후 실행을 권장한다.
- **E-3 (삭제 단계 도달 전 취소/외부 종료)**: rclone 기본 동작이 `--delete-after`이므로 전송 중 취소(`cancel`) 시 삭제가 전혀 실행되지 않았거나 일부만 실행되었을 수 있다. `plan.deleteFiles > 0 || plan.deleteDirs > 0`인 sync가 취소된 경우 삭제 미완료 가능성을 안내한다.
- **E-4 (`scope === "files"` 빈 폴더 잔류)**: `compare-service.ts`에서 `--files-only`로 비교하고 `buildTransferArgs`에서 `--create-empty-src-dirs`를 주지 않는 `files` 범위 작업에서는 빈 폴더가 남을 수 있음을 프로브로 확인하고 필요 시 안내에 반영한다.
- **E-5 (제외 패턴 매칭 파일 잔류)**: 안전 규칙으로 `--delete-excluded`가 차단되어 있으므로, 제외 패턴에 추가된 항목이 대상에 이미 있으면 sync 시 삭제되지 않는다. 프로브로 동작을 확정하고 안내 문구·문서에 명시한다.
- **E-6 (정상 완료 오탐 방지)**: `copy` 작업이거나, 삭제 계획이 0건(`deleteFiles === 0 && deleteDirs === 0`)이고 `"not deleting"` 로그·`MAX_DELETE_EXCEEDED`가 없는 정상 `sync`에서는 삭제 잔류 경고를 표시하지 않는다.
- **E-7 (기존 이력 레코드 하위 호환)**: `deleteDiagnostic` 필드가 없는 과거 `zRunRecord`를 `HistoryView`·`HistoryDetail`에서 열람해도 zod 파싱 오류나 UI 깨짐 없이 정상 표시된다.
- **E-8 (rclone 미설치 환경)**: `pnpm run test:int`·`pnpm run test:e2e`에서 rclone이 없으면 기존 규약대로 이유를 출력하고 skip한다.
- **E-9 (비교 프로브의 안전 규칙 격리)**: 2회 비교 테스트의 안전 규칙 미적용 조건(`--delete-excluded`, `--ignore-errors`)은 `scripts/probes/rclone-probes.mjs`의 임시 폴더(`mkdtempSync`) 내부 실행에만 국한하며 제품 코드(`src/main/rclone/command-builder.ts`)의 `BLOCKED_FLAGS`는 절대 수정하지 않는다.

## 8. 수용 기준 (AC-n)
- **AC-1 (원인 규명 및 노하우 기록)**: `scripts/probes/rclone-probes.mjs`의 임시 폴더 2회 비교 테스트(안전 규칙 유지 vs 미적용)가 실행 가능하고, 후보 원인별 실측 결과와 rclone 자체 동작 vs rcloneGUI 결함 판정이 `docs/knowhow/rclone-notes.md`(날짜·rclone 버전·OS·명령·결과·앱에 준 영향)에 기록된다.
- **AC-2 (GUI 결함 대응)**: Step 1 판정에서 rcloneGUI 결함이 확인되면 해당 결함이 수정되고 회귀 단위·통합 테스트가 통과한다(결함이 없으면 프로브·코드 분석 근거로 "GUI 결함 없음"이 입증된다).
- **AC-3 (파서·진단 정확성)**: `tests/fixtures/rclone/*.stderr.txt`의 실제 `"not deleting directories as there were IO errors"` 로그를 포함한 단위 테스트에서 `parseLogLine`·`decideRunOutcome`이 IO 오류 삭제 생략, `MAX_DELETE_EXCEEDED`, 취소, 정상 완료(오탐 0건)를 정확히 판별한다.
- **AC-4 (화면·알림 안내 및 하위 호환)**: `RunView`, `RunStatsGrid`(`stats.deletedDirs`), `HistoryDetail`(`rec.plan.deleteDirs` 및 진단 안내), `f_FinishToast`, `autoOutcomeNotice`에서 삭제 잔류 원인·대응 안내와 폴더 삭제 수가 표시되며, `deleteDiagnostic` 없는 기존 이력 레코드도 오류 없이 로드된다.
- **AC-5 (안전 규칙 불변)**: `tests/unit/command-builder.test.ts` 및 `AGENTS.md §1` 안전 규칙 1~6(`BLOCKED_FLAGS`, `spawnTransfer` 단일 경로, `shell: false`, 실제 경로·`rclone.conf` 비노출)이 100% 유지된다.
- **AC-6 (전체 검증 및 마무리)**: `pnpm run check`, `pnpm run format:check`, `pnpm run test:int`, `pnpm run test:e2e`(콘솔 오류 0건), `pnpm run build:win`이 모두 통과하고 `docs/CHANGELOG.md`·`docs/works/`가 갱신된다.

## 9. 가정과 리스크
- **확정 결정 및 폐기 대안**:
  - `D-01`: 원인 규명과 대응(GUI 결함 수정 또는 rclone 동작 안내·대응 기능 구현)을 하나의 intent로 진행 — 근거: 사용자 선택 `(a)` / 폐기 대안: `(b)` 원인 규명·재현 리포트만 별도 수행.
  - `D-02`: 원인 규명용 임시 폴더 테스트(probe)는 ① 기존 안전 규칙 유지 조건(rcloneGUI 현행 옵션)과 ② 안전 규칙 미적용 조건(`--delete-excluded`, `--ignore-errors` 등 포함) 2회 비교 테스트로 수행하고 제품 코드 안전 규칙은 유지 — 근거: 사용자 요청(안전 규칙이 삭제 잔류 원인인지 격리 확인) / 폐기 대안: 기존 안전 규칙 유지 조건 단일 테스트만 수행.
  - 미해결 질문 확정(2026-12-13): 안전 규칙(`--delete-excluded`·백업 없는 `--ignore-errors` 차단)으로 삭제 대상이 남는 케이스가 확인되어도 **원인 안내·진단 강화만 우선 제공**(안전 규칙 유지, 위험 옵션 완화 필요 시 별도 합의로 분리) / 폐기 대안: 명시적 확인 절차 후 위험 옵션 허용까지 이번 작업에 포함.
- **가정과 리스크**:
  - 사용자가 과거 장애 당시 원본→대상 종류·이력 상태·잔류 패턴을 기억하지 못하므로 단일 가설에 고정하지 않고 후보 원인 전체를 2회 비교 테스트로 망라 검증한다.
  - Windows GUI·설치본 검증(`test:e2e`, `build:win`)은 Windows PowerShell 세션에서 실행해야 하며 `node_modules` 바이너리 환경(WSL vs Windows) 불일치에 주의한다.
  - rclone 버전 차이에 따른 로그 문구 변화 가능성은 `tests/fixtures/rclone/` 실제 `rclone v1.75.1` 출력과 프로브 재실행으로 통제한다.

### 인계 충실성 대조표 (11범주)
| 범주 | intent.md 기록 위치 | spec.md 반영 | plan.md 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `## 배경 · 결정 · 참조` `- 원 요구:` | §1 | §2 | 통과 |
| ② 문제·영향 | `## 문제 (Problem)` | §1·§2 | §5 | 통과 |
| ③ 제안 결과 | `## 제안 결과 (Proposed outcome)` | §4·§8 | §3 | 통과 |
| ④ 영향 시스템·`경로:라인` | `## 영향 사용자 및 시스템` + `- 참조:` | §3 | §2 | 통과 |
| ⑤ 제약·금지·불변 계약 | `## 제약 (Constraints)` | §5·§7 | §5 | 통과 |
| ⑥ 결정 `D-n`·근거·폐기 대안 | `- D-01:`, `- D-02:` | §9 | §5 | 통과 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` | §2 | §5 | 통과 |
| ⑧ 용어·표기·선호·기각 접근 | `- D-01:`·`- D-02:` 폐기 대안, 확정 답변 | §6·§7 | §5 | 통과 |
| ⑨ 환경·재현 | `- 환경·재현:` | §5·§9 | §2·§4 | 통과 |
| ⑩ 미확정·가정 | `## 미해결 질문`(`[x]` 확정)·`## 제약` | §9·§10 | §5 | 통과 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:` | §1·§9(모의 독해) | §3·§6 | 통과 |

- **인계 충실성 3종 검증**:
  - `경로:라인` ±0행 재실존: 통과 (`zAgent-researcher` 전 인용 경로 ±0행 실존 확인 완료).
  - 원문 보존(수치·명령·`경로:라인`·버전): 통과 (`rclone v1.75.1 · Windows 11 x64`, `exit 7`, `--delete-excluded`·`--no-check-dest`·`--max-delete -1`·`--dump*`·`--ignore-errors`·`--delete-after`·`--create-empty-src-dirs`·`--files-only`, 모든 `경로:라인` 원문 보존).
  - 모의 독해 1줄 판정: 통과 — 새 세션이 `spec.md`·`plan.md`만으로 임시 폴더 2회 비교 테스트(안전 규칙 유지 vs 미적용) → 원인 판정 → GUI 결함 수정(해당 시)·삭제 잔류 진단/안내 구현 → Tier 3 전체 검증까지 추가 질의 없이 실행 가능.

## 10. 미해결 질문 (Open questions)
없음
