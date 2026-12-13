# Result: 파일 내용 비교 화면을 차이 탐색이 쉬운 좌우 비교 뷰어로 개선
- Intent: [INT-010](intent.md) | 완료일: 2026-11-18 | Tier: 2 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- 비교 모달을 창 크기(100vw−32 × 100vh−48)로 키우고 좌우 패널 머리글(라벨+상대 경로)·툴바(이전/다음 차이·"차이 n곳 중 k")·맨 왼쪽 위치 막대(hunk 표시·보이는 영역·클릭 이동)를 갖춘 뷰어로 재구성했다. 줄 선택 시 화면 아래에 원본(위)·대상(아래) 2줄 비교를 문자 단위 강조(mark)로 보여 주고, Alt+↑/↓·↑/↓로 이동하며 첫 hunk를 자동 선택한다.
- shared에 `diffChars`(공통 앞뒤 절단 + 문자 LCS + `CHAR_DIFF_MAX_CHARS=2000` 상한 + 서로게이트 경계 보정), `file-diff-view`에 `typDiffViewMode`·`listHunks`·`hunkIndexOf`·`findNextHunk`·`findPrevHunk`·`toMarkerRatios`를 더했고, `useVirtualRows`에 `scrollTop`·`viewportHeight`·`attachRef`를 도입했다. 차이 표시는 `--danger-weak` 한 색으로 통일하고 빈 칸은 diff 모드에서만 빗금 처리한다.
- 읽기 전용은 그대로다: main·preload·`src/shared/ipc-contract.ts`·`package.json` diff 0줄, 편집·복사·저장·clipboard 동작 0건, 신규 의존성 0.

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `src/shared/text-diff.ts` | 수정 | `CHAR_DIFF_MAX_CHARS=2000`·`itfCharSpan`·`diffChars` — 공통 앞·뒤 절단 + 문자 LCS, 상한 초과 시 구간만 강조, 서로게이트 쌍 경계 보정 |
| `src/lib/file-diff-view.ts` | 수정 | `typDiffViewMode`(`diff`/`same`/`oneSide`/`tooMany`)·`mode`, `listHunks`·`hunkIndexOf`·`findNextHunk`·`findPrevHunk`·`toMarkerRatios` |
| `src/lib/use-virtual-rows.ts` | 수정 | 반환에 `scrollTop`·`viewportHeight` 추가, `attachRef`(callback ref) 도입 — 부착 시점에만 리스너를 걸어 요소 부재 구간 리스너 미부착 방지 |
| `src/components/ZBCModal.tsx`·`ZBCModal.css` | 수정 | 크기 유니온에 `full` 추가(전용 클래스, 기존 `default`·`wide` 값 불변) |
| `src/pages/FileDiffModal.tsx`·`FileDiffModal.module.css` | 수정 | 툴바·좌우 머리글·위치 막대·선택 행 outline·하단 2줄 비교·키보드 이동, tone 3색 → `--danger-weak` 통일·빈 칸 빗금(`[data-mode="diff"]` 한정), CSS는 `@layer pages` |
| `src/pages/CompareTable.tsx`·`CompareTree.tsx` | 수정 | `useVirtualRows` 소비처를 `attachRef`로 갱신(리스너 부착 경로 단일화) |
| `tests/unit/text-diff.test.ts`·`tests/unit/file-diff-view.test.ts` | 수정 | `diffChars`(같음·한 글자·빈 문자열·상한·한글/서로게이트)와 hunk·위치 막대·모드 경계 테스트 |
| `tests/e2e/compare-diff.spec.ts` | 수정 | 머리글·"차이 n곳 중 k"·다음/이전 단추·Alt+↑/↓·하단 비교 표시·위치 막대·첫 hunk 자동 선택·콘솔 오류 0 |
| `tests/e2e/compare-virtual.spec.ts` | 신규 | 60파일 평면·트리 가상 목록 회귀(평면 painted 27·scrollHeight 1860/clientHeight 494, 트리 painted 26) |
| `docs/CHANGELOG.md` | 수정 | 사용자에게 보이는 변경 한 줄(AC-10) |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`code-planner`) | 완료 | [plan.md](plan.md) §1~§6 — Tier 2 산정(main·IPC·전송 경로 무변경), Step 0~6 원자 계획, 태스크 매핑 T-01~T-05 |
| 정적 분석·린트 | Pass | `pnpm run check`(Windows PowerShell) 종료 코드 0 — typecheck + oxlint + eslint 0건, 단위 86파일 1,481 통과. `pnpm run format:check` 종료 코드 0(398파일) |
| 단위·통합 테스트 | Pass | `pnpm run check` 단위 86파일 1,481 통과 / `pnpm run test:int` 종료 코드 0 — 79 pass / 19 skip(외부 remote 환경 변수 없음 사유 출력) |
| 브라우저 검증(ego→Aside→Playwright) | Pass | `pnpm run test:e2e` 종료 코드 0 — 25 passed, 렌더러 콘솔 오류 0. 레이아웃 실측: dialog 1234.0×776.0(창 1266×824)·grid 1182.7×543.0·marker 10.0×543.0·하단 요약 하단 763.3 ≤ 776. 40행 픽스처: `scrollTop=338/max=338`, footerLineNo 20→38→40, Alt+↓·막대 클릭 후 선택 행 가시 |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 응용 앱 저장소 — `scripts/sync`·전역 Status 배포 경로 없음) / 인코딩 Pass | `pnpm run format:check` 398파일 종료 코드 0, `pnpm run build:win` 종료 코드 0 — `dist/rcloneGUI-Setup-0.1.84.exe` |
| 정합성 게이트 | 조건부-실행 / 근거: 저위험 ① 미충족(변경 13파일·최상위 디렉터리 5개) / 방식: 1-pass + 수정 후 재판정 / 미검증: 해당 없음 | 오케스트레이터 §A 판정 기록. main·preload·`src/shared/ipc-contract.ts`·`package.json` diff 0줄(AC-9), 편집·복사·저장·clipboard 0건 |
| conformance-reviewer | PASS_WITH_NOTES | 1차 FAIL 2건 → 수정 → 재판정 PASS_WITH_NOTES. 해소: ① 요소 부재 시 리스너 미부착(가상 목록 10행 고정·보이는 영역 0) → `attachRef` + deps `[el]` ② 빗금이 `oneSide`/`tooMany` 분기에 누출 → `[data-mode="diff"]` 한정. CHANGELOG 1줄 추가(AC-10) |

## 잔여 리스크 및 후속
- 후속 intent 후보: `docs/code-asset-index/COMPONENTS.md`에 신규 export(`diffChars`·hunk 모델·`attachRef`) 미반영 — 생성형 스냅샷이라 다음 재생성 때 반영(별도 후속 불요)
- 알려진 제약: 향후 `useVirtualRows` 새 소비처가 `ref`를 직접 붙이면 리스너 미부착이 재발할 수 있어 주석으로 `attachRef` 사용을 안내한다. 위치 막대 클릭은 창이 매우 커 40행이 모두 보이면 `scrollTop` 단언이 성립하지 않는다(현 뷰포트 기준 통과). spec §3의 wide 사용처 목록에 JobEditor가 포함된 문구 오차가 있다(코드 영향 없음). 롤백: `git checkout -- src/ tests/ docs/CHANGELOG.md`

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: `docs/works/WORKS_HISTORY.md`(별도 작성 중 — 이 전이 시점 미기록) · 커밋/PR: `- (미확정)`
