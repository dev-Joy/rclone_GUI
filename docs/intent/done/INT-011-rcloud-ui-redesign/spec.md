# Spec: rcloud 참고 UI 전면 리디자인 (표현 계층 현대화)
- Intent: [INT-011](intent.md) | Status: planned | 작성일: 2026-12-13
- Intent updated_at: 2026-12-13T22:07:59+09:00

## 1. 개요
- **원 요구·출처**: `D:\dev-Joy\rcloud 참고해서 해당 UI처럼 만들고 싶어` — 확정: 전체 화면 일괄 리디자인·기능 100% 보존·P2 (출처: 대화 요청, 2026-11-18).
- **문제 요약**: `src/pages/`에 46개 `.tsx`와 40개 `.module.css`가 기능별로 누적되면서 밀도·색·컴포넌트 표현이 화면마다 어긋나 정보 밀도와 훑어보기 속도가 떨어졌다. INT-008에서 1차 정렬(13px 본문·상단 막대 + 250px 고정 사이드바)을 마쳤으나 토큰 확장(`same` 상태쌍 등)·표 머리글/행 높이(28px/30px)·배지/모달 톤·화면별 여백과 타이포 스케일이 여전히 불일치한다.
- **Stage 2 확정 결정 (4건, 2026-12-13)**:
  1. 토큰 네임스페이스: rcloud 값만 이식하고 현행 `--bg`/`--panel`/`--accent` 명칭 유지 + 상태쌍 추가(`--zbc-*` 전면 치환 폐기).
  2. 레이아웃 골격: 현행 슬롯 `AppLayout` 유지 + rcloud 밀도(250px·28/30px·6~8px 여백) 이식.
  3. `ZBCTreeTable`(폴더 트리 표): 이번 범위에서 제외(별도 후속; `ZBCDot`은 이미 `src/components/ZBCDot.css`에 도입 완료).
  4. 다크 모드: 현행 `<html data-theme>` 수동 토글 + `prefers-color-scheme` 3모드 유지.
- **인계 지시**: Spec/Plan Gate(`z_skill_intent_to_specplan`) 통과 후 표현 계층만 수정하며 기능 회귀 0건을 목표로 한다.

## 2. 범위 (In-scope / Out-of-scope)
### In-scope
- **테마 토큰 확장**: `src/components/themes/default.css`의 라이트(`:root`), 수동 다크(`:root[data-theme="dark"]`), 시스템 다크(`@media (prefers-color-scheme: dark)`) 3블록에 `same` 상태쌍(`#7a8394`/`#eef0f4` 및 다크 대응값)과 모달 반경 토큰(`10px`) 등 rcloud 기준 밀도·톤 토큰을 정리·추가한다.
- **공용 컴포넌트 11종 정렬**: `src/components/*.css`(`ZBCBadge`·`ZBCButton`·`ZBCCheckbox`·`ZBCDot`·`ZBCField`·`ZBCInput`·`ZBCModal`·`ZBCSelect`·`ZBCTabs`·`ZBCTextarea`·`ZBCToast`)의 반경·그림자·패딩·모노스페이스 폰트 크기·배지 톤을 rcloud 시각 언어로 통일한다.
- **셸·상단바·사이드바 정렬**: `AppLayout`·`HomePage`·`TopBar`·`JobSidebar` 등 셸 계열 9종 화면의 패딩·간격·타이포 스케일·선택 상태 톤을 정렬한다.
- **비교·실행·이력 화면 정렬**: `CompareView`·`CompareTable`·`CompareTree`·`RunView`·`RunStatsGrid`·`HistoryView` 등 비교(9종)·실행/이력(9종) 계열의 표 머리글(28px)·행(30px)·배너/카드 톤·타이포 스케일을 통일한다.
- **리모트·설정·편집·보조 화면 정렬**: `RcloneSetupPanel`·`RemoteConfigPanel`·`RemoteDeleteModal`·`OnboardingBanner`·`SettingsPage` 등 19종 화면의 자체 `.button`/`.badge`·구식 fallback hex·배너/결과 박스 톤·여백을 통일한다.

### Out-of-scope
- `ZBCTreeTable` 신규 도입 및 `@tanstack/react-virtual` 패키지 추가(기존 `src/lib/virtual-rows.ts`·`src/lib/use-virtual-rows.ts` 유지).
- 토큰 네임스페이스 `--zbc-*` 전면 치환, `AppLayout` 슬롯 구조 교체, `data-theme` 수동 토글 제거.
- `ZBCTabs`·`ZBCToast`·`ZBCSelect` 폐기 또는 타 컴포넌트 통합(유지).
- 신규 기능·화면 추가, `src/main`·`src/preload`·`src/shared/ipc-contract.ts` 로직 변경, rclone 옵션 확장, macOS/Linux 대응.
- 외부 아이콘·폰트·UI 라이브러리 추가(`THIRD_PARTY_NOTICES.md` 변경 없음, 유니코드 글리프 `▾▸→✕⋯`·시스템 글꼴 유지).
- E2E 테스트 셀렉터(역할·이름·id·`data-*` 속성) 및 화면 조작 흐름 변경.

## 3. 영향 시스템 · 모듈 · 데이터
| 영역 | 대상 경로 (`경로:라인`) | 현재 상태 (실측 사실) | 변경 방향 |
| :--- | :--- | :--- | :--- |
| 테마 토큰 | `src/components/themes/default.css:7-31` | 라이트 `:root` 22토큰(`--bg` `#f6f7f9`, `--panel` `#ffffff`, `--panel-2` `#eef0f4`, `--text` `#1c2230`, `--muted` `#667085`, `--border` `#d9dde5`, `--accent` `#2f6fed`, `--success`/`--success-weak` `#1a7f4b`/`#e6f5ec`, `--warning`/`--warning-weak` `#b45f06`/`#fdf1e0`, `--danger`/`--danger-weak` `#c62828`/`#fdeaea`, `--radius` `6px`, `--shadow` `0 12px 40px rgba(16, 24, 40, 0.22)` 등) | 기존 22토큰 명칭 유지 + `same` 상태쌍(`--same` `#7a8394`, `--same-weak` `#eef0f4`)·`--radius-modal` (`10px`) 추가 |
| 다크 토큰 | `src/components/themes/default.css:33-53`, `src/components/themes/default.css:55-77` | 수동 다크(`:root[data-theme="dark"]`)·시스템 다크(`@media (prefers-color-scheme: dark)`) 각 18토큰 | 라이트에 추가한 상태쌍(`--same`/`--same-weak`)의 다크 대응값을 두 블록에 동일 반영 |
| 전역 본문 | `src/components/themes/default.css:91-98`, `src/components/ZBC.css:1-20` | `body` `font-size: 13px; line-height: 1.5;`. (`ZBC.css`는 `@layer`와 11종 `@import`만 보유; `intent.md:27`의 `ZBC.css:34`는 rcloud 경로 기준) | 본문 `13px/1.5`·레이어 순서 `base < components < layouts < pages` 유지 |
| 공용 모달 | `src/components/ZBCModal.css:12,15` | `border-radius: var(--radius)`(6px), `box-shadow: 0 8px 28px rgb(0 0 0 / 25%)` 하드코딩 | 모달 반경 `var(--radius-modal)`(`10px`), 그림자 `var(--shadow)` 적용, 헤더/본문/푸터 여백 정렬 |
| 공용 버튼·입력 | `src/components/ZBCButton.css:12,35-38`, `src/components/ZBCInput.css:17-20`, `src/components/ZBCTextarea.css:18-21` | 버튼 기본 `6px 14px`·small `3px 10px`(`12px`), `[data-mono]` 입력 `13px`(페이지 `.mono`/`.path` `12px`와 불일치) | 버튼 밀도·모노스페이스 입력 크기(`12px`) 통일 |
| 공용 배지·점 | `src/components/ZBCBadge.css:7-38`, `src/components/ZBCDot.css:7-37` | 배지 4종 톤(`accent`/`success`/`warning`/`danger`) + 기본 `panel-2`/`muted`; `ZBCDot` `8px × 8px` 도입 완료 | `ZBCBadge` `same`(중립) 톤 정합 및 `ZBCDot` 톤 일관성 유지 |
| 앱 골격 | `src/pages/AppLayout.tsx:21-35`, `src/pages/AppLayout.module.css:8-54`, `src/pages/JobSidebar.module.css:12,14` | 슬롯 props(`topBar`/`sidebar`/`children`) + flex 배치, 사이드바 `250px` 고정 | 슬롯 구조·`250px` 유지, `.topbar`/`.content`/사이드바 여백을 rcloud 밀도(6~8px 중심)로 정렬 |
| 비교 표·트리 | `src/pages/CompareTable.module.css:43-66`, `src/pages/CompareTable.tsx:37`, `src/pages/CompareTree.tsx:45` | `.head th` `30px`, `.row`/`th, td` `30px`(`ROW_HEIGHT = 30`), `box-shadow: inset 0 -1px 0 var(--border)` | `.head th` `28px` 정렬, 데이터 행 `30px`(`ROW_HEIGHT = 30`)·`inset` 구분선 불변 유지 |
| 이력 표 | `src/pages/HistoryView.module.css:46-66` | 고정 행 높이 없음, `th` 배경 `var(--panel)`·`13px`(`CompareTable`의 `var(--bg)`·`12px`와 불일치) | 표 머리글 `28px`·`var(--bg)`·`12px`, 행 `30px` 밀도로 `CompareTable`과 통일 |
| 리모트·배너·설정 | `src/pages/OnboardingBanner.module.css:39-55`, `src/pages/RcloneSetupPanel.module.css:71-87`, `src/pages/RemoteDeleteModal.module.css:51-56`, `src/pages/RemoteConfigPanel.module.css:43` | 자체 `.button`(`4px 10px`)·자체 `.badge`(`999px`) 혼재, 구식 fallback `#a66a00` 잔존, 배너/결과 박스 톤 혼재 | 공용 버튼/배지 밀도·톤 정렬(또는 공용 규격 일치), `#a66a00` 제거, 배너·카드·결과 박스 톤 통일 |
| Diff 뷰어 (불변) | `src/pages/FileDiffModal.tsx:56`, `src/pages/FileDiffModal.module.css:95-105,134-140` | `ROW_HEIGHT = 22` ↔ `.row` `22px`, `[data-selected="true"]`, `[data-mode="diff"] .rows .cell[data-tone="empty"]` `repeating-linear-gradient` | `22px` 높이·빈 셀 빗금·preview `none`·모달 버튼 4개 불변 보존 |

## 4. 기능 요구사항 (FR-n)
- **FR-1 (토큰·상태색 팔레트 확장)**: `src/components/themes/default.css`의 기존 22토큰 명칭(`--bg`, `--panel`, `--panel-2`, `--text`, `--muted`, `--border`, `--accent`, `--success`/`--success-weak`, `--warning`/`--warning-weak`, `--danger`/`--danger-weak` 등)을 유지한 채, `same` 상태쌍(`--same: #7a8394`, `--same-weak: #eef0f4` 및 다크 대응값)과 모달 반경 토큰(`--radius-modal: 10px`)을 라이트·수동 다크·시스템 다크 3블록에 일관되게 정의한다.
- **FR-2 (공용 컴포넌트 11종 톤·밀도 정렬)**: `src/components/*.css`에서 `ZBCModal`의 반경(`var(--radius-modal)`)·그림자(`var(--shadow)`)·패딩, `ZBCInput`/`ZBCTextarea`의 `[data-mono]` 글꼴 크기(`12px`), `ZBCButton`·`ZBCBadge`·`ZBCSelect`·`ZBCTabs`·`ZBCToast`·`ZBCField`·`ZBCCheckbox`의 밀도·여백·상태 톤을 rcloud 기준(본문 `13px/1.5`, 실사용 `12px` 우세, 기본 반경 `6px`, 모달 반경 `10px`)에 맞춘다.
- **FR-3 (셸·상단바·사이드바 밀도 정렬)**: `AppLayout` 슬롯 구조와 `JobSidebar` `250px` 고정 폭을 유지하면서, 셸 계열 9종 화면(`AppLayout`·`HomePage`·`TopBar`·`JobSidebar` 등)의 상단바·본문·사이드바 여백(6~8px 단위 중심)과 제목/보조 문구 타이포 스케일을 통일한다.
- **FR-4 (비교·실행·이력 화면 표현 정렬)**: `CompareTable`·`CompareTree`·`HistoryView`의 표 머리글을 `28px`·`var(--bg)`·`12px`로, 본문 행을 `30px`로 통일한다(`CompareTable`/`CompareTree`의 `ROW_HEIGHT = 30` 및 `box-shadow: inset 0 -1px 0 var(--border)` 동기화 유지). `CompareView`·`RunView`·`RunStatsGrid` 등 비교·실행·이력 18종 화면의 배너·카드·요약 지표 톤과 여백을 일관되게 정렬한다.
- **FR-5 (리모트·설정·편집·보조 화면 표현 정렬)**: `OnboardingBanner`·`RcloneSetupPanel`·`RemoteConfigPanel`·`RemoteDeleteModal`·`SettingsPage` 등 19종 화면에서 자체 `.button`/`.badge` 규격 불일치를 공용 컴포넌트 규격에 맞추고, `RemoteConfigPanel.module.css:43`의 구식 fallback `#a66a00`을 제거하며, 배너·카드·`.testResult`/`.result` 3곳의 상태 톤과 컨테이너 `gap`·제목/보조 문구 타이포 스케일을 통일한다.
- **FR-6 (기능·셀렉터·가상 스크롤·Diff 불변 보존)**: 모든 화면의 조작 흐름, IPC 호출, `role`/접근성 이름/`id`/`aria-*`/`data-*` 속성(`#job-name`, `#job-source`, `#job-destination`, `#job-backup-dir`, `#job-title`, `#job-open-edit`, `#job-compare`, `#job-open-history`, `button[aria-pressed][data-tone]` 5개, `tbody tr[data-status]`, `[data-tone='empty']`, `[data-selected='true']`), `FileDiffModal`의 `ROW_HEIGHT = 22`·빗금 패턴·버튼 4개를 100% 보존한다.
- **FR-7 (라이트/다크/시스템 테마 3모드 일관성)**: `<html data-theme="light">`, `<html data-theme="dark">`, 시스템 기본(`prefers-color-scheme`) 3가지 테마 모드 모두에서 신규·수정된 토큰과 배너/배지/표/모달의 가독성과 대비를 유지한다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 (보안·아키텍처 불변)**: `AGENTS.md` 1장 안전 규칙을 준수한다. renderer에서 Node API 사용 금지, `contextIsolation`·`sandbox` 유지, `src/main`·`src/preload`·`src/shared/ipc-contract.ts` 수정 0건.
- **NFR-2 (의존성·라이선스 불변)**: `package.json`·`pnpm-lock.yaml`·`THIRD_PARTY_NOTICES.md` 변경 0건. 아이콘·폰트·UI 라이브러리(`@tanstack/react-virtual` 포함) 추가 금지, 유니코드 글리프(`▾▸→✕⋯`)·시스템 글꼴 유지.
- **NFR-3 (CSS 규약·포맷 준수)**: CSS Module + Cascade Layers(`base < components < layouts < pages`), 공용 `ZBC*` 접두, 페이지 CSS 중첩 들여쓰기, 공백 4칸·큰따옴표·LF(`pnpm run format:check` 통과)를 준수한다.
- **NFR-4 (접근성·키보드 포커스 보존)**: 모든 인터랙티브 요소의 `:focus-visible`(`outline: 2px solid var(--focus)`)과 스크린 리더 보조 클래스(`.srOnly`)를 유지하고, 상태색 변경 시 라이트/다크 모두에서 텍스트 가독성을 확보한다.
- **NFR-5 (환경·재현 기준)**: Windows x64(Electron)·pnpm 환경에서 `pnpm run check`·`pnpm run format:check`·`pnpm run test:e2e`(콘솔 오류 0건)·`pnpm run build:win`이 통과해야 한다. 시각 대조는 `pnpm run dev`로 확인한다.

## 6. 인터페이스 · 데이터 스키마
- **IPC · Store · Preload 계약 [확정 — 무변경]**: `src/shared/ipc-contract.ts`, `src/preload/`, `src/main/`, `src/stores/`의 타입·채널·상태 스키마는 변경하지 않는다.
- **CSS 커스텀 프로퍼티 스키마 (`src/components/themes/default.css`) [확정]**:
  - 기존 22토큰 명칭 유지: `--bg`, `--panel`, `--panel-2`, `--text`, `--muted`, `--border`, `--accent`, `--accent-text`, `--on-strong`, `--danger`, `--warning`, `--success`, `--accent-weak`, `--success-weak`, `--danger-weak`, `--warning-weak`, `--focus`, `--shadow`, `--radius`, `--gap`, `--font`, `--font-mono`.
  - 추가 토큰(라이트 / 다크 수동 / 시스템 다크 3블록):
    - `--same`: 라이트 `#7a8394` / 다크 `#9aa3b2`(가독성 대비 기준 조정 가능)
    - `--same-weak`: 라이트 `#eef0f4` / 다크 `#262b35`
    - `--radius-modal`: `10px` (`:root` 정의, 다크 상속)
- **DOM `data-*` 및 접근성 속성 계약 [확정 — 무변경]**:
  - `button[aria-pressed][data-tone]` 5개, `tbody tr[data-status]`, `[data-tone='empty']`, `[data-selected='true']`, `#job-name`, `#job-source`, `#job-destination`, `#job-backup-dir`, `#job-title`, `#job-open-edit`, `#job-compare`, `#job-open-history`, `getByRole("dialog")` 구조 유지.

## 7. 예외 · 엣지 케이스
- **가상 스크롤 행 높이 드리프트**: `CompareTable.tsx:37`·`CompareTree.tsx:45`(`ROW_HEIGHT = 30`) 및 `FileDiffModal.tsx:56`(`ROW_HEIGHT = 22`)의 JS 상수와 CSS `.row`/`td` 높이가 1px이라도 어긋나면 스크롤 오프셋이 틀어진다. 데이터 행 높이는 반드시 `30px`/`22px`로 고정하고, 테두리로 인한 높이 증가를 막기 위해 `box-shadow: inset 0 -1px 0 var(--border)` 패턴을 유지한다.
- **`CompareTable` sticky 헤더 높이 분리**: `.head th`를 `28px`로 조정할 때 `th, td` 공통 규칙의 `height: 30px`을 덮어쓰되 `td`와 `.row`의 `30px`은 영향받지 않도록 명시적으로 분리한다.
- **`FileDiffModal` E2E 직접 CSS 검증**: `FileDiffModal.module.css:134-140`의 `[data-mode="diff"] .rows .cell[data-tone="empty"]` `repeating-linear-gradient` 및 preview 모드 `none`과 모달 내 버튼 4개 구성은 E2E에서 직접 검증하므로 스타일·마크업을 훼손하지 않는다.
- **다크 모드 2중 블록 누락**: `default.css`는 `:root[data-theme="dark"]`(`33-53`)와 `@media (prefers-color-scheme: dark)`(`55-77`)에 토큰을 중복 정의하므로, 신규 토큰 추가 시 두 블록 모두에 빠짐없이 추가한다.
- **자체 `.button`/`.badge` 정리 시 E2E 깨짐**: `OnboardingBanner`·`RcloneSetupPanel`·`RemoteDeleteModal` 등에서 자체 스타일을 공용 규격으로 맞출 때 기존 버튼 텍스트·`role`·`aria-*`·`data-*` 속성이 바뀌지 않도록 CSS 중심(또는 동일 속성 유지)으로 수정한다.
- **참고 원본 접근 제한**: 현재 WSL 샌드박스에서 `/mnt/d/dev-Joy/rcloud`에 직접 접근할 수 없으므로, `intent.md`에 채집된 rcloud 기준 수치(본문 `13px/1.5`, 실사용 `12px`, 표 머리글 `28px`·행 `30px`, 사이드바 `250px`, 기본 radius `6px`·모달 `10px`, 상태쌍 4종, 유니코드 글리프 `▾▸→✕⋯`)를 확정 기준선으로 사용한다.

## 8. 수용 기준 (AC-n)
- **AC-1**: `src/components/themes/default.css`가 기존 22토큰 명칭을 모두 유지하면서 `--same` (`#7a8394`), `--same-weak` (`#eef0f4`), `--radius-modal` (`10px`) 및 다크 2블록 대응값을 정의하고, `<html data-theme="light|dark">` 및 시스템 다크 3모드에서 누락 토큰이 0건이다.
- **AC-2**: `src/components/ZBCModal.css`가 `var(--radius-modal)`(`10px`)과 `var(--shadow)`를 사용하고, `ZBCInput.css`·`ZBCTextarea.css`의 `[data-mono]`가 `12px`로 정렬되며, 공용 컴포넌트 11종 전체에 하드코딩된 구식 그림자/색상이 남지 않는다.
- **AC-3**: `AppLayout` 슬롯 구조와 `JobSidebar` `250px` 폭이 유지되고, `CompareTable`·`HistoryView`의 표 머리글이 `28px`·`var(--bg)`·`12px`, 본문 행이 `30px`(`CompareTable`/`CompareTree` `ROW_HEIGHT = 30` 일치)로 통일된다.
- **AC-4**: `RemoteConfigPanel.module.css`의 구식 fallback `#a66a00`이 제거되고, `OnboardingBanner`·`RcloneSetupPanel`·`RemoteDeleteModal`의 버튼/배지 및 배너·카드·`.testResult`/`.result` 톤과 화면별 타이포·여백 스케일이 일관되게 정렬된다.
- **AC-5**: `git diff --name-only` 기준으로 `src/main/`, `src/preload/`, `src/shared/`, `package.json`, `pnpm-lock.yaml`, `THIRD_PARTY_NOTICES.md` 변경이 0건이며, `ZBCTreeTable` 및 외부 의존성이 추가되지 않는다.
- **AC-6**: `pnpm run check`(typecheck + oxlint + eslint + 단위 테스트) 및 `pnpm run format:check`가 종료 코드 0으로 통과한다.
- **AC-7**: Windows 환경에서 `pnpm run test:e2e`(14개 spec 전체, renderer 콘솔 오류 0건) 및 `pnpm run build:win`이 성공한다.

## 9. 가정과 리스크
### 확정 결정 및 가정
- `D-01`: 참고 원본은 `D:\dev-Joy\rcloud`(UI만 참고) / 폐기 대안: 외부 디자인 시스템 도입.
- `D-02`: 기능 100% 보존·표현만 변경(IPC 계약·E2E 셀렉터·화면 흐름 불변).
- `D-03`: 우선순위 P2(active INT-004 후순위).
- `D-04`: 의존성·아이콘 라이브러리 신규 도입 금지, 기존 자산(`src/lib/virtual-rows.ts`·`use-virtual-rows.ts`, 유니코드 글리프) 재사용 / 폐기 대안: `@tanstack/react-virtual` 도입 후 `ZBCTreeTable` 이식.
- `D-05`: `ZBCTabs`·`ZBCToast`·`ZBCSelect` 유지 / 폐기 대안: rcloud 자체 탭 버튼으로 통합.
- **가정**: `rcloud` 저장소가 샌드박스 밖 경로이므로 `intent.md`에 채집된 rcloud 수치를 단일 기준선으로 삼으며, 필요 시 Windows `pnpm run dev` 실행 화면으로 시각 최종 대조한다.

### 리스크
| 리스크 | 영향 | 완화 방안 |
| :--- | :--- | :--- |
| 40개 `.module.css` 일괄 수정 중 특정 화면의 레이아웃 깨짐·오버플로우 | 높음 | 영역별(토큰→공용→셸→비교/실행/이력→리모트/설정) 단계적 수정 + 각 단계 후 `pnpm run check` |
| `CompareTable`/`CompareTree`/`FileDiffModal` 가상 스크롤 행 높이 불일치 | 높음 | `ROW_HEIGHT`(30/22) 및 `inset` 구분선 불변 체크, E2E 회귀 검증 |
| E2E 셀렉터(`data-tone` 5개, `data-status`, diff 빗금, 버튼 4개 등) 의도치 않은 변경 | 높음 | `.tsx` 마크업 수정 최소화(CSS 중심), `test:e2e` 14개 spec 전수 실행 |
| 다크 모드 수동/시스템 블록 간 토큰 불일치 | 중간 | `default.css` 3블록 동시 대조 검증 |

### 11범주 인계 대조표
| 범주 | `intent.md` 기록 위치 | `spec.md` 반영 | `plan.md` 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `## 배경 · 결정 · 참조` `- 원 요구:` | §1 | §2 | 통과 |
| ② 문제·영향 | `## 문제` | §1·§2 | §5 | 통과 |
| ③ 제안 결과 | `## 제안 결과` | §4·§8 | §3 | 통과 |
| ④ 영향 시스템·`경로:라인` | `## 영향 사용자 및 시스템` + `- 참조:` | §3 | §2 | 통과 |
| ⑤ 제약·금지·불변 계약 | `## 제약` | §5·§7 | §5 | 통과 |
| ⑥ 결정 `D-n`·근거·폐기 대안 | `- D-01:`~`- D-05:` | §9 | §5 | 통과 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` | §2 | §5 | 통과 |
| ⑧ 용어·표기·선호·기각 접근 | `- D-01`~`- D-05` 폐기 대안 + `## 미해결 질문` 확정 4건 | §6·§7 | §5 | 통과 |
| ⑨ 환경·재현 | `- 환경·재현:` | §5·§9 | §2·§4 | 통과 |
| ⑩ 미확정·가정 | `## 미해결 질문`(4건 확정)·`## 제약` | §9·§10 | §5 | 통과 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:` | §1·§9 | §3·§6 | 통과 |

- **새 세션 모의 독해 판정**: 통과 — 본 `spec.md`와 `plan.md`만으로 Stage 2 확정 결정 4건, rcloud 기준 수치, ±0행 검증 `경로:라인`, E2E 불변 조건, Step 1~6 실행·검증 절차를 누락 없이 재구성하고 구현을 수행할 수 있다.

## 10. 미해결 질문 (Open questions)
- 없음 (미확인 질문이 없습니다)
