# Plan: AI 특유의 장식 제거와 UI/UX 사용성 개선
- Intent: [INT-20261228-212952](intent.md) | Tier: 3 | 작성일: 2026-12-28
- Intent updated_at: 2026-12-28T21:29:52+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **Tier 3 (Strict)**: renderer 전반의 20개 넘는 파일, 공용 컴포넌트, E2E, 확인 스크립트가 함께 바뀐다. main·IPC·DB·전송 경로는 바뀌지 않는다.
- **규칙 4 사전 승인**: 해당 없음. `ItemMenu` 확장은 명세 범위 안이고 선택 항목이라 기존 사용처와 호환된다.

## 2. 실행 순서 (Steps)
원 요구(AI 특유의 장식 제거와 사용성 개선)를 네 Phase로 나눈다. 기준은 HEAD dd260aa이고, 위치는 spec.md 3장을 따른다. 각 Phase는 `pnpm run check`와 `pnpm run format:check`를 통과한 뒤 따로 커밋한다. 롤백은 해당 Phase 커밋을 되돌린다(나중 Phase부터).

### Phase 1 — 공용 부품 (화면 변화 없음)
1. `ZBCIcon`, `ZBCNotice`와 CSS를 만들고 `src/components/ZBC.css:10-20`에 등록한다(FR-2·3).
2. `ItemMenu`에 위험 항목·구분선을 더하고 `:103` 높이 계산을 고친다(FR-8). `FileRowMenu`는 그대로 둔다.
3. 단위 테스트: 아이콘 전체 이름, 알림 네 단계와 속성 전달(`react-dom/server`, `.test.ts`에서 `createElement` 사용).
- 검증: AC-2 일부, AC-3.

### Phase 2 — 색 띠 25곳
4. spec.md 3.2 표의 순서로 바꾼다. `RunView`는 결과·진행 모양까지만 하고 버튼은 Phase 3에서 넣는다.
5. `border-left-color` 13줄과 쓰지 않게 된 클래스를 지운다.
6. 사이드바 선택 표시(`JobSidebar.module.css:169`)를 배경색으로 바꾼다.
7. CSS를 읽어 색 띠 0건을 확인하는 단위 테스트를 더한다.
- 검증: AC-1. 가능하면 Windows에서 `test:e2e`를 돌려 AC-4를 먼저 확인한다.

### Phase 3 — 작업 화면
8. 도구줄: 칩·트리/평면·펼치기 모양, '보기' 제거(FR-5·6).
9. 표: 상태를 아이콘+글자로, 폴더·펼침·정렬 아이콘 교체. 행 높이 30px 유지.
10. 헤더: 복제·삭제를 메뉴로 옮긴다(FR-7).
11. `RunView`에 '다시 비교'를 넣고 `JobWorkspace.tsx:450,480`에서 비교 조건을 넘긴다(FR-9).
12. 사이드바·작업 제목·상단 막대의 글자 위계(FR-10·11), 남은 문자 아이콘(`FileDiffModal`, `ZBCModal`, `ZBCToast`), `ZBCTabs` 배지 모서리.
13. E2E: `smoke.spec.ts:185,194`를 메뉴로 바꾸고 AC-6·7·8을 더한다.
14. `drive-app.mjs:703,766,787,945`를 고친다(FR-12).
- 검증: AC-2, AC-4~AC-10.

### Phase 4 — 문서와 전체 검증
15. `docs/USER_GUIDE.md:115`, `docs/CHANGELOG.md`, 옛 주석, `docs/works/`를 고친다. `docs/code-asset-index/COMPONENTS.md`에 새 컴포넌트를 반영한다.
16. 4장의 전체 검증을 실행하고 라이트·다크 화면을 캡처해 시안과 비교한다.
- 검증: AC-10~AC-13.

## 3. Intent 태스크 매핑
intent.md의 태스크는 `T-01 (착수 시 분해 예정)` 하나다. 착수할 때 아래처럼 나눈다.
| 태스크(안) | Phase | 요구 |
| :--- | :--- | :--- |
| 공용 부품 | 1 | R2, R4, R6 |
| 색 띠 제거·알림 통일 | 2 | R1, R2, R9 |
| 작업 화면 정리 | 3 | R3~R8 |
| 문서·전체 검증 | 4 | 완료 기준 |

## 4. 검증 계획 (DoD)
- `게이트: 필수(하드) / 근거: ① Tier 3, ② scripts/ 하위 스크립트 변경 / 방식: 2-pass`
- Phase마다: `pnpm run check`, `pnpm run format:check`
- 마지막(Windows PowerShell): `pnpm run check`, `pnpm run format:check`, `pnpm run test:e2e`(콘솔 오류 0), `pnpm run build:win`, `node scripts/dev/drive-app.mjs`
- 정적 확인: AC-1, AC-2, AC-5, AC-9, AC-11의 검색
- 눈으로 확인: AC-12(라이트·다크 각 4개 화면)
- `pnpm run test:int`는 생략한다. main·파서·빌더·안전 로직 변경이 없다. AC-11이 0건이 아니면 실행한다.

## 5. 리스크 · 파급
- **변경 금지**: 화면 배치, 동기화 버튼 문구, 삭제 확인 절차와 확인란, 실행·삭제 판정, main·IPC, 의존성(NFR-1·2).
- **결정 유지**: D-01~D-05와 S-01·S-02(spec.md 9장). 폐기한 대안으로 되돌아가지 않는다.
- **범위 밖**: 화면 구조 재설계, diff 색·밑줄, 새 기능, 띠 없는 다른 알림. 발견한 것은 보고만 한다.
- **선택자 손실**: 25곳에서 `role`·`id`·`data-*`가 빠질 수 있다 → E2E 선택자를 바꿔 맞추지 말고 화면 쪽을 고친다.
- **초점**: 메뉴에서 모달로 넘어갈 때 어긋날 수 있다 → AC-7.
- **눌러도 반응 없는 버튼**: `recompareDrift`를 쓰면 생긴다 → 상단 비교와 같은 동작을 넘긴다.
- **확인 도구의 헛통과**: `drive-app.mjs:703`은 버튼이 없어도 통과한다 → 존재까지 확인한다.
- **미해결 질문**: 없음.

## 6. 실행 흐름
```mermaid
flowchart TD
    G[Spec/Plan Gate] --> P1[Phase 1 공용 부품]
    P1 --> C1{check 통과}
    C1 --> P2[Phase 2 색 띠 25곳]
    P2 --> C2{check와 색 띠 0건}
    C2 --> P3[Phase 3 작업 화면과 E2E]
    P3 --> C3{check와 E2E}
    C3 --> P4[Phase 4 문서와 전체 검증]
    P4 --> R[정합성 검증 2-pass]
    R -->|PASS| D[완료 보고]
    R -->|FAIL| F[수정, 합산 3회까지]
    F --> R
```
