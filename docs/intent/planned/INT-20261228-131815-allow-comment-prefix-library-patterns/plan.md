# Plan: 공용 제외 패턴에서 #·;로 시작하는 패턴 허용
- Intent: [INT-20261228-131815](intent.md) | Tier: 3 | 작성일: 2026-12-28
- Intent updated_at: 2026-12-28T13:18:15+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **등급**: Tier 3 (Strict)
- **근거**:
  1. 사용자 데이터가 든 DB의 스키마 마이그레이션(v3 → v4)이고, 올린 뒤에는 이전 버전 앱에서 열 수 없다.
  2. 변경이 저장소(`src/main/store/`), 공유 검사(`src/shared/`), 화면(`src/lib/`·`src/pages/`), 단위·통합·E2E 테스트에 걸친다.
- 코드 변경량 자체는 작다. 등급은 이관 위험 때문이다.

## 2. 실행 순서 (Steps)
원 요구(_ideas 2026-11-03-03): 공용 제외 패턴의 `#`·`;` 시작 금지를 푼다. 명령은 `pnpm install`한 환경에서 실행하고, `test:e2e`·`build:win`은 Windows PowerShell에서 실행한다.

### Step 1. v4 마이그레이션 (FR-1·2·3)
- **작업**:
  1. `tests/unit/db-schema.test.ts`에 AC-1~AC-4 테스트를 먼저 쓴다. v3 DB는 `MIGRATIONS.slice(0, 3)`으로 만들고 작업 2·패턴 2·연결 3을 넣는다. AC-3은 v4 문장 뒤에 실패하는 문장을 붙인 목록을 `migrateSchema`의 `migrations` 인자로 넘겨 만든다.
  2. `src/main/store/db-schema.ts`에 `V4`(spec §6.1 문장과 순서 그대로)와 설명 주석을 더하고 `MIGRATIONS`(`:135-139`)에 등록한다.
  3. 버전이 박힌 기존 테스트를 고친다: `tests/unit/db-schema.test.ts:41`, `:46`, `:59`, `:63`, `:74`, `:134`, `:142`(`#a`·`;a`를 거부 목록에서 뺌). `:109-132`는 그대로 둔다.
- **검증**: `pnpm exec vitest run tests/unit/db-schema.test.ts tests/unit/app-db.test.ts` 통과, V1~V3·`migrateSchema` diff 0줄.
- **롤백**: `git checkout -- src/main/store/db-schema.ts tests/unit/db-schema.test.ts`. 개발 중 앱을 띄울 때는 임시 userData(`RCLONEGUI_USER_DATA`)만 쓴다(실제 저장소를 v4로 올리지 않기 위함).

### Step 2. 공용 패턴 검사 완화 (FR-4·5)
- **작업**:
  1. `src/shared/exclude-patterns.ts:29-30` 두 줄을 지우고 `src/shared/schemas/excludes.ts:4` 주석을 고친다.
  2. `tests/unit/exclude-patterns.test.ts:18-19`, `:33`과 `tests/unit/exclude-store.test.ts:49`, `:52`, `:57`을 허용 기준으로 고친다(AC-5).
  3. `tests/unit/effective-excludes.test.ts`에 공용에서 온 `#a`·`;b` 테스트를 더한다(AC-6). 지금 `:31-37`은 작업 전용만 본다.
- **검증**: `pnpm exec vitest run tests/unit/exclude-patterns.test.ts tests/unit/exclude-store.test.ts tests/unit/effective-excludes.test.ts` 통과.
- **롤백**: `git checkout -- src/shared/exclude-patterns.ts src/shared/schemas/excludes.ts tests/unit/exclude-patterns.test.ts tests/unit/exclude-store.test.ts tests/unit/effective-excludes.test.ts`. Step 1이 없으면 DB CHECK에 걸리므로 Step 1만 되돌리지 않는다.

### Step 3. 화면 안내 제거 (FR-6)
- **작업**: `src/pages/JobEditor.tsx:521`의 `commentNote`, `src/pages/ExcludesEditor.tsx`의 관련 줄(`:4`, `:16`, `:33-34`, `:41`, `:59`, `:73-79`, `:99`), `src/lib/exclude-view.ts:35-38`을 지우고 `tests/unit/exclude-view.test.ts:7`, `:23`, `:29`를 정리한다.
- **검증**: `pnpm run check` 통과, `rg -n "jobOnlyCommentLike|commentNote" src tests` 0건.
- **롤백**: `git checkout -- src/pages/JobEditor.tsx src/pages/ExcludesEditor.tsx src/lib/exclude-view.ts tests/unit/exclude-view.test.ts`.

### Step 4. 실제 rclone 통합 테스트 (FR-5)
- **작업**: `tests/integration/excludes-file.test.ts`에 공용 `#recycle/**`(`makeEnv`의 `libraryPatterns`)로 비교·sync하는 테스트를 더한다. 원본과 대상에 각각 `#recycle/` 파일과 보통 파일을 두고 AC-7을 확인한다. 임시 폴더만 쓴다.
- **검증**: `pnpm run test:int` 통과. rclone이 없어 건너뛰면 통과로 치지 않는다.
- **실패하면**: 패턴 해석이 예상과 다르다는 뜻이므로 멈추고 결과를 `docs/knowhow/rclone-notes.md`에 적은 뒤 spec을 다시 본다.
- **롤백**: `git checkout -- tests/integration/excludes-file.test.ts`.

### Step 5. E2E·확인 도구 (FR-3·4·6)
- **작업**:
  1. `tests/e2e/excludes.spec.ts:3`, `:69-75`: `#주석` 추가가 성공하고 선택되는지로 바꾼다. `:77-81`: 작업 전용 `#keep`에 안내가 없는지로 바꾼다. `:82-86`의 변경 버리기 단계와 뒤 단계의 패턴 목록 기대값이 맞는지 확인한다.
  2. `tests/e2e/migration.spec.ts`: `f_DowngradeToV2`(`:59-74`)가 두 테이블도 V2 정의(CHECK 포함)로 되돌리게 하고, `:194`를 `toBe(4)`로, 문구(`:5`, `:55`, `:164`, `:171`, `:177`)를 v4로 고친다. `:187`의 `pre-v3-`는 유지한다.
  3. `scripts/dev/drive-app.mjs:3`, `:4`, `:172`, `:1406-1407`을 v4로, `:1372`, `:1375`, `:1377`, `:1384-1385`를 `#` 허용으로 고친다. 새로 저장된 `#` 패턴은 뒤의 "목록이 비었는지" 확인 전에 지운다.
- **검증**: Windows PowerShell에서 `pnpm run test:e2e` 통과(콘솔 오류 0), `node scripts/dev/drive-app.mjs` 통과.
- **롤백**: `git checkout -- tests/e2e/excludes.spec.ts tests/e2e/migration.spec.ts scripts/dev/drive-app.mjs`.

### Step 6. 문서 (FR-7)
- **작업**:
  - `README.md:155` 금지 안내 삭제, `README.md:415` 거부 원인에서 `#`·`;` 시작을 뺌.
  - `docs/specs/MVP_SPEC.md:98`, `:187`, `:193`에 v4 반영(`:194`는 당시 기록이라 유지).
  - `docs/code-asset-index/COMPONENTS.md:58` 행 삭제.
  - `docs/knowhow/rclone-notes.md:117` 영향 문구 갱신.
  - `docs/CHANGELOG.md` `## [Unreleased]`에 한 줄: `#`·`;` 시작 공용 패턴 허용, 저장 구조 v4, 이 버전에서 연 저장소는 이전 버전 앱에서 열리지 않으며 `pre-v4` 백업이 남는다는 사실(`:41`은 유지).
- **검증**: AC-9의 `rg` 명령 0건, 위 줄을 다시 읽어 금지 설명이 없는지 확인.
- **롤백**: `git checkout -- README.md docs/specs/MVP_SPEC.md docs/code-asset-index/COMPONENTS.md docs/knowhow/rclone-notes.md docs/CHANGELOG.md`.

### Step 7. 전체 검증·기록
- **작업**: §4 명령 전체 실행 → 정합성 검증 2-pass → `docs/works/WORKS.md`·`docs/works/WORKS_HISTORY.md`에 INT-20261228-131815로 기록.
- **검증**: AC-1~AC-12 전부 충족.
- **롤백**: 실패한 Step으로 돌아가 고친다. 전체를 되돌릴 때는 Step 6 → 1 역순으로 되돌린다.

## 3. Intent 태스크 매핑
| 태스크 | Step | FR | AC |
| :--- | :--- | :--- | :--- |
| T-01 [P1] v4 마이그레이션과 테스트 | Step 1 | FR-1·2·3 | AC-1·2·3·4 |
| T-02 [P1] 공용 패턴 검사 완화 | Step 2 | FR-4·5 | AC-5·6 |
| T-03 [P2] 화면 안내 정리 | Step 3 | FR-6 | AC-9 |
| T-04 [P2] 테스트·CHANGELOG | Step 4·5·6·7 | FR-3·4·5·6·7 | AC-7·8·10·11·12 |

- 문서와 `scripts/dev/drive-app.mjs` 수정은 T-04에 속한다.

## 4. 검증 계획 (DoD)
게이트: 필수(하드) / 근거: ① Tier 3, ③ 마이그레이션 / 방식: 2-pass / 미검증: 해당 없음

| 명령 | 환경 | 통과 기준 |
| :--- | :--- | :--- |
| `pnpm run check` | `pnpm install`한 환경 | exit 0 |
| `pnpm run format:check` | `pnpm install`한 환경 | exit 0 |
| `pnpm run test:int` | `pnpm install`한 환경, rclone 필요 | exit 0, AC-7 테스트가 건너뛰어지지 않음 |
| `pnpm run test:e2e` | Windows PowerShell | exit 0, 콘솔 오류 0 |
| `pnpm run build:win` | Windows PowerShell | exit 0 |

- 추가 확인: `git diff`에서 V1~V3·`migrateSchema`·`command-builder.ts`·`run-service.ts`와 `package.json` 의존성 변경 0줄.

## 5. 리스크 · 파급
| 리스크 | 대응 |
| :--- | :--- |
| 작업 연결이 있는 사용자 DB에서 이관 실패(V2 방식은 errcode 1811로 실패) | spec §6.1 순서를 그대로 쓰고, 연결 3행 테스트(AC-1)를 먼저 작성 |
| 실패한 이관이 데이터를 바꿈 | 버전별 한 트랜잭션과 사전 백업 유지, AC-3으로 v3 유지 확인 |
| v4 DB는 이전 버전 앱에서 열리지 않음 | CHANGELOG에 알림, `pre-v4` 백업으로 복구(이관 뒤 변경은 백업에 없음) |
| Electron 런타임에서만 다른 동작(실험은 node v24.22.2, `:memory:`) | AC-10 E2E와 `drive-app.mjs`로 확인 |
| E2E의 v2 되돌리기가 실제 v2와 달라 거짓 통과 | `f_DowngradeToV2`가 CHECK까지 V2 정의로 되돌림 |
| `#recycle/**`의 실제 해석이 예상과 다름 | Step 4에서 실제 rclone으로 확인, 다르면 중단 |

- **제약·범위 밖**: 앞뒤 공백 금지는 유지(D-02), 배포된 V1~V3는 고치지 않음, 작업 전용 패턴 자동 이동·패턴 문법 변경은 하지 않음.
- **폐기 접근**: `defer_foreign_keys`, 트랜잭션 안팎의 `foreign_keys=OFF`, 패턴 테이블만 재생성(spec §9.1).
- **한계**: v1 저장소에서 올리면 V2 규칙대로 `#`·`;` 패턴이 빠진다. 바꾸지 않는다.
- **파급 없음**: IPC 계약, rclone 인자, 필터 파일 형식, 안전 규칙.

## 6. 실행 흐름
```mermaid
flowchart TD
    G["Spec/Plan Gate 통과 + 사용자 구현 지시"] --> S1["Step 1: 연결 있는 v3 테스트 → V4 이관"]
    S1 --> C1{"AC-1~4 통과?"}
    C1 -- 아니오 --> S1
    C1 -- 예 --> S2["Step 2: 검사 완화"]
    S2 --> S3["Step 3: 화면 안내 제거"]
    S3 --> S4["Step 4: 실제 rclone 통합 테스트"]
    S4 --> C2{"#recycle/** 만 제외?"}
    C2 -- 아니오 --> X["중단: 결과 기록 후 spec 재검토"]
    C2 -- 예 --> S5["Step 5: E2E·drive-app"]
    S5 --> S6["Step 6: 문서"]
    S6 --> S7["Step 7: 전체 검증 → 정합성 2-pass → docs/works 기록"]
```
