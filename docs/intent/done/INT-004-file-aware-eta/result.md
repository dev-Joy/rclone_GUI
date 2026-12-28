# Result: 작은 파일이 많은 실행에서도 믿을 수 있는 남은 시간 표시
- Intent: [INT-004](intent.md) | 완료일: 2026-12-28(구현·검증 2026-11-03) | Tier: 2 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- 실행 화면의 남은 시간을 rclone `eta` 대신 앱이 계산한다. 파일 수 기준과 바이트 기준의 누적 평균 중 긴 쪽을 쓰고, 진행 중 파일의 부분 전송분을 반영한다.
- 값이 안정되기 전에는 "계산 중"을 보이고, 표시값은 시간 상수 30초로 평활해 크게 튀지 않는다. 끝난 실행과 이력에는 "-"를 보인다.
- 표시 전용 변경이다. 명령 인자(`command-builder.ts`)·게이트·전송 시작 조건은 바꾸지 않았다(AC-12).

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `src/main/services/run-eta.ts` | 신규 | `etaTotals`·`rawEtaSeconds`·`nextEta` 계산 순수 함수 |
| `src/main/parsers/log-parser.ts` · `src/shared/schemas/run.ts` | 수정 | `transferring[]`의 부분 진행률 합, `partialFiles`·`etaPending` 필드(예전 이력 호환 기본값) |
| `src/main/services/run-service.ts` | 수정 | rclone 단계마다 계산 상태를 초기화하고 stats마다 계산값을 전달 |
| `src/lib/run-view.ts` · `src/pages/RunStatsGrid.tsx` · `src/pages/RunView.tsx` | 수정 | `etaText`와 `live` prop으로 "계산 중"·계산값·"-" 표시 |
| `tests/fixtures/rclone/drive-small-files-progress-partial.stderr.txt` · `tests/fixtures/rclone/drive-small-files-progress.stderr.txt` | 신규 | 경로·이름을 가린 Google Drive 실행 stats(중단 실행·완료 실행) |
| `tests/unit/run-eta.test.ts` | 신규 | 계산 규칙과 fixture 재생 테스트 |
| `tests/unit/{rclone-parsers,run-plan,run-service,run-view}.test.ts` | 수정 | 파서·계산값 전달·표시 규칙 테스트 |
| `docs/CHANGELOG.md` · `docs/knowhow/rclone-notes.md` · `docs/specs/MVP_SPEC.md` · `docs/works/` | 수정 | 사용자 변경 이력, stats 동작 #37·#38, 설계 반영, `[TASK_024]` |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | [spec.md](spec.md), [plan.md](plan.md) §1~§6 — Tier 2 |
| 정적 분석·린트 | Pass | `pnpm run check`·`pnpm run format:check` 통과(2026-11-03, `[TASK_024]`) |
| 단위·통합 테스트 | Pass | 단위 71파일 1,218, `pnpm run test:int` 71 통과(+19 skip: GCS 9·Drive 10)(2026-11-03, `[TASK_024]`). 회귀 확인: 2026-12-28 `pnpm run check` 단위 91파일 1,591 통과(`tests/unit/run-eta.test.ts` 포함) |
| 브라우저 검증(ego→Aside→Playwright) | Pass | `pnpm run test:e2e` 14 통과, 콘솔 오류 0(2026-11-03, `[TASK_024]`) |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 응용 앱 저장소 — 전역 배포 경로 없음) / 패키징 Pass | `pnpm run build:win` 통과(2026-11-03, `[TASK_024]`) |
| 정합성 게이트 | 기록 없음 | intent·plan·`[TASK_024]`에 당시 게이트 등급·근거·방식 기록이 없다 |
| zAgent-conformance-reviewer | 기록 없음 | 위와 같음. 이번 전이에서도 새로 실행하지 않았다 |

## 잔여 리스크 및 후속
- 후속 intent 후보: `- (해당 사항 없음)`
- 알려진 제약: 파일 순서가 치우치거나 실행 중 속도 제한이 걸리면 누적 평균이 빗나간다. 완료 실행 재생에서 11~29초 구간의 표시값은 실제 남은 시간의 0.314~0.330배였고, 이 때문에 AC-8b 하한을 1/3에서 1/4로 넓혔다(spec §10 Q-4).
- 미확인: 정합성 검증 기록이 없고, 진행 중 화면의 "계산 중"을 `drive-app`으로 눈으로 확인했다는 기록도 없다(표시 규칙은 `etaText` 단위 테스트로 확인).
- 롤백: `7a1baf7`의 run-service 연결 부분을 되돌리면 rclone 값 표시로 돌아간다(plan §5).

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: `docs/works/WORKS_HISTORY.md` `[TASK_024]` · 커밋/PR: `39adb03` · `78b8dec` · `7a1baf7` · `124fe93` · `3f12fad` · `2215254`
