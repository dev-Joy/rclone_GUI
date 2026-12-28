# Result: '다시 비교' 뒤 초점·비교 실패 표시와 창의 이중 스크롤 막대 고치기
- Intent: [INT-20261229-065653](intent.md) | 완료일: 2026-12-29 | Tier: 2 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- `다시 비교`나 `비교 중지`를 누르면 초점이 결과 영역(탭 본문)으로 옮겨져, 단추가 사라져도 이어서 조작할 수 있다.
- 비교 실패가 마지막 실행보다 나중이면 옛 실행 결과 대신 비교 오류가 보인다. 비교를 취소하면 전처럼 이전 실행 결과로 돌아간다.
- 내용이 긴 창에도 세로 스크롤 막대가 하나만 보인다. main·preload·shared·의존성 변경은 없다.

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `src/stores/compare-store.ts` | 수정 | 비교 실패 시각 `errorAt` 저장(취소는 null, BUSY 흐름 유지) |
| `src/lib/job-steps.ts` | 수정 | `runPanelShown`이 비교 실패와 마지막 실행의 시각을 비교 |
| `src/pages/JobWorkspace.tsx`·`.module.css` · `src/pages/JobActivityBar.tsx` | 수정 | `다시 비교`·`비교 중지` 때 탭 본문으로 초점 이동, 초점 테두리 |
| `src/components/ZBCModal.css` · `src/pages/HistoryDetail.module.css` | 수정 | 공용 창 본문 최대 높이 `calc(100vh - 50px)`, 국소 규칙 삭제 |
| `tests/unit/job-steps.test.ts` · `tests/unit/renderer/compare-store.test.ts` | 수정 | 단위 테스트 5건 추가 |
| `tests/e2e/`의 `job-menu` · `smoke` · `auto-history` · `app-harness.ts` | 수정 | E2E 3건(비교 실패·비교 중지·설정 창 스크롤) 추가, `다시 비교`를 키보드와 초점으로 확인 |
| `docs/specs/MVP_SPEC.md` · `docs/code-asset-index/COMPONENTS.md` · `docs/CHANGELOG.md` · `docs/works/` | 수정 | 표시 우선순위·접근성, `runPanelShown` 설명, 변경 이력, `[TASK_049]` |
| `package.json` · `CHANGELOG.md` · `VERSION_HISTORY.md` | 수정 | 버전 0.1.113·0.1.114(의존성 변경 없음) |

### 설계와 달라진 점
- D-02는 초점 이동을 `#run-recompare`로 한정했지만 `비교 중지`(`#job-stop`)까지 넓혔다. FR-2가 취소 뒤 초점도 요구하기 때문이다. 상단 `#job-compare`로 시작한 비교를 중지할 때도 적용된다. 실행 중지는 그대로다.
- 초점 테두리가 내용과 겹쳐 탭 본문에 음수 여백을 더했다(내용 위치는 그대로).
- `auto-history.spec.ts`의 `f_ExpectFits`를 `app-harness.ts`의 `expectDialogFits`로 옮겨 함께 쓴다(기대값 그대로).

## 검증 결과
최종 전체 검증은 2026-12-29 Windows에서 커밋 5e90c27의 코드로 실행했다. 그 뒤 바뀐 것은 문서와 버전뿐이다. 모두 종료 코드 0, 재시도 없음.

| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | [spec.md](spec.md), [plan.md](plan.md) — Tier 2 |
| 정적 분석·린트 | Pass | tsc node·web 오류 0, oxlint 365파일·eslint 경고 0, `format:check` 431파일 |
| 단위·통합 테스트 | 단위 Pass / 통합 미수행(사유: main·파서·빌더 변경 없음) | 단위 98파일 1,842건 통과 |
| 브라우저 검증(ego→Aside→Playwright) | Pass | Playwright Electron E2E 40건 통과, 건너뜀 0, 콘솔 오류 0 |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 응용 앱 저장소 — 전역 배포 경로 없음) / 패키징 Pass | 설치 파일 `rcloneGUI-Setup-0.1.113.exe` 생성 |
| 수용 기준 | AC-1~AC-8 모두 충족 | 정합성 검증 보고, AC-8은 재검증 결과로 확정 |
| 정합성 게이트 | 조건부-실행 / 근거: 저위험 조건 ①·③ 미충족 / 방식: 1-pass + 재판정 1회 / 미검증: 해당 없음 | 오케스트레이터 §A 판정 기록 |
| zAgent-conformance-reviewer | PASS_WITH_NOTES (차단 0건) | 최초 FAIL 1건(비교 중지 뒤 초점 상실)을 수정 1회로 해결. NOTE는 기존 동작이거나 문서·기록 사항이라 비차단 |

- 새 E2E 3건과 `다시 비교` 초점 확인은 고치기 전 코드에서 실패했다. 비교 중지 E2E는 고친 뒤 5회 연속 통과했다.
- 설정 창 dialog의 scrollHeight/clientHeight(배율 1.5): 960x640 556/555 → 554/554, 1280x800 716/715 → 714/714.

## 잔여 리스크 및 후속
- 검증의 한계:
  - 비교 중지 E2E는 비교 IPC를 가짜로 바꿔 화면 동작만 본다. 실제 rclone 비교의 중지는 이번에 돌리지 않았다(그쪽 코드 변경 없음).
  - BUSY 뒤의 초점과 실행 중지의 초점은 E2E가 없고 코드로만 확인했다.
- 후속 후보(모두 비차단):
  - 비교 실패 화면 아래에 기존 문구 '아직 비교하지 않았습니다'가 함께 보인다.
  - `#job-compare`를 키보드로 누른 뒤와 `PlanDriftModal`의 `다시 비교` 뒤 초점은 범위 밖으로 남겼다.
  - 다른 작업에 갔다 오면 비교 오류가 사라지고, 비교 실패 뒤 BUSY가 나면 앞선 비교 오류가 사라진다(기존 동작).
- 알려진 제약: - (해당 사항 없음) / 롤백: 관련 커밋을 `git revert`한다. DB·설정 형식 변경은 없다.

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: `docs/works/WORKS_HISTORY.md` `[TASK_049]` · 커밋/PR: c5c51c8(문서 등록) · 0cb007b(Phase 1) · 5e90c27(Phase 2) · done 전이 커밋 - (미확정)
