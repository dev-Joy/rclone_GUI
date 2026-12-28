# Plan: 앱에서 rclone remote 이름 변경
- Intent: [INT-20261228-131814](intent.md) | Tier: 3 | 작성일: 2026-12-28
- Intent updated_at: 2026-12-28T13:23:15+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **등급**: Tier 3 (Strict)
- **근거**:
  1. 안전 규칙 1을 고치고, 비밀 값이 든 rclone.conf 전체를 다시 쓰는 대화형 명령을 새로 허용한다.
  2. rclone 설정과 앱 DB를 함께 바꾸며, 중간에 실패하면 둘이 어긋날 수 있다.
  3. 변경이 rclone 실행, 저장소, 서비스·잠금, IPC, 화면, probe, 단위·통합·E2E 테스트에 걸친다.

## 2. 실행 순서 (Steps)
원 요구(_ideas 2026-11-03-01): 앱에서 remote 이름을 바꾸고 작업·북마크·예약 참조까지 한 흐름으로 갱신한다. 명령은 `pnpm install`한 환경에서 실행하고, `test:e2e`·`build:win`은 Windows PowerShell에서 실행한다. 모든 단계에서 실제 사용자 rclone.conf는 절대 쓰지 않고 임시 conf와 가짜 값만 쓴다.

### Step 1. `AGENTS.md` 안전 규칙 1 개정 (FR-14)
- **작업**: `AGENTS.md:14` 끝에 spec §6.1 문구를 덧붙인다. 다른 규칙은 고치지 않는다. T-02의 일부지만 Step 2의 실측도 대화형 `rclone config`를 실행하므로 앞으로 당긴다.
- **검증**: `git diff AGENTS.md`가 안전 규칙 1 한 줄만 바뀌고 조건 6개가 모두 있다.
- **롤백**: `git checkout -- AGENTS.md`. Step 2에서 기능을 포기하면 이 개정도 되돌린다.

### Step 2. 이름 변경 실측 (T-01, FR-11·13)
- **작업**:
  1. `scripts/probes/rclone-probes.mjs`에 명시할 때만 도는 묶음(초안 `--only=config-rename`)을 더한다. stdin pipe로 띄워 spec §6.3 순서로 한 줄씩 보내고, 단계별 통과 여부만 버전별 JSON으로 `tests/fixtures/rclone/`에 저장한다. 출력 원문을 쓰는 `f_Save`는 쓰지 않는다.
  2. Windows에서 Node로 직접 띄우고 로컬 디스크의 임시 conf를 쓴다. 인자는 앱이 쓸 순서(`config --ask-password=false --config <경로>`) 그대로다.
  3. 버전: 1.65.0, 1.75.1, 그 사이 하나 이상. 어떤 버전을 썼는지 기록한다.
  4. 시험: 정상 변경(비밀 값 유지), 이미 있는 이름(추가 입력 없이 종료, conf 그대로), 숫자 이름, 영문 한 글자 옛 이름, 새 이름 전송 뒤 강제 종료, 암호화 conf(암호 없음 / `RCLONE_CONFIG_PASS` / `RCLONE_PASSWORD_COMMAND`), alias 참조가 그대로인지.
  5. `docs/knowhow/rclone-notes.md`에 #66으로 기록한다(`AGENTS.md` 9장 형식). spec §9.1의 기존 실측도 환경 정정과 함께 옮긴다.
- **검증**: 버전별 JSON이 있고, 비밀 값·출력 원문·실제 경로가 0건이다. spec §9.3의 T-01 항목이 모두 확인됨 또는 "통과하지 못함"으로 바뀐다.
- **실측이 다르면**: 구현을 멈추고 spec을 다시 본다. 정상 변경이 통과하지 못한 버전·조합은 지원 범위에서 뺀다. 1.75.1의 정상 변경이 통과하지 못하면 기능을 진행하지 않고 사용자에게 보고한다.
- **롤백**: `git checkout -- scripts/probes/rclone-probes.mjs docs/knowhow/rclone-notes.md`와 새 JSON 삭제.

### Step 3. 전용 세션과 인자 검사 (T-02, FR-1·2·13)
- **작업**:
  1. `src/main/rclone/command-builder.ts`에 이름 변경 인자 빌더와 정확히 일치하는지 보는 전용 검사를 더한다. `ALLOWED_COMMANDS`(`:101-115`)는 고치지 않는다.
  2. 이름 변경 세션 모듈(초안 `src/main/rclone/config-rename-session.ts`)을 만든다. 환경 변수는 `buildRcloneEnv`, 종료는 `killProcessTree`를 쓰고, 종료를 확인한 뒤 돌아온다.
  3. 가짜 자식 프로세스로 단위 테스트를 쓴다(`tests/unit/remote-auth-session.test.ts:214-222` 방식): 단계별 문구 불일치, 다른 이름 선택, 조각난 출력, 개행 없는 프롬프트, 다시 묻기, 시간 초과, 비정상 종료.
- **검증**: `pnpm exec vitest run tests/unit/command-builder.test.ts`와 새 세션 테스트 통과(AC-3·4·5·16). 기존 거부 테스트 diff 0줄.
- **롤백**: `git checkout -- src/main/rclone/command-builder.ts tests/unit/command-builder.test.ts`와 새 파일 삭제.

### Step 4. 이름 규칙·경로 치환·저장소 일괄 갱신 (T-02, FR-4·5·6)
- **작업**:
  1. `src/shared/remote-name.ts`에 이름 변경용 검사, `src/shared/path-utils.ts`에 remote 이름 치환 함수를 더한다. `validateNewRemoteName`은 고치지 않는다.
  2. `src/main/store/job-store.ts`·`src/main/store/remote-store.ts`에 미리 검사·바깥 트랜잭션 쓰기·커밋 뒤 반영 API를 더한다. `sqlite-db.ts`의 `transaction`은 그대로 쓴다(중첩 금지, 동기 본문만).
  3. 단위 테스트: `:/abs`·`:rel` 유지, 대소문자 불일치, copy의 `backupDir`, 중간 실패 때 전부 롤백, `onChange` 한 번, 예약 필드·제외 패턴 연결 유지.
- **검증**: `pnpm exec vitest run tests/unit/remote-name.test.ts tests/unit/path-utils.test.ts tests/unit/remote-store.test.ts tests/unit/stores.test.ts` 통과(AC-2·7·13의 저장소 부분).
- **롤백**: `git checkout -- src/shared/remote-name.ts src/shared/path-utils.ts src/main/store/job-store.ts src/main/store/remote-store.ts`와 바꾼 테스트.

### Step 5. 잠금·서비스·IPC (T-02, FR-3·6·7·8·9·10·11)
- **작업**:
  1. 앱이 떠 있을 때와 헤드리스가 먼저 떴을 때 `--run-job`이 같은 프로세스로 모이는지 확인한다(코드 근거 `src/main/index.ts:911`). 따로 돌 수 있으면 같은 보장을 더하고 나서 다음으로 간다.
  2. `src/main/services/activity-lock.ts`에 배타 잠금을 더한다.
  3. `src/main/services/remote-config-service.ts`에 미리 보기와 이름 변경을 더한다: 지원 여부 → 잠금 → 이름·확인 목록·새 값 검사 → 세션 → 재조회 → 목록 재확인·DB 갱신 → 실패하면 되돌리기 → `detect(true)`. 잠금은 되돌리기와 갱신까지 끝난 뒤 푼다. 판정에는 `detect`가 아니라 `listRemotes`를 쓴다.
  4. 정상 종료(`src/main/index.ts:377`)가 진행 중인 이름 변경을 기다리게 한다.
  5. IPC 두 개(spec §6.5)를 `ipc-contract.ts`·`schemas/remote-config.ts`·`ipc/remote-config.ts`·`preload/index.ts`·`tests/unit/renderer/fake-api.ts`에 더한다. `CONFIRM_REQUIRED`는 이름 변경용 문구를 지정한다.
- **검증**: `pnpm run check` 통과, 서비스 단위 테스트로 AC-6·7·8·9·10·12·13·15·19 확인.
- **롤백**: 이 Step에서 바꾼 파일을 `git checkout --`로 되돌린다. Step 3·4는 부르는 곳이 없어 그대로 두어도 동작이 바뀌지 않는다.

### Step 6. 화면 (T-03, FR-12)
- **작업**:
  1. `src/pages/RemoteConfigPanel.tsx:272-302`에 `이름 변경` 버튼을, 옆에 확인 창(초안 `RemoteRenameModal.tsx`와 `.module.css`)을 둔다. 신규 파일은 `docs/guide` 규칙을 따른다. 참조 목록 표시는 `src/pages/RemoteDeleteModal.tsx:70-105`를 참고한다.
  2. 지원하지 않는 환경에서는 버튼을 끄고 이유를 보인다.
  3. 끝나면(되돌리기 실패 포함) remote 목록과 북마크를 다시 불러온다.
  4. `src/pages/RemoteConfigEditor.tsx:297-303`과 `src/pages/RemoteConfigPanel.tsx:304-309` 안내를 고친다. 한 글자 이름 문구는 Step 2 결과에 맞춘다.
- **검증**: `pnpm run check` 통과, `pnpm run dev`에서 임시 userData·임시 conf로 확인 창과 오류 문구 확인.
- **롤백**: `git checkout -- src/pages/RemoteConfigPanel.tsx src/pages/RemoteConfigEditor.tsx`와 새 파일 삭제.

### Step 7. 통합·E2E 테스트 (T-04)
- **작업**:
  1. `tests/integration/remote-config.test.ts`에 실제 rclone·임시 conf로 정상 변경, 이미 있는 이름, 암호화 conf, 되돌리기를 더한다. `RCLONEGUI_TEST_RCLONE`로 1.65.0과 1.75.1에서 각각 실행한다.
  2. `tests/e2e/remote-config.spec.ts`에 이름 변경 흐름을 더한다(임시 `RCLONE_CONFIG`, 작업·북마크 포함).
- **검증**: `pnpm run test:int`(두 버전), Windows PowerShell에서 `pnpm run test:e2e` 통과(콘솔 오류 0). rclone이 없어 건너뛰면 통과로 치지 않는다(AC-1·3·11·14·17·18).
- **롤백**: `git checkout -- tests/integration/remote-config.test.ts tests/e2e/remote-config.spec.ts`.

### Step 8. 문서 (T-04, FR-14)
- **작업**:
  - `README.md:37-38`, `:46-49`: 이름 변경과 한 글자 이름 안내.
  - `docs/specs/MVP_SPEC.md:175`, `:177`, `:179`, `:180`, `:183`: 이름 변경 예외·흐름·테스트 반영(맞지 않는 줄만 고침).
  - `docs/code-asset-index/COMPONENTS.md`: 새 공통 함수와 바뀐 설명.
  - `docs/CHANGELOG.md` `## [Unreleased]`에 한 줄: 이름 변경, 지원 버전 범위, 다른 remote의 참조는 직접 고쳐야 한다는 사실.
- **검증**: 위 줄을 다시 읽어 "이름은 바꿀 수 없다"는 설명이 남지 않았는지 확인.
- **롤백**: `git checkout -- README.md docs/specs/MVP_SPEC.md docs/code-asset-index/COMPONENTS.md docs/CHANGELOG.md`.

### Step 9. 전체 검증·기록
- **작업**: §4 명령 전체 실행 → 정합성 검증 2-pass → `docs/works/WORKS.md`·`docs/works/WORKS_HISTORY.md`에 INT-20261228-131814로 기록.
- **검증**: AC-1~AC-20 전부 충족.
- **롤백**: 실패한 Step으로 돌아가 고친다. 전체를 되돌릴 때는 Step 8 → 1 역순으로 되돌린다.

## 3. Intent 태스크 매핑
| 태스크 | Step | FR | AC |
| :--- | :--- | :--- | :--- |
| T-01 [P1] 이름 변경 probe와 노하우 기록 | Step 2 | FR-11·13 | AC-15·18 |
| T-02 [P1] 안전 규칙 1 개정·명령 빌더·서비스·참조 갱신·복구 | Step 1·3·4·5 | FR-1~FR-11·13·14 | AC-2~AC-10·12·13·15·16·19 |
| T-03 [P2] 화면 | Step 6 | FR-10·12 | AC-12·14 |
| T-04 [P2] 테스트·문서 | Step 7·8·9 | FR-14, 전체 확인 | AC-1·3·11·14·17·18·20 |

- intent는 T-02가 T-01에 의존한다고 적었다. 안전 규칙 개정(Step 1)만 T-01 앞으로 당기고 나머지 순서는 그대로다.

## 4. 검증 계획 (DoD)
게이트: 필수(하드) / 근거: ① Tier 3, ④ 보안·자격증명(안전 규칙 1 개정) / 방식: 2-pass / 미검증: 해당 없음

| 명령 | 환경 | 통과 기준 |
| :--- | :--- | :--- |
| `pnpm run check` | `pnpm install`한 환경 | exit 0 |
| `pnpm run format:check` | `pnpm install`한 환경 | exit 0 |
| `pnpm run test:int` | `pnpm install`한 환경, rclone 1.65.0·1.75.1 | 두 버전 모두 exit 0, 이름 변경 테스트가 건너뛰어지지 않음 |
| `pnpm run test:e2e` | Windows PowerShell | exit 0, 콘솔 오류 0 |
| `pnpm run build:win` | Windows PowerShell | exit 0 |

- 추가 확인: `ALLOWED_COMMANDS`·`run-service.ts`의 `spawnTransfer`·DB 스키마·`package.json` 의존성 변경 0줄, fixture와 로그에 비밀 값·출력 원문 0건, 시험 뒤 rclone 프로세스 0개.
- 실제 사용자 rclone.conf는 어떤 검증에도 쓰지 않는다.

## 5. 리스크 · 파급
| 리스크 | 대응 |
| :--- | :--- |
| 다른 remote의 이름이 바뀜(숫자 이름 실측) | 숫자 이름 금지, `Enter new name for "<옛 이름>" remote.` 확인 뒤에만 새 이름 전송 |
| 다시 묻는 상태에서 보낸 글자가 이름이 됨 | 새 이름 전송 뒤 메뉴가 확인되지 않으면 아무것도 보내지 않고 종료 |
| 종료 코드와 실제 결과가 다름 | `listRemotes` 재조회로만 판정 |
| rclone은 바뀌고 DB 갱신이 실패함 | 미리 검사, 한 트랜잭션, 되돌리기, 되돌리기 실패 안내 |
| rclone 변경과 DB 커밋 사이의 강제 종료·로그오프 | 잔여 리스크. 자동 복구 없음, `REMOTE_NOT_FOUND`로 드러남 |
| conf를 다시 쓰는 동안 다른 rclone이 읽거나 씀 | 앱 안에서는 전체 배타 잠금. 앱 밖의 rclone은 막지 못함(잔여 리스크) |
| 실측하지 않은 rclone 문구 | 1.65.0~1.75.1에서만 켜고, 문구가 다르면 중단 |
| `config` 허용이 `config show`·`dump`로 넓어짐 | 정확히 일치하는 전용 검사, 기존 거부 테스트 유지 |
| INT-20261228-131815와 문서 충돌 | 서로 의존은 없으나 `docs/specs/MVP_SPEC.md`·`README.md`·`docs/CHANGELOG.md`를 함께 고치므로 동시에 진행하지 않음. 뒤에 하는 쪽이 라인 번호를 다시 확인 |

- **제약·범위 밖**: 안전 규칙 6 유지, remote 복사·conf 암호 설정·다른 remote 옵션 수정·앱 밖 변경 감지는 하지 않음. 다른 remote의 참조(D-02)와 `configPathOverride` 작업(D-03)은 알리기만 함.
- **폐기 접근**: 네 입력을 한꺼번에 보내기, `ALLOWED_COMMANDS`에 `config` 추가, 종료 코드 판정, 추가 → 참조 갱신 → 삭제, 진행 표시 파일(spec §9.2).
- **파급**: 이름이 바뀐 작업은 rev가 올라 다시 비교해야 한다. 예약은 작업 id를 쓰므로 영향이 없다.

## 6. 실행 흐름
```mermaid
flowchart TD
    G["Spec/Plan Gate 통과 + 사용자 구현 지시"] --> S1["Step 1: AGENTS.md 안전 규칙 1 개정"]
    S1 --> S2["Step 2: 실측(1.65.0·중간·1.75.1, 암호화, Windows)"]
    S2 --> C1{"spec 실측과 같은가?"}
    C1 -- 아니오 --> X["중단: 기록 후 spec 재검토·지원 범위 축소"]
    X --> S2
    C1 -- 예 --> S3["Step 3: 전용 세션·인자 검사"]
    S3 --> S4["Step 4: 이름 규칙·경로 치환·저장소 API"]
    S4 --> S5["Step 5: 잠금·서비스·IPC"]
    S5 --> S6["Step 6: 화면"]
    S6 --> S7["Step 7: 통합·E2E 테스트"]
    S7 --> S8["Step 8: 문서"]
    S8 --> S9["Step 9: 전체 검증 → 정합성 2-pass → docs/works 기록"]
```
