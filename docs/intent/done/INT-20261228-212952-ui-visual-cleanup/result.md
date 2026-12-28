# Result: AI 특유의 장식 제거와 UI/UX 사용성 개선
- Intent: [INT-20261228-212952](intent.md) | 완료일: 2026-12-29 | Tier: 3 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- 왼쪽 색 띠를 모두 없애고, 알림을 아이콘+글자 부품(`ZBCNotice`)으로 통일했다. 연한 배경은 오류와 삭제 경고에만 쓴다.
- 작업 헤더에는 `편집`과 더 보기만 남기고 복제·작업 삭제를 메뉴로 옮겼다. 시작 실패·실패·차단 결과에는 `다시 비교`를 뒀다.
- 비교 칩·표 상태를 아이콘+글자로 바꾸고 글자 위계를 정리했다. main·preload·shared·의존성 변경은 없다.

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `src/components/ZBCIcon.tsx`·`.css` · `src/components/ZBCNotice.tsx`·`.css` | 신규 | 내장 SVG 아이콘 17종, 알림 부품(info·success·warning·danger) |
| `src/components/`의 `ZBC.css` · `ZBCModal` · `ZBCTabs.css` · `ZBCToast.tsx` | 수정 | 부품 등록, 문자 아이콘 교체, 탭 줄의 불필요한 세로 스크롤 막대 제거 |
| `src/pages/ItemMenu.tsx`·`.module.css` | 수정 | 메뉴 구분선(`separatorBefore`)·위험 항목(`danger`)과 높이 계산 |
| `src/pages/*.module.css` | 수정 | `border-left: 3px` 25곳과 `border-left-color` 13줄 제거(CSS 18개 파일), `999px`·`letter-spacing` 0건 |
| `src/pages/`의 `JobWorkspace` · `JobSidebar` · `RunView` · `Compare*` 등 | 수정 | 헤더·메뉴, 사이드바 선택 배경, `#run-recompare`, 칩·상태 표시, `보기` 선택 상자 제거, 작업 제목 18px |
| `src/lib/compare-view.ts` | 수정 | `statusIcon` 추가, `onlySource` 색을 success로 변경 |
| `tests/unit/css-accent-strip.test.ts` · `tests/unit/renderer/zbc-icon.test.ts` · `tests/unit/renderer/zbc-notice.test.ts` · `tests/e2e/job-menu.spec.ts` | 신규 | 색 띠 재유입 방지, 공용 부품, 메뉴·초점 복귀·다시 비교 |
| `tests/unit/compare-view.test.ts` · `tests/e2e/smoke.spec.ts` · `scripts/dev/drive-app.mjs` | 수정 | 바뀐 화면에 맞춘 검사·확인 도구 |
| `docs/USER_GUIDE.md` · `docs/CHANGELOG.md` · `docs/specs/MVP_SPEC.md` · `docs/code-asset-index/COMPONENTS.md` | 수정 | 사용법, 변경 이력, 구현 반영, 자산 인덱스 |
| `docs/works/WORKS.md` · `docs/works/WORKS_HISTORY.md` | 수정 | 일일 요약, `[TASK_048]` 작업 내역 |
| `package.json` · `CHANGELOG.md` · `VERSION_HISTORY.md` | 수정 | 버전 0.1.108~0.1.110(의존성 변경 없음) |

### 설계와 달라진 점
- `ZBCNotice`에 `align-self: stretch`를 기본으로 뒀고, `OnboardingBanner`는 `ZBCNotice`를 div로 한 번 감쌌다.
- 사이드바의 동기화/복사 글자는 시안(하위 문구 앞)과 달리 이름 줄 오른쪽에 뒀다. 시안대로면 실행 시각이 잘렸다.
- `drive-app.mjs`는 계획한 네 곳 외에 `×`로 닫기를 찾던 세 곳도 고쳤다.
- `ExcludeChangeConfirmModal`의 자동 실행 항목은 띠와 함께 1px 테두리도 없앴다.
- 실패 알림의 순서는 제목→시각→원인이다(시안은 제목→원인→시각).

## 검증 결과
최종 전체 검증은 2026-12-29 Windows에서 커밋 588af2c에 주석·문서 변경만 더한 상태로 실행했다. 모두 종료 코드 0, 재시도 없음.

| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | [spec.md](spec.md), [plan.md](plan.md) — Tier 3 |
| 정적 분석·린트 | Pass | tsc node·web 오류 0, oxlint 365파일·eslint 경고 0, `format:check` 431파일 |
| 단위·통합 테스트 | 단위 Pass / 통합 미수행(사유: main·파서·빌더 변경 없음) | 단위 98파일 1,837건 통과 |
| 브라우저 검증(ego→Aside→Playwright) | Pass | Playwright Electron E2E 37건 통과, 건너뜀 0, 콘솔 오류 0 |
| 확인 도구 `drive-app.mjs` | Pass | 115건 통과, 실패 0 |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 응용 앱 저장소 — 전역 배포 경로 없음) / 패키징 Pass | 설치 파일 `rcloneGUI-Setup-0.1.110.exe` 생성 |
| 수용 기준 | AC-1~AC-13 모두 충족 | 검증 보고 |
| 정합성 게이트 | 필수(하드) / 근거: ① Tier 3, ② `scripts/` 하위 스크립트 변경 / 방식: 2-pass / 미검증: 해당 없음 | 오케스트레이터 §A 판정 기록 |
| zAgent-conformance-reviewer | PASS_WITH_NOTES (1차·2차 모두, 차단 0건) | 두 검증 모두 처음에는 `docs/specs/MVP_SPEC.md` 미갱신 1건으로 FAIL이었고, 수정 1회 뒤 재판정했다. NOTE는 아래 후속 과제 — 비차단(코드 결함이나 요구 미충족이 아님) |

- 구현 중 `check` 1회에서 `config-rename-session.test.ts` 1건이 시간 초과로 실패했다. 코드 변경 없이 다시 돌린 2회와 최종 검증은 통과했고, 원인은 확인하지 못했다.

## 잔여 리스크 및 후속
- 후속 intent 후보(모두 비차단):
  - `다시 비교`를 누르면 버튼이 사라져 키보드 초점을 잃는다(코드로 추론, 실행 확인은 안 함).
  - 비교가 실패하면 옛 실행 오류가 화면에 남고 새 오류는 토스트로만 보인다(기존 문제).
  - 설정 창에 세로 스크롤 막대가 두 개 보인다(범위 밖, 변경 전 화면은 미확인).
  - 사이드바의 선택 배경과 hover 배경의 명도 차이가 약 1.02:1로 작다.
  - 라이트 테마에서 danger 배경 위 `주의:` 글자의 대비가 3.96:1이다(기존 색 조합).
  - `다시 비교` E2E는 차단 결과만 다룬다(시작 실패·실패·비활성·미리보기 미포함).
  - `config-rename-session` 시간 초과 1회의 원인을 확인하지 못했다.
  - README의 `docs/images/demo.gif`가 옛 화면이다.
- 화면으로 보지 못한 상태: 시작 실패 알림의 `다시 비교`, rclone 문제 상태의 상단 표시, 온보딩 오류·remote 관련 알림, 사이드바 그룹, 낮거나 좁은 창의 더 보기 메뉴.
- 알려진 제약: - (해당 사항 없음) / 롤백: 관련 커밋을 `git revert`한다. DB·설정 형식 변경은 없다.

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: `docs/works/WORKS_HISTORY.md` `[TASK_048]` · 커밋/PR: 897aab4(문서 등록) · ce9a90b(Phase 1) · a943840(Phase 2) · 588af2c(Phase 3) · Phase 4 문서·마무리 커밋 - (미확정)
