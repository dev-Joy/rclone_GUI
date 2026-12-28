# Result: 공용 제외 패턴에서 #·;로 시작하는 패턴 허용
- Intent: [INT-20261228-131815](intent.md) | 완료일: 2026-12-28 | Tier: 3 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- 공용 목록에서 `#recycle/**`처럼 `#`·`;`로 시작하는 패턴을 추가·수정·연결할 수 있고, 비교·실행에 다른 패턴과 똑같이 적용된다. "이 작업 전용으로만 적용됩니다" 안내는 없앴다.
- 저장소를 v4로 올려 DB CHECK의 `#`·`;` 금지만 뺐다. 패턴 테이블과 작업 연결 테이블을 함께 다시 만들어 기존 패턴과 연결을 유지한다.
- 필수 검사 5종은 통과했다. 확인 도구 `drive-app.mjs`는 기존 문제 5건으로 실패해 plan Step 5의 "`drive-app.mjs` 통과"는 미충족이다. 사용자가 이를 확인하고 done 전이를 정했다.

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `src/main/store/db-schema.ts` | 수정 | v4 마이그레이션 추가 — `#`·`;` 시작 금지 제거, 패턴·연결 테이블 함께 재생성 |
| `src/shared/exclude-patterns.ts` · `src/shared/schemas/excludes.ts` | 수정 | `libraryPatternIssue`의 `#`·`;` 거부 삭제, 주석 정리 |
| `src/lib/exclude-view.ts` · `src/pages/ExcludesEditor.tsx` · `src/pages/JobEditor.tsx` | 수정 | `jobOnlyCommentLike`·`commentNote`와 작업 전용 안내 삭제 |
| `tests/unit/db-schema.test.ts` · `tests/unit/exclude-patterns.test.ts` · `tests/unit/exclude-store.test.ts` · `tests/unit/effective-excludes.test.ts` · `tests/unit/exclude-view.test.ts` | 수정 | v4 이관 테스트 추가, 허용 기준으로 변경 |
| `tests/integration/excludes-file.test.ts` | 수정 | 공용 `#recycle/**`를 실제 rclone으로 확인하는 테스트 추가 |
| `tests/e2e/excludes.spec.ts` · `tests/e2e/migration.spec.ts` | 수정 | 공용 `#` 패턴 추가, v4 이관(작업 연결 포함) 확인 |
| `scripts/dev/drive-app.mjs` | 수정 | v4와 `#` 허용 기준으로 단언 변경 |
| `README.md` · `docs/CHANGELOG.md` · `docs/specs/MVP_SPEC.md` · `docs/knowhow/rclone-notes.md` · `docs/code-asset-index/COMPONENTS.md` | 수정 | 금지 설명 정리, v4와 이전 버전 비호환 안내 |
| `docs/works/WORKS.md` · `docs/works/WORKS_HISTORY.md` | 수정 | 일일 요약, `[TASK_043]` 작업 내역과 `drive-app` 미해결 오류 기록 |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | [spec.md](spec.md) §6, [plan.md](plan.md) — Tier 3 확정, 이관 E2E에 작업 연결 추가 보완 |
| 정적 분석·린트 | Pass | Windows `pnpm run check` exit 0(typecheck·lint 포함), `pnpm run format:check` exit 0(411파일) |
| 단위·통합 테스트 | Pass | Windows `pnpm run check` 단위 91파일 1,597 통과. `pnpm run test:int` exit 0(85 통과, 19 건너뜀: 외부 remote·WSL). AC-7 `#recycle/**`는 실제 rclone으로 실행됨 |
| 브라우저 검증(ego→Aside→Playwright) | Pass | Windows `pnpm run test:e2e` exit 0(34 통과, 건너뜀 0, 콘솔 오류 0, Playwright Electron) |
| 확인 도구 `drive-app.mjs` | Fail(기존 문제) | `node scripts/dev/drive-app.mjs` exit 1, 5건 실패(767·778·1156·1427·1450줄). 변경 전 HEAD 9646203에서도 같은 5건. 이번 변경 관련 단언은 통과 |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 응용 앱 저장소 — 전역 배포 경로 없음) / 패키징 Pass | Windows `pnpm run build:win` exit 0(`dist/rcloneGUI-Setup-0.1.98.exe`). `smoke:installer`는 미실행 |
| 정합성 게이트 | 필수(하드) / 근거: ① Tier 3, ③ 마이그레이션 / 방식: 2-pass / 미검증: 해당 없음 | 오케스트레이터 §A 판정 기록 |
| zAgent-conformance-reviewer | PASS_WITH_NOTES (1차·2차 모두) | 차단 0건. NOTE: ① `drive-app` 기존 실패 — 비차단(AC-12·DoD 목록 밖이고 이번 변경과 무관) ② CHANGELOG 백업 이름 문구 — 검증 뒤 수정함 |

- 테스트 중 pnpm이 자동 install로 `node_modules`를 다시 설치했다(lockfile 불변). 재설치 뒤 `check`·`format:check`·핵심 E2E 5건이 다시 통과했다.

## 잔여 리스크 및 후속
- 후속(별도 변경): `drive-app.mjs`의 기존 실패 5건은 이번 커밋 뒤에 고치기로 사용자가 정했다. 원인은 작업 복제가 편집 모달 저장 방식으로 바뀐 것(1b6420d)과 copy 단추 문구가 "복사: "로 바뀐 것(e1fe564)을 스크립트가 따라가지 못한 것이다.
- 후속 intent 후보: - (해당 사항 없음)
- 알려진 제약(이전 버전): v4 저장소는 이전 버전 앱에서 열리지 않는다. 이관 전 백업으로 복구하며, 이관 뒤 변경은 백업에 없다.
- 알려진 제약(이관): v1 저장소에서 올리면 V2 규칙대로 `#`·`;` 패턴이 빠진다. 외부 도구로 외래 키가 깨진 v3 DB는 이관이 실패하고 v3로 남는다.
- 미확인: 실제 앱에서 v3 저장소를 바로 열어 `pre-v4` 백업 파일이 생기는 경로는 E2E에 없다(단위 테스트로만 확인). `smoke:installer`는 실행하지 않았다.
- 롤백: 커밋을 `git revert`한다. 이미 v4로 올라간 저장소는 코드만 되돌리면 열리지 않으므로 `pre-v4` 백업으로 함께 복구한다.

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: `docs/works/WORKS_HISTORY.md` `[TASK_043]` · 커밋/PR: - (미확정)
