/**
 * 이력 화면의 순수 로직: 실행 종류(수동·자동·Windows 예약·미리보기)·상태 필터, 배지 색, 요약 문구, 다음 자동 실행 문구.
 * 상단 막대의 자동 실행 기록 모달이 쓰는 필터(방식·결과·작업·변경 없음 숨기기)와 작업 선택지도 여기 둔다.
 * DOM·window 의존 없음 (단위 테스트는 node 환경).
 *
 * @author dev-Joy 2026-10-29
 */

// ========== Internal imports ==========
import { formatBytes } from "@/shared/format";
import type { typRunStatus } from "@/shared/schemas/common";
import type { typRunRecord } from "@/shared/schemas/run";
import type { itfSchedulerState } from "@/shared/types/scheduler";

export type typHistoryKind = "manual" | "auto" | "os" | "dryRun";
/** ZBCBadge tone과 같은 값 */
export type typHistoryTone = "neutral" | "accent" | "success" | "warning" | "danger";
export type typHistoryKindFilter = "all" | typHistoryKind;
/** failed에는 일부 실패·중단됨도 들어간다 */
export type typHistoryStatusFilter = "all" | "success" | "noop" | "failed" | "blocked" | "canceled";

export interface itfHistoryFilter {
    kind: typHistoryKindFilter;
    status: typHistoryStatusFilter;
}

export const DEFAULT_HISTORY_FILTER: itfHistoryFilter = { kind: "all", status: "all" };

export const HISTORY_KIND_LABEL: Record<typHistoryKind, string> = {
    manual: "수동",
    auto: "자동",
    os: "Windows 예약",
    dryRun: "미리보기",
};

export const HISTORY_KIND_OPTIONS: ReadonlyArray<{ value: typHistoryKindFilter; label: string }> = [
    { value: "all", label: "모든 실행" },
    { value: "manual", label: "수동 실행" },
    { value: "auto", label: "자동 실행" },
    { value: "os", label: "Windows 예약 실행" },
    { value: "dryRun", label: "미리보기" },
];

export const HISTORY_STATUS_OPTIONS: ReadonlyArray<{
    value: typHistoryStatusFilter;
    label: string;
}> = [
    { value: "all", label: "모든 결과" },
    { value: "success", label: "완료" },
    { value: "noop", label: "바꿀 것 없음" },
    { value: "failed", label: "실패·일부 실패·중단됨" },
    { value: "blocked", label: "차단됨" },
    { value: "canceled", label: "중지됨" },
];

const STATUS_GROUP: Record<typRunStatus, typHistoryStatusFilter | null> = {
    running: null,
    success: "success",
    partial: "failed",
    failed: "failed",
    interrupted: "failed",
    blocked: "blocked",
    canceled: "canceled",
    noop: "noop",
};

/** 상단 자동 실행 기록 모달 전용 필터 */
export type typAutoHistoryKindFilter = "all" | "auto" | "os";

export interface itfAutoHistoryFilter {
    kind: typAutoHistoryKindFilter;
    status: typHistoryStatusFilter;
    /** "all" 또는 특정 jobId */
    jobId: string;
    /** true면 status === "noop" 행을 숨긴다 */
    hideNoop: boolean;
}

export const DEFAULT_AUTO_HISTORY_FILTER: itfAutoHistoryFilter = {
    kind: "all",
    status: "all",
    jobId: "all",
    hideNoop: false,
};

export const AUTO_HISTORY_KIND_OPTIONS: ReadonlyArray<{
    value: typAutoHistoryKindFilter;
    label: string;
}> = [
    { value: "all", label: "모든 자동 실행" },
    { value: "auto", label: "앱 자동 실행" },
    { value: "os", label: "Windows 예약 실행" },
];

/** 미리보기 > 자동(앱·Windows 예약) > 수동 */
export function historyKind(r: Pick<typRunRecord, "dryRun" | "trigger">): typHistoryKind {
    if (r.dryRun) return "dryRun";
    if (r.trigger === "scheduler") return "auto";
    return r.trigger === "os-scheduler" ? "os" : "manual";
}

export function filterHistory(
    records: readonly typRunRecord[],
    f: itfHistoryFilter,
): typRunRecord[] {
    return records.filter(
        (r) =>
            (f.kind === "all" || historyKind(r) === f.kind) &&
            (f.status === "all" || STATUS_GROUP[r.status] === f.status),
    );
}

/** 자동 실행 기록만(수동은 항상 제외) 네 조건으로 거른다 */
export function filterAutoHistory(
    records: readonly typRunRecord[],
    f: itfAutoHistoryFilter,
): typRunRecord[] {
    return records.filter(
        (r) =>
            r.trigger !== "manual" &&
            (f.kind === "all" || historyKind(r) === f.kind) &&
            (f.status === "all" || STATUS_GROUP[r.status] === f.status) &&
            (f.jobId === "all" || r.jobId === f.jobId) &&
            !(f.hideNoop && r.status === "noop"),
    );
}

/** 작업 선택지: 기록에 나온 작업만(jobId 기준 1개씩). 지금 이름을 쓰고, 없어진 작업은 기록의 이름 + "(삭제됨)" */
export function autoHistoryJobOptions(
    records: readonly typRunRecord[],
    jobs: ReadonlyArray<{ id: string; name: string }>,
): Array<{ value: string; label: string }> {
    const names = new Map(jobs.map((j) => [j.id, j.name]));
    const labels = new Map<string, string>();
    for (const r of records) {
        if (labels.has(r.jobId)) continue;
        labels.set(r.jobId, names.get(r.jobId) ?? `${r.jobName} (삭제됨)`);
    }
    return [
        { value: "all", label: "모든 작업" },
        ...Array.from(labels, ([value, label]) => ({ value, label })),
    ];
}

export function statusTone(status: typRunStatus): typHistoryTone {
    switch (status) {
        case "success":
            return "success";
        case "partial":
        case "blocked":
            return "warning";
        case "failed":
        case "interrupted":
            return "danger";
        case "running":
            return "accent";
        default:
            return "neutral";
    }
}

/** 표의 결과 요약. 예: "복사 3 · 삭제 1 · 1.5 KB · 오류 0". 통계가 없으면 계획, 둘 다 없으면 "-" */
export function historyCounts(r: Pick<typRunRecord, "stats" | "plan" | "dryRun">): string {
    const s = r.stats;
    if (s) {
        const copy = r.dryRun ? "복사 예정" : "복사";
        return `${copy} ${s.transfers} · 삭제 ${s.deletes} · ${formatBytes(s.bytes)} · 오류 ${s.errors}`;
    }
    const p = r.plan;
    if (p) {
        return `계획: 새 ${p.createFiles} · 변경 ${p.updateFiles} · 삭제 ${p.deleteFiles}`;
    }
    return "-";
}

/** 표의 내용 칸: 실패 사유(없으면 rclone이 남긴 마지막 오류, 둘 다 없으면 "-") */
export function historyMessage(r: Pick<typRunRecord, "error" | "stats">): string {
    return r.error?.message ?? r.stats?.lastError ?? "-";
}

/** 다음 자동 실행 문구(상단 막대). formatTime은 ISO → 표시 시각 */
export function nextAutoRunText(
    state: itfSchedulerState | null,
    formatTime: (iso: string) => string,
): string {
    if (!state) return "";
    if (state.paused) return "자동 실행 일시정지됨";
    if (state.running?.trigger === "scheduler") return `자동 실행 중: ‘${state.running.jobName}’`;
    if (state.running?.trigger === "os-scheduler") {
        return `Windows 예약 실행 중: ‘${state.running.jobName}’`;
    }
    if (!state.next) return "예약된 자동 실행 없음";
    return `다음 자동 실행 ${formatTime(state.next.at)} ‘${state.next.jobName}’`;
}
