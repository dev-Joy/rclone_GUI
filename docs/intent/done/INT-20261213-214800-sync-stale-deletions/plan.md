# Plan: sync 실행 시 대상 폴더 삭제 대상 미삭제 원인 규명 및 대응
- Intent: [INT-20261213-214800](intent.md) | Tier: 3 | 작성일: 2026-12-13
- Intent updated_at: 2026-12-13T21:59:40+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **등급**: **Tier 3 (Strict)**
- **근거**:
  - 프로브(`scripts/probes/`), Main 파서·서비스(`src/main/parsers/`, `src/main/services/`), Shared 스키마·헬퍼(`src/shared/`), Renderer 화면·상태(`src/pages/`, `src/stores/`), 테스트(`tests/unit/`, `tests/integration/`, `tests/e2e/`)에 걸친 다중 모듈 및 F-E UI·실행 서비스 변경이 수반된다.
  - 프로젝트 `AGENTS.md §6` 완료 기준상 파서·실행·화면 변경 시 `pnpm run check`, `pnpm run format:check`, `pnpm run test:int`, `pnpm run test:e2e`(콘솔 오류 0건), `pnpm run build:win` 전수 검증이 필수다.

## 2. 실행 순서 (Steps)

### Step 1 — 원인 규명: 임시 폴더 2회 비교 테스트(probe) 및 코드 분석 (`FR-1`, `AC-1`)
- **대상 파일**: `scripts/probes/rclone-probes.mjs`, `tests/fixtures/rclone/`, `docs/knowhow/rclone-notes.md`
- **작업**:
  1. `scripts/probes/rclone-probes.mjs`에 삭제 잔류 비교 프로브 묶음(`--only=...`)을 추가해 임시 폴더(`mkdtempSync`)에서 **① 기존 안전 규칙 유지 조건**(rcloneGUI 현행 `buildTransferArgs` 옵션: `--max-delete <N>`, `--filter-from`, 기본 `--delete-after`, `--delete-excluded`/`--ignore-errors` 미사용)과 **② 안전 규칙 미적용 조건**(`--delete-excluded`, `--ignore-errors` 등 포함) 2회 비교 테스트를 실행한다.
  2. 후보 원인 전체(IO 오류 시 삭제 생략 `"not deleting files/directories as there were IO errors"`, `--max-delete` 한도 초과 `exit 7` 및 `deleteDirs` 카운트 여부, 제외 패턴 매칭 파일 잔류, `scope: "files"` vs `"all"` 빈 폴더 잔류, 취소/중단 시 `--delete-after` 미도달)를 실측하고, 앱 코드(`command-builder.ts:51-83, 345-378`, `compare-service.ts:383-400, 571-580`, `diff-engine.ts:247-332`, `run-service.ts:225-358, 893-1069`, `run-plan.ts:22-37, 102-126`, `run-gates.ts:58-96`)와 대조해 **rclone 자체 동작 vs rcloneGUI 결함**을 판정한다.
  3. `f_Sanitize`로 마스킹된 프로브 결과를 `tests/fixtures/rclone/`에 저장하고, 확인된 동작을 `docs/knowhow/rclone-notes.md` 형식(날짜·rclone 버전·OS·명령·결과·앱에 준 영향)으로 기록한다.
- **검증**: 프로브 실행 Exit 0, fixture 내 실제 사용자 경로·`rclone.conf` 0건, `rclone-notes.md` 6필드 기록 확인.
- **롤백**: `git checkout -- scripts/probes/rclone-probes.mjs tests/fixtures/rclone/ docs/knowhow/rclone-notes.md` (신규 fixture 삭제).

### Step 2 — 판정된 rcloneGUI 결함 수정 및 회귀 테스트 (`FR-2`, `AC-2`, 조건부)
- **대상 파일**: Step 1에서 결함으로 판정된 `src/main/` 또는 `src/shared/` 모듈, `tests/unit/`, `tests/integration/run.sync.test.ts`
- **작업**:
  1. Step 1에서 rcloneGUI의 명령 생성·비교·실행 로직 결함이 확인된 경우, `AGENTS.md §1` 안전 규칙 1~6을 위반하지 않는 최소 수정으로 결함을 고치고 단위·통합 회귀 테스트를 추가한다.
  2. rcloneGUI 결함이 없고 rclone 자체 동작 특성으로만 판정된 경우, 해당 판정 근거를 확인하고 Step 3으로 진행한다.
- **검증**: `pnpm run check`, `pnpm run test:int`, `tests/unit/command-builder.test.ts` 통과.
- **롤백**: 해당 Step 수정 파일 `git checkout`.

### Step 3 — 공유 스키마 · 삭제 잔류 진단 안내 헬퍼 구현 (`FR-4`, `FR-6`, `AC-4`, `AC-5`)
- **대상 파일**: `src/shared/schemas/run.ts`, `src/shared/types/run.ts`, `src/shared/delete-residual.ts` (신규, `src/shared/partial-files.ts:1-44` 패턴 준용), `tests/unit/`
- **작업**:
  1. `src/shared/schemas/run.ts`에 `zDeleteDiagnostic` 스키마와 `zRunRecord.deleteDiagnostic` optional 필드를 추가한다(SQLite DDL 변경 없음, 기존 레코드 100% 하위 호환).
  2. `src/shared/delete-residual.ts`에 진단 원인별 한국어 안내(일어날 일/원인 + 권장 대응 행동 + 토스트/자동 알림용 짧은 문구) 순수 헬퍼를 작성하고 단위 테스트를 추가한다.
- **검증**: `pnpm run check` (typecheck + oxlint + eslint + unit tests), `tests/unit/shared-boundary.test.ts` 통과.
- **롤백**: `git checkout -- src/shared/` 및 신규 파일 삭제.

### Step 4 — 로그 파서 · 실행 결과 판정 · 실행 서비스/스케줄러 연계 (`FR-3`, `FR-4`, `FR-5`, `AC-3`)
- **대상 파일**: `src/main/parsers/log-parser.ts`, `src/main/parsers/run-output.ts`, `src/main/services/run-service.ts`, `src/main/services/scheduler.ts`, `tests/unit/`, `tests/integration/run.sync.test.ts`
- **작업**:
  1. `log-parser.ts:166-188`(`parseLogLine`) 및 `run-service.ts:1036-1069`(`onLine`)에서 rclone JSON 로그의 `"not deleting"` 메시지(파일/디렉터리 IO 오류 삭제 생략)를 O(1) 매칭으로 감지한다.
  2. `run-output.ts:79-97, 165-248`(`decideRunOutcome`)에서 로그 감지 플래그, `exit 7`(`MAX_DELETE_EXCEEDED`), 취소 상태, 계획/실적 삭제 수 차이를 종합해 `deleteDiagnostic`을 산출하고 `run-service.ts` 종료 시 `zRunRecord`·`run:event`에 반영한다.
  3. `scheduler.ts:83-89`(`autoOutcomeNotice`)에서 삭제 생략/잔류 감지 시 알림 문구에 핵심 원인을 반영한다.
  4. 실제 `tests/fixtures/rclone/*.stderr.txt` 픽스처 기반 단위 테스트와 `tests/integration/run.sync.test.ts` 통합 테스트를 추가한다.
- **검증**: `pnpm run check`, `pnpm run test:int` 통과.
- **롤백**: `git checkout -- src/main/parsers/ src/main/services/ tests/`.

### Step 5 — 실행·이력 화면 및 토스트 안내·폴더 삭제 수 표시 보강 (`FR-5`, `AC-4`)
- **대상 파일**: `src/pages/RunView.tsx`, `src/pages/RunStatsGrid.tsx`, `src/pages/HistoryDetail.tsx`, `src/pages/HistoryView.tsx`(필요 시), `src/stores/run-store.ts`, `tests/e2e/`
- **작업**:
  1. `RunView.tsx:103-201`과 `HistoryDetail.tsx:60-150`에 `deleteDiagnostic` 기반 삭제 잔류 원인·대응 안내 블록을 추가한다(`docs/code-asset-index/COMPONENTS.md`의 `ZBC*` 공용 자산 및 `partial-files.ts` 경고 스타일 재사용).
  2. `RunStatsGrid.tsx:39-55, 74`에 `stats.deletedDirs` 표시를, `HistoryDetail.tsx:60-150`에 `rec.plan.deleteDirs` 표시를 보강한다.
  3. `run-store.ts:95-99`(`f_FinishToast`)에 삭제 잔류 진단 핵심 원인을 반영한다.
  4. `tests/e2e/`에 삭제 잔류 안내·폴더 삭제 수 표시 및 콘솔 오류 0건 검증을 추가한다.
- **검증**: `pnpm run check`, `pnpm run format:check`, Windows PowerShell에서 `pnpm run test:e2e`(콘솔 오류 0건).
- **롤백**: `git checkout -- src/pages/ src/stores/ tests/e2e/`.

### Step 6 — 전체 검증 · 패키징 · 문서 마무리 (`AC-5`, `AC-6`)
- **대상 파일**: `docs/CHANGELOG.md`, `docs/works/WORKS.md`, `docs/works/WORKS_HISTORY.md`
- **작업**:
  1. 사용자에게 보이는 변경 사항을 `docs/CHANGELOG.md`에 한 줄 기록하고 `docs/works/WORKS.md`·`docs/works/WORKS_HISTORY.md`를 갱신한다.
  2. `pnpm run check`, `pnpm run format:check`, `pnpm run test:int`, `pnpm run test:e2e`(Windows PowerShell), `pnpm run build:win`(Windows PowerShell) 전체 검증을 실행한다.
- **검증**: 전 명령 Exit 0, E2E 콘솔 오류 0건, `dist/` NSIS 설치본 생성 확인.
- **롤백**: `git checkout -- docs/CHANGELOG.md docs/works/`.

## 3. Intent 태스크 매핑
`intent.md`에는 현재 미분해 자리표시자 `- [ ] T-01 [P2] (착수 시 분해 예정)` 1건만 존재한다. 착수(`planned` → `active`) 시 아래 매핑대로 태스크를 분해한다.

| 계획 Step | 착수 시 분해 예정 Task | 대응 FR / AC |
| :--- | :--- | :--- |
| Step 1 | T-01 [P1] 임시 폴더 2회 비교 프로브 실행·원인 규명 및 `rclone-notes.md` 기록 | FR-1 / AC-1 |
| Step 2 | T-02 [P1] 판정된 rcloneGUI 결함 수정 및 회귀 테스트(결함 확인 시) (depends: T-01) | FR-2 / AC-2 |
| Step 3 | T-03 [P1] `zRunRecord` optional 진단 스키마 및 `delete-residual` 안내 헬퍼 구현 (depends: T-01) | FR-4, FR-6 / AC-4, AC-5 |
| Step 4 | T-04 [P1] `log-parser`·`run-output`·`run-service`·`scheduler` 진단 연계 및 단위/통합 테스트 (depends: T-03) | FR-3, FR-4, FR-5 / AC-3 |
| Step 5 | T-05 [P2] `RunView`·`RunStatsGrid`·`HistoryDetail`·`run-store` 안내 및 폴더 삭제 수 표시 보강 (depends: T-04) | FR-5 / AC-4 |
| Step 6 | T-06 [P2] 전체 검증(`check`·`format:check`·`test:int`·`test:e2e`·`build:win`) 및 `CHANGELOG`/`works` 기록 (depends: T-05) | FR-6 / AC-5, AC-6 |

## 4. 검증 계획 (DoD)
- 게이트: 필수(하드) / 근거: ① Tier 3 / 방식: 2-pass
- **필수 검증 항목 (`AGENTS.md §6` + `spec.md §8`)**:
  1. `pnpm run check` 통과 (typecheck + oxlint + eslint + unit tests, `command-builder.test.ts`·`shared-boundary.test.ts`·신규 파서/진단 테스트 포함)
  2. `pnpm run format:check` 통과
  3. `pnpm run test:int` 통과 (임시 폴더 전용, 실제 사용자 경로·`rclone.conf` 비노출)
  4. `pnpm run test:e2e` 통과 (Windows PowerShell GUI 세션, renderer 콘솔 오류 0건)
  5. `pnpm run build:win` 성공 (`dist/` NSIS x64 설치본 생성)
  6. `docs/knowhow/rclone-notes.md`·`docs/CHANGELOG.md`·`docs/works/WORKS.md`·`docs/works/WORKS_HISTORY.md` 갱신 확인
  7. `zAgent-conformance-reviewer` 2-pass `PASS` 또는 비차단 근거 1줄 기재 `PASS_WITH_NOTES`

## 5. 리스크 · 파급
| 리스크 | 영향 | 완화책 |
| :--- | :--- | :--- |
| 과거 장애 당시 조건(원본/대상·로그·잔류 패턴) 미기억 | 단일 가설만 테스트하면 실제 원인을 놓칠 수 있음 | Step 1에서 후보 원인 전체를 2회 비교 테스트(안전 규칙 유지 vs 미적용)로 망라 실측 |
| 2회 비교 테스트 중 안전 규칙 미적용 옵션이 제품 코드에 유입될 위험 | `AGENTS.md §1` 위반 및 사용자 데이터 삭제 사고 | 미적용 옵션은 `scripts/probes/rclone-probes.mjs` 임시 폴더(`mkdtempSync`)로만 격리, `command-builder.test.ts`로 `BLOCKED_FLAGS` 불변 검증 |
| `node_modules` OS 바이너리 차이(WSL vs Windows PowerShell) | `test:e2e`·`build:win` 실행 실패 | `AGENTS.md §2`에 따라 `pnpm install` 환경 준수 및 Windows GUI·빌드 명령은 Windows PowerShell에서 실행 |
| 기존 SQLite `run_records.data` JSON 레코드 호환성 | 과거 이력 조회 시 zod 파싱 실패 가능 | `deleteDiagnostic`을 optional로 정의하고 필드 부재 레코드 단위 테스트 추가 |
| 정상 sync에서 삭제 잔류 경고가 오탐 노출됨 | 사용자 불신·경고 피로 유발 | `copy` 작업·삭제 계획 0건·오류/취소 없는 정상 sync에서 `null` 반환을 단위 테스트로 고정 |

## 6. 실행 흐름
```mermaid
flowchart TD
    S1["Step 1: 임시 폴더 2회 비교 프로브 및 코드 분석 (안전 규칙 유지 vs 미적용)"]
    D1{"rcloneGUI 결함 확인 여부"}
    S2["Step 2: rcloneGUI 결함 최소 수정 및 회귀 테스트"]
    S3["Step 3: zRunRecord optional 진단 스키마 및 안내 헬퍼 구현"]
    S4["Step 4: log-parser · run-output · run-service · scheduler 연계"]
    S5["Step 5: RunView · RunStatsGrid · HistoryDetail · 토스트 UI 보강"]
    S6["Step 6: 전체 검증 (check · format:check · test:int · test:e2e · build:win) 및 문서화"]
    G1["zAgent-conformance-reviewer 2-pass 정합성 검증"]

    S1 --> D1
    D1 -- "결함 있음" --> S2
    D1 -- "결함 없음 (rclone 자체 동작)" --> S3
    S2 --> S3
    S3 --> S4
    S4 --> S5
    S5 --> S6
    S6 --> G1
```
