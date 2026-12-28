# rcloneGUI

rclone을 감싼 Windows용 폴더 비교·동기화 데스크톱 앱입니다. 왼쪽(원본)과 오른쪽(대상)의 파일을
비교해 **복사**하거나, 대상에만 있는 파일까지 정리하는 **동기화(삭제 포함)** 를 실행할 수 있습니다.
로컬 폴더, WSL의 `\\wsl.localhost\...` UNC 경로, rclone remote(Google Drive, FTP, SFTP 등)를
같은 화면에서 다룹니다.

- Electron 45 + electron-vite 6 + React 19 + TypeScript 5.9
- rclone CLI 최소 1.65.0 (개발·검증 환경: 1.75.1)
- Windows 11 x64, 사용자 단위 NSIS 설치본

> 이 앱은 rclone을 대신 실행하는 화면입니다. rclone 설정 파일(`rclone.conf`)의 인증·토큰은
> rclone이 관리하며, 앱은 설정 파일 **경로만** `--config`로 넘깁니다(파일 내용을 읽지 않음).

---

## 1. 설치

### 1.1 rclone 준비

1. rclone을 설치합니다.

   ```powershell
   winget install Rclone.Rclone
   ```

2. 새 PowerShell에서 버전을 확인합니다.

   ```powershell
   rclone version
   ```

   1.65.0 이상이어야 합니다. 앱은 수동 지정 → `PATH` → WinGet/일반 설치 경로 순으로 rclone을 찾습니다.

3. cloud remote를 쓸 때만 rclone 설정을 만듭니다. 앱의 **설정 → rclone 리모트 → 리모트 추가**에서
   rclone이 지원하는 모든 종류를 골라 만들 수 있습니다. OAuth 종류(Google Drive·OneDrive·Dropbox 등)는
   브라우저 로그인으로 이어지고, 비밀 값은 rclone에만 넘기며 앱은 저장하지 않습니다. 기존 remote는
   같은 화면에서 수정·이름 변경·삭제·재인증합니다. **이름 변경**은 그 remote를 쓰는 작업과 북마크도 새 이름으로
   함께 고치며 비밀 값을 다시 입력하지 않습니다. Windows의 rclone 정식 버전 1.65.0~1.75.1에서만 켜집니다.
   그 remote를 가리키는 다른 remote(alias·crypt 등)와, 기본 rclone.conf와 같은 파일을 따로 지정한 작업은 직접 고쳐야
   합니다. 다른 conf 파일을 지정한 작업은 그 파일의 이름이 바뀌지 않으므로 그대로 두면 됩니다.

   CLI로 만들려면:

   ```powershell
   rclone config
   ```

   remote 이름은 예를 들어 `gdrive:`처럼 정합니다(두 글자 이상, 공백·`-`로 시작·끝 금지). 앱의 경로
   입력란에는 `gdrive:백업/폴더`처럼 **remote 이름과 폴더**를 함께 씁니다(remote 루트 전체는 저장할 수
   없음). 이미 있는 한 글자 remote(`x:`)는 Windows 드라이브로 해석되어 앱에서 쓸 수 없습니다. 설정
   화면의 **이름 변경**에서 두 글자 이상 이름으로 바꾸면 쓸 수 있습니다.

### 1.2 앱 설치

`dist\rcloneGUI-Setup-0.1.0.exe`를 실행합니다.

- 사용자 단위 설치(관리자 권한 불필요), 설치 폴더 변경 가능
- 바탕 화면·시작 메뉴 바로가기 생성
- 코드 서명이 없어 **Windows SmartScreen 경고**가 뜰 수 있습니다. 배포처(이 저장소)를 확인한 뒤
  “추가 정보 → 실행”을 선택하세요.
- 제거해도 `%APPDATA%\rcloneGUI`의 작업·설정·이력·로그는 지우지 않습니다. 로그인 시 시작 항목과
  Windows 작업 스케줄러의 `\rcloneGUI\` 예약은 지웁니다(업데이트 설치 때는 그대로). 다시 설치하면 첫 실행 때
  저장된 작업대로 예약을 다시 등록합니다.
- 배포 형태는 NSIS 설치본 하나입니다. 실행 파일 위치가 바뀌면 로그인 시 시작·예약 경로가 깨지므로
  portable exe는 만들지 않습니다.

---

## 2. 첫 실행

1. 앱을 열면 상단에 rclone 상태(`rclone 사용 가능 v1.75.1` 등)가 표시됩니다.
2. rclone을 못 찾거나 버전이 낮으면 배너에서 `rclone.exe 직접 지정` 또는 `rclone 다시 찾기`를 씁니다.
3. rclone.conf가 없으면 로컬·UNC 경로만 쓸 수 있다는 안내가 뜹니다. remote를 쓰려면
   `rclone.conf 파일 고르기`로 지정하거나 상단 `설정`에서 경로를 바꿉니다.
4. 왼쪽 `+ 새 작업`을 눌러 열리는 모달에서 이름·모드·동기화 범위·원본·대상·제외 패턴(공용 패턴 선택 +
   이 작업에만 쓰는 패턴)·옵션·자동 실행 예약을 정하고 `저장`합니다.
5. 작업 화면 위쪽 `비교`로 차이를 확인합니다. 파일은 아직 바뀌지 않습니다.
6. 필요하면 `⋯` 메뉴의 `미리보기 실행`(dry-run)으로 rclone이 할 일을 확인한 뒤 toolbar의 실행 단추로
   실행합니다(단추 이름은 작업 모드에 따라 `복사: …` 또는 `동기화: …`). 확인 창(복사 작업은 `복사 실행`,
   동기화에 삭제가 있으면 삭제 확인 창)에서 체크한 뒤 시작합니다.

### 자주 쓰는 경로

| 종류 | 예 | 비고 |
| :--- | :--- | :--- |
| 로컬 | `D:\Data\백업` | `폴더 선택`으로 고를 수 있음 |
| WSL UNC | `\\wsl.localhost\Ubuntu\home\<사용자>\work` | WSL 도우미가 `/home/...`을 변환 |
| WSL `/mnt` | `\\wsl.localhost\Ubuntu\mnt\d\Data` | `D:\Data`와 같은 폴더 |
| rclone remote | `gdrive:백업/폴더` | `rclone.conf`와 remote 이름 필요 |

remote를 자주 쓰면 상단 `설정` 모달의 **리모트 북마크**에 rclone.conf의 remote 이름 + 기준 경로 + 별칭을
저장해 두세요. `연결 테스트`로 폴더가 있는지 읽기만 해서 확인하고(rclone.conf는 고치지 않음), 작업
편집기의 경로 입력에서 북마크를 고르거나 폴더를 한 단계씩 내려가며 고를 수 있습니다. 탐색·연결 테스트는
한 번에 하나만 돌고, 같은 리모트를 비교·실행하는 중이면 막힙니다(`BUSY`).

WSL 도우미를 쓰려면 WSL이 설치되어 있어야 합니다. 배포판 목록은 `wsl.exe -l -q`로 읽고,
`/mnt/<드라이브>` 경로는 Windows 드라이브 경로로도 안내합니다. WSL이 중지되어 있으면 UNC 접근이
실패할 수 있으니 배포판을 한 번 실행한 뒤 다시 시도하세요.

---

## 3. 복사와 동기화

| 모드 | 하는 일 | 대상에만 있는 파일 |
| :--- | :--- | :--- |
| **복사(copy)** | 원본에 있는 파일을 대상에 복사·갱신 | 지우지 않음 |
| **동기화(sync)** | 대상을 원본과 같게 만듦 | **삭제** |

두 모드 모두 원본은 바꾸지 않습니다. 실행 전에 반드시 비교하고, 동기화는 삭제 확인 절차를 거칩니다.

작업 화면은 상단에 앱 공통 막대(브랜드·rclone 상태 알약·설정)가 있고, 왼쪽 250px 작업 목록과 오른쪽 작업
화면으로 나뉩니다. 작업 화면은 header(`편집`·`복제`·`삭제`·`⋯`, 경로 줄) → toolbar(`비교`·`복사` 또는 `동기화`) →
안내 줄 → 실행 배너 → 밑줄 탭 `파일 목록`·`기록` → footer 순서입니다. 비교·미리보기·실행이 진행 중일 때는
toolbar 아래 실행 배너에 `비교 중지`·`미리보기 중지`·`복사 중지`·`동기화 중지` 버튼 하나와 진행률·남은
시간이 나타납니다(`중지`는 toolbar가 아니라 이 실행 배너에 있습니다). 작업 편집과 설정은 모달로 열립니다
(바깥 클릭으로 닫히지 않고, 저장하지 않은 변경이 있으면 닫을 때 확인).

작업 목록은 그룹으로 묶어 볼 수 있습니다. `+ 새 그룹`으로 그룹을 만들고 작업 편집 모달의 `그룹`에서
넣으면 목록이 그룹 머리글(이름·작업 수) 아래로 정리되고, 머리글을 눌러 접거나 펼칩니다. 그룹 이름은
머리글에서 바꾸거나 지울 수 있고, 그룹을 지워도 작업은 `그룹 없음`으로 남습니다. 비교 결과는 도구 막대
오른쪽 `트리 | 평면`으로 폴더 트리와 지금까지의 평면 표를 오가고(트리에서는 `모두 펼치기`·`모두 접기`),
파일 줄을 우클릭하면 `경로 복사`로 원본 기준 상대 경로를 클립보드에 넣습니다.

### 동기화 범위

| 범위 | 하는 일 |
| :--- | :--- |
| **파일만** | 파일만 비교·복사합니다. 원본의 빈 폴더는 만들지 않습니다. 동기화하면 대상에만 있는 폴더도 지웁니다 |
| **전체(빈 폴더 포함)**(새 작업 기본) | 원본의 빈 폴더도 대상에 만듭니다(`--create-empty-src-dirs`). 동기화하면 대상에만 있는 폴더도 지웁니다 |

- 이미 저장한 작업의 범위는 바뀌지 않습니다.
- 비교 요약에 `빈 폴더 N개 생성`(전체 범위)과 `폴더 M개 삭제`(범위와 관계없이 동기화)가 나옵니다. 지울 폴더가
  있으면 삭제 확인 창에서 폴더 수를 함께 확인하고, 사전 확인에서 폴더 삭제 수도 맞춰 봅니다.
- `--max-delete`는 rclone 동작상 파일 삭제만 셉니다. 폴더 삭제는 확인 창·계획 토큰·사전 확인으로 막으며,
  rclone은 빈 폴더만 지웁니다.
- 지울 것이 대상에만 있는 빈 폴더뿐이어도 삭제가 있는 동기화로 다룹니다. 파일만 범위도 같아서, 수동 실행은 삭제
  확인을 거치고 자동 실행은 삭제 허용이 꺼져 있으면 실행 전체를 막습니다.
- 제외 패턴에 맞는 파일이나 건너뛴 링크가 든 폴더는 비지 않아 지워지지 않습니다. 동기화가 끝난 뒤 이런 폴더가
  남아 있으면 결과는 `동기화 완료`로 두고, 남은 폴더 수와 대응 방법을 실행 결과·이력 상세·알림에 경고로 보여
  줍니다(대상 폴더를 조회하지 못하면 경고를 생략합니다).
- 범위를 바꾸면 다시 비교해야 실행할 수 있습니다.
- GCS·S3 같은 버킷형 리모트는 폴더 개념이 없어 빈 폴더가 남지 않을 수 있습니다. 앱은 전체 범위이거나 동기화인 작업의
  리모트 대상이 빈 폴더를 만들 수 있는지 `rclone backend features`로 확인해(앱 실행 동안 기억), 만들 수 없으면
  - 전체 범위면 작업 편집기의 범위 아래에 경고를 보입니다(저장은 됩니다).
  - 동기화의 폴더 삭제 수는 0으로 봅니다.
  - 비교 화면에서 빈 폴더 차이를 `이 저장소는 빈 폴더를 만들 수 없음(N개)`으로 따로 보입니다.
  - 빈 폴더 차이만 있으면 자동 실행은 ‘바꿀 것 없음’으로 끝나고, 실행 버튼도 켜지지 않습니다.
    다른 변경이 있으면 지금처럼 실행합니다.
  - 확인하지 못하면(오류·시간 초과) 지금처럼 동작합니다. rclone.conf를 바꿨다면 앱을 다시 시작하세요.

### 공용 제외 패턴

- 작업 편집기의 `공용 제외 패턴`에 패턴을 한 번만 저장하고 여러 작업이 체크해서 씁니다. 작업 전용 패턴은
  `이 작업에만 쓰는 제외 패턴`에 씁니다.
- 공용 패턴을 고치거나 지우면 그 패턴을 쓰는 작업(동기화·자동 실행 작업 강조)을 보여 주고 확인을 받은 뒤
  모든 작업에 적용하며, 그 작업들의 비교 결과를 버립니다.
- 패턴이 하나라도 있으면 rclone에 실행마다 만든 임시 필터 파일(`--filter-from`) 하나로 넘깁니다. 끝 공백이 있는
  패턴도 저장한 그대로 적용됩니다.
- 한 줄 512자, 작업 전용 100개, 공용과 작업 전용을 합쳐 500개까지입니다. 경로는 4096자까지입니다.

### 안전 동작

- **실제 실행 전 비교 결과 필수**: 수동 실행은 같은 작업의 유효한 비교 결과(계획 토큰)와 확인한
  삭제 수가 있어야 시작합니다. 비교가 끝나고 유효 시간(기본 30분, 설정에서 변경)이 지나거나 작업을 고치면 다시 비교해야 합니다.
- **삭제 확인**: 동기화에 삭제가 있으면 삭제 파일 수·크기·비율·샘플을 보여 주고, 체크해야 버튼이
  켜집니다. 대량 삭제(기본 50개 또는 대상의 10% 초과)는 한 번 더 확인합니다.
- **사전 확인(dry-run)**: 실제 동기화 직전에 같은 실행 안에서 다시 비교합니다. 대상이 바뀌었으면
  아무것도 바꾸지 않고 `PLAN_DRIFT`로 막고 차이를 보여 줍니다.
- **삭제 한도**: 실제 동기화는 항상 `--max-delete <계획한 삭제 수>`로 실행합니다. rclone이 계획보다
  많이 지우려 하면 실패(exit 7)로 끝납니다.
- **차단되는 경우**: 원본이 비었거나, 파일·폴더 형식이 충돌하거나, 대소문자만 다른 경로가 겹치거나,
  원본·대상이 같거나 중첩된 경로, 백업 폴더 없는 동기화 + `--ignore-errors`는 실행하지 않습니다.
- **백업 폴더(동기화만, 선택)**: 작업 편집기의 `백업 폴더`를 지정하면 지우거나 덮어쓸 대상 파일을 지우지
  않고 실행마다 `백업 폴더\YYYY-MM-DD_HHmmss_<작업ID 8자>`로 옮깁니다(`--backup-dir`). 이때만 동기화에서
  `오류가 나도 계속`을 쓸 수 있습니다. 백업 폴더는 대상과 같은 드라이브(같은 네트워크 공유·리모트)에 있고
  원본·대상과 겹치지 않아야 저장됩니다(다른 드라이브면 옮기지 못하고 복사+삭제가 되어 삭제 한도에 걸림).
  리모트 대상은 실행 전에 `rclone backend features`로 서버 쪽 이동(Move)을 지원하는지 확인하고, 지원하지 않으면
  (S3 등) 실행하지 않습니다. 빈 폴더는 옮기지 않고 지웁니다. 앱은 백업 폴더를 지우지 않으니 직접 정리하세요.
- **중지·실패**: 이미 복사·삭제된 파일은 되돌리지 않습니다. 전송 중 중지·실패로 rclone 임시 파일
  (`이름.8자리16진수.partial`)이 대상에 남을 수 있으며, 비교 목록·이력에서 안내합니다.
- **자동 실행**: 작업별로 `일정 간격마다`(분·시간), `매일 정한 시각`, `요일과 시각 지정`(예: 매주 월·수
  09:00) 예약을 켤 수 있습니다. 시각은 이 PC 기준이며 서머타임에도 하루 한 번 실행합니다. 삭제가 필요하면
  `자동 실행 때 삭제 허용`, `자동 실행 최대 삭제 수`(기본 50, 0이면 금지, 폴더 삭제 포함), 대량 삭제 아님,
  사전 확인 켜짐을 모두 만족할 때만 실행합니다. 하나라도 어기면 아무것도 바꾸지 않고 알림·이력(`blocked`)을
  남깁니다.
  - `예약 실행 방식`이 `앱이 켜져 있을 때`(기본)면 앱이 켜져 있을 때만 돕니다(트레이 포함). 꺼져 있는 동안
    놓친 예약은 시작·절전 재개 60초 뒤 한 번만 실행하고(몰아서 따라잡지 않음), 매일·요일 예약은 그 실행이
    성공하면 1시간 안의 정시를 건너뜁니다.
  - `Windows 작업 스케줄러(앱이 꺼져 있어도)`를 고르면 저장할 때 `\rcloneGUI\<작업 id>` 예약을 사용자 권한
    (비밀번호 없음, 로그온한 동안)으로 등록하고, 예약 시각에 앱을 창 없이 `--run-job <작업 id>`로 실행합니다.
    삭제 조건은 위와 같고, 결과는 Windows 알림과 이력(종류 `Windows 예약`)에 남습니다. 앱이 켜져 있으면 켜진
    앱이 받아서 실행합니다(창은 그대로). 다른 실행이 끝나기를 최대 60분 기다리고, 경로를 열 수 없으면 2분
    간격으로 3번 다시 보며, 12시간이 넘으면 중지합니다. 놓친 예약은 PC를 켠 뒤 한 번 실행합니다.
    작업을 지우거나 앱 예약으로 바꾸면 예약도 지웁니다. 등록하지 못하면(회사 PC 정책 등) 편집기·목록에
    `OS 예약 미등록`과 이유를 보입니다.
  - Windows 작업 스케줄러 예약은 **암호화된 rclone.conf를 쓸 수 없습니다**(암호를 물을 수 없어 실패합니다).
    설치한 앱에서만 고를 수 있고, 개발 실행·E2E·임시 프로필(`RCLONEGUI_USER_DATA`)에서는 선택지가 비활성입니다.
  - 트레이 `종료`를 누르면 다음 예약을 알려 주고 확인을 받습니다(창 X로 끝낼 때는 묻지 않음).
  - 자동 실행을 처음 켤 때 `로그인 시 시작`이 꺼져 있으면 안내합니다.
- **목록에서 실행**: 왼쪽 작업 목록에는 원본 → 대상, 예약 요약, 최근 실행, 상태 문구(설정에서 숨김 가능)가
  보입니다. `지금 실행`도 비교 → 확인 창(삭제가 있으면 삭제 확인 창)을 거칩니다.

> **주의**: sync는 파괴적입니다. 처음에는 임시 폴더나 테스트 remote로 확인한 뒤 실제 폴더에 쓰세요.
> 실제 업무 데이터를 대상으로 한 자동 테스트는 이 저장소에서 실행하지 않습니다.

---

## 4. 데이터·로그·백업

| 항목 | 경로 |
| :--- | :--- |
| 작업·설정·이력 | `%APPDATA%\rcloneGUI\rclonegui-store.sqlite` (+ `-wal`·`-shm`, SQLite) |
| 저장소 백업 | `%APPDATA%\rcloneGUI\db-backups\rclonegui-store-<daily·pre-vN>-<시각>.sqlite` |
| 실행 로그 | `%APPDATA%\rcloneGUI\logs\run-*.log` |
| 앱 로그 | `%APPDATA%\rcloneGUI\logs\app.log` |
| 진행 중 실행 표시 | `%APPDATA%\rcloneGUI\active-run.json` (정상 종료 시 삭제) |
| 제외 패턴 임시 파일 | `%APPDATA%\rcloneGUI\exclude-files\` (`--filter-from`용, 실행 뒤·시작 시 정리) |

- 작업·설정·이력은 SQLite 파일 하나에 트랜잭션으로 저장합니다. 시작할 때마다 무결성을 검사하고,
  손상되면 파일을 `rclonegui-store.sqlite.corrupt-<시각>`으로 옮긴 뒤 `db-backups\`의 가장 최근 정상 백업으로
  복구합니다(백업이 없으면 빈 저장소). 복구한 사실과 백업 시각은 시작 알림에 남깁니다.
- 백업은 하루 한 번(`daily`, 최근 5개 보관)과 저장 구조를 바꾸기 전(`pre-vN`, 지우지 않음)에 만듭니다.
- 더 새 버전 앱이 만든 저장소는 열지 않고 오류 창을 띄운 뒤 끝냅니다(파일은 그대로 둡니다).
- `rclonegui.db`라는 파일이 있다면 이 앱이 만든 파일이 아닙니다. 앱은 열지도 옮기지도 않습니다.
- 로그에는 **파일 경로·파일명**이 포함될 수 있습니다. 공유 전에 내용을 확인하세요. 앱은 rclone.conf
  내용과 자격 증명을 로그에 남기지 않도록 경로를 가립니다.
- 실행 로그는 기본 30일, 이력은 500건까지 보관하며 시작할 때와 하루에 한 번 정리합니다.
  설정 모달에서 이력을 비울 수 있습니다(로그 파일 삭제는 선택).
- 창을 닫으면 기본적으로 트레이로 숨겨 자동 실행을 계속합니다. 완전히 끝내려면 트레이 메뉴의
  `종료`를 쓰세요. 실행 중에 끝내면 중지 후 최대 10초 기다리고, 끝나지 않으면 다시 확인합니다.
- 비정상 종료로 남은 rclone은 다음 시작 때 이미지 이름과 PID를 확인해 정리합니다. 확인하지 못하면
  PID를 안내합니다.

### SQLite 이전과 되돌리기

예전 버전(JSON 저장)에서 올리면 처음 시작할 때 `settings.json`·`jobs.json`·`history.json`을 SQLite로 한 번
옮기고, 원본은 `*.json.migrated`(백업은 `*.json.bak.migrated`)로 이름만 바꿔 남깁니다. 옮기다 실패하면
아무것도 바꾸지 않고(JSON은 원래 이름 그대로) 오류 창을 띄운 뒤 끝냅니다.

예전 버전으로 되돌리려면:

1. 앱을 완전히 끝냅니다(트레이 메뉴의 `종료`).
2. `%APPDATA%\rcloneGUI`에서 `X.json.migrated` → `X.json`, `X.json.bak.migrated` → `X.json.bak`으로
   이름을 바꿉니다(`X` = `settings`·`jobs`·`history`).
3. 예전 버전을 설치해 실행합니다. 내용은 **이전한 시점** 상태이며, 그 뒤 새 버전에서 바꾼 내용은 없습니다.

다시 새 버전으로 올려도 저장소에 이전 기록이 있으므로 JSON을 다시 가져오지 않습니다(알림만 띄웁니다).
JSON을 다시 가져오려면 앱을 끝내고 `rclonegui-store.sqlite*`(`-wal`·`-shm` 포함)를 다른 곳으로 옮긴 뒤 시작하세요.

### 데이터 초기화

앱을 끝낸 뒤 `%APPDATA%\rcloneGUI`를 다른 곳에 복사(백업)하고 폴더를 지우면 처음 상태로 돌아갑니다.
작업만 지우려면 앱의 작업 삭제를 쓰세요. 원본·대상 폴더의 파일은 앱이 건드리지 않습니다.

---

## 5. 개발

### 5.1 요구 사항

- Windows 11 x64
- Node 24 (개발 환경: 24.20.0)
- pnpm (`pnpm-lock.yaml` 사용, npm·yarn·bun으로 설치하지 않음)
- rclone 1.65.0 이상(통합·E2E 비교 테스트에 필요, 없으면 건너뜀)
- PowerShell에서 실행. WSL에는 Node가 없으므로 빌드·테스트는 Windows에서 합니다.

```powershell
cd D:\dev-Joy\rcloneGUI
pnpm install
```

`postinstall`이 Electron 실행 파일을 내려받습니다.

### 5.2 명령

| 명령 | 하는 일 |
| :--- | :--- |
| `pnpm run dev` | 개발 실행(HMR) |
| `pnpm run build` | `out/`에 운영 빌드 |
| `pnpm start` | 빌드본 미리보기 |
| `pnpm run check` | typecheck + lint(oxlint, ESLint 2규칙) + 단위 테스트 |
| `pnpm run test` | 단위 테스트(Vitest) |
| `pnpm run test:int` | 실제 rclone 통합 테스트(임시 폴더, rclone 없으면 skip). GCS 수용 테스트는 환경 변수가 있을 때만(5.6) |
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

### 5.3 E2E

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

### 5.4 설치 파일과 설치 스모크

```powershell
pnpm run dist
pnpm run smoke:installer
# 로그인 시 시작 항목까지 확인하려면(사용자 HKCU Run 값을 잠시 씀)
pnpm run smoke:installer -- --login-item
```

`smoke:installer`는 다음을 확인합니다.

- `dist\rcloneGUI-Setup-0.1.0.exe`를 임시 폴더에 사용자 단위 무인 설치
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

### 5.5 구조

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
docs              specs(MVP_SPEC)·intent·knowhow(rclone-notes·windows-task-scheduler-notes)·works·CHANGELOG
```

`@/`는 어느 프로세스에서나 `src`를 가리킵니다. main·preload·shared·renderer 경계와 안전 규칙은
[`AGENTS.md`](AGENTS.md)를 따릅니다.

### 5.6 GCS 수용 테스트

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

---

## 6. 문제 해결

| 증상 | 확인 |
| :--- | :--- |
| `rclone을 찾지 못해…` | `rclone version`이 되는지, PATH에 있는지 확인. 배너에서 `rclone.exe 직접 지정` |
| `CONFIG_NOT_FOUND` | 설정 모달의 rclone.conf 경로가 실제 파일인지 확인. remote를 안 쓰면 비워도 됨 |
| remote 목록이 비어 있음 | `rclone listremotes --config <파일>`로 확인. 한 글자 remote(`x:`)는 Windows 드라이브로 해석되어 선택 불가(설정의 `이름 변경`에서 두 글자 이상 이름으로 바꾸기) |
| 리모트 이름 변경 뒤 remote가 모두 사라짐 | 저장 중에 rclone이 강제로 끝나면 설정 파일이 없어질 수 있음. 복구를 확인하기 전에는 remote를 새로 추가하지 말고 `.old`·임시 파일도 지우지 않기. ① 설정 파일이 있던 폴더에서 이름이 `.old<숫자>`로 끝나고 비어 있지 않은 파일(예: `rclone.conf.old123456`)을 찾기(수정한 날짜는 예전일 수 있음) ② 여러 개면 파일 안의 remote 이름으로 확인 ③ 원래 설정 파일이 없으면 그 파일을 원래 이름(보통 `rclone.conf`)으로 복사한 뒤 `rclone 다시 찾기`로 remote가 모두 보이는지 확인. 이름을 되돌리던 중이었다는 안내가 있었다면 `.old`에는 새 이름이 들어 있으므로 옛 이름으로 다시 바꾸거나 작업·북마크의 remote를 고치기. 비밀 값이 든 `.old`·임시 파일은 복구를 확인한 뒤 삭제 |
| WSL UNC 접근 실패 | WSL 배포판 실행 여부, `\\wsl.localhost\<배포판>\...` 이름, `/mnt/<드라이브>` 표기 확인 |
| 비교가 오래 걸림 | 30분 제한이 있음. 해시 비교를 끄거나 제외 규칙·`fast-list`를 조정. 중지 가능 |
| `PLAN_REQUIRED` / `PLAN_DRIFT` | 비교를 다시 실행. 대상이 바뀌었으면 차이를 확인한 뒤 재비교 |
| `PLAN_STALE` | 비교 뒤 작업·공용 제외 패턴·동기화 범위가 바뀜. 다시 비교 |
| `BUSY` | 탐색·연결 테스트는 한 번에 하나, 같은 리모트를 비교·실행 중이면 끝난 뒤 다시 시도 |
| 연결 테스트·탐색이 암호화 설정 안내로 실패 | 암호화된 rclone.conf는 `RCLONE_CONFIG_PASS` 환경 변수가 있어야 함(앱은 비밀번호를 묻지 않음) |
| 공용 패턴 저장이 거부됨 | 줄바꿈·제어 문자 포함, 이미 있는 패턴인지 확인 |
| 경로·패턴 길이 오류 | 경로 4096자, 패턴 한 줄 512자, 합계 500개 한도 |
| 삭제가 차단됨 | 원본 비었는지, 형식 충돌, 대소문자 충돌, 백업 폴더 없는 `--ignore-errors`, 백업 폴더 대상의 Move 미지원 여부 확인 |
| SmartScreen 경고 | 코드 서명이 없음. 저장소에서 받은 파일인지 확인 후 “추가 정보 → 실행” |
| 앱이 트레이에서 안 보임 | 알림 영역의 ↑(숨겨진 아이콘) 확인. 설정에서 `창을 닫으면 트레이로 숨기기`를 끌 수 있음 |
| 실행이 안 끝남 | 작업 화면의 중지 버튼(`복사 중지` 등). 앱을 다시 시작하면 `active-run.json`을 확인해 남은 rclone을 정리 |
| 로그가 너무 큼 | 설정의 로그 보관 일수·이력 보관 수를 줄이고, 이력 비우기(로그 삭제 선택) |

문제를 보고할 때는 앱 버전(`설정 → 앱 정보`), rclone `version` 출력, 재현 순서, `logs\app.log`의
관련 부분을 함께 적어 주세요. 경로·파일명이 포함될 수 있으니 공유 전에 가리세요.

---

## 7. 알려진 제한

- Windows x64만 지원합니다(macOS/Linux 패키징 없음).
- 코드 서명이 없습니다. 자동 업데이트·telemetry·계정 로그인은 없습니다.
- 선택한 파일만 복사, 파일 감시(watcher), `rclone bisync`는 범위 밖입니다.
- cron 표현은 지원하지 않습니다. Windows 작업 스케줄러 예약은 로그온한 동안만 돌고(PC를 켜 두고 로그오프한
  상태에서는 돌지 않음), 암호화된 rclone.conf를 쓸 수 없습니다. 작업 스케줄러 화면에서 트리거만 직접 바꾼 것은
  앱이 알아채지 못합니다(작업을 다시 저장하면 앱 값으로 덮어씀).
- 비교는 `rclone lsjson` 메타데이터 기반이며, 해시 비교는 작업 옵션으로 켤 때만 합니다.
  Google Drive처럼 수정시간이 정확하지 않은 remote는 허용오차(기본 2초)를 씁니다.
- 비교 표에는 파일만 나옵니다. 빈 폴더 생성(전체 범위)·폴더 삭제(동기화) 수는 비교 요약에 한 줄로 나옵니다.
  `폴더만` 범위는 없습니다.
- 백업 폴더는 서버 쪽 이동(Move)을 지원하는 저장소(로컬·네트워크 공유·Drive 등)에서만 쓸 수 있습니다.
  S3처럼 이동을 지원하지 않는 리모트에서는 백업 폴더를 쓴 동기화를 실행하지 않습니다.
- GCS 같은 버킷형 리모트는 빈 폴더를 보존하지 못할 수 있습니다(전체 범위면 차이가 계속 남고, 비교 화면에 따로
  표시됩니다). GCS의 판정은 아직 실제 버킷으로 확인하지 못했습니다(rclone이 알려 주는 값을 그대로 씁니다).
- 로그 tail은 화면에 최근 줄만 보여 주고, 전체 내용은 로그 파일에 있습니다.
- 제거 프로그램은 사용자 데이터를 지우지 않습니다. 완전 삭제는 위 4장을 참고하세요.

---

## 8. 고지

- rclone은 별도 오픈소스 프로젝트입니다. 이 앱은 rclone 실행 파일을 포함하지 않습니다.
- 사용한 오픈소스 라이브러리와 라이선스는 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)에
  정리되어 있습니다. 설치본에는 `resources\THIRD_PARTY_NOTICES.md`로 함께 들어갑니다.
