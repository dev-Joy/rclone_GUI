---
id: INT-010
title: 파일 내용 비교 화면을 차이 탐색이 쉬운 좌우 비교 뷰어로 개선
status: done
priority: P2
created: 2026-11-18
updated: 2026-11-18
updated_at: 2026-11-18T16:33:52+09:00
---

# Intent: 파일 내용 비교 화면을 차이 탐색이 쉬운 좌우 비교 뷰어로 개선

## 문제 (Problem)
- INT-009의 내용 비교 모달은 좁은 모달(폭 최대 760px, 행 영역 높이 최대 520px) 안에 한 표로 좌우를 나란히 놓는다. 긴 파일에서 다른 부분이 어디에 몇 군데 있는지 한눈에 보이지 않고, 스크롤로 직접 찾아야 한다.
- 다음·이전 차이로 이동하는 수단(툴바·단축키)이 없다. 한 줄이 길거나 비슷한 두 줄은 좌우를 눈으로 맞춰 봐야 해서 어디가 다른지 알기 어렵다.
- 영향 사용자: 동기화 전에 변경 파일 내용을 검토하는 앱 사용자(작성자 본인).

## 제안 결과 (Proposed outcome)
- 비교 화면이 사용자가 익숙한 좌우 비교 뷰어처럼 동작한다: 왼쪽 원본·오른쪽 대상 패널, 각 패널 위에 경로 표시, 다른 줄은 빨간 계열 배경으로 강조, 빈 쪽(한쪽에만 있는 줄)은 빗금 등 빈 줄 표시.
- 맨 왼쪽에 파일 전체를 축소한 위치 막대가 있어 차이가 있는 위치가 표시되고, 누르면 그 위치로 이동한다.
- 줄을 선택하면 화면 아래 영역에 그 줄의 원본(위)·대상(아래)을 위아래로 겹쳐 보여 줘서 같은 줄의 차이를 바로 비교할 수 있다.
- 툴바의 ↓ 화살표는 다음 차이로, ↑ 화살표는 이전 차이로 이동하고 해당 차이를 선택한다. 남은 차이 개수(예: "차이 7곳 중 3")가 보인다.
- 여전히 읽기 전용이다. 편집, 왼쪽→오른쪽·오른쪽→왼쪽 복사(병합) 기능은 두지 않는다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 화면: `src/pages/FileDiffModal.tsx`·`FileDiffModal.module.css`(구조 재구성), 표시 모델 `src/lib/file-diff-view.ts`(차이 묶음 인덱스·위치 막대용 데이터), 가상 목록 `src/lib/use-virtual-rows.ts`(행 인덱스로 스크롤)
- 공용 컴포넌트: 넓은 화면이 필요하면 `src/components/ZBCModal.tsx`·`ZBCModal.css`에 새 크기 추가(다른 모달 영향 확인)
- shared: `src/shared/text-diff.ts`는 그대로 쓰는 것이 기본. 줄 안 문자 단위 강조를 넣으면 shared 순수 함수 추가
- 테스트·문서: 단위(차이 묶음·이동 계산), E2E `tests/e2e/compare-diff.spec.ts`(머리글·문구 단언 갱신, 이동·선택 확인), `docs/CHANGELOG.md`

## 제약 (Constraints)
- 읽기 전용 유지(D-02): 파일 쓰기·전송·병합 동작을 만들지 않는다. main·IPC(`compare:fileDiff`)·`command-builder.ts`·`spawnTransfer`·계획 토큰은 바꾸지 않는 것이 전제다(AGENTS.md 1.2).
- AGENTS.md 1.5: renderer에서 Node API를 쓰지 않는다. 4.4·4.5: 공용 컴포넌트를 바꾸면 `ZBC` 규칙, 페이지 CSS는 `@layer pages`.
- 2MB 상한·바이너리·인코딩 안내(INT-009 동작)는 유지한다. 큰 파일에서도 가상 목록으로 렌더 성능을 지킨다(행 높이 22px 기준 일치).
- 새 외부 의존성 없이 구현하는 것이 기본(들이면 `THIRD_PARTY_NOTICES.md`).
- 완료 기준: `pnpm run check`·`format:check`·`test:e2e`(콘솔 오류 0)·`build:win`, CHANGELOG 한 줄.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: "diff 변경 파일 부분, 내가 아는 diff 중에 가장 편한 것(첨부 화면)처럼 — 왼쪽·오른쪽 파일, 다른 부분은 빨간색, 맨 왼쪽에 인덱스, 줄을 선택하면 아래에 줄을 위아래로 비교, 툴바 화살표로 다음·이전 다른 부분 이동." / "직접 편집이나 좌우 sync는 원본 훼손 우려가 있으니 없는 게 좋다." (출처: 2026-11-18 대화 요청, 첨부 스크린샷: 좌우 2패널·왼쪽 위치 막대·하단 2줄 비교 창·툴바 화살표를 갖춘 Windows 비교 도구)
- D-01: 요구 분해는 1개다. 근거: 위치 막대·하단 줄 비교·차이 이동이 모두 같은 화면(`FileDiffModal`)과 같은 차이 묶음 데이터에 기대어 5기준 ③(영향 경계)·④(의존)를 충족하지 않는다.
- D-02: 편집과 좌우 복사(병합)는 넣지 않는다. 근거: 사용자 지시(원본 훼손 우려), INT-009 읽기 전용 원칙. 폐기 대안: 참고 도구처럼 편집·복사 버튼 제공.
- D-03: 특정 상용 도구를 복제하지 않고 상호작용 방식(좌우 패널·위치 막대·하단 줄 비교·차이 이동)만 따른다. 색·아이콘은 앱 테마(`themes/`)를 쓴다.
- 참조: `src/pages/FileDiffModal.tsx:64-78` 한 스크롤 컨테이너에 행마다 4칸, 툴바·keydown 없음 / `FileDiffModal.module.css:117-127` tone 3색(changed 노랑·delete·insert) / `src/shared/text-diff.ts:23-29,195-229` 좌우 행·changed 짝짓기, 문자 단위 diff 없음 / `src/lib/file-diff-view.ts:17-29,163` 화면 모델 / `src/components/ZBCModal.tsx:30-31` 크기 default·wide뿐 / `src/main/services/file-diff-service.ts:41` 2MB 상한 / `tests/e2e/compare-diff.spec.ts:49` 머리글·문구 단언
- 범위 밖·전제: 편집·병합·좌우 복사, 3-way 비교, 파일 저장, 바이너리·이미지 비교, main·IPC·rclone 읽기 경로 변경은 하지 않는다. 진입 방식(행 더블클릭·파일 줄 메뉴)은 INT-009 그대로다.
- 환경·재현: Windows 데스크톱 앱(Electron). 재현: 아무 작업에서 비교 → '변경' 파일 행 더블클릭 → 현재 모달에서 차이 위치를 스크롤로 찾아야 함.
- 인계 지시: 미해결 질문 확정 → `z_skill_intent_to_specplan`. 화면 전용 변경이므로 Tier 2로 보되, 공용 `ZBCModal` 크기 추가가 확정되면 영향 모달 목록을 spec에 남긴다.

## 미해결 질문 (Open questions)
- [x] 화면 크기 — 모달을 거의 전체 창(예: 창 크기 - 여백)으로 키우는가, 최대화 단추를 두는가, 별도 창(BrowserWindow)으로 띄우는가? → 답변: 창 거의 전체 모달(`ZBCModal`에 창 크기 - 여백 크기 하나 추가, 별도 창·최대화 단추 없음) (2026-11-18)
- [x] "맨 왼쪽 인덱스"의 의미 — 파일 전체 축소 위치 막대(차이 위치 표시·클릭 이동)인가, 각 패널의 줄 번호 열인가, 둘 다인가? (줄 번호는 이미 있음) → 답변: 둘 다 — 맨 왼쪽에 축소 위치 막대(차이 표시·누르면 이동)를 새로 두고, 각 패널 줄 번호는 유지 (2026-11-18)
- [x] 색 표시 — 모든 차이를 빨간 계열 하나로 통일하는가(참고 화면), 추가·삭제·변경을 지금처럼 색으로 나누되 톤만 바꾸는가? 하단 줄 비교에서 줄 안의 다른 글자만 더 진하게 강조(문자 단위 diff)하는가? → 답변: 다른 줄은 빨간 계열 하나로 통일(빈 쪽은 빗금), 하단 줄 비교에서 다른 글자만 진하게 강조(문자 단위 diff를 shared 순수 함수로 새로 구현) (2026-11-18)
- [x] 키보드 — 툴바 화살표 외에 다음·이전 차이 단축키(예: Alt+↓/Alt+↑ 또는 F8/Shift+F8)와 위·아래 화살표로 줄 선택 이동을 지원하는가? → 답변: Alt+↓ 다음 차이·Alt+↑ 이전 차이, ↑/↓로 선택 줄 이동(하단 비교 갱신) (2026-11-18)

## 결과 (Outcome)
- 2026-11-18 완료: 비교 모달을 창 크기로 키워 좌우 패널 머리글(상대 경로)·툴바(이전/다음 차이·"차이 n곳 중 k")·위치 막대(hunk 표시·클릭 이동)·하단 원본/대상 2줄 비교(문자 단위 강조)를 갖춘 뷰어로 재구성했다. 차이는 `--danger-weak` 한 색으로 통일하고 빈 칸은 diff 모드에서만 빗금 처리하며, Alt+↑/↓·↑/↓ 이동과 첫 hunk 자동 선택을 넣었다.
- 읽기 전용 유지: main·preload·IPC·`package.json` diff 0줄, 편집·복사·저장 0건, 신규 의존성 0. check 86파일 1,481·format:check 398파일·test:int 79(+19 skip)·E2E 25(콘솔 오류 0)·build:win 0.1.84 통과, 정합성 1-pass FAIL 2건 수정 후 PASS_WITH_NOTES.
- 상세: [result.md](result.md)

## 작업 (Tasks)
- [x] T-01 [P2] 준비 — A-1 결정(IPC 무변경, 패널 머리글은 상대 경로만 — `itfFileDiffData`에 루트 없음), 태스크 분해 (2026-11-18)
- [x] T-02 [P2] shared `diffChars`(공통 앞뒤 절단 + 문자 LCS + `CHAR_DIFF_MAX_CHARS=2000` 상한 + 서로게이트 경계 보정) + 단위 테스트 (2026-11-18)
- [x] T-03 [P2] hunk·위치 막대 모델(`typDiffViewMode`·`listHunks`·`hunkIndexOf`·`findNextHunk`·`findPrevHunk`·`toMarkerRatios`) + 단위 테스트 (2026-11-18)
- [x] T-04 [P2] `ZBCModal size="full"` + `FileDiffModal` 재구성(툴바·머리글·위치 막대·선택 행·하단 2줄 비교·키보드), `useVirtualRows` `attachRef` 도입 (2026-11-18)
- [x] T-05 [P2] E2E 갱신·마감(`compare-diff` 확장·`compare-virtual` 신규, CHANGELOG, build:win) (2026-11-18)
