/**
 * 자동 실행 기록 모달: 모든 작업의 자동 실행(앱 자동 실행·Windows 예약) 기록을 최신순으로 모아 본다.
 * 상단 막대의 `자동 기록` 단추로 연다(ui-store.autoHistoryOpen, HomePage가 띄운다).
 * 열: 시작 · 작업 · 종류 · 결과 · 건수 · 걸린 시간 · 내용 · 상세·로그. 상세는 이 모달 위에 겹쳐 연다(HistoryDetailModal).
 * 상태는 auto-history-store만 쓴다(작업 화면 기록 탭에 영향 없음). 열려 있는 동안 자동 실행이 끝나면 목록을 다시 받는다.
 *
 * @author dev-Joy 2026-12-26
 */

// ========== External imports ==========
import { useEffect } from "react";

// ========== Internal imports ==========
import ZBCBadge from "@/components/ZBCBadge";
import ZBCButton from "@/components/ZBCButton";
import ZBCCheckbox from "@/components/ZBCCheckbox";
import ZBCModal from "@/components/ZBCModal";
import ZBCSelect from "@/components/ZBCSelect";
import { errorText, getApi, unwrap } from "@/lib/api";
import {
    AUTO_HISTORY_KIND_OPTIONS,
    autoHistoryJobOptions,
    filterAutoHistory,
    HISTORY_KIND_LABEL,
    HISTORY_STATUS_OPTIONS,
    historyCounts,
    historyKind,
    statusTone,
    type typAutoHistoryKindFilter,
    type typHistoryStatusFilter,
} from "@/lib/history-view";
import { runStatusText } from "@/lib/run-view";
import { formatDuration, formatLocalDateTime } from "@/shared/format";
import { useAutoHistoryStore } from "@/stores/auto-history-store";
import { useJobsStore } from "@/stores/jobs-store";
import { useToastStore } from "@/stores/toast-store";
import { useUiStore } from "@/stores/ui-store";
import { HistoryDetailModal } from "./HistoryDetail";
import styles from "./AutoHistoryModal.module.css";

/** 건수 문구가 ‘ · ’에서만 줄이 바뀌게 항목 안 공백을 줄바꿈 없는 공백으로 바꾼다(‘삭제 7’이 갈라지지 않게) */
function f_CountsText(text: string): string {
    return text
        .split(" · ")
        .map((part) => part.replaceAll(" ", "\u00a0"))
        .join("\u00a0· ");
}

export default function AutoHistoryModal() {
    // ========== hook & state 변수 선언 ==========
    const records = useAutoHistoryStore((s) => s.records);
    const loading = useAutoHistoryStore((s) => s.loading);
    const error = useAutoHistoryStore((s) => s.error);
    const filter = useAutoHistoryStore((s) => s.filter);
    const selectedId = useAutoHistoryStore((s) => s.selectedId);
    const log = useAutoHistoryStore((s) => s.log);
    const logLoading = useAutoHistoryStore((s) => s.logLoading);
    const logError = useAutoHistoryStore((s) => s.logError);
    const load = useAutoHistoryStore((s) => s.load);
    const setFilter = useAutoHistoryStore((s) => s.setFilter);
    const select = useAutoHistoryStore((s) => s.select);
    const resetSelection = useAutoHistoryStore((s) => s.resetSelection);
    const subscribe = useAutoHistoryStore((s) => s.subscribe);
    const jobs = useJobsStore((s) => s.jobs);
    const closeAutoHistory = useUiStore((s) => s.closeAutoHistory);
    const pushToast = useToastStore((s) => s.push);

    // ========== Effect (부수 효과) ==========
    // 열 때마다 새로 받고, 닫히면 구독과 열린 상세를 정리한다
    useEffect(() => {
        const off = subscribe();
        void load();
        return () => {
            off();
            resetSelection();
        };
    }, [load, resetSelection, subscribe]);

    // ========== 내부 변수 (_V) ==========
    const rows = filterAutoHistory(records, filter);
    const hiddenCount = filter.hideNoop
        ? filterAutoHistory(records, { ...filter, hideNoop: false }).length - rows.length
        : 0;
    const countText = `${rows.length}건 / 전체 ${records.length}건${
        hiddenCount > 0 ? ` (변경 없음 ${hiddenCount}건 숨김)` : ""
    }`;
    const selected = records.find((r) => r.id === selectedId) ?? null;

    // ========== 이벤트 핸들러 및 내부 함수 ==========
    const h_HideNoop = (hideNoop: boolean) => setFilter({ hideNoop });
    const h_Kind = (v: string) => setFilter({ kind: v as typAutoHistoryKindFilter });
    const h_Status = (v: string) => setFilter({ status: v as typHistoryStatusFilter });
    const h_Job = (jobId: string) => setFilter({ jobId });
    const h_Reload = () => void load();
    const h_OpenLogs = () => {
        unwrap(getApi().app.openLogsFolder()).catch((e: unknown) =>
            pushToast("error", errorText(e)),
        );
    };
    const h_Open = (runId: string) => () => void select(runId);

    return (
        <>
            <ZBCModal open title="자동 실행 기록" size="wide" onClose={closeAutoHistory}>
                <div className={styles.AutoHistoryModal}>
                    <div className={styles.toolbar}>
                        <label className={styles.srOnly} htmlFor="auto-history-kind">
                            실행 방식
                        </label>
                        <ZBCSelect
                            id="auto-history-kind"
                            name="autoHistoryKind"
                            value={filter.kind}
                            options={AUTO_HISTORY_KIND_OPTIONS}
                            onChange={h_Kind}
                        />
                        <label className={styles.srOnly} htmlFor="auto-history-status">
                            결과
                        </label>
                        <ZBCSelect
                            id="auto-history-status"
                            name="autoHistoryStatus"
                            value={filter.status}
                            options={HISTORY_STATUS_OPTIONS}
                            onChange={h_Status}
                        />
                        <label className={styles.srOnly} htmlFor="auto-history-job">
                            작업
                        </label>
                        <ZBCSelect
                            id="auto-history-job"
                            name="autoHistoryJob"
                            value={filter.jobId}
                            options={autoHistoryJobOptions(records, jobs)}
                            onChange={h_Job}
                        />
                        <ZBCCheckbox
                            id="auto-history-hide-noop"
                            name="autoHistoryHideNoop"
                            checked={filter.hideNoop}
                            onChange={h_HideNoop}
                            label="변경 없음 숨기기"
                        />
                    </div>
                    <div className={styles.toolbar}>
                        <ZBCButton onClick={h_Reload} disabled={loading}>
                            새로 고침
                        </ZBCButton>
                        <ZBCButton onClick={h_OpenLogs}>로그 폴더 열기</ZBCButton>
                        <output className={styles.count}>
                            {loading ? "불러오는 중…" : countText}
                        </output>
                    </div>
                    {error && (
                        <p className={styles.error} role="alert">
                            자동 실행 기록을 불러오지 못했습니다: {error}
                        </p>
                    )}
                    {!loading && !error && rows.length === 0 ? (
                        <p className={styles.empty}>
                            {records.length === 0
                                ? "아직 자동 실행 기록이 없습니다. 자동 실행이 끝나면 여기에 남습니다."
                                : "고른 조건에 맞는 기록이 없습니다."}
                        </p>
                    ) : (
                        <div className={styles.tableWrap}>
                            <table className={styles.table} aria-label="자동 실행 기록">
                                <thead>
                                    <tr>
                                        <th scope="col">시작</th>
                                        <th scope="col">작업</th>
                                        <th scope="col">종류</th>
                                        <th scope="col">결과</th>
                                        <th scope="col">건수</th>
                                        <th scope="col">걸린 시간</th>
                                        <th scope="col">내용</th>
                                        <th scope="col" className={styles.links}>
                                            <span className={styles.srOnly}>상세·로그</span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((r) => {
                                        const message =
                                            r.error?.message ?? r.stats?.lastError ?? "-";
                                        return (
                                            <tr key={r.id} data-status={r.status}>
                                                <td>{formatLocalDateTime(r.startedAt)}</td>
                                                <td title={r.jobName}>
                                                    <span className={styles.clamp}>
                                                        {r.jobName}
                                                    </span>
                                                </td>
                                                <td>{HISTORY_KIND_LABEL[historyKind(r)]}</td>
                                                <td>
                                                    <ZBCBadge
                                                        tone={statusTone(r.status)}
                                                        title={r.error?.message}
                                                    >
                                                        {runStatusText(r.status, r.dryRun, r.mode)}
                                                    </ZBCBadge>
                                                </td>
                                                <td className={styles.muted}>
                                                    {f_CountsText(historyCounts(r))}
                                                </td>
                                                <td>
                                                    {r.durationMs === null
                                                        ? "-"
                                                        : formatDuration(r.durationMs)}
                                                </td>
                                                <td className={styles.message} title={message}>
                                                    <span className={styles.clamp}>{message}</span>
                                                </td>
                                                <td className={styles.links}>
                                                    <button
                                                        type="button"
                                                        className={styles.link}
                                                        onClick={h_Open(r.id)}
                                                    >
                                                        상세·로그
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </ZBCModal>
            <HistoryDetailModal
                record={selected}
                log={log}
                logLoading={logLoading}
                logError={logError}
                onClose={resetSelection}
            />
        </>
    );
}
