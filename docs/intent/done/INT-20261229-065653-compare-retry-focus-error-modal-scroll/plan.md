# Plan: '다시 비교' 뒤 초점·비교 실패 표시와 창의 이중 스크롤 막대 고치기
- Intent: [INT-20261229-065653](intent.md) | Tier: 2 | 작성일: 2026-12-29
- Intent updated_at: 2026-12-29T06:56:53+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **Tier 2 (Standard)**: renderer의 코드·CSS 6개 파일을 조금씩 고친다. main·IPC·DB·전송 경로와 공개 계약은 바뀌지 않는다. 공용 창 CSS는 한 값만 바뀐다.
- 화면 변경이라 검증은 AGENTS.md 6장에 따라 전체 E2E와 설치 파일 빌드까지 한다.
- **규칙 4 사전 승인**: 해당 없음.

## 2. 실행 순서 (Steps)
원 요구(후속 과제 세 건 수정)를 두 Phase로 나눈다. 기준은 HEAD 8067ac4이고 위치는 spec.md 3장을 따른다. Phase마다 `pnpm run check`와 `pnpm run format:check`를 통과한 뒤 따로 커밋한다. 롤백은 해당 커밋을 되돌린다.

### Phase 1 — 비교 실패 표시와 초점
1. `compare-store.ts`에 `errorAt`을 더하고 `error`와 같이 관리한다. 취소는 null(FR-3). 단위 테스트를 더한다(AC-4).
2. `job-steps.ts`의 `runPanelShown`에 `compareErrorAt`과 판정 3번, JSDoc을 더한다(FR-4). 기존 테스트 입력을 맞추고 새 경우를 더한다(AC-3).
3. `JobWorkspace.tsx`에서 지금 작업의 `errorAt`을 넘긴다(FR-4·5).
4. tabpanel에 ref와 `tabIndex={-1}`을 두고, `#run-recompare` 전용 핸들러가 초점을 옮긴 뒤 비교를 시작한다. `focus-visible` 모양을 더한다(FR-1·2).
5. `tests/e2e/job-menu.spec.ts`: 기존 '다시 비교' 누르기를 키보드 Enter와 초점 확인으로 바꾸고(AC-1), 원본 폴더를 없앤 뒤의 비교 실패 테스트를 더한다(AC-2). 원본 폴더는 다른 테스트와 나눠 쓰지 않는 임시 폴더를 쓴다.
- 검증: AC-1~AC-4. E2E는 `job-menu.spec.ts`부터 돌리고 전체는 Phase 2 끝에 돌린다.

### Phase 2 — 공용 창 높이와 문서
6. `ZBCModal.css:49`를 고치고 이유 주석을 옮긴 뒤 `HistoryDetail.module.css:8-11`을 지운다(FR-6).
7. E2E에 설정 창의 스크롤 확인을 더한다(AC-5). `f_ExpectFits`의 dialog 높이 확인을 재사용하되 `auto-history.spec.ts`의 기대값은 바꾸지 않는다(AC-6).
8. 문서: `docs/CHANGELOG.md` 한 줄, `docs/specs/MVP_SPEC.md:1737`(표시 우선순위·초점)과 `:1778`(접근성), `docs/code-asset-index/COMPONENTS.md:109`의 `runPanelShown` 설명, `docs/works/`. `docs/USER_GUIDE.md:122-123`은 내용이 어긋날 때만 고친다.
9. 4장의 전체 검증과 정합성 검증을 한다.
- 검증: AC-5~AC-8.

## 3. Intent 태스크 매핑
| 태스크 | Phase | 결과 | FR |
| :--- | :--- | :--- | :--- |
| T-01 | Phase 1 | R1, R2 | FR-1~FR-5 |
| T-02 | Phase 2 | R3, 완료 기준 | FR-6 |

## 4. 검증 계획 (DoD)
- Windows PowerShell에서 실행한다: `pnpm run check`, `pnpm run format:check`, `pnpm run test:e2e`, `pnpm run build:win`.
- `pnpm run test:int`는 main·파서·빌더 변경이 없어 생략한다.
- 새 E2E는 고치기 전 코드에서 실패하는지 가능하면 한 번 확인한다(초점과 스크롤은 아직 재지 않은 값이다).
- `git diff 8067ac4 --name-only -- src/main src/preload src/shared scripts pnpm-lock.yaml` 0건(AC-7).
- 게이트: 조건부-실행 / 근거: 저위험 조건 ①·③ 미충족(파일 3개 초과, FR 6건·AC 8건) / 방식: 1-pass / 미검증: 해당 없음

## 5. 리스크 · 파급
- 결정 D-01~D-05와 폐기 대안은 spec.md 9장, 범위 밖은 2장을 따른다. 예를 들어 run-store의 기록은 지우지 않고, dialog에 `overflow: hidden`을 쓰지 않는다.
- 제약: main·preload·shared·의존성 변경 0, 비교 시작 조건 유지, BUSY 동작 유지.
- 비교 실패가 새 실행 결과를 가릴 수 있다 → 시각 비교와 단위 테스트(AC-3)로 막는다.
- 공용 창 변경은 모든 default·wide 창에 미친다 → 전체 E2E로 확인한다.
- 옛 실행 결과가 비교 오류 동안 안 보인다 → '기록' 탭에 남아 있다.

## 6. 실행 흐름
```mermaid
flowchart TD
    A[Phase 1: 비교 실패 표시·초점] --> B[check·format·job-menu E2E]
    B --> C[커밋]
    C --> D[Phase 2: 공용 창 높이·문서]
    D --> E[check·format·전체 E2E·build:win]
    E --> F[정합성 검증 1-pass]
    F -->|PASS| G[커밋·보고]
    F -->|FAIL| H[수정, 합산 최대 3회]
    H --> E
```
