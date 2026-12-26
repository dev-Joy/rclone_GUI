# Result: sync 시 대상 폴더의 삭제 대상 파일·폴더 잔류 해소
- Intent: [INT-20261225-220518](intent.md) | 완료일: 2026-12-26 | Tier: 3 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- `파일만` 범위의 sync도 대상에만 있는 폴더를 비교 계획·삭제 확인·사전 확인·자동 실행 게이트에 포함해, 지울 것이 빈 폴더뿐이어도 실행할 수 있다. 새 작업의 기본 범위는 `전체`로 바꾸고 저장된 작업의 범위는 유지했다.
- 제외 파일이나 건너뛴 링크 때문에 지우지 못한 대상 폴더를 성공한 sync 뒤에 찾아, `success` 상태를 유지한 채 실행 화면·이력·토스트·자동 실행 알림에 원인과 대응을 안내한다. copy 작업의 실행 단추·안내 문구는 "복사"로 표시한다.
- 실측에서 rclone이 폴더 삭제에 실패해도 `deletedDirs`에 세고 `-v` 로그에 남기지 않는 것이 확인돼, 처음 정한 통계·로그 감지를 실행 뒤 `lsjson` 폴더 목록 대조로 바꿨다(`rclone-notes.md` #65, [spec.md](spec.md) §9.1).

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `src/shared/defaults.ts` · `src/shared/run-plan.ts` · `src/shared/diff-engine.ts` · `src/shared/types/compare.ts` | 수정 | 새 작업 기본 `scope: "all"`, `compareListsDirs`, `diffFileLists`의 `dirActions` |
| `src/main/services/compare-service.ts` · `src/main/services/command-preview.ts` | 수정 | sync는 `파일만` 범위여도 폴더 목록 조회, 빈 폴더를 만들 수 없는 대상의 sync는 `deleteDirs` 0 |
| `src/main/services/residual-dirs.ts` | 신규 | `countResidualDirs` — 삭제를 시도한 폴더 중 대상에 남은 수를 읽기 전용 `lsjson`으로 확인 |
| `src/main/rclone/command-builder.ts` · `src/main/parsers/log-parser.ts` · `src/main/parsers/run-output.ts` | 수정 | `buildLsjsonDirsArgs`, `removedDirPath`, `withResidualDirs` 추가(`BLOCKED_FLAGS` 무변경) |
| `src/main/services/run-service.ts` · `src/main/services/scheduler.ts` | 수정 | 사전 확인의 폴더 수 비교, 성공한 sync 뒤 남은 폴더 확인, 자동 실행 경고 알림 |
| `src/shared/schemas/run.ts` · `src/shared/delete-residual.ts` | 수정 | `dir_not_empty` 사유와 선택 필드 `hasExcludes`·`skipLinks`·`residualDirs`, 안내 문구(DDL 변경 없음) |
| `src/lib/{job-steps,run-view,file-diff-view}.ts` · `src/pages/{JobWorkspace,JobEditor,DeleteConfirmModal}.tsx` | 수정 | copy·sync 문구 분리, 범위 설명과 삭제 안내 보완 |
| `src/lib/compare-view.ts` · `src/shared/ipc-contract.ts` | 수정 | 주석만 수정(로직 변경 없음) |
| `scripts/probes/rclone-probes.mjs` · `tests/fixtures/rclone/stale-notempty-*` (18개) | 수정/신규 | S6 실측(제외 파일·junction × dry-run·실제·`-vv`)과 fixture |
| `scripts/dev/drive-app.mjs` | 수정 | copy 흐름의 출력 라벨·주석 문구만 수정(검사 조건 무변경) |
| `tests/unit/` · `tests/integration/` · `tests/e2e/` | 수정/신규 | 변경 동작 테스트 갱신·추가, `tests/unit/residual-dirs.test.ts` 신규 |
| `README.md` · `docs/specs/MVP_SPEC.md` · `docs/code-asset-index/COMPONENTS.md` · `docs/knowhow/rclone-notes.md` | 수정 | 기본 범위·라벨·폴더 삭제 동작 반영, #65 실측 기록 |
| `docs/CHANGELOG.md` · `docs/works/WORKS.md` · `docs/works/WORKS_HISTORY.md` | 수정 | 사용자 변경 이력, `[TASK_041]` 작업 내역 |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | [plan.md](plan.md) §1~§6 — Tier 3 산정, Step 1~7 및 T-01~T-07 매핑 |
| 정적 분석·린트 | Pass | Windows `pnpm run check`(typecheck·lint 포함)·`pnpm run format:check`(411파일) Exit 0. 마지막 주석 수정 뒤 재실행 |
| 단위·통합 테스트 | Pass | `pnpm run check` 단위 91파일 1,575 passed, `pnpm run test:int` 84 passed \| 19 skipped(Drive 9·GCS 9·WSL 1, 환경 변수 없음), 모두 Exit 0. `test:int`는 마지막 주석 수정 전 실행 |
| 브라우저 검증(ego→Aside→Playwright) | Pass | Windows `pnpm run test:e2e` 32 passed, Exit 0(Playwright Electron, 테스트마다 renderer 콘솔 오류 0건 확인). 마지막 주석 수정 전 실행 |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 응용 앱 저장소 — 전역 `sync`/Status 배포 경로 없음) / 패키징 Pass | Windows `pnpm run build:win` 0.1.93 Exit 0. 마지막 주석 수정 전 실행 |
| 정합성 게이트 | 필수(하드) / 근거: ① Tier 3 / 방식: 2-pass + 재판정·최종 확인 / 미검증: 해당 없음 | 오케스트레이터 §A 판정 기록(수정 요청 2회 사용, 상한 3회) |
| zAgent-conformance-reviewer | PASS_WITH_NOTES | 2-pass 둘 다 `FAIL`(문서 불일치·로그 부재) → 재판정 `FAIL`(문구 2건·작업 기록) → 최종 확인 `PASS_WITH_NOTES`(차단 결함 0건). 마지막 수정은 주석뿐이라 `test:int`·`test:e2e`·`build:win` 로그가 유효하다고 판정. 비차단 근거(N-1): `scripts/dev/drive-app.mjs:700`의 기존 출력 라벨 문구로, 개발용 라벨이며 검사 조건은 맞음 |

## 잔여 리스크 및 후속
- 후속 intent 후보: ① 지울 수 없는 폴더가 매번 계획에 다시 잡혀 자동 실행마다 경고가 반복됨 ② 남은 폴더 조회의 시간 한도가 30분이라, 목록이 느린 대상은 그동안 "전송 중" 표시와 실행 락이 유지됨
- 동작 변화: 기존 `파일만` 자동 sync는 대상에만 있는 폴더가 있고 `allowDeletes`가 꺼져 있으면 복사까지 포함해 실행 전체가 차단된다. `파일만` sync는 폴더 이름 충돌로도 새로 차단될 수 있다.
- 알려진 제약(미확인): 실제 심볼릭 링크는 만들 권한이 없어 junction으로 대신 실측했다. 실제 S3·GCS 대상의 sync와 `smoke:installer`는 실행하지 않았다. / 롤백: 커밋 뒤 해당 커밋을 `git revert`한다. DB 스키마 변경이 없어 데이터 복구는 필요 없다.

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: `docs/works/WORKS_HISTORY.md` `[TASK_041]` · 커밋/PR: `- (미확정)`
