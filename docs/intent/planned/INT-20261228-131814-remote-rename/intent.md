---
id: INT-20261228-131814
title: 앱에서 rclone remote 이름 변경
status: planned
priority: P2
created: 2026-12-28
updated: 2026-12-28
updated_at: 2026-12-28T13:23:15+09:00
---

# Intent: 앱에서 rclone remote 이름 변경

## 문제 (Problem)
- 설정 화면에서 remote 이름은 읽기 전용이다. 바꾸려면 새 이름으로 추가하면서 비밀 값·OAuth를 다시 입력하고, 작업·북마크를 하나씩 고친 뒤 기존 remote를 지워야 한다.
- 앱 밖에서 이름을 바꾸면 그 remote를 쓰는 작업·북마크가 옛 이름을 계속 가리켜 `REMOTE_NOT_FOUND`가 된다.

## 제안 결과 (Proposed outcome)
- 설정의 remote 목록에서 새 이름을 넣고 영향받는 작업·북마크를 확인하면, 비밀 값·OAuth를 다시 입력하지 않고 이름이 바뀐다.
- 작업(원본·대상·백업 폴더)과 북마크가 함께 새 이름을 가리킨다.
- 중간에 실패하면 rclone 설정과 DB가 어긋난 채 남지 않는다. 남을 수밖에 없으면 무엇을 해야 하는지 알려 준다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: 설정에서 remote를 관리하는 앱 사용자.
- main: `src/main/rclone/command-builder.ts`, `src/main/services/remote-config-service.ts`, `src/main/services/job-context.ts`, 작업·북마크 저장소(`src/main/store/`).
- 화면: `src/pages/RemoteConfigEditor.tsx`와 설정의 remote 목록.
- 규칙·문서: `AGENTS.md` 안전 규칙 1, `scripts/probes/rclone-probes.mjs`, `docs/knowhow/rclone-notes.md`.

## 제약 (Constraints)
- `AGENTS.md` 안전 규칙 1·6을 지킨다: `shell: false`, `config/get`·`config dump`·`config show` 금지, rclone.conf를 앱이 직접 읽거나 쓰지 않음, 출력 원문을 로그·IPC·fixture에 남기지 않음.
- 대화형 `rclone config`는 지금 허용 명령이 아니다. remote 이름 변경에 한해 아래 조건 6개로 허용하기로 확정했고(D-04), 구현(T-02)에서 `AGENTS.md` 안전 규칙 1을 먼저 고친 뒤에 쓴다.
- 조건 (1): 예상한 질문이 출력된 것을 확인한 뒤 한 줄씩 보내고, 예상과 다르면 즉시 중단한다.
- 조건 (2): 보낼 수 있는 입력은 메뉴 `r`, 옛 이름, 새 이름, 종료 `q`뿐이다. 편집·삭제·암호 등 다른 메뉴는 코드에서 막는다.
- 조건 (3): 시작 전에 새 이름이 쓰이지 않는지 확인한다. 숫자로만 된 이름은 메뉴 번호와 헷갈릴 수 있어 옛 이름·새 이름 모두 막는다(숫자 이름의 실제 동작은 미확인).
- 조건 (4): 끝나면 remote 목록을 다시 읽어, 옛 이름이 없고 새 이름이 있을 때만 작업·북마크를 바꾼다.
- 조건 (5): 출력 원문은 로그·IPC·fixture에 남기지 않고 시간 제한을 둔다.
- 조건 (6): 1.65.0·Windows·암호화된 conf에서 실측을 통과하지 못한 환경에서는 이 기능을 끈다.
- 그 remote를 쓰는 실행·탐색·인증 중에는 이름을 바꾸지 않는다.
- 새 이름은 기존 이름 규칙을 따른다(두 글자 이상, 대소문자만 다른 이름 금지).
- 미확인: 최소 지원 버전 1.65.0에서의 메뉴 동작, 암호화된 conf에서 나오는 암호 질문의 처리.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: 앱에서 remote 이름을 바꾸고 작업·북마크·예약 참조까지 한 흐름으로 갱신한다. 비밀 값을 앱이 읽지 않으므로 rclone만으로 옮길 방법부터 찾아야 한다. INT-006 Q4에서 범위 밖으로 결정된 건이다. (출처: _ideas 2026-11-03-01)
- D-01: 필요하다고 판정해 승격한다 — 근거: 막고 있던 "비밀 값을 읽지 않고 옮길 방법"이 실측으로 확인됨 / 폐기 대안: 추가 → 참조 갱신 → 삭제 방식(비밀 값 재입력 또는 `config/get` 필요)
- D-02: 옛 이름을 가리키는 다른 remote(alias·crypt 등)는 자동으로 고치지 않고 알린다 — 근거: 최소 범위, rclone 자체도 갱신하지 않음 / 폐기 대안: 자동 갱신 (에이전트 권장안, spec에서 바꿀 수 있음)
- D-03: 다른 rclone.conf를 쓰는 작업(`configPathOverride`)은 바꾸지 않고 개수만 알린다 — 근거: 기존 참조 확인이 `otherConfigJobs`로 따로 세는 규칙과 같음 / 폐기 대안: 함께 변경 (에이전트 권장안, spec에서 바꿀 수 있음)
- D-04: `AGENTS.md` 안전 규칙 1에 "remote 이름 변경에 한한 예외"를 제약의 조건 (1)~(6)과 함께 둔다(사용자 확정 2026-12-28) — 근거: 인자는 `config`와 conf 경로뿐이고 `shell: false`를 유지하며, 보내는 값은 옛 이름·새 이름뿐이고, 비밀 값 재입력이 없어짐 / 폐기 대안: 네 입력을 한꺼번에 stdin으로 보내기(새 이름이 이미 있으면 rclone이 이름을 다시 물어 `q`가 새 이름으로 들어갈 수 있음. 다시 묻는 것은 실측, `q`가 이름이 되는지는 미확인), 이 intent 보류
- 참조: `src/main/rclone/command-builder.ts:101` `ALLOWED_COMMANDS` — config는 `file`·`providers`·`redacted`·`delete`·`reconnect`만 허용
- 참조: `src/main/services/remote-config-service.ts:544` `f_Usage` — 참조 작업·북마크·`otherConfigJobs`를 대소문자 무시로 셈
- 참조: `src/main/services/remote-config-service.ts:592` `f_UsesRemote` → `src/main/services/job-context.ts:60` `remoteNamesOfJob` — `source`·`destination`만 봄(백업 폴더는 따로 확인 필요)
- 참조: `src/shared/schemas/job.ts:125` `backupDir`는 작업 최상위 필드
- 참조: `src/main/store/db-schema.ts:56` `remotes.remote_name`, `src/main/store/remote-store.ts:41` 북마크 UPDATE 문
- 참조: `src/pages/RemoteConfigEditor.tsx:297-302` 이름 읽기 전용 표시와 "이름은 바꿀 수 없습니다" 안내
- 참조: `src/main/parsers/rclone-env-parser.ts:30` `MIN_RCLONE_VERSION = "1.65.0"`
- 범위 밖·전제: remote 복사, conf 암호 설정, 다른 remote 옵션 수정, 앱 밖에서 바꾼 이름의 자동 감지는 하지 않는다. 예약은 remote 이름이 아니라 작업 id를 가리킨다(`src/main/store/db-schema.ts:72`).
- 환경·재현: 2026-12-28, WSL, rclone v1.75.1, 임시 conf와 가짜 값(일회성, fixture 없음). `printf 'r\nold-a\nnew-a\nq\n' | rclone config --config t.conf` → exit 0, `[old-a]`가 `[new-a]`로 바뀌고 `pass` 등 모든 값 유지, 출력에 비밀 값 0건(remote 이름·종류 표와 메뉴만). 이 일괄 입력 명령은 시험용이며 구현 방식이 아니다(구현은 D-04)
- 환경·재현: 같은 환경에서 이미 있는 이름을 넣으면 `Remote "wrap" already exists.` 뒤 다시 묻고, 입력이 끝나면 `CRITICAL: Failed to read line: EOF`로 끝나며 conf의 remote 이름은 그대로다
- 환경·재현: 같은 환경에서 옛 이름을 가리키던 alias remote의 `remote = old-a:dir`은 갱신되지 않는다
- 인계 지시: 미해결 질문 확정이 끝났으므로(D-04) `z_skill_intent_to_specplan`을 실행한다. 구현 첫 단계는 1.65.0·암호화 conf·Windows에서의 probe를 `scripts/probes/rclone-probes.mjs`와 `docs/knowhow/rclone-notes.md`에 남기는 것이다.

## 미해결 질문 (Open questions)
- [x] 안전 규칙 1을 고쳐, 이름 변경에 한해 대화형 rclone config를 stdin으로 조작하는 것을 허용할지 (권장: 허용 — 메뉴 r과 이름 두 개, q만 보내고 다른 메뉴는 금지 / 허용하지 않으면 비밀 값을 다시 입력하지 않는 방법이 없어 이 intent를 보류)
  → 답변(2026-12-28): 허용 — D-04의 조건으로 한정. 입력은 일괄 전송이 아니라 질문 확인 후 한 줄씩 보낸다.

## 작업 (Tasks)
- [ ] T-01 [P1] 이름 변경 probe(1.65.0·암호화 conf·Windows, 이미 있는 이름 뒤 `q` 입력, 숫자로 된 이름)와 노하우 기록
- [ ] T-02 [P1] `AGENTS.md` 안전 규칙 1 개정(D-04)·명령 빌더·이름 변경 서비스와 참조 갱신·실패 복구 (depends: T-01)
- [ ] T-03 [P2] 화면: 이름 변경과 영향 확인 (depends: T-02)
- [ ] T-04 [P2] 테스트·문서 (depends: T-03)
