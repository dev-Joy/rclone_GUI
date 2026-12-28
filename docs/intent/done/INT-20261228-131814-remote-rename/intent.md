---
id: INT-20261228-131814
title: 앱에서 rclone remote 이름 변경
status: done
priority: P2
created: 2026-12-28
updated: 2026-12-28
updated_at: 2026-12-28T16:56:48+09:00
---

# Intent: 앱에서 rclone remote 이름 변경

## 문제 (Problem)
- 설정 화면에서 remote 이름은 읽기 전용이다. 바꾸려면 새 이름으로 추가하면서 비밀 값·OAuth를 다시 입력하고, 작업·북마크를 하나씩 고친 뒤 기존 remote를 지워야 한다.
- 앱 밖에서 이름을 바꾸면 그 remote를 쓰는 작업·북마크가 옛 이름을 계속 가리켜 `REMOTE_NOT_FOUND`가 된다.

## 제안 결과 (Proposed outcome)
- 설정의 remote 목록에서 새 이름을 넣고 영향받는 작업·북마크를 확인하면, 비밀 값·OAuth를 다시 입력하지 않고 이름이 바뀐다.
- 작업(원본·대상·백업 폴더)과 북마크가 함께 새 이름을 가리킨다.
- 새 이름을 이미 가리키던 끊긴 작업·북마크가 있으면 이름을 보여 주고 따로 동의를 받는다(D-05).
- 중간에 실패하면 rclone 설정과 DB가 어긋난 채 남지 않는다. 남을 수밖에 없으면 무엇을 해야 하는지 알려 준다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: 설정에서 remote를 관리하는 앱 사용자.
- main: `src/main/rclone/command-builder.ts`, `src/main/services/remote-config-service.ts`, `src/main/services/job-context.ts`, 작업·북마크 저장소(`src/main/store/`).
- 화면: `src/pages/RemoteConfigEditor.tsx`와 설정의 remote 목록.
- 규칙·문서: `AGENTS.md` 안전 규칙 1, `scripts/probes/rclone-probes.mjs`, `docs/knowhow/rclone-notes.md`.

## 제약 (Constraints)
- `AGENTS.md` 안전 규칙 1·6을 지킨다: `shell: false`, `config/get`·`config dump`·`config show` 금지, rclone.conf를 앱이 직접 읽거나 쓰지 않음, 출력 원문을 로그·IPC·fixture에 남기지 않음.
- 대화형 `rclone config`는 지금 허용 명령이 아니다. remote 이름 변경에 한해 아래 조건 6개로 허용하기로 확정했고(D-04), `AGENTS.md` 안전 규칙 1을 먼저 고쳤다(`AGENTS.md:14`).
- 조건 (1): 예상한 질문이 출력된 것을 확인한 뒤 한 줄씩 보내고, 예상과 다르면 즉시 중단한다. 새 이름을 보낸 뒤의 "즉시 중단"은 강제 종료가 아니라 "더 보내지 않고 입력을 닫음"을 뜻한다(D-06).
- 조건 (2): 보낼 수 있는 입력은 메뉴 `r`, 옛 이름, 새 이름, 종료 `q`뿐이다. 편집·삭제·암호 등 다른 메뉴는 코드에서 막는다.
- 조건 (3): 시작 전에 새 이름이 쓰이지 않는지 확인한다. 숫자로만 된 이름은 메뉴 번호와 헷갈릴 수 있어 옛 이름·새 이름 모두 막는다(검사는 `/^[+-]?\d+$/`. 숫자 옛 이름이 다른 remote를 고르는 것을 실측으로 확인).
- 조건 (4): 끝나면 remote 목록을 다시 읽어, 옛 이름이 없고 새 이름이 있을 때만 작업·북마크를 바꾼다.
- 조건 (5): 출력 원문은 로그·IPC·fixture에 남기지 않고 시간 제한을 둔다.
- 조건 (6): 실측을 통과하지 못한 환경에서는 이 기능을 끈다. 통과한 범위는 Windows, 정식 버전 1.65.0~1.75.1이며 암호화 때문에 끌 조합은 없다.
- 새 이름을 보낸 뒤에는 앱이 rclone을 강제 종료하지 않는다. 끝나지 않으면 판정 불가로 알리고 DB 변경·되돌리기를 하지 않는다(D-06).
- 그 remote를 쓰는 실행·탐색·인증 중에는 이름을 바꾸지 않는다.
- 새 이름은 기존 이름 규칙을 따른다(두 글자 이상, 대소문자만 다른 이름 금지).
- 미확인: Electron에서 띄운 경우, 암호화 conf의 강제 종료, 다른 드라이브·네트워크 폴더의 conf.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: 앱에서 remote 이름을 바꾸고 작업·북마크·예약 참조까지 한 흐름으로 갱신한다. 비밀 값을 앱이 읽지 않으므로 rclone만으로 옮길 방법부터 찾아야 한다. INT-006 Q4에서 범위 밖으로 결정된 건이다. (출처: _ideas 2026-11-03-01)
- D-01: 필요하다고 판정해 승격한다 — 근거: 막고 있던 "비밀 값을 읽지 않고 옮길 방법"이 실측으로 확인됨 / 폐기 대안: 추가 → 참조 갱신 → 삭제 방식(비밀 값 재입력 또는 `config/get` 필요)
- D-02: 옛 이름을 가리키는 다른 remote(alias·crypt 등)는 자동으로 고치지 않고 알린다 — 근거: 최소 범위, rclone 자체도 갱신하지 않음 / 폐기 대안: 자동 갱신 (에이전트 권장안, spec에서 바꿀 수 있음)
- D-03: 다른 rclone.conf를 쓰는 작업(`configPathOverride`)은 바꾸지 않고 개수만 알린다 — 근거: 기존 참조 확인이 `otherConfigJobs`로 따로 세는 규칙과 같음 / 폐기 대안: 함께 변경 (에이전트 권장안, spec에서 바꿀 수 있음)
- D-04: `AGENTS.md` 안전 규칙 1에 "remote 이름 변경에 한한 예외"를 제약의 조건 (1)~(6)과 함께 둔다(사용자 확정 2026-12-28) — 근거: 인자는 `config`와 conf 경로뿐이고 `shell: false`를 유지하며, 보내는 값은 옛 이름·새 이름뿐이고, 비밀 값 재입력이 없어짐 / 폐기 대안: 네 입력을 한꺼번에 stdin으로 보내기(새 이름이 이미 있으면 rclone이 이름을 다시 물어 `q`가 새 이름으로 들어갈 수 있음. 다시 묻는 것은 실측, `q`가 이름이 되는지는 미확인), 이 intent 보류
- D-05: 새 이름을 이미 가리키는 끊긴 작업·북마크가 있으면 막지 않고, 확인 창에 이름을 보여 주고 따로 동의(체크)를 받아야 바꾼다. main도 목록을 대조한다(사용자 확정 2026-12-28) — 근거: 이름 변경으로 다른 저장소에 연결되고 예약이 켜져 있으면 자동 동기화까지 돌 수 있음. `configPathOverride`가 기본 conf와 같은 경로인 작업도 새 이름을 가리키면 목록에 넣는다(문자열 정규화 비교, 파일은 열지 않음. 경로는 바꾸지 않음, D-03 유지) / 폐기 대안: 전면 차단(강제 종료 뒤 옛 이름으로 되돌리는 복구도 막힘), 동의 후 자동 실행 끄기
- D-06: 새 이름을 보낸 뒤(저장 가능 단계)에는 앱이 rclone을 강제 종료하지 않는다. 입력만 닫고(EOF) 스스로 끝나기를 기다리며, 끝내 안 끝나면 "판정 불가"(DB 변경·되돌리기 0건)로 알린다. 새 이름을 보내기 전의 중단은 입력을 닫고 짧게 기다린 뒤 강제 종료해도 된다. remote가 둘 다 안 보이면 같은 폴더의 `rclone.conf.old<난수>`가 변경 전 전체 내용임을 알리고 복구 방법을 안내한다. 안내할 파일은 이름이 `.old`+숫자이고 비어 있지 않은 파일이다. rclone이 원래 conf의 이름만 바꾼 것이라 수정 시각은 예전일 수 있다. 여러 개면 안의 remote 이름으로 확인하고, 복구를 확인하기 전에는 지우거나 remote를 새로 추가하지 않는다. 되돌리기 세션 뒤에 없어졌으면 `.old`에는 새 이름이, 작업에는 옛 이름이 있음을 따로 알린다. 앱이 끝나도 rclone이 함께 종료되지 않게 세션은 detached로 띄운다. 앱은 conf나 .old 파일을 읽거나 복사하지 않는다(사용자 확정 2026-12-28) — 근거: 새 이름 전송 직후 `TerminateProcess`에서 버전당 120회 중 1.65.0 1회·1.70.3 3회·1.75.1 1회 conf가 없어졌고, 그때마다 `rclone.conf.old<난수>`(변경 전)와 `rclone.conf<난수>`(변경 후)가 온전히 남음. `taskkill` 40회·stdin 닫기 20회(버전당)는 유실 0 / 폐기 대안: 이 intent 보류, 사전 백업 권고 추가 / 잔여 리스크: 저장 순간의 정전·외부 강제 종료, 비밀 값이 든 임시 사본이 남을 수 있음
- 참조: `docs/knowhow/rclone-notes.md` #66, `tests/fixtures/rclone/config-rename-{1.65.0,1.70.3,1.75.1}.json` — T-01 실측 원자료
- 참조: `src/main/rclone/command-builder.ts:101` `ALLOWED_COMMANDS` — config는 `file`·`providers`·`redacted`·`delete`·`reconnect`만 허용
- 참조: `src/main/services/remote-config-service.ts:544` `f_Usage` — 참조 작업·북마크·`otherConfigJobs`를 대소문자 무시로 셈
- 참조: `src/main/services/remote-config-service.ts:592` `f_UsesRemote` → `src/main/services/job-context.ts:60` `remoteNamesOfJob` — `source`·`destination`만 봄(백업 폴더는 따로 확인 필요)
- 참조: `src/shared/schemas/job.ts:125` `backupDir`는 작업 최상위 필드
- 참조: `src/main/store/db-schema.ts:56` `remotes.remote_name`, `src/main/store/remote-store.ts:41` 북마크 UPDATE 문
- 참조: `src/pages/RemoteConfigEditor.tsx:297-302` 이름 읽기 전용 표시와 "이름은 바꿀 수 없습니다" 안내
- 참조: `src/main/parsers/rclone-env-parser.ts:30` `MIN_RCLONE_VERSION = "1.65.0"`
- 범위 밖·전제: remote 복사, conf 암호 설정, 다른 remote 옵션 수정, 앱 밖에서 바꾼 이름의 자동 감지는 하지 않는다. 예약은 remote 이름이 아니라 작업 id를 가리킨다(`src/main/store/db-schema.ts:72`).
- 환경·재현: T-01 실측(2026-12-28, Windows Node, 로컬 디스크의 임시 conf, 1.65.0·1.70.3·1.75.1)은 세 버전의 판정이 같다. 정상 변경, 영문 한 글자 옛 이름, `RCLONE_CONFIG_PASS`·`RCLONE_PASSWORD_COMMAND` 암호화 conf는 통과. 이미 있는 이름·한 글자 새 이름은 다시 묻고 conf 그대로. 재현: `node scripts/probes/rclone-probes.mjs <rclone> --only=config-rename`
- 환경·재현: 2026-12-28, WSL(셸만 WSL이고 rclone은 Windows용 rclone.exe, conf는 UNC 경로), rclone v1.75.1, 임시 conf와 가짜 값(일회성, fixture 없음). `printf 'r\nold-a\nnew-a\nq\n' | rclone config --config t.conf` → exit 0, `[old-a]`가 `[new-a]`로 바뀌고 `pass` 등 모든 값 유지, 출력에 비밀 값 0건(remote 이름·종류 표와 메뉴만). 이 일괄 입력 명령은 시험용이며 구현 방식이 아니다(구현은 D-04)
- 환경·재현: 같은 환경에서 이미 있는 이름을 넣으면 `Remote "wrap" already exists.` 뒤 다시 묻고, 입력이 끝나면 `CRITICAL: Failed to read line: EOF`로 끝나며 conf의 remote 이름은 그대로다
- 환경·재현: 같은 환경에서 옛 이름을 가리키던 alias remote의 `remote = old-a:dir`은 갱신되지 않는다
- 인계 지시: T-01과 안전 규칙 1 개정은 끝났다. `plan.md` Step 3(전용 세션·인자 검사)부터 이어서 한다.

## 미해결 질문 (Open questions)
- [x] 안전 규칙 1을 고쳐, 이름 변경에 한해 대화형 rclone config를 stdin으로 조작하는 것을 허용할지 (권장: 허용 — 메뉴 r과 이름 두 개, q만 보내고 다른 메뉴는 금지 / 허용하지 않으면 비밀 값을 다시 입력하지 않는 방법이 없어 이 intent를 보류)
  → 답변(2026-12-28): 허용 — D-04의 조건으로 한정. 입력은 일괄 전송이 아니라 질문 확인 후 한 줄씩 보낸다.

## 작업 (Tasks)
- [x] T-01 [P1] 이름 변경 probe(1.65.0·암호화 conf·Windows, 이미 있는 이름 뒤 `q` 입력, 숫자로 된 이름)와 노하우 기록 (2026-12-28)
- [x] T-02 [P1] `AGENTS.md` 안전 규칙 1 개정(D-04)·명령 빌더·이름 변경 서비스와 참조 갱신·실패 복구 (depends: T-01) (2026-12-28)
- [x] T-03 [P2] 화면: 이름 변경과 영향 확인 (depends: T-02) (2026-12-28)
- [x] T-04 [P2] 테스트·문서 (depends: T-03) (2026-12-28)

## 결과
- 완료일: 2026-12-28. 설정에서 remote 이름을 바꾸면 작업·북마크가 한 트랜잭션으로 함께 바뀌고, 저장에 실패하면 이름을 되돌린다(Windows, rclone 1.65.0~1.75.1).
- 단위 1,807·이름 변경 통합 6·E2E 35 통과, 정합성 2-pass 최종 PASS_WITH_NOTES(차단 0건). 낮은 지적 3건은 남겼다.
- 상세: [result.md](result.md)
