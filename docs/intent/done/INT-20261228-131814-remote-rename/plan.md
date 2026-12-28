# Plan: 앱에서 rclone remote 이름 변경
- Intent: [INT-20261228-131814](intent.md) | Tier: 3 | 작성일: 2026-12-28
- Intent updated_at: 2026-12-28T16:56:48+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **등급**: Tier 3 (Strict)
- **근거**:
  1. 안전 규칙 1을 고치고, 비밀 값이 든 rclone.conf 전체를 다시 쓰는 대화형 명령을 새로 허용한다.
  2. rclone 설정과 앱 DB를 함께 바꾸며, 중간에 실패하면 둘이 어긋날 수 있다.
  3. 변경이 rclone 실행, 저장소, 서비스·잠금, IPC, 화면, probe, 단위·통합·E2E 테스트에 걸친다.

## 2. 실행 순서 (Steps)
원 요구(_ideas 2026-11-03-01): 앱에서 remote 이름을 바꾸고 작업·북마크·예약 참조까지 한 흐름으로 갱신한다. 모든 pnpm 명령은 Windows PowerShell에서만 실행한다(WSL에서 부르면 의존성이 Linux용으로 자동 재설치된다). 통합 테스트용 rclone은 `%TEMP%\rclonegui-rename-bins\v1.65.0\…`와 `%TEMP%\rclonegui-rename-bins\v1.70.3\…`에 있다. 커밋 단위는 ① Step 1·2, ② Step 3, ③ Step 4, ④ Step 5, ⑤ Step 6, ⑥ Step 7, ⑦ Step 8이다. 모든 단계에서 실제 사용자 rclone.conf는 절대 쓰지 않고 임시 conf와 가짜 값만 쓴다.

### Step 1. `AGENTS.md` 안전 규칙 1 개정 (FR-14) — 완료 (2026-12-28)
- **결과**: `AGENTS.md:14`에 spec §6.1 문구를 넣었다. 조건 (1)에는 D-06(새 이름을 보낸 뒤에는 강제 종료하지 않음)까지 반영했다.
- **롤백**: `git checkout -- AGENTS.md`.

### Step 2. 이름 변경 실측 (T-01, FR-11·13) — 완료 (2026-12-28)
- **결과**: 1.65.0·1.70.3·1.75.1의 판정이 모두 같다(spec §9.1 실측 11~17). 지원 범위는 Windows, 1.65.0~1.75.1이고 암호화 때문에 끌 조합은 없다. 새 이름 전송 직후 강제 종료에서 conf가 없어진 경우가 있어 D-06을 정했다.
- **산출물**: `scripts/probes/rclone-probes.mjs`의 `config-rename` 묶음, `tests/fixtures/rclone/config-rename-{1.65.0,1.70.3,1.75.1}.json`, `docs/knowhow/rclone-notes.md` #66.
- **롤백**: `git checkout -- scripts/probes/rclone-probes.mjs docs/knowhow/rclone-notes.md`와 새 JSON 삭제.

### Step 3. 전용 세션과 인자 검사 (T-02, FR-1·2·13·16)
- **작업**:
  1. `src/main/rclone/command-builder.ts`에 이름 변경 인자 빌더와 정확히 일치하는지 보는 전용 검사를 더한다. `ALLOWED_COMMANDS`(`:101-115`)는 고치지 않는다.
  2. 이름 변경 세션 모듈(초안 `src/main/rclone/config-rename-session.ts`)을 만든다. 환경 변수는 `buildRcloneEnv`를 쓰고, 앱이 끝나도 rclone이 함께 종료되지 않게 `detached: true`로 띄운다. 줄 비교는 spec §6.3을 따른다(개행으로 끝난 줄만, 직전 입력 뒤만, 앞의 프롬프트를 떼고).
  3. 종료는 spec FR-16을 따른다: 새 이름을 보내기 전에만 입력을 닫고 기다린 뒤 `killProcessTree`를 쓴다. 보낸 뒤에는 입력만 닫고 기다리며, 끝나지 않으면 `closed=false`로 돌아온다.
  4. 가짜 자식 프로세스로 단위 테스트를 쓴다(`tests/unit/remote-auth-session.test.ts:214-222` 방식): 단계별 문구 불일치, 다른 이름 선택, 조각난 출력, 개행 없는 프롬프트, `No choices with this number.`, 다시 묻기, 시간 초과(새 이름 전·후), 끝나지 않는 프로세스, 비정상 종료.
- **검증**: `pnpm exec vitest run tests/unit/command-builder.test.ts`와 새 세션 테스트 통과(AC-3·4·5·16·22). 기존 거부 테스트 diff 0줄.
- **롤백**: `git checkout -- src/main/rclone/command-builder.ts tests/unit/command-builder.test.ts`와 새 파일 삭제.

### Step 4. 이름 규칙·경로 치환·저장소 일괄 갱신 (T-02, FR-4·5·6)
- **작업**:
  1. `src/shared/remote-name.ts`에 이름 변경용 검사(숫자 이름은 `/^[+-]?\d+$/`), `src/shared/path-utils.ts`에 remote 이름 치환 함수를 더한다. `validateNewRemoteName`은 고치지 않는다.
  2. `src/main/store/job-store.ts`·`src/main/store/remote-store.ts`에 미리 검사·바깥 트랜잭션 쓰기·커밋 뒤 반영 API를 더한다. `sqlite-db.ts`의 `transaction`은 그대로 쓴다(중첩 금지, 동기 본문만).
  3. 단위 테스트: `:/abs`·`:rel` 유지, 대소문자 불일치, copy의 `backupDir`, 중간 실패 때 전부 롤백, `onChange` 한 번, 예약 필드·제외 패턴 연결 유지.
- **검증**: `pnpm exec vitest run tests/unit/remote-name.test.ts tests/unit/path-utils.test.ts tests/unit/remote-store.test.ts tests/unit/stores.test.ts` 통과(AC-2·7·13의 저장소 부분).
- **롤백**: `git checkout -- src/shared/remote-name.ts src/shared/path-utils.ts src/main/store/job-store.ts src/main/store/remote-store.ts`와 바꾼 테스트.

### Step 5. 배타 잠금·공유 보유·재감지 (T-02, FR-6·8)
- **작업**:
  1. `src/main/services/activity-lock.ts`에 배타 잠금과 공유 보유를 더한다.
  2. 지금 잠금 밖인 `src/main/services/file-diff-service.ts:171`, `src/main/services/remote-service.ts:183`(features), `src/main/index.ts:752`(OS 예약 사전 경로 확인), `src/main/services/remote-service.ts:70-78`(북마크 추가·수정)을 공유 보유로 묶는다. OS 예약 사전 확인의 `BUSY`는 실패가 아니라 기존 재시도로 이어지게 한다.
  3. 수동 실행이 remote 확인보다 잠금을 먼저 보게 해 이름 변경 중에는 `BUSY`가 나오게 한다.
  4. `src/main/rclone/detect.ts`에 진행 중인 감지를 기다린 뒤 다시 감지하는 메서드를, `src/main/services/remote-service.ts`에 기능 캐시(`:60`)를 비우는 메서드를 더한다.
- **검증**: `pnpm run check`와 `pnpm run test:int` 통과(AC-10과 AC-24의 재감지·캐시 부분). 이름 변경이 없을 때 기존 비교·실행·탐색 테스트 결과가 그대로다.
- **롤백**: 이 Step에서 바꾼 파일을 `git checkout --`로 되돌린다.

### Step 6. 서비스·종료 연결·IPC와 통합 테스트 (T-02·T-04, FR-3·6·7·9·10·11·13·15·16)
- **작업**:
  1. 앱이 떠 있을 때와 헤드리스가 먼저 떴을 때 `--run-job`이 같은 프로세스로 모이는지 확인한다(코드 근거 `src/main/index.ts:911`). 따로 돌 수 있으면 같은 보장을 더하고 나서 다음으로 간다.
  2. `src/main/services/remote-rename-service.ts`(전용 서비스, `remote-config-service.ts`와 분리)에 미리 보기와 이름 변경을 둔다: 잠금 → 재감지 → 지원 여부 → `binaryPath`·`configPath` 고정(`null`이면 `CONFIG_REQUIRED`) → 이름·확인 목록·끊긴 참조 목록·새 값 검사 → 세션 → `listRemotesAt(configPath)` 재조회 → spec FR-3 판정표 → 목록 재확인·DB 갱신 → 커밋 실패면 되돌리기 → 모든 작업의 비교 결과 무효화(새 이름을 보냈으면 결과와 관계없이) → 기능 캐시 비우기 → 재감지. 잠금은 여기까지 끝난 뒤 푼다. `closed=false`면 프로세스가 끝날 때 푼다. 커밋 뒤 `onChange` 예외는 되돌리기를 부르지 않는다. 끊긴 참조에는 `configPathOverride`가 기본 conf와 같은 경로인 작업도 넣는다(문자열 정규화 비교, 파일은 열지 않음). 미리 보기는 `wrappingUnknown`도 돌려준다.
  3. 둘 다 없음·재조회 실패에는 `.old` 복구 안내(spec FR-16 ①~⑤)를 붙인다. 수정 시각으로 고르라고 하지 않으며, 되돌리기 세션 뒤면 `.old`에는 새 이름, 작업에는 옛 이름이 있음을 따로 알린다. 앱은 conf나 `.old` 파일을 읽거나 복사하지 않는다.
  4. 정상 종료(`src/main/index.ts:377`)가 진행 중인 이름 변경을 시간 제한 안에서 기다리게 한다. 제한을 넘겨도 rclone을 강제 종료하지 않는다.
  5. 지원 여부와 이유를 `itfRcloneEnvironment`(`src/shared/ipc-contract.ts:159`)에 넣는다. 정식 버전 `^v\d+\.\d+\.\d+$`만 인정한다.
  6. IPC 두 개(spec §6.5)를 `src/shared/ipc-contract.ts`·`src/shared/types/remote-config.ts`·`src/shared/schemas/remote-config.ts`·`src/main/ipc/remote-config.ts`·`src/preload/index.ts`·`tests/unit/renderer/fake-api.ts`에 더한다. `CONFIRM_REQUIRED`는 이름 변경용 문구를 지정한다.
  7. `tests/integration/remote-rename.test.ts`에 실제 rclone·임시 conf로 정상 변경, 이미 있는 이름, 암호화 conf, 되돌리기, 끊긴 참조 동의를 더한다.
- **검증**: `pnpm run check` 통과, 서비스 단위 테스트로 AC-6·7·8·9·10·12·13·15·19·21·23·24 확인. 1.75.1로 `pnpm run test:int` 전체 통과. 1.65.0과 1.70.3은 `RCLONEGUI_TEST_RCLONE`로 `tests/integration/remote-rename.test.ts`만 필수로 통과(1.65.0의 `test:int` 전체는 기준선이 없음). rclone이 없어 건너뛰면 통과로 치지 않는다(AC-1·3·11·18).
- **롤백**: 이 Step에서 바꾼 파일을 `git checkout --`로 되돌린다. Step 3~5는 이름 변경을 부르는 곳이 없어 그대로 두어도 된다.

### Step 7. 화면·스토어와 E2E (T-03·T-04, FR-4·10·12·15)
- **작업**:
  1. `src/stores/remote-config-store.ts`에 미리 보기와 이름 변경 호출을 더한다.
  2. `src/pages/RemoteConfigPanel.tsx:272-302`에 `이름 변경` 버튼을, 옆에 확인 창(초안 `RemoteRenameModal.tsx`와 `.module.css`)을 둔다. 신규 파일은 `docs/guide` 규칙을 따른다. 참조 목록 표시는 `src/pages/RemoteDeleteModal.tsx:70-105`를 참고한다.
  3. 입력한 새 이름으로 `danglingRefs`를 걸러 끊긴 작업·북마크와 별도 체크를 보인다. 새 이름이 바뀌면 체크를 푼다.
  4. `configPathOverride`가 기본 conf와 같은 경로인 작업은 끊길 수 있다는 문구를 넣는다. 그런 작업이 새 이름을 가리키면 3번의 동의 목록에 나온다. `wrappingUnknown`이면 종류를 읽지 못한 remote가 있다고 알린다.
  5. 지원하지 않는 환경에서는 감지 결과로 버튼을 끄고 이유를 보인다.
  6. 끝나면(실패 포함) remote 목록과 북마크를 다시 불러온다.
  7. `src/pages/RemoteConfigEditor.tsx:297-303`, `src/pages/RemoteConfigPanel.tsx:304-309`, `src/shared/remote-name.ts:28` 문구를 고친다. 한 글자 이름도 앱에서 바꿀 수 있다고 적는다.
  8. `tests/e2e/remote-config.spec.ts`에 이름 변경 흐름을 더한다(임시 `RCLONE_CONFIG`, 작업·북마크·끊긴 작업 포함). Electron에서 띄운 rclone의 동작도 여기서 처음 확인한다.
- **검증**: `pnpm run check`, `pnpm run test:e2e` 통과(콘솔 오류 0, AC-14·17·21). rclone이 없어 건너뛰면 통과로 치지 않는다.
- **롤백**: `git checkout -- src/stores/remote-config-store.ts src/pages/RemoteConfigPanel.tsx src/pages/RemoteConfigEditor.tsx src/shared/remote-name.ts tests/e2e/remote-config.spec.ts`와 새 파일 삭제. `remote-name.ts`는 Step 4 커밋 상태로 돌아간다.

### Step 8. 문서·전체 검증·기록 (T-04, FR-14)
- **작업**:
  - `README.md:37-38`, `:46-49`, `:407`: 이름 변경과 한 글자 이름 안내.
  - `docs/specs/MVP_SPEC.md:175`, `:177`, `:179`, `:180`, `:183`: 이름 변경 예외·흐름·테스트 반영(맞지 않는 줄만 고침).
  - `docs/code-asset-index/COMPONENTS.md:140`, `:216`, `:269`: 새 공통 함수와 바뀐 설명.
  - `docs/CHANGELOG.md` `## [Unreleased]`에 한 줄: 이름 변경, 지원 버전 범위, 다른 remote의 참조는 직접 고쳐야 한다는 사실.
  - §4 명령 전체 실행 → 정합성 검증 2-pass → `docs/works/WORKS.md`·`docs/works/WORKS_HISTORY.md`에 INT-20261228-131814로 기록.
- **검증**: AC-1~AC-24 전부 충족. 문서에 "이름은 바꿀 수 없다"는 설명이 남지 않았다.
- **롤백**: 실패한 Step으로 돌아가 고친다. 문서는 `git checkout -- README.md docs/specs/MVP_SPEC.md docs/code-asset-index/COMPONENTS.md docs/CHANGELOG.md`. 전체를 되돌릴 때는 Step 8 → 1 역순으로 되돌린다.

## 3. Intent 태스크 매핑
| 태스크 | Step | FR | AC |
| :--- | :--- | :--- | :--- |
| T-01 [P1] 이름 변경 probe와 노하우 기록 (완료) | Step 2 | FR-11·13 | AC-15·18의 probe 부분 |
| T-02 [P1] 안전 규칙 1 개정·명령 빌더·서비스·참조 갱신·복구 | Step 1·3·4·5·6 | FR-1~FR-11·13~FR-16 | AC-2~AC-10·12·13·15·16·19·21~24 |
| T-03 [P2] 화면 | Step 7 | FR-4·10·12·15 | AC-12·14·21 |
| T-04 [P2] 테스트·문서 | Step 6·7의 테스트, Step 8 | FR-14, 전체 확인 | AC-1·3·11·14·17·18·20 |

- intent는 T-02가 T-01에 의존한다고 적었다. 안전 규칙 개정(Step 1)만 T-01 앞으로 당겼고 나머지 순서는 그대로다.

## 4. 검증 계획 (DoD)
게이트: 필수(하드) / 근거: ① Tier 3, ④ 보안·자격증명(안전 규칙 1 개정) / 방식: 2-pass / 미검증: 해당 없음

| 명령 | 환경 | 통과 기준 |
| :--- | :--- | :--- |
| `pnpm run check` | Windows PowerShell | exit 0 |
| `pnpm run format:check` | Windows PowerShell | exit 0 |
| `pnpm run test:int` | Windows PowerShell, rclone 1.75.1 | exit 0, 이름 변경 테스트가 건너뛰어지지 않음 |
| `tests/integration/remote-rename.test.ts`만 `test:int` 설정으로 실행 | Windows PowerShell, `RCLONEGUI_TEST_RCLONE`로 1.65.0·1.70.3 | 두 버전 모두 exit 0, 건너뛰지 않음 |
| `pnpm run test:e2e` | Windows PowerShell | exit 0, 콘솔 오류 0 |
| `pnpm run build:win` | Windows PowerShell | exit 0 |

- 추가 확인: `ALLOWED_COMMANDS`·`run-service.ts`의 `spawnTransfer`·DB 스키마·`package.json` 의존성 변경 0줄, fixture와 로그에 비밀 값·출력 원문 0건, 시험 뒤 rclone 프로세스 0개, 새 이름을 보낸 뒤의 강제 종료 호출 0건, conf·`.old` 파일을 여는 코드 0건.
- 실제 사용자 rclone.conf는 어떤 검증에도 쓰지 않는다.

## 5. 리스크 · 파급
| 리스크 | 대응 |
| :--- | :--- |
| 다른 remote의 이름이 바뀜(숫자 이름 실측) | 숫자 이름 금지, `Enter new name for "<옛 이름>" remote.` 확인 뒤에만 새 이름 전송 |
| 다시 묻는 상태에서 보낸 글자가 이름이 됨 | 새 이름 전송 뒤 메뉴가 확인되지 않으면 아무것도 보내지 않고 입력을 닫음 |
| 저장 중 강제 종료로 rclone.conf가 없어짐(실측) | 새 이름을 보낸 뒤에는 강제 종료하지 않음(D-06), 세션은 detached로 띄움, 둘 다 없으면 `.old<난수>` 복구 안내(수정 시각은 기준으로 쓰지 않음). 정전·외부 강제 종료와 비밀 값이 든 임시 사본은 잔여 리스크 |
| 끊긴 작업이 다른 저장소에 연결돼 자동 동기화됨 | 이름을 보여 주고 따로 동의, main 대조(D-05), 모든 작업의 비교 결과 무효화 |
| `configPathOverride`가 기본 conf와 같은 경로인 작업이 끊김 | 옛 이름을 가리키면 확인 창 문구로 알림(잔여 리스크), 새 이름을 가리키면 동의 목록에 포함 |
| 저장하지 않은 기존 작업 편집본이 옛 이름을 되씀 | 잔여 리스크. `REMOTE_NOT_FOUND`로 드러남 |
| 종료 코드와 실제 결과가 다름 | `listRemotesAt` 재조회로만 판정. 끝나지 않았거나 재조회에 실패하면 DB 변경·되돌리기 0건 |
| rclone은 바뀌고 DB 갱신이 실패함 | 미리 검사, 한 트랜잭션, 되돌리기, 되돌리기 실패 안내 |
| rclone 변경과 DB 커밋 사이의 강제 종료·로그오프 | 잔여 리스크. 자동 복구 없음, `REMOTE_NOT_FOUND`로 드러남 |
| conf를 다시 쓰는 동안 다른 rclone이 읽거나 씀 | 앱 안에서는 전체 배타 잠금. 앱 밖의 rclone은 막지 못함(잔여 리스크) |
| 실측하지 않은 rclone 문구 | 1.65.0~1.75.1에서만 켜고, 문구가 다르면 중단 |
| `config` 허용이 `config show`·`dump`로 넓어짐 | 정확히 일치하는 전용 검사, 기존 거부 테스트 유지 |
| INT-20261228-131815와 문서 충돌 | 해소(커밋됨). 바뀐 라인 번호를 반영함 |

- **제약·범위 밖**: 안전 규칙 6 유지, remote 복사·conf 암호 설정·다른 remote 옵션 수정·앱 밖 변경 감지는 하지 않음. 다른 remote의 참조(D-02)와 `configPathOverride` 작업(D-03)은 알리기만 함.
- **폐기 접근**: 네 입력을 한꺼번에 보내기, `ALLOWED_COMMANDS`에 `config` 추가, 종료 코드 판정, 추가 → 참조 갱신 → 삭제, 진행 표시 파일, 끊긴 참조 전면 차단, 동의 후 자동 실행 끄기, 사전 백업 권고(spec §9.2).
- **파급**: 이름이 바뀐 작업은 rev가 올라 다시 비교해야 한다. 예약은 작업 id를 쓰므로 영향이 없다.

## 6. 실행 흐름
```mermaid
flowchart TD
    S1["Step 1: AGENTS.md 안전 규칙 1 개정 (완료)"] --> S2["Step 2: 실측 1.65.0·1.70.3·1.75.1 (완료)"]
    S2 --> G["개정된 spec·plan의 Gate 통과"]
    G --> S3["Step 3: 전용 세션·인자 검사"]
    S3 --> S4["Step 4: 이름 규칙·경로 치환·저장소 API"]
    S4 --> S5["Step 5: 배타 잠금·공유 보유·재감지"]
    S5 --> S6["Step 6: 서비스·종료 연결·IPC·통합 테스트"]
    S6 --> S7["Step 7: 화면·스토어·E2E"]
    S7 --> S8["Step 8: 문서 → 전체 검증 → 정합성 2-pass → docs/works 기록"]
```
