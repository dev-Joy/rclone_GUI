# Spec: 토스트 알림 자동 닫힘 지원
- Intent: [INT-20261225-220515](intent.md) | Status: planned | 작성일: 2026-12-25
- Intent updated_at: 2026-12-25T22:12:08+09:00

## 1. 개요
- **원 요구(출처: 대화 요청)**: 토스트 알림 자동 닫힘 미동작, 비교 후 13분 경과 시 재비교 요구 시점 불명확 및 비교 유효 시간 지정, 상단 다음 자동실행 일정·일시정지 영역의 자동실행 기록 모아보기 및 rclone 로그 확인, sync 시 대상 폴더의 삭제 대상 파일·폴더 미삭제 잔류 원인 확인 및 개선 (본 intent는 4개 분해 그룹 중 그룹 1/4: 토스트 알림 자동 닫힘 지원 — 관련 intent: `INT-20261225-220516`, `INT-20261225-220517`, `INT-20261225-220518`).
- **문제 및 목표**: 현재 토스트 알림(`ZBCToast`)에는 자동 닫힘 타이머가 없어 저장·비교·실행 완료 알림이 표시될 때마다 사용자가 매번 `×` 닫기 버튼을 직접 클릭해 닫아야 한다(`MAX_TOASTS = 5` 초과 전까지 화면 상단 중앙에 계속 유지됨). 심각도별 자동 닫힘 정책(`info`·`success` 4초, `warning` 8초 뒤 자동 닫힘, `error` 수동 닫기 유지)과 포인터 호버·키보드 포커스 시 일시정지, 수동 닫기(`×`) 및 언마운트 시 타이머 정리, E2E 하네스(`dismissToasts`) 레이스 방어를 구현해 반복적인 수동 닫기 부담을 없앤다.
- **인계 지시**: `spec.md`·`plan.md` 확정 및 사용자 구현 지시 수신 후, `src/stores/toast-store.ts` 심각도별 지연 시간 정책·순수 타이머 컨트롤러 → `src/components/ZBCToast.tsx` 마운트 생명주기·호버/포커스 일시정지 연결 → `tests/unit/renderer/toast-store.test.ts` 및 `tests/e2e/app-harness.ts`·`tests/e2e/smoke.spec.ts` 검증 순으로 구현한다.

## 2. 범위 (In-scope / Out-of-scope)
- **In-scope**:
  1. **심각도별 자동 닫힘 정책 및 순수 타이머 컨트롤러 (`src/stores/toast-store.ts`)**:
     - `typToastLevel = "info" | "success" | "warning" | "error"` 별 자동 닫힘 시간 매핑(`info`: `4000`ms(4초), `success`: `4000`ms(4초), `warning`: `8000`ms(8초), `error`: `null`(자동 닫힘 없음, 수동 닫기 유지)).
     - 기존 `useToastStore`(`MAX_TOASTS = 5`, `push(level, message)`, `dismiss(id)`) 호출 계약을 100% 하위 호환으로 유지하면서, 토스트별 남은 시간 계산·일시정지·재개·수동 닫기/퇴거/언마운트 시 `clearTimeout` 해제를 담당하는 DOM 비의존 타이머 컨트롤러 제공.
  2. **`ZBCToast` 타이머 구동 및 호버·포커스 일시정지 (`src/components/ZBCToast.tsx`)**:
     - `<ZBCToast>` 마운트 생명주기에서 `toasts` 목록 변화를 타이머 컨트롤러와 동기화하고 언마운트 시 모든 활성 타이머를 해제.
     - 토스트 항목 포인터 호버(`onMouseEnter`/`onMouseLeave`) 및 키보드 포커스(`onFocus`/`onBlur`) 중 자동 닫힘 카운트다운 일시정지 및 이탈 시 남은 시간으로 재개.
     - 기존 `<dialog>` 모달 위 Top-layer 재승격(`popover="manual"`), `aria-live="polite"` 접근성, 모든 심각도의 수동 닫기(`×`) 버튼 동작 유지.
  3. **E2E 하네스 클릭 레이스 방지 및 테스트 (`tests/unit/renderer/toast-store.test.ts`, `tests/e2e/app-harness.ts`, `tests/e2e/smoke.spec.ts`)**:
     - `dismissToasts(page)` 실행 도중 자동 닫힘 타이머 발화로 버튼이 DOM에서 분리되더라도 타임아웃 블로킹 없이 안전하게 종료되도록 방어.
     - `vi.useFakeTimers()` 기반 단위 테스트와 Electron E2E 자동 닫힘 시나리오 검증.
- **Out-of-scope**:
  1. OS 네이티브 `Notification`(창 비포커스·숨김·헤드리스 시 발송) 동작 변경은 범위 밖이며 앱 내 `ZBCToast`에 한정한다.
  2. `src/components/ZBCToast.css`의 시각 디자인 변경(색상 변경, 카운트다운 프로그레스바 추가 등) — 최소 변경 원칙(Minimal Diff)에 따라 기존 스타일을 그대로 보존한다.
  3. 기존 `useToastStore.getState().push` / `useToastStore((s) => s.push)`를 호출하는 앱 내 18개 호출처 시그니처 수정 및 형제 intent(`INT-20261225-220516`, `INT-20261225-220517`, `INT-20261225-220518`) 범위 기능.
- **전제**:
  - `HomePage.tsx:179`의 `<ZBCToast toasts={toasts} onDismiss={dismissToast} />`가 앱 내 유일한 `ZBCToast` 마운트 지점이다.
  - 기존 렌더러 스토어 단위 테스트(`compare-store.test.ts`, `history-store.test.ts`, `run-store.test.ts`, `scheduler-store.test.ts`)는 `<ZBCToast>`를 마운트하지 않고 `useToastStore`만 직접 사용하므로, `push` 내부에서 즉시 백그라운드 `setTimeout`을 걸지 않고 컨트롤러/컴포넌트 생명주기로 분리해야 기존 테스트에 미정리 타이머 부작용이 발생하지 않는다.

## 3. 영향 시스템 · 모듈 · 데이터
- **상태 스토어 · 타이머 로직**:
  - `src/stores/toast-store.ts:10-33` (파일 전체 `src/stores/toast-store.ts:1-34` — `10`행 `typToastLevel = "info" | "success" | "warning" | "error"`, `12-16`행 `itfToast`, `18-22`행 `itfToastState`, `24`행 `MAX_TOASTS = 5`, `25`행 `let nextId = 1`, `27-34`행 `useToastStore`, `29-32`행 `push`, `33`행 `dismiss(id)`)
- **공용 UI 컴포넌트 · 스타일 · 자산 인덱스**:
  - `src/components/ZBCToast.tsx:16-19` (`itfZBCToastProps`), `src/components/ZBCToast.tsx:21-23` (`propsDefault`), `src/components/ZBCToast.tsx:25-30` (`LEVEL_LABEL`: `info`/`success`/`warning`/`error`), `src/components/ZBCToast.tsx:33-34` (`SUPPORTS_POPOVER`), `src/components/ZBCToast.tsx:44-91` (`44-72`행 `<dialog>` `toggle` 캡처 이벤트 기반 `popover="manual"` Top-layer 재승격 `useEffect`, `79`행 `<output ref={ref} popover="manual" className="zbc zbcToast" aria-live="polite">`, `84-91`행 수동 닫기 `<button ... className="zbcToastClose" aria-label="알림 닫기">×</button>`; 컴포넌트 전체 `src/components/ZBCToast.tsx:36-96`)
  - `src/components/ZBCToast.css:7-24` (`.zbcToast`), `src/components/ZBCToast.css:26-36` (`.zbcToastItem`), `src/components/ZBCToast.css:38-41` (`.zbcToastItem[data-level="error"]`; `intent.md` 원문 참조 토큰: `src/components/ZBCToast.css:26-40`, 닫는 중괄호는 `41`행), `src/components/ZBCToast.css:53-58` (`.zbcToastClose`), `src/components/ZBC.css:20` (`@import "./ZBCToast.css" layer(components);`)
  - `docs/code-asset-index/COMPONENTS.md:27` (`ZBCToast`), `docs/code-asset-index/COMPONENTS.md:295` (`itfZBCToastProps`)
- **화면 마운트 · 호출처 (무수정 하위 호환 확인 대상)**:
  - `src/pages/HomePage.tsx:64-66` (`toasts`, `pushToast`, `dismissToast` 스토어 구독), `src/pages/HomePage.tsx:82`·`src/pages/HomePage.tsx:85` (`error` 토스트 호출), `src/pages/HomePage.tsx:110` (`onAppNotify` 자동 실행 알림 연결; `intent.md` 원문 참조 토큰: `src/pages/HomePage.tsx:112` — 실제 코드는 `110`행, `112`행은 주석), `src/pages/HomePage.tsx:179` (`<ZBCToast toasts={toasts} onDismiss={dismissToast} />` 마운트)
  - 그 외 `push(level, message)` 2인자 시그니처를 사용하는 기존 호출처(`src/lib/use-run-flow.ts`, `src/pages/ExcludeLibraryPicker.tsx`, `src/pages/FileRowMenu.tsx`, `src/pages/HistoryDetail.tsx`, `src/pages/HistoryView.tsx`, `src/pages/JobEditor.tsx`, `src/pages/JobWorkspace.tsx`, `src/pages/OnboardingBanner.tsx`, `src/pages/PathField.tsx`, `src/pages/RemoteBookmarksPanel.tsx`, `src/pages/RemoteConfigPanel.tsx`, `src/pages/SettingsPage.tsx`, `src/stores/compare-store.ts`, `src/stores/history-store.ts`, `src/stores/rclone-env-store.ts`, `src/stores/run-store.ts`, `src/stores/scheduler-store.ts` — `HomePage.tsx` 포함 총 18개 파일, 무수정 호환)
- **테스트 · 빌드 설정**:
  - `tests/e2e/app-harness.ts:171-175` (`dismissToasts(page)` 루프 클릭), `tests/e2e/app-harness.ts:188` (`createJob` 내 `"작업을 저장했습니다."` 토스트 가시성 단언; `intent.md` 원문 참조 토큰: `tests/e2e/app-harness.ts:189` — 실제 단언문은 `188`행, `189`행은 주석), `tests/e2e/app-harness.ts:263` (`runNowFromList` 내 `dismissToasts(page)` 호출), `tests/e2e/smoke.spec.ts:180` (`dismissToasts(page)` 호출 및 E2E 스모크 검증 위치)
  - 기존 렌더러 스토어 단위 테스트(토스트 리셋 패턴 호환 대상): `tests/unit/renderer/compare-store.test.ts:47`, `tests/unit/renderer/history-store.test.ts:48`, `tests/unit/renderer/run-store.test.ts:103`, `tests/unit/renderer/run-store.test.ts:332`, `tests/unit/renderer/scheduler-store.test.ts:21`
  - `vitest.config.mts:15-18` (`environment: "node"`, `include: ["tests/unit/**/*.test.ts"]`), `playwright.config.ts:17-18` (`timeout: 120_000`, `expect: { timeout: 15_000 }`)
  - `tsconfig.web.json:9` (`"types": []`), `tsconfig.web.json:21-29` (`src/components/**/*`, `src/stores/**/*`, `tests/unit/renderer/**/*` 포함), `tsconfig.node.json:37` (`"tests/**/*"`), `tsconfig.node.json:43` (`"exclude": ["tests/unit/renderer/**"]`), `package.json:15` (`build:win`), `package.json:18-27` (`typecheck`, `lint`, `format:check`, `test`, `test:e2e`, `check`), `package.json:30-50` (의존성 목록 — `jsdom`/`@testing-library/react` 미설치)

## 4. 기능 요구사항 (FR-n)
- **FR-1 (심각도별 자동 닫힘 시간 정책)**:
  - 토스트 심각도(`typToastLevel = "info" | "success" | "warning" | "error"`)에 따라 자동 닫힘 지연 시간을 아래와 같이 적용한다.
    - `"info"`: `4000`ms (4초) 뒤 자동 소멸
    - `"success"`: `4000`ms (4초) 뒤 자동 소멸
    - `"warning"`: `8000`ms (8초) 뒤 자동 소멸
    - `"error"`: `null` (시간 경과로 자동 소멸하지 않으며 사용자가 `×` 닫기 버튼을 누르거나 `MAX_TOASTS = 5` 초과로 밀려날 때까지 유지)
  - 모든 심각도(`info`/`success`/`warning`/`error`)에서 기존 수동 닫기(`×` 버튼 클릭 → `onDismiss(id)`)는 즉시 동작해야 한다.
- **FR-2 (하위 호환 스토어 계약 및 순수 타이머 컨트롤러)**:
  - `src/stores/toast-store.ts`의 기존 export 심볼(`typToastLevel`, `itfToast`, `MAX_TOASTS = 5`, `useToastStore`의 `toasts`·`push(level, message)`·`dismiss(id)`) 시그니처와 동작을 그대로 유지해 기존 18개 호출처와 4개 렌더러 스토어 단위 테스트가 수정 없이 동작해야 한다.
  - 심각도별 지연 시간 조회 순수 함수(예: `getToastAutoDismissMs(level: typToastLevel): number | null`)와 DOM 비의존 타이머 컨트롤러를 `src/stores/toast-store.ts`에서 export하여 Node 환경(`vitest.config.mts:15-18`)에서 `vi.useFakeTimers()`만으로 결정론적 단위 테스트가 가능해야 한다.
  - 타이머 컨트롤러는 ① 신규 토스트 진입 시 타이머 시작(`error` 제외) ② 기존 토스트 재렌더 시 진행 중 타이머 보존(리셋 금지) ③ 수동 `dismiss(id)` 또는 `MAX_TOASTS = 5` 초과 퇴거 시 해당 타이머 즉시 `clearTimeout` 해제 ④ `pause(id)`/`resume(id)` 시 경과 시간 차감 후 남은 시간(`remainingMs`)으로 재스케줄 ⑤ `dispose()` 시 전체 타이머 `clearTimeout` 해제를 보장해야 한다.
- **FR-3 (`ZBCToast` 타이머 생명주기 연동 · 호버/포커스 일시정지 · 접근성 보존)**:
  - `src/components/ZBCToast.tsx`에서 마운트 생명주기 동안 `toasts` 목록을 타이머 컨트롤러에 동기화하고, 만료 시 `onDismiss(id)`를 호출하며 컴포넌트 언마운트 시 `dispose()`로 잔류 타이머를 모두 정리한다.
  - 사용자가 개별 토스트 항목(`.zbcToastItem`) 위에 마우스 포인터를 올리거나(`onMouseEnter`) 내부 닫기 버튼 등에 키보드 포커스가 진입하면(`onFocus`) 해당 토스트의 자동 닫힘 타이머를 일시정지하고, 마우스가 벗어나고(`onMouseLeave`) 포커스가 항목 밖으로 이탈하면(`onBlur`, 항목 내부 포커스 이동 제외) 남은 시간으로 카운트다운을 재개한다.
  - 기존 `<output ref={ref} popover="manual" className="zbc zbcToast" aria-live="polite">` 구조와 `<dialog>` `toggle` 캡처 리스너 기반 Top-layer 재승격(`src/components/ZBCToast.tsx:44-72`) 동작을 그대로 보존한다.
- **FR-4 (E2E `dismissToasts(page)` 자동 닫힘 경합 방어)**:
  - `tests/e2e/app-harness.ts:171-175`의 `dismissToasts(page)`에서 `close.count()` 확인 직후 자동 닫힘 타이머가 발화해 닫기 단추가 DOM에서 사라지더라도 `click()`이 `120_000`ms 타임아웃(`playwright.config.ts:17`)까지 대기하거나 예외로 실패하지 않도록 짧은 클릭 타임아웃 및 분리(detached/hidden) 예외 무시 + 반복 상한 방어를 적용한다.
  - 기존 `dialog[open]` 존재 시 조기 반환 규칙과 `createJob`(`tests/e2e/app-harness.ts:188`)의 `"작업을 저장했습니다."` 토스트 노출 검증은 깨지지 않아야 한다.
- **FR-5 (단위 테스트 및 E2E 테스트 검증)**:
  - `tests/unit/renderer/toast-store.test.ts`를 신규 작성해 심각도별 지연 시간(4초/8초/수동 유지), 호버/포커스 일시정지 후 남은 시간 재개, 수동 닫기·`MAX_TOASTS = 5` 퇴거·`dispose()` 타이머 해제를 `vi.useFakeTimers()`로 검증한다.
  - `tests/e2e/smoke.spec.ts`(또는 기존 E2E 스펙)에서 실제 Electron 창에서 완료 토스트가 자동 소멸하고 콘솔 오류가 0건임을 검증한다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 (안전 규칙 불변 — `D-01`)**: `AGENTS.md §1` 안전 규칙(`spawn`/`execFile` `shell: false`, `run-service.ts` `spawnTransfer` 단일 전송 진입점, `command-builder.ts` `BLOCKED_FLAGS`, `rclone.conf`·실사용자 경로 비노출, renderer Node API 금지 및 `contextIsolation`·`sandbox` 유지)을 100% 준수한다.
- **NFR-2 (타입·빌드 경계 및 의존성 제약)**: `tsconfig.web.json:9`(`"types": []`) 환경에서 컴파일 오류가 없도록 타이머 핸들 타입에 `NodeJS.Timeout`을 사용하지 않고 `ReturnType<typeof setTimeout>`을 사용한다. 사용자 승인 없이 `jsdom`, `happy-dom`, `@testing-library/react` 등 신규 패키지를 설치하지 않는다(`package.json:30-50`).
- **NFR-3 (코드 컨벤션 및 최소 변경)**: `AGENTS.md §4.1~§4.4` 및 `§10`을 준수한다(공백 4칸, 큰따옴표, 순수 LF, `@/` import 및 `../` 금지, `typ`/`itf`/`cls` 접두사, 파일 내부 함수 `f_`·이벤트 핸들러 `h_` 접두사, export 함수에는 `f_` 미부착, `.zbcToast*` 클래스 네이밍 보존, `ZBCToast.css` 불필요 변경 금지).
- **NFR-4 (메모리·타이머 위생)**: 수동 닫기, 큐 초과 퇴거(`MAX_TOASTS = 5`), 컴포넌트 언마운트 후 해제되지 않은 고아 `setTimeout`이 0건이어야 하며, 이미 닫힌 토스트 ID에 대한 중복 `onDismiss` 호출이 발생하지 않아야 한다.
- **NFR-5 (환경·검증)**: Windows 데스크톱 Electron + electron-vite + React + TypeScript 앱(WSL/Windows 병행 개발) 환경에서 `pnpm run check`, `pnpm run format:check`, Windows PowerShell 세션의 `pnpm run test:e2e`(renderer 콘솔 오류 0건) 및 `pnpm run build:win`을 모두 통과해야 한다(`AGENTS.md §2`·`§6`).

## 6. 인터페이스 · 데이터 스키마
- **확정 (기존 공개 계약 유지)**:
  - `src/stores/toast-store.ts:10-33`:
    ```ts
    export type typToastLevel = "info" | "success" | "warning" | "error";

    export interface itfToast {
        id: number;
        level: typToastLevel;
        message: string;
    }

    export const MAX_TOASTS = 5;
    // useToastStore 상태 계약: { toasts: itfToast[]; push: (level: typToastLevel, message: string) => void; dismiss: (id: number) => void; }
    ```
  - `src/components/ZBCToast.tsx:16-19`:
    ```ts
    export interface itfZBCToastProps {
        toasts: itfToast[];
        onDismiss?: (id: number) => void;
    }
    ```
- **초안 (설계 단계에서 `zAgent-code-planner` 최종 확정)**:
  - `src/stores/toast-store.ts` 추가 export:
    ```ts
    export const TOAST_AUTO_DISMISS_MS: Record<typToastLevel, number | null> = {
        info: 4_000,
        success: 4_000,
        warning: 8_000,
        error: null,
    };

    export function getToastAutoDismissMs(level: typToastLevel): number | null;

    export interface itfToastTimerControllerOptions {
        onExpire: (id: number) => void;
        now?: () => number;
    }

    export interface itfToastTimerController {
        sync: (toasts: readonly itfToast[]) => void;
        pause: (id: number) => void;
        resume: (id: number) => void;
        dispose: () => void;
    }

    export function createToastTimerController(
        options: itfToastTimerControllerOptions,
    ): itfToastTimerController;
    ```
    - 내부 엔트리 구조: `{ remainingMs: number; startedAt: number | null; timerId: ReturnType<typeof setTimeout> | null; paused: boolean }` (`Map<number, ...>` 관리).

## 7. 예외 · 엣지 케이스
- **E-1 (`error` 토스트 자동 닫힘 금지)**: `level === "error"`인 토스트는 `getToastAutoDismissMs("error") === null`이므로 타이머 엔트리를 생성하지 않으며, 호버/포커스 이벤트(`pause`/`resume`)가 발생해도 오류 없이 무시(no-op)하고 수동 `×` 클릭 시에만 닫힌다.
- **E-2 (신규 토스트 추가 시 기존 토스트 타이머 리셋 금지)**: 첫 토스트가 떠 있는 상태에서 두 번째 토스트가 `push`되어 `toasts` 배열 참조가 바뀌더라도 기존 토스트 ID의 남은 시간과 타이머는 초기화되지 않고 원래 만료 시각에 정확히 닫혀야 한다.
- **E-3 (`MAX_TOASTS = 5` 초과 퇴거 시 타이머 즉시 정리)**: 짧은 시간 안에 6개 이상의 토스트가 연속 `push`되어 가장 오래된 토스트가 `.slice(-MAX_TOASTS)`로 큐에서 밀려나면, `sync(toasts)`가 제거된 ID의 `clearTimeout`을 즉시 호출해 뒤늦은 콜백 발화를 차단한다.
- **E-4 (호버·키보드 포커스 중첩 및 경과 시간 경계)**: 마우스 호버와 키보드 포커스가 동시에 걸리거나 `onFocus`가 자식 요소 간 이동(`relatedTarget`이 같은 `.zbcToastItem` 내부)할 때 조기 `resume`되지 않아야 하며, 일시정지 시점의 남은 시간이 `0`ms 이하이면 `resume` 시 즉시(또는 `0`ms 타이머로) 안전하게 `onExpire(id)`를 1회만 호출한다.
- **E-5 (수동 닫기·자동 만료 동시 경합 및 언마운트)**: 사용자가 만료 직전 `×` 버튼을 클릭해 `dismiss(id)`가 먼저 실행되면 해당 타이머가 즉시 해제되며, 설령 같은 틱에 타이머 콜백이 실행되더라도 `filter((t) => t.id !== id)`가 멱등(idempotent)이므로 예외나 콘솔 오류가 발생하지 않는다. `<ZBCToast>`가 `toasts.length === 0`으로 `null`을 반환하거나 언마운트될 때 모든 타이머가 정리되고, 재열림 시 `popover="manual"` Top-layer 승격(`SUPPORTS_POPOVER`)이 기존과 동일하게 동작한다.
- **E-6 (React `StrictMode` Effect 이중 실행 안전성)**: 개발 모드 `StrictMode`에서 `useEffect` 마운트 → 클린업 → 재마운트가 연속 실행되어도 `dispose()` 후 재`sync(toasts)`로 정확히 1세트의 타이머만 유지되어 이중 타이머가 생기지 않는다.
- **E-7 (E2E `dismissToasts(page)` 실행 중 토스트 자동 소멸)**: `tests/e2e/app-harness.ts:171-175`에서 `close.count() > 0` 직후 토스트가 4초 만료로 사라져도 `close.first().click({ timeout: 1_000 })` 실패를 포착·재확인해 무한 대기나 테스트 실패 없이 루프를 마친다.

## 8. 수용 기준 (AC-n)
- **AC-1 (심각도별 자동 닫힘 시간 정확성)**: `info`·`success` 토스트는 4,000ms 경과 전에는 유지되고 4,000ms 도달 시 자동 소멸하며, `warning` 토스트는 4,000ms 시점에 유지되고 8,000ms 도달 시 자동 소멸하며, `error` 토스트는 60,000ms 이상 경과해도 자동 소멸하지 않고 수동 `×` 클릭 시 즉시 소멸한다.
- **AC-2 (호버·포커스 일시정지 및 타이머 정리)**: 토스트 호버/포커스 진입 시 타이머가 일시정지되어 원래 만료 시각을 넘겨도 유지되고 이탈 시 남은 시간만큼만 더 경과한 뒤 소멸하며, 수동 닫기·`MAX_TOASTS = 5` 퇴거·언마운트(`dispose`) 시 잔류 타이머가 0건임이 `tests/unit/renderer/toast-store.test.ts`에서 검증된다.
- **AC-3 (하위 호환 및 접근성·Top-layer 유지)**: 기존 18개 `push(level, message)` 호출처와 4개 렌더러 스토어 단위 테스트가 무수정 통과하고, `<output popover="manual" aria-live="polite">` 및 `<dialog>` 모달 위 Top-layer 재승격이 기존과 동일하게 동작한다.
- **AC-4 (E2E 레이스 방어 및 실제 앱 검증)**: `dismissToasts(page)` 경합 방어가 적용된 상태에서 `pnpm run test:e2e` 실행 시 저장/완료 토스트 표시·자동 소멸 및 기존 E2E 스위트 전체가 renderer 콘솔 오류 0건으로 통과한다.
- **AC-5 (프로젝트 완료 기준 충족)**: `pnpm run check`, `pnpm run format:check`, `pnpm run build:win`이 모두 Exit 0으로 통과하고 `docs/CHANGELOG.md` 한 줄 및 `docs/works/`(`WORKS.md`, `WORKS_HISTORY.md`)가 갱신된다.

## 9. 가정과 리스크
- **확정 결정 및 폐기 대안**:
  - `D-01` (공통 불변 제약): `AGENTS.md §1` 안전 규칙(`spawn`/`execFile` `shell: false`, `run-service.ts` `spawnTransfer` 단일 전송 진입점, `command-builder.ts` `BLOCKED_FLAGS`, `rclone.conf`·실사용자 경로 비노출)을 전 그룹 불변 제약으로 유지한다 — 근거: `AGENTS.md §1` 예외 없는 안전 계약 준수 / 폐기 대안: 안전 게이트 우회 직접 실행.
  - `D-02` (분해 결정): 분해 — 그룹 1/4(원자 1: 토스트 알림 자동 닫힘) 독립 분리 — 근거: ① 독립 결과·② 단독 완료 가능·③ 영향 경계(`toast-store`·`ZBCToast` 한정)·④ 의존 0·⑤ 독립 검증 가능 / 폐기 대안: 타 기능 개선(`INT-20261225-220516`, `INT-20261225-220517`, `INT-20261225-220518`)과 단일 거대 intent로 병합.
  - 미해결 질문 확정(2026-12-25): `info`·`success`는 4초, `warning`은 8초 뒤 자동 닫힘 / `error`는 수동 닫기 유지 — 근거: 일반 완료 알림의 반복 클릭 피로를 줄이면서 오류 메시지는 사용자가 놓치지 않도록 보장 / 폐기 대안: `error`를 포함한 모든 심각도 일괄 자동 닫힘.
- **가정과 리스크**:
  - 단위 테스트 환경(`vitest.config.mts:15-18`)이 `environment: "node"`이고 DOM 테스트 라이브러리가 없으므로 타이머 스케줄링 핵심 로직을 순수 컨트롤러로 분리해 `vi.useFakeTimers()`로 검증하고, 실제 DOM 이벤트·`popover="manual"` 렌더링은 Playwright Electron E2E(`pnpm run test:e2e`)로 교차 검증한다.
  - WSL과 Windows PowerShell 간 `node_modules` 네이티브/실행 바이너리(Electron, oxlint, oxfmt, rolldown) 호환 제약(`AGENTS.md §2`)이 있으므로 `pnpm install`된 환경에 맞춰 실행하고 `test:e2e`·`build:win`은 Windows PowerShell GUI 세션에서 수행한다.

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
  - `경로:라인` ±0행 재실존: 통과 (전 인용 파일 실제 줄 번호 ±0행 대조 완료; `intent.md` 원문 참조 중 줄 끝/주석 오프셋이 있는 `ZBCToast.css:26-40`→실제 `38-41`, `HomePage.tsx:112`→실제 `110`, `app-harness.ts:189`→실제 `188`은 ±0행 실측값과 원문 참조 토큰을 함께 병기).
  - 원문 보존(수치·명령·`경로:라인`·버전): 통과 (`MAX_TOASTS = 5`, `typToastLevel = "info" | "success" | "warning" | "error"`, `info`·`success` `4초`, `warning` `8초`, `error` 수동 닫기 유지, `popover="manual"`, `aria-live="polite"`, `13분`, `pnpm run check`, `pnpm run format:check`, `INT-20261225-220516`·`INT-20261225-220517`·`INT-20261225-220518`, 모든 `intent.md` 원문 `경로:라인` 토큰 100% 보존).
  - 모의 독해 1줄 판정: 통과 — 새 세션이 `spec.md`·`plan.md`만으로 `toast-store.ts` 순수 타이머 컨트롤러 구현 → `ZBCToast.tsx` 호버/포커스 일시정지·언마운트 정리 연동 → 단위 테스트(`vi.useFakeTimers()`) 및 E2E(`dismissToasts` 레이스 방어·자동 닫힘 확인) → 빌드·문서 마무리까지 추가 질의 없이 즉시 실행 가능.

## 10. 미해결 질문 (Open questions)
- 없음
- [x] 확정 완료 이력 (2026-12-25, `intent.md` 인계): `info`·`success`는 4초(4,000ms), `warning`은 8초(8,000ms) 뒤 자동 닫힘 / `error`는 수동 닫기 유지
