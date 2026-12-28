# Cancel Ideas

> 검토 결과 폐기 또는 취소된 아이디어 보관소입니다.
> 형식: `- [YYYY-MM-DD-NN] 아이디어 한 줄 — 맥락/출처 [CANCEL YYYY-MM-DD: 취소 사유]`
- [2026-11-03-02] rclone 실행을 rc(`rcd` + `sync/sync`·`sync/copy`의 `_config`·`_filter`·`_async`)로 바꿔 진행률은 `core/stats` JSON으로, 중지는 `job/stop`으로 받기 — INT-007 범위 검토에서 뺌. 통과 조건: `core/stats`가 지금 stats 파서·run-eta와 같은 정보를 주는지, `job/stop` 뒤 자식 프로세스가 남지 않는지, 차단 목록을 `_config` 키에도 적용할 수 있는지, 1.65.0 지원 여부. 안전 규칙 1·2 개정 필요 [CANCEL 2026-12-28: 전환할 이유가 해소됨 — 명령줄 길이 문제는 INT-007(--filter-from), 남은 시간 정확도는 INT-004로 해결. 실행·파서·중지·안전 게이트를 다시 짜고 안전 규칙 1·2를 고쳐야 하는 비용에 비해 남는 이익이 없음]
