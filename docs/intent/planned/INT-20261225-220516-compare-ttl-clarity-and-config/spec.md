# Spec: 비교 결과 유효 시간 기준 명확화 및 설정 접근성 개선
- Intent: [INT-20261225-220516](intent.md) | Status: planned | 작성일: 2026-12-26
- Intent updated_at: 2026-12-25T22:12:56+09:00

## 1. 개요
- **원 요구·출처**: 토스트 알림 자동 닫힘 미동작, 비교 후 `13분` 경과 시 재비교 요구 시점 불명확 및 비교 유효 시간 지정, 상단 다음 자동실행 일정·일시정지 영역의 자동실행 기록 모아보기 및 rclone 로그 확인, sync 시 대상 폴더의 삭제 대상 파일·폴더 미삭제 잔류 원인 확인 및 개선 (출처: 대화 요청, 공통 — `INT-20261225-220515`). 본 명세는 4개 분해 그룹 중 그룹 2/4(`INT-20261225-220516`, `D-02`)를 다룬다.
- **배경 및 문제**: 비교 후 `13분` 정도 지나 다시 비교하라는 안내(`PLAN_STALE`)가 표시될 때 유효 시간 기준이 비교 시작 시점인지 완료 시점인지 화면 문구만으로 파악하기 어렵다. 또한 대용량 파일 동기화 사용자가 유효 시간을 늘리려 해도 기존 설정(`SettingsPage.tsx:87-93`의 `"비교 결과 유효 시간(분)"`, 기존 기본값 `10`분(`600,000 ms`), 범위 `1~1440`)의 존재와 위치를 작업 화면에서 바로 찾기 어렵다.
- **핵심 해결 방향**:
  - 비교 타임스탬프(`createdAt`) 기록 시점은 이미 `lsjson` 목록 수집 및 `diffFileLists` 완료 직후(`compare-service.ts:451`)이므로 코어 타이밍 기록 위치는 변경하지 않는다(`D-03`).
  - 확정 결정(`2026-12-25`)에 따라 신규 기본값을 `30`분으로 상향하고(기존 허용 범위 `1~1440` 유지), 작업 화면·만료 안내·오류·설정 안내 전반에 `'비교 완료 후 N분 유효'` 완료 시각 기준을 명시하며, 시간 만료 안내 배너에 `[설정 열기]` 바로가기를 추가해 설정 모달의 `#settings-safety-compareMaxAgeMinutes` 필드로 즉시 이동·포커스되도록 개선한다.
- **관련 intent**: `INT-20261225-220515`, `INT-20261225-220517`, `INT-20261225-220518`.

## 2. 범위 (In-scope / Out-of-scope)
### In-scope
1. **기본값 상향 및 폴백 일원화**: `createDefaultSettings().safety.compareMaxAgeMinutes` 기본값을 `10`분(`600,000 ms`)에서 `30`분으로 상향하고, 렌더러 하드코딩 폴백 `?? 10` 3곳을 상향된 기본값 기준으로 통일한다.
2. **비교 완료 시점 기준 문구 일관화**: 작업 화면 하단 계획 상태(`planFooterText`), 실행 막대 보조 문구(`runBarText`), 만료 안내 배너·수동 실행 비활성 사유(`compareStaleReason` / `canStartRun`), main `PLAN_STALE` 오류 메시지(`clsCompareService.requirePlan`), 설정 화면 `"비교 결과 유효 시간(분)"` 힌트 문구를 모두 비교 완료 시점 기준(`'비교 완료 후 N분 유효'`)으로 정렬한다.
3. **만료 안내 `[설정 열기]` 바로가기 및 설정 모달 필드 포커스**: 시간 만료 원인일 때만 작업 화면 stale 배너에 `[설정 열기]` 공용 버튼(`ZBCButton`)을 노출하고, 클릭 시 미저장 편집 보호(`guard`)를 거쳐 설정 모달을 열며 `#settings-safety-compareMaxAgeMinutes` 입력란으로 스크롤·포커스한다.
4. **기존 저장값 하위 호환 유지 및 테스트·문서 동기화**: 기존 SQLite `settings` 저장값(`1~1440` 정수) 보존을 보장하고 영향 단위 테스트·E2E 테스트·스펙/변경 이력 문서를 함께 갱신한다.

### Out-of-scope
- **자동 실행(`compareForAuto`) 동작 변경**: 자동 실행(`src/main/services/scheduler.ts:178`, `src/main/services/os-run-queue.ts:332`, `src/main/services/run-service.ts:288-341, 675`, `src/main/services/compare-service.ts:226-253`)은 매 실행 안에서 즉시 새 비교 결과를 생성하며 `requirePlan`과 `compareMaxAgeMinutes`를 참조하지 않으므로 본 변경의 대상이 아니다.
- **비교 타임스탬프(`createdAt`) 생성 시점 변경**: `compare-service.ts:451`의 비교 완료 직후 기록 위치는 변경하지 않는다(`D-03`).
- **유효 시간 무제한(`0`분) 허용 또는 범위(`1~1440`) 변경**: 확정 답변에 따라 `1~1440` 정수 범위를 그대로 유지한다.
- **작업별(per-job) 유효 시간 오버라이드·IPC 계약 신규 채널 추가**: 전역 안전 설정(`settings.safety.compareMaxAgeMinutes`)과 기존 `settings:update` IPC 채널만 사용한다.
- **형제 intent 범위**: 토스트 자동 닫힘(`INT-20261225-220515`), 자동 실행 기록 모아보기·rclone 로그(`INT-20261225-220517`), sync 삭제 잔류 수정(`INT-20261225-220518`).

## 3. 영향 시스템 · 모듈 · 데이터
모든 `경로:라인`은 `zAgent-researcher`가 ±0행으로 실존 확인한 근거다.

| 구분 | 경로 및 라인 | 현재 역할 | 변경 내용 |
| :--- | :--- | :--- | :--- |
| 기본값 SSOT | `src/shared/defaults.ts:17-50` (`35-40`, `39`) | `createDefaultSettings().safety.compareMaxAgeMinutes = 10` | 기본값을 `30`으로 상향(필요 시 `DEFAULT_COMPARE_MAX_AGE_MINUTES = 30` 상수 병행 export) |
| 설정 스키마 | `src/shared/schemas/settings.ts:33` | `compareMaxAgeMinutes: z.number().int().min(1).max(1440)` | 변경 없음(`1~1440` 정수 범위 유지 검증) |
| 설정 폼 검증 | `src/lib/settings-form.ts:32, 48` | `"safety.compareMaxAgeMinutes"` 필드 및 `{ min: 1, max: 1440, int: true }` | 변경 없음(`1~1440` 검증 유지 확인) |
| 설정 저장소(하위 호환) | `src/main/store/settings-store.ts:55-68, 85-103, 106-118`, `src/main/store/json-import.ts:143-152` | 신규 설치 시 `createDefaultSettings()`, 기존 행은 `deepMerge` + `zSettings.safeParse`(`settings_unreadable` 가드) | 로직 무변경(기존 저장값 `10` 보존 및 신규 기본값 `30` 적용 테스트로 검증) |
| 비교 서비스(main) | `src/main/services/compare-service.ts:116-118, 226-253, 299-321 (313-319), 389, 402, 436-449, 451` | `451`행 `createdAt` 완료 직후 기록, `313-319`행 `clsCompareService.requirePlan`에서 `ageMs > settings.safety.compareMaxAgeMinutes * 60_000` 시 `PLAN_STALE` 오류, `116-118`행 `f_SettingsKey`·캐시 유지, `226-253`행 `compareForAuto` | `317`행 `PLAN_STALE` 오류 문구만 비교 완료 시점 기준으로 명확화; `451`행 기록 위치·`requirePlan` 검증 계약·캐시 보존·`compareForAuto` 무변경 |
| 비교 상태 뷰 헬퍼 | `src/lib/compare-view.ts:197-209` (`203`, `204-207`) | `compareStaleReason` — `rev` 변경(`203`행) 및 시간 만료(`204-207`행) 사유 문자열 반환 | 시간 만료 문구를 비교 완료 시점 기준으로 명확화하고, 시간 만료 전용 순수 판별 함수(`isCompareAgeExpired` 등) 추가 |
| 실행 가능 판정 | `src/lib/run-view.ts:68-72` | `canStartRun`이 `compareStaleReason` 결과를 수동 실행 버튼 비활성 사유로 전달 | `compareStaleReason` 호출 연동 유지(변경된 문구 반영 확인) |
| 작업 단계·하단 문구 | `src/lib/job-steps.ts:144-146` (`144-149`), `202-218` | `runBarText`(`144-149`행)와 실제 `<footer>`가 쓰는 `planFooterText`(`202-218`행) | `planFooterText` 입력에 `maxAgeMinutes` 추가해 만료 전 `'비교 완료 후 N분 유효'` 명시; `runBarText` `147-149`행도 비교 완료 시점 문구로 정렬 |
| 실행 흐름 훅 | `src/lib/use-run-flow.ts:64, 84` | `f_CheckNow`(`64`행) 및 `useRunFlow`(`84`행)에서 `?? 10` 폴백 사용 | `?? 10` 2곳을 상향된 기본값(`createDefaultSettings().safety.compareMaxAgeMinutes`, `30`)으로 교체 |
| 작업 화면 UI | `src/pages/JobWorkspace.tsx:55, 57, 93, 138, 152-157, 175, 336, 346-351, 428-432` 및 `src/pages/JobWorkspace.module.css:79-95, 141-153` | `55`행 `DEFAULT_SAFETY`, `57`행 `STALE_TICK_MS = 30_000`, `93`행 `?? 10` 폴백, `175`·`428-432`행 `planFooterText` 렌더, `346-351`행 `data-kind="stale"` 배너 | `93`행 폴백 `DEFAULT_SAFETY.compareMaxAgeMinutes` 교체; `planFooterText`에 `maxAgeMinutes` 전달; 시간 만료 시에만 배너에 `ZBCButton`(`"설정 열기"`) 배치 및 `h_` 핸들러로 `guard` → `openSettings("settings-safety-compareMaxAgeMinutes")` 호출; `.notice` 버튼 정렬 스타일 보완 |
| 공용 버튼 재사용 | `src/components/ZBCButton.tsx:13-70` | `ZBCButton` 공용 컴포넌트(`docs/code-asset-index/COMPONENTS.md` 등록 자산) | 신규 컴포넌트 생성 없이 기존 `ZBCButton` `import` 재사용 |
| UI 모달 스토어 | `src/stores/ui-store.ts:30-46, 64` | `settingsOpen`, `openSettings()`, `closeSettings()` 관리 | `settingsFocusFieldId: string | null`, `openSettings(focusFieldId?: string)`(`typeof focusFieldId === "string"` 가드), `consumeSettingsFocus()` 추가 및 `closeSettings()` 시 초기화 |
| 상단 바·홈 모달 연결 | `src/pages/TopBar.tsx:34-38, 58-61`, `src/pages/HomePage.tsx:135-138, 177` | `TopBar`에서 `guard(openSettings)` 참조 호출, `HomePage`에서 `SettingsPage` 모달 렌더 | `TopBar.tsx:61`의 기존 `guard(openSettings)` 호출 호환성 유지(수정 불필요 확인) |
| 설정 화면 UI | `src/pages/SettingsPage.tsx:87-93, 219-243` | `#settings-safety-compareMaxAgeMinutes`(`"비교 결과 유효 시간(분)"`) 입력란 렌더 | `hint` 문구에 비교 완료 시점 기준 및 `1~1440`분 명시; 설정 로드 완료 후 `settingsFocusFieldId` 대상 요소로 `scrollIntoView` + `focus()` 및 상태 소비 |
| 테스트·문서 | `tests/unit/compare-service.test.ts:672-685`, `tests/unit/compare-view.test.ts:250-263`, `tests/unit/job-steps.test.ts:132, 216-242, 398-424`, `tests/unit/run-view.test.ts:146, 192`, `tests/unit/settings-form.test.ts:20-23, 30, 38`, `tests/unit/stores.test.ts:62-65, 588-591`, `tests/unit/renderer/ui-store.test.ts:40-84`, `tests/e2e/app-harness.ts:152-158`, `docs/specs/MVP_SPEC.md:665, 867, 1092, 1304, 1792` | 단위·E2E 테스트 및 설계 문서 | `compare-service.test.ts:682`(`T0 + 11 * 60_000`) 등 기본값 `10` 전제 테스트·문구 어서션·하위 호환·포커스·E2E 테스트 및 `MVP_SPEC.md`·`CHANGELOG.md`·`docs/works/` 동기화 |

## 4. 기능 요구사항 (FR-n)
- **FR-1 (기본값 `30`분 상향 및 렌더러 폴백 `?? 10` 일원화)**
  - `src/shared/defaults.ts:39`의 `createDefaultSettings().safety.compareMaxAgeMinutes` 기본값을 기존 `10`분(`600,000 ms`)에서 `30`분(`1,800,000 ms`)으로 상향한다.
  - 렌더러 하드코딩 폴백 `?? 10` 3곳(`src/pages/JobWorkspace.tsx:93`, `src/lib/use-run-flow.ts:64`, `src/lib/use-run-flow.ts:84`)을 모두 `createDefaultSettings().safety.compareMaxAgeMinutes`(또는 `DEFAULT_SAFETY.compareMaxAgeMinutes` / 공통 상수, 값 `30`)로 교체한다.
  - 허용 범위 `1~1440` 정수 제약(`src/shared/schemas/settings.ts:33`, `src/lib/settings-form.ts:32, 48`)은 유지하며 `0`·무제한은 허용하지 않는다.
- **FR-2 (비교 완료 시점 기준 문구 일관화)**
  - `src/main/services/compare-service.ts:451`의 비교 완료 직후 `createdAt` 기록 위치는 유지한다(`D-03`).
  - 작업 화면 하단 `<footer>` (`src/pages/JobWorkspace.tsx:175, 428-432`)가 표시하는 `planFooterText`(`src/lib/job-steps.ts:202-218`)에 `maxAgeMinutes`를 전달해, 비교가 유효한 상태일 때 `'비교 완료 후 N분 유효'` 기준이 사용자에게 직접 보이도록 한다(예: `비교 완료 후 30분 유효`).
  - `runBarText`(`src/lib/job-steps.ts:144-149`), `compareStaleReason`(`src/lib/compare-view.ts:197-209`), `canStartRun`(`src/lib/run-view.ts:68-72`, `#job-sync` 버튼 `title` 연동 `src/pages/JobWorkspace.tsx:138, 152-157, 336`), `clsCompareService.requirePlan`의 `PLAN_STALE` 오류 메시지(`src/main/services/compare-service.ts:313-319`)의 시간 만료 안내 문구가 모두 **비교 완료 시점** 기준임을 명시하도록 정렬한다.
  - 설정 모달 `SettingsPage.tsx:87-93`의 `"비교 결과 유효 시간(분)"`(`#settings-safety-compareMaxAgeMinutes`) `hint`에 비교 완료 후 경과 시간 기준(비교에 걸린 시간은 제외)과 허용 범위 `1~1440`분을 명시한다.
- **FR-3 (시간 만료 원인과 작업 설정 변경 원인 분리 판별)**
  - `src/lib/compare-view.ts:197-209`에 시간 만료 여부만 판별하는 순수 함수(`isCompareAgeExpired`)를 제공한다.
  - `job.rev !== result.jobRev`인 경우(작업 설정 변경으로 무효화)는 `false`를 반환하고, `job.rev === result.jobRev`이면서 `nowMs - createdAtMs > maxAgeMinutes * 60_000`일 때만 `true`를 반환한다(경계 조건 `>`는 `clsCompareService.requirePlan`의 `ageMs > settings.safety.compareMaxAgeMinutes * 60_000`과 100% 동일).
- **FR-4 (만료 안내 `[설정 열기]` 바로가기 및 `#settings-safety-compareMaxAgeMinutes` 포커스 이동)**
  - `src/pages/JobWorkspace.tsx:346-351`의 만료 안내 배너(`data-kind="stale"`)는 `stale` 사유가 존재하고 `isCompareAgeExpired(...) === true`일 때만 기존 공용 `ZBCButton`(`src/components/ZBCButton.tsx:13-70`, `small`, `variant="ghost"` 또는 `"secondary"`)으로 `[설정 열기]`(정확한 버튼 텍스트: `"설정 열기"`)를 함께 렌더링한다. 작업 설정 변경(`rev` 불일치)으로 인한 stale 배너에서는 `[설정 열기]`를 노출하지 않는다.
  - `[설정 열기]` 클릭 핸들러(`h_` 접두사)는 `useJobEditorStore.getState().guard(() => openSettings("settings-safety-compareMaxAgeMinutes"))`를 호출해 미저장 작업 변경 보호를 우회하지 않는다.
  - `src/stores/ui-store.ts:30-46, 64`는 `settingsFocusFieldId: string | null` 상태를 보유하며 `openSettings(focusFieldId?: string)`이 문자열 인자를 받은 경우에만 `settingsFocusFieldId`를 설정하고(비문자열·미전달 시 `null`, `TopBar.tsx:61`의 `guard(openSettings)` 호출 완전 호환), `closeSettings()` 또는 포커스 소비 함수 호출 시 `null`로 초기화한다.
  - `src/pages/SettingsPage.tsx:87-93, 219-243`은 설정 로딩이 끝나 입력란이 마운트된 상태에서 `settingsFocusFieldId`에 해당하는 DOM 요소(`#settings-safety-compareMaxAgeMinutes`)가 존재하면 스크롤·포커스를 이동하고 `settingsFocusFieldId`를 `null`로 소비한다.
- **FR-5 (만료 후 유효 시간 상향 시 기존 비교 결과 즉시 재유효화 유지)**
  - 만료 상태에서 사용자가 `[설정 열기]`로 들어가 `compareMaxAgeMinutes`를 경과 시간 이상으로 늘려 저장하면, `STALE_TICK_MS = 30_000`(`src/pages/JobWorkspace.tsx:57`) 다음 틱을 기다리지 않고 설정 스토어 갱신에 즉시 반응해 만료 배너가 해제되고 수동 실행 버튼이 활성화된다.
  - `clsCompareService.requirePlan`(`src/main/services/compare-service.ts:299-321`)이 만료 시 캐시를 삭제하지 않고 `f_SettingsKey`(`116-118`행)에 `compareMaxAgeMinutes`가 포함되지 않는 계약을 유지하므로, 재비교 없이도 실제 실행이 통과한다.
- **FR-6 (기존 저장 설정 하위 호환 보장)**
  - 신규 설치(`settings` 행 없음)는 `createDefaultSettings()`의 `compareMaxAgeMinutes: 30`을 사용한다.
  - 기존 사용자 SQLite `settings` JSON에 저장된 `compareMaxAgeMinutes`(예: `10` 또는 `1~1440` 임의 정수)는 `src/main/store/settings-store.ts:55-68, 85-103`의 `deepMerge` + `zSettings.safeParse`를 통과해 그대로 보존되며 `settings_unreadable` 초기화가 발생하지 않는다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 (안전 규칙 불변 — `D-01`)**: `AGENTS.md §1` 안전 규칙(`spawn`/`execFile` `shell: false`, `run-service.ts` `spawnTransfer` 단일 전송 진입점, `command-builder.ts` `BLOCKED_FLAGS`, `rclone.conf`·실사용자 경로 비노출, renderer Node API 금지·`contextIsolation`/`sandbox` 유지)과 수동 실행 `requirePlan` 계획 토큰 검증 계약을 훼손하지 않는다.
- **NFR-2 (데이터 하위 호환 및 무결성)**: 기존 `settings` JSON(`1~1440` 정수) 로드 및 레거시 JSON 이관(`src/main/store/json-import.ts:143-152`)에서 `zSettings.safeParse` 실패 및 `settings_unreadable` 오류 코드가 0건이어야 한다.
- **NFR-3 (UI 셀렉터 비충돌·레이아웃·접근성)**:
  - 바로가기 버튼 이름은 정확히 `"설정 열기"`로 지정해 기존 상단 바 `"설정"` 버튼 셀렉터(`tests/e2e/app-harness.ts:152-158`, `getByRole("button", { name: "설정", exact: true })`)와 충돌하지 않아야 한다.
  - 작업 화면 하단 `.footerItem`(`src/pages/JobWorkspace.module.css:141-153`)의 말줄임(`text-overflow: ellipsis`) 및 만료 배너 `.notice`(`79-95`행) 줄바꿈/정렬이 좁은 폭에서도 깨지지 않아야 한다.
  - `#settings-safety-compareMaxAgeMinutes` 자동 포커스 시 키보드 접근성(`focus()`)과 스크롤 가시성을 보장한다.
- **NFR-4 (코드 컨벤션 및 정적 품질)**: `AGENTS.md §4·§10` 규약(`typ`/`itf`/`cls`, `f_`/`h_` 접두사, 공백 4칸·큰따옴표·LF, `@/` import, `no-explicit-any`, 기존 `ZBCButton` 재사용)을 준수하고, `pnpm run check` 및 `pnpm run format:check`를 오류 0건으로 통과한다.
- **NFR-5 (실행 환경 및 검증 호환)**: Windows 데스크톱 Electron + electron-vite + React + TypeScript 환경(WSL/Windows 병행 개발)에서 동작하며, Windows GUI 세션에서 `pnpm run test:e2e`(renderer 콘솔 오류 0건) 및 `pnpm run build:win`이 성공한다.

## 6. 인터페이스 · 데이터 스키마
### 6.1 확정 스키마·IPC 계약 (변경 없음)
- **`zSettings.safety.compareMaxAgeMinutes`** (`src/shared/schemas/settings.ts:33`, 확정):
  - `compareMaxAgeMinutes: z.number().int().min(1).max(1440)` (기존 유지)
- **`SETTINGS_NUMBER_RANGES["safety.compareMaxAgeMinutes"]`** (`src/lib/settings-form.ts:32, 48`, 확정):
  - `{ min: 1, max: 1440, int: true }` (기존 유지)
- **IPC 채널 (`src/shared/ipc-contract.ts`)**: 신규 채널·페이로드 변경 없음(기존 `settings:get` / `settings:update` 그대로 사용).

### 6.2 내부 모듈 시그니처 변경 (확정)
1. **`src/shared/defaults.ts:39`**:
   - `createDefaultSettings().safety.compareMaxAgeMinutes`: `10` → `30` (선택적 상수 `export const DEFAULT_COMPARE_MAX_AGE_MINUTES = 30;` 병행 export로 `defaults.ts`·`use-run-flow.ts` 단일 출처화).
2. **`src/lib/compare-view.ts:197-209`**:
   - 기존 `compareStaleReason(result, job, maxAgeMinutes, nowMs): string | null` 시그니처 유지, 시간 만료 반환 문구를 비교 완료 시점 기준으로 개선(예: ``비교 완료 후 ${maxAgeMinutes}분이 지났습니다. 실행 전 다시 비교하세요.``).
   - 신규 순수 함수 `export function isCompareAgeExpired(result: itfCompareResult | null, job: typJob | null, maxAgeMinutes: number, nowMs: number): boolean` 추가:
     - `!result || !job || job.rev !== result.jobRev` → `false`
     - `createdAtMs`가 유한수(`Number.isFinite`)이고 `nowMs - createdAtMs > maxAgeMinutes * 60_000` → `true`, 그 외 `false`.
3. **`src/lib/job-steps.ts:202-218` (`planFooterText`)**:
   - 입력 인터페이스(`itfPlanFooterInput` 등 기존 파라미터 객체)에 `maxAgeMinutes: number` 필드 추가(기존 호출부 `src/pages/JobWorkspace.tsx:175` 및 `tests/unit/job-steps.test.ts` 동시 갱신).
   - 비교 결과가 있고 `stale === null`일 때 `'비교 완료 후 N분 유효'` 기준을 포함한 간결한 문자열 반환(예: ``비교 완료 ${time} · ${duration} · 완료 후 ${maxAgeMinutes}분 유효`` 또는 ``비교 ${time} · ${duration} · 비교 완료 후 ${maxAgeMinutes}분 유효``).
   - `runBarText`(`src/lib/job-steps.ts:144-149`)의 detail 문자열도 비교 완료 시점 기준으로 정렬(예: ``비교 완료 ${relativeTimeText(compare.createdAt, i.nowMs)}(비교 완료 후 ${i.maxAgeMinutes}분 유효)``).
4. **`src/stores/ui-store.ts:30-46, 64`**:
   - 상태 추가: `settingsFocusFieldId: string | null` (초기값 `null`).
   - 액션 시그니처 확장:
     - `openSettings: (focusFieldId?: string) => void` — `set({ settingsOpen: true, settingsFocusFieldId: typeof focusFieldId === "string" ? focusFieldId : null })`
     - `closeSettings: () => void` — `set({ settingsOpen: false, settingsFocusFieldId: null })`
     - `consumeSettingsFocus: () => void` — `set({ settingsFocusFieldId: null })`
5. **표기·용어 기준 (확정)**:
   - 작업 화면 하단·설정 안내 기준 표기: `'비교 완료 후 N분 유효'`
   - 만료 배너 바로가기 버튼 표기: `"설정 열기"` (`[설정 열기]`)
   - 설정 입력란 라벨·ID 유지: `"비교 결과 유효 시간(분)"`, `#settings-safety-compareMaxAgeMinutes`
   - 기각 접근(사용 금지): `'제한 없음(0)'` 허용, `createdAt` 생성 시점 변경, 기본값 `10`분 동결, 설정 모달 내 임의 텍스트 매칭으로 포커스 탐색.

## 7. 예외 · 엣지 케이스
1. **작업 설정 변경(`job.rev !== result.jobRev`)으로 인한 stale 상태**:
   - 시간 만료가 아닌 설정 변경으로 무효화된 경우 `isCompareAgeExpired`는 `false`를 반환하며, 배너에는 기존 설정 변경 안내 문구만 표시하고 `[설정 열기]` 버튼은 표시하지 않는다.
2. **정확히 경계 시각(`ageMs === maxAgeMinutes * 60_000`)**:
   - `clsCompareService.requirePlan`(`src/main/services/compare-service.ts:313-319`)의 비교 연산자 `>`와 `compareStaleReason` / `isCompareAgeExpired`의 `>`를 동일하게 유지해, 정확히 `N`분 경과 시점은 아직 유효하며 `N`분을 초과(`>`)한 시점부터 만료로 판정한다.
3. **비교 완료 `createdAt` 문자열 파싱 실패(`NaN`)**:
   - `Date.parse(result.createdAt)`가 `NaN`이면 `compareStaleReason`은 시간 만료로 오판하지 않고 `isCompareAgeExpired`는 `false`를 반환한다(기존 `Number.isFinite(at)` 방어 유지).
4. **미저장 작업 편집(dirty) 상태에서 `[설정 열기]` 클릭**:
   - `JobWorkspace`의 `h_` 핸들러가 `useJobEditorStore.getState().guard(...)`를 경유하므로, 미저장 변경이 있으면 확인 절차를 거친 뒤에만 설정 모달을 연다(취소 시 모달 미오픈 및 `settingsFocusFieldId` 미설정).
5. **상단 바 `"설정"` 버튼으로 일반 진입(`TopBar.tsx:61`)**:
   - `guard(openSettings)`가 인자 없이(또는 비문자열 값으로) `openSettings`를 호출해도 `typeof focusFieldId === "string"` 가드로 `settingsFocusFieldId`는 `null`이 되어 특정 필드로 강제 포커스 이동하지 않는다.
6. **설정 모달 비동기 로딩 지연 또는 중복 열기/닫기**:
   - `SettingsPage`가 `settings` 데이터를 비동기 로드하는 동안에는 `#settings-safety-compareMaxAgeMinutes` DOM이 아직 없을 수 있으므로, `draft` / `settings`가 준비된 시점의 `useEffect`에서 요소 존재를 확인한 뒤 `scrollIntoView`·`focus()`를 수행하고 `consumeSettingsFocus()`를 호출한다. 모달을 바로 닫으면 `closeSettings()`가 잔여 `settingsFocusFieldId`를 `null`로 정리해 다음 일반 진입 시 의도치 않은 포커스 이동을 막는다.
7. **기존 사용자 SQLite `settings` JSON(`compareMaxAgeMinutes: 10`) 및 손상 JSON**:
   - 기존 저장값 `10`은 `deepMerge` 결과에서 기본값 `30`보다 우선해 `10`으로 유지된다. 반대로 `settings` JSON에 `compareMaxAgeMinutes` 키가 빠진 부분 JSON은 `deepMerge`로 기본값 `30`이 채워져 `zSettings.safeParse`를 통과한다.
8. **만료 후 유효 시간 상향 저장 시 즉시 반영 vs `STALE_TICK_MS = 30_000` 주기**:
   - `JobWorkspace`와 `useRunFlow`가 `useSettingsStore`에서 `compareMaxAgeMinutes`를 구독하므로 설정 저장 직후 즉시 리렌더링되어 만료 배너가 해제된다. 반대로 유효 시간을 기존 경과 시간보다 짧게 줄여 저장하면 즉시 만료 배너와 `[설정 열기]`가 표시된다.
9. **자동 실행(`compareForAuto`) 비간섭**:
   - `compareMaxAgeMinutes`를 `1`분으로 줄이거나 `1440`분으로 늘려도 `compareForAuto` 경로는 `requirePlan`을 거치지 않으므로 자동 실행 결과에 영향이 없다.

## 8. 수용 기준 (AC-n)
- **AC-1 (신규 기본값 `30`분 및 폴백 `?? 10` 제거)**: `createDefaultSettings().safety.compareMaxAgeMinutes`가 `30`이며, 코드베이스 내 `src/pages/JobWorkspace.tsx:93`·`src/lib/use-run-flow.ts:64, 84`에 잔여 하드코딩 `?? 10` 폴백이 0건이다. 허용 범위는 여전히 `1~1440` 정수이며 `0`·`1441`은 `zSettings.safeParse`와 `validateSettingsDraft`에서 거부된다.
- **AC-2 (기존 저장값 하위 호환 및 `settings_unreadable` 0건)**: SQLite `settings` 테이블에 `compareMaxAgeMinutes: 10`이 저장된 기존 프로필을 로드하면 값이 `10`으로 유지되며 `settings_unreadable` 오류가 발생하지 않는다. 반면 `settings` 행이 없는 신규 프로필은 `30`으로 초기화된다.
- **AC-3 (비교 완료 시점 기준 문구 일관화)**:
  - 작업 화면 하단(`planFooterText` 렌더 결과)에 유효한 비교 결과가 있을 때 `'비교 완료 후 N분 유효'`(예: `비교 완료 후 30분 유효`) 기준이 표시된다.
  - `runBarText`, `compareStaleReason`, `clsCompareService.requirePlan`(`PLAN_STALE`), `SettingsPage.tsx:87-93` `hint` 모두 비교 완료 시점 기준 문구를 사용한다.
  - `compare-service.ts:451`의 `createdAt` 완료 직후 기록 동작과 `requirePlan` 계획 토큰 검증 계약은 변경되지 않는다.
- **AC-4 (만료 배너 `[설정 열기]` 조건부 노출 및 셀렉터 비충돌)**:
  - 비교 완료 후 `compareMaxAgeMinutes`를 초과해 만료된 경우 `data-kind="stale"` 배너에 `"설정 열기"` 버튼이 표시된다.
  - 작업 설정 변경(`job.rev !== result.jobRev`)으로 인해 stale 배너가 뜬 경우에는 `"설정 열기"` 버튼이 표시되지 않는다.
  - 상단 바의 기존 `"설정"` 버튼(`getByRole("button", { name: "설정", exact: true })`) 조회가 기존과 동일하게 단일 요소로 매칭된다.
- **AC-5 (`[설정 열기]` 클릭 시 `#settings-safety-compareMaxAgeMinutes` 이동·포커스 및 일반 열기 호환)**:
  - 만료 배너의 `"설정 열기"` 클릭 시(dirty 상태면 `guard` 확인 통과 후) 설정 모달이 열리고 `#settings-safety-compareMaxAgeMinutes` 입력란에 포커스가 이동한다.
  - 모달을 닫은 뒤 상단 바 `"설정"` 버튼으로 다시 열면 `#settings-safety-compareMaxAgeMinutes`에 잔여 포커스가 남지 않는다.
- **AC-6 (유효 시간 상향 후 재비교 없이 즉시 재유효화)**:
  - 비교 결과가 시간 만료(`PLAN_STALE` 상태)된 뒤 설정에서 `compareMaxAgeMinutes`를 경과 시간보다 크게 저장하면, `30`초 타이머(`STALE_TICK_MS = 30_000`) 대기 없이 만료 배너가 즉시 사라지고 수동 실행 버튼이 다시 활성화되며 main `requirePlan` 검증을 통과한다.
- **AC-7 (전체 품질 게이트 및 테스트·문서 동기화)**:
  - `tests/unit/compare-service.test.ts:672-685` 등 영향 단위 테스트가 신규 기본값 `30`분 및 신규 문구·포커스·하위 호환 케이스로 갱신되어 `pnpm run check`와 `pnpm run format:check`가 오류 0건으로 통과한다.
  - Windows GUI 환경에서 `pnpm run test:e2e`(콘솔 오류 0건) 및 `pnpm run build:win`이 통과한다.

## 9. 가정과 리스크
### 가정
- **A-1**: `createDefaultSettings().safety.compareMaxAgeMinutes`를 `30`으로 상향해도 기존 사용자의 SQLite `settings` 행은 `deepMerge(createDefaultSettings(), parsed)` 특성상 기존 저장값(`10` 등)을 유지하므로, 기존 사용자의 설정이 강제 덮어쓰기되지 않는다(신규 사용자 및 키 미존재 부분 설정만 `30`분 적용).
- **A-2**: `SettingsPage`는 `ZBCModal` 내부에서 렌더링되며(`src/pages/HomePage.tsx:135-138, 177`), `ZBCModal`의 초기 포커스 처리와 `SettingsPage`의 `#settings-safety-compareMaxAgeMinutes` 포커스 효과가 경쟁할 수 있으므로 `draft` 로드 이후 마이크로태스크/`requestAnimationFrame` 또는 효과 순서로 `#settings-safety-compareMaxAgeMinutes` 포커스가 최종 유지되도록 구현한다.
- **A-3**: 작업 화면 하단 `<footer>`의 `.footerItem`(`src/pages/JobWorkspace.module.css:141-153`)은 `text-overflow: ellipsis`가 적용될 수 있으므로, `'비교 완료 후 N분 유효'` 문구를 불필요하게 길게 쓰지 않고 핵심 정보(시각·소요·유효 시간)가 가독성 있게 보이도록 유지한다.

### 리스크 및 대응
- **R-1 (기본값 `10`분 암묵 전제 테스트 실패)**: `tests/unit/compare-service.test.ts:682`가 `T0 + 11 * 60_000`으로 `PLAN_STALE`을 기대하므로 기본값을 `30`으로 올리면 즉시 실패한다 → **대응**: 테스트의 경과 시간을 기본값 `30`분 초과(예: `T0 + 31 * 60_000`)로 갱신하고, 명시적 `compareMaxAgeMinutes` 설정 경계(`===` 유효 / `>` 만료) 케이스를 함께 검증한다.
- **R-2 (`TopBar.tsx:61` `guard(openSettings)` 참조 호출 호환성 깨짐)**: `openSettings`에 선택 인자를 추가할 때 인자 타입 가드 없이 그대로 저장하면 예기치 않은 값이 `settingsFocusFieldId`에 들어갈 수 있다 → **대응**: `typeof focusFieldId === "string" ? focusFieldId : null` 가드를 강제하고 `ui-store.test.ts` 단위 테스트로 검증한다.
- **R-3 (E2E `"설정"` 버튼 셀렉터 충돌)**: 바로가기 버튼 텍스트를 `"설정"`으로 두면 `tests/e2e/app-harness.ts:152-158`의 `getByRole("button", { name: "설정", exact: true })` 또는 부분 일치 셀렉터와 충돌할 수 있다 → **대응**: 버튼 라벨을 확정 문구인 `"설정 열기"`로 고정하고 E2E로 검증한다.
- **R-4 (`D-01`·`D-02`·`D-03` 결정 준수)**:
  - `D-01`: `AGENTS.md §1` 안전 규칙 불변 유지(폐기 대안: 안전 게이트 우회 직접 실행).
  - `D-02`: 그룹 2/4 독립 분리 유지(폐기 대안: 타 기능과 단일 intent 병합).
  - `D-03`: `compare-service.ts:451` `createdAt` 완료 직후 기록 위치 유지(폐기 대안: 비교 타임스탬프 생성 시점 재설계).

### 인계 충실성 대조표 (11범주 × intent / spec / plan)
| 범주 | intent.md 기록 위치 | spec.md 반영 | plan.md 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `## 배경 · 결정 · 참조` `- 원 요구:` (공통 — `INT-20261225-220515`) | §1 (원 요구·출처·관련 intent 원문 보존) | §2 (Step 목표·범위 근거) | 통과 |
| ② 문제·영향 | `## 문제` (`13분`, `PLAN_STALE`, `SettingsPage.tsx:87-93`, `10`분, `1~1440`) | §1·§2 (문제 요약 및 In-scope 매핑) | §5 (사용자 체감 및 테스트·UI 파급) | 통과 |
| ③ 제안 결과 | `## 제안 결과` (비교 완료 시점 명시, 기본값 상향, `[설정 열기]`) | §4 (`FR-1`~`FR-6`)·§8 (`AC-1`~`AC-7`) | §3 (Intent 태스크 `T-01`↔Step 1~7 매핑) | 통과 |
| ④ 영향 시스템·`경로:라인` | `## 영향 사용자 및 시스템` + `- 참조:` 7줄 (`경로:라인` 11건) | §3 (실존 ±0행 테이블 100% 반영) | §2 (Step별 수정 파일·라인 매핑) | 통과 |
| ⑤ 제약·금지·불변 계약 | `## 제약` (SQLite `settings` `1~1440` 호환, `zSettings.safeParse`, `settings_unreadable` 0건, `requirePlan` 계약) | §5 (`NFR-1`, `NFR-2`)·§7 (예외 #7) | §5 (하위 호환·안전 계약 리스크 가드) | 통과 |
| ⑥ 결정 `D-n`·근거·폐기 대안 | `- D-01:`, `- D-02:`, `- D-03:` | §9 (`R-4`에 `D-01`·`D-02`·`D-03` 근거·폐기 대안 보존) | §5 (결정 제약·비변경 경계 명시) | 통과 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` (자동 실행 `compareForAuto` 비영향) | §2 (Out-of-scope)·§7 (예외 #9) | §5 (자동 실행 회귀 무영향 확인 항목) | 통과 |
| ⑧ 용어·표기·선호·기각 접근 | `- D-01~03` 폐기 대안 + `## 미해결 질문` 확정 답변(`30`분, `'비교 완료 후 N분 유효'`, `[설정 열기]`, `1~1440` 유지) | §6 (`6.2` 표기 기준·기각 접근)·§7 (예외 #1~#5) | §5 (셀렉터·포커스·문구 충돌 가드) | 통과 |
| ⑨ 환경·재현 | `- 환경·재현:` (Windows Electron + electron-vite + React + TS, WSL/Windows, `pnpm run check`, `pnpm run format:check`) | §5 (`NFR-4`, `NFR-5`)·§9 (검증 환경 전제) | §2 (Step별 검증)·§4 (`pnpm run check`, `pnpm run format:check`, `pnpm run test:e2e`, `pnpm run build:win`) | 통과 |
| ⑩ 미확정·가정 | `## 미해결 질문` (확정 답변 `[x]` 1건, 미확인 0건)·`## 제약` | §9 (`A-1`~`A-3`, `R-1`~`R-4`)·§10 (확정 이력 `[x]` 보존, 미확인 0건) | §5 (가정 위반·경쟁 조건 대응) | 통과 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:` (`## 미해결 질문` 확정 후 `z_skill_intent_to_specplan` 실행) | §1·§9 (아래 새 세션 모의 독해 판정) | §3·§6 (Mermaid 실행 흐름 및 구현 진입 게이트) | 통과 |

- **새 세션 모의 독해 판정**: `spec.md`와 `plan.md`만으로 기본값 `30`분 상향·폴백 `?? 10` 3곳 제거·완료 시점 문구 정렬·시간 만료 전용 `[설정 열기]` 바로가기·`#settings-safety-compareMaxAgeMinutes` 포커스·영향 테스트(`compare-service.test.ts:682` 포함) 및 검증 명령까지 추가 질문 없이 즉시 구현·검증 가능(통과).

## 10. 미해결 질문 (Open questions)
- [x] 비교 결과 유효 시간 개선 범위를 어디까지 적용할까요? (권장: 기본값 30분 상향 + '비교 완료 후 N분 유효' 완료 시각 기준 명시 및 만료 안내에서 [설정 열기] 바로가기 추가(1~1440분 유지) vs '제한 없음(0)' 허용 포함 vs 기본값 10분 유지·문구만 보강) → 답변: 기본값을 30분으로 상향 + '비교 완료 후 N분 유효' 명시 및 만료 안내에 [설정 열기] 바로가기 추가(1~1440분 유지) (2026-12-25)

(현재 미확인 질문 없음 — 0건)
