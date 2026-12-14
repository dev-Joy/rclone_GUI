# Result: sync 실행 시 대상 폴더 삭제 대상 미삭제 원인 규명 및 대응
- Intent: [INT-20261213-214800](intent.md) | 완료일: 2026-12-14 | Tier: 3 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- 임시 폴더 기반 2회 비교 프로브(`scripts/probes/rclone-probes.mjs --only=stale-delete`, S1~S5 9케이스, fixture 27개)와 앱 코드 대조를 통해 대상 폴더 삭제 대상 잔류 원인이 rcloneGUI 결함이 아닌 rclone 자체 동작 특성(제외 패턴 `--delete-excluded` 미사용, IO 오류 시 삭제 생략, `--max-delete` 초과 `exit 7`, 전송 중 중단 시 `--delete-after` 미도달)임을 규명하고 `docs/knowhow/rclone-notes.md` #64에 기록했다.
- `AGENTS.md §1` 안전 규칙 1~6(`command-builder.ts` diff 0줄, DDL 무변경)을 유지한 채 `zDeleteDiagnostic` optional 스키마·`describeDeleteDiagnostic` 안내 헬퍼·`detectDeleteSkip`/`decideRunOutcome` 파서 연계·실행/이력/토스트/자동 알림 UI 및 폴더 삭제 수 표시를 구현하고 단위·통합·E2E 테스트를 추가했다.
- Windows PowerShell 전수 검증(`check` 88파일 1,496 passed·`format:check` 402파일·`test:int` 79 passed/19 skipped·`test:e2e` 26 passed 콘솔 오류 0건·`build:win` `0.1.88`)과 Tier 3 2-pass 정합성 검증(1차 순방향 `PASS_WITH_NOTES`·2차 반증 코드/테스트/안전 규칙 전원 `PASS`, 잔여 `docs/works/` T-06 수치 2줄 동기화 반영 완료)을 통과했다.

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `scripts/probes/rclone-probes.mjs` | 수정 | `--only=stale-delete` S1~S5 9케이스 비교 시나리오(안전 규칙 유지 vs 미적용, 임시 폴더 전용) 추가 |
| `tests/fixtures/rclone/stale-*.{exit,stderr,stdout}.txt` (27개) | 신규 | S1~S5 9케이스 실측 마스킹 출력 fixture 27개 저장 |
| `docs/knowhow/rclone-notes.md` | 수정 | #64 삭제 대상 잔류 원인 실측(날짜·버전·OS·명령·결과·앱 영향) 기록 |
| `src/shared/schemas/run.ts` | 수정 | `zDeleteSkipReason`·`zDeleteDiagnostic`·`zRunRecord.deleteDiagnostic`(optional, DDL 무변경·하위 호환) 추가 |
| `src/shared/delete-residual.ts` | 신규 | 삭제 잔류 원인별 사용자 안내·대응 문구 생성 헬퍼 `describeDeleteDiagnostic` 구현 |
| `src/main/parsers/log-parser.ts` | 수정 | rclone JSON 로그의 `"not deleting"` IO 오류 삭제 생략 감지 함수 `detectDeleteSkip` 추가 |
| `src/main/parsers/run-output.ts` | 수정 | `decideRunOutcome`에 `deleteDiagnostic` 구조화 판정 로직 추가 |
| `src/main/services/run-service.ts` | 수정 | 사전 확인 후 플래그 리셋·로그 감지 연계·실행 이력/이벤트/자동 결과에 `deleteDiagnostic` 반영 |
| `src/main/services/scheduler.ts` | 수정 | 자동 실행 결과 알림(`autoOutcomeNotice`)에 삭제 잔류 원인 안내 덧붙임 |
| `src/pages/RunView.tsx` · `src/pages/RunStatsGrid.tsx` | 수정 | 실행 화면 삭제 잔류 진단 안내(`#run-delete-diagnostic`) 및 폴더 삭제 수(`stats.deletedDirs`) 표시 보강 |
| `src/pages/HistoryDetail.tsx` · `src/stores/run-store.ts` | 수정 | 이력 상세 계획 삭제 폴더 수(`plan.deleteDirs`)·진단 안내(`#history-delete-diagnostic`) 및 완료 경고 토스트 보강 |
| `tests/unit/delete-residual.test.ts` · `log-parser.test.ts` · `run-output.test.ts` · `scheduler.test.ts` | 신규/수정 | 진단 헬퍼·로그 감지·결과 판정·스케줄러 알림 단위 테스트 추가 |
| `tests/integration/run.sync.test.ts` · `tests/e2e/delete-diagnostic.spec.ts` | 수정/신규 | 실제 rclone sync 삭제 진단 통합 테스트 및 Electron E2E(`#run-delete-diagnostic`·`#history-delete-diagnostic`·콘솔 오류 0건) 추가 |
| `docs/CHANGELOG.md` · `docs/works/WORKS.md` · `docs/works/WORKS_HISTORY.md` | 수정 | 사용자 변경 이력 및 `[TASK_037]` 작업·검증 내역 기록 |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | [plan.md](plan.md) §1~§6 — Tier 3 산정(프로브·파서·서비스·스키마·UI·E2E 다중 모듈 변경), Step 1~6 및 T-01~T-06 매핑 |
| 정적 분석·린트 | Pass | Windows PowerShell `pnpm run check` Exit 0(`tsc`·`oxlint`·`eslint` 오류 0), `pnpm run format:check` Exit 0(`oxfmt` 402파일) |
| 단위·통합 테스트 | Pass | Windows PowerShell `pnpm run check` Exit 0(`vitest` 단위 88파일 1,496 passed), `pnpm run test:int` Exit 0(79 passed / 19 skipped) |
| 브라우저 검증(ego→Aside→Playwright) | Pass | Windows PowerShell `pnpm run test:e2e` Exit 0(Playwright Electron E2E 26 passed, 콘솔 오류 0건) |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 응용 앱 저장소 — 전역 `sync`/Status 배포 경로 없음) / 패키징·안전 규칙 Pass | Windows PowerShell `pnpm run build:win` Exit 0(`0.1.88`), 안전 규칙 1~6(`command-builder.ts` diff 0줄) 유지 |
| 정합성 게이트 | 필수(하드) / 근거: ① Tier 3 / 방식: 2-pass / 미검증: 해당 없음 | 오케스트레이터 §A 판정 기록(Tier 3 상시 2-pass) |
| zAgent-conformance-reviewer | PASS_WITH_NOTES → 잔여 반영 완료 | 1차 순방향 `PASS_WITH_NOTES` · 2차 반증 코드/테스트/안전 규칙 전원 `PASS`, 잔여 `docs/works/` T-06 수치 2줄 동기화 동시 반영 완료 |

## 잔여 리스크 및 후속
- 후속 intent 후보: 사용자가 원할 경우 명시적 확인 절차 기반 위험 옵션(`--delete-excluded`·백업 없는 `--ignore-errors`) 허용 검토는 별도 합의로 분리
- 알려진 제약: 기존 안전 규칙 1~6을 유지하므로 제외 패턴 매칭 파일·IO 오류 발생 시 rclone 기본 동작에 따라 삭제가 생략되며 앱이 원인과 대응 방법을 안내함 / 롤백: `git checkout -- scripts/probes/rclone-probes.mjs src/ tests/ docs/knowhow/rclone-notes.md docs/CHANGELOG.md` (신규 파일 `src/shared/delete-residual.ts`·`tests/unit/delete-residual.test.ts`·`tests/e2e/delete-diagnostic.spec.ts`·`tests/fixtures/rclone/stale-*` 삭제)

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: `docs/works/WORKS_HISTORY.md` `[TASK_037]` · 커밋/PR: `- (미확정)`
