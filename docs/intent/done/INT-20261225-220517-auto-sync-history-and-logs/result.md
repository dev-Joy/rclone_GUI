# Result: 상단 막대 자동 실행 기록 모아보기 및 rclone 로그 열람
- Intent: [INT-20261225-220517](intent.md) | 완료일: 2026-12-26 | Tier: 2 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- 자동 실행이 바꿀 것 없음(`noop`)으로 끝나도 로그 파일 없이 요약 이력(`logFile: null`)을 남기고, `history:list`에 `triggers` 필터(상수 SQL, DB 스키마 버전 유지)를 더해 모든 작업의 자동 실행 기록만 최신순으로 조회한다.
- 상단 막대 `자동 기록` 단추로 여는 `AutoHistoryModal`(방식·결과·작업·`변경 없음 숨기기` 필터 4종, 중첩 상세·로그)을 추가하고, 상태는 격리 스토어 `auto-history-store`에 두어 작업별 `기록` 탭과 섞이지 않게 했다.
- 사용자 추가 요청으로 상세 모달의 가로 넘침(내용 748/표시 559 → 743/743)과 이중 스크롤을 해소하고, 목록의 걸린 시간·내용 열이 가로 스크롤 없이 보이게 했다(1015/714 → 714/714). 재발 방지로 E2E 넘침 단언을 넣었다.

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `src/main/services/run-service.ts` | 수정 | 자동 실행 `noop`도 요약 이력(`logFile: null`·`stats: null`)으로 기록하고 `lastRun.runId` 연결 |
| `src/shared/schemas/history.ts` · `src/main/store/history-store.ts` | 수정 | `history:list` 입력에 `triggers`(1~3개) 추가, 상수 SQL 2개로 `limit`·`offset` 전에 필터 |
| `src/lib/history-view.ts` | 수정 | 결과 필터에 `바꿀 것 없음` 추가, `filterAutoHistory`·`autoHistoryJobOptions` 순수 함수 추가 |
| `src/stores/auto-history-store.ts` | 신규 | 자동 실행 기록 전용 격리 스토어(목록·필터·선택·로그, 자동 실행이 끝나면 다시 조회) |
| `src/stores/ui-store.ts` | 수정 | `autoHistoryOpen`·`openAutoHistory`·`closeAutoHistory` 추가 |
| `src/pages/AutoHistoryModal.tsx` · `src/pages/AutoHistoryModal.module.css` | 신규 | 자동 실행 기록 모달(필터 4종·표·중첩 상세), 고정 열 폭으로 가로 스크롤 제거 |
| `src/pages/HistoryDetail.tsx` · `src/pages/HistoryDetail.module.css` | 수정 | props 기반 `HistoryDetailModal` 분리, `size="wide"`·최소 폭 제거·높이 보정으로 가로 넘침과 이중 스크롤 해소 |
| `src/pages/TopBar.tsx` · `src/pages/TopBar.module.css` · `src/pages/HomePage.tsx` | 수정 | `자동 기록` 단추(좁아져도 단추는 잘리지 않음)와 모달 마운트 |
| `src/pages/HistoryView.tsx` | 수정 | 빈 상태 문구에서 "바꿀 파일이 없던 자동 실행은 남기지 않습니다" 제거 |
| `tests/unit/{history-view,os-run-queue,run-service,schemas,stores}.test.ts` · `tests/unit/renderer/{fake-api.ts,ui-store.test.ts}` | 수정 | `noop` 기록·저장 실패 폴백·`triggers`·필터·모달 열림 상태 단위 테스트 갱신·보강 |
| `tests/unit/renderer/auto-history-store.test.ts` | 신규 | 격리 스토어 단위 테스트 |
| `tests/integration/{auto-run,history-log,run.scope}.test.ts` | 수정 | `noop` 요약 이력·로그 파일 미생성·IPC 조회와 로그 없음 응답 확인 |
| `tests/e2e/auto-history.spec.ts` | 신규 | 모아보기·필터·상세 로그·`기록` 탭 비간섭과 1280x800·960x640 넘침 단언 |
| `docs/specs/MVP_SPEC.md` · `docs/code-asset-index/COMPONENTS.md` | 수정 | `noop` 기록·`triggers`·모달 반영, 신규 공통 자산 등록 |
| `docs/CHANGELOG.md` · `docs/works/WORKS.md` · `docs/works/WORKS_HISTORY.md` | 수정 | 변경 이력 2줄, `[TASK_040]` 작업 내역 기록 |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | [plan.md](plan.md) §1~§6 — Tier 2 산정, Step 1~6 및 T-01~T-06 매핑 |
| 정적 분석·린트 | Pass | Windows `pnpm run format:check`(409파일)·`pnpm run check`(typecheck·lint 포함), 화면 수정 후 실행, 독립 재검증 Exit 0 |
| 단위·통합 테스트 | Pass | Windows `pnpm run check` 단위 90파일 1,535(화면 수정 후, 독립 재검증 Exit 0), `pnpm run test:int` 80 passed \| 19 skipped(외부 환경 미설정). `test:int`는 화면 수정 전 실행이며 이후 main 코드 변경 없음 |
| 브라우저 검증(ego→Aside→Playwright) | Pass | Windows `pnpm run test:e2e` 30 passed, renderer 콘솔 오류 0건(Playwright Electron, 화면 수정 후, 독립 재검증 Exit 0) |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 응용 앱 저장소 — 전역 `sync`/Status 배포 경로 없음) / 패키징 Pass | Windows `pnpm run build:win` 0.1.92 통과(화면 수정 후) |
| 정합성 게이트 | 조건부-실행 / 근거: 저위험 조건 ①(변경 파일 3개 초과·다중 모듈)·③(FR 8건 + AC 9건 > 3건) 미충족 / 방식: 1-pass + 재판정 1회 / 미검증: 해당 없음 | 오케스트레이터 §A 판정 기록 |
| zAgent-conformance-reviewer | PASS_WITH_NOTES | 1차 `FAIL`(`MVP_SPEC.md`·`COMPONENTS.md`가 옛 `noop` 동작 서술, 코드 결함 0건) → 문서 수정 → 새 세션 재판정 1회 `PASS_WITH_NOTES`. 비차단 근거: 화면 수정 후 로그에 종료 코드가 기록되지 않았으나 독립 재검증에서 `check`·`format:check`·`test:e2e` Exit 0 확인 |

## 잔여 리스크 및 후속
- 후속 intent 후보: ① 내용이 긴 다른 모달에서도 `ZBCModal` 테두리 2px 때문에 스크롤바가 겹칠 수 있음 ② 자동 기록 목록의 작업 필터에서 긴 이름이 말줄임표 없이 잘림 ③ 고빈도 `noop`의 `historyLimit` 점유([plan.md](plan.md) §5)
- 알려진 제약: 자동 실행 일시정지 상태의 `자동 기록` 단추는 코드로만 확인했고 화면에서 실행해 보지 않았다 / 롤백(커밋 전 기준): `git checkout -- src/shared/schemas/history.ts src/main/store/history-store.ts src/main/services/run-service.ts src/lib/history-view.ts src/stores/ui-store.ts src/pages/HistoryDetail.tsx src/pages/HistoryDetail.module.css src/pages/HistoryView.tsx src/pages/HomePage.tsx src/pages/TopBar.tsx src/pages/TopBar.module.css tests/unit/history-view.test.ts tests/unit/os-run-queue.test.ts tests/unit/run-service.test.ts tests/unit/schemas.test.ts tests/unit/stores.test.ts tests/unit/renderer/fake-api.ts tests/unit/renderer/ui-store.test.ts tests/integration/auto-run.test.ts tests/integration/history-log.test.ts tests/integration/run.scope.test.ts docs/specs/MVP_SPEC.md docs/code-asset-index/COMPONENTS.md docs/CHANGELOG.md docs/works/WORKS.md docs/works/WORKS_HISTORY.md` 및 `rm -f src/pages/AutoHistoryModal.tsx src/pages/AutoHistoryModal.module.css src/stores/auto-history-store.ts tests/e2e/auto-history.spec.ts tests/unit/renderer/auto-history-store.test.ts`

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: `docs/works/WORKS_HISTORY.md` `[TASK_040]` · 커밋/PR: `- (미확정)`
