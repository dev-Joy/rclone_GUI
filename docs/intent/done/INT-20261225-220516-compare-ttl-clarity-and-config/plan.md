# Plan: 비교 결과 유효 시간 기준 명확화 및 설정 접근성 개선
- Intent: [INT-20261225-220516](intent.md) | Tier: 2 | 작성일: 2026-12-26
- Intent updated_at: 2026-12-25T22:12:56+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **판정 등급**: **Tier 2 (Standard — 국소 다중 모듈 기능 개선)**
- **산정 근거**:
  - `src/shared`·`src/main/services`·`src/lib`·`src/stores`·`src/pages`에 걸친 다중 모듈 수정(소스 파일 9개 내외 + 테스트·문서 파일)이지만, DB 스키마·IPC 채널 계약·`requirePlan` 토큰 검증 코어·`compare-service.ts:451` 타이밍 로직·`AGENTS.md §1` 안전 게이트의 구조 변경은 없다.
  - 기존 공용 컴포넌트(`ZBCButton`, `src/components/ZBCButton.tsx:13-70`)와 기존 설정 필드(`#settings-safety-compareMaxAgeMinutes`, `src/pages/SettingsPage.tsx:87-93`)를 재사용하므로 아키텍처 개편이나 파괴적 변경(Tier 3)에는 해당하지 않는다.
  - `zAgent-code-planner` → `zAgent-code-implementer` → `zAgent-code-tester` → `zAgent-conformance-reviewer`(`§A` 조건부-실행 1-pass) 파이프라인으로 자율 완결한다.

## 2. 실행 순서 (Steps)
각 단계는 원자적으로 수정·검증하며, 실패 시 해당 Step의 파일만 `git checkout -- <경로>`로 롤백할 수 있다.

### Step 1. 기본값 `30`분 상향 및 렌더러 폴백 `?? 10` 3곳 일원화 (`FR-1`, `FR-6`)
- **대상 파일**:
  - `src/shared/defaults.ts:17-50` (`35-40`, `39`행)
  - `src/pages/JobWorkspace.tsx:55, 93`
  - `src/lib/use-run-flow.ts:64, 84`
- **작업 내용**:
  - `src/shared/defaults.ts:39`의 `createDefaultSettings().safety.compareMaxAgeMinutes`를 `10`에서 `30`으로 상향한다(공용 상수 `DEFAULT_COMPARE_MAX_AGE_MINUTES = 30` 병행 export).
  - `src/pages/JobWorkspace.tsx:93`의 `?? 10`을 `DEFAULT_SAFETY.compareMaxAgeMinutes`(`55`행 기존 상수 재사용)로, `src/lib/use-run-flow.ts:64, 84`의 `?? 10` 2곳을 `DEFAULT_COMPARE_MAX_AGE_MINUTES`(또는 `createDefaultSettings().safety.compareMaxAgeMinutes`)로 교체한다.
  - `src/shared/schemas/settings.ts:33` (`compareMaxAgeMinutes: z.number().int().min(1).max(1440)`) 및 `src/lib/settings-form.ts:32, 48` (`1~1440` 정수 범위)은 무변경 유지한다.
- **검증**: `rg -n "\?\?\s*10" src/pages/JobWorkspace.tsx src/lib/use-run-flow.ts` 결과 0건 확인.
- **롤백**: 위 3개 파일 원복.

### Step 2. 시간 만료 판별 분리 및 완료 시점 기준 문구 일관화 (`FR-2`, `FR-3`, `FR-5`)
- **대상 파일**:
  - `src/lib/compare-view.ts:197-209` (`203`, `204-207`행)
  - `src/lib/job-steps.ts:144-146` (`144-149`), `202-218`
  - `src/main/services/compare-service.ts:313-319` (`317`행, `451`행 `createdAt` 및 `116-118`행 캐시·`226-253`행 `compareForAuto` 무변경)
  - `src/lib/run-view.ts:68-72` (연동 확인)
- **작업 내용**:
  - `src/lib/compare-view.ts:197-209`에 시간 만료 전용 순수 함수 `isCompareAgeExpired`를 추가해 `job.rev !== result.jobRev`는 `false`, `age > maxAgeMinutes * 60_000`일 때만 `true`를 반환하게 한다. `compareStaleReason`의 시간 만료 문구(`204-207`행)를 비교 완료 시점 기준으로 명확화한다.
  - `src/lib/job-steps.ts:202-218`의 `planFooterText` 입력에 `maxAgeMinutes: number`를 추가해 만료 전 상태에서 `'비교 완료 후 N분 유효'` 기준을 명시한다. `144-149`행 `runBarText`의 detail 문자열도 비교 완료 시점 기준으로 정렬한다.
  - `src/main/services/compare-service.ts:317`의 `PLAN_STALE` 오류 문구를 비교 완료 시점 기준으로 정렬한다(`requirePlan` 토큰·캐시 유지 계약 불변).
- **검증**: `src/lib/compare-view.ts`, `src/lib/job-steps.ts`, `src/main/services/compare-service.ts` 타입 체크 및 관련 단위 테스트.
- **롤백**: 위 3개 수정 파일 원복.

### Step 3. 설정 모달 필드 포커스 상태 확장 (`FR-4`)
- **대상 파일**:
  - `src/stores/ui-store.ts:30-46, 64`
  - `src/pages/SettingsPage.tsx:87-93, 219-243`
  - `src/pages/TopBar.tsx:34-38, 58-61`, `src/pages/HomePage.tsx:135-138, 177` (호환성 확인, 무변경)
- **작업 내용**:
  - `src/stores/ui-store.ts`에 `settingsFocusFieldId: string | null`, `openSettings(focusFieldId?: string)`(`typeof focusFieldId === "string" ? focusFieldId : null` 가드), `consumeSettingsFocus()`를 추가하고 `closeSettings()` 시 `settingsFocusFieldId: null`로 초기화한다.
  - `src/pages/SettingsPage.tsx:87-93`의 `"비교 결과 유효 시간(분)"`(`#settings-safety-compareMaxAgeMinutes`) `hint` 문구에 비교 완료 시점 기준(비교 소요 시간 제외) 및 `1~1440`분 범위를 명시한다.
  - `src/pages/SettingsPage.tsx:219-243` 로딩 완료(`draft` 준비) 이후 `settingsFocusFieldId`가 있으면 해당 DOM 요소(`#settings-safety-compareMaxAgeMinutes`)를 찾아 `scrollIntoView({ block: "center" })` + `focus()` 수행 후 `consumeSettingsFocus()`를 호출한다(`ZBCModal` 초기 포커스와의 경쟁 방지를 위해 `requestAnimationFrame` 등 안전 타이밍 적용).
- **검증**: `TopBar.tsx:61`의 `guard(openSettings)` 타입·동작 호환 확인 및 `ui-store.test.ts` 단위 테스트.
- **롤백**: `src/stores/ui-store.ts`, `src/pages/SettingsPage.tsx` 원복.

### Step 4. 작업 화면 하단 유효 시간 표시 및 만료 배너 `[설정 열기]` 연결 (`FR-2`, `FR-4`, `FR-5`)
- **대상 파일**:
  - `src/pages/JobWorkspace.tsx:138, 152-157, 175, 336, 346-351, 428-432`
  - `src/pages/JobWorkspace.module.css:79-95, 141-153`
- **작업 내용**:
  - `src/pages/JobWorkspace.tsx:175`의 `planFooterText` 호출에 `maxAgeMinutes`를 전달한다.
  - `isCompareAgeExpired(compareResult, activeJob, maxAgeMinutes, nowMs)`를 계산해 시간 만료 시에만 `346-351`행 `data-kind="stale"` 배너 안에 공용 `ZBCButton`(`src/components/ZBCButton.tsx:13-70`, `small`, `variant="ghost"` 또는 `"secondary"`, 라벨 `"설정 열기"`)을 함께 렌더링한다.
  - `h_` 접두사 핸들러(`h_OpenCompareTtlSettings`)를 작성해 `useJobEditorStore.getState().guard(() => openSettings("settings-safety-compareMaxAgeMinutes"))`를 호출한다.
  - `src/pages/JobWorkspace.module.css:79-95` `.notice`에서 텍스트와 `[설정 열기]` 버튼이 자연스럽게 정렬·줄바꿈되도록 스타일을 보완하고, `141-153`행 `.footerItem` 가독성을 확인한다.
- **검증**: `STALE_TICK_MS = 30_000`(`JobWorkspace.tsx:57`) 대기 없이 설정 변경 즉시 배너 해제 여부 및 dirty 가드 동작 확인.
- **롤백**: `src/pages/JobWorkspace.tsx`, `src/pages/JobWorkspace.module.css` 원복.

### Step 5. 단위 테스트 갱신 및 보강 (`FR-1`~`FR-6`, `AC-1`~`AC-7`)
- **대상 파일**:
  - `tests/unit/compare-service.test.ts:672-685` (`682`행 `T0 + 11 * 60_000` 기본값 `30`분 상향 대응 필수 갱신 + 경계 `===`/`>` + 만료 후 유효 시간 상향 즉시 재유효화 케이스)
  - `tests/unit/compare-view.test.ts:250-263` (`compareStaleReason` 완료 시점 문구 + `isCompareAgeExpired` 시간 만료 vs `rev` 변경 분리 케이스)
  - `tests/unit/job-steps.test.ts:132, 216-242, 398-424` (`planFooterText` `maxAgeMinutes` 전달 및 `'비교 완료 후 N분 유효'` 검증, `runBarText` 완료 시점 문구)
  - `tests/unit/run-view.test.ts:146, 192` (변경된 `compareStaleReason` 연동 확인)
  - `tests/unit/settings-form.test.ts:20-23, 30, 38` (`1~1440` 범위 유지 및 `0`·`1441` 거부 확인)
  - `tests/unit/stores.test.ts:62-65, 588-591` (신규 기본값 `30` + 기존 SQLite 저장값 `10` 보존 및 `settings_unreadable` 미발생 검증)
  - `tests/unit/renderer/ui-store.test.ts:40-84` (`openSettings(fieldId)` / 비문자열 인자 무시 / `consumeSettingsFocus` / `closeSettings` 초기화 검증)
- **검증**: `pnpm run check` 및 `pnpm run format:check` 실행.
- **롤백**: 수정한 테스트 파일 원복.

### Step 6. E2E 검증 및 Windows 빌드 확인 (`AC-4`, `AC-5`, `AC-7`)
- **대상 파일**:
  - `tests/e2e/app-harness.ts:152-158` (기존 `"설정"` `exact: true` 셀렉터 비충돌 확인)
  - `tests/e2e/` 관련 E2E 스펙(필요 시 비교 완료 유효 시간 문구·만료 배너 `[설정 열기]` → `#settings-safety-compareMaxAgeMinutes` 포커스 검증 케이스 보강)
- **검증**: Windows PowerShell 환경에서 `pnpm run test:e2e`(콘솔 오류 0건) 및 `pnpm run build:win` 성공 확인.
- **롤백**: 추가·수정한 E2E 테스트 파일 원복.

### Step 7. 프로젝트 문서 동기화 (`AGENTS.md §6·§7`)
- **대상 파일**:
  - `docs/specs/MVP_SPEC.md:665, 867, 1092, 1304, 1792` (기본값 `10`분 → `30`분 및 비교 완료 시점 기준·`[설정 열기]` 반영)
  - `docs/CHANGELOG.md` (사용자 가시 변경 한 줄 기록)
  - `docs/works/WORKS.md`, `docs/works/WORKS_HISTORY.md` (작업 내역 기록)
- **검증**: 변경 내용과 `spec.md`·구현 일치 여부 확인.
- **롤백**: 위 문서 파일 원복.

## 3. Intent 태스크 매핑
`intent.md` `## 작업 (Tasks)`의 현재 항목은 미분해 상태(`- [ ] T-01 [P2] (착수 시 분해 예정)`)이며, 착수(`planned` → `active`) 시 아래 매핑으로 원자적 태스크 분해를 권장한다.

| Intent 태스크 | Plan Step 매핑 | 대응 FR / AC | 비고 |
| :--- | :--- | :--- | :--- |
| `T-01 [P2]` (착수 시 분해 예정) | Step 1 ~ Step 7 전체 | `FR-1`~`FR-6` / `AC-1`~`AC-7` | 착수 시 `T-01`(기본값·폴백·하위 호환), `T-02`(완료 시점 문구·만료 판별 분리), `T-03`(`ui-store`·`SettingsPage` 포커스·`JobWorkspace` `[설정 열기]`), `T-04`(단위·E2E 테스트 및 문서 동기화)로 4분해 권장 |

## 4. 검증 계획 (DoD)
- **정합성 리뷰 게이트 (`§A`)**:
  - `게이트: 조건부-실행 / 근거: 저위험 조건 ①(변경 파일 3개 초과·다중 모듈)·③(FR+AC 합계 3건 초과) 미충족 / 방식: 1-pass / 미검증: 해당 없음`
- **자동화 정적·단위 검증 (WSL 또는 Windows `pnpm install` 환경)**:
  1. `pnpm run check` — `tsc` typecheck + `oxlint` + `eslint`(`typ`/`itf`/`cls`, `shell: true` 금지) + 전체 단위 테스트 Exit Code 0.
  2. `pnpm run format:check` — `oxfmt` 포맷(공백 4칸, 큰따옴표, LF) 위반 0건.
  3. 핵심 단위 검증 시나리오:
     - `createDefaultSettings().safety.compareMaxAgeMinutes === 30` 및 `?? 10` 잔여 폴백 0건(`AC-1`).
     - SQLite `settings` 기존 저장값 `10` 보존 및 `settings_unreadable` 미발생, 신규 프로필 `30` 적용(`AC-2`).
     - `planFooterText` `'비교 완료 후 N분 유효'` 출력, `runBarText`·`compareStaleReason`·`requirePlan`(`PLAN_STALE`) 문구 정렬(`AC-3`).
     - `isCompareAgeExpired`의 시간 만료(`true`) vs `job.rev` 변경(`false`) vs 경계(`===` `false`, `>` `true`) 검증(`AC-4`).
     - `ui-store` `openSettings("settings-safety-compareMaxAgeMinutes")`·비문자열 인자 가드·`consumeSettingsFocus`·`closeSettings` 초기화(`AC-5`).
     - 만료 후 `compareMaxAgeMinutes` 상향 시 `requirePlan` 재비교 없이 통과(`AC-6`).
- **Windows GUI E2E 및 패키징 검증 (Windows PowerShell — `AGENTS.md §2·§6` UI 변경 완료 기준)**:
  4. `pnpm run test:e2e` — `out/` 빌드 후 Playwright Electron E2E 전체 통과 + 테스트마다 renderer 콘솔 오류 0건 + `"설정"`(`exact: true`) 셀렉터 비충돌 + `[설정 열기]` 클릭 시 `#settings-safety-compareMaxAgeMinutes` 포커스 확인(`AC-4`, `AC-5`, `AC-7`).
  5. `pnpm run build:win` — Windows NSIS x64 설치본 빌드 성공(`AC-7`).
- **정합성 리뷰(`zAgent-conformance-reviewer` 1-pass)**:
  6. `spec.md` `FR-1`~`FR-6`, `AC-1`~`AC-7`, `AGENTS.md §1·§4·§6`(`f_`/`h_` 접두사, `ZBCButton` 재사용, 안전 규칙 불변, 문서 동기화) 대조 `PASS` 또는 비차단 근거 기재 `PASS_WITH_NOTES` 확보.

## 5. 리스크 · 파급
| 리스크 / 파급 항목 | 영향 범위 | 사전 대응 및 검증 방법 |
| :--- | :--- | :--- |
| 기본값 `10` → `30` 상향으로 기존 단위 테스트 실패 | `tests/unit/compare-service.test.ts:682` (`T0 + 11 * 60_000`) | Step 5에서 기본값 `30`분 초과 시각(`T0 + 31 * 60_000` 등)으로 갱신하고 명시 설정 경계 테스트 추가 |
| 기존 사용자 설정값 유실 또는 `settings_unreadable` 초기화 | `src/main/store/settings-store.ts:55-68, 85-103`, `json-import.ts:143-152` | 스키마 `1~1440` 불변 유지 + `stores.test.ts`에서 기존 JSON(`10`) 로드 보존 및 `settings_unreadable` 0건 검증 |
| `TopBar.tsx:61` `guard(openSettings)` 호출 시 비문자열 인자 유입 | `src/stores/ui-store.ts:30-46, 64`, `src/pages/TopBar.tsx:58-61` | `typeof focusFieldId === "string" ? focusFieldId : null` 가드 적용 및 `ui-store.test.ts` 단위 테스트 |
| `ZBCModal` 초기 포커스와 `#settings-safety-compareMaxAgeMinutes` 포커스 경쟁 | `src/pages/SettingsPage.tsx:219-243`, `src/pages/HomePage.tsx:135-138, 177` | `draft` 로드 완료 후 `requestAnimationFrame` 기반 포커스·`scrollIntoView` 적용 후 상태 소비, E2E로 실제 `document.activeElement.id` 확인 |
| E2E `"설정"` 버튼 셀렉터 충돌 | `tests/e2e/app-harness.ts:152-158`, `src/pages/JobWorkspace.tsx:346-351` | 바로가기 버튼 라벨을 `"설정 열기"`로 고정(상단 바 `"설정"` `exact: true`와 분리) |
| 작업 설정 변경(`rev` 불일치) stale 배너에 `[설정 열기]` 오노출 | `src/lib/compare-view.ts:197-209`, `src/pages/JobWorkspace.tsx:346-351` | `isCompareAgeExpired` 순수 함수로 시간 만료만 분리 판별(`rev` 불일치 시 `false`) |
| `compareForAuto` 자동 실행·`AGENTS.md §1` 안전 규칙·`D-01~03` 회귀 | `src/main/services/compare-service.ts:226-253, 451`, `run-service.ts:288-341, 675` | `compareForAuto`·`createdAt` 기록 위치(`451`행)·`requirePlan` 토큰 검증·`spawnTransfer` 경로 무수정 유지 |

## 6. 실행 흐름
```mermaid
flowchart TD
    S0["Gate 확인: spec.md·plan.md 최신성 일치 & 미해결 질문 0건"] --> S1["Step 1: 기본값 30분 상향 & 폴백 ?? 10 3곳 일원화"]
    S1 --> S2["Step 2: isCompareAgeExpired 분리 & 완료 시점 문구 일관화"]
    S2 --> S3["Step 3: ui-store 포커스 상태 & SettingsPage 포커스·hint 보완"]
    S3 --> S4["Step 4: JobWorkspace 하단 유효 시간 & 만료 배너 설정 열기 연결"]
    S4 --> S5["Step 5: 단위 테스트 갱신·보강 & pnpm run check / format:check"]
    S5 --> S6["Step 6: Windows PowerShell pnpm run test:e2e & build:win"]
    S6 --> S7["Step 7: MVP_SPEC.md / CHANGELOG.md / docs/works/ 동기화"]
    S7 --> REV["정합성 리뷰: zAgent-conformance-reviewer 1-pass (조건부-실행)"]
    REV --> DONE["완료 보고 및 사용자 확인 후 done 전이"]
```
