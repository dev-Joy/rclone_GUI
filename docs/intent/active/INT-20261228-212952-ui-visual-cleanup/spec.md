# Spec: AI 특유의 장식 제거와 UI/UX 사용성 개선
- Intent: [INT-20261228-212952](intent.md) | Status: active | 작성일: 2026-12-28
- Intent updated_at: 2026-12-28T21:29:52+09:00

## 1. 개요
- **원 요구·출처**: "AI 특유의 디자인이 보여 왼쪽 border에만 색이 칠해졌다던가 그런 특유의 AI UI/UX를 제거하고 사용하기 좋게 UI/UX 개선할 방법이 있을까?" (대화 요청 2026-12-28). 질문 카드 4건에 답했고, 시안을 본 뒤 "바뀐 시안이 마음에 들어"라고 확인했다.
- **문제**: 장식과 약한 위계 때문에 중요한 경고와 주요 동작을 알아보기 어렵다. 왼쪽 색 띠 `border-left: 3px`가 CSS 18개 파일 25곳, 알약 모양 `border-radius: 999px`가 5곳, `font-size: 12px`가 155곳(14px 이상은 9곳)이다. 작업 '삭제'가 빨간 채움 버튼으로 늘 보이고, '보기' 선택 상자는 동작이 없다.
- **해결**: 공용 아이콘(`ZBCIcon`)과 알림(`ZBCNotice`)을 만들어 화면 전체의 강조를 줄이고, 작업 헤더의 버튼 순위를 정리한다.
- **기준 시안**: https://claude.ai/artifact/E6JwFxwkEdddEJ6XCekaS8 (비공개, `read_artifact`로 읽음). 현재/개선 전환, 화면 3개(비교 결과·실행 실패·삭제 확인). 파일·경로·수치는 예시다. 시안과 실제 코드·토큰이 다르면 실제 코드·토큰을 우선한다.

## 2. 범위 (In-scope / Out-of-scope)
- **In-scope**
  - 색 띠 25곳과 `border-left-color` 13줄, 사이드바 선택 띠 제거
  - 공용 컴포넌트 `ZBCIcon`, `ZBCNotice` 추가, `ItemMenu`에 구분선·위험 항목 추가
  - 작업 헤더·도구줄·비교 표·사이드바·상단 막대의 모양과 글자 위계
  - 실행 실패 화면의 '다시 비교' 버튼
  - 영향받는 E2E, `scripts/dev/drive-app.mjs`, 문서
- **Out-of-scope**
  - 화면 구조 재설계, 새 기능
  - 파일 내용 비교 화면의 diff 색·밑줄 표현(이 화면의 `↑`·`↓` 버튼 아이콘 교체만 포함)
  - 지금도 띠 없이 글자만 쓰는 다른 `role="alert"` 알림(예: `AutoHistoryModal.tsx`, `ExcludeLibraryPicker.tsx`, `WslPathHelper.tsx`, `ZBCField.tsx`). 모양이 어긋나는 것이 보이면 고치지 않고 보고만 한다.
  - `src/main`, `src/preload`, `src/shared`
  - `docs/images/demo.gif` 다시 찍기(옛 화면이 남는다 → 9장)

## 3. 영향 시스템 · 모듈 · 데이터
데이터·IPC·DB 영향은 없다. 라인은 HEAD dd260aa 기준이다. 접두 경로가 없는 파일은 `src/pages/`에 있다.

### 3.1 새로 만들거나 넓히는 공용 부품
| 파일 | 내용 |
| :--- | :--- |
| `src/components/ZBCIcon.tsx`·`.css` | 신규. 현재 `src`에 SVG는 0건이다 |
| `src/components/ZBCNotice.tsx`·`.css` | 신규. 현재 알림용 공용 컴포넌트는 없다 |
| `src/components/ZBC.css:10-20` | 새 CSS 2개를 `@import ... layer(components)`로 추가 |
| `ItemMenu.tsx:16-25`, `:103`, `:140-153` | 항목 타입, 높이 계산(항목당 32px), 렌더. 사용처는 `JobWorkspace.tsx:495-503`, `FileRowMenu.tsx:80-98` 두 곳 |

### 3.2 색 띠 25곳
| CSS (`border-left: 3px`) | 쓰는 곳 | 의미 | 처리 |
| :--- | :--- | :--- | :--- |
| `CompareView.module.css:18` | `CompareView.tsx:163` | 안내 | 알림 info |
| `CompareView.module.css:61` | `CompareView.tsx:168` | 오류 | 알림 danger(details 포함) |
| `ExcludeChangeConfirmModal.module.css:30` | `ExcludeChangeConfirmModal.tsx:80` | 경고 | 알림 warning |
| `ExcludeChangeConfirmModal.module.css:57` | `ExcludeChangeConfirmModal.tsx:106` | 목록 행 강조 | 띠만 제거. 행에 이미 있는 배지로 구분 |
| `DryRunSummary.module.css:14` | `DryRunSummary.tsx:44` | 결과 묶음 | 띠만 제거하고 중립 테두리 상자 유지 |
| `HomePage.module.css:27` | `HomePage.tsx:170` | 경고/오류 | `data-level`에 따라 알림 warning/danger |
| `JobEditor.module.css:39` | `JobEditor.tsx:349,355,362,440,635` | 경고/오류 | 알림 warning, `:355`만 danger |
| `JobActivityBar.module.css:14` | `JobActivityBar.tsx:48` | 진행 | 띠·테두리 제거. `--panel-2` 배경의 진행 줄 |
| `OnboardingBanner.module.css:14` | `OnboardingBanner.tsx:53,67,83` | 오류/안내 | 알림 danger/info(버튼 포함) |
| `PathField.module.css:36` | `PathField.tsx:154,159` | 성공/오류 | `data-state`에 따라 알림 success/danger |
| `PlanDriftModal.module.css:22` | `PlanDriftModal.tsx:66` | 차이 목록 | 띠·배경 제거한 일반 목록 |
| `RemoteAuthModal.module.css:75` | `RemoteAuthModal.tsx:264` | 경고 | 알림 warning |
| `RemoteBookmarksPanel.module.css:98` | `RemoteBookmarksPanel.tsx:137` | 성공/오류 | 알림 success/danger |
| `RemoteConfigEditor.module.css:32` | `RemoteConfigEditor.tsx:294` | 경고 | 알림 warning |
| `RemoteConfigPanel.module.css:101` | `RemoteConfigPanel.tsx:275` | 성공/오류 | 알림 success/danger |
| `DeleteConfirmModal.module.css:52` | `DeleteConfirmModal.tsx:133,196` | 삭제 경고 | 둘 다 알림 danger |
| `RemoteDeleteModal.module.css:67` | `RemoteDeleteModal.tsx:90` | 삭제 경고 | 알림 danger |
| `RemoteRenameModal.module.css:92` | `RemoteRenameModal.tsx:166,173,207` | 진행 경고/오류/동의 | 알림 warning/danger, 동의(`:207`)는 띠 없는 중립 테두리 상자 |
| `HistoryDetail.module.css:23` | `HistoryDetail.tsx:61` | 제목+결과 | 띠 제거, 상태 아이콘+기존 제목 글자 |
| `HistoryDetail.module.css:61` | `HistoryDetail.tsx:110` | 오류 | 알림 danger |
| `HistoryDetail.module.css:76` | `HistoryDetail.tsx:118,123` | 경고 | 알림 warning |
| `RunView.module.css:19` | `RunView.tsx:108` | 안내 | 알림 info |
| `RunView.module.css:33` | `RunView.tsx:82,120` | 진행/결과 | FR-9 |
| `RunView.module.css:73` | `RunView.tsx:114` | 시작 실패 | 알림 danger + '다시 비교' |
| `RunView.module.css:88` | `RunView.tsx:167,172` | 경고 | 알림 warning |

함께 지울 `border-left-color` 13줄: `HistoryDetail.module.css:28,34,39`, `HomePage.module.css:35`, `JobEditor.module.css:46`, `OnboardingBanner.module.css:20`, `PathField.module.css:43`, `RemoteBookmarksPanel.module.css:105`, `RemoteConfigPanel.module.css:107,113`, `RunView.module.css:39,44,49`.
사이드바 선택 띠: `JobSidebar.module.css:169`.

### 3.3 작업 화면과 나머지
- 헤더: `JobWorkspace.tsx:304-326`(편집 `:305`, 복제 `:308-315`, 삭제 `:316`, ⋯ `:319-326`), 메뉴 항목 `:264-274`, 삭제 확인 모달 `:509-528`
- 비교 시작: `JobWorkspace.tsx:130`(`compareCheck`), `:134`(`compareReason`), `:135`(`compareLabel`), `:227-230`(`h_Compare`). `RunView`를 그리는 곳은 `:450`, `:480`
- 띠 없는 알림 줄: `JobWorkspace.module.css:80-100`(`.notice`)
- 도구줄: `CompareToolbar.tsx:45`(`VIEW_OPTIONS`), `:48`(`f_NoopView`), `:73-84`(칩), `:88-97`('보기'), `:111-128`(트리/평면), `:131-146`(모두 펼치기/접기)
- 표: `CompareRow.tsx:131-132`(상태 배지), 행 높이 `CompareTable.tsx:37`·`CompareTree.tsx:45`의 `ROW_HEIGHT = 30`
- 문자 아이콘: `CompareTree.tsx:51,152`, `JobSidebar.tsx:252`, `CompareHead.tsx:52`, `FileDiffModal.tsx:491,500`, `JobWorkspace.tsx:325`, `src/components/ZBCModal.tsx:123`, `src/components/ZBCToast.tsx:132`
- 알약: `src/components/ZBCTabs.css:53`, `CompareToolbar.module.css:28,116,153`, `TopBar.module.css:22`
- 글자: `JobWorkspace.module.css:32`(제목 16px), `JobSidebar.module.css:28,30,85,87,209,229`, `TopBar.module.css:14`(자간)
- 테스트: `tests/e2e/smoke.spec.ts:185,194`(헤더의 복제를 직접 누름), `tests/e2e/compare-copy.spec.ts:47-49`(⋯ 메뉴)
- 확인 도구: `scripts/dev/drive-app.mjs:703,766,787,945`
- 문서: `docs/USER_GUIDE.md:115`, `docs/CHANGELOG.md`

## 4. 기능 요구사항 (FR-n)
- **FR-1 색 띠 제거 (R1)**: `src`의 CSS에 왼쪽 색 띠가 없다. 3.2의 25곳과 `border-left-color` 13줄을 표의 처리대로 바꾼다. 사이드바 선택 항목은 줄 전체 `--accent-weak` 배경으로 표시하고, 마우스를 올린 항목(`--panel-2`)과 구분된다.
- **FR-2 `ZBCIcon` (R6)**: 내장 SVG 선 아이콘 한 벌. 16px, `currentColor`, 장식용이라 `aria-hidden="true"`다. 외부 파일·라이브러리를 쓰지 않는다. 3.3의 문자 아이콘을 모두 바꾼다. 아이콘만 있는 버튼은 기존 접근성 이름(`작업 더 보기`, `알림 닫기` 등)을 유지한다.
- **FR-3 `ZBCNotice` (R2)**: 단계는 `info`/`success`/`warning`/`danger`다. 단계마다 아이콘 모양이 달라 색 없이도 구분된다.
  - `danger`만 `--danger-weak` 배경과 `--radius` 모서리를 갖는다. 나머지는 배경이 없다. 어느 단계도 테두리가 없다.
  - 본문 글자는 `--text`, 아이콘은 상태 색이다. 제목이 있으면 `danger`의 제목도 상태 색이다.
  - 본문에 버튼·`details`·여러 문단을 넣을 수 있다.
- **FR-4 알림 교체 (R2·R9)**: 3.2에서 '알림'으로 적은 곳과 `JobWorkspace`의 `.notice` 줄을 `ZBCNotice`로 바꾼다. 기존 `role`, `aria-live`, `id`, `data-kind`, `data-state`, `data-status`, `data-level`, 요소 종류(`output` 포함)와 문구를 유지한다. 파일·폴더 이름 충돌 줄(`data-level="danger"`)은 오류로 본다.
- **FR-5 필터·상태·전환 (R3)**
  - 칩은 아이콘+이름+개수로 보인다. 켠 칩은 `--panel-2` 배경, 끈 칩은 배경 없음·`--muted`다. 모서리는 4px다.
  - 표의 상태는 아이콘+상태 색 글자다. 문구는 `statusLabel`(`src/lib/compare-view.ts:78`) 그대로다. 이유 문구와 '부분 파일' 배지는 유지한다.
  - 트리/평면은 6px 모서리의 중립 전환 버튼, 모두 펼치기/접기는 테두리 없는 글자 버튼이다.
  - `ZBCTabs`의 개수 배지는 4px 모서리로 바꾼다.
- **FR-6 '보기' 제거 (R5)**: 라벨·선택 상자와 `VIEW_OPTIONS`, `f_NoopView`, 쓰지 않게 된 import를 지운다.
- **FR-7 작업 헤더 (R4)**: '편집'과 ⋯만 남긴다. 메뉴 순서는 복제 · 미리보기 실행 · 비교 명령 복사 · (동기화|복사) 명령 복사 · 구분선 · 작업 삭제…다.
  - 명령 복사 문구는 지금처럼 작업 종류에 따라 바뀐다(`JobWorkspace.tsx:273`).
  - 복제는 `dirty || busy`일 때 비활성이고 이유 문구(`:193`)를 title로 보인다. 삭제는 `busy`일 때 비활성이며 `--danger` 글자다.
  - '작업 삭제…'는 지금과 같은 확인 모달을 연다. 모달이 열리면 초점은 '취소'에 있고, 닫으면 ⋯ 버튼으로 돌아간다.
  - ⋯ 버튼의 title을 바뀐 내용에 맞춘다.
- **FR-8 `ItemMenu` 확장**: 항목에 구분선과 위험 표시를 선택적으로 줄 수 있다. 구분선은 `role="separator"`이고 키보드 이동에서 빠진다. 창 아래쪽 위치 보정에 구분선 높이를 더한다. `FileRowMenu`는 바뀌지 않는다.
- **FR-9 실행 결과 화면 (R8)**
  - 진행과 성공·부분·취소 결과는 상자 없이 상태 아이콘+기존 제목으로 보인다. 실패(`failed`)·차단(`blocked`) 결과는 제목·원인·시작 시각이 `danger` 알림 안에 있다.
  - 실제 실행의 실패·차단 결과와 시작 실패(`RunView.tsx:113-117`)에 '다시 비교' 버튼을 둔다. 미리보기(`kind="preview"`)와 성공·부분·취소에는 두지 않는다.
  - 버튼은 상단 비교 버튼과 같은 조건·이유·동작(`compareCheck`, `compareReason`, `h_Compare`)을 prop으로 받아 쓴다. 시작할 수 없으면 비활성이고 이유를 title로 보인다.
  - 이전 실행의 경고(`:167`, `:172`)는 `danger` 상자 밖의 `warning` 알림이다.
- **FR-10 글자 위계 (R7)**: 작업 제목 18px, 사이드바 경로·하위 문구·묶음 제목 12px, `JobSidebar`·`TopBar`의 `letter-spacing` 제거. 사이드바와 작업 제목의 동기화/복사 표시는 배지 대신 보조 글자로 쓴다. 예약·미등록·remote 없음 배지는 유지한다.
- **FR-11 상단 rclone 상태 (R7)**: 알약 대신 글자 버튼이다. 누르면 설정이 열리고, 문제가 있으면 아이콘+`--danger` 글자로 보인다.
- **FR-12 확인 도구·문서**: `drive-app.mjs`의 네 곳을 메뉴를 여는 방식으로 고친다. `:703`은 메뉴를 연 상태에서 복제가 실제로 있고 비활성인지 확인한다(빈 목록이 통과하지 않게). `USER_GUIDE.md:115`, `CHANGELOG.md`, 옛 구성을 설명하는 주석 `JobWorkspace.tsx:2`, `ItemMenu.tsx:4`를 고친다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 안전**: AGENTS.md 1장을 유지한다. 실행·삭제 판정, 비교 시작 조건, main·IPC를 바꾸지 않는다.
- **NFR-2 의존성**: `package.json`의 의존성을 추가하지 않는다.
- **NFR-3 접근성**: role, `aria-live`, `aria-pressed`, `aria-expanded`, `aria-current`, 키보드 초점 표시를 유지한다. 상태를 색만으로 알리지 않는다.
- **NFR-4 테마**: 라이트·다크·시스템 테마에서 읽힌다. 새 색 값 없이 기존 토큰을 쓴다.
- **NFR-5 규칙**: AGENTS.md 4.3~4.5(ZBC 접두사, `ZBC.css` `@import`, CSS layer).
- **NFR-6 표**: 행 높이 30px를 유지해 가상 스크롤 위치가 어긋나지 않는다. 행마다 그리는 아이콘은 가볍게 만든다(상태·효과 없음).
- **NFR-7 환경**: `test:e2e`와 `build:win`은 Windows PowerShell에서 실행한다.

## 6. 인터페이스 · 데이터 스키마
데이터 스키마·IPC 변경은 없다. 아래 이름은 초안이며 뜻이 같으면 구현 중 바꿀 수 있다.
```ts
type typZBCIconName = "add" | "change" | "delete" | "same" | "error" | "warning"
    | "success" | "info" | "folder" | "chevronDown" | "chevronRight"
    | "sortAsc" | "sortDesc" | "arrowUp" | "arrowDown" | "more" | "close";
interface itfZBCIconProps { name: typZBCIconName }

type typZBCNoticeTone = "info" | "success" | "warning" | "danger";
// as로 p·div·output·section을 고르고 id·role·aria-*·data-*는 최상위 요소에 그대로 넘긴다
interface itfZBCNoticeProps { tone: typZBCNoticeTone; as?: "p" | "div" | "output" | "section"; title?: ReactNode; children?: ReactNode }

interface itfItemMenuEntry { /* 기존 항목 유지 */ danger?: boolean; separatorBefore?: boolean }

interface itfRunViewProps { /* 기존 job, kind 유지 */
    recompare?: { disabled: boolean; reason: string | null; onSelect: () => void } }
```
- **확정**: 알림 단계 이름은 `danger`로 통일하되, 화면이 쓰는 기존 `data-level="error"` 값은 바꾸지 않는다.
- **확정**: 문장·title 속 화살표(`→`, `↔`)와 경로 사이의 `→`, `+ 새 작업`의 `+`, 빈 값 `—`는 글자로 둔다.
- **유지할 테스트 계약**: `button[aria-pressed][data-tone]` 5개와 이름(라벨+개수), group 이름 "보기 방식", `모두 펼치기`/`모두 접기`, menu 이름 "작업 더 보기", `[data-kind="stale"]`, `[data-state="ok"]`, `#compare-empty-dirs-unsupported`, `#run-delete-diagnostic`, `#history-delete-diagnostic`, `#job-preview-notice`, `[aria-current="true"]`, 결과 제목의 정확한 문구.

## 7. 예외 · 엣지 케이스
- **폐기한 접근**: 연한 배경 상자, 옅은 회색 테두리 상자(D-02), rcloud 모양 우선(D-04).
- **`recompareDrift`를 쓰지 않는다**: `driftNotice`가 null이면 아무 일도 하지 않는다(`src/stores/run-store.ts:176-177`). 안내 창을 닫은 뒤의 '다시 비교'가 먹통이 된다. `PlanDriftModal`의 기존 동작은 그대로 둔다.
- **비교를 시작하면** 실행 결과 자리가 비교 화면으로 바뀐다(`src/lib/job-steps.ts:242`). 지금과 같은 동작이다.
- **결과 제목**은 E2E가 `getByText(..., { exact: true })`로 찾으므로 같은 요소에 글자를 더하지 않는다. 아이콘은 글자가 없어 영향이 없다.
- **버튼 이름 중복**: 상단 버튼도 비교한 뒤에는 '다시 비교'다. 새 버튼에 `id="run-recompare"`를 준다.
- **메뉴에서 삭제를 고를 때**: 메뉴는 닫히면서 ⋯로 초점을 돌려주고(`ItemMenu.tsx:71`) 이어 모달이 열린다. 순서가 어긋나면 모달 밖에 초점이 남으므로 E2E로 확인한다.
- **메뉴가 좁은 창 아래쪽에서 열릴 때** 마지막 항목 '작업 삭제…'가 잘리지 않아야 한다.
- **같은 상태의 다른 단계**: `blocked`가 실행 화면에서는 danger, 기록 상세에서는 warning이다. 기록 상세의 단계는 바꾸지 않는다.
- **긴 문구·경로**: 알림 안에서 줄바꿈하고 아이콘은 첫 줄에 맞춘다.
- **안전 문구**: 삭제 확인의 경고 문구, 확인란 2개, 버튼 활성 조건은 그대로다.

## 8. 수용 기준 (AC-n)
- **AC-1 (FR-1)**: `rg -n "border-left(-color)?:.*(3px|--accent|--success|--warning|--danger)" src -g "*.css"`와 `rg -n "inset 3px" src -g "*.css"`가 0건이다. 같은 검사가 단위 테스트에 있다.
- **AC-2 (FR-2)**: `src`의 화면 출력 문자열에 `📁 ▾ ▸ ▲ ▼ ⋯`가 0건이고 `FileDiffModal`의 이동 버튼과 모달·토스트 닫기가 SVG다(title 속 `Alt+↑` 안내는 유지). 단위 테스트가 모든 아이콘 이름이 `aria-hidden` SVG로 그려지는지 확인한다.
- **AC-3 (FR-3)**: 단위 테스트가 네 단계의 아이콘이 서로 다르고 `id`·`role`·`data-*`가 최상위 요소로 전달되는지 확인한다.
- **AC-4 (FR-4)**: 6장의 테스트 계약을 쓰는 기존 E2E가 선택자 수정 없이 통과한다(복제 위치 변경은 예외).
- **AC-5 (FR-5·6)**: 칩·트리·펼치기 E2E가 통과하고 `compare-view`·`VIEW_OPTIONS`·`f_NoopView`가 `CompareToolbar.tsx`에 없다. `999px`는 `src`의 CSS에서 0건이다.
- **AC-6 (FR-7·8)**: E2E가 헤더에 '복제'·'삭제' 버튼이 없고, 메뉴 항목이 FR-7 순서로 있으며, 구분선이 키보드 이동에서 빠지는지 확인한다.
- **AC-7 (FR-7)**: E2E가 메뉴 → '작업 삭제…' → 확인 모달의 '취소' 초점 → Esc → ⋯ 초점을 확인하고, 작업이 남아 있음을 확인한다.
- **AC-8 (FR-9)**: E2E가 실제 실행 실패 또는 차단 결과에서 `#run-recompare`를 눌러 비교가 시작되는지 확인한다. 성공 결과에는 버튼이 없다.
- **AC-9 (FR-10·11)**: 작업 제목의 계산된 글자 크기가 18px이고 `letter-spacing`이 `JobSidebar`·`TopBar` CSS에서 0건이다. rclone 상태를 누르면 설정이 열린다.
- **AC-10 (FR-12)**: `node --check scripts/dev/drive-app.mjs`가 통과하고, Windows에서 이 도구를 실행했을 때 바뀐 네 곳의 단계가 통과한다.
- **AC-11 (NFR-1·2)**: `git diff dd260aa --name-only -- src/main src/preload src/shared pnpm-lock.yaml`이 0건이고 `package.json`의 의존성 항목이 같다.
- **AC-12 (NFR-4)**: 비교 결과·실행 실패·삭제 확인·설정 화면을 라이트와 다크로 캡처해 글자가 읽히고 겹치거나 잘리지 않는지 확인한다.
- **AC-13 (전체)**: `check`, `format:check`, `test:e2e`(콘솔 오류 0), `build:win`이 통과한다.

## 9. 가정과 리스크
- **결정**
  - D-01: 범위는 모양+버튼 위계. 근거: 색 띠는 모양 문제지만 버튼 문제는 배치까지 바꿔야 풀린다. 폐기: 모양만, 화면 구조까지 재설계.
  - D-02: 알림은 아이콘+글자 중심. 근거: 색 면적을 줄여야 심각한 오류가 눈에 띈다. 폐기: 연한 배경 상자, 옅은 회색 테두리 상자.
  - D-03: 시안 확인 후 등록. 폐기: 바로 등록, 정리만.
  - D-04: rcloud 모양(INT-008·INT-011)과 충돌하면 사용성 우선. 폐기: rcloud 모양 우선.
  - D-05: 한 intent로 묶음. 근거: 공용 아이콘·알림 컴포넌트 의존과 같은 파일 변경(④③). 폐기: 알림/버튼/아이콘별 분리.
  - S-01(명세): "삭제 확인 모달은 그대로"는 절차·확인란·문구 기준이다. 승인된 시안대로 경고 모양은 바꾼다.
  - S-02(명세): 삭제 관련 경고(`DeleteConfirmModal`, `RemoteDeleteModal`)는 지금의 warning 색 대신 danger 배경을 쓴다. intent R2의 "오류와 삭제 경고만 연한 배경"에 따른다.
- **가정**: 단위 테스트 환경은 `node`(`vitest.config.mts:16`)라 DOM이 없다. 컴포넌트 확인은 이미 있는 `react-dom/server`로 하고, 초점·클릭은 E2E로 확인한다.
- **리스크**
  - 경고의 배경을 없애 놓칠 수 있다 → 아이콘과 상태 색을 유지하고, 삭제·오류에만 배경을 써 대비를 만든다.
  - 25곳 교체 중 `role`·`id`가 빠질 수 있다 → 기존 E2E 선택자를 바꾸지 않고 통과시킨다(AC-4).
  - README의 `docs/images/demo.gif`는 옛 화면으로 남는다 → 완료 보고에 적는다.
- **환경·재현**: 저장소 HEAD dd260aa. 작업을 골라 비교하면 칩·'보기'·표 상태를, 실패한 실행을 열면 색 띠와 겹친 경고를 볼 수 있다.

### 11범주 인계 대조표
| 범주 | intent 기록 위치 | spec 반영 | plan 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `- 원 요구:` | §1 | §2 | 기록 |
| ② 문제·영향 | `## 문제` | §1·§2 | §5 | 기록 |
| ③ 제안 결과 R1~R9 | `## 제안 결과` | §4·§8 | §3 | 기록 |
| ④ 영향 시스템·`경로:라인` | `## 영향`·`- 참조:` | §3 | §2 | 기록 |
| ⑤ 제약·금지 | `## 제약` | §5·§7 | §5 | 기록 |
| ⑥ 결정 D-01~D-05 | `- D-0n:` | §9 | §5 | 기록 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` | §2 | §5 | 기록 |
| ⑧ 용어·표기·기각 접근 | `- D-0n:` 폐기 대안 | §6·§7·§9 | §5 | 기록 |
| ⑨ 환경·재현 | `- 환경·재현:` | §5·§9 | §2·§4 | 기록 |
| ⑩ 미확정·가정 | `## 미해결 질문` | §9·§10 | §5 | 해당 없음(미해결 0건) |
| ⑪ 다음 단계·인계 | `- 인계 지시:` | §1·§9 | §3·§6 | 기록 |

- 모의 독해: 통과 — 새 세션이 두 문서만으로 바꿀 위치, 각 띠의 처리, 지킬 테스트 계약, 검증 명령을 정할 수 있다.

## 10. 미해결 질문 (Open questions)
- 없음
