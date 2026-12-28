# Intent Index
> 이 파일은 `docs/intent/` 폴더 스캔 결과로 재작성되는 대장입니다. 직접 편집하지 않습니다.
> Last updated: 2026-12-29

## 요약
| 상태 | planned | active | hold | done | cancel | **합계** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 건수 | 0 | 0 | 0 | 21 | 0 | **21** |

## Planned (미착수)
| ID | 제목 | 우선순위 | 태스크 | 갱신 |
| :--- | :--- | :--- | :--- | :--- |

## Active (작업 중)
| ID | 제목 | 우선순위 | 태스크 | 갱신 |
| :--- | :--- | :--- | :--- | :--- |

## Hold (보류)
| ID | 제목 | 보류 사유 | 재개 조건 | 갱신 |
| :--- | :--- | :--- | :--- | :--- |

## Done (완료)
| ID | 제목 | 완료일 | 결과 요약 |
| :--- | :--- | :--- | :--- |
| INT-001 | rclone 기반 폴더 비교·동기화 데스크톱 앱 (rcloneGUI) | 2026-10-29 | Windows x64 NSIS 설치본 0.1.0 완성 — 단위 707·통합 36(+1 skip)·E2E 3, 설치 스모크 15/15, drive-app 89/89 통과 |
| INT-002 | rcloneGUI 스케줄·SQLite·리모트/제외 패턴 UX 개선 | 2026-11-02 | 태스크 11/11(취소 2) — SQLite·제외 패턴·리모트 북마크·동기화 범위·매일/요일 예약·단계별 실행 화면, unit 977·통합 51(+7 skip)·E2E 10·설치 스모크 통과. 후속은 INT-003 |
| INT-004 | 작은 파일이 많은 실행에서도 믿을 수 있는 남은 시간 표시 | 2026-12-28 | T-01~T-03 완료(구현·검증 2026-11-03) — 파일 수·바이트 누적 평균 중 긴 쪽으로 남은 시간 계산(부분 전송분 반영·30초 평활), 안정 전 "계산 중" 표시, 명령 인자·게이트 무변경. unit 71파일 1,218·통합 71(+19 skip)·E2E 14(콘솔 오류 0)·build:win 통과, 당시 정합성 게이트 기록 없음 |
| INT-005 | rclone이 외부에서 강제 종료됐을 때 이해할 수 있는 실패 안내 | 2026-11-03 | T-01~T-03 — 방식별 종료 코드 실측(Stop-Process/.NET=-1, taskkill=1, CIM Terminate=0, Ctrl+C=1+Signal), int32 표기·RCLONE_KILLED/CRASHED 분류·화면/이력/알림 문구. unit 1,312·통합 77(+19 skip)·E2E 15·build:win·drive-app 112 통과 |
| INT-006 | 앱에서 rclone remote 추가·수정·삭제·재인증 | 2026-11-03 | T-01~T-06 완료 — providers 동적 폼·rcd 본문 비밀 값·OAuth 질문/취소/재인증·redacted 수정·참조 확인 삭제·REMOTE_NOT_FOUND, unit 76파일 1,274·통합 75(+19 skip)·E2E 15·build:win 통과(OAuth 실제 로그인 수동 확인 남음) |
| INT-007 | 제외 패턴을 --filter-from 파일로 전달해 명령줄 전용 패턴 제한과 뒤 공백 버그 해소 | 2026-11-03 | T-01~T-05 완료 — 모든 패턴을 `- <패턴>` 필터 파일 하나로 전달(끝 공백 `[c]`·`snapshotHash` v2), 인자 전용 예산·`isFileSafePattern` 제거, 1.65.0/1.75.1 동작 확인. unit 1,289·통합 77(+19 skip)·E2E 15·build:win 통과 |
| INT-008 | 화면 모양과 구조를 1세대 구현(rcloud)과 같게 되돌리기 | 2026-11-17 | T-01~T-07 완료 — 테마·13px·공용 컴포넌트, 상단 막대+250px 목록+탭 구조·편집/설정 모달(Phase 1), 트리 보기·파일 줄 `경로 복사`(Phase 2), DB v3 작업 그룹(Phase 3). unit 1,375·format:check·E2E 21/21(콘솔 오류 0)·build:win·drive-app 113 통과, 안전 경로 diff 0줄 |
| INT-009 | 비교 결과의 변경 파일 내용 차이(diff)를 동기화 전에 앱에서 보기 | 2026-11-18 | T-01~T-05 완료 — 파일 행 더블클릭·파일 줄 메뉴로 좌우 줄 단위 diff 모달(추가/삭제/변경·한쪽 미리보기·바이너리/2MB 상한·EUC-KR 안내), 캐시된 비교 항목만 `rclone cat`으로 읽는 `compare:fileDiff`, 의존성 추가 없음. check 86파일 1,459·format:check 397파일·test:int 16파일 79(+19 skip, 실제 rclone 2건 포함)·E2E 22(콘솔 오류 0)·build:win 0.1.81 통과, 안전 경로 diff 0줄 |
| INT-010 | 파일 내용 비교 화면을 차이 탐색이 쉬운 좌우 비교 뷰어로 개선 | 2026-11-18 | T-01~T-05 완료 — 창 크기 좌우 비교 뷰어(머리글 상대 경로·툴바 이전/다음 차이·위치 막대·선택 행·하단 2줄 문자 강조·빈 칸 빗금·Alt+↑/↓), shared `diffChars`·hunk 모델·`useVirtualRows` `attachRef`. main·preload·IPC·package.json diff 0줄, 의존성 추가 없음. check 86파일 1,481·format:check 398파일·test:int 79(+19 skip)·E2E 25(콘솔 오류 0)·build:win 0.1.84 통과, 정합성 조건부-실행 1-pass FAIL 2건 수정 후 PASS_WITH_NOTES |
| INT-011 | rcloud 참고 UI 전면 리디자인 (표현 계층 현대화) | 2026-12-13 | T-01~T-06 완료 — 총 43개 CSS 파일(`default.css` 1·`ZBC*.css` 7·`src/pages/*.module.css` 35) 표현 계층 일괄 정렬, 금지 경로 변경 0건. check 86파일 1,481·format:check 398파일·test:e2e 25건(콘솔 오류 0)·build:win 0.1.87 통과, Tier 3 2-pass 정합성 검증 20/20·SSOT 13/13·결함 0건(`PASS_WITH_NOTES`) |
| INT-20261213-214800 | sync 실행 시 대상 폴더 삭제 대상 미삭제 원인 규명 및 대응 | 2026-12-14 | T-01~T-06 완료 — S1~S5 9케이스 비교 프로브로 rcloneGUI 결함 없음·rclone 동작 특성 규명(`rclone-notes.md` #64), 안전 규칙 유지·`zDeleteDiagnostic`/파서/UI 진단 보강. check 88파일 1,496·format:check 402파일·test:int 79(+19 skip)·test:e2e 26(콘솔 오류 0)·build:win 0.1.88 통과, Tier 3 2-pass 정합성 통과 |
| INT-20261225-220515 | 토스트 알림 자동 닫힘 지원 | 2026-12-26 | T-01~T-04 완료 — `toast-store.ts` 심각도별 자동 닫힘 정책(info·success 4초, warning 8초, error 수동 유지)·순수 타이머 컨트롤러, `ZBCToast.tsx` 호버/포커스 일시정지·언마운트 정리, `dismissToasts` 경합 방어 및 단위 17건·E2E 자동 소멸 추가. check 89파일 1,513·format:check 403파일·test:e2e 27/27(콘솔 오류 0)·build:win 0.1.89 통과, 정합성 1-pass PASS(26/26·13/13) |
| INT-20261225-220516 | 비교 결과 유효 시간 기준 명확화 및 설정 접근성 개선 | 2026-12-26 | T-01~T-04 완료 — `compareMaxAgeMinutes` 기본값 30분 상향·폴백 `?? 10` 3곳 제거(기존 저장값 하위 호환 유지), `isCompareAgeExpired` 분리·완료 시점 문구 일관화, 만료 배너 `[설정 열기]`→`#settings-safety-compareMaxAgeMinutes` 포커스 및 단위 7파일·E2E `compare-ttl.spec.ts` 추가. format:check 404파일·check 89파일 1,520·test:int 79(+19 skip)·test:e2e 29/29(콘솔 오류 0)·build:win 0.1.91 통과, 정합성 1-pass PASS(23/23·13/13) |
| INT-20261225-220517 | 상단 막대 자동 실행 기록 모아보기 및 rclone 로그 열람 | 2026-12-26 | T-01~T-06 완료 — 자동 실행 `noop` 요약 이력(`logFile: null`)·`history:list` `triggers` 필터(상수 SQL, 스키마 버전 유지), 상단 `자동 기록` 단추·`AutoHistoryModal`(필터 4종, 중첩 상세·로그)·격리 스토어 `auto-history-store`, 상세 모달 가로 넘침·이중 스크롤과 목록 열 잘림 해소. check 90파일 1,535·format:check 409파일·test:int 80(+19 skip, 화면 수정 전)·test:e2e 30(콘솔 오류 0)·build:win 0.1.92 통과, 정합성 1차 FAIL(문서 2건) 수정 후 재판정 PASS_WITH_NOTES |
| INT-20261225-220518 | sync 시 대상 폴더의 삭제 대상 파일·폴더 잔류 해소 | 2026-12-26 | T-01~T-07 완료 — `파일만` sync도 대상 전용 폴더를 계획·확인·사전 확인·자동 게이트에 포함, 새 작업 기본 범위 `all`(저장된 작업 유지), 지우지 못한 폴더를 실행 뒤 `lsjson` 대조로 찾아 `success` 유지 + `dir_not_empty` 경고, copy 작업 "복사" 라벨. check 91파일 1,575·format:check 411파일·test:int 84(+19 skip)·test:e2e 32·build:win 0.1.93 통과, Tier 3 2-pass FAIL(문서 불일치·로그 부재) 수정 후 최종 PASS_WITH_NOTES |
| INT-20261228-124122 | 파일 내용 비교 화면을 좌우 독립 패널과 본문 글자 강조로 개선 | 2026-12-28 | T-01~T-04 완료 — 좌우 50:50 패널·공유 가로 스크롤, 본문 글자 강조(공백 차이는 밑줄), 쪽별 전체 경로·비교 시점 수정 시각 머리글, 하단 상태 표시줄. main·IPC·의존성 변경 0. check 91파일 1,591·format:check 411파일·test:e2e 34(콘솔 오류 0)·build:win 통과(test:int 생략), 커밋 버전 0.1.95, 정합성 1-pass PASS_WITH_NOTES |
| INT-20261228-131814 | 앱에서 rclone remote 이름 변경 | 2026-12-28 | T-01~T-04 완료 — 설정의 remote 목록에서 이름 변경, 작업·북마크 한 트랜잭션 갱신과 실패 시 되돌리기, 끊긴 참조 별도 동의, `.old` 복구 안내(Windows, rclone 1.65.0~1.75.1). 단위 95파일 1,807·format:check·test:int 91(+19 skip)·test:e2e 35·build:win·drive-app 115 통과, Tier 3 2-pass 정합성 최종 PASS_WITH_NOTES |
| INT-20261228-212952 | AI 특유의 장식 제거와 UI/UX 사용성 개선 | 2026-12-29 | T-01~T-04 완료 — 왼쪽 색 띠 제거, 알림을 `ZBCNotice`(아이콘+글자)로 통일, `ZBCIcon` 도입, 복제·작업 삭제를 더 보기 메뉴로 이동, 실패·차단 결과에 `다시 비교`, 비교 칩·상태·글자 위계 정리. 단위 98파일 1,837·format:check 431파일·test:e2e 37(콘솔 오류 0)·drive-app 115·build:win 0.1.110 통과, test:int 생략(main 변경 없음), Tier 3 2-pass 정합성 최종 PASS_WITH_NOTES |
| INT-20261229-065653 | '다시 비교' 뒤 초점·비교 실패 표시와 창의 이중 스크롤 막대 고치기 | 2026-12-29 | T-01~T-02 완료 — 비교 실패가 마지막 실행보다 나중이면 비교 오류 표시, `다시 비교`·`비교 중지` 뒤 초점을 탭 본문으로 이동, 공용 창 본문 높이 2px 보정. main·의존성 변경 0. 단위 98파일 1,842·format:check 431파일·test:e2e 40(콘솔 오류 0)·build:win 0.1.113 통과, test:int 생략(main 변경 없음), 정합성 1-pass FAIL 1건 수정 후 재판정 PASS_WITH_NOTES |
| INT-003 | OS 예약·헤드리스 실행·sync 오류 무시/백업 폴더·GCS 실측 후속 | 2026-11-02 | 태스크 4/4(취소 4) — Windows 작업 스케줄러 예약·헤드리스 실행, 백업 폴더 sync, 빈 폴더 불가 대상 안내, Google Drive 수용 테스트(T-04 대체). unit 1198·통합 71(+19 skip)·E2E 14·Drive 수용 14/14 통과 |
| INT-20261228-131815 | 공용 제외 패턴에서 #·;로 시작하는 패턴 허용 | 2026-12-28 | T-01~T-04 완료 — DB v4로 `#`·`;` 시작 금지 제거(패턴·연결 테이블 함께 재생성, 기존 연결 유지), `libraryPatternIssue` 완화, 작업 전용 안내 삭제. check 91파일 1,597·format:check 411파일·test:int 85(+19 skip)·test:e2e 34(콘솔 오류 0)·build:win 0.1.98 통과, drive-app 기존 실패 5건은 별도 수정, Tier 3 2-pass 정합성 PASS_WITH_NOTES |

## Cancelled (취소)
| ID | 제목 | 취소 사유 | 취소일 |
| :--- | :--- | :--- | :--- |
