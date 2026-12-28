# Spec: 앱에서 rclone remote 이름 변경
- Intent: [INT-20261228-131814](intent.md) | Status: done | 작성일: 2026-12-28
- Intent updated_at: 2026-12-28T16:56:48+09:00

## 1. 개요
- **원 요구**: 앱에서 remote 이름을 바꾸고 작업·북마크·예약 참조까지 한 흐름으로 갱신한다(출처: _ideas 2026-11-03-01, INT-006 Q4에서 범위 밖으로 결정된 건).
- **문제**: 설정 화면의 remote 이름은 읽기 전용이다. 지금은 새 이름으로 추가하면서 비밀 값·OAuth를 다시 입력하고, 작업·북마크를 고친 뒤 기존 remote를 지워야 한다. 앱 밖에서 이름을 바꾸면 작업이 `REMOTE_NOT_FOUND`로 멈춘다.
- **해결**: 대화형 `rclone config`의 `r`(Rename remote)만 전용 세션으로 조작해 이름을 바꾸고, remote 목록을 다시 읽어 확인한 뒤 작업·북마크를 DB 트랜잭션 하나로 갱신한다. 비밀 값은 앱을 거치지 않는다.
- **핵심 위험**: ① 입력을 잘못된 단계에 보내면 다른 remote의 이름이 바뀔 수 있다(§9.1 실측 4·5). 그래서 질문을 확인한 뒤 한 줄씩 보내고, 결과는 종료 코드가 아니라 목록 재조회로 판정한다. ② 저장 중에 rclone을 강제 종료하면 rclone.conf가 없어질 수 있다(실측 17). 그래서 새 이름을 보낸 뒤에는 강제 종료하지 않는다(D-06). ③ 새 이름을 이미 가리키던 끊긴 작업이 다른 저장소에 연결될 수 있다. 그래서 따로 동의를 받는다(D-05).
- **첫 행동**: 규칙 개정과 실측(`plan.md` Step 1·2)은 끝났다. Step 3(전용 세션·인자 검사)부터 시작한다.

## 2. 범위 (In-scope / Out-of-scope)
### In-scope
- `AGENTS.md` 안전 규칙 1 개정(이름 변경 한정, 조건 6개).
- 이름 변경 probe와 노하우 기록(1.65.0·1.70.3·1.75.1, 암호화 conf, Windows) — 완료.
- 이름 변경 전용 세션, 저장소 일괄 갱신 API, 서비스·IPC, 화면.
- 기본 conf를 쓰는 작업의 `source`·`destination`·`backupDir`와 북마크 갱신.
- 새 이름을 이미 가리키는 끊긴 참조의 표시와 동의(D-05).
- 실패 복구와 안내(conf가 없어진 경우의 `.old` 안내 포함, D-06), 단위·통합·E2E 테스트, 문서.

### Out-of-scope
- remote 복사, conf 암호 설정, 다른 remote 옵션 수정, 앱 밖에서 바꾼 이름의 자동 감지.
- 옛 이름을 가리키는 다른 remote(alias·crypt 등)의 자동 수정(D-02).
- 다른 rclone.conf를 쓰는 작업(`configPathOverride`)의 변경(D-03).
- 대소문자만 바꾸기, 숫자로만 된 이름.
- 새 remote 추가의 이름 규칙 변경.
- 실행 이력·로그 파일에 남은 옛 이름 변경.
- rclone.conf나 `.old` 파일을 앱이 읽거나 복사해 복구하기, 끊긴 작업의 자동 실행 끄기.

## 3. 영향 시스템 · 모듈 · 데이터
라인은 HEAD a4ea56d 기준이다.

### 3.1 rclone 실행
- `src/main/rclone/process.ts:148` `runProcess`, `:293-298` `runRclone`, `:305-320` `spawnRcloneChecked`(읽기·종료는 호출자 책임). `:214`와 `:317`이 `stdio: ["ignore", "pipe", "pipe"]`라 stdin을 쓸 수 없다.
- `src/main/rclone/process.ts:95-113` 줄 파서는 개행이 와야 줄을 넘긴다. `:121-145` `killProcessTree`, `:92`·`:275-290` `RCLONE_*` 제거(`RCLONE_CONFIG_PASS`·`RCLONE_PASSWORD_COMMAND`는 유지).
- `src/main/rclone/rc-session.ts:277-312` 프로세스 종료를 보장하는 선례. `src/main/rclone/config.ts:31-52` 시간 제한(`remoteConfig` 30초 `:47`, `listRemotes` 20초 `:34`).
- `src/main/rclone/command-builder.ts:101-115` `ALLOWED_COMMANDS`는 앞부분만 비교한다(`:119`). `["config"]`를 넣으면 `config show`·`dump`까지 열린다. `:133` `NO_ASK_PASSWORD`, `:146-154` `f_AssertRemoteNameArg`, `:203-207` `listremotes --long`(이름과 종류).
- `src/main/parsers/rclone-env-parser.ts:30` `MIN_RCLONE_VERSION = "1.65.0"`, `:32` `VERIFIED_RCLONE_VERSION = "1.75.1"`(넘으면 경고만).
- `src/main/rclone/detect.ts:159-160` `detect(true)`도 진행 중인 감지가 있으면 그 결과를 돌려준다. `:195-200` `listRemotes`는 캐시 없이 매번 rclone을 부른다. `:203` `listRemotesAt(configPath)`는 정해 둔 conf로 읽고, 경로가 `null`이면 빈 배열을 돌려준다.

### 3.2 서비스·잠금
- `src/main/services/remote-config-service.ts:338-402` 삭제 흐름, `:453-458` `disposeForQuit`(인증만 정리), `:533-541` `f_AssertExists`, `:544-574` `f_Usage`(이름 대소문자 무시, `otherConfigJobs` `:551-554`), `:592-594` `f_UsesRemote`(`backupDir`를 세지 않음), 의존성 `:61-62`.
- `src/main/services/exclude-service.ts:79-96` 확인한 작업 목록이 지금과 다르면 `CONFIRM_REQUIRED`를 던지는 선례.
- `src/main/services/remote-ops.ts:37-59` 전역 큐, 같은 remote를 쓰는 활동만 `BUSY`(`:48-50`). `src/main/services/activity-lock.ts:48-66` `beginBrowse`, `:69-78` `assertNoBrowse`(같은 remote만), `:84-94` `acquire`.
- `assertNoBrowse`와 `acquire`를 부르는 곳: `src/main/services/compare-service.ts:191-192`, `src/main/services/run-service.ts:442-443`, `:473-474`.
- 지금 잠금 밖에서 rclone이나 remote 이름을 쓰는 곳: `src/main/services/file-diff-service.ts:171`(파일 내용 비교), `src/main/services/remote-service.ts:183`(features), `src/main/index.ts:752`(OS 예약 사전 경로 확인), `src/main/services/remote-service.ts:70-78`(북마크 추가·수정).
- `src/main/services/remote-service.ts:60` 기능 캐시(키에 remote 루트가 들어감).
- 자동 실행은 `BUSY`면 다시 시도한다(`src/main/services/scheduler.ts:6`, `src/main/services/os-run-queue.ts:8`).
- 단일 인스턴스: `src/main/index.ts:911` `requestSingleInstanceLock`. 앱이 떠 있으면 `--run-job` 요청은 실행 중인 앱으로 넘어간다. remote 설정 IPC는 GUI에서만 등록한다(`src/main/ipc/remote-config.ts:3`).
- 종료 흐름: `src/main/index.ts:377` 정상 종료에서 `disposeForQuit`를 기다림, `:420` 세션 종료(로그오프)에서는 기다리지 않음.

### 3.3 이름·경로·데이터
- DB 스키마는 이미 v4다(INT-20261228-131815). 이 작업의 스키마 변경은 0이다.
- `src/shared/remote-name.ts:28` 한 글자 remote 경고 문구("rclone config에서 … 바꾸세요").
- `src/shared/remote-name.ts:52-74` `validateNewRemoteName`(2~128자, 공백 금지, `-` 시작·끝 금지, 대소문자 무시 중복 금지). 한글을 허용하고(`:40`) 숫자로만 된 이름을 막지 않는다. 경로 파서 `src/shared/path-utils.ts:47`·`:113`은 ASCII 이름만 받는다.
- 작업: `jobs.data` JSON의 `source`·`destination`·`backupDir`(`src/shared/schemas/job.ts:116-125`). 북마크: `remotes.remote_name`(`src/main/store/db-schema.ts:56`).
- `src/shared/path-utils.ts:125-132` `name:/abs`와 `name:rel`은 다른 위치다. `:369` sync의 백업 폴더는 대상과 root가 같아야 한다. copy의 백업 폴더는 검사하지 않는다(`src/main/store/job-store.ts:334`).
- `src/main/services/job-context.ts:60-68` `remoteNamesOfJob`(원본·대상만), `:111-123` conf에 이름이 있는지 대소문자까지 확인.
- `src/main/store/sqlite-db.ts:172-197` `transaction`(중첩 금지 `:174-176`, 동기 본문만 `:181-183`).
- `src/main/store/job-store.ts:252-275` `update`는 호출마다 자체 트랜잭션(`:386-400`)을 쓰고 기대 rev를 받지 않는다. 저장 검사는 `:272` `zJobDraft`, `:273` `assertPaths`(`:321-343`). `src/main/store/remote-store.ts:164-193` 북마크 `update`.
- 읽지 못한 행은 목록에서 빠진다(`src/main/store/job-store.ts:165-169`, `src/main/store/remote-store.ts:102`).
- 작업 변경 `onChange`는 `src/main/index.ts:619-624`에서 `jobs:changed`·스케줄러·`osScheduler.syncJobs`를 부른다. 북마크 변경 이벤트는 없다.
- 예약은 작업 id만 쓴다(`src/main/store/db-schema.ts:72`, `src/main/services/os-scheduler.ts:273`, `:577`).
- 작업 rev가 오르면 비교 캐시와 계획 토큰이 무효가 된다(`src/main/services/compare-service.ts:272-279`, `:305-307`).
- 이력·로그의 백업 경로는 옛 이름으로 남는다(`src/shared/schemas/run.ts:113`, `src/main/services/run-service.ts:1078`).

### 3.4 IPC·화면
- `src/shared/ipc-contract.ts:87-95`, `:159` `itfRcloneEnvironment`, `:269-291`, `src/shared/types/remote-config.ts`, `src/stores/remote-config-store.ts`, `src/main/ipc/remote-config.ts:25-70`, `src/preload/index.ts:60-70`, `src/shared/schemas/remote-config.ts:62-68`, `src/shared/errors.ts:7-44`, `:48-85`(`CONFIRM_REQUIRED` 기본 문구 `:82`는 제외 패턴용).
- `src/pages/RemoteConfigPanel.tsx:128-171` 삭제 흐름, `:272-302` 행 버튼, `:304-309` 한 글자 이름 안내("삭제만 할 수 있습니다"). `src/pages/RemoteDeleteModal.tsx:70-105` 참조 목록 표시.
- `src/pages/RemoteConfigEditor.tsx:297-303` "이름은 바꿀 수 없습니다" 안내(intent에는 `:297-302`로 적힘).
- 화면 갱신: 북마크는 `load()`(`src/stores/remotes-store.ts:55`), remote 목록은 `detect`(`src/stores/rclone-env-store.ts:117-128`, `:137-140`)가 필요하다. 열린 비교 결과는 `src/lib/compare-view.ts:209`, `:225`에서 막힌다. 저장 전인 새 작업·복제 초안은 갱신되지 않는다(`src/stores/job-editor-store.ts:275`).

### 3.5 테스트·probe
- `tests/unit/command-builder.test.ts:613-615`(`config show`·`dump`·`config` 거부), `:626-640`(허용 목록 스냅숏), `tests/unit/remote-config-service.test.ts:116-129`(가짜 run), `tests/unit/remote-auth-session.test.ts:214-222`(가짜 자식 프로세스), `tests/unit/renderer/fake-api.ts:461-474`.
- `tests/integration/remote-config.test.ts`(실제 rclone·임시 conf), `tests/e2e/remote-config.spec.ts:25-73`.
- `scripts/probes/rclone-probes.mjs:35-36`·`:94-96` `--only`, `:98-102` 출력 원문 저장, `:104-116` stdin 없는 실행, `:541`·`:856` 명시할 때만 도는 묶음. 판정만 JSON으로 남기는 선례는 `scripts/probes/schtasks-probes.mjs:546-549`.

### 3.6 문서
- `AGENTS.md:14`(안전 규칙 1, 개정됨), `:19`(안전 규칙 6, 변경 없음), `README.md:37-38`, `:46-49`, `:407`, `docs/specs/MVP_SPEC.md:175`, `:177`, `:179`, `:180`, `:183`, `docs/knowhow/rclone-notes.md:248-251`(#41), `:263-266`(#44), #65(`:395`), #66(`:409`, T-01 실측), `docs/CHANGELOG.md:3`(`## [Unreleased]`), `docs/code-asset-index/COMPONENTS.md:140`, `:216`, `:269`.

## 4. 기능 요구사항 (FR-n)
- **FR-1 전용 실행 (S-1)**: 이름 변경 전용 세션 모듈만 `rclone config`를 stdin pipe로 띄운다. 인자는 `config --ask-password=false --config <경로>`와 정확히 같을 때만 허용하는 전용 검사를 거친다. `shell: false`, 환경 변수 정리, 명령줄 길이 검사는 기존과 같다. `ALLOWED_COMMANDS`에 `["config"]`를 넣지 않는다.
- **FR-2 대화 순서 (S-2)**: stdout을 누적 버퍼로 모으고, 직전 입력 뒤에 온 부분에서 개행으로 끝난 줄만 보고 기대 문구를 확인한 다음 한 줄만 보낸다. 단계와 줄 비교 규칙은 §6.3이다. 기대와 다르면 더 보내지 않고 FR-16대로 끝낸다. `q`는 메뉴가 확인된 상태에서만 보낸다. 시간 제한은 `RCLONE_TIMEOUTS.remoteConfig`(30초)다.
- **FR-3 판정 (S-3)**: 세션은 프로세스가 끝났는지(`closed`)를 함께 돌려준다. 끝난 것을 확인한 뒤 시작할 때 고정한 `configPath`로 `listRemotesAt`을 불러 다시 읽는다. 종료 코드는 판정에 쓰지 않는다. 중단·시간 초과 뒤에도 끝났으면 반드시 다시 읽는다.

| 상태 | 판정 | 처리 |
| :--- | :--- | :--- |
| `closed=false` | 판정 불가 | DB 변경 0건, 되돌리기 안 함. 직접 확인하라고 안내 |
| 재조회 실패 | 판정 불가 | DB 변경 0건, 되돌리기 안 함. 직접 확인 + FR-16의 `.old` 안내 |
| 옛 이름 없음·새 이름 있음 | 바뀜 | DB 갱신 |
| 옛 이름 있음·새 이름 없음 | 실패 | DB 변경 0건 |
| 둘 다 있음 | 판정 불가 | DB 변경 0건, 되돌리기 안 함. 직접 확인하라고 안내 |
| 둘 다 없음 | 판정 불가(conf 유실 의심) | DB 변경 0건, 되돌리기 안 함. FR-16의 `.old` 안내 |

- **FR-4 이름 규칙 (S-4)**: 새 이름은 `validateNewRemoteName`을 통과하고, 숫자로만 되어 있지 않고(`/^[+-]?\d+$/`), 경로 파서가 remote 이름으로 받는 ASCII 이름이어야 한다. 대소문자만 바꾸기는 막는다. 옛 이름이 숫자로만 되어 있으면 이유를 보이고 막는다. 영문 한 글자 옛 이름은 허용한다(실측 14). main이 최종 검사하고 화면은 같은 함수를 쓴다.
- **FR-5 참조 갱신 (S-5)**: 기본 conf를 쓰는 작업의 `source`·`destination`·`backupDir`와 북마크에서 옛 이름과 대소문자까지 같은 참조만 새 이름으로 바꾼다. 경로의 나머지(`:/abs`·`:rel`)는 그대로 둔다. copy 작업의 `backupDir`도 바꾼다. 대소문자만 다른 참조와 `configPathOverride` 작업은 개수만 알린다.
- **FR-6 순서 (S-6)**: 잠금 → 재감지 → `binaryPath`·`configPath` 고정 → 미리 검사 → rclone 이름 변경 → 재조회 → DB 갱신 → 비교 결과 무효화 → 기능 캐시 비우기 → 재감지 → 잠금 해제. 새 이름을 보낸 세션 뒤에는 결과와 관계없이 모든 작업의 비교 결과를 무효화한다. 끊긴 작업과 alias 등을 거쳐 연결된 작업은 값과 rev가 그대로라 rev만으로는 무효가 되지 않고, 거쳐서 연결된 작업은 앱이 알 수 없다. `configPath`가 `null`이면 `CONFIG_REQUIRED`로 멈춘다. 되돌리기와 재조회도 고정한 경로를 쓴다. 재감지는 진행 중인 감지가 끝나기를 기다린 뒤 다시 감지하는 새 메서드를 쓴다. 미리 검사는 바꿀 작업·북마크의 새 값을 만들어 저장 검사까지 해 보고, 하나라도 실패하면 이름 변경 세션을 띄우지 않는다. DB 갱신은 작업과 북마크를 트랜잭션 하나로 쓰고, 캐시와 `onChange`는 커밋 뒤 한 번만 반영한다.
- **FR-7 복구 (S-7)**: DB 커밋이 실패하면 같은 세션으로 새 이름을 옛 이름으로 되돌리고 재조회로 확인한다. 되돌리지 못하면 "rclone에는 새 이름, 앱에는 옛 이름이 남았다"는 사실과 할 일(작업·북마크를 새 이름으로 고치기)을 알린다. 커밋 뒤 `onChange`에서 난 예외는 기록만 하고 되돌리기를 부르지 않는다. 정상 종료는 진행 중인 이름 변경이 끝나기를 시간 제한 안에서 기다린다. 제한을 넘기면 rclone을 강제 종료하지 않고 앱만 끝낸다(D-06). 세션은 detached로 띄워 앱이 끝나도 rclone이 함께 종료되지 않는다(FR-16).
- **FR-8 잠금 (S-8)**: 앱에서 비교·실행·탐색·인증이 하나라도 진행 중이거나 공유 보유가 있으면(다른 remote 포함) 기다리지 않고 `BUSY`로 막는다. 이름 변경 중에는 새 비교·실행·탐색·인증이 `BUSY`가 된다. 지금 잠금 밖에 있는 파일 내용 비교·features·OS 예약 사전 경로 확인·북마크 추가/수정은 공유 보유로 묶는다: 서로와 비교·실행은 막지 않고 이름 변경과만 겹치지 않는다. 수동 실행은 remote 확인보다 잠금을 먼저 봐서 `REMOTE_NOT_FOUND`가 아니라 `BUSY`를 낸다. 자동 실행은 기존 재시도 규칙을 따른다.
- **FR-9 확인 (S-9)**: 화면이 보여 준 작업 id·북마크 id 목록을 함께 받아 지금 바꿀 목록과 다르면 `CONFIRM_REQUIRED`를 낸다. 문구는 이름 변경용으로 지정한다. DB 갱신 직전에도 같은 비교를 하고, 다르면 FR-7로 처리한다.
- **FR-10 다른 remote 안내 (S-10, D-02)**: remote 종류가 alias·crypt·chunker·compress·hasher·cache·combine·union인 remote가 있으면 이름을 나열하고 "이 이름을 쓰고 있다면 직접 고쳐야 합니다"라고 알린다. 실제 참조 여부는 확인하지 않는다. 종류를 읽지 못한 다른 remote가 있으면(`wrappingUnknown`) 그 사실도 알린다. 두 안내 모두 그 remote가 새 이름을 이미 가리키고 있었다면 이번 변경으로 이 저장소에 연결되고, 그 remote를 쓰는 작업도 예약을 포함해 실행될 수 있다고 알린다.
- **FR-11 지원 환경 (S-11, D-04 조건 6)**: Windows에서 rclone 정식 버전(`^v\d+\.\d+\.\d+$`) 1.65.0~1.75.1일 때만 켠다. 암호화 때문에 끌 조합은 없다. 지원 여부와 이유는 감지 결과(`itfRcloneEnvironment`)에 넣어 버튼을 미리 끄고 이유를 보인다. main도 잠금 직후 재감지한 결과로 다시 확인해 거부한다.
- **FR-12 화면**: 설정의 remote 목록에 `이름 변경`을 둔다. 창에는 새 이름 입력, 바뀔 작업·북마크 목록, 대소문자만 다른 참조 수, 다른 conf 작업 수, 다른 remote 안내(FR-10), 새 이름을 이미 가리키는 끊긴 참조와 동의 체크(FR-15)를 보인다. 다른 conf 작업 수 옆에는 "따로 지정한 conf가 기본 conf와 같은 파일이면 그 작업은 바뀌지 않아 끊길 수 있습니다"를 함께 적는다. 미리 보기를 읽지 못하면 창 안에서 `목록 다시 불러오기`로 다시 시도할 수 있고 입력한 새 이름은 유지한다. 끝나면 remote 목록과 북마크를 다시 불러온다. `RemoteConfigEditor`의 "이름은 바꿀 수 없습니다" 안내와 한 글자 이름의 "삭제만 할 수 있습니다" 안내를 새 기능에 맞게 고친다. `src/shared/remote-name.ts:28`의 경고도 앱에서 바꿀 수 있다는 내용으로 고친다.
- **FR-13 출력 비공개 (S-12)**: 로그·IPC에는 단계 이름과 판정만 남기고 rclone 출력 원문은 남기지 않는다. 예외로 FR-16의 복구 안내 문구에만 conf 폴더와 파일 이름을 보인다. 이 경로는 로그에는 남기지 않는다. probe는 명시할 때만 도는 묶음이며(완료) 단계별 통과 여부 JSON만 저장한다.
- **FR-14 규칙·문서**: `AGENTS.md` 안전 규칙 1을 §6.1로 고치고, §3.6 문서를 갱신한다.
- **FR-15 끊긴 참조 동의 (S-14, D-05)**: 새 이름을 이미 가리키는 작업(`source`·`destination`·`backupDir`)·북마크가 있으면 막지 않는다. 확인 창에 그 이름들과 "이름을 바꾸면 이 작업들이 이 remote에 연결되고, 예약이 켜져 있으면 자동으로 실행될 수 있습니다"를 보이고, 별도 체크가 있어야 버튼이 켜진다. 새 이름 입력이 바뀌면 체크를 푼다. main은 확인한 목록을 지금 목록과 대조하고, 다르면 `CONFIRM_REQUIRED`를 낸다. DB 갱신 직전에도 대조하고, 다르면 FR-7로 처리한다. 대상은 기본 conf를 쓰는 작업, `configPathOverride`가 기본 conf와 같은 경로인 작업(문자열 정규화 비교, 파일은 열지 않음), 북마크이고 이름은 대소문자까지 같은 것만 본다. 이 작업들의 경로 값·`configPathOverride`·예약은 바꾸지 않는다(D-03 유지). 새 이름을 보낸 세션 뒤에는 결과(성공, 되돌리기 실패, 판정 불가, `closed=false`)와 관계없이 잠금을 풀기 전에 모든 작업의 비교 결과를 무효화한다(FR-6).
- **FR-16 종료 방식과 conf 유실 안내 (S-15, D-06)**: 새 이름을 보내기 전에 중단하면 입력을 닫고 짧게(초안 2초) 기다린 뒤 강제 종료할 수 있다. 새 이름을 보낸 뒤에는 어떤 경우에도(문구 불일치·시간 초과·앱 종료·되돌리기 세션 포함) 앱이 강제 종료하지 않는다. 입력을 닫고 스스로 끝나기를 기다리며(초안 30초), 끝나지 않으면 `closed=false`로 돌려준다. 이때 배타 잠금은 프로세스가 실제로 끝날 때까지 풀지 않는다. 세션은 detached로 띄워 앱이 먼저 끝나도 rclone이 함께 종료되지 않게 한다. 둘 다 없음·재조회 실패이면 conf 폴더의 `<설정 파일 이름>.old<난수>`가 그 세션 직전의 전체 내용임을 알리고 복구 방법을 안내한다. conf가 없어지면 화면에서도 경로가 사라지므로 이 안내 문구에만 시작할 때 고정한 conf 폴더와 파일 이름을 보이고, 로그에는 남기지 않는다: ① 복구를 확인하기 전에는 앱에서 remote를 새로 추가하지 않고 `.old` 파일도 지우지 않는다. ② 이름이 `.old`+숫자이고 비어 있지 않은 파일을 찾는다. rclone은 원래 conf의 이름만 바꾸므로 수정 시각은 예전일 수 있다. ③ 여러 개면 안의 remote 이름으로 확인한다. 암호화한 conf면 이름이 보이지 않으므로 `.old` 파일은 그대로 두고 하나씩 복사해 확인하라고 안내한다. ④ 원래 이름으로 복사한 뒤 다시 감지한다. ⑤ 비밀 값이 든 임시 사본은 복구를 확인한 뒤 지운다. 되돌리기 세션 뒤에 없어졌으면 `.old`에는 새 이름이 들어 있고 작업·북마크는 옛 이름을 가리킨다는 사실을 따로 알린다. 옛 이름이 앱의 이름 변경 규칙(FR-4)에 맞지 않으면(공백·한글·한 글자 등) 옛 이름으로 되돌리라는 안내는 빼고 작업·북마크를 새 이름으로 고치라고만 안내한다. 앱은 conf나 `.old` 파일을 읽거나 복사하지 않는다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 안전 규칙**: `shell: false`를 지키고, `config/get`·`config dump`·`config show`를 쓰지 않으며, rclone.conf를 앱이 직접 읽거나 쓰지 않는다. 안전 규칙 2~6은 바꾸지 않는다. 전송 경로(`run-service.ts`의 `spawnTransfer`)는 바꾸지 않는다.
- **NFR-2 보낼 수 있는 입력**: 세션 모듈이 stdin에 쓰는 값은 `r`, 옛 이름, 새 이름, `q` 네 가지뿐이고 각각 한 번만 보낸다. 임의 문자열을 보내는 공개 함수를 두지 않는다.
- **NFR-3 프로세스**: 성공했거나 새 이름을 보내기 전에 중단했으면 rclone 프로세스가 남지 않는다. 새 이름을 보낸 뒤 입력을 닫아도 끝나지 않는 프로세스는 강제 종료하지 않고 남겨 두며 알린다(D-06).
- **NFR-4 테스트 데이터**: 실제 사용자 rclone.conf는 절대 쓰지 않는다. 임시 폴더의 임시 conf와 가짜 값만 쓴다. fixture·로그에 비밀 값·출력 원문·실제 경로를 남기지 않는다.
- **NFR-5 의존성**: 새 의존성 0. DB 스키마 변경 0(이미 v4이며 그대로 둔다).
- **NFR-6 환경**: 모든 pnpm 명령은 Windows PowerShell에서만 실행한다. WSL에서 부르면 의존성이 Linux용으로 자동 재설치된다.

## 6. 인터페이스 · 데이터 스키마
### 6.1 `AGENTS.md` 안전 규칙 1 추가 문구 (`AGENTS.md:14`에 반영됨)
조건 (1)에는 새 이름을 보낸 뒤 강제 종료하지 않는다는 D-06이 들어 있다. 아래 인용문은 `AGENTS.md:14`와 글자까지 같다.
> 예외: remote 이름 변경에 한해 이름 변경 전용 세션 모듈 한 곳에서만 대화형 `rclone config`를 stdin으로 조작한다(인자는 `config --ask-password=false [--config <경로>]`뿐이고 `ALLOWED_COMMANDS`에 `config`를 넣지 않는다). 조건: (1) 예상한 질문이 출력된 것을 확인한 뒤 한 줄씩 보내고 예상과 다르면 더 보내지 않고 입력을 닫는다. 새 이름을 보낸 뒤에는 앱이 rclone을 강제 종료하지 않고 스스로 끝나기를 기다린다(저장 중 강제 종료는 rclone.conf를 잃을 수 있음) (2) 보내는 입력은 메뉴 `r`, 옛 이름, 새 이름, 종료 `q`뿐이다 (3) 시작 전에 새 이름이 쓰이지 않는지 확인하고, 숫자로만 된 이름은 옛 이름·새 이름 모두 막는다 (4) 끝나면 remote 목록을 다시 읽어 옛 이름이 없고 새 이름이 있을 때만 작업·북마크를 바꾼다(DB 갱신에 실패하면 같은 방식으로 이름을 되돌린다) (5) 출력 원문은 로그·IPC·fixture에 남기지 않고 시간 제한을 둔다 (6) 실측을 통과하지 못한 rclone 버전·환경에서는 이 기능을 끈다. 실측 probe(`rclone-probes.mjs`의 이름 변경 묶음)는 임시 conf와 가짜 값으로만 같은 명령을 쓴다.

### 6.2 rclone 인자 (확정)
- `config --ask-password=false --config <경로>`. `configPath`가 `null`이면 `CONFIG_REQUIRED`로 멈추므로 앱은 언제나 `--config`를 넣는다.
- §9.1 실측의 인자 순서는 `config --config t.conf --ask-password=false`였다. 앱이 쓸 순서는 T-01에서 통과했다.

### 6.3 대화 단계 (문구는 1.65.0·1.70.3·1.75.1 실측)
| 단계 | 확인할 출력 | 보내는 입력 |
| :--- | :--- | :--- |
| 1 메뉴 | `r) Rename remote`와 `q) Quit config` 줄 | `r` |
| 2 선택 | `Select remote.`과 번호 목록에서 이름이 옛 이름과 정확히 같은 줄(` 1 > old-a` 형태) | 옛 이름 |
| 3 새 이름 | `Enter new name for "<옛 이름>" remote.`(따옴표 안이 옛 이름과 정확히 같음)과 `Enter name for new remote.` | 새 이름 |
| 4 메뉴 복귀 | 다시 나온 `r) Rename remote`와 `q) Quit config` 줄 | `q` |
| 5 종료 | 프로세스 종료 | 없음 |

- 옛 이름을 보낸 뒤 `No choices with this number.`, `This value must match an existing value.`가 나오거나 단계 3의 이름이 다르면 새 이름을 보내지 않고 중단한다.
- 새 이름을 보낸 뒤 `already exists`, `Can't use`, `Enter name for new remote.`가 나오면 아무것도 더 보내지 않고 입력을 닫는다. 강제 종료하지 않는다(FR-16).
- 판정은 직전 입력 위치 뒤에서 개행으로 끝난 줄만 본다. 1.75.1은 입력 프롬프트 글자 없이 개행으로 끝난다. 1.65.0·1.70.3은 개행 없는 `e/n/d/r/c/s/q> `, `remote> `, `name> `가 붙고 다음 출력이 같은 줄에 이어지므로, 줄 앞의 이 프롬프트를 떼고 비교한다.

### 6.4 모듈·함수 (초안, 이름은 구현에서 바꿀 수 있음)
- `src/main/rclone/config-rename-session.ts`: `renameRemoteViaConfig({ binaryPath, configPath, from, to, spawn?, timeoutMs? }): Promise<{ stage, outcome, closed }>`. `closed`는 프로세스 종료를 확인했는지다. `outcome`은 `completed`·`unexpectedPrompt`·`timedOut`·`exitedEarly`·`spawnFailed` 같은 판정 이름이고 출력 원문은 담지 않는다. 이름이 바뀌었는지는 말하지 않는다(FR-3이 판정). 새 이름을 보낸 뒤에는 `killProcessTree`도 `child.kill()`도 부르지 않는다. `detached: true`로 띄운다(FR-16).
- `src/main/services/remote-rename-service.ts`: 미리 보기·이름 변경·되돌리기·종료 대기를 맡는 전용 서비스. `remote-config-service.ts`와 분리한다.
- `src/main/rclone/command-builder.ts`: `buildConfigRenameArgs(configPath)`와 정확히 일치할 때만 통과하는 `assertConfigRenameArgs(args)`.
- `src/shared/remote-name.ts`: `validateRenameRemoteName(from, to, existing): string | null`.
- `src/shared/path-utils.ts`: `replaceRemoteName(raw, from, to): string | null`. remote 이름이 `from`과 정확히 같을 때만 이름 부분을 바꾸고 아니면 `null`.
- 저장소: 작업 저장소와 북마크 저장소에 "새 값 만들기·검사"(쓰기 없음)와 "바깥 트랜잭션 안에서 쓰기", "커밋 뒤 캐시·`onChange` 반영"을 나눈 API를 더한다. 작업은 `rev + 1`·`updatedAt`만 함께 바꾸고 예약 필드(`nextRunAt` 등)와 제외 패턴 연결은 그대로 둔다.
- `src/main/services/activity-lock.ts`: 활동·탐색이 모두 비었을 때만 잡히는 배타 잠금. 잡힌 동안 `acquire`·`beginBrowse`(이름이 없는 탐색 포함)·`assertNoBrowse`·공유 보유가 `BUSY`를 낸다. 공유 보유는 여러 개가 함께 잡힐 수 있고, 하나라도 있으면 배타 잠금이 `BUSY`가 된다. 큐에서 기다리지 않도록 `remoteOps.run` 대신 바로 판정한다.
- `src/main/rclone/detect.ts`: 진행 중인 감지를 기다린 뒤 다시 감지하는 메서드(초안 `redetect()`). `detect(true)`는 진행 중인 결과를 그대로 돌려주므로 쓰지 않는다.
- `src/main/services/remote-service.ts`: 기능 캐시를 비우는 메서드.
- 이름 변경을 지원하는 버전 범위는 `VERIFIED_RCLONE_VERSION`과 다른 상수로 둔다. 이름 변경 probe 없이 상한만 오르는 것을 막기 위함이다.

### 6.5 IPC (초안)
- `itfRcloneEnvironment`에 이름 변경 지원 여부와 이유를 더한다(초안 `remoteRename: { supported, reason }`).
- `remoteConfig:renamePreview` `{ name }` → `{ jobs, bookmarks, caseMismatchCount, otherConfigJobs, wrappingRemotes, wrappingUnknown, danglingRefs }`. `wrappingUnknown`은 종류를 읽지 못한 다른 remote가 있는지이며, true면 `wrappingRemotes`가 비어도 "없음"이 아니다. `jobs`·`bookmarks`는 실제로 바꿀 것만(대소문자 일치, `backupDir` 포함) 담는다. 삭제용 `usage`의 의미는 바꾸지 않는다.
- 충돌 조회(D-05): `danglingRefs`는 지금 remote 목록에 없는 이름을 가리키는 모든 작업(기본 conf 또는 그와 같은 경로를 쓰는 것, FR-15)·북마크를 이름별로 묶은 `[{ remoteName, jobs, bookmarks }]`다. 화면이 입력한 새 이름과 정확히 같은 항목만 골라 보여 준다. 새 이름을 칠 때마다 IPC를 부르지 않는다.
- `remoteConfig:rename` `{ name, newName, confirmedJobIds, confirmedBookmarkIds, confirmedDanglingJobIds, confirmedDanglingBookmarkIds }`(zod `.strict()`) → `{ name, updatedJobs, updatedBookmarks }`. 끊긴 참조가 없으면 뒤의 두 목록은 빈 배열이고, main은 언제나 대조한다.
- 새 오류 코드는 만들지 않고 문구만 지정한다: `BUSY`, `CONFIG_REQUIRED`, `CONFIRM_REQUIRED`, `REMOTE_NOT_FOUND`, `REMOTE_NAME_INVALID`, `RCLONE_VERSION_UNSUPPORTED`, `RCLONE_FAILED`(이름 그대로·판정 불가·conf 유실 의심 문구 구분), `STORE_ERROR`(DB 실패, 되돌림 성공·실패 문구 구분).

### 6.6 probe 결과
- `node scripts/probes/rclone-probes.mjs <rclone> --only=config-rename`(완료: `config-rename-1.65.0.json`·`config-rename-1.70.3.json`·`config-rename-1.75.1.json`). `tests/fixtures/rclone/`에 rclone 버전별 JSON 하나로 단계별 통과 여부만 저장한다. `f_Save`(출력 원문 저장)를 쓰지 않는다.

## 7. 예외 · 엣지 케이스
- **이미 있는 새 이름**: 시작 전 검사에서 막는다. 검사 뒤에 앱 밖에서 생긴 경우 rclone이 다시 묻고, 앱은 더 보내지 않고 입력을 닫는다(EOF면 exit 1, conf 그대로). 다시 묻는 상태에서 보낸 글자는 새 이름이 될 수 있다(실측 4).
- **숫자 이름**: 옛 이름 `2`가 번호 2번인 다른 remote를 고른 실측이 있다(실측 5). 옛 이름·새 이름 모두 막고, 단계 3의 이름 확인으로 한 번 더 막는다.
- **이름은 바뀌었는데 프로세스가 비정상 종료**: 재조회로 판정해 DB 갱신을 계속한다(실측 6).
- **시간 초과**: 새 이름을 보내기 전이면 입력을 닫고 짧게 기다린 뒤 강제 종료할 수 있다. 보낸 뒤면 입력만 닫고 기다린다. 끝났으면 재조회로 판정하고, 끝나지 않으면 판정 불가다(FR-3·FR-16).
- **conf가 없어짐**: 재조회에서 두 이름이 모두 없다. DB를 바꾸지 않고 되돌리지 않으며 `.old` 복구 방법을 안내한다(FR-16). 되돌리기 세션 뒤라면 `.old`에는 새 이름, 작업·북마크에는 옛 이름이 있음을 따로 알린다.
- **새 이름을 이미 가리키는 끊긴 참조**: 보여 주고 따로 동의를 받는다(FR-15). 강제 종료 뒤 앱에만 옛 이름이 남았을 때 새 이름을 옛 이름으로 되돌리는 복구도 이 동의를 거쳐 할 수 있다.
- **암호화된 conf**: 암호가 없거나 틀리면 remote 목록 조회가 실패하므로 시작하지 않는다. `RCLONE_CONFIG_PASS`나 `RCLONE_PASSWORD_COMMAND`가 있으면 진행하고 conf는 암호화된 채 남는다(실측 16).
- **영문 한 글자 옛 이름**: 새 이름으로는 바꿀 수 있지만(실측 14) Windows의 rclone은 한 글자 새 이름을 거부한다(실측 4·13). 한 글자 이름으로는 되돌릴 수 없으므로, DB 갱신이 실패하면 되돌리기를 시도하지 않고 되돌리기 실패 안내를 보인다.
- **되돌릴 옛 이름이 새 이름 규칙에 맞지 않음**(공백·한글 등): 되돌리기에는 새 이름 규칙을 적용하지 않는다. 원래 있던 이름이므로 제어문자·숫자만인 이름만 막는다.
- **이름 변경 중 작업·북마크가 바뀜**: DB 갱신 직전에 바꿀 목록을 다시 만들어 확인한 목록과 다르면 갱신하지 않고 이름을 되돌린다. 목록이 같으면 그 시점의 최신 값으로 새 값을 만든다.
- **다른 참조가 저장 검사를 통과하지 못함**: 예를 들어 이름이 길어져 경로 길이를 넘으면 rclone을 건드리기 전에 그 작업 이름을 알리고 중단한다.
- **읽지 못한 작업·북마크 행**: 목록에 없어 바꾸지 못한다. 바꾸지 않은 채 남는다.
- **`configPathOverride`가 기본 conf와 같은 경로인 작업**: 옛 이름을 가리키면 바꾸지 않으므로 끊길 수 있다. 확인 창에 적는다. 새 이름을 가리키면 이름 변경으로 연결되므로 동의 목록에 넣는다(FR-15).
- **저장하지 않은 기존 작업 편집본**: 이름 변경 뒤 저장하면 옛 이름을 되쓸 수 있다(R-9).
- **`:/abs`와 `:rel`**: 서로 바꾸지 않는다.
- **열린 비교 결과**: rev가 올라 기존 규칙대로 다시 비교해야 한다. 저장 전인 새 작업·복제 초안은 옛 이름이 남고, 비교·실행할 때 `REMOTE_NOT_FOUND`로 드러난다.
- **이력·로그의 옛 이름**: 과거 기록이라 바꾸지 않는다.
- **강제 종료·로그오프**: rclone 변경과 DB 커밋 사이에 끊기면 앱에는 옛 이름이 남는다. 기존 `REMOTE_NOT_FOUND` 안내로 드러난다(R-3).

## 8. 수용 기준 (AC-n)
- **AC-1 (FR-1·5·6)**: 임시 conf의 remote를 바꾸면 옛 이름이 없고 새 이름이 있으며, 비밀 값을 포함한 나머지 설정이 그대로다. 그 remote를 쓰는 작업의 `source`·`destination`·`backupDir`(sync·copy)와 북마크가 새 이름을 가리키고 `:/abs`·`:rel`이 유지된다.
- **AC-2 (FR-4)**: 숫자로만 된 옛 이름·새 이름, 한글 새 이름, 대소문자만 다른 새 이름, 이미 있는 이름은 이름 변경 세션을 띄우지 않고(재감지·목록 조회는 함) 이유와 함께 거부된다. `validateNewRemoteName`의 기존 테스트는 바뀌지 않는다.
- **AC-3 (FR-2)**: 가짜 프로세스에서 단계마다 기대와 다른 문구를 주면 그 뒤 stdin 쓰기가 0건이고 입력이 닫힌다. 새 이름을 보내기 전이면 프로세스가 끝난다. 실제 rclone에서 새 이름이 이미 있어 다시 묻는 경우에도 추가 입력이 0건이고 conf가 그대로다.
- **AC-4 (FR-2)**: `Enter new name for "<이름>" remote.`의 이름이 옛 이름과 다르거나 `No choices with this number.`가 나오면 새 이름을 보내지 않고 중단한다.
- **AC-5 (FR-2)**: 출력이 여러 조각으로 나뉘거나 개행 없는 프롬프트가 뒤에 붙거나 다음 출력 앞에 이어져도(1.65.0·1.70.3 형식) 단계가 진행된다. 개행이 오지 않은 줄로는 판정하지 않는다. 앞 단계의 메뉴 문구를 다음 단계 확인으로 잘못 쓰지 않는다.
- **AC-6 (FR-3)**: 새 이름을 보낸 뒤 비정상 종료하거나 시간이 초과돼도 재조회 결과로 판정한다. 바뀌었으면 DB를 갱신하고, 그대로면 DB 변경 0건으로 실패한다. 둘 다 있거나 둘 다 없거나 재조회가 실패하거나 프로세스가 끝나지 않으면(`closed=false`) DB 변경 0건, 되돌리기 0건이고 안내가 나온다.
- **AC-7 (FR-6)**: 작업 하나라도 새 값이 저장 검사를 통과하지 못하면 이름 변경 세션 실행 0건으로 중단한다. DB 갱신 중 하나라도 실패하면 작업·북마크가 모두 그대로다. 성공하면 `onChange`가 한 번 불리고, 여기서 난 예외는 되돌리기를 부르지 않는다. 새 이름을 보낸 세션 뒤에는 결과와 관계없이 모든 작업의 비교 결과가 무효다.
- **AC-8 (FR-7)**: DB 갱신이 실패하면 옛 이름으로 되돌아가고 그 사실을 알린다. 되돌리기도 실패하면 남은 상태와 할 일이 문구에 있다.
- **AC-9 (FR-9)**: 확인한 작업·북마크 목록이 지금과 다르면 `CONFIRM_REQUIRED`이고 이름 변경 세션 실행 0건이다. rclone 변경 뒤에 목록이 달라지면 되돌린다.
- **AC-10 (FR-8)**: 비교·실행·탐색·인증·파일 내용 비교·features·OS 예약 사전 경로 확인·북마크 추가/수정 중이면(다른 remote 포함) 바로 `BUSY`다. 이름 변경 중 시작한 위 활동은 `BUSY`이고(수동 실행도 `REMOTE_NOT_FOUND`가 아님), 끝나면(실패 포함) 잠금이 풀린다. `closed=false`면 프로세스가 끝날 때 풀린다. 앱이 떠 있을 때의 `--run-job`도 같은 잠금을 거친다.
- **AC-11 (FR-11)**: 암호화 conf에서 암호가 없으면 시작하지 않고 conf가 그대로다. `RCLONE_CONFIG_PASS`나 `RCLONE_PASSWORD_COMMAND`가 있으면 이름이 바뀌고 암호화가 유지된다.
- **AC-12 (FR-11)**: 1.65.0보다 낮거나 1.75.1보다 높은 버전, 베타 등 정식이 아닌 버전, Windows가 아닌 환경에서는 버튼이 꺼지고 이유가 보이며, IPC를 직접 불러도 거부된다.
- **AC-13 (FR-5)**: OS 예약·앱 예약의 시각·종류·켜짐 상태와 제외 패턴 연결이 이름 변경 뒤에도 그대로다.
- **AC-14 (FR-5·10·12)**: 확인 창에 바뀔 작업·북마크, 대소문자만 다른 참조 수, 다른 conf 작업 수, alias·crypt 등 다른 remote 이름이 나온다. 종류를 읽지 못한 remote가 있으면 `wrappingUnknown`이 true이고 그 안내가 나온다. 두 안내에는 새 이름을 이미 가리키던 remote가 이 저장소에 연결되고 그 remote를 쓰는 작업(예약 포함)도 실행될 수 있다는 내용이 있다. alias의 `remote = old-a:dir`은 바뀌지 않는다.
- **AC-15 (FR-13)**: 로그·IPC 응답·fixture에 비밀 값과 rclone 출력 원문이 0건이다(표식이 든 가짜 비밀 값과 가짜 출력으로 확인). conf 폴더와 파일 이름은 복구 안내 문구(AC-23)에만 있고 로그에는 0건이다.
- **AC-16 (FR-1)**: `tests/unit/command-builder.test.ts`의 `["config"]`·`["config", "show"]`·`["config", "dump"]` 거부와 허용 목록 스냅숏이 그대로 통과한다. 전용 검사는 인자가 하나라도 더 있거나 순서가 다르면 거부한다.
- **AC-17 (FR-12)**: E2E에서 임시 `RCLONE_CONFIG`의 remote 이름을 바꾸면 목록·작업·북마크에 새 이름이 보인다. 콘솔 오류 0건.
- **AC-18 (FR-1·2·11)**: 1.65.0과 1.75.1에서 이름 변경 통합 시험이 통과하고, 1.65.0·1.70.3·1.75.1의 probe 결과 JSON이 있다.
- **AC-19 (NFR-3·FR-7)**: 정상 종료 뒤와, 새 이름을 보내기 전의 중단·시간 초과 뒤 rclone 프로세스가 남지 않는다. 이름 변경 중 정상 종료를 요청하면 끝난 뒤(시간 제한 안) 종료한다.
- **AC-20 (FR-14·NFR)**: `pnpm run check`, `pnpm run format:check`, `pnpm run test:int`, `pnpm run test:e2e`, `pnpm run build:win`이 통과한다. `AGENTS.md`에 §6.1 문구가 있고 §3.6 문서가 갱신됐다. 의존성과 DB 스키마 변경 0.
- **AC-21 (FR-15)**: 새 이름을 가리키는 끊긴 작업·북마크가 있으면 확인 창에 이름이 나오고 체크하기 전에는 바꿀 수 없다. 새 이름을 바꾸면 체크가 풀린다. main에 보낸 목록이 지금과 다르거나 비어 있으면 `CONFIRM_REQUIRED`이고 이름 변경 세션 실행 0건이다. 동의하면 바뀌고, 끊겨 있던 작업의 값과 예약은 그대로이며 모든 작업의 비교 결과는 무효다. `configPathOverride`가 기본 conf와 같은 경로이고 새 이름을 가리키는 작업도 목록에 나오고 대조되며, 그 경로는 바뀌지 않는다. 다른 경로면 목록에 없다.
- **AC-22 (FR-16)**: 가짜 프로세스에서 새 이름을 보낸 뒤 문구 불일치·시간 초과·앱 종료가 와도 강제 종료 호출(`killProcessTree`·`child.kill`)이 0건이고 stdin만 닫힌다. 끝내 끝나지 않으면 `closed=false`다. 새 이름을 보내기 전 중단에서는 입력을 닫고 기다린 뒤에만 강제 종료한다. 되돌리기 세션도 같다. 세션은 `detached: true`로 띄운다.
- **AC-23 (FR-3·16)**: 재조회에서 두 이름이 모두 없거나 재조회가 실패하면 DB 변경 0건, 되돌리기 0건이고, 안내에 시작할 때 고정한 conf 폴더와 파일 이름(이 안내에만 보이고 로그에는 없음), 이름이 `.old`+숫자이고 비어 있지 않은 파일, 수정 시각이 예전일 수 있다는 점, 여러 개일 때 remote 이름으로 확인하는 방법(암호화한 conf면 원본을 두고 하나씩 복사해 확인), 복구 순서, 복구 확인 전 삭제·remote 추가 금지, 임시 사본 주의가 있다. 수정 시각이 방금이라는 조건은 없다. 되돌리기 세션 뒤면 `.old`에는 새 이름, 작업에는 옛 이름이 있다는 안내가 더 있다. 옛 이름이 공백·한글처럼 앱의 이름 변경 규칙에 맞지 않으면 되돌리기 안내는 없고 새 이름으로 고치라는 안내만 있다. 앱이 conf나 `.old` 파일을 열거나 복사하는 호출은 0건이다.
- **AC-24 (FR-6)**: `configPath`가 `null`이면 `CONFIG_REQUIRED`이고 이름 변경 세션 실행 0건이다. 도중에 설정의 conf 경로가 바뀌어도 재조회·되돌리기는 시작할 때의 경로를 쓴다. 진행 중이던 감지가 있어도 끝난 뒤의 감지 결과에 새 이름이 있고, 기능 캐시가 비워진다.

## 9. 가정과 리스크
### 9.1 실측 (2026-12-28, 임시 conf·가짜 값)
**1차(실측 1~10, fixture 없음)** 환경: WSL 셸에서 실행한 **Windows용 rclone.exe**, conf는 WSL 임시 폴더(UNC 경로). 1.65.0은 공식 배포본(`rclone-v1.65.0-windows-amd64.zip`, SHA256SUMS 확인). intent에 "WSL, rclone v1.75.1"로 적힌 최초 실측도 같은 환경이다. 인자는 `config --config t.conf --ask-password=false`. 비밀 값 출력은 모든 경우 0건이다.
| # | 시험 | 버전 | 결과 |
| :--- | :--- | :--- | :--- |
| 1 | 출력을 본 뒤 한 줄씩 `r` → `old-a` → `new-a` → `q` | 1.75.1·1.65.0 | exit 0, 이름 변경됨. stderr 비어 있음(프롬프트는 stdout) |
| 2 | 프롬프트 모양 | 1.75.1·1.65.0 | §6.3. 1.75.1은 개행으로 끝나고 1.65.0은 개행 없는 프롬프트가 붙음 |
| 3 | 네 줄을 한꺼번에 보내기 | 1.75.1 / 1.65.0 | 1.75.1은 됨. 1.65.0은 `Failed to read line: EOF` exit 1, conf 그대로 |
| 4 | 이미 있는 이름 | 1.75.1 | `Remote "wrap" already exists.` 뒤 다시 물음. `q`는 `Can't use "q" as it can be confused with a drive letter.`로 거부하고 다시 물음(EOF면 exit 1, conf 그대로). `qq`는 그대로 새 이름이 됨(conf가 `[wrap]` `[qq]`) |
| 5 | 숫자 이름 | 1.75.1 | remote가 `2`·`aa`·`bb`일 때 옛 이름 `2`를 넣으면 번호 2번인 `aa`의 이름이 바뀜(결과 `[2]` `[bb]` `[zz]`). remote가 `5`·`aa`일 때 `5`는 거부(exit 1, conf 그대로) |
| 6 | 이름 변경 직후 EOF | 1.75.1 | exit 1이지만 이름은 이미 바뀜 |
| 7 | 없는 옛 이름 | 1.75.1 | `This value must match an existing value.` 반복, conf 그대로 |
| 8 | 대소문자만 바꾸기, 잘못된 글자 | 1.75.1 | `old-a` → `OLD-A` 성공. `a:b`는 `Can't use "a:b" as config name contains invalid characters …` 뒤 다시 물음 |
| 9 | 암호화된 conf | 1.75.1 | `RCLONE_CONFIG_PASS` 없으면 메뉴 전에 exit 1, stdout 0바이트(`unable to decrypt configuration and not allowed to ask for password`). 있으면 이름 변경 성공 |
| 10 | 옛 이름을 가리키는 alias | 1.75.1·1.65.0 | `remote = old-a:dir`은 갱신되지 않음 |

**2차(실측 11~17, T-01)** 환경: Windows Node로 직접 띄움, 로컬 디스크의 임시 conf, 인자는 앱이 쓸 순서. 1.65.0·1.70.3·1.75.1의 판정이 모두 같다. 원자료: `docs/knowhow/rclone-notes.md` #66, `tests/fixtures/rclone/config-rename-*.json`. 비밀 값 출력 0건.
| # | 시험 | 결과 |
| :--- | :--- | :--- |
| 11 | 정상 변경 | exit 0, 모든 값 유지, alias의 참조는 그대로 |
| 12 | 프롬프트 모양 | 1.70.3은 1.65.0 형식(개행 없는 프롬프트) |
| 13 | 이미 있는 이름, 한 글자 새 이름 | 다시 물음. 입력을 닫으면 exit 1, conf는 바이트까지 그대로 |
| 14 | 영문 한 글자 옛 이름 | 바뀜 |
| 15 | 숫자 이름 | 옛 이름 `2`는 번호 2번 remote를 고르며, 단계 3의 이름 확인으로 중단됨(확인을 끄면 다른 remote가 바뀜). 범위 밖 `5`는 `No choices with this number.`. 숫자 새 이름 `123`은 rclone이 받아들임(앱이 막음) |
| 16 | 암호화된 conf | 암호가 없거나 틀리면 메뉴 전에 exit 1, conf 그대로. `RCLONE_CONFIG_PASS`·`RCLONE_PASSWORD_COMMAND` 모두 바뀌고 암호화 유지 |
| 17 | 새 이름 전송 직후 종료 | `TerminateProcess` 버전당 120회 중 conf가 없어진 경우 1.65.0 1회·1.70.3 3회·1.75.1 1회. 그때마다 `rclone.conf.old<난수>`(변경 전)와 `rclone.conf<난수>`(변경 후)가 온전히 남음. `taskkill` 40회·stdin 닫기 20회(버전당)는 유실 0. conf가 온전해도 임시 파일(빈 파일 또는 전체 사본)이 남을 수 있음 |
| 18 | conf 수정 시각과 `.old` | 1.75.1에서 conf 수정 시각을 과거로 돌리고 새 이름 전송 직후 강제 종료: 변경 197회 중 10회, 되돌리기 197회 중 10회 유실. 20회 모두 `.old`의 수정 시각은 과거 그대로이고 저장 직전 전체와 같음 |

### 9.2 결정
**intent 결정**
- **D-01**: 필요하다고 판정해 승격 / 폐기 대안: 추가 → 참조 갱신 → 삭제(비밀 값 재입력 또는 `config/get` 필요).
- **D-02**: 옛 이름을 가리키는 다른 remote는 고치지 않고 알림 / 폐기 대안: 자동 갱신.
- **D-03**: `configPathOverride` 작업은 바꾸지 않고 개수만 알림 / 폐기 대안: 함께 변경.
- **D-04**: 안전 규칙 1에 이름 변경 한정 예외를 조건 6개와 함께 둠(사용자 확정 2026-12-28) / 폐기 대안: 네 입력을 한꺼번에 보내기, 이 intent 보류. 한꺼번에 보내기는 1.65.0에서 실패하고(실측 3), 다시 묻는 상태의 글자가 이름이 될 수 있어(실측 4) 폐기 근거가 더해졌다.
- **D-05**: 새 이름을 이미 가리키는 끊긴 작업·북마크는 막지 않고, 이름을 보여 주고 따로 동의를 받으며 main도 대조함(사용자 확정 2026-12-28). 근거: 다른 저장소에 연결되고 예약이 켜져 있으면 자동 동기화까지 돌 수 있음. `configPathOverride`가 기본 conf와 같은 경로인 작업도 포함 / 폐기 대안: 전면 차단(강제 종료 뒤 옛 이름으로 되돌리는 복구도 막힘), 동의 후 자동 실행 끄기.
- **D-06**: 새 이름을 보낸 뒤에는 앱이 rclone을 강제 종료하지 않고, 끝나지 않으면 판정 불가로 알리며, 둘 다 안 보이면 `.old` 복구를 안내함(사용자 확정 2026-12-28). `.old`는 원래 conf의 이름만 바뀐 것이라 수정 시각으로 고르지 않음. 세션은 detached로 띄움. 근거: 실측 17 / 폐기 대안: 이 intent 보류, 사전 백업 권고 추가. D-04 조건 (1)의 "즉시 중단"은 이 단계에서 "더 보내지 않고 입력을 닫음"이다.

**spec 결정**
- **S-1 전용 실행**: 근거: 허용 목록은 앞부분만 비교해 `["config"]`를 넣으면 `config show`·`dump`가 열린다 / 폐기 대안: `ALLOWED_COMMANDS`에 추가.
- **S-2 단계 확인**: 근거: 실측 2·4·5 / 폐기 대안: 줄 단위 콜백, 일괄 전송.
- **S-3 재조회 판정**: 근거: 실측 6에서 exit 1인데 이름이 바뀌었다 / 폐기 대안: 종료 코드로 판정.
- **S-4 이름 규칙**: 근거: 실측 5, 한글 이름은 경로 파서가 받지 않아 작업·북마크 저장이 실패한다(코드에서 추론) / 폐기 대안: 새 remote 추가 규칙까지 함께 바꾸기(범위 밖).
- **S-5 정확히 같은 참조만**: 근거: 존재 검사가 대소문자를 구분해, 대소문자가 다른 참조는 이미 그 remote를 쓰지 못한다 / 폐기 대안: 대소문자를 무시하고 모두 변경.
- **S-6 한 트랜잭션**: 근거: 작업마다 따로 저장하면 중간 실패 때 일부만 바뀐다 / 폐기 대안: `jobs.update`·북마크 `update` 반복 호출.
- **S-7 되돌리기, 표시 파일 없음**: 근거: 변경과 커밋 사이가 짧고 기존 `REMOTE_NOT_FOUND` 안내로 드러난다 / 폐기 대안: 진행 표시 파일을 두고 다음 시작 때 복구.
- **S-8 전체 배타**: 근거: 이름 변경은 conf 전체를 다시 쓴다 / 폐기 대안: 같은 remote만 막는 `remoteOps.run`.
- **S-9 확인 목록 대조**: 근거: 화면이 보여 준 것과 다른 작업을 바꾸지 않는다 / 폐기 대안: 개수만 확인.
- **S-10 종류만 보고 안내**: 근거: 안전 규칙 6의 `config redacted` 예외는 수정 화면에만 해당한다 / 폐기 대안: `config redacted`로 참조 확인.
- **S-11 버전 범위**: 근거: D-04 조건 (6) / 폐기 대안: 높은 버전에서 경고만 하고 허용. 상한은 probe를 다시 돌려 올린다.
- **S-12 판정만 기록**: 근거: D-04 조건 (5), 로거는 remote 이름을 가리지 않는다(`src/main/lib/logger.ts:16-18`) / 폐기 대안: 출력을 가려서 저장.
- **S-13 과거 기록 유지**: 근거: 이력은 그때의 사실이다 / 폐기 대안: 이력의 이름도 변경.
- **S-14 끊긴 참조를 이름별로 한 번에 조회**: 근거: 새 이름을 칠 때마다 IPC를 부르지 않아도 되고, 최종 판정은 main의 대조가 한다 / 폐기 대안: 새 이름을 넣을 때마다 조회.
- **S-15 끝나지 않은 프로세스가 있으면 잠금 유지**: 근거: 아직 conf를 쓸 수 있는 rclone과 다른 작업이 겹치지 않게 한다. 앱을 다시 시작하면 잠금은 사라진다 / 폐기 대안: 안내 뒤 바로 해제.

### 9.3 가정·미확인
- 확인됨(T-01): Windows Node로 직접 띄운 경우, 로컬 디스크 conf, 1.70.3, 1.65.0의 충돌·숫자 이름·암호화 conf, 영문 한 글자 옛 이름, `RCLONE_PASSWORD_COMMAND`.
- 지원 범위 확정: Windows, 정식 버전 1.65.0~1.75.1. 암호화 때문에 끌 조합은 없다. 범위 안의 다른 버전은 실측하지 않았다(R-2).
- 미확인: Electron에서 띄운 경우(Step 7의 E2E에서 확인), 암호화 conf의 강제 종료, 다른 드라이브·네트워크 폴더의 conf.
- 해결됨: `AGENTS.md:14` 조건 (1)의 "즉시 중단한다"를 D-06에 맞게 고쳤다(2026-12-28, §6.1).
- 헤드리스 `--run-job`과 앱의 동시 실행: 코드로는 단일 인스턴스 잠금이 막는다(§3.2). 실제 동작은 미확인 → Step 6에서 확인하고, 막히지 않으면 같은 보장을 더한 뒤 진행한다.
- 인증 중 요청은 지금 큐에서 기다린다(코드에서 추론) → AC-10으로 `BUSY`를 확인한다.

### 9.4 리스크
- **R-1 다른 remote 이름이 바뀜**: 숫자 이름 금지와 단계 3의 이름 확인으로 막는다(AC-2·AC-4).
- **R-2 rclone 문구 변경**: 문구가 달라지면 입력을 멈추고 재조회로 판정한다. 상한을 넘는 버전에서는 끈다. 범위 안의 실측하지 않은 버전은 이 중단에 기댄다.
- **R-3 강제 종료(잔여)**: rclone 변경과 DB 커밋 사이에 앱이 강제 종료되거나 로그오프하면 자동 복구하지 않는다. 사용자가 작업·북마크를 새 이름으로 고쳐야 한다.
- **R-4 앱 밖의 rclone(잔여)**: 앱 밖에서 동시에 rclone이 conf를 쓰는 것은 앱이 막지 못한다.
- **R-5 다른 remote의 참조(잔여)**: alias·crypt 등이 옛 이름을 가리키면 그 remote가 동작하지 않는다. 확인 창에서 알린다. 감싸는 remote가 새 이름을 이미 가리키면 동의 목록에 나오지 않고 연결된다. 앱은 conf를 읽지 않아 찾을 수 없으므로 확인 창에 알린다.
- **R-6 문서 충돌(해소)**: INT-20261228-131815는 커밋됐다. 바뀐 라인 번호는 §3에 반영했다.
- **R-7 conf 유실(잔여)**: 저장 순간의 정전이나 외부 강제 종료(로그오프 포함)는 앱이 막지 못한다. `.old` 안내로 복구한다. 비밀 값이 든 임시 사본이 conf 폴더에 남을 수 있다.
- **R-8 같은 conf를 따로 지정한 작업(잔여)**: `configPathOverride`가 기본 conf와 같은 경로인 작업이 옛 이름을 가리키면 바뀌지 않아 끊길 수 있다. 확인 창에서 알린다. 새 이름을 가리키면 동의 목록에 넣는다(FR-15). 문자열로만 비교하므로 링크 등으로 표기가 다른 같은 파일은 찾지 못한다.
- **R-9 저장하지 않은 편집본(잔여)**: 이름 변경 전에 연 기존 작업 편집본을 나중에 저장하면 옛 이름을 되쓸 수 있다. `REMOTE_NOT_FOUND`로 드러난다.
- **R-10 종료로 판정되지 않음(잔여)**: `RCLONE_PASSWORD_COMMAND`가 띄운 상주 프로세스가 출력 핸들을 물려받으면 rclone이 끝나도 종료로 판정되지 않아 앱 재시작 전까지 `BUSY`가 될 수 있다(추론, 재현 안 함).

### 9.5 인계 충실성 대조표 (11범주)
| 범주 | intent 기록 위치 | spec 반영 | plan 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `- 원 요구:` | §1 | §2 머리말 | 기록 |
| ② 문제·영향 | `## 문제` | §1·§2 | §5 | 기록 |
| ③ 제안 결과 | `## 제안 결과` | §4·§8 | §3 | 기록 |
| ④ 영향 시스템·`경로:라인` | `## 영향`·`- 참조:` | §3 | §2 | 기록 |
| ⑤ 제약·금지·불변 계약 | `## 제약`(조건 1~6) | §5·§6.1·§7 | §2 Step 1·§5 | 기록 |
| ⑥ 결정·근거·폐기 대안 | `- D-01`~`D-06` | §9.2(FR-15·FR-16) | §2 Step 3·6·7·§5 | 기록 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` | §2 | §5 | 기록 |
| ⑧ 용어·표기·기각 접근 | `- D-01`~`D-06` 폐기 대안 | §6·§9.2 | §5 | 기록 |
| ⑨ 환경·재현 | `- 환경·재현:` 4줄 | §9.1(환경 정정 포함) | §2 Step 2·§4 | 기록 |
| ⑩ 미확정·가정 | `## 제약`(미확인), 질문 `[x]` 1건 | §9.3·§10 | §2 Step 7·§5 | 기록 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:` | §1 | §2 Step 3·§6 | 기록 |

- 재현 명령 원문(intent, 시험용이며 구현 방식 아님): `printf 'r\nold-a\nnew-a\nq\n' | rclone config --config t.conf` → exit 0.
- 모의 독해: 통과 — 새 세션이 spec·plan만으로 지원 범위, 대화 단계, 종료 방식, 판정표, 동의 목록, 바꿀 파일과 검증 명령을 찾아 Step 3부터 시작할 수 있다.

## 10. 미해결 질문 (Open questions)
- 없음
