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
  - `scripts/probes/rclone-probes.mjs` (`:1206-1236` 인접)에 삭제 대상 하위 폴더 안 ① 제외 패턴 파일(필터), ② `--skip-links` 링크(심볼릭 링크 권한이 없으면 junction)가 남아 `sync` 실행 시 `exitCode === 0`이면서 해당 폴더가 삭제되지 않는(`ENOTEMPTY`) 실측 케이스를 추가한다.
  - `node scripts/probes/rclone-probes.mjs`를 실행해 임시 폴더 기준 실측 stdout/stderr/stats fixture를 `tests/fixtures/rclone/`에 저장한다(실사용자 경로·`rclone.conf` 비노출 준수).
  - `docs/knowhow/rclone-notes.md`에 날짜·rclone 버전·OS·명령·결과·앱에 준 영향을 기록한다(`AGENTS.md §9`).
- **검증**: `tests/fixtures/rclone/` 신규 fixture 생성 확인 및 실측 로그·`stats.deletedDirs` 확인.
- **결과 (2026-12-26, `rclone-notes.md` `#65`)**: 폴더가 남아도 exit 0·`errors: 0`이고 `deletedDirs`는 시도한 수와 같으며 `-v` 로그에 실패 줄이 없다. 이에 따라 Step 4를 실행 뒤 대상 폴더 목록 대조로 바꿨다(`spec.md §9.1`).
- **롤백**: `git checkout -- scripts/probes/rclone-probes.mjs docs/knowhow/rclone-notes.md` 및 신규 fixture 파일 삭제.

### Step 2. 새 작업 기본 `scope: "all"` 전환 및 `sync` 빈 폴더 비교 산출 체인 구현 (FR-01, FR-02)
- **작업 내용**:
  - `src/shared/defaults.ts:63-64`의 `createJobDraft` 기본 `scope`를 `"all"`로 변경한다(`src/shared/schemas/job.ts:137`의 `zJobStoredDraft` 기본 `"files"`는 하위 호환을 위해 불변 유지).
  - `src/shared/run-plan.ts`에 `compareListsDirs(job)`(`scope === "all" || mode === "sync"`)을 추가하고, `compare-service.ts:579`와 `src/main/services/command-preview.ts:61`이 `buildLsjsonArgs`에 넘기는 `scope`를 이에 맞춘다. `buildLsjsonArgs` 시그니처, `BLOCKED_FLAGS`(`command-builder.ts:51-83`), 전송 명령의 `job.scope`(`command-preview.ts:75`, `--create-empty-src-dirs` 조건)는 불변이다.
  - `src/main/services/compare-service.ts:404-413`에서 `compareListsDirs(job)`이면 폴더 목록을 `diffFileLists`에 전달하고, `f_DestEmptyDirs`(`:157-166`, 호출 `:377`)가 `files` 범위 `sync`에서도 대상의 빈 폴더 지원 여부를 조회하게 한다.
  - `src/shared/diff-engine.ts:211-225,290-298,308-332`의 `diffFileLists`에 선택 인자 `dirActions: { create, delete }`를 추가해 요약과 폴더 변경 목록을 함께 거른다. `create`는 `scope === "all"`일 때만, `delete`는 `sync`이면서 `destCanHaveEmptyDirs === false`일 때만 끈다(`f_Key` `:60-63` NFC·`caseOnly` 불변).
  - `src/pages/JobEditor.tsx`의 "파일만" 설명에 동기화하면 대상에만 있는 폴더도 지운다는 문구를 더한다.
- **반영 단위**: Step 2와 Step 3은 한 묶음으로 반영한다(Step 2만 들어가면 `files` 범위 `sync`의 사전 확인이 폴더 수를 검증하지 않는다).
- **검증**: `pnpm run check` 대상 단위 테스트(`command-builder.test.ts`, `command-preview.test.ts`, `schemas.test.ts`, `compare-service.test.ts`, `diff-engine` 관련 테스트).
- **롤백**: `git checkout -- src/shared/defaults.ts src/shared/run-plan.ts src/pages/JobEditor.tsx src/main/services/command-preview.ts src/main/services/compare-service.ts src/shared/diff-engine.ts`.

### Step 3. 빈 폴더 단독 삭제 수동·자동 실행 및 사전 확인 안전 게이트 통합 (FR-03, FR-07)
- **작업 내용**:
  - `src/shared/run-plan.ts:22-37,50-52,59-68`, `src/main/services/plan-token.ts:76`, `src/shared/run-gates.ts:87-96`, `src/lib/run-view.ts:49-94`, `src/lib/use-run-flow.ts:109`은 이미 `deleteDirs`를 처리하므로 `deleteFiles === 0 && deleteDirs > 0`일 때 `hasPlannedChanges === true`, `canStartRun` 활성, 계획 토큰 일치를 테스트로 확인하고 "전체 범위만"이라고 적은 주석만 고친다.
  - `src/main/services/run-service.ts:258-264`(`f_CheckRealGate` `confirmedDeleteDirs`), `:284-340`(`f_CheckAutoGate` — `deleteDirs > 0` 시 `noop` 스킵 대신 자동 삭제 조건 적용), `:950-952`(`runPreflight` `compareDirs: compareListsDirs(ctx.job)`) 가운데 실제 코드 변경은 `:951` 한 곳이고 나머지는 동작을 확인한다. `--max-delete`에는 폴더 수를 더하지 않는다(`spawnTransfer` `:980` 단일 진입점 및 `isLargeDelete` `10%`·`caseOnlyFiles` 차단 불변).
  - `src/pages/DeleteConfirmModal.tsx:81-84,131,168-190` (`:186` 안내 문구 분기) 및 `src/pages/CompareView.tsx:99-101`에서 빈 폴더 단독 삭제 확인 표시를 점검·보완한다.
- **검증**: `run-plan.test.ts`, `run-view.test.ts`, `run-service.test.ts` 및 `pnpm run check`.
- **롤백**: `git checkout -- src/shared/run-plan.ts src/main/services/plan-token.ts src/shared/run-gates.ts src/lib/run-view.ts src/main/services/run-service.ts src/pages/DeleteConfirmModal.tsx src/pages/CompareView.tsx`.

### Step 4. `ENOTEMPTY` 미삭제 폴더 감지·진단 문구 및 자동 실행 알림 연계 (FR-04, FR-05)
- **작업 내용**:
  - 삭제 진단 스키마(`src/shared/schemas/run.ts:63-77`)에 `zDeleteSkipReason` 값 `"dir_not_empty"` 및 `zDeleteDiagnostic` 선택적 컨텍스트 필드(`hasExcludes?: boolean`, `skipLinks?: boolean`, `residualDirs?: number`)를 추가한다(SQLite DDL 변경 없음, 기존 저장 JSON 역직렬화 호환).
  - `src/main/parsers/log-parser.ts`에 `Removing directory` 줄의 폴더 경로를 뽑는 `removedDirPath`를 추가한다(`detectDeleteSkip` 불변).
  - `src/main/rclone/command-builder.ts`에 폴더만 조회하는 `buildLsjsonDirsArgs`를, 신규 `src/main/services/residual-dirs.ts`에 시도한 경로 중 대상에 남은 수를 세는 `countResidualDirs`(실패·취소·시간 초과는 `null`)를 추가한다.
  - `src/main/parsers/run-output.ts`에 순수 함수 `withResidualDirs`를 추가해 `success`이고 `residualDirs > 0`일 때만 `status: "success"`를 유지한 채 `dir_not_empty` 진단을 붙인다. `f_BuildDeleteDiagnostic`(`:178-207`)은 고치지 않는다(`run-output.test.ts:486-504` 경계 보존).
  - `src/main/services/run-service.ts`: `onLine`(`:1057-1093`)에서 시도한 폴더 경로를 모으고 `runPreflight` 끝에서 비운다. `execute`(`:874` `decide` 뒤)에서 게이트를 거친 실제 `sync`가 `success`이고 모은 경로가 있을 때만, 제외 파일을 지우기 전·락을 잡은 상태에서 조회한다. 조회 실패·취소 시 진단만 생략하고 `success`를 유지한다. `ctx.excludes.patterns.length > 0`·`ctx.job.options.skipLinks`를 진단에 함께 넣는다.
  - `src/shared/delete-residual.ts:1-110`에 `"dir_not_empty"` 라벨·우선순위·제외 규칙/심볼릭 링크 대응 안내 문구(남은 폴더 수 포함)를 추가한다.
  - `src/main/services/scheduler.ts:98-104`(`autoOutcomeNotice` `case "success"`)에 `deleteNote` 경고 알림을 연계한다.
- **검증**: `log-parser.test.ts`, `run-output.test.ts`, `delete-residual.test.ts`, `scheduler.test.ts`, `run-service.test.ts`, 신규 `residual-dirs.test.ts`(잔류·없음·조회 실패·취소) 및 `pnpm run check`.
- **롤백**: `git checkout -- src/shared/ src/main/parsers/log-parser.ts src/main/parsers/run-output.ts src/main/rclone/command-builder.ts src/main/services/run-service.ts src/main/services/scheduler.ts` 및 신규 `src/main/services/residual-dirs.ts` 삭제.

### Step 5. `copy` 모드 `'복사'` 라벨 분리 및 화면 연동 점검 (FR-06, FR-05)
- **작업 내용**:
  - `src/lib/job-steps.ts:183-195`(`syncButtonText`) 및 `:209-221`(`planFooterText`)에서 `mode === "copy"`이면 `"복사 ..."` / `"이 비교 결과로 복사할 수 있습니다"`를 반환하도록 분기한다.
  - `src/pages/JobWorkspace.tsx:218,271`에서 `job.mode === "copy"`이면 `"복사 명령 복사"` / `"복사 명령을 복사했습니다."`로 분기한다(`:161` `job === null` 폴백 및 DOM ID `#job-sync` 유지).
  - `src/lib/file-diff-view.ts:67`(`ABSENT_DEST_TEXT`)을 `:120-124`와 일관되게 `mode`별 `"복사하면"`/`"동기화하면"` 분기한다.
  - `RunView.tsx:74,172`, `HistoryDetail.tsx:46,134`, `RunStatsGrid.tsx:51`, `run-store.ts:91,96-102`, `src/lib/use-run-flow.ts:109`에서 `dir_not_empty` 진단 카드·warning 토스트·`confirmedDeleteDirs` 연동을 점검한다.
- **검증**: `job-steps.test.ts` 및 `pnpm run check`, `pnpm run format:check`.
- **롤백**: `git checkout -- src/lib/job-steps.ts src/lib/file-diff-view.ts src/pages/JobWorkspace.tsx`.

### Step 6. 단위·통합·E2E 테스트 보강 및 전수 검증 (AC-01~AC-08)
- **작업 내용**:
  - 단위 테스트 갱신 및 신규 케이스 추가: `tests/unit/job-steps.test.ts:360-430`, `command-builder.test.ts:204-232,246-273`, `command-preview.test.ts:17,57-65`, `schemas.test.ts:125-129`, `compare-service.test.ts:49,390`, `run-service.test.ts:53,116,1300-1531`, `run-plan.test.ts:77-99`, `run-view.test.ts:37,93,211-271`, `run-output.test.ts:486-504`, `delete-residual.test.ts:46-141`, `log-parser.test.ts:15-63`, `scheduler.test.ts:563-615`.
  - 실제 rclone 통합 테스트 갱신·추가: `tests/integration/run.scope.test.ts:129`, `tests/integration/run.sync.test.ts:121` (`sync`+`scope: "files"` 빈 폴더 삭제, 하위 폴더 제외 파일 `ENOTEMPTY` 시 `status: "success"` + `dir_not_empty` 진단).
  - Electron E2E 테스트 갱신·추가: `tests/e2e/compare-copy.spec.ts:70,102`, `tests/e2e/empty-dirs.spec.ts:91`, `tests/e2e/delete-diagnostic.spec.ts:1-133`, `tests/e2e/app-harness.ts:69`.
  - 확인 도구 `scripts/dev/drive-app.mjs`: copy 흐름의 출력 라벨·주석 문구만 수정, 검사 조건은 변경 불필요(`:1032`가 `sync` 작업의 `"동기화: "` 라벨을 검사해 새 라벨과 맞음).
- **검증**: `pnpm run check`, `pnpm run format:check`, `pnpm run test:int`, Windows PowerShell에서 `pnpm run test:e2e`(콘솔 오류 0건).
- **롤백**: `git checkout -- tests/ scripts/dev/drive-app.mjs`.

### Step 7. Windows 패키징 빌드 및 변경 이력·워크로그 기록 (AGENTS.md §6~§7)
- **작업 내용**:
  - Windows PowerShell에서 `pnpm run build:win` 실행 성공을 확인한다.
  - 사용자에게 보이는 변경 요약을 `docs/CHANGELOG.md`에 기록하고, `docs/works/WORKS.md` 및 `docs/works/WORKS_HISTORY.md`에 작업 내역을 기록한다.
- **검증**: `pnpm run check`, `pnpm run format:check`, `pnpm run build:win` 최종 통과 확인.
- **롤백**: `git checkout -- docs/CHANGELOG.md docs/works/`.

## 3. Intent 태스크 매핑
> `intent.md`의 태스크는 구현 착수 때 Step 1~7 단위로 나눴다. 상태는 2026-12-26 기준이다.

| Intent 태스크 | 상태 | 매핑 Plan Steps | 매핑 요구사항 (FR·AC) |
| :--- | :--- | :--- | :--- |
| `T-01 [P2]` | 완료 (`[x]`) | Step 1 | FR-04, AC-04 |
| `T-02 [P2]` | 완료 (`[x]`) | Step 2 | FR-01, FR-02, AC-01, AC-02 |
| `T-03 [P2]` | 완료 (`[x]`) | Step 3 | FR-03, FR-07, AC-02, AC-03 |
| `T-04 [P2]` | 완료 (`[x]`) | Step 4 | FR-04, FR-05, AC-04 ~ AC-06 |
| `T-05 [P2]` | 완료 (`[x]`) | Step 5 | FR-05, FR-06, AC-06, AC-07 |
| `T-06 [P2]` | 완료 (`[x]`) | Step 6 | AC-01 ~ AC-08 |
| `T-07 [P2]` | 완료 (`[x]`) | Step 7 | NFR-05, AC-08 |

## 4. 검증 계획 (DoD)
- **정합성 게이트 (§A SSOT)**:
  `게이트: 필수(하드) / 근거: ① Tier 3(안전 게이트·명령 빌더·비교/실행·파서·UI 다계층 변경 및 실측 프로브·E2E 수반) / 방식: 2-pass + 재판정·최종 확인 / 미검증: 해당 없음`
- **필수 검증 체크리스트 (Tier 3 Strict + `AGENTS.md §6`)**:
  - [x] `pnpm run check` 통과 (typecheck + oxlint + eslint + 전체 단위 테스트, Exit Code 0) — 91파일 1,575건
  - [x] `pnpm run format:check` 통과 (oxfmt 공백 4칸·큰따옴표·LF, Exit Code 0) — 411파일
  - [x] `node scripts/probes/rclone-probes.mjs` 실측 완료 및 `tests/fixtures/rclone/` 신규 `ENOTEMPTY` fixture·`docs/knowhow/rclone-notes.md` 반영
  - [x] `pnpm run test:int` 통과 (실제 rclone `sync`+`scope: "files"` 빈 폴더 삭제 및 `ENOTEMPTY` 진단 검증) — 84 통과·19 skip
  - [x] Windows PowerShell `pnpm run test:e2e` 통과 (renderer 콘솔 오류 0건, `#job-sync` 복사/동기화 라벨·빈 폴더 삭제·`#run-delete-diagnostic`/`#history-delete-diagnostic` 확인) — 32건
  - [x] Windows PowerShell `pnpm run build:win` 성공 (NSIS x64 산출물 생성 확인) — 0.1.93
  - [x] `AGENTS.md §1` 안전 규칙(`BLOCKED_FLAGS` 무변경, `spawnTransfer` 단일 경로, `shell: false`, 비밀·실경로 비노출) 위반 0건
  - [x] `docs/CHANGELOG.md`·`docs/works/WORKS.md`·`docs/works/WORKS_HISTORY.md` 기록 완료
  - [x] `zAgent-conformance-reviewer` 2-pass 정합성 검증 `PASS` (또는 비차단 근거 1줄 `PASS_WITH_NOTES`) 확보 — 최종 확인 `PASS_WITH_NOTES`([result.md](result.md))

## 5. 리스크 · 파급
- **파급 범위**:
  - 새 작업 기본 `scope: "all"` 전환은 `createJobDraft` 호출부 및 기존 테스트(`schemas.test.ts`, `compare-service.test.ts`, `run-service.test.ts`, `app-harness.ts`)의 기본값 가정에 영향을 준다.
  - `mode === "sync"` + `scope === "files"`의 비교 명령에서 `--files-only`가 빠지므로 `command-preview.test.ts`, `compare-service.test.ts`의 인자 기대값이 갱신되어야 한다(`buildLsjsonArgs` 자체는 불변).
  - 기존 `files` 범위 `sync` 자동 실행은 대상 전용 폴더가 있고 `allowDeletes`가 꺼져 있으면 새로 차단될 수 있다(`spec.md §7-4`). `docs/CHANGELOG.md`에 적는다.
  - 지울 수 없는 폴더는 다음 비교에도 계획에 잡혀 자동 실행 주기마다 실행·경고가 반복될 수 있다. 알림 억제는 범위 밖이다.
  - `copy` 모드 `"복사"` 라벨 분리는 `job-steps.test.ts`, `compare-copy.spec.ts`의 버튼 텍스트 탐색에 영향을 준다(`#job-sync` ID는 유지해 셀렉터 호환성 보존).
- **리스크 완화**:
  - `zJobStoredDraft` 기본값은 `"files"`로 유지하고 `zDeleteDiagnostic` 신규 필드는 optional로만 추가해 기존 사용자 DB 무중단 호환을 보장한다.
  - `status === "success"`에서의 `deleteDiagnostic`은 실행 뒤 대상 폴더 목록에 삭제 시도 폴더가 실제로 남아 있을 때(`residualDirs > 0`)로 한정하고 조회 실패·취소 시 생략해 파일 삭제 수 오탐(`run-output.test.ts:486-504`) 및 자동 실행 연속 실패 오경보를 원천 차단한다.
  - `AGENTS.md §1.3` `BLOCKED_FLAGS`는 절대 수정하지 않고 기존 `command-builder.test.ts` 차단 어설션으로 회귀를 자동 방지한다.
- **롤백 전략**: 각 Step은 독립 모듈 경계로 구성되어 있어 결함 발생 시 해당 Step 단위 `git checkout -- <경로>`로 즉시 원복 가능하며, DB 스키마 변경이 없어 데이터 롤백 비용이 0이다.

## 6. 실행 흐름

```mermaid
flowchart TD
    S0["Gate 개방 확인 (spec.md · plan.md 최신성)"] --> S1["Step 1: rclone ENOTEMPTY 프로브 실측 · fixture · rclone-notes.md"]
    S1 --> S2["Step 2: 기본 scope all 전환 · sync 빈 폴더 비교 산출"]
    S2 --> S3["Step 3: 빈 폴더 삭제 수동/자동 실행 · 사전 확인 안전 게이트 통합"]
    S3 --> S4["Step 4: 잔류 폴더 목록 대조 · dir_not_empty 진단 · scheduler 경고 알림"]
    S4 --> S5["Step 5: copy 모드 복사 라벨 분리 · 화면 연동 점검"]
    S5 --> S6["Step 6: 단위 · 통합(test:int) · E2E(test:e2e) 보강 및 실행"]
    S6 --> Check{"전수 검증 통과?"}
    Check -- "실패 (최대 3회 루프)" --> Fix["원인 Step 회귀 수정"]
    Fix --> S6
    Check -- "통과" --> S7["Step 7: build:win · CHANGELOG · WORKS 기록"]
    S7 --> Rev["zAgent-conformance-reviewer 2-pass 정합성 검증"]
    Rev --> Done["완료 보고 (active 유지, done 전이는 사용자 확인 후)"]
```
