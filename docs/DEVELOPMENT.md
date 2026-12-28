# rcloneGUI 개발 문서

앱을 소스에서 실행·테스트·패키징하는 방법입니다. 사용 방법은 [사용 설명서](USER_GUIDE.md)를 보세요.

- Electron 45 + electron-vite 6 + React 19 + TypeScript 5.9
- rclone CLI 최소 1.65.0 (개발·검증 환경: 1.75.1)
- Windows 11 x64, 사용자 단위 NSIS 설치본

## 1. 요구 사항

- Windows 11 x64
- Node 24 (개발 환경: 24.20.0)
- pnpm (`pnpm-lock.yaml` 사용, npm·yarn·bun으로 설치하지 않음)
- rclone 1.65.0 이상(통합·E2E 비교 테스트에 필요, 없으면 건너뜀)
- `node_modules`는 설치한 OS용 실행 파일을 받으므로 `pnpm install`한 환경에서 명령을 실행합니다. E2E·설치 파일
  만들기·설치 스모크·작업 스케줄러 실측은 Windows PowerShell에서 합니다.

```powershell
git clone https://github.com/dev-Joy/rclone_GUI.git
cd rclone_GUI
pnpm install
```

`postinstall`이 Electron 실행 파일을 내려받습니다.

## 2. 명령

| 명령 | 하는 일 |
| :--- | :--- |
| `pnpm run dev` | 개발 실행(HMR) |
| `pnpm run build` | `out/`에 운영 빌드 |
| `pnpm start` | 빌드본 미리보기 |
| `pnpm run check` | typecheck + lint(oxlint, ESLint 2규칙) + 단위 테스트 |
| `pnpm run test` | 단위 테스트(Vitest) |
| `pnpm run test:int` | 실제 rclone 통합 테스트(임시 폴더, rclone 없으면 skip). GCS 수용 테스트는 환경 변수가 있을 때만([6장](#6-gcs-수용-테스트)) |
| `pnpm run test:e2e` | 빌드 + Playwright Electron E2E(Windows GUI 세션 필요) |
| `pnpm run format` / `format:check` | oxfmt로 포맷 / 검사만 |
| `pnpm run build:win` | NSIS x64 설치 파일을 `dist/`에 만든다 |
| `pnpm run dist` | `build:win`과 같음(호환용 이름) |
| `pnpm run smoke:installer` | 설치본을 임시 폴더에 설치·실행·제거하고 데이터 보존을 확인 |
| `node scripts/probes/rclone-probes.mjs` | rclone 동작 실측(임시 폴더만, fixture 갱신) |
| `node scripts/probes/schtasks-probes.mjs` | Windows 작업 스케줄러 동작 실측(`\rcloneGUI-probe\`만 쓰고 지움, fixture 갱신) |
| `node scripts/dev/make-icon.mjs` | `build/icon.ico` 재생성(도형만 그림) |
| `node scripts/dev/drive-app.mjs [--dev\|--exe <설치본>]` | 빌드본·개발 서버·설치본을 임시 userData로 띄워 조작 확인 |

`pnpm run check`에는 포맷 검사가 포함되지 않습니다. 커밋 전에 `pnpm run format:check`도 실행하세요.
oxlint는 correctness=error, suspicious=warn과 React 19·Hooks·a11y·Vitest 규칙을 쓰고, ESLint는
oxlint에 없는 두 규칙(`shell: true` 금지, `typ`/`itf`/`cls` 접두사)만 검사합니다.
oxlint type-aware 검사는 TypeScript 7+와 `oxlint-tsgolint`가 필요해 MVP에서는 쓰지 않습니다.

## 3. E2E

```powershell
pnpm run test:e2e
```

- `tests/e2e/smoke.spec.ts`: 창·preload API, 새 작업 저장, 재시작 후 유지
- `tests/e2e/compare-copy.spec.ts`: 임시 폴더 비교 → 복사 확인 창 → 대상 파일 → 이력
- `tests/e2e/excludes.spec.ts`: 공용 제외 패턴 추가·선택·수정 확인
- `tests/e2e/job-list.spec.ts`: 작업 목록 표시, 목록에서 실행(삭제 확인 창), 전체 범위 빈 폴더 복사
- `tests/e2e/migration.spec.ts`: 예전 JSON 저장소를 SQLite로 이전
- `tests/e2e/remote-bookmarks.spec.ts`: 리모트 북마크 추가·연결 테스트, 편집기에서 폴더 탐색
- `tests/e2e/schedule.spec.ts`: 요일·시각 예약 저장과 목록 요약, Windows 작업 스케줄러 선택지 비활성·이유
- `tests/e2e/empty-dirs.spec.ts`: 빈 폴더를 만들 수 없는 리모트(임시 conf의 memory) 대상의 편집기 경고·비교 안내·실행 버튼,
  파일만 범위 동기화의 빈 폴더 삭제
- `RCLONEGUI_USER_DATA`를 임시 폴더로, `RCLONEGUI_E2E=1`로 트레이 없이 실행하며,
  `RCLONE_CONFIG`도 빈 임시 파일로 두어 실제 remote 설정을 읽지 않습니다.
- 콘솔 오류 0건을 확인합니다. rclone이 없으면 비교·복사 테스트만 skip됩니다.
- 잠금 화면·원격 세션 연결 끊김 상태에서는 Electron 창 테스트가 실패할 수 있습니다.

## 4. 설치 파일과 설치 스모크

```powershell
pnpm run dist
pnpm run smoke:installer
# 로그인 시 시작 항목까지 확인하려면(사용자 HKCU Run 값을 잠시 씀)
pnpm run smoke:installer -- --login-item
```

`smoke:installer`는 다음을 확인합니다.

- `dist\rcloneGUI-Setup-<버전>.exe`를 임시 폴더에 사용자 단위 무인 설치
- 설치 폴더·제거 프로그램·바로가기·Uninstall 키
- `app.asar`에 `out/`, `package.json`, 운영 의존성(`zod`)만 포함(소스·테스트·문서 제외)
- 언어 팩 `ko`·`en-US`, 트레이 아이콘 포함
- 임시 userData로 실행, 설치본 `drive-app` 스모크 통과
- Windows 작업 스케줄러 예약(`drive-app --os-schedule`): 편집기에서 등록 → 예약 XML 확인 → 앱 예약으로
  바꾸면 삭제, 설치 exe를 `--run-job`으로 직접 실행(창 없음·종료 코드·이력), 앱이 켜져 있을 때 넘기기
- fuses: `ELECTRON_RUN_AS_NODE=1`로 설치 exe를 node처럼 실행할 수 없음
- 무인 제거 후 설치 폴더·바로가기·Uninstall 키·로그인 항목·`\rcloneGUI\` 예약 없음, userData 보존
- 실제 `%APPDATA%\rcloneGUI`는 존재 여부·수정 시각만 전후 비교

이미 설치된 rcloneGUI가 있거나 실행 중이거나, 작업 스케줄러에 `\rcloneGUI\` 예약이 있으면 사용자 환경을
건드리지 않도록 중단합니다. `\rcloneGUI`로 시작하는 예약 목록은 전후가 같은지 비교합니다.
`dist\`에는 설치본 exe 하나(`rcloneGUI-Setup-<버전>.exe`)만 만들고 portable exe는 만들지 않습니다.
`.blockmap`·`latest.yml`·`builder-debug.yml`·`win-unpacked\`는 electron-builder 부산물입니다.

## 5. 구조

```text
src/main          rclone 실행·감지, 파서, 저장소(SQLite), 서비스(비교·실행·스케줄러·리모트·제외 패턴), IPC, 트레이
src/preload       contextBridge API (window.rclonegui)
src/renderer      화면 진입점
src/components    공용 컴포넌트 ZBC*와 테마
src/pages         페이지·레이아웃
src/stores        화면 상태(zustand)
src/lib           화면용 순수 도우미
src/shared        타입·zod 스키마·IPC 계약·diff/args/parser (Node·DOM 비의존)
tests/unit        Vitest 단위
tests/integration 실제 rclone(임시 폴더)
tests/e2e         Playwright Electron
scripts/probes    rclone·작업 스케줄러 동작 실측
scripts/dev       빌드본·설치본 확인 도구
docs              USER_GUIDE·DEVELOPMENT·images·specs(MVP_SPEC)·intent·knowhow(rclone-notes·windows-task-scheduler-notes)·works·CHANGELOG
```

`@/`는 어느 프로세스에서나 `src`를 가리킵니다. main·preload·shared·renderer 경계와 안전 규칙은
[`AGENTS.md`](../AGENTS.md)를 따릅니다.

## 6. GCS 수용 테스트

실제 GCS 버킷에 copy·sync·삭제·중지·빈 폴더를 확인하는 테스트입니다
(`tests/integration/gcs-acceptance.test.ts`). 아래 환경 변수 3개가 모두 있을 때만 돌고, 없으면 이유를
출력하고 건너뜁니다.

1. 테스트 전용 버킷 `rclonegui-test-<이름>`을 만들고(균일 버킷 수준 액세스), 그 버킷에만
   `Storage Object Admin` 권한이 있는 서비스 계정을 만듭니다. 버킷 수명 주기 규칙으로
   `rclonegui-it-` 접두사 객체를 1일 뒤 지우게 해 두면 정리 실패에 대비할 수 있습니다.
2. 저장소 **밖**에 테스트 전용 rclone.conf를 만듭니다(키 파일도 저장소 밖).

   ```ini
   [rclonegui-test-gcs]
   type = google cloud storage
   service_account_file = <저장소 밖 키 파일 경로>
   bucket_policy_only = true
   no_check_bucket = true
   ```

3. 환경 변수를 정하고 실행합니다.

   ```powershell
   $env:RCLONEGUI_TEST_GCS_CONFIG = "<저장소 밖 rclone.conf 절대 경로>"
   $env:RCLONEGUI_TEST_GCS_REMOTE = "rclonegui-test-gcs"
   $env:RCLONEGUI_TEST_GCS_BUCKET = "rclonegui-test-<이름>"
   pnpm run test:int -- tests/integration/gcs-acceptance.test.ts
   ```

- remote·버킷 이름이 `rclonegui-test-`로 시작하지 않거나, conf가 저장소 안·기본 위치(`%APPDATA%\rclone\rclone.conf`)에
  있으면 rclone을 부르기 전에 실패합니다.
- 실행마다 버킷 아래 고유 경로(`rclonegui-it-<시각>-<난수>`)만 쓰고 끝나면 지웁니다. 버킷 루트는 지우지 않습니다.
- 출력에는 remote·버킷 이름을 쓰지 않지만, 실패 시 오류 문구에 경로가 섞일 수 있으니 공유 전에 확인하세요.
