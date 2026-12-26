# Spec: 상단 막대 자동 실행 기록 모아보기 및 rclone 로그 열람
- Intent: [INT-20261225-220517](intent.md) | Status: planned | 작성일: 2026-12-26
- Intent updated_at: 2026-12-25T22:13:31+09:00

## 1. 개요
- **원 요구·출처**: 토스트 알림 자동 닫힘 미동작, 비교 후 13분 경과 시 재비교 요구 시점 불명확 및 비교 유효 시간 지정, 상단 다음 자동실행 일정·일시정지 영역의 자동실행 기록 모아보기 및 rclone 로그 확인, sync 시 대상 폴더의 삭제 대상 파일·폴더 미삭제 잔류 원인 확인 및 개선 (출처: 대화 요청, 공통 — `INT-20261225-220515`) 중 **그룹 3/4(원자 3: 상단 막대 자동 실행 기록 모아보기 및 rclone 로그 열람)**을 독립 명세화한다(`D-02`, 관련 intent: `INT-20261225-220515`, `INT-20261225-220516`, `INT-20261225-220518`).
- **배경 및 문제**:
  - 상단 막대(`TopBar`) 우측 `.auto` 영역에 다음 자동 실행 일정 1개(`output.autoText`)와 `자동 실행 일시정지`/`자동 실행 재개` 버튼만 표시되어, 여러 작업에서 앱 내 스케줄러(`scheduler`)와 Windows 작업 스케줄러(`os-scheduler`)로 실행된 자동 동기화 이력과 rclone 로그를 한곳에 모아서 확인할 수 없다.
  - 현재 자동 실행 비교 결과 변경 사항이 없는 `noop`은 `run-service.ts`에서 `recorded = false`로 처리되어 `run_records` DB와 `logs/run-*.log` 파일에 남지 않고 `job.lastRun`만 갱신되므로, 자동 실행이 정상 점검 후 "바꿀 것 없음"으로 끝났는지 이력에서 추적하기 어렵다.
- **목표**:
  1. 자동 실행(`scheduler`·`os-scheduler`)의 `noop` 결과도 별도 `logs/run-*.log` 파일 없이 `run_records`에 가벼운 요약 레코드로 기록한다.
  2. `history:list` IPC 및 `clsHistoryStore.list`가 DB 마이그레이션 없이 `trigger` 필터를 지원해 전체 작업의 자동 실행 기록만 최신순으로 누락 없이 조회한다.
  3. 상단 막대 `.auto` 영역에 자동 실행 기록 보기 버튼을 추가하고, 단일 작업 `기록` 탭(`HistoryView`·`useHistoryStore`)과 완전히 격리된 전역 모아보기 모달(`AutoHistoryModal`)에서 자동 실행 목록 필터링('변경 없음 숨기기' 포함)과 `HistoryDetail` 기반 상세 정보 및 `logs/run-*.log` 열람을 제공한다.
- **인계 지시 연계**: `intent.md`의 미해결 질문(`noop` 요약 기록 저장·별도 로그 파일 생략·'변경 없음 숨기기' 필터 제공)이 2026-12-25 확정 완료됨에 따라, 본 명세와 `plan.md`로 SQL/IPC 트리거 필터·스토어 분리·상단 모달 구성을 완결한다.

## 2. 범위 (In-scope / Out-of-scope)
### In-scope
- **자동 실행 `noop` 요약 기록 저장**: `runAuto`에서 `gate.status === "noop"`일 때 `finishEarly(..., true)`로 `run_records`에 요약 레코드(`logFile: null`, `stats: null`, `plan` 포함)를 저장하고 `job.lastRun.runId`를 연결한다(별도 `logs/run-*.log` 파일은 생성하지 않음).
- **DB·IPC 트리거 필터 추가**: `zHistoryListInput`에 선택 필드 `triggers`를 추가하고 `clsHistoryStore.list`에서 상수 SQL 기반 `json_extract(data, '$.trigger')` 필터링 후 `LIMIT`/`OFFSET`을 적용한다(`SCHEMA_VERSION = 3` 유지, DB 마이그레이션 없음).
- **자동 실행 기록 모아보기 전용 상태·모달**: `useHistoryStore`와 격리된 전용 스토어(`useAutoHistoryStore`) 및 `AutoHistoryModal`을 신설하고, `TopBar` 우측 `.auto` 영역에 진입 버튼을 추가해 `HomePage`에 마운트한다.
- **상세·로그 모달 재사용 리팩토링**: `HistoryDetail`에서 스토어 비의존 프레젠테이션 모달(`HistoryDetailModal`)을 분리해 단일 작업 `HistoryView`와 `AutoHistoryModal` 양쪽에서 상태·모달 충돌 없이 상세 정보 및 `%APPDATA%\rcloneGUI\logs\run-*.log`(`history:readLog`)를 열람한다.
- **이력 순수 로직·문구 정비**: `src/lib/history-view.ts`에 `noop` 상태 필터와 자동 실행 전용 필터 순수 함수를 추가하고, `HistoryView.tsx` 빈 상태 문구 및 `run-service.ts` JSDoc·기존 단위/통합 테스트의 구 `noop` 비기록 전제를 일관되게 갱신한다.
- **테스트 보강**: 단위(`schemas`, `stores`, `run-service`, `history-view`, renderer store), 통합(`auto-run`, `history-log`), E2E(`schedule.spec.ts` 또는 전용 스펙) 테스트를 추가·갱신한다.

### Out-of-scope
- 수동 실행(`trigger === "manual"`) 전용 전체 통합 뷰 신설(상단 진입점은 자동 실행 `scheduler`·`os-scheduler` 모아보기에 집중한다).
- `noop` 비교 단계를 위한 별도 `logs/run-*.log` 파일 생성 또는 전송 실행용 중복 로그 수집기 신설(`D-03`, 확정 답변).
- `run_records` 테이블 스키마 버전 변경(`SCHEMA_VERSION = 3` → 4) 및 데이터 마이그레이션.
- `nextAutoRun`(`src/shared/schedule.ts:226-238`)의 `backend === "app"` 전용 집계 규칙 변경 또는 자동 스케줄러 알림/재시도/종료 코드 정책 변경.
- 타 형제 intent 범위(`INT-20261225-220515` 토스트 자동 닫힘, `INT-20261225-220516` 비교 유효 시간, `INT-20261225-220518` sync 삭제 잔류).

## 3. 영향 시스템 · 모듈 · 데이터
> 아래 `경로:라인`은 현행 워킹 트리 실측(±0행) 기준이다. `intent.md` 작성 시점의 원 인용 줄 번호와 이동 차이가 있는 항목은 비고에 원 인용을 병기한다(`intent.md` 무변경 원칙 유지).

| 구분 | 경로 및 실측 라인(±0행) | 역할 및 변경 내용 | 비고(`intent.md` 원 인용 대조) |
| :--- | :--- | :--- | :--- |
| **Shared 스키마** | `src/shared/schemas/history.ts:13-21` | `zHistoryListInput`·`typHistoryListInput`에 선택 필드 `triggers` 추가 | 원 인용 `:13-20` 일치(`typHistoryListInput` `:21`) |
| **Shared 공통 타입** | `src/shared/schemas/common.ts:20-36` | `zRunStatus`(`noop` 포함), `zRunTrigger`(`"manual" \| "scheduler" \| "os-scheduler"`) 재사용 | 변경 없음(참조) |
| **Shared 실행 레코드** | `src/shared/schemas/run.ts:81-118` | `zRunRecord`·`typRunRecord` 스키마(`trigger`, `status`, `plan`, `logFile`) 유지 | 원 인용 `:81-116` → 현행 `:81-118` |
| **Shared IPC 계약** | `src/shared/ipc-contract.ts:104-107, 311-320` | `history:list`가 이미 `typHistoryListInput` 참조(주석만 필요 시 보완) | 변경 없음 또는 JSDoc 보완 |
| **Preload 브리지** | `src/preload/index.ts:84-93` | `window.rclonegui.history.list(query)` 그대로 `query ?? {}` 전달 | 변경 없음(참조) |
| **Main DB 스키마** | `src/main/store/db-schema.ts:41-51, 135-141` | `run_records` 테이블(`data` JSON 열, `SCHEMA_VERSION = 3`) 유지 | 원 인용 `:42-52` → 현행 `CREATE TABLE` `:41-49`, 인덱스 `:50-51` |
| **Main 이력 저장소** | `src/main/store/history-store.ts:24-27, 43, 102-108, 116-126` | `clsHistoryStore.list`에 상수 SQL 기반 `triggers` 필터 추가(`LIMIT`/`OFFSET` 전 적용) | 원 인용 `:103-109` → 현행 `:102-108` |
| **Main 이력 IPC** | `src/main/ipc/history.ts:27-62` | `history:list`→`d.history.list(query)` 그대로 통과; `history:readLog`(`:30-42`) `logFile === null` 안전 반환 재사용 | 변경 없음(참조) |
| **Main 실행 서비스** | `src/main/services/run-service.ts:19-23, 332-334, 444-446, 717-719, 745-801, 986-1037` | `runAuto`(`:717-719`) `noop`도 `finishEarly(active, gate, release, true)`로 요약 저장; `:21`, `:444` JSDoc 갱신; `spawnTransfer`(`:986-1037`, `logFile.open` `:1015-1024`) 무변경 | 원 인용 `:701-703`→`:717-719`, `:751-761`→`:767-777`, `:999-1008`→`:1015-1024` |
| **Main 스케줄러·OS큐** | `src/main/services/scheduler.ts:78-127, 252-293`<br>`src/main/services/os-run-queue.ts:140-149, 358-375` | `recorded` 비의존 확인: `noop` 알림 미발송·연속 실패 0 초기화·다음 예약 계산·종료 코드 `0` 유지 | 변경 없음(회귀 검증) |
| **Main 로그 보관** | `src/main/services/log-retention.ts:39-66` | `pruneRunLogs`(`retentionDays` 기본 `30`일, `historyLimit` 기본 `500`건) 정책 그대로 유지 | 원 인용 `:39-67` → 현행 `:39-66` |
| **Renderer 순수 로직** | `src/lib/history-view.ts:13-127`, `src/lib/run-view.ts:199-200` | `STATUS_GROUP.noop = "noop"`·`HISTORY_STATUS_OPTIONS` 보강 및 자동 실행 모아보기용 필터·옵션 순수 함수 추가; `runStatusText("noop")` `"바꿀 것 없음"` 재사용 | 원 인용 `:67-83`, `:116-127` 일치 |
| **Renderer UI 스토어** | `src/stores/ui-store.ts:26-84` | `autoHistoryOpen: boolean`, `openAutoHistory()`, `closeAutoHistory()` 추가 | 신규 상태 3항목 |
| **Renderer 이력 스토어** | `src/stores/history-store.ts:49-125` | 단일 작업 `기록` 탭 전용 유지(공유 금지) | 원 인용 `:68-86` → 현행 `:69-86` |
| **Renderer 자동 이력 스토어 (신규)** | `src/stores/auto-history-store.ts` (신규) | 전체 자동 실행(`["scheduler", "os-scheduler"]`) 조회·필터·상세 선택·로그 열람·`run:event finished` 구독 격리 스토어(자체 `createLatestGate` 2개) | 신규 파일 |
| **Renderer 상단 막대** | `src/pages/TopBar.tsx:64-103`, `src/pages/TopBar.module.css:1-62` | `.auto` 영역(`:85-102`)에 `자동 기록` 버튼 추가, 클릭 시 `openAutoHistory()` 호출 | 원 인용 `TopBar.tsx:65-101` → 현행 `:64-103`, `.auto` `:85-102`; CSS `:1-62` 일치 |
| **Renderer 앱 셸** | `src/pages/HomePage.tsx:74, 102, 167-181` | `autoHistoryOpen` 구독 및 `{autoHistoryOpen && <AutoHistoryModal />}` 마운트 | 모달 전역 마운트 |
| **Renderer 상세 모달** | `src/pages/HistoryDetail.tsx:26-165` | 스토어 비의존 `HistoryDetailModal` 추출(또는 props 기반 본문 분리) 후 기존 `HistoryDetail`은 `useHistoryStore` 어댑터로 유지 | 원 인용 `:26-164` → 현행 `:26-165` |
| **Renderer 작업 기록 탭** | `src/pages/HistoryView.tsx:65-71, 118-120, 190` | 빈 상태 문구(`:118-120`)에서 `"(바꿀 파일이 없던 자동 실행은 남기지 않습니다)"` 제거·갱신; `<HistoryDetail />` 동작 불변 | 원 인용 `:64-69, 189` → 현행 `:65-67, 190` |
| **Renderer 자동 이력 모달 (신규)** | `src/pages/AutoHistoryModal.tsx`, `src/pages/AutoHistoryModal.module.css` (신규) | `ZBCModal(size="wide")` 기반 자동 실행 모아보기 모달 + 필터 바(`ZBCCheckbox` '변경 없음 숨기기', 방식·상태·작업 `ZBCSelect`) + 목록 표 + 중첩 `HistoryDetailModal` | `ZBC*` 공용 컴포넌트 재사용(`COMPONENTS.md`) |
| **공용 컴포넌트 (재사용)** | `src/components/ZBCModal.tsx:30, 58-96`, `ZBCCheckbox.tsx:10-63`, `ZBCButton`, `ZBCBadge`, `ZBCSelect`, `RunLogTail`, `RunStatsGrid` | `ZBCModal` 중첩 `<dialog>` 버블링 방어(`e.target !== e.currentTarget`)·`size="wide"` 재사용 | 변경 없음(재사용) |
| **기존 테스트 (갱신/추가)** | `tests/unit/run-service.test.ts:1044-1060, 1442`, `tests/integration/auto-run.test.ts:85-105`, `tests/unit/history-view.test.ts`, `tests/unit/stores.test.ts`, `tests/unit/schemas.test.ts`, `tests/unit/renderer/history-store.test.ts`, `tests/unit/renderer/ui-store.test.ts`, `tests/integration/history-log.test.ts`, `tests/e2e/schedule.spec.ts` | `noop` 요약 기록 검증으로 기존 assertion 갱신 + `triggers` 필터·전용 스토어·모달/로그 E2E 테스트 추가 | 신규 렌더러 스토어 테스트 `tests/unit/renderer/auto-history-store.test.ts` 추가 |

## 4. 기능 요구사항 (FR-n)
- **FR-1 (자동 실행 `noop` 요약 기록 저장 · 로그 파일 생략)**:
  - `clsRunService.runAuto`(`src/main/services/run-service.ts:717-719`)에서 `f_CheckAutoGate`가 `status === "noop"`을 반환하면 `finishEarly(active, gate, release, true)`를 호출해 `run_records`에 요약 레코드를 저장한다.
  - 저장된 `noop` 레코드는 `status: "noop"`, `trigger: "scheduler" | "os-scheduler"`, `dryRun: false`, `phase: "finalizing"`, `plan: gate.plan`(비교 계획 요약), `stats: null`, `exitCode: null`, `error: null`, `logFile: null`을 가지며, `spawnTransfer`와 `clsRunLogFile.open()`을 호출하지 않아 별도 `logs/run-*.log` 파일을 생성하지 않는다.
  - `job.lastRun`은 `{ runId: saved ? runId : null, at: finishedAt, status: "noop" }`로 저장되며 `itfAutoOutcome.recorded`는 저장 성공 시 `true`가 된다.
  - 기존 `clsScheduler`(`onFinished`, `countFailure`, `autoOutcomeNotice`)의 `noop` 알림 미발송·연속 실패 0 초기화·다음 예약 계산과 `clsOsRunQueue`(`runOne`, `exitCodeForStatus`)의 종료 코드 `0` 반환 동작은 변경 없이 유지한다.
- **FR-2 (DB·IPC 트리거 필터 조회)**:
  - `zHistoryListInput`(`src/shared/schemas/history.ts:13-20`)에 선택 필드 `triggers: z.array(zRunTrigger).min(1).max(3).optional()`을 추가한다(`.strict()` 유지).
  - `clsHistoryStore.list`(`src/main/store/history-store.ts:102-108`)는 `triggers`가 주어지면 `json_extract(data, '$.trigger')`가 해당 목록에 속하는 행만 **SQL 단계에서 먼저 필터링**한 뒤 `ORDER BY seq DESC LIMIT $limit OFFSET $offset`을 적용한다(수동 실행 레코드가 많아도 자동 실행 레코드가 페이지네이션에 밀려 누락되지 않는다).
  - `triggers`가 생략되면 기존 `SQL_LIST_ALL`/`SQL_LIST_JOB`과 완전히 동일하게 동작하며, `jobId`와 `triggers`를 동시에 지정해도 정상 동작한다. SQL은 `history-store.ts:24` 규칙에 따라 상수 문자열만 사용한다.
- **FR-3 (상단 막대 자동 실행 기록 진입점)**:
  - `TopBar`(`src/pages/TopBar.tsx:85-102`) 우측 `.auto` 영역에 `ZBCButton(small)` 기반 자동 실행 기록 보기 버튼(라벨: `자동 기록`, `title`: `"전체 작업의 자동 실행 기록과 rclone 로그를 모아 봅니다."`)을 추가한다.
  - 버튼 클릭 시 `useUiStore.getState().openAutoHistory()`를 호출해 전역 `AutoHistoryModal`을 연다(진행 중인 설정·작업 편집기 초안을 파괴하지 않는다).
  - `scheduler` 상태가 로드된 뒤에는 `paused === true`이거나 예약된 다음 작업이 0건이어도(`"예약된 자동 실행 없음"`) 버튼을 항상 활성화하여 과거 자동 실행 기록을 조회할 수 있다.
- **FR-4 (전체 작업 자동 실행 기록 모아보기 모달)**:
  - `HomePage`(`src/pages/HomePage.tsx:167-181`)에 `{autoHistoryOpen && <AutoHistoryModal />}`를 마운트한다.
  - `AutoHistoryModal`은 `ZBCModal(size="wide", title="자동 실행 기록")`을 사용하며, 열릴 때 `history:list({ triggers: ["scheduler", "os-scheduler"], limit: HISTORY_FETCH_LIMIT })`를 호출해 전체 작업의 자동 실행 기록을 최신순으로 불러온다.
  - 목록 표는 각 행에 **시작 시각**(`formatLocalDateTime`), **작업명**(`record.jobName` — 삭제되거나 이름이 바뀐 작업도 레코드 스냅샷 이름 그대로 표시), **종류**(`자동`=`scheduler` / `Windows 예약`=`os-scheduler`), **결과 배지**(`ZBCBadge` + `statusTone` + `runStatusText`), **건수**(`historyCounts`), **걸린 시간**(`formatDuration` 또는 `"-"`), **내용**(`error?.message ?? stats?.lastError ?? "-"`), **상세/로그 열기 버튼**(`상세·로그`)을 표시한다.
  - 도구 막대에 `새로 고침` 버튼, `로그 폴더 열기` 버튼(`app.openLogsFolder`), 조회 건수 표시(`output`: `N건 / 전체 M건`, '변경 없음 숨기기'로 숨겨진 건수가 있으면 함께 안내)를 제공한다.
- **FR-5 (모달 내 필터 — '변경 없음 숨기기' 포함)**:
  - `AutoHistoryModal`은 다음 4개 클라이언트 필터를 제공한다:
    1. **'변경 없음 숨기기' 체크박스**(`ZBCCheckbox`, `id="auto-history-hide-noop"`, 기본값 `false`): 체크 해제 시 `noop` 포함 전체 자동 실행을 표시하고, 체크 시 `record.status !== "noop"`만 표시한다.
    2. **실행 방식 선택**(`ZBCSelect`, `id="auto-history-kind"`): `모든 자동 실행` / `앱 자동 실행` (`scheduler`) / `Windows 예약 실행` (`os-scheduler`).
    3. **결과 상태 선택**(`ZBCSelect`, `id="auto-history-status"`): `모든 결과` / `완료` (`success`) / `바꿀 것 없음` (`noop`) / `실패·일부 실패·중단됨` (`failed`·`partial`·`interrupted`) / `차단됨` (`blocked`) / `중지됨` (`canceled`).
    4. **작업 선택**(`ZBCSelect`, `id="auto-history-job"`): `모든 작업` + 현재 조회된 자동 실행 레코드에 등장한 작업(`jobId` 기준 중복 제거, 현재 `useJobsStore`에 존재하는 작업명 우선·삭제된 작업은 `record.jobName` + `(삭제됨)` 보조 표시 가능).
  - 상태 필터에서 `"noop"`을 명시 선택했거나 `'변경 없음 숨기기'`가 켜진 상태의 상호작용은 명확히 일관 처리한다(체크박스가 켜져 있으면 `status === "noop"` 행을 제외하되, 상태 필터에서 `"noop"`을 직접 선택하면 `hideNoop`을 자동으로 해제하거나 필터 조합이 0건으로 헷갈리지 않게 동작시킨다 — 상세 규칙 §7 참조).
- **FR-6 (상세 정보 및 `logs/run-*.log` rclone 로그 열람)**:
  - `AutoHistoryModal` 각 행의 `상세·로그` 버튼 클릭 시 해당 `runId`를 선택하고 `history:readLog(runId)`를 호출해 중첩 `HistoryDetailModal`을 연다.
  - `HistoryDetailModal`은 기존 `HistoryDetail`(`src/pages/HistoryDetail.tsx:48-163`)과 동일한 UI로 결과 헤드라인, 시작/끝/걸린 시간, 종료 코드, 비교 계획, 백업 위치, 사전 확인, 오류/임시 파일(`.partial`)/삭제 진단 안내, `RunStatsGrid`, `RunLogTail`(끝부분 기본 256KB·초과 시 절단 안내), `로그 폴더 열기` 버튼을 표시한다.
  - `logFile === null`인 `noop`·사전 차단 건은 기존 `history:readLog` 응답(`{ fileName: null, exists: false, ... }`)을 그대로 받아 `"rclone을 실행하지 않아 실행 로그가 없습니다."`를 안전하게 표시한다.
- **FR-7 (단일 작업 `기록` 탭 격리 및 실시간 자동 갱신)**:
  - `AutoHistoryModal`은 `useHistoryStore`를 읽거나 쓰지 않고 전용 `useAutoHistoryStore`(`src/stores/auto-history-store.ts`)만 사용한다.
  - 단일 작업 `기록` 탭(`HistoryView`)이 열린 상태에서 `AutoHistoryModal`을 열고 필터·상세를 조작한 뒤 닫아도 `HistoryView`의 `jobId`, `records`, `filter`, `selectedId`, `log`가 전혀 변경되지 않는다.
  - `AutoHistoryModal`이 열려 있는 동안 `run:event`에서 `e.type === "finished" && e.record.trigger !== "manual"` 수신 시 목록을 자동 재조회하며(모달이 닫히면 구독 해제), 현재 열람 중인 상세 `selectedId`가 여전히 목록에 존재하면 상세 창을 유지한다.
- **FR-8 (단일 작업 `기록` 탭 및 `history-view` 일관성 정비)**:
  - `src/lib/history-view.ts`의 `typHistoryStatusFilter`에 `"noop"`을 추가하고 `STATUS_GROUP.noop = "noop"`, `HISTORY_STATUS_OPTIONS`에 `{ value: "noop", label: "바꿀 것 없음" }`을 추가한다.
  - `HistoryView.tsx:118-120` 빈 상태 문구에서 더 이상 사실이 아닌 `"(바꿀 파일이 없던 자동 실행은 남기지 않습니다)"`를 제거하고 `"아직 실행 이력이 없습니다. 미리보기·실행·자동 실행이 끝나면 여기에 남습니다."`로 갱신한다.
  - `src/main/services/run-service.ts:21` 및 `:444` JSDoc의 구 `noop` 비기록 문구를 현행 동작에 맞게 갱신한다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 (안전 규칙 불변 — `AGENTS.md §1`, `D-01`)**:
  - `rclone` 실행은 `spawn`/`execFile(rcloneExe, args[], { shell: false })` 단일 규칙을 유지하며, 실제 전송은 `run-service.ts` `spawnTransfer` 한 곳에서만 시작한다. 본 작업은 `spawnTransfer`, `command-builder.ts` `BLOCKED_FLAGS`, `schtasks`/`os-run-queue` 전송 경로를 변경하지 않는다.
  - 테스트·예제·로그에 실제 사용자 경로와 `rclone.conf` 내용을 넣지 않는다(`AGENTS.md §1.4`, `§1.6`). `history:readLog`는 기존 `readRunLogTail`의 `logs/` 폴더 내부 파일명 검증(경로 탈출 방지)을 그대로 사용한다.
  - renderer에서 Node API를 사용하지 않으며 `contextIsolation`/`sandbox` 설정을 건드리지 않는다(`AGENTS.md §1.5`).
- **NFR-2 (보관 정책 및 성능 — `retentionDays`·`historyLimit`)**:
  - 기존 `retentionDays`(기본 `30`일)와 `historyLimit`(기본 `500`건, `SQL_PRUNE`) 보관 정책(`src/main/services/log-retention.ts:39-66`, `src/main/store/history-store.ts:43`, `src/shared/defaults.ts:40`)을 유지한다.
  - `noop` 레코드는 `logFile: null`로 디스크 로그 파일을 늘리지 않으며, `history:list`의 `triggers` 필터는 SQL 레벨에서 적용해 수동 실행이 많은 환경에서도 불필요한 대량 JSON 전송·역직렬화를 줄인다.
- **NFR-3 (코드 컨벤션 및 스타일 — `AGENTS.md §4`)**:
  - TypeScript strict, `no-explicit-any`, 외부 입력 zod `.strict()` 검증.
  - 이름 접두사: `typ`/`itf`/`cls`(ESLint 강제), 파일 내부 함수 `f_`, 이벤트 핸들러 `h_`.
  - import 경로: 상위 폴더는 `@/`만 사용(`../` 금지), `External imports` / `Internal imports` 섹션 구분.
  - 신규 파일(`AutoHistoryModal.tsx`, `AutoHistoryModal.module.css`, `auto-history-store.ts`)은 `docs/guide/File.tsx.guide`, `docs/guide/File.module.css.guide` 형식(`@author dev-Joy 2026-12-26`, 섹션 주석, `@layer pages`)을 준수하고, 공용 컴포넌트 `ZBCModal`·`ZBCButton`·`ZBCBadge`·`ZBCSelect`·`ZBCCheckbox`·`RunLogTail`·`RunStatsGrid`를 재사용한다(`docs/code-asset-index/COMPONENTS.md`).
- **NFR-4 (접근성·UX 및 중첩 모달 안전성)**:
  - `AutoHistoryModal` 위에 `HistoryDetailModal`이 중첩될 때 `ZBCModal`(`src/components/ZBCModal.tsx:74-96`)의 `e.target !== e.currentTarget` 방어를 활용해 Esc 키나 바깥 클릭 시 **최상단 상세 모달만 닫히고** 부모 `AutoHistoryModal`은 열려 있어야 한다.
  - 표는 `aria-label="자동 실행 기록"`, 체크박스/셀렉트에는 고유 `id`·라벨을 부여하고, UI 문구는 일어날 일을 한국어로 명확히 표현한다(`AGENTS.md §4.1`).
- **NFR-5 (환경·포맷·줄바꿈)**:
  - Windows 데스크톱 Electron + electron-vite + React + TypeScript 앱(WSL/Windows 병행 개발).
  - UTF-8 No BOM·순수 LF(CR 0건), oxfmt(공백 4칸·큰따옴표), 검증 명령 `pnpm run check`, `pnpm run format:check`, `pnpm run test:int`, `pnpm run test:e2e`(Windows GUI 세션, 콘솔 오류 0건), `pnpm run build:win`.

## 6. 인터페이스 · 데이터 스키마
### 6.1 확정 — Shared IPC 입력 스키마 (`src/shared/schemas/history.ts`)
```ts
// src/shared/schemas/history.ts
import { zRunTrigger } from "@/shared/schemas/common";

export const zHistoryListInput = z
    .object({
        jobId: z.uuid().optional(),
        /** 지정하면 해당 trigger의 기록만 반환(미지정 시 전체) */
        triggers: z.array(zRunTrigger).min(1).max(3).optional(),
        limit: z.number().int().min(1).max(5000).optional(),
        /** 앞에서 건너뛸 개수(페이지). 없으면 0 */
        offset: z.number().int().min(0).max(1_000_000).optional(),
    })
    .strict();
export type typHistoryListInput = z.infer<typeof zHistoryListInput>;
```
- `IPC_CHANNELS.historyList` (`src/shared/ipc-contract.ts:104, 313`)와 `src/preload/index.ts:85`는 이미 `typHistoryListInput`을 그대로 전달하므로 채널·브리지 시그니처 브레이킹 변경이 없다.

### 6.2 확정 — Main SQLite 상수 SQL 조회 (`src/main/store/history-store.ts`)
- `history-store.ts:24`의 "SQL은 상수만 쓴다(정렬 열·조건을 입력으로 조립하지 않는다)" 원칙을 지키기 위해 `zRunTrigger` 최대 3종(`"manual" | "scheduler" | "os-scheduler"`)에 맞춘 고정 바인드 상수 SQL 2종을 추가한다:
```ts
const SQL_LIST_ALL_TRIGGERS =
    "SELECT data FROM run_records WHERE json_extract(data, '$.trigger') IN ($t0, $t1, $t2) ORDER BY seq DESC LIMIT $limit OFFSET $offset";
const SQL_LIST_JOB_TRIGGERS =
    "SELECT data FROM run_records WHERE job_id = $jobId AND json_extract(data, '$.trigger') IN ($t0, $t1, $t2) ORDER BY seq DESC LIMIT $limit OFFSET $offset";
```
- `triggers` 배열 길이가 1 또는 2이면 남은 바인드(`$t1`, `$t2`)는 `null`로 채운다(SQLite에서 `col IN ('scheduler', 'os-scheduler', NULL)`은 `'scheduler'`·`'os-scheduler'`에 매칭되고 `NULL`과 동치 비교되지 않으므로 정확히 지정된 트리거만 반환한다).
- `list(query: typHistoryListInput = {}): typRunRecord[]`:
  - `triggers` 미지정 또는 빈 배열(스키마상 `min(1)`으로 차단) → 기존 `SQL_LIST_JOB` / `SQL_LIST_ALL`.
  - `triggers` 지정 → `SQL_LIST_JOB_TRIGGERS` / `SQL_LIST_ALL_TRIGGERS`에 `{ ...page, t0, t1, t2 }` 전달.

### 6.3 확정 — Renderer 순수 필터 로직 (`src/lib/history-view.ts`)
```ts
export type typHistoryStatusFilter =
    | "all"
    | "success"
    | "noop"
    | "failed"
    | "blocked"
    | "canceled";

/** 상단 자동 실행 기록 모달 전용 필터 */
export type typAutoHistoryKindFilter = "all" | "auto" | "os";

export interface itfAutoHistoryFilter {
    kind: typAutoHistoryKindFilter;
    status: typHistoryStatusFilter;
    /** "all" 또는 특정 jobId */
    jobId: string;
    /** true면 status === "noop" 행을 숨긴다 */
    hideNoop: boolean;
}

export const DEFAULT_AUTO_HISTORY_FILTER: itfAutoHistoryFilter = {
    kind: "all",
    status: "all",
    jobId: "all",
    hideNoop: false,
};

export const AUTO_HISTORY_KIND_OPTIONS: ReadonlyArray<{
    value: typAutoHistoryKindFilter;
    label: string;
}> = [
    { value: "all", label: "모든 자동 실행" },
    { value: "auto", label: "앱 자동 실행" },
    { value: "os", label: "Windows 예약 실행" },
];

export function filterAutoHistory(
    records: readonly typRunRecord[],
    f: itfAutoHistoryFilter,
): typRunRecord[];
```
- `STATUS_GROUP.noop = "noop"`으로 갱신하고 `HISTORY_STATUS_OPTIONS`에 `{ value: "noop", label: "바꿀 것 없음" }`을 추가한다.
- `filterAutoHistory`는 `r.trigger !== "manual"`을 전제로 `kind`(`"auto"`=`trigger === "scheduler"`, `"os"`=`trigger === "os-scheduler"`), `status`(`STATUS_GROUP[r.status]`), `jobId`, `hideNoop`(`!(f.hideNoop && r.status === "noop")`) 4조건을 적용한다.

### 6.4 초안 — UI 상태 및 자동 이력 전용 스토어 (`src/stores/ui-store.ts`, `src/stores/auto-history-store.ts`)
- `useUiStore` (`src/stores/ui-store.ts`) 추가 필드:
  - `autoHistoryOpen: boolean` (초기 `false`)
  - `openAutoHistory: () => void`
  - `closeAutoHistory: () => void`
- `useAutoHistoryStore` (`src/stores/auto-history-store.ts`, 신규 — `useHistoryStore`와 완전 독립, 자체 `createLatestGate()` 2개):
```ts
export const AUTO_HISTORY_TRIGGERS: typRunTrigger[] = ["scheduler", "os-scheduler"];

interface itfAutoHistoryState {
    records: typRunRecord[];
    loading: boolean;
    error: string | null;
    filter: itfAutoHistoryFilter;
    selectedId: string | null;
    log: itfRunLogView | null;
    logLoading: boolean;
    logError: string | null;
    load: () => Promise<void>;
    setFilter: (patch: Partial<itfAutoHistoryFilter>) => void;
    select: (runId: string | null) => Promise<void>;
    resetSelection: () => void;
    subscribe: () => () => void;
}
```
- `setFilter(patch)` 상호작용 규칙:
  - `patch.status === "noop"`을 선택하면 `hideNoop: false`로 자동 보정한다(사용자가 명시적으로 "바꿀 것 없음"만 보려 할 때 빈 목록 함정 방지).
  - `patch.hideNoop === true`를 켜고 현재 `status === "noop"`이면 `status: "all"`로 자동 보정한다.

### 6.5 초안 — 상세 모달 분리 계약 (`src/pages/HistoryDetail.tsx`)
```ts
export interface itfHistoryDetailModalProps {
    record: typRunRecord | null;
    log: itfRunLogView | null;
    logLoading: boolean;
    logError: string | null;
    onClose: () => void;
}

export function HistoryDetailModal(props: itfHistoryDetailModalProps): JSX.Element;
export default function HistoryDetail(): JSX.Element; // 기존 useHistoryStore 어댑터 유지
```
- 기존 `HistoryView.tsx`는 `<HistoryDetail />` 호출부를 바꾸지 않고 그대로 유지한다.
- 신규 `AutoHistoryModal.tsx`는 `useAutoHistoryStore` 상태를 `HistoryDetailModal`에 props로 전달한다.

## 7. 예외 · 엣지 케이스
1. **`noop` 및 사전 차단 건 로그 열람 (`logFile === null`)**: `history:readLog`가 `{ fileName: null, exists: false, sizeBytes: 0, truncated: false, lines: [] }`를 반환하며, `HistoryDetailModal`은 `"rclone을 실행하지 않아 실행 로그가 없습니다."` 문구를 표시한다(오류 배너 표시 금지).
2. **보관 기간 경과로 삭제된 로그 파일**: `logFile !== null`이지만 `exists === false`이면 기존 `"로그 파일이 없습니다(보관 기간이 지나 지워졌을 수 있습니다)."` 문구를 유지한다.
3. **삭제되었거나 이름이 변경된 작업의 과거 자동 실행 기록**: `run_records`는 `jobs` FK가 없으므로(`db-schema.ts:40`), 삭제된 작업 기록은 `record.jobName` 스냅샷으로 표와 상세 모달에 정상 표시하고, 작업 선택 드롭다운에도 `jobId` 기준으로 포함(현재 `jobs` 목록에 없으면 `<jobName> (삭제됨)`)한다.
4. **중첩 모달 닫기 (`AutoHistoryModal` > `HistoryDetailModal`)**: 상세 모달이 열린 상태에서 `Esc` 또는 바깥 영역을 클릭하면 `ZBCModal.tsx:74-96`의 `e.target !== e.currentTarget` 가드에 의해 상세 모달만 닫히고 `AutoHistoryModal`은 열린 상태를 유지한다. `AutoHistoryModal`을 닫을 때는 `resetSelection()`으로 열린 상세 상태와 진행 중 로그 요청(`logGate.invalidate()`)을 함께 정리한다.
5. **경쟁 비동기 응답**: 모달을 빠르게 닫았다 다시 열거나 여러 행의 `상세·로그`를 연속 클릭해도 전용 `listGate`/`logGate`(`createLatestGate`)로 이전 응답을 폐기해 잘못된 목록·로그가 덮어쓰이지 않게 한다.
6. **실행 중 실시간 갱신**: `AutoHistoryModal`이 열려 있는 동안 자동 실행(`trigger !== "manual"`)이 끝나면 `run:event finished`로 목록을 재조회한다. 수동 실행(`trigger === "manual"`) 완료 이벤트는 불필요한 재조회를 일으키지 않는다.
7. **필터 충돌('변경 없음 숨기기' ↔ 상태 `'바꿀 것 없음'`)**: §6.4 규칙에 따라 상호 보정하여 사용자가 의도치 않은 빈 화면에 갇히지 않도록 한다.
8. **이력 비우기(`history:clear`) 후 재오픈**: 설정 모달에서 이력을 비운 뒤 `AutoHistoryModal`을 열면 마운트/오픈 시 `load()`를 재호출하므로 항상 최신 빈 상태를 반영한다.
9. **앱 초기화 중 `scheduler === null`**: `TopBar.tsx:85`에서 `scheduler`가 로드되면 `.auto` 영역과 함께 `자동 기록` 버튼이 표시된다. `scheduler.paused === true`이거나 `scheduler.next === null`이어도 버튼은 활성 상태를 유지한다.
10. **`noop` DB 저장 실패 시 안전 복원**: `finishEarly`(`run-service.ts:767-777`)의 기존 `.catch` 처리에 의해 `history.begin(record)`가 실패해도 `saved = false`로 폴백해 `job.lastRun.runId = null`을 기록하고 예외를 전파하지 않는다.
11. **민감 정보 비노출**: 자동 실행 기록·로그 뷰어·신규 테스트 어디에도 실제 사용자 경로, `rclone.conf` 원문, 비밀번호/토큰을 노출하지 않는다(`AGENTS.md §1.4`, `§1.6`).

## 8. 수용 기준 (AC-n)
- **AC-1 (`FR-1`)**: 자동 실행(`scheduler`·`os-scheduler`) 비교 결과 변경 사항이 없어 `noop`으로 종료되면 `run_records`에 `status: "noop"`, `logFile: null`, `stats: null`, `plan` 포함 요약 레코드 1건이 저장되고 `job.lastRun.runId`가 해당 `runId`와 일치하며, `logs/` 폴더에 새 `run-*.log` 파일이 생성되지 않고 rclone 전송 프로세스도 실행되지 않는다.
- **AC-2 (`FR-1`)**: `noop` 기록 저장 후에도 앱 스케줄러 알림 미발송·연속 실패 카운트 0 초기화·다음 예약 계산(`scheduler.ts`)과 OS 예약 종료 코드 `0`(`os-run-queue.ts`)이 기존과 동일하게 유지된다.
- **AC-3 (`FR-2`)**: `history:list({ triggers: ["scheduler", "os-scheduler"], limit })` 호출 시 수동 실행(`manual`) 레코드가 다수 존재하더라도 자동 실행 레코드만 최신순으로 `limit`만큼 누락 없이 반환되며, `triggers` 미지정 및 `jobId` 단독/병행 조회의 기존 동작이 깨지지 않는다.
- **AC-4 (`FR-3`, `FR-4`)**: 상단 막대 우측 `.auto` 영역에 `자동 기록` 버튼이 표시되고(일시정지·예약 없음 상태 포함), 클릭 시 `자동 실행 기록` 모달이 열려 전체 작업의 `scheduler` + `os-scheduler` 기록을 최신순으로 작업명·시각·종류·결과 배지·건수·걸린 시간·내용과 함께 표시한다.
- **AC-5 (`FR-5`)**: 모달 내 `'변경 없음 숨기기'` 체크박스(기본 해제)를 켜면 `status === "noop"` 행이 숨겨지고 해제하면 다시 표시되며, 실행 방식(`앱 자동 실행`/`Windows 예약 실행`)·결과 상태(`바꿀 것 없음` 포함)·작업 선택 필터가 조합 동작하고 `hideNoop`↔`status="noop"` 충돌 시 자동 보정된다.
- **AC-6 (`FR-6`)**: 모달 목록에서 전송이 실행된 자동 실행 행의 `상세·로그`를 누르면 중첩 상세 모달이 열려 상세 정보와 `logs/run-*.log` 내용이 표시되고, `noop` 또는 사전 차단(`logFile: null`) 행에서는 `"rclone을 실행하지 않아 실행 로그가 없습니다."`가 오류 없이 표시된다. 중첩 상세 모달을 Esc/닫기로 닫아도 부모 `자동 실행 기록` 모달은 유지된다.
- **AC-7 (`FR-7`)**: 단일 작업 `기록` 탭(`HistoryView`)이 열린 상태에서 상단 `자동 실행 기록` 모달을 열어 필터·상세를 조작하고 닫아도 `HistoryView`의 목록·필터·선택 상태가 영향을 받지 않으며, 모달이 열린 상태에서 자동 실행 완료 이벤트(`run:event finished`, `trigger !== "manual"`)가 도착하면 모달 목록이 자동 갱신된다.
- **AC-8 (`FR-8`)**: 단일 작업 `기록` 탭에서도 `noop` 상태 필터(`바꿀 것 없음`)가 동작하고, 빈 상태 문구에 더 이상 `"바꿀 파일이 없던 자동 실행은 남기지 않습니다"`가 남아 있지 않다.
- **AC-9 (`NFR-1`~`NFR-5`)**: `pnpm run check`, `pnpm run format:check`, `pnpm run test:int`, `pnpm run test:e2e`(Windows GUI, renderer 콘솔 오류 0건), `pnpm run build:win`이 모두 통과한다.

## 9. 가정과 리스크
### 확정 결정 및 가정
- **D-01 (공통 — `INT-20261225-220515`)**: `AGENTS.md §1` 안전 규칙(`spawn`/`execFile` `shell: false`, `run-service.ts` `spawnTransfer` 단일 전송 진입점, `command-builder.ts` `BLOCKED_FLAGS`, `rclone.conf`·실사용자 경로 비노출)을 불변 제약으로 유지한다.
- **D-02**: 그룹 3/4(원자 3) 단독 분리 원칙에 따라 타 형제 intent(`INT-20261225-220515`, `INT-20261225-220516`, `INT-20261225-220518`)의 로직을 건드리지 않는다.
- **D-03**: 사전 확인(`preflight`) 또는 실제 전송(`real`)이 시작된 자동 실행은 이미 `%APPDATA%\rcloneGUI\logs\run-*.log`가 생성·연결되므로(`run-service.ts:1015-1024`) 기존 `run-*.log`와 `HistoryDetail` 로그 뷰어를 재사용한다.
- **확정 질문 반영 (2026-12-25)**: 변경 없음(`noop`)도 자동 실행 기록에 요약 저장하되 별도 rclone 로그 파일은 생략하고, 모달 내 `'변경 없음 숨기기'` 필터를 제공한다.
- **가정**: `TopBar`에서 `자동 기록` 버튼은 `.auto` 영역(`TopBar.tsx:85-102`)에 두며, `TopBar.module.css`의 `.auto`(`display: flex; gap: 8px`) 레이아웃 폭 내에서 `autoText`가 `text-overflow: ellipsis`로 축약되므로 버튼이 잘리지 않는다(`flex: none` 보강 확인).

### 리스크 및 대응
| 리스크 | 영향 | 대응 |
| :--- | :--- | :--- |
| **고빈도 `noop` 누적 시 `historyLimit`(기본 `500`건) 슬롯 소비** | 짧은 주기(예: 1~5분) 자동 실행 작업이 많으면 `noop` 요약 레코드가 `SQL_PRUNE` 한도(`500`건)를 빠르게 채워 오래된 실제 전송 레코드가 일찍 밀려날 수 있음 | 1) `noop`은 `logFile: null`이라 디스크 로그 파일 폭증은 없음. 2) `retentionDays`(기본 `30`일)·`historyLimit`(기본 `500`건, 설정에서 최대 `5000`건 확장 가능) 정책을 유지하고, 필요 시 추후 별도 intent로 `noop` 전용 보관 상한 또는 연속 `noop` 병합을 검토할 수 있게 `plan`·`status: "noop"`을 명확히 구분 저장한다. |
| **기존 테스트 회귀 (`noop` `recorded: false` 전제)** | `tests/unit/run-service.test.ts:1044-1060, 1442`와 `tests/integration/auto-run.test.ts:85-105`가 `noop` 미기록을 단언 중 | `plan.md` Step 1에서 코드 변경과 동시에 해당 테스트 assertion을 `recorded: true`, `logFile: null`, `lastRun.runId === runId`로 갱신하고 `scheduler`/`os-run-queue` 회귀 테스트로 동작 불변을 검증한다. |
| **`json_extract` 전수 스캔 성능** | `run_records`에 `trigger` 별도 인덱스가 없어 `historyLimit` 최대 5000건 기준 `json_extract(data, '$.trigger')` 필터링 시 풀 스캔 발생 | `run_records`는 `SQL_PRUNE`으로 최대 5000건(기본 500건)으로 상한이 고정돼 있어 로컬 SQLite에서 밀리초 단위 미만으로 완료된다. DB 마이그레이션 리스크 없이 스키마 안정성을 지킨다. |
| **중첩 `<dialog>` 포커스·이벤트 버블링** | `AutoHistoryModal` 안 `HistoryDetailModal` 닫기 시 부모 모달까지 함께 닫힐 위험 | `ZBCModal.tsx:74-96`의 `e.target !== e.currentTarget` 방어를 재사용하고, E2E 테스트에서 중첩 상세 모달 Esc/닫기 후 부모 모달 유지 여부를 직접 검증한다. |

### 인계 충실성 대조표 (11범주)
| 범주 | `intent.md` 기록 위치 | `spec.md` 반영 | `plan.md` 반영 | 판정 |
| :--- | :--- | :--- | :--- | :---: |
| ① 원 요구·출처 | `- 원 요구:` (공통 — `INT-20261225-220515`) | §1 (원문·13분 수치 포함 보존) | §2 Step 1~6 범위 매핑 | 통과 |
| ② 문제·영향 | `## 문제` (`TopBar` `.auto`·`scheduler`·`os-scheduler`·`noop` 미기록) | §1, §2 | §5 리스크·파급 | 통과 |
| ③ 제안 결과 | `## 제안 결과` (버튼·모아보기·`logs/run-*.log` 열람) | §4 (`FR-1`~`FR-8`), §8 (`AC-1`~`AC-9`) | §3 태스크 매핑 | 통과 |
| ④ 영향 시스템·`경로:라인` | `## 영향` + `- 참조:` 8줄 | §3 (전 항목 실측 ±0행 확인 및 원 인용 대조 병기) | §2 Step별 수정 경로 | 통과 |
| ⑤ 제약·금지·불변 계약 | `## 제약` (`HistoryView`/`useHistoryStore` 충돌 금지, `AGENTS.md §1.4`·`§1.6`, `retentionDays` 30일·`historyLimit` 500건) | §5 (`NFR-1`, `NFR-2`), §7 | §4 DoD, §5 리스크 | 통과 |
| ⑥ 결정 `D-n`·근거·폐기 대안 | `- D-01`, `- D-02`, `- D-03` | §1, §2, §5, §9 | §1 Tier 산정, §5 | 통과 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` (수동 실행 전용 통합 뷰 범위 밖) | §2 Out-of-scope | §5 파급 경계 | 통과 |
| ⑧ 용어·표기·선호·기각 접근 | `- D-01`~`D-03` 폐기 대안 + `## 미해결 질문` 확정 답변(`noop` 요약 저장·로그 파일 생략·'변경 없음 숨기기') | §2, §4 (`FR-1`, `FR-5`), §6, §7 | §2 Step 1·4·5, §5 | 통과 |
| ⑨ 환경·재현 | `- 환경·재현:` (Windows Electron + electron-vite + React + TypeScript, WSL/Windows, `pnpm run check`, `pnpm run format:check`) | §5 (`NFR-5`), §8 (`AC-9`) | §2 검증 명령, §4 DoD | 통과 |
| ⑩ 미확정·가정 | `## 미해결 질문` (`[x]` 1건 확정 완료) · `## 제약` | §9 가정·리스크, §10 (미해결 0건) | §5 리스크·대응 | 통과 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:` (`noop` 확정 후 SQL/IPC 필터·스토어 분리·모달 구성 명세화) + `- 관련 intent:` | §1, §9 모의 독해 판정 | §3 태스크 분해, §6 실행 흐름 | 통과 |

- **새 세션 모의 독해 판정**: 통과 — `spec.md`와 `plan.md`만으로 `noop` 요약 기록 전환, 상수 SQL `triggers` 필터, 격리 스토어(`useAutoHistoryStore`), `HistoryDetailModal` 분리, `TopBar`→`AutoHistoryModal` UI 구성 및 검증 명령을 외부 맥락 재질의 없이 즉시 구현·검증할 수 있다.

## 10. 미해결 질문 (Open questions)
- 없음 (미확인 질문이 없습니다)
