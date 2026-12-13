# Plan: rcloud 참고 UI 전면 리디자인 (표현 계층 현대화)
- Intent: [INT-011](intent.md) | Tier: 3 | 작성일: 2026-12-13
- Intent updated_at: 2026-12-13T22:07:59+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **등급**: **Tier 3 (Strict)**
- **근거**:
  1. 앱 전역 테마 토큰(`src/components/themes/default.css`), 공용 컴포넌트 11종(`src/components/*.css`), 전체 화면군(`src/pages/` 46 `.tsx` / 40 `.module.css`)에 걸친 전역 UI 표현 계층 리디자인이다.
  2. 가상 스크롤 행 높이 동기화(`CompareTable`/`CompareTree` `30px`, `FileDiffModal` `22px`)와 14개 Playwright Electron E2E spec의 셀렉터·CSS 직접 검증에 광범위한 회귀 리스크가 존재한다.
  3. `AGENTS.md` 6장 완료 기준에 따라 화면 변경 시 전체 정적·단위 검증(`pnpm run check`·`format:check`)뿐 아니라 Windows GUI 세션의 Electron E2E(`pnpm run test:e2e`, 콘솔 오류 0건) 및 패키징 빌드(`pnpm run build:win`)까지 전수 검증이 필수다.

## 2. 실행 순서 (Steps)
> 원 요구(`D:\dev-Joy\rcloud 참고해서 해당 UI처럼 만들고 싶어` — 전체 화면 일괄 리디자인·기능 100% 보존·P2)를 표현 계층 중심으로 6단계 원자적 Step으로 실행한다. 모든 Step에서 `src/main`·`src/preload`·`src/shared`·`package.json`은 수정하지 않는다.

### Step 1 (`T-01`): 토큰·상태색 팔레트 확장
- **대상**: `src/components/themes/default.css` (`:root` `7-31`, `:root[data-theme="dark"]` `33-53`, `@media (prefers-color-scheme: dark)` `55-77`)
- **작업 내용**:
  - 기존 22토큰 명칭(`--bg`/`--panel`/`--accent` 등)을 그대로 유지한다.
  - 라이트 `:root`에 `--same: #7a8394`, `--same-weak: #eef0f4`, `--radius-modal: 10px`을 추가한다.
  - 수동 다크(`33-53`)와 시스템 다크(`55-77`) 두 블록에 `--same`·`--same-weak` 다크 대응값을 동일하게 추가한다.
- **검증**: `pnpm run check && pnpm run format:check`
- **롤백**: `git checkout -- src/components/themes/default.css`

### Step 2 (`T-02`): 공용 컴포넌트 11종 톤·밀도 정렬
- **대상**: `src/components/ZBCModal.css`, `ZBCButton.css`, `ZBCBadge.css`, `ZBCInput.css`, `ZBCTextarea.css`, `ZBCSelect.css`, `ZBCTabs.css`, `ZBCToast.css`, `ZBCField.css`, `ZBCCheckbox.css`, `ZBCDot.css`
- **작업 내용**:
  - `ZBCModal.css:12,15`: `border-radius: var(--radius-modal)`(`10px`), `box-shadow: var(--shadow)` 적용 및 헤더·본문·푸터 패딩 정렬.
  - `ZBCInput.css:17-20`, `ZBCTextarea.css:18-21`: `[data-mono]` 글꼴 크기를 `12px`로 통일.
  - `ZBCButton.css:12,35-38`, `ZBCBadge.css:7-38`: rcloud 밀도 기준(실사용 `12px` 우세, `same`/중립 톤 정합) 정렬.
  - `ZBCSelect`·`ZBCTabs`·`ZBCToast`·`ZBCField`·`ZBCCheckbox`·`ZBCDot`의 패딩·반경(`var(--radius)`)·포커스 링을 토큰 기준으로 일관화(`ZBCTreeTable` 신규 추가 금지).
- **검증**: `pnpm run check && pnpm run format:check`
- **롤백**: `git checkout -- src/components/`

### Step 3 (`T-03`): 셸·상단바·사이드바 밀도 정렬
- **대상**: `src/pages/AppLayout.module.css` (`8-54`), `src/pages/JobSidebar.module.css` (`12,14` `250px` 유지), `HomePage.module.css`, `TopBar.module.css` 등 셸 계열 9종 `.module.css`
- **작업 내용**:
  - `AppLayout.tsx:21-35` 슬롯 구조와 `JobSidebar` `250px` 고정 폭은 불변 유지.
  - `.topbar`·`.content`·사이드바 헤더/항목의 패딩·간격(6~8px 단위 중심)과 제목/보조 문구 타이포 스케일을 rcloud 밀도로 정렬.
- **검증**: `pnpm run check && pnpm run format:check`
- **롤백**: `git checkout -- src/pages/AppLayout.module.css src/pages/JobSidebar.module.css src/pages/HomePage.module.css src/pages/TopBar.module.css` (및 해당 Step 수정 파일)

### Step 4 (`T-04`): 비교·실행·이력 화면 표현 정렬
- **대상**: `src/pages/CompareTable.module.css` (`43-66`), `src/pages/HistoryView.module.css` (`46-66`), `CompareView`·`CompareTree`·`RunView`·`RunStatsGrid` 등 비교(9종)·실행/이력(9종) 계열 `.module.css`
- **작업 내용**:
  - `CompareTable.module.css:43-66`: `.head th` 높이를 `28px`로 조정하되, `.row`·`td`의 `height: 30px`(`CompareTable.tsx:37`·`CompareTree.tsx:45` `ROW_HEIGHT = 30`) 및 `box-shadow: inset 0 -1px 0 var(--border)` 패턴을 불변 유지.
  - `HistoryView.module.css:46-66`: 표 머리글을 `28px`·`var(--bg)`·`12px`, 행을 `30px` 밀도로 `CompareTable`과 통일.
  - 비교·실행·이력 계열 배너·카드·통계 그리드의 여백·제목(`15/17/18px` 혼재 정리)·보조 문구(`12px` 중심) 스케일을 통일.
  - `FileDiffModal.module.css:95-105,134-140`의 `22px` 행 높이(`FileDiffModal.tsx:56`), `[data-selected="true"]`, `[data-mode="diff"] .rows .cell[data-tone="empty"]` 빗금 패턴과 버튼 4개 구성은 불변 보존.
- **검증**: `pnpm run check && pnpm run format:check`
- **롤백**: 해당 Step 수정 `.module.css` 파일 `git checkout`

### Step 5 (`T-05`): 리모트·설정·편집·보조 화면 표현 정렬
- **대상**: `src/pages/OnboardingBanner.module.css` (`39-55`), `src/pages/RcloneSetupPanel.module.css` (`71-87`), `src/pages/RemoteDeleteModal.module.css` (`51-56`), `src/pages/RemoteConfigPanel.module.css` (`43`), `SettingsPage.module.css` 등 리모트·설정·편집·보조 19종 `.module.css`
- **작업 내용**:
  - `RemoteConfigPanel.module.css:43`의 구식 fallback hex `#a66a00` 제거(`var(--warning)` 사용).
  - `OnboardingBanner`·`RcloneSetupPanel` 자체 `.button`과 `RemoteDeleteModal` 자체 `.badge`의 패딩·반경·글꼴 크기를 `ZBCButton`/`ZBCBadge` 규격에 정렬(역할·이름·속성 불변).
  - 배너·카드·`.testResult`/`.result` 3곳의 상태 톤(`-weak` 배경 + 의미 테두리 통일) 및 컨테이너 `gap`·타이포 스케일 통일.
- **검증**: `pnpm run check && pnpm run format:check`
- **롤백**: 해당 Step 수정 `.module.css` 파일 `git checkout`

### Step 6 (`T-06`): 전체 검증 및 문서·빌드 확인
- **대상**: 전체 저장소(Windows PowerShell + WSL 환경)
- **작업 내용**:
  - 변경 범위 점검: `git diff --name-only`로 `src/main/`, `src/preload/`, `src/shared/`, `package.json`, `pnpm-lock.yaml`, `THIRD_PARTY_NOTICES.md` 변경 0건 확인.
  - 정적·단위·포맷: `pnpm run check`, `pnpm run format:check` 실행.
  - Windows GUI 세션: `pnpm run test:e2e`(14개 spec 전체, renderer 콘솔 오류 0건), `pnpm run build:win` 성공 확인, `pnpm run dev`로 라이트/다크/시스템 테마 시각 대조.
  - 변경 완료 시 `AGENTS.md` 6~7장에 따라 `docs/CHANGELOG.md`·`docs/works/WORKS.md`·`docs/works/WORKS_HISTORY.md` 갱신.
- **검증**: 위 4개 명령 모두 종료 코드 0.
- **롤백**: 실패 시 해당 Step으로 회귀해 원인 수정(최대 3회 루프).

## 3. Intent 태스크 매핑
| Intent Task | Plan Step | 관련 FR | 관련 AC | 비고 |
| :--- | :--- | :--- | :--- | :--- |
| `T-01` [P2] 토큰·상태색 팔레트 확장 | Step 1 | FR-1, FR-7 | AC-1 | `default.css` 3블록 동시 반영 |
| `T-02` [P2] 공용 컴포넌트 톤·밀도 정렬 | Step 2 | FR-2, FR-7 | AC-2 | 11종 `ZBC*` CSS 정렬, `ZBCTreeTable` 제외 |
| `T-03` [P2] 셸·상단바·사이드바 밀도 정렬 | Step 3 | FR-3, FR-6 | AC-3 | `AppLayout` 슬롯·`250px` 불변 |
| `T-04` [P2] 비교·실행·이력 화면 표현 정렬 | Step 4 | FR-4, FR-6 | AC-3 | `28/30px`·`ROW_HEIGHT`·diff 빗금 불변 |
| `T-05` [P2] 리모트·설정 화면 표현 정렬 | Step 5 | FR-5, FR-6 | AC-4 | `#a66a00` 제거·자체 버튼/배지 정렬 |
| `T-06` [P2] 검증: `check`·`format:check`·`test:e2e`·`build:win` | Step 6 | FR-6, FR-7 | AC-5, AC-6, AC-7 | Windows GUI 세션 E2E·빌드 포함 |

## 4. 검증 계획 (DoD)
- **정합성 게이트 (§A)**: `게이트: 필수(하드) / 근거: Tier 3(전역 UI 표현 계층 리디자인 · 공용 컴포넌트 및 40개 페이지 CSS 대상) / 방식: 2-pass`
- **정적·단위·포맷 (WSL 또는 Windows)**:
  - `pnpm run check` (typecheck + oxlint + eslint + 단위 테스트) — 종료 코드 0
  - `pnpm run format:check` (oxfmt: 4칸 공백·큰따옴표·LF) — 종료 코드 0
- **E2E·패키징 (Windows PowerShell 필수)**:
  - `pnpm run test:e2e` — 14개 spec 전수 통과, renderer 콘솔 오류 0건
  - `pnpm run build:win` — NSIS x64 설치본 빌드 성공
- **시각·테마 확인 (Windows `pnpm run dev`)**:
  - 라이트 / 다크(`data-theme="dark"`) / 시스템 다크 3모드 전환 시 주요 화면(셸·비교·실행·이력·리모트·설정·Diff 모달) 가독성·정렬 확인
- **경계 확인**:
  - `src/main/`, `src/preload/`, `src/shared/`, `package.json`, `pnpm-lock.yaml`, `THIRD_PARTY_NOTICES.md` 변경 0건

## 5. 리스크 · 파급
- **파급 범위**: `src/components/themes/default.css`, `src/components/*.css`(11종), `src/pages/*.module.css`(최대 40종). 기능 코드(`.tsx`)는 원칙적으로 수정하지 않으며, CSS 규약상 불가피한 경우에도 역할·이름·id·`aria-*`·`data-*` 속성을 변경하지 않는다.
- **불변 제약 재확인**:
  - `AGENTS.md` 1장 안전 규칙 및 `src/main`·`src/preload`·`src/shared` 무변경.
  - 신규 의존성·아이콘·폰트 도입 금지(`D-04`, `THIRD_PARTY_NOTICES.md` 무변경), `ZBCTreeTable` 제외, `ZBCTabs`·`ZBCToast`·`ZBCSelect` 유지(`D-05`).
  - Stage 2 확정 4건 준수: 현행 토큰명 유지, 슬롯 `AppLayout` 유지, `ZBCTreeTable` 제외, `data-theme` 수동 토글 유지.
  - E2E 불변: `button[aria-pressed][data-tone]` 5개, `tbody tr[data-status]`, `[data-tone='empty']`, `[data-selected='true']`, `FileDiffModal` 빗금/preview `none`/버튼 4개, 가상 스크롤 `ROW_HEIGHT` `30px`/`22px`.
- **롤백 전략**: Step 1~5는 파일군별 독립 CSS 수정이므로 문제 발생 시 해당 Step 파일만 `git checkout`으로 즉시 원복 가능하다.

## 6. 실행 흐름
```mermaid
flowchart TD
    S0["Gate 통과: INT-011 spec.md · plan.md"] --> S1["Step 1 (T-01): default.css 토큰·상태쌍 3블록 확장"]
    S1 --> S2["Step 2 (T-02): 공용 ZBC 11종 CSS 톤·밀도 정렬"]
    S2 --> S3["Step 3 (T-03): 셸·상단바·사이드바 9종 정렬"]
    S3 --> S4["Step 4 (T-04): 비교·실행·이력 18종 정렬 (28/30px·diff 불변)"]
    S4 --> S5["Step 5 (T-05): 리모트·설정·보조 19종 정렬"]
    S5 --> S6["Step 6 (T-06): check · format:check · test:e2e · build:win"]
    S6 --> R1{"Tier 3 2-pass 정합성 리뷰"}
    R1 -- "PASS / PASS_WITH_NOTES" --> Done["완료 보고 · Task Review"]
    R1 -- "FAIL (최대 3회 루프)" --> S2
```
