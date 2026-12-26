# Plan: 상단 막대 자동 실행 기록 모아보기 및 rclone 로그 열람
- Intent: [INT-20261225-220517](intent.md) | Tier: 2 | 작성일: 2026-12-26
- Intent updated_at: 2026-12-25T22:13:31+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **등급**: **Tier 2 (Standard)**
- **산정 근거**:
  1. `shared`(IPC 스키마) + `main`(SQLite 이력 저장소, `run-service` 자동 실행 `noop` 요약 저장) + `renderer`(순수 필터 유틸, 전용 zustand 스토어, UI 스토어, `TopBar`, `HomePage`, `HistoryDetail` 리팩토링, `AutoHistoryModal` 신규)에 걸친 다중 모듈 기능 추가다.
  2. DB 스키마 버전(`SCHEMA_VERSION = 3`) 마이그레이션, 브레이킹 IPC 계약 변경, 아키텍처 전면 개편이 없으며 `AGENTS.md §1`의 안전 전송 단일 진입점(`spawnTransfer`)·`command-builder.ts` 차단 목록·`rclone.conf` 비노출 계약을 전혀 변경하지 않으므로 Tier 3 하드 트리거(①~④)에 해당하지 않는다.
  3. 다만 변경 파일 > 3개·다중 모듈 및 `FR(8) + AC(9) > 3`이므로 `§A` 정합성 게이트는 **`조건부-실행` (1-pass)**으로 실행한다.

## 2. 실행 순서 (Steps)
### Step 1. 자동 실행 `noop` 요약 기록 저장 (`main`)
- **대상 파일**:
  - `src/main/services/run-service.ts` (`:21`, `:444`, `:717-719`)
  - `tests/unit/run-service.test.ts` (`:1044-1060`, `:1442` 및 회귀 케이스)
  - `tests/integration/auto-run.test.ts` (`:85-105`)
- **작업 내용**:
  - `runAuto`(`src/main/services/run-service.ts:717-719`)에서 `gate.status === "noop"`일 때도 `finishEarly(active, gate, release, true)`를 호출해 `run_records`에 요약 레코드(`logFile: null`, `plan: gate.plan`, `stats: null`)를 저장하고 `job.lastRun.runId`를 연결한다.
  - `run-service.ts:21`, `:444` JSDoc의 `noop` 비기록 문구를 현행 동작으로 갱신한다.
  - 기존 `run-service.test.ts` 및 `auto-run.test.ts`의 `noop` assertion을 `recorded: true`, `logFile: null`, `lastRun.runId === runId`, rclone 프로세스 0회·로그 파일 미생성 검증으로 갱신하고 `scheduler`/`os-run-queue`의 `noop` 처리 불변을 확인한다.
- **검증**: `pnpm exec vitest run tests/unit/run-service.test.ts tests/unit/scheduler.test.ts tests/unit/os-run-queue.test.ts` 및 `pnpm run test:int`
- **롤백**: `git checkout -- src/main/services/run-service.ts tests/unit/run-service.test.ts tests/integration/auto-run.test.ts`

### Step 2. DB·IPC `triggers` 필터 추가 (`shared` + `main`)
- **대상 파일**:
  - `src/shared/schemas/history.ts` (`:13-21`)
  - `src/main/store/history-store.ts` (`:24-27`, `:102-108`)
  - `tests/unit/schemas.test.ts`, `tests/unit/stores.test.ts`, `tests/integration/history-log.test.ts`
- **작업 내용**:
  - `zHistoryListInput`에 `triggers: z.array(zRunTrigger).min(1).max(3).optional()` 추가(`.strict()` 유지).
  - `clsHistoryStore.list`에 상수 SQL `SQL_LIST_ALL_TRIGGERS`·`SQL_LIST_JOB_TRIGGERS`(`json_extract(data, '$.trigger') IN ($t0, $t1, $t2)`)를 추가해 `LIMIT`/`OFFSET` 전에 트리거 필터링을 수행한다.
  - `schemas.test.ts`(유효/빈 배열/4개 초과/알 수 없는 값 거부), `stores.test.ts`(수동+자동 혼합 시 `triggers` + `limit`/`offset` + `jobId` 병행 검증), `history-log.test.ts`(`noop` `logFile: null`의 `history:readLog` 안전 반환 확인) 테스트를 추가한다.
- **검증**: `pnpm exec vitest run tests/unit/schemas.test.ts tests/unit/stores.test.ts`
- **롤백**: `git checkout -- src/shared/schemas/history.ts src/main/store/history-store.ts tests/unit/schemas.test.ts tests/unit/stores.test.ts tests/integration/history-log.test.ts`

### Step 3. 이력 순수 필터 유틸 및 `noop` 상태 일관성 (`renderer/lib`)
- **대상 파일**:
  - `src/lib/history-view.ts` (`:13-127`)
  - `tests/unit/history-view.test.ts`
- **작업 내용**:
  - `typHistoryStatusFilter`에 `"noop"` 추가, `STATUS_GROUP.noop = "noop"`, `HISTORY_STATUS_OPTIONS`에 `{ value: "noop", label: "바꿀 것 없음" }` 추가.
  - 자동 실행 모달 전용 타입·상수·순수 함수(`typAutoHistoryKindFilter`, `itfAutoHistoryFilter`, `DEFAULT_AUTO_HISTORY_FILTER`, `AUTO_HISTORY_KIND_OPTIONS`, `filterAutoHistory`)를 추가한다.
  - `filterHistory` 및 `filterAutoHistory`(`hideNoop`, `kind`, `status`, `jobId` 조합) 단위 테스트를 추가한다.
- **검증**: `pnpm exec vitest run tests/unit/history-view.test.ts`
- **롤백**: `git checkout -- src/lib/history-view.ts tests/unit/history-view.test.ts`

### Step 4. 자동 이력 격리 스토어 및 UI 모달 상태 추가 (`renderer/stores`)
- **대상 파일**:
  - `src/stores/ui-store.ts` (`:26-84`)
  - `src/stores/auto-history-store.ts` (신규)
  - `tests/unit/renderer/ui-store.test.ts`
  - `tests/unit/renderer/auto-history-store.test.ts` (신규)
- **작업 내용**:
  - `useUiStore`에 `autoHistoryOpen`, `openAutoHistory`, `closeAutoHistory` 추가.
  - `useAutoHistoryStore`를 `useHistoryStore`와 완전히 분리하여 신설(자체 `listGate`/`logGate`, `AUTO_HISTORY_TRIGGERS = ["scheduler", "os-scheduler"]`, `hideNoop`↔`status="noop"` 자동 보정, `run:event finished && trigger !== "manual"` 자동 재조회 구독, `resetSelection`).
  - `ui-store.test.ts` 갱신 및 `auto-history-store.test.ts` 신규 작성(경쟁 요청 무효화, 수동 이벤트 무시·자동 이벤트 재조회, `useHistoryStore` 비간섭 검증).
- **검증**: `pnpm exec vitest run tests/unit/renderer/ui-store.test.ts tests/unit/renderer/history-store.test.ts tests/unit/renderer/auto-history-store.test.ts`
- **롤백**: `git checkout -- src/stores/ui-store.ts tests/unit/renderer/ui-store.test.ts` 및 신규 파일 삭제

### Step 5. `HistoryDetailModal` 분리, `AutoHistoryModal` 신설 및 `TopBar`/`HomePage`/`HistoryView` 연동 (`renderer/pages`)
- **대상 파일**:
  - `src/pages/HistoryDetail.tsx` (`:26-165`)
  - `src/pages/HistoryView.tsx` (`:118-120`)
  - `src/pages/AutoHistoryModal.tsx` (신규)
  - `src/pages/AutoHistoryModal.module.css` (신규)
  - `src/pages/TopBar.tsx` (`:30-103`), `src/pages/TopBar.module.css` (`:48-62`)
  - `src/pages/HomePage.tsx` (`:20-38`, `:65-75`, `:167-181`)
- **작업 내용**:
  - `HistoryDetail.tsx`에서 props 기반 `HistoryDetailModal`을 분리하고 기본 export `HistoryDetail`은 `useHistoryStore` 어댑터로 유지한다.
  - `HistoryView.tsx:118-120` 빈 상태 문구에서 구 `noop` 미기록 문구를 제거한다.
  - `AutoHistoryModal.tsx`·`AutoHistoryModal.module.css`를 `docs/guide/File.tsx.guide`·`File.module.css.guide` 및 `AGENTS.md §4.5`(`@layer pages`) 규칙에 맞춰 구현한다(`ZBCModal size="wide"`, `ZBCCheckbox` '변경 없음 숨기기', `ZBCSelect` 3종, `ZBCBadge`, `ZBCButton`, 중첩 `HistoryDetailModal`).
  - `TopBar.tsx` `.auto` 영역에 `자동 기록` 버튼을 추가하고, `HomePage.tsx`에 `{autoHistoryOpen && <AutoHistoryModal />}`를 마운트한다.
- **검증**: `pnpm run check` 및 `pnpm run format:check`
- **롤백**: `git checkout -- src/pages/HistoryDetail.tsx src/pages/HistoryView.tsx src/pages/TopBar.tsx src/pages/TopBar.module.css src/pages/HomePage.tsx` 및 신규 파일 삭제

### Step 6. E2E 검증, Windows 빌드 및 프로젝트 문서 반영
- **대상 파일**:
  - `tests/e2e/schedule.spec.ts` (또는 전용 E2E 스펙 추가)
  - `docs/CHANGELOG.md`
  - `docs/works/WORKS.md`, `docs/works/WORKS_HISTORY.md` (구현 완료 단계)
- **작업 내용**:
  - Electron E2E 시나리오 추가: 상단 막대 `자동 기록` 버튼 클릭 → `자동 실행 기록` 모달 오픈 → 전체 작업 자동 실행(`noop` + 실제 전송) 표시 확인 → `'변경 없음 숨기기'` 체크박스 토글 → `상세·로그` 중첩 모달 열람(실제 전송 로그 표시 + `noop` 안전 문구 표시 + Esc 닫기 시 부모 모달 유지) → 단일 작업 `기록` 탭 비간섭 및 renderer 콘솔 오류 0건 확인.
  - `docs/CHANGELOG.md` 사용자 변경 1줄 기록 및 `docs/works/` 워크로그 연계 기록.
- **검증**: `pnpm run check`, `pnpm run format:check`, `pnpm run test:int`, `pnpm run test:e2e`(Windows PowerShell), `pnpm run build:win`(Windows PowerShell)
- **롤백**: `git checkout -- tests/e2e/ docs/CHANGELOG.md docs/works/`

## 3. Intent 태스크 매핑
> `intent.md`의 현행 작업 항목은 `- [ ] T-01 [P2] (착수 시 분해 예정)` 1건이며, `active` 착수 시 아래 Step 1~6 매핑대로 `T-01`~`T-06`으로 분해해 추적한다(`intent.md` 본문은 본 단계에서 무변경 유지).

| 계획 Step | 착수 시 권장 `T-NN` 분해 | 대응 FR / AC |
| :--- | :--- | :--- |
| Step 1 (`run-service` `noop` 요약 기록) | `T-01 [P2]` 자동 실행 `noop` 요약 레코드 저장 및 단위·통합 테스트 갱신 | `FR-1` / `AC-1`, `AC-2` |
| Step 2 (`shared`/`main` `triggers` 필터) | `T-02 [P2]` `zHistoryListInput`·`clsHistoryStore.list` 상수 SQL `triggers` 필터 구현 | `FR-2` / `AC-3` |
| Step 3 (`history-view` 순수 필터) | `T-03 [P2]` `history-view.ts` `noop` 상태 및 자동 이력 전용 필터 구현 (depends: T-02) | `FR-5`, `FR-8` / `AC-5`, `AC-8` |
| Step 4 (`ui-store`·`auto-history-store`) | `T-04 [P2]` 자동 이력 격리 스토어 및 모달 열림 UI 상태 구현 (depends: T-02, T-03) | `FR-7` / `AC-7` |
| Step 5 (`HistoryDetailModal`·`AutoHistoryModal`·`TopBar`) | `T-05 [P2]` 상단 `자동 기록` 버튼·모아보기 모달·중첩 상세/로그 뷰 연동 (depends: T-04) | `FR-3`, `FR-4`, `FR-5`, `FR-6`, `FR-8` / `AC-4`, `AC-5`, `AC-6`, `AC-7`, `AC-8` |
| Step 6 (E2E·빌드·문서) | `T-06 [P2]` Electron E2E·Windows 패키징·CHANGELOG/워크로그 마감 (depends: T-01, T-05) | `NFR-1`~`NFR-5` / `AC-9` |

## 4. 검증 계획 (DoD)
- **정합성 게이트 (§A SSOT 4필드)**:
  `게이트: 조건부-실행 / 근거: 미충족 저위험 조건 ①(변경 파일 > 3·다중 모듈)·③(FR+AC > 3) / 방식: 1-pass / 미검증: 해당 없음`
- **프로젝트 완료 기준 (`AGENTS.md §6`)**:
  1. `pnpm run check` 통과 (typecheck + oxlint + eslint + 전체 단위 테스트, Exit Code 0)
  2. `pnpm run format:check` 통과 (oxfmt 4칸·큰따옴표·LF, Exit Code 0)
  3. `pnpm run test:int` 통과 (`auto-run.test.ts`·`history-log.test.ts` 포함 실제 rclone 통합 검증)
  4. `pnpm run test:e2e` 통과 (Windows GUI PowerShell 실행, renderer 콘솔 오류 0건, 중첩 모달·'변경 없음 숨기기'·로그 열람·단일 작업 탭 비간섭 확인)
  5. `pnpm run build:win` 성공 (Windows PowerShell NSIS x64 패키징 성공)
  6. `docs/CHANGELOG.md` 사용자 가시 변경 1줄 및 `docs/works/WORKS.md`·`WORKS_HISTORY.md` 기록
  7. `zAgent-conformance-reviewer` 1-pass `PASS`(또는 비차단 근거 1줄 `PASS_WITH_NOTES`) 획득

## 5. 리스크 · 파급
- **파급 범위**:
  - `run-service.ts`의 `noop` 요약 기록 변경은 `run_records`와 `job.lastRun.runId`에만 영향을 미치며, `spawnTransfer`·`command-builder.ts`·`scheduler.ts` 알림/연속 실패·`os-run-queue.ts` 종료 코드는 불변이다.
  - `HistoryDetail.tsx`의 `HistoryDetailModal` 추출은 기존 default export `HistoryDetail` 시그니처를 유지하므로 `HistoryView.tsx` 호출부에 파급이 없다.
  - `AutoHistoryModal`은 `useAutoHistoryStore`로 격리되어 `useHistoryStore`를 구독하는 `HistoryView.tsx`·`HomePage.tsx`와 상태가 섞이지 않는다.
- **주요 리스크 대응**:
  - **고빈도 `noop`의 `historyLimit`(기본 `500`건) 점유**: `logFile: null`로 디스크 로그 증가를 원천 차단하고, `retentionDays`(기본 `30`일)·`historyLimit` 기존 정책을 유지한다(운영 중 필요 시 후속 intent로 `noop` 압축/별도 상한 검토).
  - **WSL vs Windows 실행 환경**: `node_modules` OS 바이너리 일치 규칙(`AGENTS.md §2`)에 따라 `pnpm run check`/`format:check`/`test:int`는 설치된 환경에서 실행하고, `pnpm run test:e2e`·`pnpm run build:win`은 Windows PowerShell에서 검증한다.
  - **인코딩·포맷·컨벤션**: 모든 텍스트 파일 UTF-8 No BOM·순수 LF 유지, 신규 파일은 `File.tsx.guide`·`File.module.css.guide` 준수, `f_`/`h_`/`typ`/`itf`/`cls` 접두사 준수.

## 6. 실행 흐름
```mermaid
flowchart TD
    S0["Gate 개방 확인 (spec.md / plan.md / updated_at 일치)"] --> S1["Step 1: run-service noop 요약 저장 + 단위/통합 테스트 갱신"]
    S0 --> S2["Step 2: zHistoryListInput / clsHistoryStore 상수 SQL triggers 필터"]
    S2 --> S3["Step 3: history-view noop 상태 및 filterAutoHistory 순수 함수"]
    S3 --> S4["Step 4: ui-store + 격리 auto-history-store + 렌더러 스토어 테스트"]
    S4 --> S5["Step 5: HistoryDetailModal 분리 + AutoHistoryModal + TopBar / HomePage / HistoryView"]
    S1 --> S6["Step 6: 통합 / Electron E2E / build:win / CHANGELOG 및 works"]
    S5 --> S6
    S6 --> V1["검증: pnpm run check + format:check + test:int + test:e2e + build:win"]
    V1 --> V2["정합성 검증: zAgent-conformance-reviewer 1-pass (조건부-실행)"]
    V2 --> DONE["완료 보고 (active 유지 후 사용자 확인으로 done 전이)"]
```
