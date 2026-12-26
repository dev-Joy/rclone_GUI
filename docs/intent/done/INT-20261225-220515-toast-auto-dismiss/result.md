# Result: 토스트 알림 자동 닫힘 지원
- Intent: [INT-20261225-220515](intent.md) | 완료일: 2026-12-26 | Tier: 2 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- `src/stores/toast-store.ts`에 심각도별 자동 닫힘 정책(`TOAST_AUTO_DISMISS_MS`: `info`·`success` 4,000ms, `warning` 8,000ms, `error` `null` 수동 닫기 유지)과 DOM 비의존 순수 타이머 컨트롤러(`createToastTimerController`)를 구현해 기존 `useToastStore`·`MAX_TOASTS = 5`·18개 호출처와 100% 하위 호환을 유지했다.
- `src/components/ZBCToast.tsx`에 타이머 컨트롤러 마운트/언마운트 생명주기(`StrictMode` 안전 Effect 순서)와 포인터 호버(`onMouseEnter`/`onMouseLeave`)·키보드 포커스(`onFocus`/`onBlur`, 내부 이동 제외) 일시정지/재개를 연동하면서 `popover="manual"` Top-layer 재승격·`aria-live="polite"`·`ZBCToast.css`를 무훼손 보존했다.
- `tests/unit/renderer/toast-store.test.ts` 단위 테스트 17건과 `tests/e2e/app-harness.ts` `dismissToasts` 경합 방어·`tests/e2e/smoke.spec.ts` 자동 소멸 E2E를 추가하고, Windows PowerShell 전수 검증(`check` 89파일 1,513·`format:check` 403파일·`test:e2e` 27/27 콘솔 오류 0건·`build:win` `0.1.89`) 및 정합성 검증 1-pass `PASS`(26/26 요구 ID·13/13 컨벤션 SSOT)를 통과했다.

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `src/stores/toast-store.ts` | 수정 | `typToastPauseReason`, `TOAST_AUTO_DISMISS_MS`(`info`/`success` 4,000ms, `warning` 8,000ms, `error` `null`), `getToastAutoDismissMs`, `itfToastTimerControllerOptions`, `itfToastTimerController`, `createToastTimerController` 추가(기존 `useToastStore`·`MAX_TOASTS = 5`·18개 호출처 100% 하위 호환) |
| `src/components/ZBCToast.tsx` | 수정 | 타이머 컨트롤러 마운트/언마운트 생명주기(`StrictMode` 안전 Effect 순서), 호버(`onMouseEnter`/`onMouseLeave`)·포커스(`onFocus`/`onBlur`, 내부 이동 제외) 일시정지/재개 연동, `popover="manual"` Top-layer 재승격·`aria-live="polite"`·`ZBCToast.css` 무훼손 |
| `tests/unit/renderer/toast-store.test.ts` | 신규 | `vi.useFakeTimers()` 기반 심각도별 지연 시간·호버/포커스 일시정지·퇴거/언마운트 타이머 해제 단위 테스트 17건 작성 |
| `tests/e2e/app-harness.ts` | 수정 | `dismissToasts(page)` 자동 닫힘 클릭 경합 방어(`timeout: 1_000`, 분리 예외 무시, 최대 20회 상한, `dialog[open]` 가드 유지) |
| `tests/e2e/smoke.spec.ts` | 수정 | 완료 토스트 자동 소멸 및 renderer 콘솔 오류 0건 독립 E2E 테스트 추가 |
| `docs/CHANGELOG.md` · `docs/works/WORKS.md` · `docs/works/WORKS_HISTORY.md` | 수정 | 사용자 변경 이력 및 `[TASK_038]` 작업·검증 내역 기록 |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | [plan.md](plan.md) §1~§6 — Tier 2 산정(렌더러 상태·공용 컴포넌트·테스트 국소 변경), Step 1~4 및 T-01~T-04 매핑 |
| 정적 분석·린트 | Pass | Windows PowerShell `pnpm run check` Exit 0(`tsc` node/web 0건, `oxlint`+`eslint` 0 warnings/0 errors), `pnpm run format:check` Exit 0(403파일) |
| 단위·통합 테스트 | Pass | Windows PowerShell `pnpm run check` Exit 0(`vitest run` 89파일 1,513테스트 통과, 신규 17건 포함) |
| 브라우저 검증(ego→Aside→Playwright) | Pass | Windows PowerShell `pnpm run test:e2e` Exit 0(Playwright Electron E2E 27/27 통과, 콘솔 오류 0건) |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 응용 앱 저장소 — 전역 `sync`/Status 배포 경로 없음) / 패키징·안전 규칙 Pass | Windows PowerShell `pnpm run build:win` Exit 0(`dist\rcloneGUI-Setup-0.1.89.exe`, 버전 0.1.89), `AGENTS.md §1` 안전 규칙 유지 |
| 정합성 게이트 | 조건부-실행 / 근거: Tier 2 저위험 조건 ①·③ 미충족 / 방식: 1-pass / 미검증: 해당 없음 | 오케스트레이터 §A 판정 기록 |
| zAgent-conformance-reviewer | PASS | 1-pass 정합성 검증 26/26 요구 ID·13/13 컨벤션 SSOT 전 항목 PASS(결함 0건, 미확인 0건) |

## 잔여 리스크 및 후속
- 후속 intent 후보: 형제 intent `INT-20261225-220516`, `INT-20261225-220517`, `INT-20261225-220518` 순차 진행 예정(본 intent 잔여 리스크 없음)
- 알려진 제약: 없음 (전 항목 실측 통과) / 롤백: `git checkout -- src/stores/toast-store.ts src/components/ZBCToast.tsx tests/e2e/app-harness.ts tests/e2e/smoke.spec.ts docs/CHANGELOG.md docs/works/WORKS.md docs/works/WORKS_HISTORY.md` 및 `rm -f tests/unit/renderer/toast-store.test.ts`

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: `docs/works/WORKS_HISTORY.md` `[TASK_038]` · 커밋/PR: `- (미확정)`
