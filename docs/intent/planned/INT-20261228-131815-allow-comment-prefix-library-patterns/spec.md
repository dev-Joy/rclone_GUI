# Spec: 공용 제외 패턴에서 #·;로 시작하는 패턴 허용
- Intent: [INT-20261228-131815](intent.md) | Status: planned | 작성일: 2026-12-28
- Intent updated_at: 2026-12-28T13:18:15+09:00

## 1. 개요
- **원 요구**: 공용 제외 패턴의 `#`·`;` 시작 금지를 푼다(출처: _ideas 2026-11-03-03, INT-007 spec Q-2에서 범위 밖으로 결정된 건).
- **문제**: `#recycle/**`, `#snapshot/**`처럼 NAS 휴지통·스냅숏 폴더에 흔한 패턴을 공용 목록에 넣을 수 없어 작업마다 전용 패턴으로 되풀이해 적어야 한다. INT-007 이후 모든 패턴이 `- <패턴>` 줄로 전달돼 금지할 기술적 이유가 없다.
- **해결**: 금지는 DB CHECK와 `libraryPatternIssue` 두 곳에만 있다. DB를 v4로 올려 CHECK를 풀고, 검사 함수에서 두 줄을 지우고, 쓸모가 없어진 화면 안내를 없앤다. 비교·실행의 적용 경로는 바꾸지 않는다.
- **핵심 위험**: v2 때의 DROP/RENAME을 되풀이하면 작업 연결이 있는 DB에서 이관이 실패한다(§9.1 실험 (a)). 연결 테이블까지 새로 만드는 방식으로 이관한다(§6.1).
- **첫 행동**: `plan.md` Step 1에서 연결이 있는 v3 DB의 v4 이관 테스트를 먼저 작성한다.

## 2. 범위 (In-scope / Out-of-scope)
### In-scope
- DB v4 마이그레이션(패턴·연결 테이블 재생성, 연결·인덱스 보존).
- 공용 패턴 검사에서 `#`·`;` 시작 금지 해제.
- "이 작업 전용으로만 적용됩니다" 안내와 그 코드(`jobOnlyCommentLike`·`commentNote`) 제거.
- 관련 단위·통합·E2E 테스트, `scripts/dev/drive-app.mjs`, 문서 갱신.

### Out-of-scope
- 앞뒤 공백 허용(intent D-02).
- 작업 전용 `#`·`;` 패턴을 공용으로 자동 옮기기.
- 패턴 문법 변경, 필터 파일 생성·전달 방식 변경.
- `migrateSchema` 동작과 이미 배포된 V1~V3 정의 변경.
- v4 DB를 v3로 되돌리는 앱 기능.

## 3. 영향 시스템 · 모듈 · 데이터
### 3.1 바꾸는 코드
| 위치 | 지금 | 변경 |
| :--- | :--- | :--- |
| `src/main/store/db-schema.ts:135-139` | `MIGRATIONS` 1~3, `SCHEMA_VERSION`(`:141`)은 3 | `V4`를 더하고 version 4 등록 |
| `src/shared/exclude-patterns.ts:29-30` | `libraryPatternIssue`(`:23-32`)가 `#`·`;` 시작을 거부 | 두 줄 삭제 |
| `src/shared/schemas/excludes.ts:4` | 주석에 "#·; 시작 … 거부" | 주석만 수정 |
| `src/lib/exclude-view.ts:35-38` | `jobOnlyCommentLike` | 삭제 |
| `src/pages/ExcludesEditor.tsx:4`, `:16`, `:33-34`, `:41`, `:59`, `:73-79`, `:99` | `commentNote` 속성과 안내 문구(`:77`), `warnings`는 이 안내에만 쓰임 | 모두 삭제 |
| `src/pages/JobEditor.tsx:521` | `commentNote`를 켜는 유일한 곳 | 삭제 |

`libraryPatternIssue`는 `src/shared/schemas/excludes.ts:22`, `src/main/store/exclude-store.ts:49`, `src/pages/ExcludeLibraryPicker.tsx:100`, `:174`에서 부른다. 함수만 고치면 IPC·저장소·화면 검사가 함께 풀린다.

### 3.2 바꾸지 않는 코드(확인한 사실)
- `src/main/store/db-schema.ts:147-173` `migrateSchema`: 더 높은 버전 DB는 백업·변경 전에 거부(`:154-160`), 첫 변경 전 백업 한 번(`:162`), 버전마다 트랜잭션 하나에서 DDL과 `setUserVersion`(`:166-169`).
- `src/main/store/db-schema.ts:89-113` V2: CHECK(`:92-98`), DROP/RENAME(`:105-106`), `job_exclude_patterns`(`:107-111`). V3(`:120-133`)은 작업 그룹이다.
- `src/main/store/app-db.ts:254` 백업 이름 `pre-v${from + 1}`, `:229-230` 파일 이름과 `VACUUM INTO`, `:266-269` 실패하면 DB를 닫고 오류를 다시 던짐.
- `src/main/store/sqlite-db.ts:172-197` `transaction`(BEGIN IMMEDIATE `:177`, COMMIT `:184`, ROLLBACK `:188`), 외래 키 켜기 `:98`, `:109`.
- 적용 경로: `src/shared/exclude-patterns.ts:52-64` `mergeExcludePatterns`, `:92-104` `toFilterExcludeLine`, `:107-110` `buildFilterFileContent`, `src/main/services/effective-excludes.ts:39-48`. 패턴의 출처나 첫 글자를 구분하지 않는다.
- `src/shared/schemas/job.ts:33-35` 작업 전용 `zExcludes`.

### 3.3 데이터
- `rclonegui-store.sqlite`의 `exclude_patterns`, `job_exclude_patterns`. 다른 테이블은 바꾸지 않는다.

### 3.4 테스트·도구
- 바꿀 단위 테스트: `tests/unit/db-schema.test.ts:41`, `:46`, `:59`, `:63`, `:74`, `:134`, `:142` / `tests/unit/exclude-store.test.ts:49`, `:52`, `:57` / `tests/unit/exclude-patterns.test.ts:18-19`, `:33` / `tests/unit/exclude-view.test.ts:7`, `:23`, `:29`.
- 바꿀 E2E: `tests/e2e/excludes.spec.ts:3`, `:69-75`, `:77-81` / `tests/e2e/migration.spec.ts:5`, `:55`, `:59-74`, `:164`, `:171`, `:177`, `:194`.
- 바꿀 확인 도구: `scripts/dev/drive-app.mjs:3`, `:4`, `:172`, `:1372`, `:1375`, `:1377`, `:1384-1385`, `:1406-1407`.
- 그대로 둘 테스트: `tests/unit/db-schema.test.ts:109-132`(V2가 `#주석`·`;a`를 버리는 동작), `tests/unit/app-db.test.ts`(버전을 상대값으로 씀), `tests/unit/sqlite-db.test.ts:82`(무관), `tests/e2e/migration.spec.ts:187`(`pre-v3-` 백업 이름).

### 3.5 문서
- `README.md:155`, `README.md:415`, `docs/specs/MVP_SPEC.md:98`, `:187`, `:193`, `docs/code-asset-index/COMPONENTS.md:58`, `docs/knowhow/rclone-notes.md:117`, `docs/CHANGELOG.md:3`(`## [Unreleased]`).
- 과거 기록이라 그대로 둠: `docs/specs/MVP_SPEC.md:194`, `docs/CHANGELOG.md:41`.

## 4. 기능 요구사항 (FR-n)
- **FR-1 v4 이관**: `exclude_patterns`의 CHECK에서 `#`·`;` 시작 금지만 뺀다. 길이 1~512, 줄바꿈 금지, 앞뒤 공백 금지, UNIQUE, STRICT는 유지한다.
- **FR-2 데이터 보존**: 이관 뒤 모든 패턴 행, 작업 연결 행, 인덱스 `job_exclude_patterns_pattern`, 외래 키 동작(패턴 RESTRICT, 작업 CASCADE)이 그대로다.
- **FR-3 이관 안전**: 첫 변경 전에 백업하고, v4 문장 전체를 트랜잭션 하나로 실행한다. 실패하면 DB는 v3 그대로다. `migrateSchema`는 고치지 않는다.
- **FR-4 검사 완화**: 공용 패턴 추가·수정에서 `#`·`;` 시작 패턴을 받는다. 빈 값, 512자 초과, 제어문자, 앞뒤 공백은 지금처럼 막거나 정리한다.
- **FR-5 적용**: 작업에 연결한 `#`·`;` 시작 공용 패턴이 비교·실행에 다른 패턴과 똑같이 적용된다.
- **FR-6 안내 제거**: 작업 전용 입력란에 `#`·`;` 줄이 있어도 "이 작업 전용으로만 적용됩니다" 안내를 보이지 않는다. 쓰이지 않게 된 `jobOnlyCommentLike`·`commentNote`를 지운다.
- **FR-7 문서**: 사용자 문서와 자산 인덱스에서 금지 설명을 없애고, CHANGELOG에 허용 사실과 "이 버전에서 연 저장소는 이전 버전 앱에서 열리지 않는다"를 적는다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 안전 규칙**: `AGENTS.md` 1장을 바꾸지 않는다. rclone 인자, `command-builder.ts`, `run-service.ts`, 전송 경로 변경 0줄.
- **NFR-2 저장소 규칙**: 마이그레이션 전 백업과 버전별 한 트랜잭션을 유지하고, 배포된 V1~V3 정의를 고치지 않는다. `node:sqlite` import는 `src/main/store/sqlite-db.ts` 하나뿐이다.
- **NFR-3 의존성**: 새 의존성 0.
- **NFR-4 테스트 데이터**: 임시 폴더와 임시 userData만 쓴다. 실제 사용자 경로·remote를 쓰지 않는다.
- **NFR-5 환경**: `pnpm install`한 환경에서 명령을 실행한다. `test:e2e`·`build:win`은 Windows PowerShell에서 실행한다(`AGENTS.md` 2장).

## 6. 인터페이스 · 데이터 스키마
### 6.1 V4 문장 (확정, §9.1 실험 (c))
아래 순서를 바꾸지 않는다. 새 연결 테이블의 외래 키는 임시 이름 `exclude_patterns_v4`를 가리켜야 한다. `exclude_patterns`를 가리키면 실패한다(실험 (c2)).
```sql
CREATE TABLE exclude_patterns_v4 (
    id TEXT PRIMARY KEY,
    pattern TEXT NOT NULL UNIQUE CHECK (
        length(pattern) BETWEEN 1 AND 512
        AND instr(pattern, char(10)) = 0
        AND instr(pattern, char(13)) = 0
        AND pattern = trim(pattern)
    ),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
) STRICT;
INSERT INTO exclude_patterns_v4 (id, pattern, created_at, updated_at)
    SELECT id, pattern, created_at, updated_at FROM exclude_patterns;
CREATE TABLE job_exclude_patterns_v4 (
    job_id TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
    pattern_id TEXT NOT NULL REFERENCES exclude_patterns_v4 (id) ON DELETE RESTRICT,
    PRIMARY KEY (job_id, pattern_id)
) STRICT;
INSERT INTO job_exclude_patterns_v4 (job_id, pattern_id)
    SELECT job_id, pattern_id FROM job_exclude_patterns;
DROP TABLE job_exclude_patterns;
DROP TABLE exclude_patterns;
ALTER TABLE exclude_patterns_v4 RENAME TO exclude_patterns;
ALTER TABLE job_exclude_patterns_v4 RENAME TO job_exclude_patterns;
CREATE INDEX job_exclude_patterns_pattern ON job_exclude_patterns (pattern_id);
```
- 패턴 테이블의 이름을 바꾸면 연결 테이블의 외래 키 참조도 `"exclude_patterns"`로 자동으로 바뀐다(실험 (c)).
- `MIGRATIONS`에 `{ version: 4, statements: V4 }`를 더한다. `SCHEMA_VERSION`은 배열에서 계산되므로 4가 된다.

### 6.2 함수·속성
- `libraryPatternIssue(p: string): string | null` — 시그니처 유지, `#`·`;` 분기만 삭제.
- 삭제: `jobOnlyCommentLike`(export), `ExcludesEditor`의 `commentNote` 속성.
- IPC 채널·입력·응답 타입 변경 없음.

### 6.3 백업 파일
- v3에서 올리면 `rclonegui-store-pre-v4-<시각>.sqlite`. v2에서 v4로 바로 올리면 `pre-v3` 하나, v1에서 올리면 `pre-v2` 하나만 생긴다. `pre-v` 백업은 자동으로 지우지 않는다(`src/main/store/app-db.ts:10`).

## 7. 예외 · 엣지 케이스
- **이관 실패**: 트랜잭션이 롤백되어 v3 데이터가 그대로 남고, 앱은 DB를 닫고 오류를 던진다. 다음 실행에서 다시 시도한다. `pre-v4` 백업은 남는다.
- **이전 버전 앱으로 되돌리기**: v3 앱은 v4 DB를 `STORE_ERROR` "더 새 버전 앱이 만든 데이터입니다…"로 거부하고 DB를 바꾸지 않는다. 복구 수단은 `pre-v4` 백업이며, 이관 뒤에 바꾼 내용은 백업에 없다.
- **v1에서 올릴 때**: V2가 `#`·`;` 시작 패턴과 앞뒤 공백 패턴을 버린다. 배포된 정의라 그대로 두며 한계로 남긴다. 버린 패턴은 `pre-v2` 백업에만 있다.
- **공용과 작업 전용에 같은 `#` 패턴**: `mergeExcludePatterns`가 하나만 남긴다. 공용이 코드포인트 순으로 먼저 온다.
- **기존 작업 전용 `#`·`;` 패턴**: 그대로 두고 계속 적용한다. 자동으로 옮기지 않는다.
- **앞에 공백이 있는 입력**(`"  #a"`): 정규화로 `#a`가 되어 저장된다. 지금은 거부된다.
- **`#`이나 `;` 한 글자**: 보통 패턴으로 저장된다.
- **연결을 바꾼 작업의 비교 결과**: 기존 규칙대로 다시 비교해야 실행할 수 있다. 이번에 바꾸지 않는다.

## 8. 수용 기준 (AC-n)
- **AC-1 (FR-1·2)**: 작업 2개·패턴 2개·연결 3행이 있는 v3 **파일 DB**를 `clsSqliteDb`와 `migrateSchema`로 올리면 `{ from: 3, to: 4 }`이고, 백업 콜백이 `3`으로 한 번 불린다. 패턴 2행(id·pattern·시각)과 연결 3행이 같고, `job_exclude_patterns_pattern` 인덱스가 있으며, `PRAGMA foreign_key_check`가 빈 결과다.
- **AC-2 (FR-1·2)**: AC-1의 DB에서 `#a`·`;a` INSERT는 성공하고 ` a`, `a `, `a\rb`, 빈 값은 실패한다. 쓰는 패턴 삭제는 실패하고(RESTRICT), 작업을 지우면 그 연결만 지워진다(CASCADE).
- **AC-3 (FR-3)**: v4 이관 도중 문장 하나가 실패하면 오류를 던지고, `user_version`은 3, 패턴 2행·연결 3행이 그대로다. 임시 테이블(`*_v4`)이 남지 않는다.
- **AC-4 (FR-2)**: v1과 v2(연결 있음)에서 v4까지 한 번에 올라간다. v2의 패턴·연결은 보존되고, v1은 V2 규칙대로 `#`·`;`·앞뒤 공백 패턴만 빠진다. 백업 콜백은 각각 시작 버전으로 한 번 불린다.
- **AC-5 (FR-4)**: `libraryPatternIssue("#a")`·`(";a")`는 `null`, `zExcludeCreateInput`은 `"  #a"`를 `#a`로 받고, `clsExcludeStore.create("#a")`가 저장된다. 빈 값·제어문자·513자·앞뒤 공백 거부는 유지된다.
- **AC-6 (FR-5)**: 공용에서 온 `#a`·`;b`가 `resolveEffectiveExcludes`의 `fileContent`에 `- #a`·`- ;b` 줄로 들어간다.
- **AC-7 (FR-5)**: 실제 rclone·임시 폴더에서 공용 `#recycle/**`를 연결한 작업을 비교·실행하면 `#recycle/` 아래 파일만 빠지고 나머지는 전송된다. 대상에만 있는 `#recycle/` 아래 파일은 sync가 지우지 않는다(`pnpm run test:int`).
- **AC-8 (FR-4·6)**: E2E에서 공용 목록에 `#` 시작 패턴을 추가하면 오류 없이 선택된 상태로 보이고, 작업 전용 입력란에 `#keep`을 넣어도 안내가 없다. 콘솔 오류 0건.
- **AC-9 (FR-6)**: `rg -n "jobOnlyCommentLike|commentNote" src tests docs/code-asset-index` 결과가 0건이다.
- **AC-10 (FR-3)**: E2E에서 v2 저장소로 시작한 앱이 `user_version` 4로 올라가고 `pre-v3-` 백업과 작업이 남는다.
- **AC-11 (FR-7)**: §3.5 문서에 금지 설명이 남지 않고, CHANGELOG `## [Unreleased]`에 허용 사실과 이전 버전에서 열리지 않는다는 사실이 있다.
- **AC-12 (NFR)**: `pnpm run check`, `pnpm run format:check`, `pnpm run test:int`, `pnpm run test:e2e`, `pnpm run build:win`이 통과한다. V1~V3·`migrateSchema`·`command-builder.ts`·`run-service.ts` diff 0줄, `package.json` 의존성 diff 0줄.

## 9. 가정과 리스크
### 9.1 이관 방식 실험 (2026-12-28)
환경: node v24.22.2, sqlite 3.53.4, `:memory:` DB와 원시 `DatabaseSync`, V1~V3 실제 DDL, jobs 2·patterns 2·links 3.
| 방식 | 결과 | 판단 |
| :--- | :--- | :--- |
| (a) V2처럼 패턴 테이블만 DROP/RENAME | `FAIL at: DROP TABLE exclude_patterns \| FOREIGN KEY constraint failed \| errcode 1811`, 롤백·연결 3 보존 | 폐기 |
| (a0) (a)와 같고 연결 0개 | 성공 | 연결 없는 DB로만 시험하면 결함을 놓친다 |
| (b) (a) + `defer_foreign_keys=ON` | `FAIL at: COMMIT \| FOREIGN KEY constraint failed \| errcode 787`, 롤백. COMMIT 직전 `foreign_key_check`는 `[]` | 폐기 |
| **(c) 연결 테이블도 재생성, 외래 키는 `exclude_patterns_v4`를 참조** | COMMIT ok, 연결 3 유지, `foreign_key_check` `[]`, `integrity_check` ok, `#a`·`;a` INSERT 성공, ` a` 실패, RESTRICT·CASCADE 정상 | **채택** |
| (c2) (c)와 같고 외래 키가 `exclude_patterns`를 참조 | (a)와 같은 오류 1811 | 폐기 |
| (d) 트랜잭션 밖에서 `foreign_keys=OFF` 뒤 (a) | 성공 | 폐기: `migrateSchema`를 고치고 외래 키를 트랜잭션 밖에서 꺼야 함 |
| (e) 트랜잭션 안에서 `foreign_keys=OFF` | 무시되어 (a)와 같이 실패 | 폐기 |

### 9.2 결정
- **intent D-01**: 필요하다고 판정해 승격 / 폐기 대안: 작업 전용 패턴으로 계속 우회.
- **intent D-02**: 앞뒤 공백 금지 유지. 입력 정규화가 공백을 지우므로 풀어도 넣을 수 없다 / 폐기 대안: 함께 해제.
- **intent D-03**: 마이그레이션은 v4. INBOX 원문의 "v3"는 INT-008이 작업 그룹에 이미 썼다.
- **S-1**: 이관은 §9.1 (c). `statements` 배열만으로 되고 `migrateSchema`와 버전별 한 트랜잭션 규칙을 바꾸지 않는다.
- **S-2**: `jobOnlyCommentLike`·`commentNote`를 제거한다. 공용으로 옮길 수 있게 되어 안내가 틀린 말이 된다 / 폐기 대안: 문구만 수정.

### 9.3 가정·미확인
- 앱은 Electron 45.0.0이다. 실행 파일 문자열상 Node 24.22.0·SQLite 3.53.4이며, Electron 런타임에서의 이관은 아직 실행하지 않았다 → AC-10으로 확인한다.
- 실제 파일 DB(WAL)와 `clsSqliteDb.transaction` 경로는 미확인 → AC-1·AC-3으로 확인한다.
- v1·v2에서 v4까지의 연속 이관은 미확인 → AC-4로 확인한다.
- rclone v1.75.1에서 `- ` 접두사 줄은 `#`·`;` 시작 패턴을 유지하고(`docs/knowhow/rclone-notes.md:282-285` #47, `docs/works/WORKS_HISTORY.md` TASK_026), 1.65.0도 파일 해석이 같다(`docs/knowhow/rclone-notes.md:312-315` #57). `#recycle/**`처럼 `/**`가 붙은 패턴의 실제 동작은 미확인 → AC-7로 확인한다.

### 9.4 리스크
- **R-1 사용자 데이터 이관**: 연결이 있는 DB에서만 드러나는 실패가 있다(§9.1 (a0)). AC-1을 연결 3행으로 고정하고 먼저 작성한다.
- **R-2 되돌리기 불가**: v4 DB는 이전 버전 앱에서 열리지 않는다. CHANGELOG에 알리고 `pre-v4` 백업을 복구 수단으로 둔다.
- **R-3 E2E 되돌리기 도우미**: `f_DowngradeToV2`(`tests/e2e/migration.spec.ts:59-74`)는 v3 변경만 되돌린다. v4 변경도 되돌리지 않으면 v2가 아닌 구조로 시험하게 된다.

### 9.5 인계 충실성 대조표 (11범주)
| 범주 | intent 기록 위치 | spec 반영 | plan 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `- 원 요구:` | §1 | §2 머리말 | 기록 |
| ② 문제·영향 | `## 문제` | §1·§2 | §5 | 기록 |
| ③ 제안 결과 | `## 제안 결과` | §4·§8 | §3 | 기록 |
| ④ 영향 시스템·`경로:라인` | `## 영향`·`- 참조:` | §3 | §2 | 기록 |
| ⑤ 제약·금지·불변 계약 | `## 제약` | §5·§7 | §5 | 기록 |
| ⑥ 결정·근거·폐기 대안 | `- D-01`~`D-03` | §9.1·§9.2 | §5 | 기록 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` | §2 | §5 | 기록 |
| ⑧ 용어·표기·기각 접근 | `- D-01`~`D-03` 폐기 대안 | §6·§9.1 | §5 | 기록 |
| ⑨ 환경·재현 | `- 환경·재현:` | §5·§9.1·§9.3 | §2·§4 | 기록 |
| ⑩ 미확정·가정 | `## 제약`(미확인), 질문 없음 | §9.3·§10 | §5 | 기록 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:` | §1·§9.4 | §2 Step 1·§6 | 기록 |

- 모의 독해: 통과 — 새 세션이 spec·plan만으로 Step 1의 실패 테스트, 확정된 V4 문장, 바꿀 파일과 검증 명령을 찾아 시작할 수 있다.

## 10. 미해결 질문 (Open questions)
- 없음
