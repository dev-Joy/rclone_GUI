---
id: INT-20261228-131815
title: 공용 제외 패턴에서 #·;로 시작하는 패턴 허용
status: done
priority: P3
created: 2026-12-28
updated: 2026-12-28
updated_at: 2026-12-28T13:18:15+09:00
---

# Intent: 공용 제외 패턴에서 #·;로 시작하는 패턴 허용

## 문제 (Problem)
- `#recycle/**`, `#snapshot/**`처럼 NAS 휴지통·스냅숏 폴더에 흔한 `#` 시작 패턴을 공용 목록에 넣을 수 없어, 사용자가 작업마다 전용 패턴으로 되풀이해 적어야 한다.
- INT-007 이후 모든 패턴이 `- <패턴>` 줄로 전달돼 금지할 기술적 이유가 없다.

## 제안 결과 (Proposed outcome)
- 공용 목록에서 `#`·`;` 시작 패턴을 추가·수정·연결할 수 있고, 비교·실행에 다른 패턴과 똑같이 적용된다.
- "작업 전용으로만" 적용된다는 안내가 사라진다.
- 기존 패턴과 작업 연결은 그대로다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: 여러 작업에서 같은 제외 패턴을 쓰는 앱 사용자(특히 NAS 폴더).
- 저장소: `src/main/store/db-schema.ts`(v4 마이그레이션).
- 검사: `src/shared/exclude-patterns.ts`, `src/shared/schemas/excludes.ts`.
- 화면: `src/lib/exclude-view.ts`, `src/pages/ExcludesEditor.tsx`.
- 테스트: `tests/unit/db-schema.test.ts`, `tests/unit/exclude-store.test.ts`, `tests/unit/exclude-patterns.test.ts`, `tests/unit/exclude-view.test.ts`.

## 제약 (Constraints)
- 테이블을 다시 만들 때 `job_exclude_patterns`의 외래 키(ON DELETE RESTRICT)와 `foreign_keys = ON` 때문에, v2와 같은 DROP/RENAME을 그대로 쓰면 연결이 있는 DB에서 실패하거나 연결이 깨질 수 있다(미확인, 연결이 있는 DB로 시험 필요).
- 마이그레이션 전 백업과 버전별 한 트랜잭션 규칙을 유지한다.
- 이미 배포된 V1~V3 정의는 고치지 않는다.
- 낮은 버전 앱으로 되돌릴 때의 동작은 spec에서 확인한다.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: 공용 제외 패턴의 `#`·`;` 시작 금지를 푼다. `--filter-from`의 `- ` 줄로 바뀌면 기술적 이유가 없어지며, DB CHECK·zod·`libraryPatternIssue`·저장 오류 문구를 바꿔야 한다. INT-007 spec Q-2에서 범위 밖으로 결정된 건이다. (출처: _ideas 2026-11-03-03)
- D-01: 필요하다고 판정해 승격한다 — 근거: 남은 제한이 기술적 이유 없이 사용만 막음 / 폐기 대안: 작업 전용 패턴으로 계속 우회
- D-02: 앞뒤 공백 금지는 유지한다 — 근거: 입력 정규화가 앞뒤 공백을 지우므로 풀어도 넣을 수 없고 요구도 없음 / 폐기 대안: 함께 해제 (에이전트 권장안, spec에서 바꿀 수 있음)
- D-03: 마이그레이션 버전은 v4로 한다 — 근거: INBOX 원문의 "v3"는 INT-008이 작업 그룹에 이미 씀 / 폐기 대안: 없음
- 참조: `src/shared/exclude-patterns.ts:23-32` `libraryPatternIssue` — 29~30줄이 `#`·`;` 시작을 막음
- 참조: `src/shared/exclude-patterns.ts:92` `toFilterExcludeLine` — 모든 패턴을 `- ` 접두사 줄로 바꿈
- 참조: `src/shared/schemas/excludes.ts:18-24` `zExcludePatternText` — 앞뒤 공백을 지운 뒤 `libraryPatternIssue`로 검사
- 참조: `src/main/store/db-schema.ts:92-98` v2 CHECK(96줄 `#`·`;` 금지, 97줄 앞뒤 공백 금지), `:105-106` v2의 DROP/RENAME
- 참조: `src/main/store/db-schema.ts:107-111` `job_exclude_patterns` 외래 키, `:135-141` `MIGRATIONS`·`SCHEMA_VERSION`(현재 v3)
- 참조: `src/main/store/sqlite-db.ts:109` `PRAGMA foreign_keys = ON`
- 참조: `src/lib/exclude-view.ts:36-38` `jobOnlyCommentLike`, `src/pages/ExcludesEditor.tsx:77` "이 작업 전용으로만 적용됩니다" 안내 문구
- 참조: 금지를 기대하는 테스트 `tests/unit/db-schema.test.ts:142`, `tests/unit/exclude-store.test.ts:49`, `tests/unit/exclude-patterns.test.ts:18`, `tests/unit/exclude-view.test.ts:29`
- 범위 밖·전제: 앞뒤 공백 허용, 작업 전용 `#`·`;` 패턴을 공용으로 자동 옮기기, 패턴 문법 변경은 하지 않는다.
- 환경·재현: rclone v1.75.1에서 `--filter-from`의 `- ` 접두사 줄은 `#`·`;` 시작 패턴을 그대로 제외 규칙으로 유지한다(`docs/knowhow/rclone-notes.md` #47, `docs/works/WORKS_HISTORY.md` TASK_026). 1.65.0도 파일 해석이 같다(같은 문서 #57)
- 인계 지시: `z_skill_intent_to_specplan`을 실행한다. 첫 확인은 작업 연결이 있는 v3 DB의 v4 마이그레이션 시험이다.

## 미해결 질문 (Open questions)
- 없음

## 작업 (Tasks)
- [x] T-01 [P1] v4 마이그레이션과 테스트 (2026-12-28)
- [x] T-02 [P1] 공용 패턴 검사 완화 (2026-12-28) (depends: T-01)
- [x] T-03 [P2] 화면 안내 정리 (2026-12-28) (depends: T-02)
- [x] T-04 [P2] 테스트·CHANGELOG (2026-12-28) (depends: T-03)

## 결과
- 2026-12-28 완료: 공용 목록에서 `#`·`;` 시작 패턴을 쓸 수 있게 하고 작업 전용 안내를 없앴다. 저장소는 v4로 올리며 기존 패턴과 작업 연결을 유지한다(v4 저장소는 이전 버전 앱에서 열리지 않음).
- Windows 필수 검사(`check` 91파일 1,597·`format:check`·`test:int` 85·`test:e2e` 34·`build:win`) 통과, 정합성 2-pass 모두 `PASS_WITH_NOTES`(차단 0건). `drive-app.mjs`의 기존 실패 5건은 커밋 뒤 별도 변경으로 고친다.
- 상세: [result.md](result.md)
