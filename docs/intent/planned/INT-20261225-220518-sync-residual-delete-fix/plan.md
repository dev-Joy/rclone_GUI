# Plan: sync 시 대상 폴더의 삭제 대상 파일·폴더 잔류 해소
- Intent: [INT-20261225-220518](intent.md) | Tier: 3 | 작성일: 2026-12-26
- Intent updated_at: 2026-12-25T22:13:58+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **등급**: **Tier 3 (Strict)**
- **산정 근거**:
  1. 안전 게이트·명령 빌더(`command-builder.ts`, `run-gates.ts`, `run-service.ts`), 비교·실행 엔진(`compare-service.ts`, `diff-engine.ts`, `run-plan.ts`), 로그 파서·진단(`log-parser.ts`, `run-output.ts`, `delete-residual.ts`), 자동 스케줄러 알림(`scheduler.ts`), 다수 렌더러 UI(`job-steps.ts`, `JobWorkspace.tsx`, `file-diff-view.ts`, `DeleteConfirmModal.tsx`, `RunView.tsx`, `HistoryDetail.tsx`)에 걸친 다계층 변경이다.
  2. 실제 `rclone` 프로브 실측·fixture 생성, 통합 테스트(`pnpm run test:int`), Electron Playwright E2E(`pnpm run test:e2e`, 콘솔 오류 0건), Windows 패키징 빌드(`pnpm run build:win`)가 모두 필수 검증 대상이다.
  3. `AGENTS.md §1` 불변 안전 규칙(`spawnTransfer` 단일 경로, `BLOCKED_FLAGS`, 사전 확인 dry-run, `--max-delete` 백스톱) 보호 검증이 필요해 상시 2-pass 정합성 검증을 적용한다.

## 2. 실행 순서 (Steps)

### Step 1. `ENOTEMPTY` 실측 프로브 추가 및 fixture·노하우 기록 (FR-04)
- **작업 내용**:
  - `scripts/probes/rclone-probes.mjs` (`:1206-1235` 인접)에 삭제 대상 하위 폴더 안 ① 제외 패턴 파일(`--exclude`), ② `--skip-links` 심볼릭 링크가 남아 `sync` 실행 시 `exitCode === 0`이면서 해당 폴더가 삭제되지 않는(`ENOTEMPTY`) 실측 케이스를 추가한다.
  - `node scripts/probes/rclone-probes.mjs`를 실행해 임시 폴더 기준 실측 stdout/stderr/stats fixture를 `tests/fixtures/rclone/`에 저장한다(실사용자 경로·`rclone.conf` 비노출 준수).
  - `docs/knowhow/rclone-notes.md`에 날짜·rclone 버전·OS·명령·결과·앱에 준 영향을 기록한다(`AGENTS.md §9`).
- **검증**: `tests/fixtures/rclone/` 신규 fixture 생성 확인 및 실측 로그·`stats.deletedDirs` 확인.
- **롤백**: `git checkout -- scripts/probes/rclone-probes.mjs docs/knowhow/rclone-notes.md` 및 신규 fixture 파일 삭제.

### Step 2. 새 작업 기본 `scope: "all"` 전환 및 `sync` 빈 폴더 비교 산출 체인 구현 (FR-01, FR-02)
- **작업 내용**:
  - `src/shared/defaults.ts:60-61`의 `createJobDraft` 기본 `scope`를 `"all"`로 변경한다(`src/shared/schemas/job.ts:137`의 `zJobStoredDraft` 기본 `"files"`는 하위 호환을 위해 불변 유지).
  - `src/main/rclone/command-builder.ts:287-302`(`buildLsjsonArgs`)에서 `mode === "sync"`일 때 `scope === "files"`여도 `--files-only`를 생략하도록 확장하고(`BLOCKED_FLAGS` `:50-82` 및 `buildTransferArgs` `:344-371` `--create-empty-src-dirs` 조건 유지), `src/main/services/command-preview.ts:61,75`를 동반 갱신한다.
  - `src/main/services/compare-service.ts:404-413,570-580`에서 `mode === "sync"` 시 `scope === "files"`여도 폴더 목록을 수집해 `diffFileLists`에 전달한다.
  - `src/shared/diff-engine.ts:206-225,290-332`에서 `mode === "sync"` + `scope === "files"`일 때 `createDirs`는 `0`으로 고정하고 `deleteDirs`만 정상 산출한다(`f_Key` `:60-63` NFC·`caseOnly` `:261` 불변).
- **검증**: `pnpm run check` 대상 단위 테스트(`command-builder.test.ts`, `command-preview.test.ts`, `schemas.test.ts`, `compare-service.test.ts`, `diff-engine` 관련 테스트).
- **롤백**: `git checkout -- src/shared/defaults.ts src/main/rclone/command-builder.ts src/main/services/command-preview.ts src/main/services/compare-service.ts src/shared/diff-engine.ts`.

### Step 3. 빈 폴더 단독 삭제 수동·자동 실행 및 사전 확인 안전 게이트 통합 (FR-03, FR-07)
- **작업 내용**:
  - `src/shared/run-plan.ts:23-37,50-52,59-68`, `src/shared/plan-token.ts:25,52,75-76`, `src/shared/run-gates.ts:87-96`, `src/lib/run-view.ts:49-96`에서 `deleteFiles === 0 && deleteDirs > 0`일 때 `hasPlannedChanges === true`, `canStartRun` 활성 및 계획 토큰 일치 동작을 점검·보완한다.
  - `src/main/services/run-service.ts:258-264`(`f_CheckRealGate` `confirmedDeleteDirs`), `:279-335`(`f_CheckAutoGate` — `deleteDirs > 0` 시 `noop` 스킵 대신 자동 삭제 조건 적용), `:951-953`(`runPreflight` `compareDirs: ctx.job.scope === "all" || ctx.job.mode === "sync"`)를 통합 정비한다(`spawnTransfer` `:975` 단일 진입점 및 `isLargeDelete` `10%`·`caseOnlyFiles` 차단 불변).
  - `src/pages/DeleteConfirmModal.tsx:79-84,131,168-190` (`:186` 안내 문구 분기) 및 `src/pages/CompareView.tsx:100-102`에서 빈 폴더 단독 삭제 확인 표시를 점검·보완한다.
- **검증**: `run-plan.test.ts`, `run-view.test.ts`, `run-service.test.ts` 및 `pnpm run check`.
- **롤백**: `git checkout -- src/shared/run-plan.ts src/shared/plan-token.ts src/shared/run-gates.ts src/lib/run-view.ts src/main/services/run-service.ts src/pages/DeleteConfirmModal.tsx src/pages/CompareView.tsx`.

### Step 4. `ENOTEMPTY` 미삭제 폴더 감지·진단 문구 및 자동 실행 알림 연계 (FR-04, FR-05)
- **작업 내용**:
  - 삭제 진단 스키마에 `zDeleteSkipReason` 값 `"dir_not_empty"` 및 `zDeleteDiagnostic` 선택적 컨텍스트 필드(`hasExcludes?: boolean`, `skipLinks?: boolean`)를 추가한다(SQLite DDL 변경 없음, 기존 저장 JSON 역직렬화 호환).
  - `src/main/parsers/log-parser.ts:169-175`(`detectDeleteSkip`)에 Step 1 실측 fixture 근거 기반 `"dir_not_empty"` 로그 패턴 감지를 추가한다.
  - `src/main/parsers/run-output.ts:180-209`(`f_BuildDeleteDiagnostic`, 억제 조건 `:193-200`)에서 `mode === "sync" && !dryRun` 실행 시 `status === "success"`이더라도 `plan.deleteDirs > 0 && stats !== null && stats.deletedDirs < plan.deleteDirs` 또는 `detectDeleteSkip` `"dir_not_empty"` 감지 시 `status: "success"`를 유지한 채 `deleteDiagnostic`을 생성한다(파일 삭제 수 단독 차이 오탐 방지 경계 `run-output.test.ts:486-504` 보존).
  - `src/main/services/run-service.ts:882-902`(`decide`)에서 `ctx.excludes.patterns.length > 0`·`ctx.job.options.skipLinks`를 진단 생성기에 전달한다.
  - `src/shared/delete-residual.ts:1-110`에 `"dir_not_empty"` 라벨·우선순위·제외 규칙/심볼릭 링크 대응 안내 문구를 추가한다.
  - `src/main/services/scheduler.ts:103-110`(`autoOutcomeNotice` `case "success"`)에 `outcome.deleteNote` 경고 알림을 연계한다.
- **검증**: `log-parser.test.ts`, `run-output.test.ts`, `delete-residual.test.ts`, `scheduler.test.ts` 및 `pnpm run check`.
- **롤백**: `git checkout -- src/shared/ src/main/parsers/log-parser.ts src/main/parsers/run-output.ts src/main/services/run-service.ts src/main/services/scheduler.ts`.

### Step 5. `copy` 모드 `'복사'` 라벨 분리 및 화면 연동 점검 (FR-06, FR-05)
- **작업 내용**:
  - `src/lib/job-steps.ts:183-195`(`syncButtonText`) 및 `:202-218`(`planFooterText`)에서 `mode === "copy"`이면 `"복사 ..."` / `"이 비교 결과로 복사할 수 있습니다"`를 반환하도록 분기한다.
  - `src/pages/JobWorkspace.tsx:208,256`에서 `job.mode === "copy"`이면 `"복사 명령 복사"` / `"복사 명령을 복사했습니다."`로 분기한다(`:151` `job === null` 폴백 및 DOM ID `#job-sync` 유지).
  - `src/lib/file-diff-view.ts:67`(`ABSENT_DEST_TEXT`)을 `:120-124`와 일관되게 `mode`별 `"복사하면"`/`"동기화하면"` 분기한다.
  - `RunView.tsx:74,175-181`, `HistoryDetail.tsx:38,87-89,122-128`, `RunStatsGrid.tsx:51`, `run-store.ts:89,96-102`, `use-run-flow.ts:102`에서 `dir_not_empty` 진단 카드·warning 토스트·`confirmedDeleteDirs` 연동을 점검한다.
- **검증**: `job-steps.test.ts` 및 `pnpm run check`, `pnpm run format:check`.
- **롤백**: `git checkout -- src/lib/job-steps.ts src/lib/file-diff-view.ts src/pages/JobWorkspace.tsx`.

### Step 6. 단위·통합·E2E 테스트 보강 및 전수 검증 (AC-01~AC-08)
- **작업 내용**:
  - 단위 테스트 갱신 및 신규 케이스 추가: `tests/unit/job-steps.test.ts:360-420`, `command-builder.test.ts:205-229,243-267`, `command-preview.test.ts:17,57-66`, `schemas.test.ts:125-127`, `compare-service.test.ts:49,390`, `run-service.test.ts:53,116,1299-1477`, `run-plan.test.ts:77-97`, `run-view.test.ts:37,93,211-269`, `run-output.test.ts:486-504`, `delete-residual.test.ts:46-140`, `log-parser.test.ts:15-65`, `scheduler.test.ts:563-615`.
  - 실제 rclone 통합 테스트 갱신·추가: `tests/integration/run.scope.test.ts:129`, `tests/integration/run.sync.test.ts:121` (`sync`+`scope: "files"` 빈 폴더 삭제, 하위 폴더 제외 파일·`skipLinks` `ENOTEMPTY` 시 `status: "success"` + `dir_not_empty` 진단).
  - Electron E2E 테스트 및 확인 도구 갱신·추가: `tests/e2e/compare-copy.spec.ts:70,102`, `tests/e2e/empty-dirs.spec.ts:91`, `tests/e2e/delete-diagnostic.spec.ts:1-133`, `tests/e2e/app-harness.ts:69`, `scripts/dev/drive-app.mjs:1032`.
- **검증**: `pnpm run check`, `pnpm run format:check`, `pnpm run test:int`, Windows PowerShell에서 `pnpm run test:e2e`(콘솔 오류 0건).
- **롤백**: `git checkout -- tests/ scripts/dev/drive-app.mjs`.

### Step 7. Windows 패키징 빌드 및 변경 이력·워크로그 기록 (AGENTS.md §6~§7)
- **작업 내용**:
  - Windows PowerShell에서 `pnpm run build:win` 실행 성공을 확인한다.
  - 사용자에게 보이는 변경 요약을 `docs/CHANGELOG.md`에 기록하고, `docs/works/WORKS.md` 및 `docs/works/WORKS_HISTORY.md`에 작업 내역을 기록한다.
- **검증**: `pnpm run check`, `pnpm run format:check`, `pnpm run build:win` 최종 통과 확인.
- **롤백**: `git checkout -- docs/CHANGELOG.md docs/works/`.

## 3. Intent 태스크 매핑
> `intent.md` 본문은 본 단계에서 수정하지 않으며, 구현 착수(`planned → active`) 시 기존 `T-01`을 아래 Step 1~7 단위로 원자 분해한다.

| Intent 태스크 | 상태 | 매핑 Plan Steps | 매핑 요구사항 (FR) |
| :--- | :--- | :--- | :--- |
| `T-01 [P2] (착수 시 분해 예정)` | 미착수 (`[ ]`) | Step 1 → Step 2 → Step 3 → Step 4 → Step 5 → Step 6 → Step 7 | FR-01 ~ FR-07, AC-01 ~ AC-08 |

## 4. 검증 계획 (DoD)
- **정합성 게이트 (§A SSOT)**:
  `게이트: 필수(하드) / 근거: ① Tier 3(안전 게이트·명령 빌더·비교/실행·파서·UI 다계층 변경 및 실측 프로브·E2E 수반) / 방식: 2-pass / 미검증: 해당 없음`
- **필수 검증 체크리스트 (Tier 3 Strict + `AGENTS.md §6`)**:
  - [ ] `pnpm run check` 통과 (typecheck + oxlint + eslint + 전체 단위 테스트, Exit Code 0)
  - [ ] `pnpm run format:check` 통과 (oxfmt 공백 4칸·큰따옴표·LF, Exit Code 0)
  - [ ] `node scripts/probes/rclone-probes.mjs` 실측 완료 및 `tests/fixtures/rclone/` 신규 `ENOTEMPTY` fixture·`docs/knowhow/rclone-notes.md` 반영
  - [ ] `pnpm run test:int` 통과 (실제 rclone `sync`+`scope: "files"` 빈 폴더 삭제 및 `ENOTEMPTY` 진단 검증)
  - [ ] Windows PowerShell `pnpm run test:e2e` 통과 (renderer 콘솔 오류 0건, `#job-sync` 복사/동기화 라벨·빈 폴더 삭제·`#run-delete-diagnostic`/`#history-delete-diagnostic` 확인)
  - [ ] Windows PowerShell `pnpm run build:win` 성공 (NSIS x64 산출물 생성 확인)
  - [ ] `AGENTS.md §1` 안전 규칙(`BLOCKED_FLAGS` 무변경, `spawnTransfer` 단일 경로, `shell: false`, 비밀·실경로 비노출) 위반 0건
  - [ ] `docs/CHANGELOG.md`·`docs/works/WORKS.md`·`docs/works/WORKS_HISTORY.md` 기록 완료
  - [ ] `zAgent-conformance-reviewer` 2-pass 정합성 검증 `PASS` (또는 비차단 근거 1줄 `PASS_WITH_NOTES`) 확보

## 5. 리스크 · 파급
- **파급 범위**:
  - 새 작업 기본 `scope: "all"` 전환은 `createJobDraft` 호출부 및 기존 테스트(`schemas.test.ts`, `compare-service.test.ts`, `run-service.test.ts`, `app-harness.ts`)의 기본값 가정에 영향을 준다.
  - `mode === "sync"` + `scope === "files"`에서 `--files-only`를 제외하면 `command-builder.test.ts`, `command-preview.test.ts`의 인자 스냅샷이 갱신되어야 한다.
  - `copy` 모드 `"복사"` 라벨 분리는 `job-steps.test.ts`, `compare-copy.spec.ts`, `scripts/dev/drive-app.mjs:1032`의 버튼 텍스트 탐색에 영향을 준다(`#job-sync` ID는 유지해 셀렉터 호환성 보존).
- **리스크 완화**:
  - `zJobStoredDraft` 기본값은 `"files"`로 유지하고 `zDeleteDiagnostic` 신규 필드는 optional로만 추가해 기존 사용자 DB 무중단 호환을 보장한다.
  - `status === "success"`에서의 `deleteDiagnostic`은 폴더 미삭제(`plan.deleteDirs > 0 && stats.deletedDirs < plan.deleteDirs`) 또는 명시적 `ENOTEMPTY` 로그 감지로 엄격히 한정해 파일 삭제 수 오탐(`run-output.test.ts:486-504`) 및 자동 실행 연속 실패 오경보를 원천 차단한다.
  - `AGENTS.md §1.3` `BLOCKED_FLAGS`는 절대 수정하지 않고 기존 `command-builder.test.ts` 차단 어설션으로 회귀를 자동 방지한다.
- **롤백 전략**: 각 Step은 독립 모듈 경계로 구성되어 있어 결함 발생 시 해당 Step 단위 `git checkout -- <경로>`로 즉시 원복 가능하며, DB 스키마 변경이 없어 데이터 롤백 비용이 0이다.

## 6. 실행 흐름

```mermaid
flowchart TD
    S0["Gate 개방 확인 (spec.md · plan.md 최신성)"] --> S1["Step 1: rclone ENOTEMPTY 프로브 실측 · fixture · rclone-notes.md"]
    S1 --> S2["Step 2: 기본 scope all 전환 · sync 빈 폴더 비교 산출"]
    S2 --> S3["Step 3: 빈 폴더 삭제 수동/자동 실행 · 사전 확인 안전 게이트 통합"]
    S3 --> S4["Step 4: dir_not_empty 파서 · 진단 · scheduler 경고 알림"]
    S4 --> S5["Step 5: copy 모드 복사 라벨 분리 · 화면 연동 점검"]
    S5 --> S6["Step 6: 단위 · 통합(test:int) · E2E(test:e2e) 보강 및 실행"]
    S6 --> Check{"전수 검증 통과?"}
    Check -- "실패 (최대 3회 루프)" --> Fix["원인 Step 회귀 수정"]
    Fix --> S6
    Check -- "통과" --> S7["Step 7: build:win · CHANGELOG · WORKS 기록"]
    S7 --> Rev["zAgent-conformance-reviewer 2-pass 정합성 검증"]
    Rev --> Done["완료 보고 (active 유지, done 전이는 사용자 확인 후)"]
```
