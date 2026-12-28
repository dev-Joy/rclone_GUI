# Spec: 파일 내용 비교 화면을 좌우 독립 패널과 본문 글자 강조로 개선
- Intent: [INT-20261228-124122](intent.md) | Status: active | 작성일: 2026-12-28
- Intent updated_at: 2026-12-28T12:41:22+09:00

## 1. 개요
- **원 요구·출처**: "파일 비교하는 부분 해당 UI 참고해" (2026-12-28 대화 요청, WinMerge 형태 좌우 비교 뷰어 스크린샷 첨부. 스크린샷 속 실제 경로는 AGENTS.md 1.4에 따라 기록하지 않음).
- **문제**: 동기화 전에 변경 파일을 검토하는 앱 사용자(작성자 본인)가 INT-010 뷰어에서 좌우를 나란히 읽기 어렵다.
  - (a) 오른쪽 열의 시작 위치가 줄마다 다르다(CSS 정적 확인, 실행 측정은 안 함).
  - (b) 줄 안 어느 글자가 다른지는 선택한 줄의 하단 비교에서만 보인다.
  - (c) 머리글이 양쪽 모두 같은 상대 경로라 어느 폴더의 언제 파일인지 모른다.
  - (d) 차이 수·줄 번호·인코딩이 툴바와 하단에 흩어져 있다.
- **해결 방향**: `FileDiffModal`의 화면 구조만 바꾼다. 좌우를 50:50 패널로 고정하고, 본문 글자 강조·쪽별 머리글·상태 표시줄·공유 가로 스크롤을 넣는다.
- **다음 단계**: 이 문서와 `plan.md`를 근거로 구현까지 진행한다(사용자 확정). Tier 2.
- **관련 intent**: INT-009, INT-010

## 2. 범위 (In-scope / Out-of-scope)
- **In-scope**: R1 본문 글자 강조, R2 좌우 독립 패널, R3 전체 경로·수정 시각, R4 하단 상태 표시줄, R5 좌우 함께 가로·세로 스크롤. diff가 아닌 분기(한쪽 미리보기·상한 초과·같음)에도 같은 머리글과 패널 구조를 쓴다.
- **Out-of-scope**: 편집·병합·저장, 3-way, 문법 강조, 줄 짝짓기 알고리즘 변경, 별도 창, 원본 도구의 메뉴·아이콘 복제.
- **전제**: 읽기 전용(D-04). main·preload·IPC·`command-builder.ts`·전송 경로 변경 0, 신규 의존성 0.

## 3. 영향 시스템 · 모듈 · 데이터
| 경로:라인 | 확인한 사실 | 변경 |
| :--- | :--- | :--- |
| `src/pages/FileDiffModal.module.css:95-100` | `.row`가 `width: max-content; min-width: 100%; height: 22px` | 50:50 격자로 교체 |
| `src/pages/FileDiffModal.module.css:118-123` | `.cell`이 `flex: 1 0 auto`, `white-space: pre` | 고정 폭 칸 + 안쪽 글자 요소 |
| `src/pages/FileDiffModal.tsx:87-131` | `DiffRows`: 스크롤 요소 1개(`aria-label="줄 비교"`, `attachRef`), 행마다 `data-selected`, 칸마다 `data-tone` | 스크롤 요소·속성은 유지하고 안쪽 구조 변경 |
| `src/pages/FileDiffModal.tsx:134-145` | 하단 비교의 다른 구간은 `mark` | 유지 |
| `src/pages/FileDiffModal.tsx:210-215` | 선택 행만 `diffChars` 계산 | 행별 캐시로 교체 |
| `src/pages/FileDiffModal.tsx:219-220,324` | "차이 n곳 중 k"를 툴바에 표시 | 상태 표시줄로 이동 |
| `src/pages/FileDiffModal.tsx:328,330` | 원본·대상 머리글이 모두 `target.path` | 쪽별 전체 경로·수정 시각 |
| `src/pages/FileDiffModal.tsx:400-406,416-422` | 줄 수·인코딩 문구를 분기마다 따로 표시 | 상태 표시줄 하나로 합침 |
| `src/pages/FileDiffModal.tsx:425-447` | 비-diff 분기의 머리글·안내·행 | 같은 패널 구조 적용 |
| `src/pages/CompareView.tsx:37-39,58` | `job`을 props로 받음(`job.source`·`job.destination`) | 읽기만 함 |
| `src/pages/CompareView.tsx:81-84,134,221` | 모달 상태 `{ key, target }`, 여는 함수 `h_OpenDiff`, 모달 렌더 | 상태에 머리글 값 추가 |
| `src/lib/file-diff-view.ts:32-44,192-196` | `itfDiffView`, `encodingNote`는 EUC-KR일 때만 채움 | `encodingText`로 교체, 순수 함수 추가 |
| `src/lib/use-virtual-rows.ts:14-27,51-54` | 스크롤마다 `top`·`height`만 돌려줌 | 반환값에 `scrollLeft`·`viewportWidth` 추가 |
| `src/shared/types/compare.ts:24-28,35-36` | 쪽별 `path`·`modTimeMs`, 없는 쪽은 null | 읽기만 함 |
| `src/shared/types/compare.ts:81` | 비교 결과에 `jobRev`가 있음 | 읽기만 함 |
| `src/shared/path-utils.ts:157,409-425` | `parsePath(raw: string)`, `joinRootRelative(root: itfParsedPath, rel)`(잘못된 상대 경로면 던짐) | 재사용 |
| `src/shared/format.ts:60-63` | `formatModTime`, null이면 "—" | 재사용 |
| `src/shared/text-diff.ts:33,352-403` | `CHAR_DIFF_MAX_CHARS = 2000`, `diffChars` | 재사용 |
| `src/main/services/compare-service.ts:262-281` | 작업 `rev`·설정·제외 패턴이 비교 때와 다르면 캐시를 지우고 null | 변경 없음 |
| `src/main/services/file-diff-service.ts:172-178` | 비교 결과가 없으면 `PLAN_STALE` | 변경 없음 |

- 문서: `docs/CHANGELOG.md` 한 줄, `docs/specs/MVP_SPEC.md:203-204`(인코딩 문구·화면 설명).
- 테스트: `tests/unit/file-diff-view.test.ts`, `tests/e2e/compare-diff.spec.ts`.
- 바꾸지 않는 것: `src/shared/types/file-diff.ts`, `src/components/themes/default.css`(새 토큰 없음), `CompareRow.tsx`·`FileRowMenu.tsx`.
- 데이터·DB·설정 변경: (해당 사항 없음)

## 4. 기능 요구사항 (FR-n)
- **FR-1 본문 글자 강조(R1)**: `changed` 줄은 다른 구간만 `var(--danger)`, 같은 구간은 기본 글자색이다. `delete`·`insert` 줄은 전체가 `var(--danger)`다. 세 tone의 배경은 지금처럼 `var(--danger-weak)`다. 다른 구간은 `mark`가 아닌 `span`(`data-diff="true"`)으로 감싼다.
- **FR-2 공백 차이 표시(R1)**: 공백 문자(스페이스·탭 등)로만 된 다른 구간에는 `box-shadow: inset 0 -2px 0 var(--danger)` 밑줄을 더한다(`data-ws="true"`). 글자 폭이 변하는 굵기·여백은 쓰지 않는다.
- **FR-3 글자 비교 계산**: `diffChars`는 화면에 그리는 `changed` 행만 계산하고 행 번호별로 캐시한다. 하단 비교도 같은 결과를 쓴다. 파일을 다시 열면 캐시도 새로 만든다.
- **FR-4 좌우 패널(R2)**: 원본·대상 패널을 같은 너비로 고정하고 각각 테두리를 둔다. 패널 사이 간격은 8px이다. 모든 행에서 오른쪽 패널의 시작 x가 같다. 행 높이는 22px이다.
- **FR-5 함께 스크롤(R5)**: 세로·가로 모두 스크롤 요소 하나(`aria-label="줄 비교"`)가 맡아 좌우가 항상 같은 위치에 있다. 가로 스크롤바는 그 요소의 아래쪽에 있어 세로 위치와 무관하게 조작할 수 있다.
- **FR-6 가로 범위(R5)**: 보이는 행이 아니라 전체 행의 최대 표시 폭으로 정하므로 세로로 스크롤해도 범위가 변하지 않는다. 가장 긴 줄의 끝까지 볼 수 있고, 모든 줄이 패널 안에 들어가면 가로 스크롤이 없다.
- **FR-7 줄 번호**: 가로로 스크롤해도 양쪽 줄 번호는 제자리에 보인다.
- **FR-8 패널 머리글(R3)**: 패널마다 "원본"/"대상", 그 쪽 전체 경로, 수정 시각을 보인다.
  - 경로는 `entry.source.path`/`entry.dest.path`를 `parsePath`→`joinRootRelative`로 루트와 합친다. 루트 해석이 실패하거나 던지면 그 쪽 상대 경로를 보인다.
  - 수정 시각은 비교 시점 값(D-06)을 `formatModTime`으로 보이고, null이면 "—"다.
  - 긴 경로는 말줄임표로 줄이고 `title`에 전체를 넣는다.
  - 파일이 없는 쪽은 경로·시각 대신 "파일 없음"을 보인다. 기존 안내 문구("대상에 없음 — …" 등)는 패널 안에 그대로 둔다.
- **FR-9 머리글 고정**: 머리글 값은 모달을 여는 시점에 한 번 만들고 그 뒤 작업이 저장돼도 바꾸지 않는다. 내용 응답이 성공한 뒤에만 그린다. 여는 시점에 `shown.jobRev !== job.rev`면 루트를 쓰지 않고 상대 경로로 만든다.
- **FR-10 비-diff 분기**: 한쪽 미리보기·상한 초과·같음에도 FR-4~FR-8의 머리글·패널·스크롤을 쓴다. 이 분기에서는 글자 강조·빗금·줄 선택·위치 막대·툴바·하단 비교가 없다(지금과 같음).
- **FR-11 상태 표시줄(R4)**: 모달 맨 아래 한 줄에 항목을 각각 별도 `span`으로 보인다.
  - 순서: `차이 n곳 중 k` → `선택 줄: 원본 a · 대상 b`(줄이 없는 쪽은 `-`) → `n줄 추가, m줄 삭제, k줄 변경` → `인코딩: 원본 UTF-8 · 대상 EUC-KR`(BOM이 있으면 `UTF-8(BOM)`, 텍스트로 읽은 쪽만).
  - 툴바에는 이전/다음 차이 단추만 남긴다(같은 문구를 두 번 쓰지 않음).
  - 비-diff 분기는 인코딩만 보이고, 텍스트로 읽은 쪽이 없으면 상태 표시줄을 그리지 않는다.
- **FR-12 기존 동작 유지**: 위치 막대, 이전/다음 차이, Alt+↑/↓, ↑/↓, 하단 2줄 비교, 빗금, 첫 차이 자동 선택, 2MB 상한·바이너리·한쪽 미리보기·상한 초과 분기.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 안전**: main·preload·IPC·`command-builder.ts`·전송 경로 diff 0줄, `package.json` 의존성 변경 0. 읽기 전용 유지(모달 단추는 닫기·이전·다음·위치 막대 4개).
- **NFR-2 경로 비노출**: 전체 경로는 화면(글자·`title`)에만 쓴다. 로그·오류 문구·fixture에 남기지 않는다(AGENTS.md 1.4). E2E 로그에도 경로를 출력하지 않는다.
- **NFR-3 성능**: 22px 가상 목록을 유지한다. 전체 행을 훑는 폭 계산은 응답당 1회만 한다.
- **NFR-4 공용 훅 호환**: `useVirtualRows`는 반환값 2개를 더할 뿐 인자와 기존 반환값은 그대로다. `src/pages/CompareTable.tsx:46`·`src/pages/CompareTree.tsx:80`은 고치지 않는다.
- **NFR-5 테마**: 색은 기존 테마 토큰만 쓴다. 라이트·다크 모두 적용된다.
- **NFR-6 환경**: Windows Electron 앱. 창 최소 960×640(`src/main/window.ts:24-25`)에서도 머리글·상태 표시줄이 모달 안에 들어온다.

## 6. 인터페이스 · 데이터 스키마
### 6.1 함수·타입 (이름은 초안, 역할은 확정)
```ts
// src/lib/file-diff-view.ts (순수 함수, DOM 의존 없음)
export interface itfDiffHeaderSide { path: string; modTimeText: string }
export interface itfDiffHeader { left: itfDiffHeaderSide | null; right: itfDiffHeaderSide | null } // null = 파일 없음
export function buildDiffHeader(
    roots: { source: string; destination: string } | null, // null이면 상대 경로로 표시
    entry: itfDiffEntry,
): itfDiffHeader;

/** 행 번호별 글자 비교. changed가 아니거나 두 줄이 같으면 null */
export function createCharDiffCache(rows: readonly itfDiffRow[]): (row: number) => itfCharDiff | null;

export interface itfCharMetrics {
    narrow: number; // 0x20~0x7E 한 글자
    widthOf: (char: string) => number; // 그 밖의 코드포인트(제어 문자 포함)
}
/** 폭을 재야 할 서로 다른 글자(0x20~0x7E·탭 제외). U+FE0F가 있으면 "\u{1F600}"로 바꿔 넣는다 */
export function collectWideChars(rows: readonly itfDiffRow[]): string[];
/** 전체 행의 최대 표시 폭(px). U+FE0F는 widthOf("\u{1F600}")로 세고, 결과는 30_000_000으로 자른다 */
export function maxTextWidth(rows: readonly itfDiffRow[], metrics: itfCharMetrics): number;

// itfDiffView: encodingNote를 encodingText로 교체
// useVirtualRows 반환값: scrollLeft: number, viewportWidth: number(clientWidth) 추가
// FileDiffModal props: header: itfDiffHeader | null 추가
```
- `itfFileDiffTarget`은 바꾸지 않는다. `CompareView`의 `h_OpenDiff`가 `shown.entries`에서 항목을 찾아 머리글을 만들고 `{ key, target, header }`로 저장한다.

### 6.2 DOM 방식 비교와 선택
| 후보 | 방식 | 판정 |
| :--- | :--- | :--- |
| A | 세로 스크롤 요소 아래에 가로 스크롤 전용 막대를 따로 두고 값을 옮김 | 기각 — 휠·방향키를 직접 이어 줘야 하고 포커스 지점이 하나 늘어남 |
| B | 패널마다 `overflow-x` | 기각 — 막대가 긴 내용의 맨 아래에 있어 항상 조작할 수 없음 |
| C | 세로 스크롤 요소 2개를 동기화 | 기각 — 위치가 어긋날 수 있고 스크롤 요소 1개 전제가 깨짐 |
| **D** | 스크롤 요소 1개 + 가로로 고정된 판(sticky) + 글자만 이동 | **선택** — 기본 스크롤바·휠·←/→가 그대로 동작함 |

```text
.rows  (스크롤 요소, aria-label="줄 비교", attachRef, overflow: auto, 자체 border·radius 없음)
└ .canvas  display: flex; width: calc(100% + var(--extra)); min-height: 100%   ← --extra·--scroll-x를 여기에만 준다
  └ .sheet  position: sticky; left: 0; flex: none; width: calc(100% - var(--extra))
    │        ::before / ::after = 왼쪽 / 오른쪽 패널 테두리 틀
    ├ 위 여백(padTop)
    ├ .row [data-selected]  display: grid; 두 칸 minmax(0, 1fr); column-gap: 8px; height: 22px  (memo 컴포넌트)
    │  ├ .side(왼쪽)  격자 48px + minmax(0, 1fr): .lineNo + .cell[data-side="left"][data-tone]
    │  └ .side(오른쪽)  같은 격자: .lineNo + .cell[data-side="right"][data-tone]
    │       └ .cellText  display: block; width: max-content; transform: translateX(calc(-1 * var(--scroll-x)))
    └ 아래 여백(padBottom)
```
- `--extra`는 넘치는 폭 `최대 글자 폭 + 줄 번호 48px + 좌우 여백 16px - (viewportWidth - 8px) / 2`가 0보다 클 때만 `ceil(값) + 1`px(최대 30,000,000px)이고, 그 밖에는 `0px`다. `viewportWidth`가 0인 첫 렌더에서도 `0px`로 두어 불필요한 가로 스크롤바가 생기고 남는 것을 막는다.
- 패널 테두리는 칸의 border가 아니라 `.sheet`의 `::before`·`::after` 틀(너비 `calc((100% - 8px) / 2)`, `pointer-events: none`)로 그린다. 글자 칸 너비를 줄이지 않으므로 위 식에 테두리 항이 없다. `.canvas`의 `min-height: 100%`로 줄이 적어도 틀이 보이는 영역 끝까지 이어진다.
- `.cellText`는 `display: block`이어야 한다(inline 요소에는 `transform`이 적용되지 않음). `will-change`는 쓰지 않는다.
- 행은 memo 컴포넌트로 분리한다. 행 클릭 함수(`useCallback`)와 글자 비교 캐시 함수(`useMemo`, `[rows]`)는 참조를 고정해 가로 스크롤 때 행을 다시 렌더하지 않는다.
- `--scroll-x`는 훅의 `scrollLeft`다. `.cell`은 `overflow: clip`(글자 선택·찾기로 칸이 따로 스크롤되지 않게 함).
- 머리글은 `.rows` 밖 위쪽에 둔다(안에 두면 `scrollTop`과 22px 행 계산이 어긋남). 행이 있고 `viewportWidth`가 0보다 크면 너비를 `viewportWidth`에 맞춰(그 밖에는 auto) 세로 스크롤바 폭만큼 어긋나지 않게 하고, diff에서는 위치 막대 폭(10px)과 간격(8px)만큼 왼쪽을 비운다. 두 칸의 비율과 간격은 행과 같다.
- 상태 표시줄은 `<p>`가 아니라 `<div>`로 그린다(모달 공용 규칙 `.zbcModalContent p`의 여백을 피함).

### 6.3 최대 표시 폭 계산
- 응답당 1회, `FileDiffBody`의 `useLayoutEffect`(`[rows]`)에서 `.rows` 안에 숨긴 `div`(`position: absolute; visibility: hidden; white-space: pre`)를 붙여 실제 글꼴로 잰다. 재고 나면 바로 제거하고 결과를 state에 넣는다.
- 0x20~0x7E 글자는 "0" 100개 폭의 1/100(`narrow`)을 쓴다. 그 밖의 글자는 `collectWideChars`가 모은, 파일에 실제로 나온 글자마다 `inline-block` `span`의 `getBoundingClientRect().width`를 쓴다.
- 비ASCII 글자를 한 가지 최댓값으로 세지 않는다. 패널에 들어가는 한글·괘선 줄에도 가로 스크롤이 생기고(FR-6 위반), 이모지보다 넓은 글자는 끝이 잘리기 때문이다. canvas `measureText`도 쓰지 않는다. DOM과의 반올림 차이가 긴 줄에서 쌓인다.
- 탭은 8칸(`narrow * 8`) 단위 다음 탭 위치까지로 센다. 남은 폭이 반 칸(`narrow / 2`)보다 좁으면 그다음 탭 위치로 센다. 서로게이트 쌍은 한 글자로 센다.

## 7. 예외 · 엣지 케이스
| 상황 | 동작 |
| :--- | :--- |
| `PLAN_STALE`·읽기 요청 실패 | 지금처럼 오류 문구만 보이고 머리글·상태 표시줄은 그리지 않는다 |
| 모달이 열린 뒤 작업 저장 | 연 시점의 머리글을 유지한다(모달을 다시 열면 `PLAN_STALE`) |
| 루트 해석 실패, `joinRootRelative` 예외 | 그 쪽 상대 경로로 표시하고 오류를 남기지 않는다 |
| 원본·대상 이름의 대소문자·유니코드 정규화가 다름 | 쪽별 `path`를 쓰므로 각각 실제 이름이 보인다 |
| 비교 뒤 파일이 바뀜 | 내용은 최신, 수정 시각은 비교 때 값(D-06) |
| 비교 항목을 찾지 못함 | 머리글 null로 연다. main이 `NOT_FOUND`를 돌려주므로 오류만 보인다 |
| 글자 비교 상한 초과(`CHAR_DIFF_MAX_CHARS = 2000`) | 공통 앞뒤를 뺀 가운데 전체를 다른 구간으로 칠한다(`diffChars` 기존 동작) |
| 빈 줄·한쪽에만 있는 빈 줄 | 배경과 반대쪽 빗금으로 구분한다 |
| 양쪽 모두 텍스트가 아님(바이너리·크기 초과·오류) | 머리글과 이유 문구만 보이고 행·상태 표시줄은 없다 |
| 한 줄이 매우 긴 파일(2MB 한 줄) | 가로 폭 계산값은 30,000,000px로 자른다(Chromium 배치 한계 아래) |
| 창 크기 변경 | `viewportWidth`가 바뀌어 `--extra`와 머리글 너비가 다시 계산된다 |

## 8. 수용 기준 (AC-n)
- **AC-1** (FR-1): 변경 줄에서 다른 구간만 `--danger` 색이고 같은 구간은 기본 글자색이다. 한쪽에만 있는 줄은 전체가 `--danger` 색이다. 본문에 `mark`가 없다. — E2E
- **AC-2** (FR-2): 공백 수만 다른 줄의 본문에 `data-ws` 구간이 보이고 밑줄이 있다. — E2E
- **AC-3** (FR-3): 캐시는 같은 행을 다시 물으면 같은 객체를 돌려주고, `changed`가 아닌 행은 null이다. — 단위
- **AC-4** (FR-4): 길이가 다른 여러 줄에서 오른쪽 칸의 시작 x 차이가 1px 이하이고, 좌우 패널 너비 차이가 1px 이하다. — E2E
- **AC-5** (FR-5·FR-7): `.rows`의 `scrollLeft`를 옮기면 같은 행의 좌우 글자가 같은 거리(오차 1px 이하)만큼 이동하고 줄 번호 x는 변하지 않는다. — E2E
- **AC-6** (FR-6): 긴 줄이 화면 밖에 있어도 `scrollWidth`가 세로 스크롤 전후로 같고, 가로 끝까지 가면 가장 긴 줄의 끝이 칸 안에 보인다. 짧은 줄만 있는 파일은 가로 스크롤이 없다. — E2E
- **AC-7** (FR-6): `maxTextWidth`가 ASCII·한글·탭·이모지·빈 목록에서 정한 값을 돌려준다. — 단위
- **AC-8** (FR-8): 머리글에 쪽별 전체 경로(`title` 포함)와 수정 시각이 보이고, 파일이 없는 쪽은 "파일 없음"이다. — E2E
- **AC-9** (FR-8·FR-9): `buildDiffHeader`가 로컬·UNC·remote 루트, 루트 null, 루트 해석 실패, 잘못된 상대 경로, 쪽별 이름 차이, `modTimeMs` null, 없는 쪽을 규칙대로 처리한다. — 단위
- **AC-10** (FR-9): 머리글은 `ready` 상태에서만 그리고 연 시점 값을 쓴다. — 코드 대조
- **AC-11** (FR-10): 한쪽 미리보기에서도 좌우 패널 너비가 같고, 빈 칸에 빗금이 없으며 기존 안내 문구가 보인다. — E2E
- **AC-12** (FR-11): 상태 표시줄이 하단 비교 아래, 모달 안에 있고 차이 수·선택 줄·줄 수·인코딩을 보인다. "차이 n곳 중 k"는 모달에 한 번만 나온다. 인코딩 문구 조합은 단위 테스트로 확인한다. — E2E·단위
- **AC-13** (FR-12): 기존 `tests/e2e/compare-diff.spec.ts` 3개 테스트와 `tests/e2e/compare-virtual.spec.ts`가 통과한다. — E2E
- **AC-14** (NFR-1): `src/main`·`src/preload`·`src/shared/ipc-contract.ts`·`package.json`·`pnpm-lock.yaml` diff가 0줄이다. — `git diff --stat`
- **AC-15**: `pnpm run check`, `pnpm run format:check`, `pnpm run test:e2e`(콘솔 오류 0, Windows PowerShell), `pnpm run build:win`이 통과하고 `docs/CHANGELOG.md`에 한 줄이 있다.

## 9. 가정과 리스크
### 결정(intent 승계)
- D-01 R1~R5를 한 intent로 묶음(같은 모달의 같은 행 구조, ③④) / 폐기: 항목별 분리.
- D-02 4개 항목 모두 채택(사용자 확정 2026-12-28).
- D-03 긴 줄은 좌우 함께 가로 스크롤(사용자 확정 2026-12-28) / 폐기: 좌우 따로 스크롤, 자동 줄바꿈(행 높이 22px 고정 가상 목록이 깨짐).
- D-04 읽기 전용 유지(INT-010 D-02 승계) / 폐기: 편집·복사 제공.
- D-05 INT-010의 '상대 경로만'(T-01 A-1)을 바꿔 전체 경로 표시, IPC 무변경 / 폐기: `compare:fileDiff` 응답 확장.
- D-06 수정 시각은 비교 시점 값 / 폐기: 열 때 main에서 다시 조회(IPC 변경 필요).

### 가정(화면 세부는 이 명세에서 정함)
- A-1 공백 차이는 새 색 토큰 대신 밑줄로 표시한다. 진한 배경 토큰을 추가하면 테마 3블록을 고쳐야 하고 빨간 글자와의 대비가 낮아진다.
- A-2 "차이 n곳 중 k"는 툴바에 남기지 않고 상태 표시줄로 옮긴다. 문구와 요소 단위가 같아 기존 E2E 단언은 그대로 쓴다.
- A-3 인코딩은 EUC-KR일 때만이 아니라 항상 쪽별로 보인다. 기존 문구 "인코딩: EUC-KR로 읽음"은 이 문구로 바뀐다.
- A-4 없는 쪽 머리글 문구는 "파일 없음"이다.

### 리스크
- R-1 가로 스크롤 때 글자 이동이 스크롤보다 한 프레임 늦을 수 있다(글자를 JS 값으로 옮기기 때문). 좌우와 줄 번호는 같은 렌더에서 그려 서로 어긋나지 않는다.
- R-2 폭은 글자별 실제 폭의 합이라, 문맥에 따라 모양이 바뀌는 문자(아랍어·인도계)가 있는 줄은 실제 표시 폭과 조금 다를 수 있다.
- R-3 `useVirtualRows`는 비교 표·트리도 쓴다. 추가 값만 돌려주지만 `compare-virtual.spec.ts`로 회귀를 확인한다.

### 11범주 인계 대조표
| 범주 | intent 기록 위치 | spec 반영 | plan 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `- 원 요구:` | §1 | §2 | 기록 |
| ② 문제·영향 | `## 문제` | §1·§2 | §5 | 기록 |
| ③ 제안 결과 R1~R5 | `## 제안 결과` | §4·§8 | §3 | 기록 |
| ④ 영향 시스템·`경로:라인` | `## 영향`·`- 참조:` | §3 | §2 | 기록 |
| ⑤ 제약·금지 | `## 제약` | §5·§7 | §5 | 기록 |
| ⑥ 결정 D-01~D-06 | `- D-0n:` | §9 | §5 | 기록 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` | §2 | §5 | 기록 |
| ⑧ 용어·표기·기각 접근 | `- D-0n:` 폐기 대안 | §6·§7·§9 | §5 | 기록 |
| ⑨ 환경·재현 | `- 환경·재현:` | §5·§9(재현) | §2·§4 | 기록 |
| ⑩ 미확정·가정 | `## 미해결 질문` | §9·§10 | §5 | 해당 없음(미해결 0건) |
| ⑪ 다음 단계·인계 | `- 인계 지시:` | §1·§9 | §3·§6 | 기록 |

- 재현: 비교 → '변경' 행 더블클릭 → 길이가 다른 줄이 있으면 오른쪽 열이 어긋남.
- 모의 독해: 통과 — 새 세션이 두 문서만으로 바꿀 파일, DOM 구조, 문구, 검증 명령을 정할 수 있다.

## 10. 미해결 질문 (Open questions)
- 없음
