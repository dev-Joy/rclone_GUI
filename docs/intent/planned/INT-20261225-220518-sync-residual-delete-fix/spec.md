# Spec: sync 시 대상 폴더의 삭제 대상 파일·폴더 잔류 해소
- Intent: [INT-20261225-220518](intent.md) | Status: planned | 작성일: 2026-12-26
- Intent updated_at: 2026-12-25T22:13:58+09:00

## 1. 개요
- **배경 및 문제**: `sync`를 반복 실행할 때 원본에서 삭제한 파일·폴더가 대상 폴더에 잔류해 사용자가 대상 폴더를 수동으로 통째로 삭제한 뒤 재동기화해야 하는 불편이 발생한다.
  1. 새 작업 기본 제외(`DEFAULT_EXCLUDES`: `"node_modules/**"`, `"_session/**"`, `"_gsdata_/**"`, `".codegraph/daemon.sock"`), 사용자 제외 파일, `--skip-links`(`skipLinks: true`) 링크가 삭제 대상 폴더 안에 남아 있으면 `--delete-excluded` 차단과 `rclone` `TryRmdir` `ENOTEMPTY` 무시(`exitCode === 0`, `src/main/parsers/run-output.ts:193-200`에서 `status === "success"` 시 진단 생성 억제)로 인해 상위 폴더가 경고 없이 잔류한다.
  2. 새 작업 기본값 `scope: "files"`에서는 비교 단계에서 대상 폴더 목록을 수집하지 않아(`src/main/rclone/command-builder.ts:290` `--files-only`, `src/main/services/compare-service.ts:412` `dirs = null`) 대상에 빈 폴더만 남은 경우 `deleteDirs === 0` 및 `hasPlannedChanges === false`가 되어 수동 실행 버튼이 비활성화되고 자동 실행이 `noop`으로 스킵된다.
  3. 새 작업 기본값 `mode: "copy"`에서도 실행 버튼과 안내 문구가 `"동기화"`로 표시되어 사용자가 삭제가 수행되지 않는 이유를 오해하게 된다.
- **선행 이력 (`D-03`)**: 선행 `INT-20261213-214800`(`docs/intent/done/INT-20261213-214800-sync-stale-deletions/result.md:5-36`, `docs/knowhow/rclone-notes.md:374-391` `#64` `S1~S5`)은 비정상 종료·IO 오류 사후 안내만 추가했고(`command-builder.ts` 무변경), `exitCode === 0` 조용한 잔류(제외 파일·링크 `ENOTEMPTY`)와 `scope: "files"` 빈 폴더 실행 차단 게이트는 미해결 상태로 남아 있었다.
- **확정 해결 방향 (사용자 확정 답변, 2026-12-25)**:
  1. 빈 폴더 잔류 정리 지원: 새 작업 기본 `scope`를 `"all"`(전체)로 전환하고, 기존 `sync` + `scope: "files"` 작업에서도 대상 전용 빈 폴더 정리를 허용한다.
  2. 제외 파일·링크 때문에 삭제되지 못한 폴더(`ENOTEMPTY`) 완료 후 경고·표시: `AGENTS.md §1.3` `--delete-excluded` 차단은 유지하고, 완료 상태(`status === "success"`)를 보존한 채 잔류 원인과 대응 행동을 진단 카드·토스트·자동 실행 알림에 명확히 표시한다.
  3. `copy` 모드 버튼 `'복사'` 라벨 분리: `mode === "copy"`와 `mode === "sync"`의 실행 버튼·비교 푸터·명령 복사 메뉴·diff 행 안내 문구를 명확히 구분한다.
- **관련 그룹 (`D-02`)**: 공통 원 요구(토스트 알림 자동 닫힘 미동작, 비교 후 13분 경과 시 재비교 요구 시점 불명확 및 비교 유효 시간 지정, 상단 다음 자동실행 일정·일시정지 영역의 자동실행 기록 모아보기 및 rclone 로그 확인, sync 시 대상 폴더의 삭제 대상 파일·폴더 미삭제 잔류 원인 확인 및 개선 — 출처: 대화 요청)에서 독립 분리된 그룹 4/4이며, 형제 intent는 `INT-20261225-220515`, `INT-20261225-220516`, `INT-20261225-220517`이다.

## 2. 범위 (In-scope / Out-of-scope)

### In-scope
1. **빈 폴더 잔류 정리 지원**:
   - 새 작업 기본 초안(`createJobDraft`)의 `scope` 기본값을 `"files"`에서 `"all"`로 전환(기존 저장 작업 스키마 기본값 `"files"` 하위 호환 유지).
   - `mode === "sync"` + `scope === "files"` 조합에서도 비교 `lsjson` 시 대상 폴더 목록을 수집하고, `diffFileLists`에서 `createDirs`는 `0`으로 유지(`--create-empty-src-dirs` 미전달과 일치)하면서 `deleteDirs`(대상에만 존재하는 폴더)를 정상 산출.
   - `deleteDirs > 0` 단독 변경 시 수동 실행 활성화, 삭제 확인 모달·비교 계획 토큰·`runPreflight`·자동 실행 게이트(`allowDeletes`·`autoMaxDeletes`·대량 삭제·사전 확인) 일관 통합.
2. **제외 파일·심볼릭 링크 `ENOTEMPTY` 미삭제 폴더 완료 후 경고·표시**:
   - `scripts/probes/rclone-probes.mjs`에 하위 폴더 내 제외 파일·`--skip-links` 심볼릭 링크 잔류 `ENOTEMPTY` 케이스를 추가 실측하여 `tests/fixtures/rclone/` fixture 생성 및 `docs/knowhow/rclone-notes.md` 기록.
   - `log-parser.ts` 및 `run-output.ts`에서 `mode === "sync" && !dryRun` 실행 시 `status === "success"`(`exitCode === 0 && errors === 0`)이더라도 `plan.deleteDirs > 0 && stats !== null && stats.deletedDirs < plan.deleteDirs` 또는 실측 로그 패턴 감지 시 `status: "success"`를 유지한 채 `dir_not_empty` 사유의 `deleteDiagnostic` 생성(파일 삭제 수 단독 차이 오탐 방지 경계 유지).
   - `delete-residual.ts` 진단 문구 확장 및 수동(`RunView`, `HistoryDetail`, `RunStatsGrid`, `run-store` warning 토스트)·자동(`scheduler.ts` `autoOutcomeNotice` `case "success"` `deleteNote`) 알림 노출.
3. **`copy` 모드 버튼 `'복사'` 라벨 분리**:
   - `job-steps.ts` (`syncButtonText`, `planFooterText`), `JobWorkspace.tsx` (`⋯` 메뉴 라벨·복사 완료 토스트), `file-diff-view.ts` (`ABSENT_DEST_TEXT`)에서 `mode === "copy"`와 `mode === "sync"` 문구 분리(DOM ID `#job-sync` 유지).
4. **테스트 및 문서 반영**:
   - 영향 단위·통합·E2E 테스트 및 `scripts/dev/drive-app.mjs` 갱신, `docs/CHANGELOG.md`·`docs/knowhow/rclone-notes.md`·`docs/works/` 기록.

### Out-of-scope
- `--delete-excluded`, `--max-delete -1`, 백업 없는 `--ignore-errors` 등 `AGENTS.md §1.3` `BLOCKED_FLAGS` 차단 완화 또는 조건부 허용(사용자 확정으로 제외).
- 리모트 백엔드 자체 제약(Google Drive 중복 이름 허용 등)에 대한 원격 파일 강제 병합.
- 기존 저장 SQLite DB의 `jobs` 레코드 일괄 마이그레이션(`scope: "files"`를 강제로 `"all"`로 바꾸지 않음) 또는 SQLite DDL 변경.
- 형제 intent(`INT-20261225-220515`, `INT-20261225-220516`, `INT-20261225-220517`) 소관 기능(토스트 자동 닫힘, 13분 비교 유효 시간, 자동실행 기록 모아보기).

## 3. 영향 시스템 · 모듈 · 데이터

> 아래 모든 `경로:라인`은 `zAgent-researcher`가 실측 확인한 ±0행 기준이다. (`intent.md` 원문 인용 라인과의 보정 매핑은 `§9`에 보존한다.)

### 3.1 핵심 로직 · 명령 빌더 · 비교/실행 서비스
| 파일 | 실측 위치 (±0행) | 현재 동작 및 변경 요지 |
| :--- | :--- | :--- |
| `src/shared/defaults.ts` | `:11-16`, `:28`, `:60-61`, `:70` | `DEFAULT_EXCLUDES`(`:11-16`), `skipLinks: true`(`:28`), `createJobDraft` 기본 `mode: "copy"`/`scope: "files"`(`:60-61` → `scope: "all"` 전환), `autoSync.allowDeletes: false`(`:70`) |
| `src/shared/schemas/job.ts` | `:41-42`, `:137` | `zSyncScope`(`:41-42`), `zJobStoredDraft`의 `scope: zSyncScope.default("files")`(`:137` — 기존 저장 작업 하위 호환 유지를 위해 불변) |
| `src/main/rclone/command-builder.ts` | `:50-82`, `:287-302` (`:290`), `:344-371` (`:355`) | `BLOCKED_FLAGS`(`:50-82` 불변), `buildLsjsonArgs`(`:287-302`, `:290` `--files-only`를 `mode === "sync"` 시 제외), `buildTransferArgs`(`:344-371`, `:355` `--create-empty-src-dirs`는 `scope === "all"`일 때만 유지) |
| `src/main/services/command-preview.ts` | `:61`, `:75` | `buildLsjsonArgs` 시그니처·조건 변경을 비교 미리보기 명령 생성에 동반 반영 |
| `src/main/services/compare-service.ts` | `:157-166`, `:377`, `:404-413` (`:412`), `:421`, `:570-580` | `f_DestEmptyDirs`(`:157-166`, 호출 `:377`), `listSide`(`:570-580`), `diffFileLists` 호출(`:404-413`, `:412` `scope` 분기 — `mode === "sync"` 시 폴더 목록 전달), `warnings`(`:421`) |
| `src/shared/diff-engine.ts` | `:60-63` (`:61`), `:206-225`, `:261`, `:290-332` | `f_Key` NFC 정규화(`:60-63`), `caseOnly`(`:261`) 보존; 폴더 처리(`:206-225`, `:290-332`)에서 `mode === "sync"` + `scope === "files"`일 때 `createDirs = 0` 고정, `deleteDirs` 정상 산출 |
| `src/shared/run-plan.ts` | `:23-37`, `:50-52`, `:59-68` | `planFromCompare`(`:23-37`), `plannedDeleteCount`(`:50-52`), `hasPlannedChanges`(`:59-68`) — `deleteDirs > 0` 반영 확인 |
| `src/shared/plan-token.ts` | `:25`, `:52`, `:75-76` | 비교 계획 토큰의 `deleteDirs` 포함 무결성 유지 |
| `src/shared/run-gates.ts` | `:46-53`, `:63-68`, `:87-96` | `isLargeDelete` `10%`(`:46-53`), `caseOnlyFiles` `SAFETY_BLOCKED`(`:63-68`) 보존; `needsPreflight`(`:87-96`)와 `deleteDirs` 정합성 확인 |
| `src/main/services/run-service.ts` | `:258-264`, `:272-335` (`:279-335`, `:316-318`, `:325-327`), `:757`, `:882-902`, `:951-953`, `:967-968`, `:975`, `:1077-1079`, `:1134` | `f_CheckRealGate`(`:258-264` `confirmedDeleteDirs`), `f_CheckAutoGate`(`:279-335`, `:316-318` `isLargeDelete`, `:325-327` `noop`), `runPreflight`(`:951-953` `compareDirs: ctx.job.scope === "all" || ctx.job.mode === "sync"`, `:967-968`), `spawnTransfer`(`:975` 단일 전송 진입점 불변), `decide`(`:882-902` 진단 컨텍스트 전달), `onLine`(`:1077-1079`), `finalize`/`history.patch`(`:1134`), `itfAutoOutcome`(`:757`) |
| `src/main/services/effective-excludes.ts` · `job-context.ts` | `effective-excludes.ts:34-49`, `job-context.ts:44` | `ctx.excludes.patterns`·`ctx.job.options.skipLinks` 조회 재사용(읽기 활용) |

### 3.2 파서 · 삭제 진단 · 스케줄러 알림
| 파일 | 실측 위치 (±0행) | 현재 동작 및 변경 요지 |
| :--- | :--- | :--- |
| `src/main/parsers/log-parser.ts` | `:169-175` | `detectDeleteSkip` — 프로브 실측 문구 기반 비어있지 않은 폴더 미삭제(`ENOTEMPTY`) 감지 확장 |
| `src/main/parsers/run-output.ts` | `:180-209` (`:193-200`, `:194-198`), `:211-218` | `f_BuildDeleteDiagnostic`(`:180-209`)의 억제 조건(`:194-198`)을 보완해 `status === "success"`여도 폴더 미삭제(`plan.deleteDirs > 0 && stats.deletedDirs < plan.deleteDirs`) 또는 명시적 로그 감지 시 `dir_not_empty` 진단 생성(`f_AttachDiagnostic` `:211-218`) |
| `src/shared/delete-residual.ts` | `:1-110` (`:23-29`, `:31-37`, `:39-79`, `:85-110`) | `REASON_LABEL`, `f_PickPrimary`, `f_DescribePrimary`, `describeDeleteDiagnostic`에 `dir_not_empty` 사유 및 제외 규칙·`skipLinks` 대응 안내 추가 |
| `src/main/services/scheduler.ts` | `:103-110` | `autoOutcomeNotice` `case "success"`에 누락된 `deleteNote` 경고 알림 문구·수준 연계 |

### 3.3 화면 · 스토어 · 유틸 (공통 자산 재사용)
| 파일 | 실측 위치 (±0행) | 현재 동작 및 변경 요지 |
| :--- | :--- | :--- |
| `src/lib/run-view.ts` | `:49-96` (`:79-94`) | `canStartRun` — `deleteDirs > 0` 단독 변경 시 수동 실행 허용 확인 |
| `src/lib/job-steps.ts` | `:183-195`, `:202-218` | `syncButtonText`(`:183-195`)·`planFooterText`(`:202-218`) `mode === "copy"` ↔ `"sync"` 라벨 분리 |
| `src/lib/file-diff-view.ts` | `:67`, `:120-124` | `ABSENT_DEST_TEXT`(`:67`)을 `f_AbsentLeftText`(`:120-124`)와 일관되게 `mode`별 `"복사하면"`/`"동기화하면"` 분기 |
| `src/pages/JobWorkspace.tsx` | `:151`, `:208`, `:256` | `⋯` 메뉴 `"복사 명령 복사"`/`"동기화 명령 복사"` 및 토스트 분기(`:151` `job === null` 폴백 유지, `#job-sync` ID 유지) |
| `src/pages/DeleteConfirmModal.tsx` | `:79-84`, `:131`, `:168-190` (`:186`) | `deleteDirs > 0` 확인·안내 문구 분기(`:186`) 점검 |
| `src/pages/CompareView.tsx` | `:100-102` | 빈 폴더 삭제 계획 표시 정합성 확인 |
| `src/pages/RunView.tsx` · `HistoryDetail.tsx` · `RunStatsGrid.tsx` | `RunView.tsx:74,175-181`, `HistoryDetail.tsx:38,87-89,122-128`, `RunStatsGrid.tsx:51` | `#run-delete-diagnostic`, `#history-delete-diagnostic` 기존 공통 표시 경로 자동 연계 검증 |
| `src/hooks/use-run-flow.ts` · `src/stores/run-store.ts` | `use-run-flow.ts:102`, `run-store.ts:89,96-102` | 실행 흐름(`confirmedDeleteDirs`) 및 `f_FinishToast` warning 토스트 자동 연계 검증 |

### 3.4 프로브 · 문서 · 영향 테스트
| 파일 | 실측 위치 (±0행) | 용도 |
| :--- | :--- | :--- |
| `scripts/probes/rclone-probes.mjs` | `:1206-1235` | 하위 폴더 내 제외 파일·심볼릭 링크 `ENOTEMPTY` 실측 케이스 추가 |
| `docs/knowhow/rclone-notes.md` | `:139-164` (`#23` `:146-149`, `#25` `:156-159`), `:374-391` (`#64`) | `sync` 폴더 삭제·`--max-delete` 동작 및 신규 `ENOTEMPTY` 실측 기록 |
| `docs/intent/done/INT-20261213-214800-sync-stale-deletions/result.md` | `:5-36` | 선행 프로브 S1~S5 및 사후 진단 구현 참조 |
| `tests/fixtures/rclone/` | `scope-sync-files-dryrun.stderr.txt:5-9`, `scope-sync-files-real.stderr.txt:5-9`, `stale-scope-files.stderr.txt:1-5` + 신규 `ENOTEMPTY` fixture | `sync` `scope: "files"` 빈 폴더 삭제 실측 근거 및 신규 파서 fixture |
| 단위·통합·E2E·확인 도구 | `tests/unit/job-steps.test.ts:360-420`, `command-builder.test.ts:205-229,243-267`, `command-preview.test.ts:17,57-66`, `schemas.test.ts:125-127`, `compare-service.test.ts:49,390`, `run-service.test.ts:53,116,1299-1477`, `run-plan.test.ts:77-97`, `run-view.test.ts:37,93,211-269`, `run-output.test.ts:486-504`, `delete-residual.test.ts:46-140`, `log-parser.test.ts:15-65`, `scheduler.test.ts:563-615`, `tests/integration/run.scope.test.ts:129`, `run.sync.test.ts:121`, `tests/e2e/compare-copy.spec.ts:70,102`, `empty-dirs.spec.ts:91`, `delete-diagnostic.spec.ts:1-133`, `app-harness.ts:69`, `scripts/dev/drive-app.mjs:1032` | 변경 동작 회귀 검증 및 신규 테스트 추가 대상 |

## 4. 기능 요구사항 (FR-n)

- **FR-01 (새 작업 기본 `scope: "all"` 전환 및 저장 레거시 호환)**:
  - `src/shared/defaults.ts:60-61`의 `createJobDraft` 기본 `scope`를 `"all"`로 변경한다.
  - `src/shared/schemas/job.ts:137`의 `zJobStoredDraft` `scope: zSyncScope.default("files")`는 기존 저장 레거시 작업의 하위 호환(`tests/unit/schemas.test.ts:125-127`)을 위해 `"files"`로 유지한다.
- **FR-02 (`sync` + `scope: "files"` 대상 빈 폴더 비교 및 삭제 산출)**:
  - `mode === "sync"`일 때는 `scope === "files"`이더라도 비교 `lsjson`에서 폴더 목록을 수집하도록 `buildLsjsonArgs`(`command-builder.ts:287-302`)에서 `--files-only`를 생략하고 `command-preview.ts:61,75`에 동일 규칙을 반영한다(`mode === "copy"` + `scope === "files"`는 기존 `--files-only` 유지).
  - `compare-service.ts:404-413,570-580`는 `mode === "sync"`일 때 `scope === "files"`여도 양측 폴더 목록(`dirs`)을 `diffFileLists`에 전달한다.
  - `diffFileLists`(`diff-engine.ts:206-225,290-332`)는 `mode === "sync"` + `scope === "files"`일 때 **`createDirs`는 `0`으로 유지(`buildTransferArgs`에서 `--create-empty-src-dirs` 미전달과 일치)**하되, 대상에만 존재하는 삭제 대상 폴더(`deleteDirs`)는 정상 산출한다.
- **FR-03 (빈 폴더 단독 삭제 시 수동·자동 실행 및 안전 게이트 통합)**:
  - `deleteFiles === 0`이고 `deleteDirs > 0`인 `sync` 비교 결과에서 `hasPlannedChanges`가 `true`가 되어 수동 실행 버튼(`canStartRun`)이 활성화되고 삭제 확인 모달(`DeleteConfirmModal.tsx:79-84,131,168-190`, `:186` 문구 포함)을 거쳐 `confirmedDeleteDirs`와 비교 계획 토큰 검증 후 실행된다.
  - `runPreflight`(`run-service.ts:951-953`)는 `compareDirs`를 `ctx.job.scope === "all" || ctx.job.mode === "sync"`로 산출해 사전 확인 dry-run의 폴더 삭제 수를 일관 비교한다.
  - 자동 실행 게이트 `f_CheckAutoGate`(`run-service.ts:279-335`)는 `deleteDirs > 0`일 때 `noop`으로 스킵하지 않고 기존 자동 삭제 정책(`allowDeletes` 켜짐·`autoMaxDeletes` 이하·대량 삭제 아님·사전 확인 켜짐)에 따라 실행 또는 안전 차단한다.
- **FR-04 (제외 파일·링크 `ENOTEMPTY` 미삭제 폴더 실측·감지 및 `status: "success"` 유지 진단 생성)**:
  - `scripts/probes/rclone-probes.mjs`에 삭제 대상 하위 폴더 안에 제외 패턴 파일 또는 `--skip-links` 심볼릭 링크가 존재해 폴더가 지워지지 않는(`ENOTEMPTY`) 케이스를 추가 실행해 `tests/fixtures/rclone/`에 fixture를 저장하고 `docs/knowhow/rclone-notes.md`에 기록한다.
  - `log-parser.ts:169-175`(`detectDeleteSkip`)는 프로브 실측 문구에 근거한 비어있지 않은 폴더 미삭제 사유를 감지한다.
  - `run-output.ts:180-209`(`f_BuildDeleteDiagnostic`)는 `mode === "sync" && !dryRun` 실행에서 `status === "success"`(`exitCode === 0 && errors === 0`)이더라도 **① `plan.deleteDirs > 0 && stats !== null && stats.deletedDirs < plan.deleteDirs` 이거나 ② `detectDeleteSkip`에서 비어있지 않은 폴더 미삭제가 감지된 경우** `status`를 `"success"`로 유지하면서 `dir_not_empty` 사유가 포함된 `deleteDiagnostic`을 생성한다.
  - `status === "success"`에서 파일 삭제 수 차이(`stats.deletes < plan.deleteFiles`) 단독으로는 `deleteDiagnostic`을 생성하지 않아 기존 오탐 방지 경계(`tests/unit/run-output.test.ts:486-504`)를 보존한다.
  - `run-service.ts:882-902`(`decide`)는 `ctx.excludes.patterns.length > 0` 및 `ctx.job.options.skipLinks` 등 진단 컨텍스트를 `f_BuildDeleteDiagnostic`에 전달한다.
- **FR-05 (미삭제 폴더 진단 문구 생성 및 수동·자동 UI/알림 표시)**:
  - `src/shared/delete-residual.ts:1-110`에 `dir_not_empty` 사유 라벨·우선순위·상세 설명(제외 규칙(`DEFAULT_EXCLUDES`·사용자 제외)·심볼릭 링크(`skipLinks`)로 인해 비어있지 않은 폴더가 남아 삭제되지 못했음을 명시하는 제목·원인·대응 행동·짧은 요약)을 추가한다.
  - `RunView.tsx:74,175-181`(`#run-delete-diagnostic`), `HistoryDetail.tsx:38,87-89,122-128`(`#history-delete-diagnostic`), `RunStatsGrid.tsx:51`, `run-store.ts:96-102`(`f_FinishToast` warning 토스트)에서 `dir_not_empty` 진단이 정상 표시되도록 검증·연계한다.
  - `src/main/services/scheduler.ts:103-110`(`autoOutcomeNotice` `case "success"`)에 `outcome.deleteNote`가 존재할 때 경고 수준 알림과 잔류 안내 문구를 포함하도록 보완한다.
- **FR-06 (`copy` 모드 실행 라벨 `'복사'` 분리)**:
  - `src/lib/job-steps.ts:183-195`(`syncButtonText`): `mode === "copy"`이면 `"복사 — 먼저 [비교]를 누르세요"`, `` `복사: ${runBarText(i).headline}` ``, `"복사: 바뀔 것 없음"`을 반환하고 `mode === "sync"`는 기존 `"동기화 ..."` 문구를 유지한다.
  - `src/lib/job-steps.ts:202-218`(`planFooterText`): `mode === "copy"`이면 `"이 비교 결과로 복사할 수 있습니다"`, `mode === "sync"`이면 `"이 비교 결과로 동기화할 수 있습니다"`를 반환한다.
  - `src/pages/JobWorkspace.tsx:208,256`: `job.mode === "copy"`이면 `⋯` 메뉴 라벨 `"복사 명령 복사"` 및 토스트 `"복사 명령을 복사했습니다."`, `sync`이면 `"동기화 명령 복사"` 및 `"동기화 명령을 복사했습니다."`를 표시한다(`:151` `job === null` 폴백 및 DOM ID `#job-sync` 유지).
  - `src/lib/file-diff-view.ts:67`(`ABSENT_DEST_TEXT`): `f_AbsentLeftText`(`:120-124`)와 일관되게 `mode === "copy"`이면 `"대상에 없음 — 복사하면 새로 복사됨"`, `mode === "sync"`이면 `"대상에 없음 — 동기화하면 새로 복사됨"`으로 분기한다.
- **FR-07 (`AGENTS.md §1` 안전 불변 계약 유지)**:
  - `command-builder.ts:50-82` `BLOCKED_FLAGS`(`--delete-excluded`, `--max-delete -1`, 백업 없는 `--ignore-errors` 등)는 일체 완화하지 않는다.
  - 모든 실제 전송은 `run-service.ts:975` `spawnTransfer` 단일 진입점만 사용하며, `spawn`/`execFile`의 `shell: false`, `rclone.conf`·실사용자 경로 비노출, `diff-engine.ts:60-63,261` NFC/NFD `caseOnlyFiles` → `run-gates.ts:63-68` `SAFETY_BLOCKED` 차단 및 `run-gates.ts:46-53` `10%` 대량 삭제 판정을 그대로 유지한다.

## 5. 비기능 요구사항 (NFR-n)

- **NFR-01 (안전 및 보안 불변성)**: `AGENTS.md §1.1~§1.6` 위반 0건. 테스트·fixture·로그·오류 메시지에 실제 사용자 경로·`rclone.conf` 내용·비밀값을 절대 기록하지 않는다.
- **NFR-02 (데이터·UI 하위 호환성)**: SQLite 스키마(DDL) 변경 없이 기존 이력 JSON(`deleteDiagnostic`) 및 기존 저장 작업(`scope` 누락/`"files"`)을 오류 없이 역직렬화한다. DOM ID `#job-sync`, `#run-delete-diagnostic`, `#history-delete-diagnostic`은 불변 유지한다.
- **NFR-03 (연속 실패 오경보·오탐 방지)**: `ENOTEMPTY` 잔류 폴더는 `status: "success"`를 유지해 스케줄러 연속 실패 카운트/일시정지를 오발동시키지 않으며, 정상 파일 삭제 완료(`status === "success"`, `deleteDirs === 0`)에서 오탐 경고를 발생시키지 않는다.
- **NFR-04 (코드 컨벤션 및 공통 자산 재사용)**: `AGENTS.md §4`(`typ`/`itf`/`cls`/`f_`/`h_` 접두사, `@/` import, 공백 4칸·큰따옴표·LF)를 준수하고, `docs/code-asset-index/COMPONENTS.md` 등록 자산(`useRunFlow`, `run-view.ts`, `job-steps.ts`, `compare-view.ts`, `ZBC*`) 및 기존 `delete-residual.ts`를 재사용한다.
- **NFR-05 (실행 환경 및 품질 게이트)**: Windows 데스크톱 Electron + electron-vite + React + TypeScript 앱(WSL/Windows 병행 개발) 기준으로 `pnpm run check`, `pnpm run format:check`, `pnpm run test:int`, `pnpm run test:e2e`(콘솔 오류 0건), `pnpm run build:win`을 모두 통과한다.

## 6. 인터페이스 · 데이터 스키마

### 6.1 확정 스키마·계약
1. **작업 기본값 및 저장 스키마**:
   - `createJobDraft` (`src/shared/defaults.ts:60-61`): `scope: "all"` (확정).
   - `zJobStoredDraft` (`src/shared/schemas/job.ts:137`): `scope: zSyncScope.default("files")` (확정 — 기존 레거시 데이터 하위 호환).
2. **`zDeleteSkipReason` 확장 (확정)**:
   - 기존 사유 유니온에 `"dir_not_empty"`를 추가한다.
   - `delete-residual.ts` `REASON_LABEL`·`f_PickPrimary`·`f_DescribePrimary`·`describeDeleteDiagnostic`가 `"dir_not_empty"`를 처리한다(다른 치명 사유 예: 권한·IO 오류·사용자 중지·`--max-delete` 초과와 함께 발생 시 기존 치명 사유가 우선하고, 단독 발생 시 `"dir_not_empty"`를 주원인으로 선택).
3. **안전 차단 목록 및 DOM ID (확정·불변)**:
   - `BLOCKED_FLAGS` (`src/main/rclone/command-builder.ts:50-82`): 불변.
   - 실행 버튼 DOM ID `#job-sync`: 불변.
4. **UI 문구 계약 (확정)**:
   - `syncButtonText` (`mode === "copy"`): `"복사 — 먼저 [비교]를 누르세요"` / `` `복사: ${runBarText(i).headline}` `` / `"복사: 바뀔 것 없음"`.
   - `planFooterText` (`mode === "copy"`): `"이 비교 결과로 복사할 수 있습니다"`.
   - `JobWorkspace.tsx` (`mode === "copy"`): 메뉴 `"복사 명령 복사"`, 토스트 `"복사 명령을 복사했습니다."`.
   - `file-diff-view.ts` (`mode === "copy"`): `"대상에 없음 — 복사하면 새로 복사됨"`.

### 6.2 초안 인터페이스 (구현 설계·프로브 실측 시 세부 시그니처 확정)
1. **`zDeleteDiagnostic` 선택적 컨텍스트 필드 (초안)**:
   - 기존 필수 필드를 유지하고 선택적(optional) 필드 `hasExcludes?: boolean`, `skipLinks?: boolean`을 추가한다(기존 SQLite 저장 JSON 레코드는 두 필드 부재 시에도 스키마 검증 통과).
2. **`buildLsjsonArgs` 시그니처 (초안)**:
   - `includeDirs?: boolean` 또는 `mode: typSyncMode` 인자를 받아 `scope === "all" || mode === "sync"`이면 `--files-only`를 제외한다(`command-builder.ts:287-302`, `command-preview.ts:61,75`, `compare-service.ts:570-580`).
3. **`diffFileLists` 폴더 산출 옵션 (초안)**:
   - `includeCreateDirs: boolean` (또는 `scope` + `mode` 전달)을 통해 `mode === "sync"` + `scope === "files"`일 때 `createDirs = []`로 고정하면서 `deleteDirs`는 대상 전용 폴더로 산출한다(`diff-engine.ts:206-225,290-332`, `compare-service.ts:404-413`).
4. **`detectDeleteSkip` (`src/main/parsers/log-parser.ts:169-175`, 초안)**:
   - Step 1 프로브 실측 stderr/JSON 로그의 실제 문구(예: `directory not empty` / `ENOTEMPTY` / `Can't remove directory` 등)를 확인해 정확한 정규식으로 `"dir_not_empty"`를 감지한다.
5. **`autoOutcomeNotice` (`src/main/services/scheduler.ts:103-110`, 초안)**:
   - `case "success"`에서 `outcome.deleteNote`가 비어있지 않으면 알림 본문에 `outcome.deleteNote`를 결합하고(경고 톤/레벨 적용 여부는 기존 `scheduler.ts` 알림 타입 계약에 맞춰 구현 시 확정) 사용자에게 잔류 폴더 존재를 고지한다.

## 7. 예외 · 엣지 케이스

1. **기존 저장 `copy` + `scope: "files"` 작업**: `mode === "copy"`이므로 비교 `lsjson`에 `--files-only`가 그대로 유지되어 불필요한 폴더 스캔이나 동작 변화가 없어야 한다.
2. **기존 저장 `sync` + `scope: "files"` 작업에 원본 빈 폴더와 대상 빈 폴더가 동시에 존재**: `buildTransferArgs`는 `--create-empty-src-dirs`를 전달하지 않으므로 `diffFileLists`에서도 `createDirs`는 `0`으로 유지하고 대상 전용 `deleteDirs`만 산출해 비교 계획과 실제 rclone 실행 결과를 100% 일치시킨다.
3. **`sync` 실행에서 파일 삭제 0건 + 빈 폴더 삭제 N건 (`--max-delete 0`)**: `docs/knowhow/rclone-notes.md:156-159` `#25` 실측대로 rclone `--max-delete`는 파일 삭제만 집계하므로 `--max-delete 0`에서도 빈 폴더 N건은 exit 0으로 정상 삭제된다.
4. **자동 실행에서 빈 폴더만 삭제 대상이고 `autoSync.allowDeletes: false`**: `f_CheckAutoGate`는 `deleteDirs > 0`을 삭제가 있는 계획으로 취급해 `allowDeletes` 꺼짐 시 `noop`이 아닌 자동 삭제 차단(기존 안전 정책)으로 처리한다.
5. **`status === "success"`에서 파일 삭제 수만 계획보다 적은 경우 (`deleteDirs === 0`)**: `tests/unit/run-output.test.ts:486-504` 경계를 유지해 `deleteDiagnostic`을 생성하지 않는다(오탐 방지).
6. **제외 규칙(`DEFAULT_EXCLUDES`·사용자 제외)과 `skipLinks: true`가 모두 켜진 상태에서 `ENOTEMPTY` 발생**: 안내 문구에 제외 규칙과 심볼릭 링크 건너뛰기 가능성을 모두 구체적으로 안내하며, 컨텍스트(`hasExcludes`, `skipLinks`)가 없으면 일반적 원인 안내로 폴백한다.
7. **프로브 실측 시 rclone이 `ENOTEMPTY`를 로그에 출력하지 않거나 문구가 다를 경우**: `plan.deleteDirs > 0 && stats !== null && stats.deletedDirs < plan.deleteDirs` 정량 불일치 감지가 1차 폴백으로 동작해 진단 누락을 방지한다.
8. **유니코드 NFC/NFD 차이 및 대량 삭제 안전 게이트**: `diff-engine.ts:60-63,261`의 NFC/NFD `caseOnlyFiles` 집계 → `run-gates.ts:63-68` `SAFETY_BLOCKED` 차단과 `run-gates.ts:46-53` `10%` 대량 삭제 판정은 이번 변경으로 약화되지 않는다.
9. **`JobWorkspace.tsx:151` `job === null` 상태**: 작업 미선택 상태의 기존 폴백 분기가 깨지지 않는다.
10. **리모트 백엔드 자체 제약**: Google Drive 중복 이름 허용 등 백엔드 고유 제약으로 인한 잔류는 범위 밖이며 강제 병합하지 않는다.

## 8. 수용 기준 (AC-n)

- **AC-01 (FR-01)**: 새로 생성한 작업 초안(`createJobDraft`)의 `scope`가 `"all"`이고, `scope` 필드가 없는 기존 저장 JSON을 `zJobStoredDraft`로 파싱하면 `"files"`로 유지된다(단위 테스트 `schemas.test.ts`, `defaults` 검증).
- **AC-02 (FR-02, FR-03)**: `mode: "sync"`, `scope: "files"` 작업에서 원본과 파일이 동일하고 대상에만 빈 폴더가 존재할 때 비교 결과 `createDirs === 0`, `deleteDirs >= 1`, `hasPlannedChanges === true`가 되고, 수동 실행 버튼이 활성화되며 삭제 확인 모달 후 실제 rclone `sync` 실행으로 대상 빈 폴더가 제거된다(단위·통합 `run.scope.test.ts`/`run.sync.test.ts`·E2E `empty-dirs.spec.ts`).
- **AC-03 (FR-03)**: `mode: "sync"`, `scope: "files"` 작업의 자동 실행에서 대상 빈 폴더만 남았을 때 `noop`으로 무시되지 않고, `allowDeletes: false`면 안전 차단·`allowDeletes: true`이고 조건 충족 시 정상 삭제된다(단위 `run-service.test.ts`·통합 테스트).
- **AC-04 (FR-04)**: `rclone-probes.mjs`로 하위 폴더 내 제외 파일·`--skip-links` 심볼릭 링크 `ENOTEMPTY` 실측 fixture가 `tests/fixtures/rclone/`에 생성되고 `docs/knowhow/rclone-notes.md`에 기록되며, 해당 fixture·통합 실행에서 `status === "success"`를 유지하면서 `deleteDiagnostic`(`reasons`에 `"dir_not_empty"` 포함)이 생성된다(단위 `log-parser.test.ts`, `run-output.test.ts` + 통합 테스트).
- **AC-05 (FR-04, NFR-03)**: `status === "success"`이고 `deleteDirs === 0`인 정상 `sync`(파일 삭제 수 차이만 존재하는 기존 경계 테스트 포함)에서는 `deleteDiagnostic`이 생성되지 않는다(`tests/unit/run-output.test.ts:486-504` 통과).
- **AC-06 (FR-05)**: `dir_not_empty` 진단 발생 시 `RunView`(`#run-delete-diagnostic`), `HistoryDetail`(`#history-delete-diagnostic`), 완료 warning 토스트(`run-store.ts`), 자동 실행 알림(`scheduler.ts` `autoOutcomeNotice`)에 제외 파일·링크 잔류 원인과 대응 안내가 표시된다(단위 `delete-residual.test.ts`, `scheduler.test.ts` + E2E `delete-diagnostic.spec.ts`, 콘솔 오류 0건).
- **AC-07 (FR-06)**: `mode === "copy"` 작업에서 `#job-sync` 버튼이 `"복사 ..."` 라벨을, 비교 푸터가 `"이 비교 결과로 복사할 수 있습니다"`를, `⋯` 메뉴가 `"복사 명령 복사"`(토스트 `"복사 명령을 복사했습니다."`)를, diff 행이 `"대상에 없음 — 복사하면 새로 복사됨"`을 표시하며 `mode === "sync"` 작업은 `"동기화 ..."`를 유지한다(단위 `job-steps.test.ts` + E2E `compare-copy.spec.ts`).
- **AC-08 (FR-07, NFR-01, NFR-05)**: `BLOCKED_FLAGS`(`--delete-excluded`, `--max-delete -1`, 백업 없는 `--ignore-errors`) 차단 테스트(`command-builder.test.ts`), `pnpm run check`, `pnpm run format:check`, `pnpm run test:int`, `pnpm run test:e2e`(콘솔 오류 0건), `pnpm run build:win`이 모두 통과한다.

## 9. 가정과 리스크

### 9.1 가정 및 기술 리스크
- **가정 1**: rclone `sync`는 `--create-empty-src-dirs` 없이도 대상 전용 빈 폴더를 삭제하며 `--max-delete`는 파일 삭제만 집계한다(`docs/knowhow/rclone-notes.md:146-149` `#23`, `:156-159` `#25`, `:388` `#64 S4` 및 `tests/fixtures/rclone/scope-sync-files-*.stderr.txt` 기실측).
- **가정 2**: 삭제 대상 하위 폴더 안에 `DEFAULT_EXCLUDES`·사용자 제외 파일 또는 `--skip-links` 심볼릭 링크가 있으면 rclone이 exit 0으로 종료하되 해당 폴더를 삭제하지 못하므로 `stats.deletedDirs < plan.deleteDirs`가 성립한다(구현 Step 1 프로브로 실제 stderr 문구와 stats 수치를 재확인).
- **리스크 1 (기존 테스트 기대값 변경)**: `createJobDraft` 기본 `scope: "all"` 전환, `sync`+`scope: "files"`의 `--files-only` 제외, `copy` 모드 `"복사"` 라벨 변경으로 기존 단위·통합·E2E 테스트 및 `scripts/dev/drive-app.mjs:1032`의 기대 문자열·인자 어설션이 실패할 수 있다 → `plan.md` Step 6에서 영향 테스트 전수를 명시적으로 동반 갱신한다.
- **리스크 2 (사전 확인 dry-run 불일치)**: `runPreflight`가 `compareDirs`를 `scope === "all"`만 보면 `sync` + `scope: "files"`에서 계획 `deleteDirs`와 사전 확인 `deleteDirs`가 어긋날 수 있다 → `compareDirs: ctx.job.scope === "all" || ctx.job.mode === "sync"`로 일치시켜 해소한다.
- **리스크 3 (프로브 환경 차이)**: `rclone` 버전·OS에 따라 `ENOTEMPTY` 로그 문구가 없거나 다를 수 있다 → 정량 비교(`plan.deleteDirs > 0 && stats.deletedDirs < plan.deleteDirs`)와 로그 패턴 감지를 이중으로 결합해 누락을 막는다.

### 9.2 `intent.md` 원문 토큰 보존 및 `경로:라인` ±0행 실측 보정 매핑
- **원문 수치·식별자·명령 보존**: `13분`, `10%`, `S1~S5`, `INT-20261213-214800`, `INT-20261225-220515`, `INT-20261225-220516`, `INT-20261225-220517`, `DEFAULT_EXCLUDES`(`"node_modules/**"`, `"_session/**"`, `"_gsdata_/**"`, `".codegraph/daemon.sock"`), `pnpm run check`, `pnpm run format:check`.
- **`intent.md` 원문 인용 `경로:라인` → `zAgent-researcher` ±0행 실측 보정**:

| `intent.md` 원문 인용 | ±0행 실측 위치 (`spec.md §3` 반영 기준) | 비고 |
| :--- | :--- | :--- |
| `docs/intent/done/INT-20261213-214800-sync-stale-deletions/result.md:6-36` | `result.md:5-36` | `5`행 S1~S5 요약 첫 줄, `9-25` 산출물, `27-36` 검증 |
| `docs/knowhow/rclone-notes.md:364-391` | `#64`: `374-391`, `#22~#26`: `139-164` (`#23` `146-149`, `#25` `156-159`) | `364-372`는 `#63 cat` 항목 |
| `src/main/parsers/run-output.ts:192-222` (`207-213`) | `f_BuildDeleteDiagnostic`: `180-209` (억제 `193-200`, `194-198`), `f_AttachDiagnostic`: `211-218` | ±0행 보정 |
| `src/shared/delete-residual.ts:1-110` | `src/shared/delete-residual.ts:1-110` | ±0행 일치 |
| `src/main/rclone/command-builder.ts:50-83`, `:291`, `:345-372` | `BLOCKED_FLAGS`: `50-82`, `--files-only`: `290` (`buildLsjsonArgs` `287-302`), `buildTransferArgs`: `344-371` (`355`) | ±0행 보정 |
| `src/shared/defaults.ts:11-16`, `:28`, `:59-60`, `:69` | `DEFAULT_EXCLUDES`: `11-16`, `skipLinks`: `28`, `mode`/`scope`: `60-61`, `autoSync.allowDeletes`: `70` | ±0행 보정 |
| `src/main/services/compare-service.ts:421` | `diffFileLists` `scope` 분기: `412` (호출 `404-413`), `warnings`: `421`, `f_DestEmptyDirs`: `157-166` (`377`), `listSide`: `570-580` | ±0행 보정 |
| `src/shared/run-plan.ts:59-68` | `src/shared/run-plan.ts:59-68` (`planFromCompare` `23-37`, `plannedDeleteCount` `50-52`) | ±0행 일치 |
| `src/lib/run-view.ts:80-94` | `src/lib/run-view.ts:79-94` (`canStartRun` `49-96`) | ±0행 보정 |
| `src/main/services/run-service.ts:272-328` (`316-318`) | `f_CheckAutoGate`: `279-335` (주석 포함 `272-335`), `noop`: `325-327` (`316-318`은 `isLargeDelete`) | ±0행 보정 |
| `src/lib/job-steps.ts:183-216` | `syncButtonText`: `183-195`, `planFooterText`: `202-218` | ±0행 보정 |
| `src/shared/diff-engine.ts:62-65`, `:264` | `f_Key`: `60-63` (`NFC`: `61`), `caseOnly`: `261`, 폴더 처리 `206-225`, `290-332` | ±0행 보정 |
| `src/shared/run-gates.ts:47-53`, `:65-70` | `isLargeDelete`: `46-53`, `caseOnlyFiles`: `63-68`, `needsPreflight`: `87-96` | ±0행 보정 |

### 9.3 모의 독해 판정
- 모의 독해 판정: **통과** — 새 세션이 이전 대화 기록 없이 `spec.md`와 `plan.md`만 읽고도 3개 변경 축(빈 폴더 정리·`ENOTEMPTY` 진단·`copy` 라벨 분리), 불변 안전 제약, 실측 `경로:라인`, 7단계 구현 순서와 검증 명령을 모호함 없이 즉시 실행·검증할 수 있다.

### 9.4 인계 충실성 11범주 대조표
| 범주 | intent 기록 위치 | spec 반영 | plan 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `## 배경 · 결정 · 참조` `- 원 요구:` (대화 요청, 13분·4개 그룹 원문) | `§1`, `§2 Out-of-scope`, `§9.2` 원문 보존 | `§1`, `§3` | 통과 |
| ② 문제·영향 | `## 문제 (Problem)`, `## 영향 사용자 및 시스템` | `§1`, `§3` (전체 모듈·UI·테스트 실측 매핑) | `§1`, `§2`, `§5` | 통과 |
| ③ 제안 결과 | `## 제안 결과 (Proposed outcome)`, `## 미해결 질문` `[x]` 확정 답변 | `§1`, `§2 In-scope`, `§4 FR-01~FR-07`, `§8 AC-01~AC-08` | `§2 Step 1~7`, `§4` | 통과 |
| ④ 영향 시스템·`경로:라인` | `## 영향 사용자 및 시스템`, `## 배경 · 결정 · 참조` `- 참조:` 7줄 | `§3.1~§3.4` (±0행 실측), `§9.2` (원문↔실측 보정표) | `§2 Step 1~7`, `§5` | 통과 |
| ⑤ 제약·금지·불변 계약 | `## 제약`, `D-01` (`AGENTS.md §1`·`spawnTransfer`·`BLOCKED_FLAGS`·비노출) | `§2 Out-of-scope`, `§4 FR-07`, `§5 NFR-01`, `§6.1`, `§7` | `§1`, `§4`, `§5` | 통과 |
| ⑥ 결정 `D-n`·근거·폐기 대안 | `D-01`, `D-02`, `D-03`, `## 미해결 질문` 확정 답변(2026-12-25) | `§1`, `§2`, `§4 FR-01~FR-07`, `§6.1` | `§1`, `§2`, `§5` | 통과 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` (Google Drive 중복 이름 등 리모트 백엔드 제약) | `§2 Out-of-scope`, `§7 #10`, `§9.1` | `§5` | 통과 |
| ⑧ 용어·표기·선호·기각 접근 | `copy`/`sync` `"복사"` vs `"동기화"`, `--delete-excluded` 기각, `INT-20261213-214800` 후속 구분 | `§1`, `§2 Out-of-scope`, `§4 FR-06~FR-07`, `§6.1` | `§2 Step 5`, `§5` | 통과 |
| ⑨ 환경·재현 | `- 환경·재현:` (Windows Electron + electron-vite + React + TS, WSL/Windows, `pnpm run check`·`pnpm run format:check`) | `§5 NFR-05`, `§8 AC-08`, `§9.2` | `§1`, `§2 Step 1,6,7`, `§4` | 통과 |
| ⑩ 미확정·가정 | `## 미해결 질문` `[x]` 확정 완료(잔여 0건), 실측 `ENOTEMPTY` 로그 문구 확인 필요 | `§6.2` (초안 구분), `§9.1`, `§10` (`없음`) | `§2 Step 1` (프로브 선행 실측), `§5` | 통과 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:`, `- 관련 intent:` (`INT-20261225-220515~220517`), `## 작업` `T-01` | `§1`, `§2 Out-of-scope`, `§9.2`, `§9.3` | `§2 Step 1~7`, `§3`, `§6` | 통과 |

## 10. 미해결 질문 (Open questions)
- 없음 (미확인 질문이 없습니다)
