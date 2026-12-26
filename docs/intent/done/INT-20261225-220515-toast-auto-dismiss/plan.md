# Plan: 토스트 알림 자동 닫힘 지원
- Intent: [INT-20261225-220515](intent.md) | Tier: 2 | 작성일: 2026-12-25
- Intent updated_at: 2026-12-25T22:12:08+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **등급**: **Tier 2 (Standard)**
- **근거**:
  - 변경 범위가 렌더러 토스트 상태·컨트롤러(`src/stores/toast-store.ts`), 공용 토스트 컴포넌트(`src/components/ZBCToast.tsx`), 단위 테스트(`tests/unit/renderer/toast-store.test.ts`), E2E 하네스·스펙(`tests/e2e/app-harness.ts`, `tests/e2e/smoke.spec.ts`)으로 국소화되어 있으며, Main 프로세스·IPC 계약(`src/shared/ipc-contract.ts`)·SQLite 스키마·rclone 명령 빌더·기존 18개 `push(level, message)` 호출처에는 영향이 없다.
  - 단순 정적 값 변경을 넘어 타이머 수명주기(호버/포커스 일시정지·남은 시간 재개·`MAX_TOASTS = 5` 퇴거·언마운트 해제)와 E2E 클릭 경합 방어가 포함되므로 Tier 1이 아닌 Tier 2로 산정하며, 화면 동작 변경이 수반되므로 프로젝트 완료 기준(`AGENTS.md §6`)에 따라 단위 테스트와 함께 `pnpm run test:e2e`·`pnpm run build:win`까지 검증한다.

## 2. 실행 순서 (Steps)

### Step 1 — 심각도별 지연 시간 정책 · 순수 타이머 컨트롤러 및 단위 테스트 구현 (`FR-1`, `FR-2`, `FR-5`, `AC-1`, `AC-2`, `AC-3`)
- **대상 파일**: `src/stores/toast-store.ts` (`src/stores/toast-store.ts:10-33`), `tests/unit/renderer/toast-store.test.ts` (신규)
- **작업**:
  1. 원 요구의 토스트 알림 자동 닫힘 미동작을 해결하기 위해 `src/stores/toast-store.ts`에 `TOAST_AUTO_DISMISS_MS`(`info`: `4_000`, `success`: `4_000`, `warning`: `8_000`, `error`: `null`), `getToastAutoDismissMs(level)`, `createToastTimerController({ onExpire, now })`를 구현한다(`ReturnType<typeof setTimeout>` 사용, `tsconfig.web.json:9` 호환).
  2. 기존 `useToastStore`(`MAX_TOASTS = 5`, `push(level, message)`, `dismiss(id)`)는 순수 상태 갱신을 유지해 기존 18개 호출처와 4개 렌더러 스토어 단위 테스트(`compare-store.test.ts:47`, `history-store.test.ts:48`, `run-store.test.ts:103,332`, `scheduler-store.test.ts:21`)에 백그라운드 타이머 부작용이 없도록 보장한다.
  3. `tests/unit/renderer/toast-store.test.ts`에서 `vi.useFakeTimers()`(`vitest.config.mts:15-18`)로 ① `info`·`success` 4,000ms 자동 만료 ② `warning` 8,000ms 자동 만료 ③ `error` 미만료(수동 `dismiss`만 동작) ④ `pause`/`resume` 시 경과 시간 차감 후 남은 시간 만료 ⑤ 신규 토스트 추가 시 기존 타이머 보존·수동 `dismiss`·`MAX_TOASTS = 5` 초과 퇴거·`dispose()` 시 `clearTimeout` 정리를 검증한다.
- **검증**: `pnpm run check` (typecheck + oxlint + eslint + vitest 단위 테스트 전체 통과).
- **롤백**: `git checkout -- src/stores/toast-store.ts` 및 `rm -f tests/unit/renderer/toast-store.test.ts`.

### Step 2 — `ZBCToast` 타이머 생명주기 · 호버/포커스 일시정지 연동 (`FR-3`, `AC-2`, `AC-3`)
- **대상 파일**: `src/components/ZBCToast.tsx` (`src/components/ZBCToast.tsx:36-96`)
- **작업**:
  1. `ZBCToast` 내부에서 `createToastTimerController` 인스턴스를 생성해 `toasts` 변경 시 `sync(toasts)`를 호출하고, 만료 콜백이 최신 `onDismiss`를 호출하도록 연결하며 언마운트 클린업에서 `dispose()`를 호출한다(`StrictMode` 이중 실행 안전성 확보).
  2. 각 `.zbcToastItem`에 포인터 호버(`h_MouseEnter`/`h_MouseLeave`) 및 키보드 포커스(`h_Focus`/`h_Blur` — 같은 항목 내부 포커스 이동은 유지) 핸들러를 연결해 `pause(t.id)` / `resume(t.id)`를 구동한다(`AGENTS.md §4.2` `h_`·`f_` 접두사 규약 준수).
  3. 기존 `<output ref={ref} popover="manual" className="zbc zbcToast" aria-live="polite">` (`src/components/ZBCToast.tsx:79`), `<dialog>` `toggle` 캡처 이벤트 Top-layer 재승격(`src/components/ZBCToast.tsx:44-72`), `LEVEL_LABEL`(`src/components/ZBCToast.tsx:25-30`), 수동 닫기 `×` 버튼(`src/components/ZBCToast.tsx:84-91`) 및 `src/components/ZBCToast.css:7-58` 스타일을 그대로 유지한다.
- **검증**: `pnpm run check`, `pnpm run format:check` 통과.
- **롤백**: `git checkout -- src/components/ZBCToast.tsx`.

### Step 3 — E2E `dismissToasts` 경합 방어 및 자동 닫힘 E2E 검증 (`FR-4`, `FR-5`, `AC-4`)
- **대상 파일**: `tests/e2e/app-harness.ts` (`tests/e2e/app-harness.ts:171-175`), `tests/e2e/smoke.spec.ts` (`tests/e2e/smoke.spec.ts:180`)
- **작업**:
  1. `tests/e2e/app-harness.ts:171-175`의 `dismissToasts(page)`에서 `dialog[open]` 가드를 유지한 채, 닫기 단추 클릭 도중 자동 닫힘 타이머로 요소가 DOM에서 사라지더라도 `120_000`ms 타임아웃(`playwright.config.ts:17`)에 걸리지 않도록 짧은 클릭 타임아웃(`{ timeout: 1_000 }`)·분리 예외 무시·반복 상한 가드를 적용한다.
  2. `tests/e2e/smoke.spec.ts`에서 작업 저장 후 표시된 완료 토스트(`"작업을 저장했습니다."`, `success` 4초)가 수동 클릭 없이 자동 소멸하고 renderer 콘솔 오류가 0건임을 확인한다.
- **검증**: `pnpm run check`, `pnpm run format:check`, Windows PowerShell 세션에서 `pnpm run test:e2e` 통과(콘솔 오류 0건).
- **롤백**: `git checkout -- tests/e2e/app-harness.ts tests/e2e/smoke.spec.ts`.

### Step 4 — 패키징 확인 및 변경 이력 · 워크로그 마무리 (`AC-5`)
- **대상 파일**: `docs/CHANGELOG.md`, `docs/works/WORKS.md`, `docs/works/WORKS_HISTORY.md`
- **작업**:
  1. Windows PowerShell 세션에서 `pnpm run build:win`을 실행해 NSIS x64 설치본 빌드가 정상 성공하는지 확인한다(`AGENTS.md §6` 화면 변경 완료 기준).
  2. 사용자에게 보이는 변경 사항을 `docs/CHANGELOG.md`에 한 줄 추가하고, `docs/works/WORKS.md` 및 `docs/works/WORKS_HISTORY.md`(`관련 Intent: INT-20261225-220515`)에 작업 내역을 기록한다.
- **검증**: `pnpm run check`, `pnpm run format:check`, `pnpm run test:e2e`, `pnpm run build:win` 모두 Exit 0.
- **롤백**: `git checkout -- docs/CHANGELOG.md docs/works/WORKS.md docs/works/WORKS_HISTORY.md`.

## 3. Intent 태스크 매핑
`intent.md`에는 현재 미분해 자리표시자 `- [ ] T-01 [P2] (착수 시 분해 예정)` 1건만 기록되어 있다. 구현 착수(`planned` → `active`) 시 아래 매핑으로 태스크를 분해한다.

| 계획 Step | 착수 시 분해 예정 Task | 대응 FR / AC |
| :--- | :--- | :--- |
| Step 1 | T-01 [P2] `toast-store.ts` 심각도별 자동 닫힘 정책·순수 타이머 컨트롤러 및 `toast-store.test.ts` 단위 테스트 구현 | FR-1, FR-2, FR-5 / AC-1, AC-2, AC-3 |
| Step 2 | T-02 [P2] `ZBCToast.tsx` 타이머 생명주기·호버/포커스 일시정지 연동 및 `popover="manual"`·접근성 유지 (depends: T-01) | FR-3 / AC-2, AC-3 |
| Step 3 | T-03 [P2] `app-harness.ts` `dismissToasts` 자동 닫힘 경합 방어 및 Electron E2E 자동 소멸 검증 (depends: T-02) | FR-4, FR-5 / AC-4 |
| Step 4 | T-04 [P2] 전체 검증(`check`·`format:check`·`test:e2e`·`build:win`) 및 `CHANGELOG`·`docs/works/` 기록 (depends: T-03) | NFR-1~NFR-5 / AC-5 |

## 4. 검증 계획 (DoD)
- 게이트: 조건부-실행 / 근거: Tier 2 저위험 조건 ①(다중 디렉터리·변경 파일 4개 이상)·③(docs/intent 연계 FR+AC 합계 3건 초과) 미충족 / 방식: 1-pass
- **필수 검증 항목 (`AGENTS.md §6` + `spec.md §8`)**:
  1. `pnpm run check` 통과 (`tsc -p tsconfig.node.json --noEmit && tsc -p tsconfig.web.json --noEmit`, `oxlint --deny-warnings`, `eslint --max-warnings=0 .`, `vitest run` — 신규 `tests/unit/renderer/toast-store.test.ts` 및 기존 단위 테스트 전수 통과)
  2. `pnpm run format:check` 통과 (`oxfmt --check`)
  3. `pnpm run test:e2e` 통과 (Windows PowerShell GUI 세션, 자동 닫힘 확인 + 기존 E2E 스위트 회귀 0건 + renderer 콘솔 오류 0건)
  4. `pnpm run build:win` 성공 (Windows PowerShell, `dist/` NSIS x64 설치본 빌드 성공)
  5. `docs/CHANGELOG.md` 한 줄 및 `docs/works/WORKS.md`·`docs/works/WORKS_HISTORY.md` 기록 완료
  6. `zAgent-conformance-reviewer` 1-pass 정합성 검증 `PASS` 또는 비차단 근거 1줄이 기재된 `PASS_WITH_NOTES`

## 5. 리스크 · 파급
| 리스크 | 영향 | 완화책 |
| :--- | :--- | :--- |
| `useToastStore.push` 내부에서 곧바로 `setTimeout`을 실행할 경우 기존 스토어 단위 테스트에 미정리 타이머 잔류 | `compare-store.test.ts` 등 4개 기존 단위 테스트의 상태 리셋(`setState(..., true)`) 이후 지연 발화·플레이키 실패 유발 | `push`는 순수 상태 변경만 수행하고, 타이머 구동은 `createToastTimerController` + `<ZBCToast>` 마운트 생명주기로 격리 |
| `tsconfig.web.json`(`"types": []`)에서 `NodeJS.Timeout` 참조 시 웹 타입체크 실패 | `pnpm run check` 단계의 `tsc -p tsconfig.web.json --noEmit` 컴파일 실패 | 타이머 핸들 타입을 표준 `ReturnType<typeof setTimeout>`으로 통일 |
| E2E `dismissToasts(page)` 루프 실행 중 4초 자동 닫힘 발화로 닫기 버튼이 분리됨 | `close.first().click()`이 사라진 요소를 기다리며 120초 타임아웃 실패 | `dismissToasts`에 짧은 클릭 타임아웃(`1_000`ms)·분리 예외 무시 및 루프 상한 가드 적용 |
| `<dialog>` 모달 열림/닫힘 시 토스트 가려짐 또는 호버 중 조기 소멸 | 설정·작업 편집 모달 위 알림 미노출 또는 읽는 도중 알림 소실 | 기존 `popover="manual"` Top-layer 재승격 `useEffect`를 무수정 보존하고 호버·키보드 포커스 시 일시정지/재개 적용 |
| 범위 외 기능(OS 네이티브 `Notification`, CSS 프로그레스바, 형제 intent `INT-20261225-220516`~`220518`) 혼입 또는 `AGENTS.md §1` 안전 규칙 훼손 | 불필요한 변경 확산(Minimal Diff 위반) 및 회귀 위험 증가 | 수정 대상을 `toast-store.ts`·`ZBCToast.tsx`·테스트 파일로 엄격히 한정하고 `ZBCToast.css`·Main·IPC·rclone 안전 게이트(`D-01`, `D-02`)는 무수정 유지 |
| WSL ↔ Windows `node_modules` 바이너리 환경 차이 | `test:e2e`·`build:win` 실행 오류 | `AGENTS.md §2`에 따라 `pnpm install`한 환경에서 명령을 실행하고 GUI·패키징 검증은 Windows PowerShell에서 수행 |

## 6. 실행 흐름
```mermaid
flowchart TD
    G0["Spec/Plan Gate 개방 확인 및 사용자 구현 착수 지시"]
    P1["zAgent-code-planner: Tier 2 상세 시그니처 및 컨트롤러 설계 확정"]
    S1["Step 1: toast-store.ts 심각도별 정책 + 순수 타이머 컨트롤러 + toast-store.test.ts"]
    S2["Step 2: ZBCToast.tsx 마운트 생명주기 + 호버/포커스 일시정지 연동"]
    S3["Step 3: app-harness.ts dismissToasts 경합 방어 + E2E 자동 닫힘 검증"]
    S4["Step 4: check + format:check + test:e2e + build:win + CHANGELOG/works 기록"]
    R1["zAgent-conformance-reviewer: 조건부-실행 1-pass 정합성 검증"]

    G0 --> P1 --> S1 --> S2 --> S3 --> S4 --> R1
```
