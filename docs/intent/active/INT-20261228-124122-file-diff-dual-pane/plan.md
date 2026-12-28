# Plan: 파일 내용 비교 화면을 좌우 독립 패널과 본문 글자 강조로 개선
- Intent: [INT-20261228-124122](intent.md) | Tier: 2 | 작성일: 2026-12-28
- Intent updated_at: 2026-12-28T12:41:22+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **Tier 2 (Standard)**: 화면 코드 5개 파일 안팎의 국소 기능 개선이다. 아키텍처·IPC·DB·전송 경로·배포 자산 변경이 없어 Tier 3이 아니고, 구조와 공용 훅 반환값이 바뀌므로 Tier 1도 아니다.
- **규칙 4 사전 승인**: 해당 없음. `useVirtualRows`는 요청 범위 안에서 반환값만 더하고(intent 영향 목록에 있음), 파괴적 변경이 없다.
- 구현 중 main·IPC·`command-builder.ts` 변경이 필요해지면 멈추고 설계로 돌아간다.

## 2. 실행 순서 (Steps)
원 요구는 "파일 비교하는 부분 해당 UI 참고해"(2026-12-28 대화)다. 각 Step은 앞 Step이 끝난 뒤 진행하고, 되돌릴 때는 그 Step의 파일만 `git checkout`한다.

- **Step 1. 순수 함수** — `src/lib/file-diff-view.ts`
  - `buildDiffHeader`, `createCharDiffCache`, `collectWideChars`, `maxTextWidth`를 추가한다(spec §6.1·§6.3).
  - `encodingNote`(`:39-40`, `:192-197`)를 `encodingText`로 바꾼다. 쪽별 인코딩과 BOM을 항상 조합한다.
  - 검증: Step 2의 단위 테스트. `encodingNote`를 쓰는 모달은 Step 5에서 고치므로 typecheck는 Step 5 뒤에 한다(Step 1~4 공통).
- **Step 2. 단위 테스트** — `tests/unit/file-diff-view.test.ts`
  - 갱신: `:49`, `:60`, `:74`, `:81`의 `encodingNote` 단언을 `encodingText` 기대값으로 바꾼다.
  - 추가: AC-3·AC-7(`collectWideChars` 포함)·AC-9·AC-12(인코딩 조합). 경로는 `C:\src`·`\\server\share`·`remote:dir` 같은 가짜 값만 쓴다.
  - 검증: `pnpm exec vitest run tests/unit/file-diff-view.test.ts`
- **Step 3. 가상 목록 훅** — `src/lib/use-virtual-rows.ts`
  - 상태(`:38`, `:51-54`)에 `scrollLeft`·`clientWidth`를 더하고 `scrollLeft`·`viewportWidth`로 돌려준다. 인자와 기존 반환값은 그대로 둔다.
  - 검증: Step 2의 단위 테스트 재실행. 훅 동작은 Step 7의 `compare-virtual.spec.ts`로 확인한다.
- **Step 4. 머리글 값 전달** — `src/pages/CompareView.tsx`
  - `diffState`(`:81-84`)에 `header`를 더한다. `h_OpenDiff`(`:134`)에서 항목을 찾아 `buildDiffHeader`를 부른다. `shown.jobRev !== job.rev`면 루트 대신 null을 넘긴다.
  - `FileDiffModal`(`:221`)에 `header`를 넘긴다.
  - 검증: Step 2의 단위 테스트 재실행.
- **Step 5. 모달 구조와 스타일** — `src/pages/FileDiffModal.tsx`, `src/pages/FileDiffModal.module.css`
  - `DiffRows`(`:87-131`)를 spec §6.2 D 구조로 바꾼다. `aria-label="줄 비교"`, 행당 `data-selected` 1개, 칸의 `data-tone`을 유지하고 `data-side`를 더한다. 행은 memo 컴포넌트로 분리하고 `--extra`·`--scroll-x`는 `.canvas`에만 준다. lint 비활성 주석은 해당 요소 바로 앞줄로 옮긴다.
  - 글자 폭은 응답당 1회 숨김 DOM으로 잰다(spec §6.3).
  - 본문 글자 강조와 하단 비교가 `createCharDiffCache` 결과 하나를 쓴다(`:210-215` 교체).
  - 패널 머리글을 diff·비-diff 분기가 함께 쓰는 컴포넌트 하나로 만든다(`:326-331`, `:425-438` 교체).
  - 상태 표시줄을 맨 아래에 두고 툴바 문구(`:324`)와 `.meta`(`:400-406`, `:416-422`)를 없앤다.
  - CSS의 `.row`(`:95-100`)·`.cell`(`:118-123`)을 교체하고 쓰지 않게 된 규칙을 지운다. 상단 JSDoc을 새 동작에 맞춘다.
  - 상태 표시줄은 `<div>`로 그린다(spec §6.2).
  - 검증: Step 1~5를 묶어 `pnpm run typecheck`, `pnpm run lint`, 단위 테스트.
- **Step 6. E2E** — `tests/e2e/compare-diff.spec.ts`
  - 추가 fixture: 길이가 다른 줄, 탭·한글 줄, 공백 수만 다른 줄, 긴 줄을 화면 밖 아래쪽에 둔 `wide.txt`(이름이 `a.txt`·`plan.txt`·`long.txt` 필터에 걸리지 않게 함). 양쪽 크기를 다르게 둔다(크기가 같으면 수정 시각으로 판정). 임시 폴더만 쓴다.
  - 추가 테스트 1: 오른쪽 시작 x·패널 너비 측정(AC-4), 글자색·공백 밑줄(AC-1·AC-2), 머리글 경로·시각(AC-8).
  - 추가 테스트 2: 가로 스크롤 동기화·줄 번호 고정·범위 고정·줄 끝 보임(AC-5·AC-6). 글자 이동이 한 프레임 늦으므로 `expect.poll`로 잰다.
  - 기존 단언 갱신 항목은 아래 표를 따른다.
- **Step 7. 전체 검증** — Windows PowerShell에서 §4의 명령을 실행한다.
- **Step 8. 문서** — `docs/CHANGELOG.md` 한 줄, `docs/specs/MVP_SPEC.md:203-204`(인코딩 문구·화면 설명), `docs/works/` 기록.

| `tests/e2e/compare-diff.spec.ts` 줄 | 단언 | 처리 |
| :--- | :--- | :--- |
| `:105-106`, `:190-191` | "원본"·"대상" 정확 일치 1개 | 유지. 머리글 라벨은 별도 `span`, 상태 표시줄은 한 `span`에 `선택 줄: 원본 a · 대상 b`로 써서 중복 일치를 막는다 |
| `:107`, `:192`, `:248` | `COUNTS_TEXT` 요소 1개 | 유지. 상태 표시줄의 별도 `span`에 둔다 |
| `:108-110` | 본문 글자 정확 일치 | 유지. 안쪽 `span`까지 찾으므로 통과해야 한다 |
| `:112-114`, `:149-151` | `data-tone='empty'` 빗금 있음/없음 | 유지. 뒤에 한쪽 미리보기 패널 너비·"파일 없음" 단언 추가(AC-8·AC-11) |
| `:194` | 단추 4개 | 유지 |
| `:197`, `:208`, `:215`, `:219`, `:221`, `:226`, `:230`, `:238`, `:306`, `:316` | "차이 n곳 중 k" 정확 일치 | 문구 유지. 상태 표시줄로 옮겨도 모달에 한 번만 나온다 |
| `:204`, `:227` | `mark` 2개·0개 | 유지. 본문은 `span[data-diff]`를 쓴다 |
| `:240`, `:265` | 주석의 "요약 줄" | 주석을 "상태 표시줄"로 갱신하고 선택 줄·인코딩 단언 추가(AC-12) |
| `:264`, `:266-268` | 막대·하단 비교·요약 줄 위치 | 유지 |
| `:308`, `:318-319`, `:328-329` | 세로 스크롤·행 보임 | 유지. 스크롤 요소가 그대로다 |

## 3. Intent 태스크 매핑
- intent의 `T-01 [P2] (착수 시 분해 예정)`을 착수할 때 아래로 나눈다(intent.md는 이 단계에서 고치지 않음).

| 태스크(제안) | Step | 제안 결과 | FR / AC |
| :--- | :--- | :--- | :--- |
| T-01 순수 함수·단위 테스트 | 1, 2 | R1·R3·R4·R5 | FR-3·FR-6·FR-8·FR-11 / AC-3·AC-7·AC-9·AC-12 |
| T-02 훅 반환값·머리글 값 전달 | 3, 4 | R3·R5 | FR-5·FR-8·FR-9 / AC-10 |
| T-03 패널·글자 강조·상태 표시줄 | 5 | R1~R5 | FR-1·FR-2·FR-4~FR-12 / AC-1·AC-2·AC-4~AC-6·AC-8·AC-11·AC-12 |
| T-04 E2E·전체 검증·문서 | 6, 7, 8 | R1~R5 | AC-1~AC-15 |

## 4. 검증 계획 (DoD)
- 실행 환경: Windows PowerShell(`test:e2e`·`build:win`에 Windows GUI 세션 필요).

| 명령 | 통과 기준 |
| :--- | :--- |
| `pnpm run check` | 종료 코드 0(typecheck·lint·단위 테스트) |
| `pnpm run format:check` | 종료 코드 0 |
| `pnpm run test:e2e` | 전부 통과, 콘솔 오류 0. rclone이 없어 비교 테스트가 건너뛰어지면 통과로 보지 않는다 |
| `pnpm run build:win` | 종료 코드 0 |
| `git diff --stat -- src/main src/preload src/shared/ipc-contract.ts package.json pnpm-lock.yaml` | 출력 없음(AC-14). `build:win`이 버전을 올리면 그 변경만 예외로 보고한다 |

- `pnpm run test:int`: 생략 — 파서·빌더·안전 로직 변경이 없고 main diff가 0줄이다.
- 재현 확인: 비교 → '변경' 행 더블클릭 → 길이가 다른 줄에서 오른쪽 열이 어긋나지 않는지 본다. 라이트·다크 테마를 각각 본다.
- 게이트: 조건부-실행 / 근거: 저위험 ①·③ 미충족(변경 4파일 이상·여러 최상위 디렉터리, FR+AC 3건 초과) / 방식: 1-pass / 미검증: 해당 없음

## 5. 리스크 · 파급
| 리스크 | 대응 |
| :--- | :--- |
| 문제 (a)~(d) 중 일부만 고쳐짐 | AC-1·AC-4·AC-8·AC-12로 각각 확인 |
| 가로 스크롤 때 글자가 한 프레임 늦게 따라옴 | 허용. 좌우가 서로 어긋나면 결함으로 처리 |
| 공용 훅 변경이 비교 표·트리에 영향 | 반환값만 추가, `compare-virtual.spec.ts` 통과 확인 |
| 잘못된 루트 표시 | 여는 시점 값 고정, `jobRev` 비교, `PLAN_STALE`이면 머리글 없음 |
| 전체 경로 노출 | 로그·오류·fixture에 쓰지 않음. 단위 테스트는 가짜 경로만 사용 |
| 다른 글자 폭이 바뀌어 좌우가 어긋남 | 강조에 굵기·여백을 쓰지 않음 |

- **지킬 결정**: D-01 한 intent로 진행, D-02 4개 항목 모두, D-03 함께 가로 스크롤(자동 줄바꿈·따로 스크롤 금지), D-04 읽기 전용, D-05 IPC 무변경, D-06 비교 시점 수정 시각.
- **범위 밖**: 편집·병합·저장, 3-way, 문법 강조, 줄 짝짓기 알고리즘 변경, 별도 창, 원본 도구의 메뉴·아이콘 복제.
- **미확정**: 없음(spec §10). 화면 세부 가정은 spec §9 A-1~A-4.
- **전체 롤백**: 변경 파일을 `git checkout`한다. 저장 데이터·설정 변경이 없어 추가 복구는 필요 없다.

## 6. 실행 흐름
```mermaid
flowchart TD
    G[Spec/Plan Gate 통과] --> S1[Step 1 순수 함수]
    S1 --> S2[Step 2 단위 테스트]
    S2 --> S3[Step 3 가상 목록 훅]
    S3 --> S4[Step 4 머리글 값 전달]
    S4 --> S5[Step 5 모달 구조와 스타일]
    S5 --> S6[Step 6 E2E 갱신과 추가]
    S6 --> S7[Step 7 Windows 전체 검증]
    S7 -->|실패, 합산 3회까지| S5
    S7 -->|통과| S8[Step 8 문서]
    S8 --> C[정합성 검증 1-pass]
    C -->|FAIL| S5
    C -->|PASS| R[완료 보고]
```
