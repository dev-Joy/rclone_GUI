# Spec: '다시 비교' 뒤 초점·비교 실패 표시와 창의 이중 스크롤 막대 고치기
- Intent: [INT-20261229-065653](intent.md) | Status: active | 작성일: 2026-12-29
- Intent updated_at: 2026-12-29T06:56:53+09:00

## 1. 개요
원 요구는 "후속 intent로 등록하고 구현까지 진행해줘"이고, INT-20261228-212952에서 남긴 화면 문제 세 가지를 고친다.
- P1: '다시 비교'(`#run-recompare`)를 누르면 단추가 사라지며 키보드 초점을 잃는다.
- P2: 실제 실행 뒤에 돌린 비교가 실패해도 옛 실행 결과가 남아 새 오류를 볼 수 없다.
- P3: 내용이 긴 창에 세로 스크롤 막대가 두 개 생긴다.

구현은 plan.md Phase 1부터 시작한다.

## 2. 범위 (In-scope / Out-of-scope)
- **In**: `#run-recompare`를 누른 뒤의 초점, 비교 실패와 실행 결과의 표시 우선순위, 공용 창 본문의 최대 높이, 관련 테스트와 문서.
- **Out**
  - `#job-compare`를 키보드로 누른 뒤의 초점, `PlanDriftModal`의 '다시 비교' 뒤 초점
  - 다른 작업에 갔다 오면 비교 오류가 사라지고 옛 실행 결과가 보이는 것
  - 실행 기록이 없을 때 취소가 빨간 알림으로 보이는 것
  - `RemoteConfigEditor`의 `70vh` 안쪽 스크롤
  - `config-rename-session` 시간 초과, README 데모 GIF, `scripts/` 변경

## 3. 영향 시스템 · 모듈 · 데이터
| 위치 | 지금 | 바꿀 것 |
| :--- | :--- | :--- |
| `src/stores/compare-store.ts:30-31` | 비교 실패 payload만 있음 | 실패 시각 `errorAt` 추가 |
| `src/stores/compare-store.ts:73,84,92,101` | `error`를 두거나 지움 | `errorAt`을 `error`와 같이 관리 |
| `src/lib/job-steps.ts:225-254` | 비교 실패를 모름 | 입력 `compareErrorAt`과 판정, JSDoc 우선순위 |
| `src/pages/JobWorkspace.tsx:177-186` | 비교 오류를 넘기지 않음 | 지금 작업의 실패 시각을 넘김 |
| `src/pages/JobWorkspace.tsx:478-483,498` | tabpanel에 ref·tabIndex 없음, 단추가 `h_Compare`를 바로 부름 | ref·`tabIndex={-1}`, 전용 핸들러 |
| `src/pages/JobWorkspace.module.css:130-135` | 초점 모양 없음 | `focus-visible` 모양 |
| `src/components/ZBCModal.css:49` | `calc(100vh - 48px)` | `calc(100vh - 50px)`와 이유 주석 |
| `src/pages/HistoryDetail.module.css:8-11` | 국소 수정 | 삭제 |

- 원인 P1: `src/stores/compare-store.ts:84`가 IPC 전에 `runningJobId`를 설정한다. 그래서 누른 직후 `src/lib/job-steps.ts:242`가 false가 되고, `src/pages/JobWorkspace.tsx:486`에서 RunView가 CompareView로 바뀐다.
- 원인 P2: `src/lib/job-steps.ts:253`이 마지막 실행만 보고 true를 돌려준다. 오류를 그리는 `src/pages/CompareView.tsx:168-177`은 나오지 못한다.
- 원인 P3: dialog는 `max-height: calc(100vh - 48px)`에 위아래 테두리 1px(`src/components/ZBCModal.css:9,11`)이고 전역 `border-box`라 안쪽은 `100vh - 50px`이다. 본문이 2px 크다.
- 데이터: DB·설정·IPC 변경 없음. `errorAt`은 메모리에만 있다.

## 4. 기능 요구사항 (FR-n)
- **FR-1 초점 이동**: `#run-recompare`를 누르면 비교를 시작하기 전에 초점을 탭 본문(`role="tabpanel"`)으로 옮긴다. `preventScroll: true`를 쓴다. 상단 `#job-compare`의 동작은 바꾸지 않는다.
- **FR-2 초점 유지**: 비교 중, 성공·실패·취소·BUSY 뒤에도 초점은 같은 탭 본문에 있다. 탭 본문은 Tab 키 순서에 들어가지 않는다(`tabIndex={-1}`). 키보드로 옮겨졌을 때는 초점 표시가 보인다(`--focus` 토큰, 안쪽 `outline-offset`).
- **FR-3 실패 시각**: compare-store는 지금 작업의 비교가 실패하면 오류와 함께 실패 시각(ISO)을 남긴다. `CANCELED`는 시각을 남기지 않는다. 오류를 지우는 곳(비교 시작, 성공, 작업 전환)에서는 시각도 지운다. BUSY는 결과·오류·시각을 건드리지 않는 지금 흐름을 유지한다.
- **FR-4 표시 우선순위**: `runPanelShown`은 아래 순서로 판정한다.
  1. 이 작업의 실제 실행 진행 중 → true
  2. 이 작업의 비교 진행 중 → false
  3. 이 작업의 비교 실패가 이 작업의 실제 실행 시작 실패와 마지막 실제 실행 종료보다 모두 나중 → false(새 규칙)
  4. 그 밖은 지금과 같음(시작 실패 → 비교 결과 → 마지막 실제 실행)
  - 종료 시각은 `finishedAt`, 없으면 `startedAt`을 쓴다. 다른 작업의 기록과 미리보기는 비교 대상에서 뺀다.
- **FR-5 실패 화면**: 3번에 해당하면 결과 영역에 "비교하지 못했습니다: …"와 '자세히'가 보인다. 옛 실행 결과는 '기록' 탭에서 볼 수 있다.
- **FR-6 창 스크롤**: `ZBCModal`의 default·wide 창은 내용이 길어도 dialog 자신은 스크롤되지 않고 본문만 스크롤된다. `HistoryDetail`의 국소 규칙은 지운다. `full` 창은 바뀌지 않는다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1**: `src/main`, `src/preload`, `src/shared`, `pnpm-lock.yaml` 변경 0. `package.json`은 버전만 바뀔 수 있다.
- **NFR-2**: 비교 시작 조건(`src/pages/JobWorkspace.tsx:131-136`)과 토스트 문구·단계는 그대로다.
- **NFR-3**: AGENTS.md 4장(접두사·JSDoc·CSS layer)을 지킨다. 새 색 값은 쓰지 않는다.
- **NFR-4**: 검증 명령은 Windows PowerShell에서 실행한다.

## 6. 인터페이스 · 데이터 스키마
- 확정: `itfCompareState`에 `errorAt: string | null`(이 작업의 마지막 비교 실패 시각, 취소는 null).
- 확정: `runPanelShown` 입력에 `compareErrorAt: string | null`(필수). 호출처는 `src/pages/JobWorkspace.tsx:178` 한 곳이다.
- 화면은 compare-store의 `jobId`가 지금 작업과 같을 때만 `errorAt`을 넘기고, 아니면 null을 넘긴다.

## 7. 예외 · 엣지 케이스
- 작업을 바꾼 직후 한 렌더 동안 이전 작업의 오류가 남을 수 있다(`src/pages/HomePage.tsx:116-118`이 effect) → `jobId`가 같은지 확인한다.
- 비교 실패 뒤 자동 실행이 끝남 → `compare.show(같은 작업)`이 오류를 유지하지만(`src/stores/compare-store.ts:73`) 실행 종료가 더 나중이라 실행 결과가 보인다.
- 비교 실패 뒤 취소 → 다시 시작할 때 이전 실패 시각이 지워지므로 이전 실행 결과로 돌아간다.
- 실행 기록이 없을 때의 비교 실패·취소 화면은 지금과 같다.
- 이 창이 기다리지 않던 비교의 실패(`src/stores/compare-store.ts:118-121`)는 오류 payload가 없어 지금 동작을 유지한다.
- BUSY → 단추가 새 요소로 다시 나타나도 초점은 탭 본문에 남는다.
- 창 테두리 두께를 바꾸면 `50px`도 같이 바꿔야 한다 → 주석으로 남긴다.

## 8. 수용 기준 (AC-n)
- **AC-1 (FR-1·2)**: E2E에서 `#run-recompare`에 초점을 두고 Enter를 누르면 비교가 시작되고, 누른 직후와 비교가 끝난 뒤에 `#job-panel-files`가 초점을 갖는다.
- **AC-2 (FR-4·5)**: E2E에서 차단 결과를 만든 뒤 원본 폴더를 없애고 `#run-recompare`를 누르면 `#job-run-panel`이 0개이고 "비교하지 못했습니다"가 결과 영역에 보인다.
- **AC-3 (FR-4)**: `runPanelShown` 단위 테스트
  - 비교 실패가 나중 → false: 시작 실패 뒤, 마지막 실행 failed·blocked·success·partial·canceled 뒤 각각
  - 비교 실패보다 나중에 끝난 실행, 나중에 난 시작 실패 → true
  - `finishedAt`이 null이면 `startedAt`으로 판정
  - 비교 실패 시각 없음(취소 포함) → 기존 결과와 같음. 다른 작업·미리보기 기록은 영향 없음
  - 이 작업 실제 실행 중 → true, 비교 중 → false
- **AC-4 (FR-3)**: compare-store 단위 테스트에서 실패는 `errorAt`이 ISO 시각, `CANCELED`·새 비교 시작·성공·작업 전환 뒤에는 null이고, BUSY는 결과를 유지한다.
- **AC-5 (FR-6)**: E2E에서 설정 창의 dialog `scrollHeight - clientHeight`가 960x640과 1280x800에서 0이고, 본문(`.zbcModalContent`)은 실제로 스크롤된다.
- **AC-6 (FR-6)**: `HistoryDetail`의 국소 규칙이 없고(`rg -n "100vh" src/pages/HistoryDetail.module.css` 0건) `tests/e2e/auto-history.spec.ts`가 기대값 변경 없이 통과한다.
- **AC-7 (NFR-1)**: `git diff 8067ac4 --name-only -- src/main src/preload src/shared scripts pnpm-lock.yaml`이 0건이다.
- **AC-8 (완료 기준)**: `pnpm run check`, `pnpm run format:check`, `pnpm run test:e2e`(콘솔 오류 0), `pnpm run build:win`이 모두 성공한다.

## 9. 가정과 리스크
- **결정**
  - D-01: 세 문제를 한 intent로 묶는다. 근거: 사용자 지시. 폐기: 화면 흐름과 공용 창으로 분리.
  - D-02: 초점은 탭 본문으로 옮긴다. 근거: 비교 내내 남아 있는 요소다. 폐기: `#job-tab-files`, `#job-stop`, `#job-compare`.
  - D-03: 실패 시각으로 순서를 가린다. 근거: 비교 실패 뒤에 끝난 새 실행 결과가 보여야 한다. 폐기: 실패 여부만 넘기기, run-store의 `last`·`error` 지우기.
  - D-04: 취소는 실패로 보지 않는다. 폐기: 취소도 비교 오류로 표시.
  - D-05: 공용 창의 계산을 고친다. 폐기: dialog `overflow: hidden`, 본문 `max-height: 100%`.
- **가정**: main의 `finishedAt`과 renderer의 시각은 같은 PC의 시계라 바로 비교할 수 있다. 단위 테스트는 `node` 환경이라 초점은 E2E로만 확인한다.
- **리스크**
  - 큰 영역에 초점 테두리가 보여 거슬릴 수 있다 → `focus-visible`일 때만 안쪽에 그린다.
  - 공용 창을 바꾸면 모든 창에 영향이 있다 → 본문이 2px 줄 뿐이고, 기존 창 E2E 전부로 확인한다.
- **환경·재현**: 저장소 HEAD 8067ac4. 차단·실패한 작업에서 '다시 비교'를 누르거나 설정 창을 연다. 초점의 실제 위치와 스크롤 픽셀 값은 아직 재지 않았다.

### 11범주 인계 대조표
| 범주 | intent 기록 위치 | spec 반영 | plan 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `- 원 요구:` | §1 | §2 | 기록 |
| ② 문제·영향 P1~P3 | `## 문제` | §1·§3 | §5 | 기록 |
| ③ 제안 결과 R1~R3 | `## 제안 결과` | §4·§8 | §3 | 기록 |
| ④ 영향 시스템·`경로:라인` | `## 영향`·`- 참조:` | §3 | §2 | 기록 |
| ⑤ 제약·금지 | `## 제약` | §5·§7 | §5 | 기록 |
| ⑥ 결정 D-01~D-05 | `- D-0n:` | §9 | §5 | 기록 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` | §2 | §5 | 기록 |
| ⑧ 용어·기각 접근 | `- D-0n:` 폐기 대안 | §6·§9 | §5 | 기록 |
| ⑨ 환경·재현 | `- 환경·재현:` | §5·§9 | §2·§4 | 기록 |
| ⑩ 미확정·가정 | `## 미해결 질문` | §9·§10 | §5 | 해당 없음(미해결 0건) |
| ⑪ 다음 단계·인계 | `- 인계 지시:` | §1 | §3·§6 | 기록 |

- 모의 독해: 통과 — 새 세션이 두 문서만으로 바꿀 위치, 판정 순서, 테스트 경우, 검증 명령을 정할 수 있다.

## 10. 미해결 질문 (Open questions)
- 없음
