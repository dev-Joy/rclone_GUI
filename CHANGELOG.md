# Changelog

이 파일은 [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/) 형식을 따르며, `z_skill_git_commit`·`z_skill_git_to_merge`가 `main`/`master` 반영 시 실제 변경 내역을 기록합니다.

## [0.1.93] - 2026-12-26

### Added

- 상단 막대 `자동 기록` 단추와 전체 작업의 자동 실행 기록 모아보기 창(실행 방식·결과·작업 필터, 변경 없음 숨기기, 상세·로그 열람)
- `history:list` 조회에 실행 방식(`triggers`) 필터

### Changed

- 바꿀 것이 없던 자동 실행도 로그 파일 없이 요약 이력으로 기록

### Fixed

- 실행 상세 창의 오른쪽이 잘리고 세로 스크롤바가 겹치던 문제

## [0.1.92] - 2026-12-26

### Added

- 시간 만료 전용 순수 판별 함수(`isCompareAgeExpired`)와 작업 화면 시간 만료 안내 배너의 `[설정 열기]` 바로가기 버튼 추가(미저장 변경 `guard` 경유, 설정 모달 `#settings-safety-compareMaxAgeMinutes` 자동 스크롤·포커스)
- 비교 유효 시간 기본값·하단 안내·만료 배너 바로가기·유효 시간 상향 즉시 재유효화·`rev` 변경 분리를 검증하는 단위 테스트 보강 및 Electron E2E 스펙(`tests/e2e/compare-ttl.spec.ts`) 추가

### Changed

- 수동 비교 결과 기본 유효 시간(`compareMaxAgeMinutes`)을 10분에서 30분으로 상향하고 렌더러 하드코딩 폴백(`?? 10` 3곳)을 단일 상수(`DEFAULT_COMPARE_MAX_AGE_MINUTES`)로 일원화(기존 저장값 및 `1~1440`분 범위 유지)
- 작업 화면 하단·실행 막대·만료 배너·`PLAN_STALE` 오류·설정 안내 문구를 모두 비교 완료 시점 기준(`비교 완료 후 N분 유효`)으로 일관화

## [0.1.91] - 2026-12-26

### Added

- 토스트 알림 심각도별 자동 닫힘 정책(`info`·`success` 4초, `warning` 8초, `error` 수동 닫기 유지) 및 순수 타이머 컨트롤러(`createToastTimerController`) 추가
- `ZBCToast` 마운트 생명주기 연동, 포인터 호버·키보드 포커스 시 자동 닫힘 일시정지/재개, 단위 테스트(`toast-store.test.ts` 17건) 및 Electron E2E 자동 소멸 검증 추가

### Fixed

- E2E 하네스 `dismissToasts(page)`에서 토스트 자동 소멸과 닫기 클릭이 경합할 때 타임아웃이 발생하지 않도록 방어 로직 적용

## [0.1.89] - 2026-12-14

### Added

- sync 실행 중 IO 오류·삭제 한도 초과(`exit 7`)·전송 중단·계획 불일치 등으로 대상 파일·폴더 삭제가 생략·미완료된 경우 원인과 권장 대응을 실행 화면·이력 상세·완료 토스트·자동 실행 알림에 표시
- 실행 통계(`RunStatsGrid`)에 삭제 폴더 수, 이력 상세(`HistoryDetail`)에 sync 계획 폴더 삭제 수 표시 추가
- 삭제 잔류 원인 규명용 임시 폴더 2회 비교 프로브(`--only=stale-delete`) 및 단위·통합·E2E 테스트 추가

## [0.1.88] - 2026-12-13

### Changed

- rcloud 시각 언어(상태색 `same` 토큰, 모달 10px 반경, 표 머리글 28px·행 30px 밀도, 배너·알림·리모트·설정 여백 및 톤)로 전체 화면 표현 계층 43개 CSS 파일 정렬 (기능·E2E 100% 보존)

## [0.1.87] - 2026-12-13

### Added

- 신규 planned intent(`INT-011-rcloud-ui-redesign`, `INT-20261213-214800-sync-stale-deletions`) 등록

### Changed

- `INT-010` 좌우 비교 뷰어를 완료(`done`)로 전이하고 결과 문서(`result.md`)·`docs/intent/INDEX.md`·`docs/CHANGELOG.md` 갱신

## [0.1.86] - 2026-12-13

### Added

- `diffChars` 문자 단위 비교 및 hunk/위치 막대 계산 로직과 단위·E2E 테스트(`compare-virtual.spec.ts` 등) 추가

### Changed

- 파일 내용 비교 모달을 창 크기 좌우 비교 뷰어로 개선(위치 막대, 이전/다음 차이 탐색·키보드 단축키, 하단 2줄 문자 단위 강조, 차이 색상 통일 및 빈 칸 빗금 표시)
- `useVirtualRows`에 `attachRef`를 도입해 가상 목록 스크롤 리스너 부착 안정화

## [0.1.84] - 2026-11-18

### Changed

- INT-010(파일 내용 비교 화면을 좌우 비교 뷰어로 개선) intent·spec·plan 등록, 공통 자산 인덱스 갱신

## [0.1.83] - 2026-11-18

### Changed

- docs(intent): INT-009를 완료로 옮기고 결과를 기록한다

## [0.1.82] - 2026-11-18

### Fixed

- fix(compare): 내용 비교 문구를 원인별로 바로잡고 표시 판정을 분리한다

## [0.1.81] - 2026-11-17

### Added

- feat(compare): 파일 행에서 원본·대상 내용 비교를 연다

## [0.1.80] - 2026-11-17

### Added

- feat(compare): 파일 내용을 읽는 compare:fileDiff API를 추가한다

## [0.1.79] - 2026-11-17

### Added

- feat(compare): 줄 단위 diff와 루트·상대 경로 결합 함수를 추가한다

## [0.1.78] - 2026-11-17

### Changed

- docs: MVP_SPEC의 완료 intent 링크를 done 경로로 고친다

## [0.1.77] - 2026-11-17

### Changed

- docs: INT-009 diff 보기 spec와 plan을 작성한다

## [0.1.76] - 2026-11-17

### Changed

- docs: INT-008을 완료로 옮기고 결과를 기록한다

## [0.1.75] - 2026-11-17

### Changed

- docs: INT-008 재판정 잔여 문서와 자산 인덱스를 정리한다

## [0.1.74] - 2026-11-17

### Added

- v2 데이터 구조에서 v3로 올라갈 때 백업·작업 보존을 확인하는 E2E

### Changed

- 신규 컴포넌트에 propsDefault 규약 적용, 공통 자산 인덱스 갱신

### Fixed

- 복제를 취소해도 보던 작업 선택이 유지되도록 편집기 닫기 경로를 통일
- 작업 화면의 도달 불가한 새 작업 분기와 '저장 안 됨' 배지 제거
- 문서의 toolbar '중지' 서술을 실제 배치(비교·동기화 + 실행 배너 중지)에 맞춤

## [0.1.73] - 2026-11-17

### Changed

- E2E에서 `지금 실행` 직후 비교 종료 경합을 조건 대기·1회 재시도로 안정화

### Fixed

- `복제`가 작업을 바로 만들지 않고 편집 모달을 열어 값을 확인한 뒤 저장하도록 맞춤(spec FR-15)

## [0.1.72] - 2026-11-17

### Changed

- docs: INT-008 Phase 2·3 구현 내용을 문서에 반영한다

## [0.1.71] - 2026-11-17

### Added

- 작업 그룹: 만들기·이름 바꾸기·지우기·접기/펼치기, 목록 그룹 머리글과 `+ 새 그룹`
- 작업 편집 모달의 그룹 선택

### Changed

- 데이터 구조 v3: groups 표와 작업 group_id, 그룹 지정은 비교 계획을 무효화하지 않음
