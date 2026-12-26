// ========== External imports ==========
import { describe, expect, it } from "vitest";

// ========== Internal imports ==========
import {
    autoHistoryJobOptions,
    DEFAULT_AUTO_HISTORY_FILTER,
    filterAutoHistory,
    filterHistory,
    HISTORY_STATUS_OPTIONS,
    historyCounts,
    historyKind,
    nextAutoRunText,
    statusTone,
} from "@/lib/history-view";
import type { typRunRecord } from "@/shared/schemas/run";

function f_T(iso: string): string {
    return `T(${iso})`;
}

function f_Rec(over: Partial<typRunRecord>): typRunRecord {
    return {
        id: "00000000-0000-4000-8000-000000000001",
        jobId: "00000000-0000-4000-8000-000000000002",
        jobName: "작업",
        mode: "copy",
        dryRun: false,
        trigger: "manual",
        status: "success",
        phase: "finalizing",
        startedAt: "2026-10-29T00:00:00.000Z",
        finishedAt: null,
        durationMs: null,
        plan: null,
        preflight: null,
        stats: null,
        exitCode: null,
        pid: null,
        error: null,
        logFile: null,
        ...over,
    };
}

describe("history-view", () => {
    it("종류: 미리보기 > 자동 > 수동", () => {
        expect(historyKind(f_Rec({ dryRun: true, trigger: "scheduler" }))).toBe("dryRun");
        expect(historyKind(f_Rec({ trigger: "scheduler" }))).toBe("auto");
        expect(historyKind(f_Rec({}))).toBe("manual");
        expect(historyKind(f_Rec({ trigger: "os-scheduler" }))).toBe("os");
        expect(historyKind(f_Rec({ dryRun: true, trigger: "os-scheduler" }))).toBe("dryRun");
    });

    it("필터: 종류·결과(실패에는 일부 실패·중단됨 포함)", () => {
        const rows = [
            f_Rec({ status: "success" }),
            f_Rec({ status: "partial", trigger: "scheduler" }),
            f_Rec({ status: "interrupted" }),
            f_Rec({ status: "blocked", trigger: "scheduler" }),
            f_Rec({ status: "success", dryRun: true }),
        ];
        expect(filterHistory(rows, { kind: "all", status: "failed" })).toHaveLength(2);
        expect(filterHistory(rows, { kind: "auto", status: "all" })).toHaveLength(2);
        expect(filterHistory(rows, { kind: "dryRun", status: "success" })).toHaveLength(1);
        expect(filterHistory(rows, { kind: "manual", status: "blocked" })).toHaveLength(0);
    });

    it("필터: 바꿀 것 없음(noop)만 고를 수 있다", () => {
        const rows = [f_Rec({}), f_Rec({ status: "noop", trigger: "scheduler" })];
        expect(filterHistory(rows, { kind: "all", status: "noop" })).toEqual([rows[1]]);
        expect(filterHistory(rows, { kind: "all", status: "success" })).toEqual([rows[0]]);
        expect(HISTORY_STATUS_OPTIONS).toContainEqual({ value: "noop", label: "바꿀 것 없음" });
    });

    it("자동 실행 기록 필터: 수동 제외, 방식·결과·작업·변경 없음 숨기기 조합", () => {
        const other = "00000000-0000-4000-8000-000000000003";
        const app = f_Rec({ trigger: "scheduler" });
        const appNoop = f_Rec({ trigger: "scheduler", status: "noop" });
        const osNoop = f_Rec({ trigger: "os-scheduler", status: "noop", jobId: other });
        const osFail = f_Rec({ trigger: "os-scheduler", status: "partial", jobId: other });
        const rows = [f_Rec({}), app, appNoop, osNoop, osFail];
        const run = (over: Partial<typeof DEFAULT_AUTO_HISTORY_FILTER>) =>
            filterAutoHistory(rows, { ...DEFAULT_AUTO_HISTORY_FILTER, ...over });
        expect(run({})).toEqual([app, appNoop, osNoop, osFail]);
        expect(run({ hideNoop: true })).toEqual([app, osFail]);
        expect(run({ kind: "auto" })).toEqual([app, appNoop]);
        expect(run({ kind: "os", hideNoop: true })).toEqual([osFail]);
        expect(run({ status: "noop" })).toEqual([appNoop, osNoop]);
        expect(run({ status: "noop", jobId: other })).toEqual([osNoop]);
        expect(run({ status: "failed" })).toEqual([osFail]);
        expect(run({ jobId: other })).toEqual([osNoop, osFail]);
    });

    it("작업 선택지: 기록에 나온 작업만 1개씩, 지금 이름 우선·없어진 작업은 (삭제됨)", () => {
        const gone = "00000000-0000-4000-8000-000000000003";
        const rows = [
            f_Rec({ jobName: "예전 이름" }),
            f_Rec({ jobId: gone, jobName: "지운 작업" }),
            f_Rec({ jobName: "더 예전 이름" }),
        ];
        const jobs = [
            { id: rows[0]!.jobId, name: "새 이름" },
            { id: "00000000-0000-4000-8000-000000000009", name: "기록 없는 작업" },
        ];
        expect(autoHistoryJobOptions(rows, jobs)).toEqual([
            { value: "all", label: "모든 작업" },
            { value: rows[0]!.jobId, label: "새 이름" },
            { value: gone, label: "지운 작업 (삭제됨)" },
        ]);
    });

    it("배지 색·요약 문구", () => {
        expect(statusTone("failed")).toBe("danger");
        expect(statusTone("blocked")).toBe("warning");
        expect(statusTone("success")).toBe("success");
        expect(historyCounts(f_Rec({}))).toBe("-");
        expect(
            historyCounts(
                f_Rec({
                    plan: {
                        sourceFiles: 1,
                        destFiles: 1,
                        createFiles: 1,
                        updateFiles: 0,
                        deleteFiles: 2,
                        transferBytes: 0,
                        deleteBytes: 0,
                        conflictFiles: 0,
                        caseOnlyFiles: 0,
                        createDirs: 0,
                        deleteDirs: 0,
                    },
                }),
            ),
        ).toBe("계획: 새 1 · 변경 0 · 삭제 2");
    });

    it("다음 자동 실행 문구: 일시정지·자동 실행 중·없음·예약", () => {
        const t = f_T;
        expect(nextAutoRunText(null, t)).toBe("");
        expect(nextAutoRunText({ paused: true, running: null, next: null }, t)).toBe(
            "자동 실행 일시정지됨",
        );
        expect(
            nextAutoRunText(
                {
                    paused: false,
                    running: { jobId: "j", jobName: "백업", trigger: "scheduler" },
                    next: null,
                },
                t,
            ),
        ).toBe("자동 실행 중: ‘백업’");
        expect(
            nextAutoRunText(
                {
                    paused: false,
                    running: { jobId: "j", jobName: "백업", trigger: "os-scheduler" },
                    next: null,
                },
                t,
            ),
        ).toBe("Windows 예약 실행 중: ‘백업’");
        expect(nextAutoRunText({ paused: false, running: null, next: null }, t)).toBe(
            "예약된 자동 실행 없음",
        );
        expect(
            nextAutoRunText(
                { paused: false, running: null, next: { jobId: "j", jobName: "백업", at: "X" } },
                t,
            ),
        ).toBe("다음 자동 실행 T(X) ‘백업’");
    });
});
