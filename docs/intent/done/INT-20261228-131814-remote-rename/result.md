# Result: 앱에서 rclone remote 이름 변경
- Intent: [INT-20261228-131814](intent.md) | 완료일: 2026-12-28 | Tier: 3 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- 설정의 remote 목록에서 비밀 값을 다시 입력하지 않고 이름을 바꿀 수 있다. 그 remote를 쓰는 작업(원본·대상·백업 폴더)과 북마크도 한 트랜잭션으로 새 이름을 가리키며, DB 갱신에 실패하면 이름을 되돌린다.
- 새 이름을 이미 가리키던 끊긴 작업·북마크는 이름을 보여 주고 따로 동의를 받는다. Windows의 rclone 정식 버전 1.65.0~1.75.1에서만 켜진다.
- 새 이름을 보낸 뒤에는 rclone을 강제 종료하지 않는다. 결과를 확인하지 못하면 DB를 바꾸지 않고 할 일을 안내하며, 두 이름이 모두 안 보이면 `.old<숫자>` 파일 복구 방법을 알려 준다.

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `AGENTS.md` | 수정 | 안전 규칙 1에 이름 변경 한정 예외와 조건 6개 추가 |
| `src/main/rclone/config-rename-session.ts` | 신규 | 대화형 `rclone config`를 질문 확인 후 한 줄씩 조작하는 전용 세션 |
| `src/main/rclone/command-builder.ts` · `src/main/rclone/detect.ts` · `src/main/parsers/rclone-env-parser.ts` | 수정 | 이름 변경 인자 전용 검사, remote 목록 재조회, 지원 버전 판정 |
| `src/main/services/remote-rename-service.ts` · `src/main/store/remote-rename.ts` | 신규 | 확인 목록 대조·재조회 판정·되돌리기·안내, 작업·북마크 일괄 갱신 |
| `src/main/services/`의 `activity-lock.ts` · `compare-service.ts` · `file-diff-service.ts` · `os-run-queue.ts` · `remote-config-service.ts` · `remote-service.ts` · `run-service.ts` | 수정 | 이름 변경 중 앱 전체 배타 잠금 연동 등 |
| `src/main/store/job-store.ts` · `src/main/store/remote-store.ts` · `src/main/index.ts` · `src/main/ipc/remote-config.ts` · `src/preload/index.ts` | 수정 | 저장소 갱신 지원과 서비스·IPC 연결 |
| `src/shared/`의 `ipc-contract.ts` · `path-utils.ts` · `remote-name.ts` · `schemas/remote-config.ts` · `types/remote-config.ts` | 수정 | IPC 계약, 경로의 remote 이름 치환, 새 이름 규칙 |
| `src/pages/RemoteRenameModal.tsx` · `src/pages/RemoteRenameModal.module.css` · `src/lib/remote-rename-view.ts` | 신규 | 이름 변경 확인 창과 화면용 도우미 |
| `src/pages/RemoteConfigPanel.tsx` · `src/pages/RemoteConfigEditor.tsx` · `src/pages/RcloneSetupPanel.tsx` · `src/stores/remote-config-store.ts` | 수정 | 목록의 `이름 변경` 진입과 상태 연결 |
| `scripts/probes/rclone-probes.mjs` · `tests/fixtures/rclone/config-rename-{1.65.0,1.70.3,1.75.1}.json` | 수정·신규 | `config-rename` 실측 묶음과 단계별 판정 기록 |
| `tests/unit/` · `tests/integration/` · `tests/e2e/remote-config.spec.ts` | 신규·수정 | 세션·서비스·저장소·화면 단위 테스트, 실제 rclone 통합 테스트(`remote-rename.test.ts`), 이름 변경 E2E |
| `README.md` · `docs/CHANGELOG.md` · `docs/specs/MVP_SPEC.md` · `docs/knowhow/rclone-notes.md` · `docs/code-asset-index/COMPONENTS.md` | 수정 | 사용법·복구 방법, 구현 반영, 실측 기록(#66), 자산 인덱스 |
| `docs/works/WORKS.md` · `docs/works/WORKS_HISTORY.md` | 수정 | 일일 요약, `[TASK_045]` 작업 내역 |

## 검증 결과
마지막 수정은 안내 문구만 바꿨다. "최종"은 그 수정 뒤, "직전"은 안내 문구만 다른 바로 앞 코드에서 실행한 결과다.

| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | [spec.md](spec.md) §6, [plan.md](plan.md) §1 — Tier 3 |
| 정적 분석·린트 | Pass | 최종: `pnpm run format:check` 통과 |
| 단위·통합 테스트 | Pass | 최종: 단위 95파일 1,807 통과, 이름 변경 통합 6 통과(rclone 1.75.1). 직전: `pnpm run test:int` 전체 91 통과·19 건너뜀(Drive 9, GCS 9, rclone-env 1), 이름 변경 통합 1.65.0·1.70.3 각 6 통과 |
| 브라우저 검증(ego→Aside→Playwright) | Pass | 최종: `pnpm run test:e2e` 35 통과(Playwright Electron) |
| 확인 도구 `drive-app.mjs` | Pass | 직전: 115건 통과 |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 응용 앱 저장소 — 전역 배포 경로 없음) / 패키징 Pass | 직전: `pnpm run build:win` 통과. `smoke:installer`는 미실행 |
| 정합성 게이트 | 필수(하드) / 근거: ① Tier 3, ④ 보안·자격증명 / 방식: 2-pass / 미검증: 해당 없음 | 오케스트레이터 §A 판정 기록 |
| zAgent-conformance-reviewer | PASS_WITH_NOTES (마지막 재판정, 차단 0건) | 2차에서 차단 1건(`.old` 복구 안내의 수정 시각 조건이 사실과 다름)을 찾아 수정했다. 수정 요청 3회를 모두 쓴 뒤 사용자 승인으로 문구를 1회 더 고쳤다. NOTE는 아래 "남은 낮은 지적" 3건 — 비차단(함께 안내하는 "작업·북마크를 새 이름으로 고치기"는 동작함) |

## 잔여 리스크 및 후속
- 남은 낮은 지적(고치지 않음):
  - 대소문자만 다른 remote가 함께 있을 때, 판정 불가 안내가 앱에서 거부될 이름 되돌리기를 권할 수 있다(`src/main/services/remote-rename-service.ts:500`).
  - 되돌리기 세션이 끝나지 않았을 때의 문구와 한 글자 옛 이름 문구에 테스트 빈틈이 있다.
  - `README.md:411`이 공백·한글이 든 옛 이름에도 되돌리기를 조건 없이 안내한다.
- 후속 intent 후보: - (해당 사항 없음)
- 잔여 리스크([spec.md](spec.md) §9.4):
  - R-7 conf 유실: "저장 순간의 정전이나 외부 강제 종료(로그오프 포함)는 앱이 막지 못한다. `.old` 안내로 복구한다. 비밀 값이 든 임시 사본이 conf 폴더에 남을 수 있다."
  - R-5 다른 remote의 참조: alias·crypt 등이 옛 이름을 가리키면 동작하지 않고, 감싸는 remote가 새 이름을 이미 가리키면 동의 목록에 나오지 않고 연결된다. 확인 창에서 알린다.
  - R-3 rclone 변경과 DB 커밋 사이의 강제 종료, R-4 앱 밖의 rclone, R-8 같은 conf를 따로 지정한 작업, R-9 저장하지 않은 편집본, R-10 종료로 판정되지 않는 경우도 남는다.
- 알려진 제약: `RCLONE_PASSWORD_COMMAND`를 쓰면 이름을 바꿀 때 터미널 창이 보일 수 있다.
- 미확인: 실제 작업 스케줄러가 띄운 `--run-job`과의 동시 실행, conf가 심볼릭 링크일 때 `.old`의 위치, 암호화 conf의 강제 종료, 네트워크 폴더의 conf.
- 롤백: 관련 커밋을 `git revert`한다. DB 스키마 변경은 없다. 이미 바꾼 remote 이름과 작업·북마크는 그대로 남는다.

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: `docs/works/WORKS_HISTORY.md` `[TASK_045]` · 커밋/PR: 4aa7397(규칙 개정·실측) · d73bd06(세션·저장소) · 6f6cfb1(서비스·잠금) · 화면·문서·마무리 커밋 - (미확정)
