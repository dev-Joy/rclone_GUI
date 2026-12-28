---
id: INT-20261228-124122
title: 파일 내용 비교 화면을 좌우 독립 패널과 본문 글자 강조로 개선
status: done
priority: P2
created: 2026-12-28
updated: 2026-12-28
updated_at: 2026-12-28T12:41:22+09:00
---

# Intent: 파일 내용 비교 화면을 좌우 독립 패널과 본문 글자 강조로 개선

## 문제 (Problem)
- 동기화 전에 변경 파일을 검토하는 앱 사용자(작성자 본인)가 INT-010 뷰어에서 좌우를 나란히 읽기 어렵다.
- (a) 오른쪽 열의 시작 위치가 줄마다 다르다. `.row`가 `width:max-content; min-width:100%`, `.cell`이 `flex:1 0 auto`이기 때문이다(CSS 정적 확인, 실행 측정은 안 함).
- (b) 본문은 배경색만 있어, 줄 안 어느 글자가 다른지는 선택한 줄의 하단 비교에서만 보인다.
- (c) 머리글이 양쪽 모두 같은 상대 경로라 어느 폴더의 언제 파일인지 모른다.
- (d) 차이 수·줄 번호·인코딩이 툴바와 하단에 흩어져 있다.

## 제안 결과 (Proposed outcome)
- R1 본문 글자 강조: 다른 줄의 글자는 빨간 계열로 보이고, 변경 줄 안에서 양쪽이 같은 글자는 기본 글자색으로 보인다.
- R2 좌우 독립 패널: 테두리 있는 두 패널이 50:50으로 고정되고 패널마다 머리글이 있으며, 오른쪽 열이 줄마다 어긋나지 않는다.
- R3 패널 머리글에 원본·대상 각각의 전체 경로와 수정 시각이 보인다.
- R4 맨 아래 상태 표시줄 한 줄에 차이 개수·선택한 줄 번호·인코딩이 모여 보인다.
- R5 긴 줄은 좌우가 함께 가로 스크롤되고, 세로도 항상 함께 스크롤된다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: 동기화 전 변경 파일을 검토하는 앱 사용자(작성자 본인).
- 화면: `src/pages/FileDiffModal.tsx`, `src/pages/FileDiffModal.module.css`, `src/pages/CompareView.tsx`, `src/lib/file-diff-view.ts`.
- 필요 시: `src/lib/use-virtual-rows.ts`, `src/shared/types/file-diff.ts`(target), `src/components/themes/default.css`.
- 테스트: `tests/e2e/compare-diff.spec.ts`, `tests/unit/file-diff-view.test.ts`.

## 제약 (Constraints)
- main·preload·IPC·`command-builder.ts`·전송 경로 변경 0, 신규 의존성 0.
- 행 높이 22px 가상 목록을 유지한다.
- 기존 동작 유지: 위치 막대, 이전/다음 차이, Alt+↑/↓, ↑/↓, 하단 2줄 비교, 빗금, 첫 차이 자동 선택.
- 기존 분기 유지: 2MB 상한, 바이너리, 한쪽 미리보기, 상한 초과.
- 글자 비교는 `diffChars`를 재사용하고(`CHAR_DIFF_MAX_CHARS = 2000`), 보이는 행만 계산해 캐시한다.
- 전체 경로는 쪽별 상대 경로(항목의 `source.path`·`dest.path`)로 만든다. 대소문자·유니코드 정규화가 쪽마다 다를 수 있다.
- `joinRootRelative`가 던지면 상대 경로 표시로 폴백한다.
- 작업 저장 뒤 rev가 맞지 않을 때 잘못된 루트를 표시하지 않는다. `PLAN_STALE` 응답 뒤에는 머리글을 그리지 않는다.
- 전체 경로를 로그·오류·fixture에 남기지 않는다(AGENTS.md 1.4).
- 색은 앱 테마 토큰을 쓴다.
- 완료 기준: `pnpm run check`, `pnpm run format:check`, `pnpm run test:e2e`(콘솔 오류 0, Windows PowerShell), `pnpm run build:win` 통과, `docs/CHANGELOG.md` 한 줄.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: "파일 비교하는 부분 해당 UI 참고해" (출처: 2026-12-28 대화 요청, WinMerge 형태 좌우 비교 뷰어 스크린샷 첨부. 스크린샷 속 실제 경로는 AGENTS.md 1.4에 따라 기록하지 않음)
- D-01: 분해 — 그룹 1/1(R1~R5) 묶음, 근거: 같은 모달의 같은 행 구조를 함께 고침(③④) / 폐기 대안: 항목별 intent 분리
- D-02: 본문 글자 강조, 좌우 독립 패널, 전체 경로·수정 시각, 하단 상태 표시줄 4개 항목을 모두 채택한다 — 근거: 사용자 확정 2026-12-28 / 폐기 대안: 없음
- D-03: 긴 줄은 좌우 함께 가로 스크롤한다 — 근거: 사용자 확정 2026-12-28 / 폐기 대안: 좌우 따로 스크롤, 자동 줄바꿈(행 높이 22px 고정 가상 목록이 깨짐)
- D-04: 읽기 전용을 유지하고 편집·좌우 복사를 넣지 않는다 — 근거: INT-010 D-02 승계(원본 훼손 우려) / 폐기 대안: 참고 화면처럼 편집·복사 제공
- D-05: INT-010의 '상대 경로만' 결정(T-01 A-1)을 바꿔 전체 경로를 표시하되 IPC는 바꾸지 않는다 — 근거: 사용자 확정, 루트·쪽별 경로·수정 시각을 renderer가 이미 갖고 있음 / 폐기 대안: `compare:fileDiff` 응답 확장
- D-06: 수정 시각은 비교 시점 값을 쓴다. 비교 뒤 파일이 바뀌면 내용은 최신이고 시각은 비교 때 값일 수 있다 — 근거: 목록 표시와 같은 값 / 폐기 대안: 열 때 main에서 다시 조회(IPC 변경 필요)
- 참조: `src/pages/FileDiffModal.module.css:95-100` `.row` `width: max-content; min-width: 100%; height: 22px`
- 참조: `src/pages/FileDiffModal.module.css:118-123` `.cell` `flex: 1 0 auto`, `white-space: pre`
- 참조: `src/pages/FileDiffModal.tsx:328,330` 원본·대상 머리글이 모두 `target.path`
- 참조: `src/pages/CompareView.tsx:37-39,58` renderer가 `job`을 props로 받아 `job.source`·`job.destination`을 쓸 수 있음
- 참조: `src/shared/types/compare.ts:24-28,35-36` `itfDiffSide`(`path`·`size`·`modTimeMs`)와 항목의 `source`·`dest`(없으면 null)
- 참조: `src/shared/path-utils.ts:409-425` `joinRootRelative(root: itfParsedPath, rel)` — 빈 경로·제어문자·절대 경로·드라이브 문자·`..`이면 던짐
- 참조: `src/shared/format.ts:60-63` `formatModTime` — null이면 "—"
- 참조: `src/shared/text-diff.ts:352-403` `diffChars`, `src/shared/text-diff.ts:33` `CHAR_DIFF_MAX_CHARS = 2000`(가운데 길이 합이 넘으면 가운데 전체를 다른 구간 하나로 처리)
- 범위 밖·전제: 편집·병합·저장, 3-way, 문법 강조, 줄 짝짓기 알고리즘 변경, 별도 창, 원본 도구의 메뉴·아이콘 복제는 하지 않는다.
- 환경·재현: Windows Electron 앱. 비교 → '변경' 행 더블클릭 → 길이가 다른 줄이 있으면 오른쪽 열이 어긋남.
- 인계 지시: `z_skill_intent_to_specplan`으로 `spec.md`·`plan.md` 작성 → 구현까지 진행한다(사용자 확정). Tier 2 예상.
- 관련 intent: INT-009, INT-010

## 미해결 질문 (Open questions)
- 없음

## 작업 (Tasks)
- [x] T-01 [P2] 순수 함수(머리글·글자 비교 캐시·최대 표시 폭·인코딩 문구)와 단위 테스트 (2026-12-28)
- [x] T-02 [P2] 가상 목록 훅 반환값 추가와 모달 머리글 값 전달 (2026-12-28) (depends: T-01)
- [x] T-03 [P2] 좌우 패널·본문 글자 강조·상태 표시줄·공유 가로 스크롤 구현 (2026-12-28) (depends: T-01, T-02)
- [x] T-04 [P2] E2E 갱신·추가, Windows 전체 검증, 문서 기록 (2026-12-28) (depends: T-03)

## 결과
- 2026-12-28 완료: 내용 비교 화면을 같은 너비의 좌우 패널로 바꾸고 본문 글자 강조, 쪽별 전체 경로·수정 시각, 하단 상태 표시줄, 좌우 함께 가로 스크롤을 넣었다(main·IPC·의존성 변경 0).
- Windows 검증(`check` 91파일 1,591·`format:check` 411파일·`test:e2e` 34·`build:win`) 통과, 정합성 1-pass `PASS_WITH_NOTES`(수정 필요 0건). 커밋 448b3c7, 버전 0.1.95.
- 상세: [result.md](result.md)
