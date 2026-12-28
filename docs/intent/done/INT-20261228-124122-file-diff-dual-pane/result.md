# Result: 파일 내용 비교 화면을 좌우 독립 패널과 본문 글자 강조로 개선
- Intent: [INT-20261228-124122](intent.md) | 완료일: 2026-12-28 | Tier: 2 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- 내용 비교 화면을 같은 너비의 원본·대상 패널로 나눠, 줄 길이와 관계없이 오른쪽 시작 위치가 같다. 긴 줄은 좌우가 함께 가로로 스크롤되고 줄 번호는 제자리에 남는다.
- 본문에서 다른 글자만 빨간색으로 보이고(공백 차이는 밑줄), 패널 머리글에는 쪽별 전체 경로와 비교 시점 수정 시각이, 맨 아래 상태 표시줄에는 차이 수·선택 줄·줄 수·인코딩이 보인다.
- 읽기 전용을 유지했고 main·preload·IPC·의존성은 바꾸지 않았다. 구현 전에 설계 보정 B-1~B-8을 spec·plan에 반영했다(FR/AC 변경 없음).

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `src/lib/file-diff-view.ts` | 수정 | `buildDiffHeader`·`createCharDiffCache`·`collectWideChars`·`maxTextWidth` 추가, `encodingNote`를 `encodingText`로 교체 |
| `src/lib/use-virtual-rows.ts` | 수정 | 반환값 `scrollLeft`·`viewportWidth` 추가 |
| `src/pages/CompareView.tsx` | 수정 | 모달을 여는 시점에 쪽별 머리글 값을 만들어 전달 |
| `src/pages/FileDiffModal.tsx` · `src/pages/FileDiffModal.module.css` | 수정 | 50:50 패널, 본문 글자 강조, 머리글, 상태 표시줄, 공유 가로 스크롤 |
| `tests/unit/file-diff-view.test.ts` · `tests/e2e/compare-diff.spec.ts` | 수정 | 순수 함수 단위 테스트, 패널 정렬·글자색·머리글·가로 스크롤 E2E 추가 |
| `docs/CHANGELOG.md` · `docs/specs/MVP_SPEC.md` · `docs/works/WORKS.md` · `docs/works/WORKS_HISTORY.md` | 수정 | 사용자 변경 이력, 화면 설명, `[TASK_042]` 작업 내역 |
| `package.json` · `CHANGELOG.md` · `VERSION_HISTORY.md` | 수정 | 커밋 때 버전 0.1.95로 갱신(의존성 변경 없음) |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | [spec.md](spec.md) §6, [plan.md](plan.md) §1~§6 — Tier 2, 설계 보정 B-1~B-8 반영 |
| 정적 분석·린트 | Pass | Windows `pnpm run check`(typecheck·lint 포함), `pnpm run format:check` 411파일 |
| 단위·통합 테스트 | 단위 Pass / 통합 미수행(사유: main·파서·빌더 변경 0) | `pnpm run check` 단위 91파일 1,591 통과. `pnpm run test:int`는 생략 |
| 브라우저 검증(ego→Aside→Playwright) | Pass | Windows `pnpm run test:e2e` 34 통과·건너뜀 0·콘솔 오류 0(Playwright Electron). 화면 확인: 라이트·다크, 1280×860·960×640 조합 40회 좌표·대비 측정, 잘림·겹침 0, 대비 최소 4.85(빨간 글자). 다크는 `data-theme`을 직접 지정해 확인 |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 응용 앱 저장소 — 전역 배포 경로 없음) / 패키징 Pass | Windows `pnpm run build:win` 성공. 커밋 전 빌드라 산출물 버전은 0.1.94로 표기되며 이번 변경을 포함한다 |
| 정합성 게이트 | 조건부-실행 / 근거: 저위험 ①·③ 미충족 / 방식: 1-pass / 미검증: 해당 없음 | 오케스트레이터 §A 판정 기록(수정 루프 0회) |
| zAgent-conformance-reviewer | PASS_WITH_NOTES | 수정 필요 0건, 비차단 NOTE 5건: ① `tests/e2e/compare-diff.spec.ts:212` 실패 시 임시 경로 출력 가능 ② 글자 종류가 많으면 첫 열기 지연 ③ NFD 한글 폭 과대 측정 가능 ④ `COMPONENTS.md` 미반영 ⑤ plan §3 T-01 표기 |

## 잔여 리스크 및 후속
- 후속 intent 후보: ① 글자 종류가 많은 파일의 첫 열기 지연 줄이기 ② 매우 긴 한 줄의 글자 미표시 원인 확인 ③ `docs/code-asset-index/COMPONENTS.md` 갱신
- 알려진 제약(지연): 서로 다른 한자 20,992종이 있는 파일은 첫 열기가 약 2.3초, 한글 11,172종이 있는 2MB 파일은 0.4~0.7초 더 걸린다.
- 알려진 제약(표시): ASCII 한 줄이 약 100만 자를 넘으면 글자가 표시되지 않는다(변경 전부터 있던 문제, 원인 미확인). 긴 경로는 뒤가 말줄임되며 `title`로 전체를 확인한다.
- 화면 미확인: 2MB 초과·읽기 실패·`PLAN_STALE` 분기, 실제 앱의 EUC-KR·BOM·UNC·remote 경로 표시, 모달을 연 채 창 크기 변경, 시스템 테마 자동 전환.
- 롤백: `git revert 448b3c7`. 저장 데이터·설정 변경이 없어 추가 복구는 필요 없다.

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: `docs/works/WORKS_HISTORY.md` `[TASK_042]` · 커밋/PR: `448b3c7` (버전 0.1.95)
