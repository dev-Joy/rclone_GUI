# AGENTS.md — rcloneGUI

rclone을 감싼 Windows용 폴더 비교·동기화 데스크톱 앱. Electron + electron-vite + React + TypeScript.
사람과 AI 에이전트가 같은 규칙으로 작업한다.

## 0. 에이전트 지침

- 답변은 한국어로 한다.
- 같은 내용을 반복하지 않는다. 반복하게 되면 멈추고 다시 진행한다.
- 실행 환경(Windows Command, Windows PowerShell, Linux/WSL)을 확인하고 그에 맞게 실행한다. 프로젝트 명령은 2장을 따른다.

## 1. 안전 규칙 (예외 없음)

1. rclone은 `spawn`/`execFile(rcloneExe, args[], { shell: false })`로만 실행한다. 명령 문자열 조립과 `shell: true` 금지. `schtasks.exe`(`%SystemRoot%\System32` 절대 경로)·`powershell.exe`도 같은 규칙이며, 사용자 문자열(작업 이름·경로)은 인자에 넣지 않는다(OS 예약의 exe 경로는 작업 XML 본문에만). remote 설정 쓰기(create·update)는 옵션 값이 명령줄에 나오지 않도록 짧게 띄운 `rclone rcd`에 HTTP 본문으로만 보낸다: `--rc-addr 127.0.0.1:0`, 인증 토큰은 실행마다 새로 만들어 환경 변수(`RCLONE_RC_USER`·`RCLONE_RC_PASS`)로만, `--rc-no-auth`·웹 GUI·파일 서비스 금지, 호출은 `config/create`·`config/update`·`core/quit`만(`config/get`·`config/dump` 금지), 흐름이 끝나면 바로 종료한다. 예외: remote 이름 변경에 한해 이름 변경 전용 세션 모듈 한 곳에서만 대화형 `rclone config`를 stdin으로 조작한다(인자는 `config --ask-password=false [--config <경로>]`뿐이고 `ALLOWED_COMMANDS`에 `config`를 넣지 않는다). 조건: (1) 예상한 질문이 출력된 것을 확인한 뒤 한 줄씩 보내고 예상과 다르면 더 보내지 않고 입력을 닫는다. 새 이름을 보낸 뒤에는 앱이 rclone을 강제 종료하지 않고 스스로 끝나기를 기다린다(저장 중 강제 종료는 rclone.conf를 잃을 수 있음) (2) 보내는 입력은 메뉴 `r`, 옛 이름, 새 이름, 종료 `q`뿐이다 (3) 시작 전에 새 이름이 쓰이지 않는지 확인하고, 숫자로만 된 이름은 옛 이름·새 이름 모두 막는다 (4) 끝나면 remote 목록을 다시 읽어 옛 이름이 없고 새 이름이 있을 때만 작업·북마크를 바꾼다(DB 갱신에 실패하면 같은 방식으로 이름을 되돌린다) (5) 출력 원문은 로그·IPC·fixture에 남기지 않고 시간 제한을 둔다 (6) 실측을 통과하지 못한 rclone 버전·환경에서는 이 기능을 끈다. 실측 probe(`rclone-probes.mjs`의 이름 변경 묶음)는 임시 conf와 가짜 값으로만 같은 명령을 쓴다.
2. 실제 전송(`--dry-run` 없는 sync/copy)은 `run-service.ts`의 `spawnTransfer` 한 곳에서만 시작한다. 수동 실행은 비교 계획 토큰과 확인한 삭제 수, 자동 실행은 같은 실행 안에서 새로 만든 비교 결과와 자동 조건(삭제가 있으면 `allowDeletes` 켜짐·`autoMaxDeletes` 이하·대량 아님·사전 확인 켜짐) 없이는 시작하지 않는다. 삭제가 있는 sync는 직전에 사전 확인 dry-run을 거친다(수동에서 작업 옵션으로 끄면 `--max-delete`가 백스톱). 백업 폴더가 있는 sync는 미리보기·사전 확인·실제 실행에 같은 `--backup-dir`를 주고, remote 대상은 `backend features`의 Move가 true일 때만 실행한다(삭제 한도는 그대로 계획 삭제 수). Windows 작업 스케줄러가 띄운 OS 예약(`--run-job <id>`, 헤드리스)도 `os-run-queue.ts`에서 `runs.startAuto(id, "os-scheduler")`만 거친다(자동 실행과 같은 조건, 별도 전송 경로 없음).
3. 위험 옵션(`--delete-excluded`, `--no-check-dest`, `--max-delete -1`, `--dump*`, 백업 없는 `--ignore-errors`)은 `command-builder.ts`의 차단 목록을 거친다.
4. 테스트·예제·로그에 실제 사용자 경로(`E:\…`, `\\wsl.localhost\…`, `GDRIVE-…`)와 rclone.conf 내용을 넣지 않는다. 테스트는 임시 폴더만 쓴다.
5. renderer에서 Node API를 쓰지 않는다. `contextIsolation`과 `sandbox`를 끄지 않는다.
6. rclone.conf는 경로로만 넘긴다. 앱 코드에서 열어 읽거나 기록에 남기지 않는다. 예외: remote 수정 화면은 `rclone config redacted <name>` 출력에서 비밀 아닌 값만 쓴다(main이 providers의 `IsPassword`·`Sensitive` 옵션과 `token`을 한 번 더 버리고, 원문은 로그·IPC·fixture에 남기지 않는다). `config show`·`config dump`는 쓰지 않는다.

## 2. 명령

- Node·pnpm은 Windows와 WSL 양쪽에 있다. `node_modules`는 설치한 OS용 바이너리(Electron·oxlint·oxfmt·rolldown)를 받으므로 `pnpm install`한 환경에서 명령을 실행한다. Windows GUI·작업 스케줄러가 필요한 명령(`test:e2e`, `build:win`, `smoke:installer`, schtasks 프로브)은 Windows PowerShell에서 실행한다.
- 패키지 매니저는 pnpm이다 (`pnpm-lock.yaml`). npm · yarn · bun으로 설치하지 않는다.
- `pnpm install` — 의존성 설치. 끝나면 `postinstall`이 Electron 실행 파일을 내려받는다
- `pnpm run dev` — 개발 실행
- `pnpm run check` — typecheck + lint(oxlint, eslint) + 단위 테스트 (커밋 전 필수, 포맷 검사는 포함 안 됨)
- `pnpm run format` — oxfmt로 포맷 (`pnpm run format:check`는 검사만)
- `pnpm run test:int` — 실제 rclone으로 통합 테스트 (rclone이 없으면 이유를 출력하고 건너뜀)
  - GCS 수용 테스트: `RCLONEGUI_TEST_GCS_CONFIG`·`RCLONEGUI_TEST_GCS_REMOTE`·`RCLONEGUI_TEST_GCS_BUCKET`이 모두 있을 때만 돈다(없으면 이유 출력 후 skip). 규칙은 4.8
  - Google Drive 수용 테스트: `RCLONEGUI_TEST_DRIVE_REMOTE`를 실행 명령에서 줄 때만 돈다(영구 등록하지 않음). `RCLONEGUI_TEST_DRIVE_CONFIG`는 선택(없으면 rclone 기본 conf). 규칙은 4.8
  - `RCLONEGUI_TEST_RCLONE` — 테스트에 쓸 rclone 경로, `RCLONEGUI_TEST_WSL=1` — WSL 경로 테스트 실행
- `pnpm run test:e2e` — `out/` 빌드 후 Playwright Electron E2E. Windows GUI 세션이 필요하고, rclone이 없으면 비교·복사 테스트만 건너뜀
- `pnpm run build` — `out/`에 빌드, `pnpm start`로 빌드본 실행
- `pnpm run build:win` — Windows 설치 파일(NSIS x64, 사용자 단위)을 `dist/`에 만든다. 설정은 `electron-builder.yml`
- `pnpm run dist` — `build:win`과 같음(호환용 이름)
- `pnpm run smoke:installer` — 설치본을 임시 폴더에 설치·실행·제거하고 asar 구성·바로가기·데이터 보존·OS 예약(등록·`--run-job` 직접 실행·제거 뒤 정리)·fuses를 확인. `-- --login-item`이면 로그인 항목까지 확인. 작업 스케줄러에 `\rcloneGUI\` 예약이 있으면 중단한다
  - `RCLONEGUI_OS_SCHEDULER_TEST=1` — 설치 스모크 전용. 임시 프로필(`RCLONEGUI_USER_DATA`)에서도 OS 예약을 허용한다(설치본은 시작 때 DB에 없는 `\rcloneGUI\` 예약을 지우므로 실제 예약이 있는 PC에서 쓰지 않는다)
- `node scripts/probes/rclone-probes.mjs` — rclone 동작 확인. 임시 폴더만 쓰고 결과를 `tests/fixtures/rclone/`에 저장 (rclone을 올릴 때마다 재실행)
- `node scripts/probes/schtasks-probes.mjs [--quick]` — Windows 작업 스케줄러 동작 확인. `\rcloneGUI-probe\` 작업만 만들고 지우며 결과를 `tests/fixtures/schtasks/`에 저장
- `node scripts/dev/make-icon.mjs` — `build/icon.ico` 재생성(외부 이미지 없이 도형만 그림)
- `node scripts/dev/drive-app.mjs [--dev|--exe <설치본> [--login-item] [--os-schedule]]` — 빌드본·개발 서버·설치본을 임시 userData로 띄워 조작하는 확인 도구(`--os-schedule`은 설치 스모크가 준다)

설치본은 코드 서명이 없다. 설치본에는 `out/`과 운영 의존성(zod)만 들어간다 (소스 · 테스트 · 문서 · 하네스 제외).
사용자 데이터(`%APPDATA%\rcloneGUI`)는 제거해도 보존한다. 로그인 항목과 작업 스케줄러의 `\rcloneGUI\` 예약은 제거할 때 지운다(`build/installer.nsh`, 업데이트 설치 제외).

## 3. 구조

- `src/main` — rclone 실행(`rclone/`), 출력 파서(`parsers/`), 저장소(`store/`, SQLite — `node:sqlite`는 `sqlite-db.ts`에서만), 서비스(`services/`: 비교·실행·스케줄러·리모트·제외 패턴, OS 예약 `os-scheduler.ts`(schtasks 등록 수명주기)·`os-run-queue.ts`(헤드리스 대기열·재시도·시간 제한)), IPC 핸들러(`ipc/`), 시작 인자(`launch-args.ts`: `--hidden`·`--run-job`)
- `src/preload` — contextBridge 브리지 (`window.rclonegui`)
- `src/renderer` — 화면 진입점 (`index.html`, `main.tsx`, `env.d.ts`)
- `src/components` — 공용 컴포넌트 `ZBC*`와 `ZBC.css`, `themes/`
- `src/pages` — 페이지·레이아웃 컴포넌트와 `*.module.css`
- `src/stores`, `src/lib` — 화면 상태(zustand)와 화면용 도우미
- `src/shared` — 타입·IPC 계약·zod 스키마 (Node·DOM 의존 금지)
- `tests/unit`, `tests/integration`, `tests/e2e`, `tests/fixtures` — fixtures는 실험 스크립트로 받은 실제 rclone·schtasks 출력. `tests/integration/gcs-acceptance.test.ts`·`drive-acceptance.test.ts`는 외부 remote 수용 테스트, `remote-acceptance.ts`는 그 도우미(4.8)
- `playwright.config.ts` — Electron E2E 설정(10장)
- `docs/guide` — 신규 파일 작성 가이드 (`File.tsx.guide`, `File.module.css.guide`)
- `docs/knowhow/rclone-notes.md`, `docs/knowhow/windows-task-scheduler-notes.md`, `docs/CHANGELOG.md`, `docs/works/`
- `docs/specs/MVP_SPEC.md` — 설계 기준과 구현 반영 표, `docs/intent/` — intent·spec·plan, `docs/code-asset-index/` — 공통 자산 인덱스
- `scripts/probes` — rclone·작업 스케줄러 동작 실험, `scripts/dev` — 확인·설치 스모크·아이콘 도구(2장)
- `@/`는 어느 프로세스에서나 `src`를 가리킨다 (`electron.vite.config.mts`, `tsconfig.*.json`, `vitest.config.mts`)

## 4. 코드 컨벤션

### 4.1 공통

- TypeScript strict. 외부 입력은 `unknown`으로 받아 zod로 파싱한다.
- 포맷(공백 4칸·큰따옴표)과 import 규칙(`@/`, `../` 금지)은 10장의 도구가 강제한다. 같은 폴더와 하위 폴더만 `./`를 쓴다 (예: `./sub/x`).
- 파일명 kebab-case, 컴포넌트 `PascalCase.tsx`, 훅 `useXxx`, 단위·통합 테스트 `*.test.ts`, E2E `*.spec.ts`.
- 식별자와 커밋 타입은 영어, 주석·UI 문구·문서는 한국어.
- UI 문구는 일어날 일을 쓴다: "동기화" 대신 "대상에 12개 복사, 3개 삭제".

### 4.2 이름 접두사

- type `typ`, interface `itf`, class `cls` 접두사(예: `typRow`, `itfProps`, `clsRunner`)는 ESLint가 강제한다.
- `f_`는 파일·함수 안에서만 쓰는 함수에 붙인다 (예: `f_ParseLine()`). export하는 함수와 클래스 메서드에는 붙이지 않는다.
- 이벤트 핸들러는 `h_` 접두사 (예: `h_Submit()`).
- React 훅(`use*`)과 컴포넌트는 React 규칙을 따른다.

### 4.3 신규 파일

- TypeScript/React 파일(화면 컴포넌트와 main·preload·shared 모듈)은 `docs/guide/File.tsx.guide`, 페이지·레이아웃 CSS Module은 `docs/guide/File.module.css.guide`의 구조와 작성 스타일을 따른다.
- 상단 JSDoc에 파일·컴포넌트 설명과 `@author dev-Joy YYYY-MM-DD`를 적는다.
- import는 `External imports`, `Internal imports` 섹션으로 나눈다.
- Props가 있는 컴포넌트는 기본값을 `propsDefault` 객체로 정의한다.
- 컴포넌트 내부는 주석으로 섹션을 나눈다: `hook & state 변수 선언`, `Effect (부수 효과)`, `내부 변수 (_V)`, `이벤트 핸들러 및 내부 함수`.

### 4.4 공용 컴포넌트 (`src/components/`)

- 이름은 `ZBC` 접두사 (예: `ZBCButton`, `ZBCInput`).
- CSS는 `src/components/<ComponentName>.css`에 쓰고 `src/components/ZBC.css`에서 `@import`한다.
- 테마 변수는 `src/components/themes/`에 쓴다 (예: `default.css`).
- 최상위 className은 `zbc`(공통) + `zbc<Name>`을 함께 준다. `<Name>`은 `ZBC`를 뺀 이름이다 (예: `ZBCButton` → `className="zbc zbcButton"`).
- 내부 DOM의 className은 모두 `zbc<Name>` 접두사를 쓴다 (예: `zbcButtonIcon`). Wrapper DOM이 필요하면 `zbc<Name>Wrapper`로 만든다.

### 4.5 페이지·레이아웃 컴포넌트 (`src/pages/`)

- CSS는 컴포넌트와 같은 위치에 `<컴포넌트>.module.css`로 만든다. CSS 안에서도 중첩 블록은 들여쓴다.
- 최상위 className은 컴포넌트명과 같게 하고, 내부 DOM은 접두사 없이 쓴다 (예: `HomePage` 안의 `title`, `content`, `footer`).
- CSS Cascade Layers: 페이지는 `@layer pages { ... }`, 레이아웃은 `@layer layouts { ... }` (순서: base < components < layouts < pages). 공용 컴포넌트 클래스(`.zbcXxx`)를 덮어쓸 때는 `:global()`을 쓴다.

### 4.6 main · IPC · 파서

- IPC 채널과 타입은 `src/shared/ipc-contract.ts`에만 정의한다.
- IPC 응답은 `{ ok: true, data } | { ok: false, error: { code, message } }`. 예외를 그대로 넘기지 않는다.
- rclone 출력 파서는 순수 함수로 만들고 `tests/fixtures`의 실제 출력으로 테스트한다.

### 4.7 E2E (`tests/e2e/`)

- `@playwright/test`의 `_electron`으로 `out/` 빌드본을 띄운다(`pnpm run test:e2e`가 빌드까지 한다).
- 임시 userData(`RCLONEGUI_USER_DATA`)·임시 `RCLONE_CONFIG`·`RCLONEGUI_E2E=1`을 쓰고, 실제 사용자 폴더·remote에 접근하지 않는다.
- 화면 조작은 역할·이름·id(`#job-name` 등)로 하고, 확인 창은 `getByRole("dialog")`로 범위를 좁힌다.
- 테스트마다 renderer 콘솔 오류 0건을 확인한다. rclone이 필요한 테스트는 없으면 이유와 함께 skip한다.

### 4.8 통합·수용 테스트 (`tests/integration/`)

- 실행 환경은 `run-harness.ts`(`makeEnv`·`waitFinished`)를 재사용한다.
- 외부 remote 테스트는 환경 변수로 받은 저장소 밖 테스트 전용 rclone.conf와 `rclonegui-test-`로 시작하는 remote·버킷만 쓴다(그 외 이름은 거부). 실행마다 고유 하위 경로를 쓰고 afterAll에서 정리하며, 버킷 루트는 지우지 않는다.
- 예외: Google Drive 수용 테스트(`drive-acceptance.test.ts`)는 `RCLONEGUI_TEST_DRIVE_REMOTE`로 명시한 drive 형식 remote 하나와 기본 rclone.conf를 쓸 수 있다. 시작할 때 remote 종류가 drive인지 확인하고, 쓰기·삭제는 `rclonegui-test-it/rclonegui-it-<시각>-<난수>/` 아래만 하며 정확히 그 형식인 경로만 지운다(`rclonegui-test-it`과 Drive 루트는 지우지 않음).
- 출력·테스트 이름·fixture에 remote·버킷 이름과 키·conf 경로를 남기지 않는다.

## 5. 작업 원칙

- **Surgical Changes**: 요청된 부분만 수정하고 나머지는 그대로 둔다.
- **제3자 오픈소스 고지**: 외부 오픈소스 라이브러리·폰트(무료 포함)를 새로 들이면 루트 `THIRD_PARTY_NOTICES.md`에 기록한다 (라이선스 의무 이행).

## 6. 완료 기준 (변경마다)

- [ ] `pnpm run check` 통과
- [ ] `pnpm run format:check` 통과
- [ ] 빌더·파서·안전 로직을 바꿨다면 테스트 추가, `pnpm run test:int` 통과
- [ ] 화면·패키징을 바꿨다면 `pnpm run test:e2e` 통과(콘솔 오류 0), `pnpm run build:win` 성공
- [ ] 사용자에게 보이는 변경은 `docs/CHANGELOG.md`에 한 줄
- [ ] 새로 알게 된 rclone 동작은 `docs/knowhow/rclone-notes.md`에 기록
- [ ] `docs/works/` 작업 내역 기록 (7장)

## 7. 작업 내역 (`docs/works/`)

- `WORKS.md` — 일일 요약. 하루 작업을 `[YYYY-MM-DD] : 요약` 한 줄로 기록. 새 요청 시 먼저 읽어 맥락을 파악한다 (답변 본문에는 출력하지 않음).
- `WORKS_HISTORY.md` — 상세 기록. `[TASK_NNN] : (YYYY-MM-DD) [변경 요약]` 형식. 같은 기능을 다시 고치면 이전 기록을 갱신한다.
- 오류는 `WORKS_HISTORY.md` Error 섹션에 기록하고, 해결하면 작업 ID와 연결한다. 3개 이상 쌓이면 요약해 압축한다.

## 8. 커밋

- Conventional Commits: feat, fix, test, docs, refactor, chore
- 한 커밋에 한 가지 변경. 실험용 임시 코드는 커밋하지 않는다.

## 9. 노하우 기록 형식

- `rclone-notes.md`: 날짜 · rclone 버전 · OS · 명령 · 결과 · 앱에 준 영향

## 10. 도구로 강제하는 규칙

- oxfmt(`.oxfmtrc.json`): 공백 4칸, 큰따옴표, 줄바꿈 LF (md 파일은 포맷 대상 아님)
- `.gitattributes` · `.editorconfig`: 모든 텍스트 파일 줄바꿈 LF (`*.bat`·`*.cmd`·`*.ps1`만 CRLF, `tests/fixtures/`는 원본 보존)
- oxlint(`.oxlintrc.json`): `no-explicit-any`, 훅 규칙, 상위 폴더 상대 경로 import 금지(`@/` 사용), 화면 코드의 Node·Electron·main import 금지, shared의 Node import 금지
- ESLint(`eslint.config.mjs`): oxlint에 없는 두 가지만 — `shell: true` 금지, `typ`/`itf`/`cls` 접두사
- Playwright(`playwright.config.ts`): Electron E2E는 `tests/e2e/**/*.spec.ts`만, worker 1, 120초 제한
- electron-builder(`electron-builder.yml`): NSIS x64 사용자 단위, asar, 언어 팩 ko·en-US, `dist/` 산출
- 단위 테스트: 차단 목록의 옵션이 생성 결과에 나오지 않는다 (`tests/unit/command-builder.test.ts`)
- 단위 테스트: `node:sqlite` import는 `src/main/store/sqlite-db.ts` 하나뿐이다 (`tests/unit/shared-boundary.test.ts`)
- `f_`·`h_` 접두사와 4.3~4.5 규칙은 도구로 강제하지 않으므로 리뷰에서 확인한다.
