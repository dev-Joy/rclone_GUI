// ========== External imports ==========
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ========== Internal imports ==========
import type { typRunRecord } from "@/shared/schemas/run";
import type { itfRunLogView } from "@/shared/types/history";
import { useAutoHistoryStore } from "@/stores/auto-history-store";
import { HISTORY_FETCH_LIMIT, useHistoryStore } from "@/stores/history-store";
import { createFakeApi, fakeUuid, type itfFakeApi } from "./fake-api";

const J1 = fakeUuid(1);
const J2 = fakeUuid(2);
let fake: itfFakeApi;

function f_Rec(n: number, over: Partial<typRunRecord> = {}): typRunRecord {
    return {
        id: fakeUuid(9000 + n),
        jobId: J1,
        jobName: "작업",
        mode: "copy",
        dryRun: false,
        trigger: "scheduler",
        status: "success",
        phase: "finalizing",
        startedAt: "2026-12-26T00:00:00.000Z",
        finishedAt: "2026-12-26T00:00:01.000Z",
        durationMs: 1000,
        plan: null,
        preflight: null,
        stats: null,
        exitCode: 0,
        pid: 1,
        error: null,
        logFile: "run-x.log",
        ...over,
    };
}

function f_Log(fileName: string | null): itfRunLogView {
    return { fileName, exists: fileName !== null, sizeBytes: 0, truncated: false, lines: [] };
}

function f_S() {
    return useAutoHistoryStore.getState();
}

function f_Ids(): string[] {
    return f_S().records.map((r) => r.id);
}

function f_Flush(): Promise<void> {
    return new Promise((r) => setTimeout(r, 0));
}

function f_Finish(rec: typRunRecord): void {
    fake.emitRunEvent({ type: "finished", runId: rec.id, record: rec, dryRunSummary: null });
}

beforeEach(() => {
    useAutoHistoryStore.setState(useAutoHistoryStore.getInitialState(), true);
    useHistoryStore.setState(useHistoryStore.getInitialState(), true);
    fake = createFakeApi();
    vi.stubGlobal("window", { rclonegui: fake.api });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("auto-history-store", () => {
    it("load: 모든 작업의 자동 실행만 요청한다", async () => {
        fake.setHistory([
            f_Rec(3, { trigger: "os-scheduler", jobId: J2 }),
            f_Rec(2, { trigger: "manual" }),
            f_Rec(1),
        ]);
        await f_S().load();
        expect(fake.historyQueries).toEqual([
            { triggers: ["scheduler", "os-scheduler"], limit: HISTORY_FETCH_LIMIT },
        ]);
        expect(f_Ids()).toEqual([fakeUuid(9003), fakeUuid(9001)]);
        expect(f_S()).toMatchObject({ loading: false, error: null });
    });

    it("load 실패: 문구를 남기고 받은 목록은 유지한다", async () => {
        fake.setHistory([f_Rec(1)]);
        await f_S().load();
        vi.spyOn(fake.api.history, "list").mockRejectedValueOnce(new Error("closed"));
        await f_S().load();
        expect(f_S().error).not.toBeNull();
        expect(f_S().loading).toBe(false);
        expect(f_Ids()).toHaveLength(1);
    });

    it("늦게 도착한 이전 목록·로그 응답은 버린다", async () => {
        type typListResult = Awaited<ReturnType<typeof fake.api.history.list>>;
        let resolveOld: ((r: typListResult) => void) | null = null;
        const list = vi.spyOn(fake.api.history, "list").mockImplementationOnce(
            () =>
                new Promise((r) => {
                    resolveOld = r;
                }),
        );
        fake.setHistory([f_Rec(2), f_Rec(1)]);
        const first = f_S().load();
        await f_S().load();
        (resolveOld as ((r: typListResult) => void) | null)?.({ ok: true, data: [f_Rec(1)] });
        await first;
        expect(list).toHaveBeenCalledTimes(2);
        expect(f_Ids()).toHaveLength(2);

        fake.setLogView(fakeUuid(9001), f_Log("run-1.log"));
        fake.setLogView(fakeUuid(9002), f_Log("run-2.log"));
        await Promise.all([f_S().select(fakeUuid(9001)), f_S().select(fakeUuid(9002))]);
        expect(f_S()).toMatchObject({
            selectedId: fakeUuid(9002),
            log: { fileName: "run-2.log" },
        });

        const pending = f_S().select(fakeUuid(9001));
        f_S().resetSelection();
        await pending;
        expect(f_S()).toMatchObject({ selectedId: null, log: null, logLoading: false });
    });

    it("select: noop은 로그 없음(오류 아님), 읽기 실패는 logError, null이면 닫는다", async () => {
        fake.setHistory([f_Rec(2), f_Rec(1, { status: "noop", logFile: null })]);
        fake.setLogView(fakeUuid(9001), f_Log(null));
        await f_S().load();
        await f_S().select(fakeUuid(9001));
        expect(f_S()).toMatchObject({ log: { fileName: null, exists: false }, logError: null });
        await f_S().select(fakeUuid(9002));
        expect(f_S().logError).not.toBeNull();
        await f_S().select(null);
        expect(f_S()).toMatchObject({ selectedId: null, logError: null });
    });

    it("setFilter: 변경 없음 숨기기와 결과 ‘바꿀 것 없음’은 나중에 고른 쪽에 맞춘다", () => {
        f_S().setFilter({ hideNoop: true });
        f_S().setFilter({ status: "noop" });
        expect(f_S().filter).toMatchObject({ status: "noop", hideNoop: false });
        f_S().setFilter({ hideNoop: true });
        expect(f_S().filter).toMatchObject({ status: "all", hideNoop: true });
        f_S().setFilter({ status: "failed" });
        expect(f_S().filter).toMatchObject({ status: "failed", hideNoop: true });
    });

    it("run:event finished: 자동 실행만 다시 받고 열린 상세는 유지, 해제하면 멈춘다", async () => {
        fake.setHistory([f_Rec(1)]);
        fake.setLogView(fakeUuid(9001), f_Log("run-1.log"));
        await f_S().load();
        await f_S().select(fakeUuid(9001));
        const off = f_S().subscribe();
        const before = fake.historyQueries.length;
        f_Finish(f_Rec(5, { trigger: "manual" }));
        await f_Flush();
        expect(fake.historyQueries).toHaveLength(before);

        const added = f_Rec(2, { trigger: "os-scheduler", jobId: J2, status: "noop" });
        fake.setHistory([added, f_Rec(1)]);
        f_Finish(added);
        await f_Flush();
        expect(f_Ids()).toEqual([fakeUuid(9002), fakeUuid(9001)]);
        expect(f_S()).toMatchObject({
            selectedId: fakeUuid(9001),
            log: { fileName: "run-1.log" },
        });

        off();
        f_Finish(f_Rec(3));
        await f_Flush();
        expect(fake.historyQueries).toHaveLength(before + 1);
    });

    it("이력을 비운 뒤 다시 받으면 사라진 실행·작업 선택을 푼다", async () => {
        fake.setHistory([f_Rec(1)]);
        fake.setLogView(fakeUuid(9001), f_Log("run-1.log"));
        await f_S().load();
        await f_S().select(fakeUuid(9001));
        f_S().setFilter({ jobId: J1, kind: "auto" });
        fake.setHistory([]);
        await f_S().load();
        expect(f_S()).toMatchObject({ records: [], selectedId: null, log: null });
        expect(f_S().filter).toMatchObject({ jobId: "all", kind: "auto" });
    });

    it("작업 화면 기록 탭 상태(history-store)를 바꾸지 않는다", async () => {
        fake.setHistory([f_Rec(2, { jobId: J2 }), f_Rec(1)]);
        for (const n of [1, 2]) fake.setLogView(fakeUuid(9000 + n), f_Log(`run-${n}.log`));
        const tab = useHistoryStore.getState();
        await tab.load(J1);
        tab.setFilter({ kind: "auto" });
        await tab.select(fakeUuid(9001));
        const before = useHistoryStore.getState();
        await f_S().load();
        f_S().setFilter({ kind: "os", hideNoop: true });
        await f_S().select(fakeUuid(9002));
        f_S().resetSelection();
        expect(useHistoryStore.getState()).toBe(before);
    });
});
