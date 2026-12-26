# Result: 비교 결과 유효 시간 기준 명확화 및 설정 접근성 개선
- Intent: [INT-20261225-220516](intent.md) | 완료일: 2026-12-26 | Tier: 2 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- `src/shared/defaults.ts`에 `DEFAULT_COMPARE_MAX_AGE_MINUTES = 30`을 도입해 비교 결과 유효 시간 기본값을 10분에서 30분으로 상향하고 렌더러 하드코딩 폴백 `?? 10` 3곳(`use-run-flow.ts` 2곳·`JobWorkspace.tsx` 1곳)을 일원화하면서 허용 범위 `1~1440` 및 기존 SQLite 저장값(`10` 등) 하위 호환을 보존했다.
- `src/lib/compare-view.ts`에 시간 만료 전용 순수 함수 `isCompareAgeExpired`(내부 `f_CompareAgeMs`)를 추가하고 `compare-service.ts`(`PLAN_STALE`)·`compare-view.ts`·`job-steps.ts`(`runBarText`·`planFooterText`)·`SettingsPage.tsx` 힌트 문구를 비교 완료 시점 기준으로 일관화했으며, `compare-service.ts:451` `createdAt` 완료 직후 기록·캐시 유지·`compareForAuto` 경로는 무변경으로 유지했다.
- `ui-store.ts`(`settingsFocusFieldId`·`openSettings(focusFieldId?)` 비문자열 가드·`consumeSettingsFocus`·`closeSettings` 초기화), `SettingsPage.tsx`(`requestAnimationFrame` 기반 `#settings-safety-compareMaxAgeMinutes` 스크롤·포커스), `JobWorkspace.tsx`·`JobWorkspace.module.css`(하단 유효 시간 표시 및 시간 만료 배너 전용 공용 `ZBCButton` `"설정 열기"` + `guard` 경유)를 구현하고 단위 테스트 7개·E2E `tests/e2e/compare-ttl.spec.ts`·문서 4종을 동기화했다.

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `src/shared/defaults.ts` | 수정 | `DEFAULT_COMPARE_MAX_AGE_MINUTES = 30` 상수 export 및 기본값 10 → 30분 상향 |
| `src/lib/use-run-flow.ts` | 수정 | 하드코딩 폴백 `?? 10` 2곳을 `DEFAULT_COMPARE_MAX_AGE_MINUTES`로 일원화 |
| `src/main/services/compare-service.ts` | 수정 | `requirePlan` `PLAN_STALE` 오류 문구를 비교 완료 시점 기준으로 정렬(`createdAt` 기록·캐시·`compareForAuto` 무변경) |
| `src/lib/compare-view.ts` | 수정 | 시간 만료 전용 순수 함수 `isCompareAgeExpired`(내부 `f_CompareAgeMs`) 추가 및 `compareStaleReason` 완료 시점 문구 일관화 |
| `src/lib/job-steps.ts` | 수정 | `itfPlanFooterInput`/`planFooterText`에 `maxAgeMinutes` 추가(`비교 완료 후 N분 유효`) 및 `runBarText` 완료 시점 문구 정렬 |
| `src/stores/ui-store.ts` | 수정 | `settingsFocusFieldId`, `openSettings(focusFieldId?)` 비문자열 가드, `consumeSettingsFocus`, `closeSettings` 초기화 추가 |
| `src/pages/SettingsPage.tsx` | 수정 | 비교 결과 유효 시간 힌트 문구 보강 및 `requestAnimationFrame` 기반 `#settings-safety-compareMaxAgeMinutes` 스크롤·포커스 처리 |
| `src/pages/JobWorkspace.tsx` · `src/pages/JobWorkspace.module.css` | 수정 | 폴백 `?? 10` 제거, 하단 유효 시간 표시, 시간 만료 배너에만 공용 `ZBCButton` `"설정 열기"`(`guard` 경유) 노출 및 배너 레이아웃 보완 |
| `tests/unit/compare-service.test.ts` · `compare-view.test.ts` · `job-steps.test.ts` · `run-view.test.ts` · `settings-form.test.ts` · `stores.test.ts` · `renderer/ui-store.test.ts` | 수정 | 기본값 30분·하위 호환(`10` 보존)·`isCompareAgeExpired`·문구·`ui-store` 포커스 가드 단위 테스트 갱신 및 보강 |
| `tests/e2e/compare-ttl.spec.ts` | 신규 | 비교 완료 후 유효 시간 표시·시간 만료 배너 `"설정 열기"` → `#settings-safety-compareMaxAgeMinutes` 포커스·재유효화·`"설정"` 셀렉터 비충돌 E2E 추가 |
| `docs/specs/MVP_SPEC.md` · `docs/CHANGELOG.md` · `docs/works/WORKS.md` · `docs/works/WORKS_HISTORY.md` | 수정 | 기본값 30분·완료 시점 기준·`[설정 열기]` 스펙 반영, 변경 이력 및 `[TASK_039]` 작업 내역 기록 |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | [plan.md](plan.md) §1~§6 — Tier 2 산정(다중 모듈 국소 기능 개선), Step 1~7 및 T-01~T-04 매핑 |
| 정적 분석·린트 | Pass | Windows PowerShell `pnpm run format:check` Exit 0(404/404 files), `pnpm run check` Exit 0(`tsc`/`oxlint`/`eslint` 0 warn·0 err) (`zAgent-code-tester`) |
| 단위·통합 테스트 | Pass | Windows PowerShell `pnpm run check` Exit 0(단위 89/89 files, 1,520/1,520 tests), `pnpm run test:int` Exit 0(16/16 files, 79 passed \| 19 skipped — WSL 1 / Drive 9 / GCS 9 환경 변수 미설정 정상 스킵) (`zAgent-code-tester`) |
| 브라우저 검증(ego→Aside→Playwright) | Pass | Windows PowerShell `pnpm run test:e2e` Exit 0(전체 29/29 passed + `compare-ttl.spec.ts` 2/2 재검증 passed, renderer 콘솔 오류 0건) (`zAgent-code-tester`) |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 응용 앱 저장소 — 전역 `sync`/Status 배포 경로 없음) / 패키징·안전 규칙 Pass | Windows PowerShell `pnpm run build:win` Exit 0(`dist/rcloneGUI-Setup-0.1.91.exe`, 버전 0.1.91), `AGENTS.md §1` 안전 규칙 불변 유지 |
| 정합성 게이트 | 조건부-실행 / 근거: 저위험 조건 ①(변경 파일 3개 초과·다중 모듈)·③(FR 6건 + AC 7건 > 3건) 미충족 / 방식: 1-pass / 미검증: 해당 없음 | 오케스트레이터 §A 판정 기록 |
| zAgent-conformance-reviewer | PASS | 1-pass 정합성 검증 — 요구 ID 23/23(`FR-1`~`FR-6`·`NFR-1`~`NFR-5`·`D-01`~`D-03`·`AC-1`~`AC-7`·`T-01`~`T-04`), 컨벤션 SSOT 13/13 위반 0건, 미확인 0건 |

## 잔여 리스크 및 후속
- 후속 intent 후보: 형제 intent `INT-20261225-220517`(상단 막대 자동 실행 기록 모아보기 및 rclone 로그 열람), `INT-20261225-220518`(sync 시 대상 폴더의 삭제 대상 파일·폴더 잔류 해소) 순차 진행 예정(본 intent 잔여 리스크 없음)
- 알려진 제약: 없음 (전 항목 실측 통과) / 롤백: `git checkout -- src/shared/defaults.ts src/lib/use-run-flow.ts src/main/services/compare-service.ts src/lib/compare-view.ts src/lib/job-steps.ts src/stores/ui-store.ts src/pages/SettingsPage.tsx src/pages/JobWorkspace.tsx src/pages/JobWorkspace.module.css tests/unit/compare-service.test.ts tests/unit/compare-view.test.ts tests/unit/job-steps.test.ts tests/unit/run-view.test.ts tests/unit/settings-form.test.ts tests/unit/stores.test.ts tests/unit/renderer/ui-store.test.ts docs/specs/MVP_SPEC.md docs/CHANGELOG.md docs/works/WORKS.md docs/works/WORKS_HISTORY.md` 및 `rm -f tests/e2e/compare-ttl.spec.ts`

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: `docs/works/WORKS_HISTORY.md` `[TASK_039]` · 커밋/PR: `- (미확정)`
