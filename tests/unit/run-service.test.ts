// ========== External imports ==========
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// ========== Internal imports ==========
import { clsAppError } from "@/main/lib/app-error";
import type { itfBackendFeatures } from "@/main/parsers/backend-features-parser";
import {
    clsProcessSpawnError,
    type itfProcessResult,
    type itfRunProcessOptions,
    type typRunRclone,
} from "@/main/rclone/process";
import { clsActivityLock } from "@/main/services/activity-lock";
import { resolveEffectiveExcludes } from "@/main/services/effective-excludes";
import type { itfBatcherTimers } from "@/main/services/run-events";
import {
    clsRunService,
    TIME_LIMIT_CANCELED_TEXT,
    type itfRunServiceDeps,
} from "@/main/services/run-service";
import { createDefaultSettings } from "@/shared/defaults";
import { mayLeavePartial } from "@/shared/partial-files";
import type { typJob } from "@/shared/schemas/job";
import type { typActiveRunFile, typRunRecord } from "@/shared/schemas/run";
import type { itfCompareResult, itfCompareSummary } from "@/shared/types/compare";
import type { typRunEvent } from "@/shared/types/run";
import { fixtureLines } from "./fixtures";

const BIN = "C:\\fake\\rclone.exe";
const CONF = "C:\\fake\\rclone.conf";
const SRC = "C:\\fake\\src";
const DST = "C:\\fake\\dst";
const JOB_ID = "00000000-0000-4000-8000-000000000001";
const TOKEN = "f".repeat(32);
const PID = 4242;
const T0 = Date.parse("2026-10-28T00:00:00.000Z");

const logsRoot = mkdtempSync(join(tmpdir(), "rclonegui-runsvc-"));
afterAll(() => rmSync(logsRoot, { recursive: true, force: true }));

function f_Job(over: Partial<typJob> = {}): typJob {
    const { excludes, ...options } = createDefaultSettings().defaults;
    return {
        id: JOB_ID,
        name: "실행 작업",
        notes: "",
        source: SRC,
        destination: DST,
        mode: "copy",
        scope: "files",
        excludes: [...excludes],
        excludePatternIds: [],
        options,
        configPathOverride: null,
        backupDir: null,
        autoSync: {
            enabled: false,
            intervalMinutes: 60,
            allowDeletes: false,
            kind: "interval",
            timeOfDay: "09:00",
            weekdays: 62,
            backend: "app",
            nextRunAt: null,
            lastAutoRunAt: null,
        },
        rev: 0,
        createdAt: "2026-10-28T00:00:00.000Z",
        updatedAt: "2026-10-28T00:00:00.000Z",
        groupId: null,
        lastRun: null,
        ...over,
    };
}

function f_Summary(over: Partial<itfCompareSummary> = {}): itfCompareSummary {
    return {
        sourceFiles: 4,
        destFiles: 3,
        createFiles: 2,
        updateFiles: 2,
        deleteFiles: 2,
        sameFiles: 1,
        conflictFiles: 0,
        conflictGroups: 0,
        createBytes: 10,
        updateBytes: 14,
        deleteBytes: 8,
        transferBytes: 24,
        caseOnlyFiles: 0,
        hashComparedFiles: 0,
        hashUnavailableFiles: 0,
        createDirs: 0,
        deleteDirs: 0,
        ...over,
    };
}

/** 공용 패턴 없는 작업의 제외 해시(테스트 작업은 기본 excludes만 쓴다) */
const NO_LIBRARY = { patternsFor: (ids: readonly string[]) => ids.map((id) => `lib-${id}`) };

function f_ExcludeHash(job: typJob): string {
    return resolveEffectiveExcludes(job, NO_LIBRARY).snapshotHash;
}

function f_Compare(over: Partial<itfCompareResult> = {}): itfCompareResult {
    return {
        jobId: JOB_ID,
        jobRev: 0,
        createdAt: new Date(T0).toISOString(),
        durationMs: 1,
        mode: "copy",
        scope: "files",
        method: { checkHashes: false, modtimeToleranceMs: 2000, caseInsensitive: true },
        destMissing: false,
        destCanHaveEmptyDirs: true,
        summary: f_Summary(),
        entries: [],
        dirChanges: [],
        warnings: [],
        planToken: TOKEN,
        excludeHash: f_ExcludeHash(f_Job()),
        ...over,
    };
}

/** sync 비교 결과. 대상 100개 중 2개 삭제(대량 아님), sync-dryrun fixture와 같은 계획 */
function f_SyncCompare(over: Partial<itfCompareSummary> = {}): itfCompareResult {
    return f_Compare({ mode: "sync", summary: f_Summary({ destFiles: 100, ...over }) });
}

/** sync-dryrun·sync-real·backup-both-* fixture가 지우는 폴더 1개. 파일만 범위도 sync면 사전 확인에서 맞춰 본다 */
const ONE_DIR = { deleteDirs: 1 };

function f_StatsLine(stats: Record<string, unknown>): string {
    return JSON.stringify({ level: "info", msg: "", stats });
}

function f_Res(over: Partial<itfProcessResult> = {}): itfProcessResult {
    return {
        exitCode: 0,
        signal: null,
        stdout: "",
        stdoutBytes: Buffer.alloc(0),
        stdoutTruncated: false,
        stderrTail: "",
        timedOut: false,
        canceled: false,
        durationMs: 1,
        closed: true,
        ...over,
    };
}

interface itfProc {
    args: string[];
    opts: Omit<itfRunProcessOptions, "env">;
    aborts: number;
    finish: (lines: string[], over?: Partial<itfProcessResult>) => void;
}

/** 타이머가 저절로 돌지 않는다(flush로만 보냄) → 이벤트 순서가 정해진다 */
const NO_TIMERS: itfBatcherTimers = {
    setTimeout: () => 1,
    clearTimeout: () => undefined,
    now: () => T0,
};

interface itfHarnessOptions {
    job?: typJob;
    compare?: itfCompareResult | null;
    /** null이면 프로세스를 직접 끝낸다(procs[i].finish) */
    script?: { lines: string[]; over?: Partial<itfProcessResult> } | null;
    /** 프로세스 순서별 스크립트(사전 확인 → 실제 실행). 있으면 script 대신 쓴다 */
    scripts?: Array<{ lines: string[]; over?: Partial<itfProcessResult> } | null>;
    safety?: Partial<ReturnType<typeof createDefaultSettings>["safety"]>;
    spawnError?: string;
    /** 취소했을 때 프로세스 결과 */
    cancelResult?: Partial<itfProcessResult>;
    /** 자동 실행 비교 결과(기본: compare). Error면 실패, "hang"이면 취소될 때까지 기다린다 */
    autoCompare?: itfCompareResult | Error | "hang";
    /** rclone 감지 실패 */
    requireError?: clsAppError;
    /** backend features 결과(기본: Move 지원) */
    features?: itfBackendFeatures;
    /** history.begin 실패 주입 */
    beginError?: Error;
    /** 실제 sync 뒤 남은 폴더 확인(기본: 남은 폴더 0) */
    countResidual?: itfRunServiceDeps["countResidual"];
}

let caseNo = 0;

function f_Harness(o: itfHarnessOptions = {}) {
    caseNo += 1;
    const logsDir = join(logsRoot, `c${caseNo}`);
    const job = o.job ?? f_Job();
    const compare = o.compare === undefined ? f_Compare() : o.compare;
    const procs: itfProc[] = [];
    const events: typRunEvent[] = [];
    const logs: string[] = [];
    const begun: typRunRecord[] = [];
    const patches: Array<Partial<typRunRecord>> = [];
    const bookkeeping: unknown[] = [];
    const invalidated: string[] = [];
    const requirePlanCalls: string[] = [];
    const activeOps: string[] = [];
    const written: typActiveRunFile[] = [];
    const autoCompareCalls: string[] = [];
    const featureCalls: string[] = [];
    let idSeq = 0;
    const script = o.script === undefined ? { lines: fixtureLines("copy-dryrun") } : o.script;

    const run: typRunRclone = (_bin, args, opts) =>
        new Promise((resolve, reject) => {
            if (o.spawnError) {
                reject(new clsProcessSpawnError(o.spawnError, "spawn"));
                return;
            }
            const proc: itfProc = {
                args: [...args],
                opts,
                aborts: 0,
                finish: (lines, over = {}) => {
                    for (const line of lines) opts.onStderrLine?.(line);
                    resolve(f_Res(over));
                },
            };
            opts.signal?.addEventListener("abort", () => {
                proc.aborts += 1;
                resolve(f_Res({ canceled: true, exitCode: null, ...o.cancelResult }));
            });
            const mine = o.scripts ? (o.scripts[procs.length] ?? null) : script;
            procs.push(proc);
            opts.onSpawn?.(PID + procs.length - 1);
            if (mine) setTimeout(() => proc.finish(mine.lines, mine.over), 0);
        });

    const activity = new clsActivityLock();
    const deps: itfRunServiceDeps = {
        jobs: {
            get: (id) => {
                if (id !== job.id) throw new clsAppError("NOT_FOUND", "작업을 찾을 수 없습니다.");
                return job;
            },
            setBookkeeping: async (id, b) => {
                bookkeeping.push({ id, ...b });
                return job;
            },
        },
        settings: {
            get: () => {
                const st = createDefaultSettings();
                return { ...st, safety: { ...st.safety, ...o.safety } };
            },
        },
        rcloneEnv: {
            require: async () => {
                if (o.requireError) throw o.requireError;
                return { binaryPath: BIN, configPath: CONF };
            },
            resolveConfigFor: async () => CONF,
            listRemotesAt: async () => ["x", "test-remote", "gd", "remote"],
        },
        compare: {
            compareForAuto: (jobId, signal) => {
                autoCompareCalls.push(jobId);
                const ac = o.autoCompare === undefined ? compare : o.autoCompare;
                if (ac === "hang") {
                    return new Promise((_resolve, reject) => {
                        signal.addEventListener("abort", () =>
                            reject(new clsAppError("CANCELED", "비교를 중지했습니다.")),
                        );
                    });
                }
                if (ac instanceof Error) return Promise.reject(ac);
                if (!ac) return Promise.reject(new clsAppError("INTERNAL"));
                return Promise.resolve(ac);
            },
            requirePlan: (jobId, token, excludeHash) => {
                requirePlanCalls.push(token);
                if (!compare || token !== compare.planToken) throw new clsAppError("PLAN_REQUIRED");
                if (excludeHash !== compare.excludeHash) {
                    throw new clsAppError(
                        "PLAN_STALE",
                        "제외 패턴이 바뀌었습니다. 다시 비교하세요.",
                    );
                }
                return compare;
            },
            invalidate: (jobId) => {
                invalidated.push(jobId);
            },
            get: () => compare,
        },
        history: {
            begin: async (rec) => {
                if (o.beginError) throw o.beginError;
                begun.push(rec);
                return rec;
            },
            patch: async (id, p) => {
                patches.push(p);
                return { ...begun.find((r) => r.id === id)!, ...p };
            },
        },
        activity,
        activeRun: {
            write: async (rec) => {
                activeOps.push("write");
                written.push(rec);
            },
            clear: async () => {
                activeOps.push("clear");
            },
        },
        logsDir,
        excludes: NO_LIBRARY,
        excludeFileDir: join(logsDir, "exclude-files"),
        features: {
            features: async (root) => {
                featureCalls.push(root);
                return o.features ?? { canMove: true, canHaveEmptyDirs: true };
            },
        },
        logger: { info: (m) => logs.push(m), warn: (m) => logs.push(m) },
        run,
        countResidual: o.countResidual ?? (async () => 0),
        now: () => new Date(T0),
        newId: () => {
            idSeq += 1;
            return `00000000-0000-4000-8000-${String(900 + idSeq).padStart(12, "0")}`;
        },
        emit: (e) => events.push(e),
        timers: NO_TIMERS,
    };
    const svc = new clsRunService(deps);
    return {
        svc,
        activity,
        procs,
        events,
        logs,
        begun,
        patches,
        bookkeeping,
        invalidated,
        requirePlanCalls,
        activeOps,
        written,
        autoCompareCalls,
        featureCalls,
        logsDir,
        excludeFileDir: join(logsDir, "exclude-files"),
        finished: () => events.filter((e) => e.type === "finished"),
    };
}

async function f_Err(p: Promise<unknown>): Promise<clsAppError> {
    const e = await p.then(
        () => null,
        (x: unknown) => x,
    );
    expect(e).toBeInstanceOf(clsAppError);
    return e as clsAppError;
}

async function f_Done(h: ReturnType<typeof f_Harness>): Promise<typRunRecord> {
    expect(await h.svc.whenIdle(2000)).toBe(true);
    const f = h.finished();
    expect(f).toHaveLength(1);
    const e = f[0]!;
    if (e.type !== "finished") throw new Error("finished 아님");
    return e.record;
}

describe("clsRunService 미리보기(dry-run)", () => {
    it("토큰 없이 실행, --dry-run, 이벤트 순서(started 처음·finished 마지막 1회), 집계", async () => {
        const h = f_Harness();
        const { runId } = await h.svc.start({ jobId: JOB_ID, dryRun: true });
        const rec = await f_Done(h);
        expect(rec).toMatchObject({ id: runId, status: "success", dryRun: true, pid: PID });
        expect(h.requirePlanCalls).toEqual([]);
        expect(h.procs[0]!.args).toContain("--dry-run");
        expect(h.procs[0]!.opts.timeoutMs).toBeNull();
        expect(h.procs[0]!.opts.collectStdout).toBe(false);
        const types = h.events.map((e) => e.type);
        expect(types[0]).toBe("started");
        expect(types.at(-1)).toBe("finished");
        expect(types).toContain("stats");
        expect(types).toContain("log");
        expect(types.indexOf("phase")).toBeLessThan(types.indexOf("finished"));
        const fin = h.finished()[0]!;
        if (fin.type !== "finished") throw new Error();
        expect(fin.dryRunSummary).toMatchObject({ copyFiles: 3, touchFiles: 1, deleteFiles: 0 });
        // 유효한 비교 결과가 있으면 계획을 남긴다(copy: 삭제 0)
        expect(rec.plan).toMatchObject({ createFiles: 2, updateFiles: 2, deleteFiles: 0 });
        expect(rec.stats).toMatchObject({ transfers: 3 });
    });

    it("dry-run은 비교 결과를 무효화하지 않고 lastRun도 바꾸지 않는다", async () => {
        const h = f_Harness();
        await h.svc.start({ jobId: JOB_ID, dryRun: true });
        await f_Done(h);
        expect(h.invalidated).toEqual([]);
        expect(h.bookkeeping).toEqual([]);
        expect(h.begun).toHaveLength(1);
        expect(h.activity.current()).toBeNull();
    });

    it("sync 작업도 미리보기는 된다(--max-delete 없음)", async () => {
        const h = f_Harness({
            job: f_Job({ mode: "sync" }),
            script: { lines: fixtureLines("sync-dryrun") },
        });
        await h.svc.start({ jobId: JOB_ID, dryRun: true });
        await f_Done(h);
        expect(h.procs[0]!.args[0]).toBe("sync");
        expect(h.procs[0]!.args).toContain("--dry-run");
        expect(h.procs[0]!.args).not.toContain("--max-delete");
    });

    it("active-run: 시작 후 기록(pid·이미지 이름) → 끝나면 삭제", async () => {
        const h = f_Harness();
        await h.svc.start({ jobId: JOB_ID, dryRun: true });
        await f_Done(h);
        expect(h.activeOps).toEqual(["write", "clear"]);
        expect(h.written[0]).toMatchObject({ pid: PID, imageName: "rclone.exe", jobId: JOB_ID });
    });

    it("실행 로그 파일: 경로·설정 파일은 가리고 rclone 줄은 남긴다. app.log에는 경로 없음", async () => {
        const h = f_Harness();
        await h.svc.start({ jobId: JOB_ID, dryRun: true });
        const rec = await f_Done(h);
        const files = readdirSync(h.logsDir).filter((n) => n.endsWith(".log"));
        expect(files).toEqual([rec.logFile]);
        expect(rec.logFile).toMatch(/^run-\d{8}-\d{6}-00000000-00000000\.log$/);
        const text = readFileSync(join(h.logsDir, rec.logFile!), "utf8");
        expect(text).toContain("-- <원본> <대상>");
        expect(text).toContain("--config <설정 파일>");
        expect(text).not.toContain("fake");
        expect(text).toContain("Skipped copy as --dry-run is set");
        expect(text).toMatch(/# 종료: .* status=success exit=0/);
        for (const line of h.logs) expect(line).not.toMatch(/fake|한글|touch\.txt/);
    });
});

describe("clsRunService 실제 copy", () => {
    it("planToken + 확인한 삭제 수 0 → --dry-run 없이 실행, lastRun 갱신, 비교 무효화", async () => {
        const h = f_Harness({ script: { lines: fixtureLines("copy-real") } });
        const { runId } = await h.svc.start({
            jobId: JOB_ID,
            dryRun: false,
            planToken: TOKEN,
            confirmedDeletes: 0,
        });
        const rec = await f_Done(h);
        expect(h.procs[0]!.args).not.toContain("--dry-run");
        expect(h.procs[0]!.args).not.toContain("--max-delete");
        expect(rec).toMatchObject({ status: "success", dryRun: false });
        expect(rec.plan).toMatchObject({ createFiles: 2, updateFiles: 2, deleteFiles: 0 });
        expect(h.invalidated).toEqual([JOB_ID]);
        expect(h.bookkeeping).toEqual([
            { id: JOB_ID, lastRun: { runId, at: new Date(T0).toISOString(), status: "success" } },
        ]);
        const fin = h.finished()[0]!;
        if (fin.type !== "finished") throw new Error();
        expect(fin.dryRunSummary).toBeNull();
    });

    it("AC-11: 외부 종료(4294967295) → 이력 exitCode -1, 로그 exit=-1(0xFFFFFFFF)", async () => {
        const h = f_Harness({ script: { lines: [], over: { exitCode: 4294967295 } } });
        await h.svc.start({ jobId: JOB_ID, dryRun: false, planToken: TOKEN, confirmedDeletes: 0 });
        const rec = await f_Done(h);
        expect(rec.status).toBe("failed");
        expect(rec.error?.code).toBe("RCLONE_KILLED");
        expect(rec.exitCode).toBe(-1);
        const text = readFileSync(join(h.logsDir, rec.logFile!), "utf8");
        expect(text).toMatch(/# 종료: .* status=failed exit=-1\(0xFFFFFFFF\)/);
        expect(h.logs.some((l) => l.includes("exit=-1(0xFFFFFFFF)"))).toBe(true);
    });

    it("finished 이벤트를 받을 때는 락이 이미 풀려 있다", async () => {
        const h = f_Harness({ script: { lines: fixtureLines("copy-real") } });
        const lockAtFinish: unknown[] = [];
        const origPush = h.events.push.bind(h.events);
        h.events.push = (...items: typRunEvent[]) => {
            for (const e of items)
                if (e.type === "finished") lockAtFinish.push(h.activity.current());
            return origPush(...items);
        };
        await h.svc.start({ jobId: JOB_ID, dryRun: false, planToken: TOKEN, confirmedDeletes: 0 });
        await f_Done(h);
        expect(lockAtFinish).toEqual([null]);
    });
});

describe("clsRunService 실제 실행 게이트", () => {
    const cases: Array<{
        name: string;
        code: string;
        opts?: itfHarnessOptions;
        input: Record<string, unknown>;
    }> = [
        {
            name: "sync 확인한 삭제 수 불일치 → SAFETY_BLOCKED",
            code: "SAFETY_BLOCKED",
            opts: { job: f_Job({ mode: "sync" }), compare: f_SyncCompare() },
            input: { planToken: TOKEN, confirmedDeletes: 1 },
        },
        {
            name: "sync 빈 원본(S7) → EMPTY_SOURCE_BLOCKED",
            code: "EMPTY_SOURCE_BLOCKED",
            opts: {
                job: f_Job({ mode: "sync" }),
                compare: f_SyncCompare({
                    sourceFiles: 0,
                    createFiles: 0,
                    updateFiles: 0,
                    deleteFiles: 100,
                }),
            },
            input: { planToken: TOKEN, confirmedDeletes: 100, confirmLargeDeletes: true },
        },
        {
            name: "sync + ignoreErrors(S15) → SAFETY_BLOCKED",
            code: "SAFETY_BLOCKED",
            opts: {
                job: f_Job({
                    mode: "sync",
                    options: { ...f_Job().options, ignoreErrors: true },
                }),
                compare: f_SyncCompare(),
            },
            input: { planToken: TOKEN, confirmedDeletes: 2 },
        },
        {
            name: "대량 삭제(S11) 확인 없음 → SAFETY_BLOCKED",
            code: "SAFETY_BLOCKED",
            opts: { job: f_Job({ mode: "sync" }), compare: f_SyncCompare({ destFiles: 3 }) },
            input: { planToken: TOKEN, confirmedDeletes: 2 },
        },
        {
            name: "대량 삭제 confirmLargeDeletes:false → SAFETY_BLOCKED",
            code: "SAFETY_BLOCKED",
            opts: {
                job: f_Job({ mode: "sync" }),
                compare: f_SyncCompare(),
                safety: { deleteConfirmFiles: 0 },
            },
            input: { planToken: TOKEN, confirmedDeletes: 2, confirmLargeDeletes: false },
        },
        {
            name: "sync 형식 충돌 → SAFETY_BLOCKED",
            code: "SAFETY_BLOCKED",
            opts: { job: f_Job({ mode: "sync" }), compare: f_SyncCompare({ conflictFiles: 1 }) },
            input: { planToken: TOKEN, confirmedDeletes: 2 },
        },
        {
            name: "토큰 없음 → PLAN_REQUIRED",
            code: "PLAN_REQUIRED",
            input: { confirmedDeletes: 0 },
        },
        {
            name: "다른 토큰 → PLAN_REQUIRED",
            code: "PLAN_REQUIRED",
            input: { planToken: "0".repeat(32), confirmedDeletes: 0 },
        },
        {
            name: "비교 결과 없음 → PLAN_REQUIRED",
            code: "PLAN_REQUIRED",
            opts: { compare: null },
            input: { planToken: TOKEN, confirmedDeletes: 0 },
        },
        {
            name: "확인한 삭제 수 없음 → SAFETY_BLOCKED",
            code: "SAFETY_BLOCKED",
            input: { planToken: TOKEN },
        },
        {
            name: "확인한 삭제 수 불일치(copy는 0) → SAFETY_BLOCKED",
            code: "SAFETY_BLOCKED",
            input: { planToken: TOKEN, confirmedDeletes: 2 },
        },
        {
            name: "형식 충돌 → SAFETY_BLOCKED",
            code: "SAFETY_BLOCKED",
            opts: { compare: f_Compare({ summary: f_Summary({ conflictFiles: 1 }) }) },
            input: { planToken: TOKEN, confirmedDeletes: 0 },
        },
        {
            name: "대소문자만 다른 항목 → SAFETY_BLOCKED",
            code: "SAFETY_BLOCKED",
            opts: { compare: f_Compare({ summary: f_Summary({ caseOnlyFiles: 1 }) }) },
            input: { planToken: TOKEN, confirmedDeletes: 0 },
        },
        {
            name: "경로 오류(대상이 원본 안) → SAFETY_BLOCKED",
            code: "SAFETY_BLOCKED",
            opts: { job: f_Job({ destination: `${SRC}\\sub` }) },
            input: { planToken: TOKEN, confirmedDeletes: 0 },
        },
    ];
    for (const c of cases) {
        it(`${c.name}, 이력·프로세스 0회, 락 해제`, async () => {
            const h = f_Harness(c.opts);
            const e = await f_Err(h.svc.start({ jobId: JOB_ID, dryRun: false, ...c.input }));
            expect(e.code).toBe(c.code);
            expect(h.begun).toEqual([]);
            expect(h.procs).toEqual([]);
            expect(h.events).toEqual([]);
            expect(h.activity.current()).toBeNull();
        });
    }

    it("PLAN_STALE은 그대로 전달한다", async () => {
        const h = f_Harness();
        const svc = new clsRunService({
            jobs: { get: () => f_Job(), setBookkeeping: async () => f_Job() },
            settings: { get: () => createDefaultSettings() },
            rcloneEnv: {
                require: async () => ({ binaryPath: BIN, configPath: CONF }),
                resolveConfigFor: async () => CONF,
                listRemotesAt: async () => ["x", "test-remote", "gd", "remote"],
            },
            compare: {
                requirePlan: () => {
                    throw new clsAppError("PLAN_STALE");
                },
                invalidate: () => undefined,
                get: () => null,
                compareForAuto: async () => {
                    throw new clsAppError("INTERNAL");
                },
            },
            history: { begin: async (r) => r, patch: async () => h.begun[0]! },
            activity: new clsActivityLock(),
            activeRun: { write: async () => undefined, clear: async () => undefined },
            logsDir: h.logsDir,
            excludes: NO_LIBRARY,
            excludeFileDir: join(h.logsDir, "exclude-files"),
            features: { features: async () => ({ canMove: true, canHaveEmptyDirs: true }) },
            logger: { info: () => undefined, warn: () => undefined },
        });
        const e = await f_Err(
            svc.start({ jobId: JOB_ID, dryRun: false, planToken: TOKEN, confirmedDeletes: 0 }),
        );
        expect(e.code).toBe("PLAN_STALE");
    });
});

describe("clsRunService 락·취소·실패", () => {
    it("remote 이름 변경 중이면 경로·remote 확인보다 먼저 BUSY, 자동 실행도 이력·예약 변경 없음", async () => {
        const h = f_Harness({
            job: f_Job({ source: "no-such-remote:x" }),
        });
        const release = h.activity.beginExclusive();
        const manual = await f_Err(h.svc.start({ jobId: JOB_ID, dryRun: true }));
        const auto = await f_Err(h.svc.startAuto(JOB_ID));
        expect([manual.code, auto.code]).toEqual(["BUSY", "BUSY"]);
        expect(h.begun).toEqual([]);
        expect(h.bookkeeping).toEqual([]);
        expect(h.events).toEqual([]);
        release();
        // 풀리면 원래 오류가 나고, 실패한 시작은 공유 보유를 남기지 않는다
        const after = await f_Err(h.svc.start({ jobId: JOB_ID, dryRun: true }));
        expect(after.code).toBe("REMOTE_NOT_FOUND");
        h.activity.beginExclusive()();
    });

    it("비교 중이면 BUSY(이력·프로세스 없음), 실행 중 두 번째 시작도 BUSY", async () => {
        const h = f_Harness({ script: null });
        const release = h.activity.acquire(
            { kind: "compare", jobId: JOB_ID, startedAt: new Date(T0).toISOString() },
            () => "busy",
        );
        const e1 = await f_Err(h.svc.start({ jobId: JOB_ID, dryRun: true }));
        expect(e1.code).toBe("BUSY");
        expect(e1.message).toContain("‘실행 작업’ 작업을 비교하는 중");
        expect(h.begun).toEqual([]);
        release();
        await h.svc.start({ jobId: JOB_ID, dryRun: true });
        const e2 = await f_Err(h.svc.start({ jobId: JOB_ID, dryRun: true }));
        expect(e2.code).toBe("BUSY");
        expect(e2.message).toContain("실행하는 중");
        expect(h.begun).toHaveLength(1);
        expect(h.svc.isRunningJob(JOB_ID)).toBe(true);
        await f_WaitProcs(h, 1);
        h.procs[0]!.finish([]);
        await f_Done(h);
        expect(h.svc.isRunningJob(JOB_ID)).toBe(false);
    });

    it("getActive: 진행 중 스냅샷(최근 로그·단계·집계), 끝나면 null", async () => {
        const h = f_Harness({ script: null });
        const { runId } = await h.svc.start({ jobId: JOB_ID, dryRun: true });
        await f_WaitProcs(h, 1);
        h.procs[0]!.opts.onStderrLine?.(fixtureLines("copy-dryrun")[0]!);
        const snap = h.svc.getActive();
        expect(snap).toMatchObject({
            runId,
            phase: "transferring",
            status: "running",
            cancelRequested: false,
        });
        expect(snap?.tail).toHaveLength(1);
        expect(snap?.dryRunSummary?.copyFiles).toBe(1);
        snap?.tail.push(snap.tail[0]!);
        expect(h.svc.getActive()?.tail).toHaveLength(1);
        h.procs[0]!.finish([]);
        await f_Done(h);
        expect(h.svc.getActive()).toBeNull();
    });

    it("취소는 한 번만 abort(idempotent), 결과 canceled, 다른 runId는 무시", async () => {
        const h = f_Harness({ script: null });
        const { runId } = await h.svc.start({ jobId: JOB_ID, dryRun: true });
        await f_WaitProcs(h, 1);
        h.svc.cancel("00000000-0000-4000-8000-000000000999");
        expect(h.procs[0]!.aborts).toBe(0);
        h.svc.cancel(runId);
        h.svc.cancel(runId);
        expect(h.svc.getActive()?.cancelRequested).toBe(true);
        const rec = await f_Done(h);
        expect(h.procs[0]!.aborts).toBe(1);
        expect(rec.status).toBe("canceled");
        expect(rec.error?.code).toBe("CANCELED");
        // dry-run은 대상에 쓰지 않는다
        expect(rec.transferStarted).toBe(false);
        expect(mayLeavePartial(rec)).toBe(false);
        h.svc.cancel(runId);
    });

    it("실제 copy 취소도 lastRun(canceled)·비교 무효화", async () => {
        const h = f_Harness({ script: null });
        const { runId } = await h.svc.start({
            jobId: JOB_ID,
            dryRun: false,
            planToken: TOKEN,
            confirmedDeletes: 0,
        });
        await f_WaitProcs(h, 1);
        h.svc.cancel(runId);
        const rec = await f_Done(h);
        expect(h.invalidated).toEqual([JOB_ID]);
        expect(h.bookkeeping).toEqual([
            expect.objectContaining({ lastRun: expect.objectContaining({ status: "canceled" }) }),
        ]);
        // 전송 중 취소: 대상에 .partial이 남을 수 있다
        expect(rec.transferStarted).toBe(true);
        expect(h.patches.some((p) => p.transferStarted === true)).toBe(true);
        expect(mayLeavePartial(rec)).toBe(true);
    });

    it("실제 실행에서 rclone을 시작하지 못하면 transferStarted false(.partial 안내 없음)", async () => {
        const h = f_Harness({ spawnError: "ENOENT" });
        await h.svc.start({ jobId: JOB_ID, dryRun: false, planToken: TOKEN, confirmedDeletes: 0 });
        const rec = await f_Done(h);
        expect(rec.status).toBe("failed");
        expect(rec.transferStarted).toBe(false);
        expect(mayLeavePartial(rec)).toBe(false);
    });

    it("프로세스 종료를 확인하지 못하면(closed:false) active-run을 남긴다", async () => {
        const h = f_Harness({ script: null, cancelResult: { closed: false } });
        const { runId } = await h.svc.start({ jobId: JOB_ID, dryRun: true });
        await f_WaitProcs(h, 1);
        h.svc.cancel(runId);
        await f_Done(h);
        expect(h.activeOps).toEqual(["write"]);
    });

    it("rclone을 시작하지 못하면(ENOENT) failed 이력, 락 해제, finished 1회", async () => {
        const h = f_Harness({ spawnError: "ENOENT" });
        await h.svc.start({ jobId: JOB_ID, dryRun: true });
        const rec = await f_Done(h);
        expect(rec.status).toBe("failed");
        expect(rec.error?.code).toBe("RCLONE_NOT_FOUND");
        expect(rec.pid).toBeNull();
        expect(h.activity.current()).toBeNull();
        expect(h.activeOps).toEqual(["clear"]);
    });

    it("exit 3 → failed PATH_NOT_FOUND, 오류 줄 detail", async () => {
        const err = JSON.stringify({ level: "error", msg: "directory not found" });
        const h = f_Harness({ script: { lines: [err], over: { exitCode: 3 } } });
        await h.svc.start({ jobId: JOB_ID, dryRun: true });
        const rec = await f_Done(h);
        expect(rec.status).toBe("failed");
        expect(rec.error).toMatchObject({ code: "PATH_NOT_FOUND", detail: "directory not found" });
    });

    it("whenIdle: 실행이 없으면 바로 true, 끝나지 않으면 false", async () => {
        const h = f_Harness({ script: null });
        expect(await h.svc.whenIdle(10)).toBe(true);
        await h.svc.start({ jobId: JOB_ID, dryRun: true });
        await f_WaitProcs(h, 1);
        expect(await h.svc.whenIdle(10)).toBe(false);
        h.procs[0]!.finish([]);
        expect(await h.svc.whenIdle(1000)).toBe(true);
    });
});

function f_SyncJob(preflight = true): typJob {
    return f_Job({
        mode: "sync",
        options: { ...f_Job().options, preflightBeforeDestructive: preflight },
    });
}

/** --filter-from 값 */
function f_FilterFromArg(args: readonly string[]): string {
    return args[args.indexOf("--filter-from") + 1]!;
}

describe("clsRunService 실제 sync (Phase 7)", () => {
    const SYNC_INPUT = { jobId: JOB_ID, dryRun: false, planToken: TOKEN, confirmedDeletes: 2 };
    const ONE_DIR_INPUT = { ...SYNC_INPUT, confirmedDeleteDirs: 1 };

    it("제외 패턴 파일: 사전 확인·실제 실행이 같은 --filter-from 파일을 쓰고, 끝나면 지운다", async () => {
        const many = Array.from({ length: 70 }, (_v, i) => `p${i}/**`);
        const job = { ...f_SyncJob(), excludes: [...many, "#keep"] };
        const h = f_Harness({
            job,
            compare: { ...f_SyncCompare(ONE_DIR), excludeHash: f_ExcludeHash(job) },
            scripts: [null, null],
        });
        await h.svc.start(ONE_DIR_INPUT);
        for (let i = 0; i < 200 && h.procs.length < 1; i += 1) {
            await new Promise((r) => setTimeout(r, 1));
        }
        const file = f_FilterFromArg(h.procs[0]!.args);
        expect(existsSync(file)).toBe(true);
        expect(readFileSync(file, "utf8")).toBe(
            [...many, "#keep"].map((x) => `- ${x}`).join("\n") + "\n",
        );
        expect(h.procs[0]!.args).not.toContain("--exclude");
        h.procs[0]!.finish(fixtureLines("sync-dryrun"));
        for (let i = 0; i < 200 && h.procs.length < 2; i += 1) {
            await new Promise((r) => setTimeout(r, 1));
        }
        expect(f_FilterFromArg(h.procs[1]!.args)).toBe(file);
        h.procs[1]!.finish(fixtureLines("sync-real"));
        const rec = await f_Done(h);
        expect(rec.status).toBe("success");
        expect(existsSync(file)).toBe(false);
        expect(readdirSync(h.excludeFileDir)).toEqual([]);
        const text = readFileSync(join(h.logsDir, rec.logFile!), "utf8");
        expect(text).toContain("--filter-from <제외 파일>");
        expect(text).not.toContain("excl-run-");
        expect(text).not.toContain("#keep");
    });

    it("수동 실행: 비교 뒤 제외 패턴이 바뀌면(해시 다름) PLAN_STALE, 이력·프로세스 없음", async () => {
        const job = { ...f_SyncJob(), excludes: ["바뀜/**"] };
        const h = f_Harness({ job, compare: f_SyncCompare() });
        const e = await f_Err(h.svc.start(SYNC_INPUT));
        expect(e.code).toBe("PLAN_STALE");
        expect(h.begun).toEqual([]);
        expect(h.procs).toEqual([]);
    });

    it("사전 확인 일치 → spawn 2회(1차 --dry-run·--max-delete 없음, 2차 --max-delete 2), 단계 순서", async () => {
        const h = f_Harness({
            job: f_SyncJob(),
            compare: f_SyncCompare(ONE_DIR),
            scripts: [{ lines: fixtureLines("sync-dryrun") }, { lines: fixtureLines("sync-real") }],
        });
        const { runId } = await h.svc.start(ONE_DIR_INPUT);
        const rec = await f_Done(h);
        expect(h.procs).toHaveLength(2);
        expect(h.procs[0]!.args).toContain("--dry-run");
        expect(h.procs[0]!.args).not.toContain("--max-delete");
        expect(h.procs[1]!.args).not.toContain("--dry-run");
        const md = h.procs[1]!.args.indexOf("--max-delete");
        expect(h.procs[1]!.args[md + 1]).toBe("2");
        const phases = h.events.flatMap((e) => (e.type === "phase" ? [e.phase] : []));
        expect(phases).toEqual(["preflight", "transferring", "finalizing"]);
        expect(rec).toMatchObject({ status: "success", dryRun: false, pid: PID + 1 });
        expect(rec.preflight).toMatchObject({ deletes: 2, errors: 0 });
        expect(rec.stats).not.toBeNull();
        expect(h.written.map((w) => w.pid)).toEqual([PID, PID + 1]);
        expect(h.bookkeeping).toEqual([
            expect.objectContaining({
                lastRun: expect.objectContaining({ runId, status: "success" }),
            }),
        ]);
        const fin = h.finished()[0]!;
        if (fin.type !== "finished") throw new Error();
        expect(fin.dryRunSummary).toBeNull();
        const text = readFileSync(join(h.logsDir, rec.logFile!), "utf8");
        expect(text).toContain("# 단계: 사전 확인");
        expect(text).toContain("# 단계: 실제 실행");
        expect(text.match(/# rcloneGUI 실행 로그/g)).toHaveLength(1);
        expect(text).not.toContain("fake");
    });

    it("사전 확인 불일치 → spawn 1회, blocked PLAN_DRIFT(차이 줄), record.preflight, 무효화, lastRun blocked", async () => {
        const h = f_Harness({
            job: f_SyncJob(),
            // 계획은 삭제 1개인데 사전 확인은 2개
            compare: f_SyncCompare({ deleteFiles: 1 }),
            scripts: [{ lines: fixtureLines("sync-dryrun") }, null],
        });
        const { runId } = await h.svc.start({ ...SYNC_INPUT, confirmedDeletes: 1 });
        const rec = await f_Done(h);
        expect(h.procs).toHaveLength(1);
        expect(rec.status).toBe("blocked");
        expect(rec.error?.code).toBe("PLAN_DRIFT");
        expect(rec.error?.detail).toContain("삭제: 계획 1개, 미리보기 2개");
        expect(rec.error?.detail).toContain("삭제(통계): 계획 1개, 사전 확인 2개");
        expect(rec.preflight).toMatchObject({ deletes: 2 });
        expect(rec.stats).toBeNull();
        expect(h.invalidated).toEqual([JOB_ID]);
        expect(h.bookkeeping).toEqual([
            expect.objectContaining({
                lastRun: expect.objectContaining({ runId, status: "blocked" }),
            }),
        ]);
        expect(h.activity.current()).toBeNull();
        expect(h.activeOps.at(-1)).toBe("clear");
    });

    it("사전 확인 꺼짐 → spawn 1회, --max-delete 2, --dry-run 없음", async () => {
        const h = f_Harness({
            job: f_SyncJob(false),
            compare: f_SyncCompare(),
            script: { lines: fixtureLines("sync-real") },
        });
        await h.svc.start(SYNC_INPUT);
        const rec = await f_Done(h);
        expect(h.procs).toHaveLength(1);
        expect(h.procs[0]!.args).not.toContain("--dry-run");
        expect(h.procs[0]!.args).toEqual(expect.arrayContaining(["--max-delete", "2"]));
        expect(rec.status).toBe("success");
        expect(rec.preflight).toBeNull();
    });

    it("삭제 0인 sync → 사전 확인 없이 --max-delete 0", async () => {
        const h = f_Harness({
            job: f_SyncJob(),
            compare: f_SyncCompare({ deleteFiles: 0, deleteBytes: 0 }),
            script: { lines: fixtureLines("copy-real") },
        });
        await h.svc.start({ ...SYNC_INPUT, confirmedDeletes: 0 });
        await f_Done(h);
        expect(h.procs).toHaveLength(1);
        expect(h.procs[0]!.args[0]).toBe("sync");
        expect(h.procs[0]!.args).not.toContain("--dry-run");
        const md = h.procs[0]!.args.indexOf("--max-delete");
        expect(h.procs[0]!.args[md + 1]).toBe("0");
    });

    it("대량 삭제는 confirmLargeDeletes:true면 실행된다", async () => {
        const h = f_Harness({
            job: f_SyncJob(false),
            compare: f_SyncCompare({ destFiles: 3 }),
            script: { lines: fixtureLines("sync-real") },
        });
        await h.svc.start({ ...SYNC_INPUT, confirmLargeDeletes: true });
        expect((await f_Done(h)).status).toBe("success");
    });

    it("사전 확인 중 취소 → canceled(대상 불변 안내), 실제 실행 없음", async () => {
        const h = f_Harness({ job: f_SyncJob(), compare: f_SyncCompare(), script: null });
        const { runId } = await h.svc.start(SYNC_INPUT);
        await f_WaitProcs(h, 1);
        expect(h.svc.getActive()?.phase).toBe("preflight");
        h.svc.cancel(runId);
        const rec = await f_Done(h);
        expect(h.procs).toHaveLength(1);
        expect(rec.status).toBe("canceled");
        expect(rec.error?.message).toContain("사전 확인 중 중지");
        expect(rec.transferStarted).toBe(false);
        expect(mayLeavePartial(rec)).toBe(false);
        expect(h.invalidated).toEqual([JOB_ID]);
    });

    it("사전 확인 exit≠0 → failed, 실제 실행 없음", async () => {
        const err = JSON.stringify({ level: "error", msg: "boom" });
        const h = f_Harness({
            job: f_SyncJob(),
            compare: f_SyncCompare(),
            scripts: [{ lines: [err], over: { exitCode: 1 } }],
        });
        await h.svc.start(SYNC_INPUT);
        const rec = await f_Done(h);
        expect(h.procs).toHaveLength(1);
        expect(rec.status).toBe("failed");
        expect(rec.error).toMatchObject({ code: "RCLONE_FAILED", detail: "boom" });
        expect(rec.error?.message).toMatch(/^사전 확인에 실패해/);
        expect(mayLeavePartial(rec)).toBe(false);
    });

    it("실제 sync exit 7 → failed MAX_DELETE_EXCEEDED (fixture sync-maxdelete1)", async () => {
        const h = f_Harness({
            job: f_SyncJob(false),
            compare: f_SyncCompare(),
            script: { lines: fixtureLines("sync-maxdelete1"), over: { exitCode: 7 } },
        });
        await h.svc.start(SYNC_INPUT);
        const rec = await f_Done(h);
        expect(rec.status).toBe("failed");
        expect(rec.error?.code).toBe("MAX_DELETE_EXCEEDED");
        expect(rec.stats).toMatchObject({ deletes: 1, fatalError: true });
    });
});

function f_AutoJob(
    over: { mode?: "copy" | "sync"; allowDeletes?: boolean; preflight?: boolean } & Partial<
        Pick<typJob, "rev">
    > = {},
): typJob {
    const base = f_Job();
    return f_Job({
        mode: over.mode ?? "copy",
        rev: over.rev ?? 0,
        options: { ...base.options, preflightBeforeDestructive: over.preflight ?? true },
        autoSync: {
            ...base.autoSync,
            enabled: true,
            intervalMinutes: 1,
            allowDeletes: over.allowDeletes ?? false,
            kind: "interval",
            timeOfDay: "09:00",
            weekdays: 62,
            backend: "app",
        },
    });
}

/** 자동 실행을 끝까지 기다리고 finished 이벤트가 1번인지 확인한다 */
async function f_Auto(h: ReturnType<typeof f_Harness>) {
    const { runId, done } = await h.svc.startAuto(JOB_ID);
    const o = await done;
    expect(o.runId).toBe(runId);
    expect(await h.svc.whenIdle(2000)).toBe(true);
    expect(h.finished()).toHaveLength(1);
    expect(h.activity.current()).toBeNull();
    return o;
}

describe("clsRunService 자동 실행 (Phase 8)", () => {
    it("copy: 비교(compareForAuto) → 실행, trigger scheduler, started는 비교 단계, lastRun·무효화", async () => {
        const h = f_Harness({ job: f_AutoJob(), script: { lines: fixtureLines("copy-real") } });
        const o = await f_Auto(h);
        expect(o).toMatchObject({
            status: "success",
            recorded: true,
            jobName: "실행 작업",
            transferStarted: true,
        });
        expect(h.autoCompareCalls).toEqual([JOB_ID]);
        expect(h.requirePlanCalls).toEqual([]);
        expect(h.procs).toHaveLength(1);
        expect(h.procs[0]!.args).not.toContain("--dry-run");
        const started = h.events[0]!;
        if (started.type !== "started") throw new Error("started 아님");
        expect(started.snapshot).toMatchObject({ trigger: "scheduler", phase: "comparing" });
        expect(h.begun).toHaveLength(1);
        expect(h.begun[0]).toMatchObject({ trigger: "scheduler", dryRun: false });
        expect(h.begun[0]!.plan).toMatchObject({ createFiles: 2, updateFiles: 2, deleteFiles: 0 });
        expect(h.invalidated).toEqual([JOB_ID]);
        expect(h.bookkeeping).toEqual([
            expect.objectContaining({ lastRun: expect.objectContaining({ status: "success" }) }),
        ]);
    });

    it("바꿀 것이 없으면 noop: 요약 이력 1건(logFile:null)·프로세스 없음, lastRun{runId, noop}", async () => {
        const h = f_Harness({
            job: f_AutoJob(),
            compare: f_Compare({
                summary: f_Summary({ createFiles: 0, updateFiles: 0, deleteFiles: 0 }),
            }),
        });
        const o = await f_Auto(h);
        expect(o).toMatchObject({ status: "noop", recorded: true, error: null });
        expect(h.begun).toHaveLength(1);
        expect(h.begun[0]).toMatchObject({
            id: o.runId,
            status: "noop",
            logFile: null,
            stats: null,
            plan: expect.objectContaining({ createFiles: 0, updateFiles: 0, deleteFiles: 0 }),
        });
        expect(h.procs).toEqual([]);
        expect(h.invalidated).toEqual([]);
        expect(h.bookkeeping).toEqual([
            expect.objectContaining({
                lastRun: expect.objectContaining({ runId: o.runId, status: "noop" }),
            }),
        ]);
    });

    it("noop 요약 이력 저장 실패 시 안전 폴백: recorded:false, lastRun{runId:null, noop}", async () => {
        const h = f_Harness({
            job: f_AutoJob(),
            compare: f_Compare({
                summary: f_Summary({ createFiles: 0, updateFiles: 0, deleteFiles: 0 }),
            }),
            beginError: new clsAppError("STORE_ERROR", "db busy"),
        });
        const o = await f_Auto(h);
        expect(o).toMatchObject({ status: "noop", recorded: false, error: null });
        expect(h.begun).toEqual([]);
        expect(h.procs).toEqual([]);
        expect(h.bookkeeping).toEqual([
            expect.objectContaining({
                lastRun: expect.objectContaining({ runId: null, status: "noop" }),
            }),
        ]);
    });

    const BLOCKS: Array<{
        name: string;
        job: typJob;
        compare: itfCompareResult;
        safety?: Partial<ReturnType<typeof createDefaultSettings>["safety"]>;
        text: string;
    }> = [
        {
            name: "allowDeletes 꺼짐 + 삭제",
            job: f_AutoJob({ mode: "sync" }),
            compare: f_SyncCompare(),
            text: "삭제를 허용하지 않아",
        },
        {
            name: "autoMaxDeletes 초과",
            job: f_AutoJob({ mode: "sync", allowDeletes: true }),
            compare: f_SyncCompare(),
            safety: { autoMaxDeletes: 1 },
            text: "최대 삭제 수’(1개)를 넘어",
        },
        {
            name: "autoMaxDeletes 0 = 자동 삭제 금지",
            job: f_AutoJob({ mode: "sync", allowDeletes: true }),
            compare: f_SyncCompare(),
            safety: { autoMaxDeletes: 0 },
            text: "0이라",
        },
        {
            name: "대량 삭제",
            job: f_AutoJob({ mode: "sync", allowDeletes: true }),
            compare: f_SyncCompare({ destFiles: 3 }),
            text: "대량 삭제",
        },
        {
            name: "사전 확인 꺼짐 + 삭제",
            job: f_AutoJob({ mode: "sync", allowDeletes: true, preflight: false }),
            compare: f_SyncCompare(),
            text: "사전 확인이 꺼져",
        },
        {
            name: "S5 형식 충돌",
            job: f_AutoJob(),
            compare: f_Compare({ summary: f_Summary({ conflictFiles: 1 }) }),
            text: "파일과 폴더 이름이 겹치는",
        },
        {
            name: "S6 대소문자만 다름",
            job: f_AutoJob(),
            compare: f_Compare({ summary: f_Summary({ caseOnlyFiles: 1 }) }),
            text: "대소문자만 다른",
        },
        {
            name: "S7 빈 원본 sync",
            job: f_AutoJob({ mode: "sync", allowDeletes: true }),
            compare: f_SyncCompare({ sourceFiles: 0, createFiles: 0, updateFiles: 0 }),
            text: "원본에 파일이 없어",
        },
        {
            name: "S15 sync + 오류 무시",
            job: {
                ...f_AutoJob({ mode: "sync", allowDeletes: true }),
                options: { ...f_AutoJob().options, ignoreErrors: true },
            },
            compare: f_SyncCompare(),
            text: "오류가 나도 계속",
        },
    ];
    for (const b of BLOCKS) {
        it(`게이트 차단: ${b.name} → blocked 이력 1건, 프로세스·무효화 없음`, async () => {
            const h = f_Harness({
                job: b.job,
                compare: b.compare,
                ...(b.safety ? { safety: b.safety } : {}),
            });
            const o = await f_Auto(h);
            expect(o.status).toBe("blocked");
            expect(o.recorded).toBe(true);
            expect(o.error?.message).toContain(b.text);
            expect(h.procs).toEqual([]);
            expect(h.invalidated).toEqual([]);
            expect(h.begun).toHaveLength(1);
            expect(h.begun[0]).toMatchObject({
                status: "blocked",
                trigger: "scheduler",
                logFile: null,
            });
            expect(h.begun[0]!.finishedAt).not.toBeNull();
            expect(h.bookkeeping).toEqual([
                expect.objectContaining({
                    lastRun: expect.objectContaining({ runId: o.runId, status: "blocked" }),
                }),
            ]);
        });
    }

    it("삭제 허용 + 한도 이하 + 사전 확인 켜짐 → 사전 확인 dry-run 후 --max-delete 2", async () => {
        const h = f_Harness({
            job: f_AutoJob({ mode: "sync", allowDeletes: true }),
            compare: f_SyncCompare(ONE_DIR),
            scripts: [{ lines: fixtureLines("sync-dryrun") }, { lines: fixtureLines("sync-real") }],
        });
        const o = await f_Auto(h);
        expect(o.status).toBe("success");
        expect(h.procs).toHaveLength(2);
        expect(h.procs[0]!.args).toContain("--dry-run");
        const md = h.procs[1]!.args.indexOf("--max-delete");
        expect(h.procs[1]!.args[md + 1]).toBe("2");
        expect(o.stats).not.toBeNull();
    });

    it("비교 실패 → failed 이력(오류 코드 유지), 프로세스 없음", async () => {
        const h = f_Harness({
            job: f_AutoJob(),
            autoCompare: new clsAppError("PATH_NOT_FOUND", "원본: 경로가 없습니다."),
        });
        const o = await f_Auto(h);
        expect(o).toMatchObject({ status: "failed", recorded: true });
        expect(o.error?.code).toBe("PATH_NOT_FOUND");
        expect(h.begun[0]).toMatchObject({ status: "failed", trigger: "scheduler" });
        expect(h.procs).toEqual([]);
    });

    it("rclone 없음(실행 전) → failed 이력", async () => {
        const h = f_Harness({
            job: f_AutoJob(),
            requireError: new clsAppError("RCLONE_NOT_FOUND"),
        });
        const o = await f_Auto(h);
        expect(o.status).toBe("failed");
        expect(o.error?.code).toBe("RCLONE_NOT_FOUND");
        expect(h.autoCompareCalls).toEqual([]);
        expect(h.begun).toHaveLength(1);
    });

    it("비교 중 취소 → canceled 이력, 프로세스 없음", async () => {
        const h = f_Harness({ job: f_AutoJob(), autoCompare: "hang" });
        const { runId, done } = await h.svc.startAuto(JOB_ID);
        // 비교가 시작될 때까지 기다린다
        for (let i = 0; i < 20 && h.autoCompareCalls.length === 0; i += 1) {
            await new Promise((r) => setTimeout(r, 0));
        }
        expect(h.svc.getActive()).toMatchObject({
            runId,
            phase: "comparing",
            trigger: "scheduler",
        });
        h.svc.cancel(runId);
        const o = await done;
        expect(o.status).toBe("canceled");
        expect(o.error?.message).toContain("비교 중에 중지");
        expect(o.transferStarted).toBe(false);
        expect(h.begun[0]).toMatchObject({ status: "canceled" });
        expect(h.procs).toEqual([]);
        expect(h.activity.current()).toBeNull();
    });

    it("비교의 제외 패턴 해시가 실행 문맥과 다르면 blocked PLAN_STALE, 프로세스 없음", async () => {
        const h = f_Harness({
            job: f_AutoJob(),
            autoCompare: f_Compare({ excludeHash: "0".repeat(32) }),
        });
        const o = await f_Auto(h);
        expect(o.status).toBe("blocked");
        expect(o.error).toMatchObject({
            code: "PLAN_STALE",
            message: expect.stringContaining("제외 패턴"),
        });
        expect(h.procs).toEqual([]);
    });

    it("비교하는 동안 작업 rev가 바뀌면 blocked PLAN_STALE", async () => {
        const h = f_Harness({ job: f_AutoJob(), autoCompare: f_Compare({ jobRev: 1 }) });
        const o = await f_Auto(h);
        expect(o.status).toBe("blocked");
        expect(o.error?.code).toBe("PLAN_STALE");
        expect(h.procs).toEqual([]);
    });

    it("락은 await 전에 동기로 잡는다: 같은 tick의 수동 시작은 BUSY", async () => {
        const h = f_Harness({ job: f_AutoJob(), script: { lines: fixtureLines("copy-real") } });
        const pending = h.svc.startAuto(JOB_ID);
        expect(h.activity.current()).toMatchObject({ kind: "run", jobId: JOB_ID });
        const e = await f_Err(h.svc.start({ jobId: JOB_ID, dryRun: true }));
        expect(e.code).toBe("BUSY");
        const { done } = await pending;
        expect((await done).status).toBe("success");
        expect(h.begun).toHaveLength(1);
    });

    it("락이 차 있으면 BUSY를 던지고 이력·작업 기록·이벤트가 없다", async () => {
        const h = f_Harness({ job: f_AutoJob() });
        const release = h.activity.acquire(
            { kind: "compare", jobId: JOB_ID, startedAt: new Date(T0).toISOString() },
            () => "busy",
        );
        const e = await f_Err(h.svc.startAuto(JOB_ID));
        expect(e.code).toBe("BUSY");
        expect(h.begun).toEqual([]);
        expect(h.bookkeeping).toEqual([]);
        expect(h.events).toEqual([]);
        release();
    });
});

function f_AllSyncJob(): typJob {
    return { ...f_SyncJob(), scope: "all" };
}

describe("clsRunService 동기화 범위 (INT-002 T-05)", () => {
    /** scope-sync-all-dryrun 출력과 같은 계획: 새 파일 1, 파일 삭제 1, 빈 폴더 생성 4, 폴더 삭제 4 */
    const DIR_SUMMARY = {
        createFiles: 1,
        updateFiles: 0,
        deleteFiles: 1,
        createDirs: 4,
        deleteDirs: 4,
    };
    const ALL_SYNC_INPUT = {
        jobId: JOB_ID,
        dryRun: false,
        planToken: TOKEN,
        confirmedDeletes: 1,
        confirmedDeleteDirs: 4,
    };

    it("수동: 확인한 폴더 삭제 수가 다르면(없음 포함) SAFETY_BLOCKED, 이력·프로세스 없음", async () => {
        for (const confirmedDeleteDirs of [3, undefined]) {
            const h = f_Harness({ job: f_AllSyncJob(), compare: f_SyncCompare(DIR_SUMMARY) });
            const e = await f_Err(h.svc.start({ ...ALL_SYNC_INPUT, confirmedDeleteDirs }));
            expect(e.code).toBe("SAFETY_BLOCKED");
            expect(e.message).toContain("폴더 삭제 수");
            expect(h.begun).toEqual([]);
            expect(h.procs).toEqual([]);
        }
    });

    it("수동: 사전 확인이 폴더 삭제 수까지 일치하면 실행, 두 단계 모두 --create-empty-src-dirs, --max-delete는 파일 수", async () => {
        const h = f_Harness({
            job: f_AllSyncJob(),
            compare: f_SyncCompare(DIR_SUMMARY),
            scripts: [
                { lines: fixtureLines("scope-sync-all-dryrun") },
                { lines: fixtureLines("scope-sync-all-real") },
            ],
        });
        await h.svc.start(ALL_SYNC_INPUT);
        const rec = await f_Done(h);
        expect(rec.status).toBe("success");
        expect(rec.plan).toMatchObject({ deleteFiles: 1, deleteDirs: 4, createDirs: 4 });
        expect(h.procs).toHaveLength(2);
        for (const p of h.procs) expect(p.args).toContain("--create-empty-src-dirs");
        const md = h.procs[1]!.args.indexOf("--max-delete");
        expect(h.procs[1]!.args[md + 1]).toBe("1");
    });

    it("수동: 사전 확인의 폴더 삭제 수가 계획과 다르면 PLAN_DRIFT", async () => {
        const h = f_Harness({
            job: f_AllSyncJob(),
            compare: f_SyncCompare({ ...DIR_SUMMARY, deleteDirs: 3 }),
            scripts: [{ lines: fixtureLines("scope-sync-all-dryrun") }, null],
        });
        await h.svc.start({ ...ALL_SYNC_INPUT, confirmedDeleteDirs: 3 });
        const rec = await f_Done(h);
        expect(h.procs).toHaveLength(1);
        expect(rec.status).toBe("blocked");
        expect(rec.error?.code).toBe("PLAN_DRIFT");
        expect(rec.error?.detail).toContain("폴더 삭제: 계획 3개, 사전 확인 4개");
    });

    it("수동: 폴더 삭제만 있어도 사전 확인을 거친다", async () => {
        const h = f_Harness({
            job: f_AllSyncJob(),
            // 파일 삭제 없음(새 파일 newdir/sub/n.txt 1개만), 폴더 삭제 3
            compare: f_SyncCompare({
                createFiles: 1,
                updateFiles: 0,
                deleteFiles: 0,
                deleteDirs: 3,
            }),
            scripts: [null, null],
        });
        await h.svc.start({ ...ALL_SYNC_INPUT, confirmedDeletes: 0, confirmedDeleteDirs: 3 });
        for (let i = 0; i < 200 && h.procs.length < 1; i += 1) {
            await new Promise((r) => setTimeout(r, 1));
        }
        expect(h.procs[0]!.args).toContain("--dry-run");
        h.procs[0]!.finish(fixtureLines("scope-sync-all-dirsonly-dryrun"));
        for (let i = 0; i < 200 && h.procs.length < 2; i += 1) {
            await new Promise((r) => setTimeout(r, 1));
        }
        expect(h.procs).toHaveLength(2);
        const md = h.procs[1]!.args.indexOf("--max-delete");
        expect(h.procs[1]!.args[md + 1]).toBe("0");
        h.procs[1]!.finish(fixtureLines("scope-sync-all-dirsonly-maxdelete0"));
        expect((await f_Done(h)).status).toBe("success");
    });

    it("파일만 범위는 --create-empty-src-dirs를 넣지 않는다", async () => {
        const h = f_Harness({ script: { lines: fixtureLines("copy-real") } });
        await h.svc.start({ jobId: JOB_ID, dryRun: false, planToken: TOKEN, confirmedDeletes: 0 });
        await f_Done(h);
        expect(h.procs[0]!.args).not.toContain("--create-empty-src-dirs");
    });

    it("자동: 폴더 삭제만 있어도 allowDeletes가 꺼져 있으면 blocked", async () => {
        const h = f_Harness({
            job: { ...f_AutoJob({ mode: "sync" }), scope: "all" },
            compare: f_SyncCompare({
                createFiles: 0,
                updateFiles: 0,
                deleteFiles: 0,
                deleteDirs: 2,
            }),
        });
        const o = await f_Auto(h);
        expect(o.status).toBe("blocked");
        expect(o.error?.message).toContain("파일 0개, 폴더 2개");
        expect(h.procs).toEqual([]);
    });

    describe("파일만 범위 sync의 폴더 삭제 (INT-20261225-220518)", () => {
        /** scope-sync-all-dirsonly-dryrun 출력과 같은 계획: 새 파일 1, 파일 삭제 0, 폴더 삭제 3 */
        const DIRS_ONLY = { createFiles: 1, updateFiles: 0, deleteFiles: 0, deleteDirs: 3 };
        const DIRS_ONLY_SCRIPTS = [
            { lines: fixtureLines("scope-sync-all-dirsonly-dryrun") },
            { lines: fixtureLines("scope-sync-all-dirsonly-maxdelete0") },
        ];
        const DIRS_ONLY_INPUT = { ...ALL_SYNC_INPUT, confirmedDeletes: 0, confirmedDeleteDirs: 3 };

        it("수동: 폴더만 지워도 사전 확인을 거쳐 실행하고 --max-delete는 0", async () => {
            const h = f_Harness({
                job: f_SyncJob(),
                compare: f_SyncCompare(DIRS_ONLY),
                scripts: DIRS_ONLY_SCRIPTS,
            });
            await h.svc.start(DIRS_ONLY_INPUT);
            expect((await f_Done(h)).status).toBe("success");
            expect(h.procs).toHaveLength(2);
            expect(h.procs[0]!.args).toContain("--dry-run");
            for (const p of h.procs) expect(p.args).not.toContain("--create-empty-src-dirs");
            const md = h.procs[1]!.args.indexOf("--max-delete");
            expect(h.procs[1]!.args[md + 1]).toBe("0");
        });

        it("수동: 확인한 폴더 삭제 수가 없으면 SAFETY_BLOCKED, 프로세스 없음", async () => {
            const h = f_Harness({ job: f_SyncJob(), compare: f_SyncCompare(DIRS_ONLY) });
            const e = await f_Err(
                h.svc.start({ ...DIRS_ONLY_INPUT, confirmedDeleteDirs: undefined }),
            );
            expect(e.code).toBe("SAFETY_BLOCKED");
            expect(h.procs).toEqual([]);
        });

        it("수동: 사전 확인의 폴더 삭제 수가 계획과 다르면 PLAN_DRIFT, 실제 실행 없음", async () => {
            const h = f_Harness({
                job: f_SyncJob(),
                compare: f_SyncCompare({ ...DIRS_ONLY, deleteDirs: 2 }),
                scripts: DIRS_ONLY_SCRIPTS,
            });
            await h.svc.start({ ...DIRS_ONLY_INPUT, confirmedDeleteDirs: 2 });
            const rec = await f_Done(h);
            expect(h.procs).toHaveLength(1);
            expect(rec.error?.code).toBe("PLAN_DRIFT");
            expect(rec.error?.detail).toContain("폴더 삭제: 계획 2개, 사전 확인 3개");
        });

        it("자동: allowDeletes가 꺼져 있으면 blocked, 켜져 있으면 실행", async () => {
            const off = f_Harness({
                job: f_AutoJob({ mode: "sync" }),
                compare: f_SyncCompare(DIRS_ONLY),
            });
            const blocked = await f_Auto(off);
            expect(blocked.status).toBe("blocked");
            expect(blocked.error?.message).toContain("파일 0개, 폴더 3개");
            expect(off.procs).toEqual([]);

            const on = f_Harness({
                job: f_AutoJob({ mode: "sync", allowDeletes: true }),
                compare: f_SyncCompare(DIRS_ONLY),
                scripts: DIRS_ONLY_SCRIPTS,
            });
            expect((await f_Auto(on)).status).toBe("success");
            expect(on.procs).toHaveLength(2);
        });

        describe("남은 폴더 확인", () => {
            type typCount = NonNullable<itfRunServiceDeps["countResidual"]>;

            function f_Residual(countResidual: typCount, over: Partial<itfHarnessOptions> = {}) {
                return f_Harness({
                    job: f_SyncJob(),
                    compare: f_SyncCompare(DIRS_ONLY),
                    scripts: DIRS_ONLY_SCRIPTS,
                    countResidual,
                    ...over,
                });
            }

            it("남았으면 success를 유지하고 진단을 남긴다. 락·제외 파일이 살아 있는 동안 확인한다", async () => {
                const seen: Array<{ busy: boolean; filter: boolean; attempted: number }> = [];
                const h = f_Residual(async (i) => {
                    const at = i.args.indexOf("--filter-from");
                    seen.push({
                        busy: h.activity.current() !== null,
                        filter: at >= 0 && existsSync(i.args[at + 1]!),
                        attempted: i.attempted.size,
                    });
                    expect(i.args[0]).toBe("lsjson");
                    expect(i.args.at(-1)).toBe(DST);
                    return 2;
                });
                await h.svc.start(DIRS_ONLY_INPUT);
                const rec = await f_Done(h);
                // 사전 확인 dry-run의 경로는 세지 않는다
                expect(seen).toEqual([{ busy: true, filter: true, attempted: 3 }]);
                expect(rec).toMatchObject({ status: "success", error: null });
                expect(rec.deleteDiagnostic).toMatchObject({
                    reasons: ["dir_not_empty"],
                    residualDirs: 2,
                    hasExcludes: true,
                    skipLinks: f_SyncJob().options.skipLinks,
                });
                expect(readdirSync(h.excludeFileDir)).toEqual([]);
                expect(h.activity.current()).toBeNull();
            });

            it("남은 폴더가 없으면 진단이 없다", async () => {
                const h = f_Residual(async () => 0);
                await h.svc.start(DIRS_ONLY_INPUT);
                const rec = await f_Done(h);
                expect(rec.status).toBe("success");
                expect(rec.deleteDiagnostic).toBeUndefined();
            });

            it("확인에 실패하면(null·예외) 진단 없이 success, 경로 없는 경고만 남긴다", async () => {
                for (const count of [
                    async () => null,
                    async () => {
                        throw new Error(DST);
                    },
                ] satisfies typCount[]) {
                    const h = f_Residual(count);
                    await h.svc.start(DIRS_ONLY_INPUT);
                    const rec = await f_Done(h);
                    expect(rec.status).toBe("success");
                    expect(rec.deleteDiagnostic).toBeUndefined();
                    expect(h.logs.some((l) => l.startsWith("남은 폴더 확인 실패"))).toBe(true);
                    expect(h.logs.join("\n")).not.toContain(DST);
                }
            });

            it("확인 중 취소해도 끝난 전송은 success, 진단·경고 없음", async () => {
                const h = f_Residual(async (i) => {
                    h.svc.cancel(h.begun[0]!.id);
                    return i.signal.aborted ? null : 1;
                });
                await h.svc.start(DIRS_ONLY_INPUT);
                const rec = await f_Done(h);
                expect(rec).toMatchObject({ status: "success", error: null });
                expect(rec.deleteDiagnostic).toBeUndefined();
                expect(h.logs.some((l) => l.startsWith("남은 폴더 확인 실패"))).toBe(false);
            });

            it("실패한 sync와 미리보기는 확인하지 않는다", async () => {
                let calls = 0;
                const f_CountCall: typCount = async () => {
                    calls += 1;
                    return 1;
                };
                const failed = f_Residual(f_CountCall, {
                    scripts: [
                        DIRS_ONLY_SCRIPTS[0]!,
                        { ...DIRS_ONLY_SCRIPTS[1]!, over: { exitCode: 1 } },
                    ],
                });
                await failed.svc.start(DIRS_ONLY_INPUT);
                expect((await f_Done(failed)).status).toBe("failed");
                const dry = f_Residual(f_CountCall);
                await dry.svc.start({ jobId: JOB_ID, dryRun: true });
                expect((await f_Done(dry)).status).toBe("success");
                expect(calls).toBe(0);
            });

            it("자동 실행 결과에도 진단이 실린다", async () => {
                const h = f_Residual(async () => 1, {
                    job: f_AutoJob({ mode: "sync", allowDeletes: true }),
                });
                const o = await f_Auto(h);
                expect(o.status).toBe("success");
                expect(o.deleteDiagnostic?.reasons).toEqual(["dir_not_empty"]);
            });
        });
    });

    it("자동: autoMaxDeletes는 파일 + 폴더를 합산한다", async () => {
        const h = f_Harness({
            job: { ...f_AutoJob({ mode: "sync", allowDeletes: true }), scope: "all" },
            compare: f_SyncCompare(DIR_SUMMARY),
            safety: { autoMaxDeletes: 4 },
        });
        const o = await f_Auto(h);
        expect(o.status).toBe("blocked");
        expect(o.error?.message).toContain("파일 1개, 폴더 4개");
        expect(h.procs).toEqual([]);
    });

    it("자동: 한도 이하면 실행하고 --max-delete는 파일 수만 쓴다", async () => {
        const h = f_Harness({
            job: { ...f_AutoJob({ mode: "sync", allowDeletes: true }), scope: "all" },
            compare: f_SyncCompare(DIR_SUMMARY),
            safety: { autoMaxDeletes: 5 },
            scripts: [
                { lines: fixtureLines("scope-sync-all-dryrun") },
                { lines: fixtureLines("scope-sync-all-real") },
            ],
        });
        const o = await f_Auto(h);
        expect(o.status).toBe("success");
        const md = h.procs[1]!.args.indexOf("--max-delete");
        expect(h.procs[1]!.args[md + 1]).toBe("1");
    });

    it("자동: 빈 폴더 생성만 있으면 noop이 아니다", async () => {
        const h = f_Harness({
            job: { ...f_AutoJob(), scope: "all" },
            compare: f_Compare({
                summary: f_Summary({
                    createFiles: 0,
                    updateFiles: 0,
                    deleteFiles: 0,
                    createDirs: 2,
                }),
            }),
            script: { lines: fixtureLines("copy-real") },
        });
        const o = await f_Auto(h);
        expect(o.status).toBe("success");
        expect(h.procs).toHaveLength(1);
        expect(h.procs[0]!.args).toContain("--create-empty-src-dirs");
    });

    const DIRS_ONLY = { createFiles: 0, updateFiles: 0, deleteFiles: 0, createDirs: 2 };

    it("자동: 대상이 빈 폴더를 못 만들면 폴더 생성만으로는 noop (INT-003 FR-33)", async () => {
        const h = f_Harness({
            job: { ...f_AutoJob(), scope: "all" },
            compare: f_Compare({
                scope: "all",
                summary: f_Summary(DIRS_ONLY),
                destCanHaveEmptyDirs: false,
            }),
        });
        const o = await f_Auto(h);
        expect(o).toMatchObject({ status: "noop", recorded: true, error: null });
        expect(h.procs).toEqual([]);
        expect(h.begun).toHaveLength(1);
        expect(h.begun[0]).toMatchObject({
            id: o.runId,
            status: "noop",
            logFile: null,
            stats: null,
            plan: expect.objectContaining({ createFiles: 0, updateFiles: 0, deleteFiles: 0 }),
        });
    });

    it.each([true, null])(
        "자동: 대상 빈 폴더 가능 %s면 폴더 생성만 있어도 실행",
        async (destCanHaveEmptyDirs) => {
            const h = f_Harness({
                job: { ...f_AutoJob(), scope: "all" },
                compare: f_Compare({
                    scope: "all",
                    summary: f_Summary(DIRS_ONLY),
                    destCanHaveEmptyDirs,
                }),
                script: { lines: fixtureLines("copy-real") },
            });
            const o = await f_Auto(h);
            expect(o.status).toBe("success");
            expect(h.procs).toHaveLength(1);
        },
    );

    it("자동: 빈 폴더를 못 만드는 대상이어도 파일 복사가 있으면 실행", async () => {
        const h = f_Harness({
            job: { ...f_AutoJob(), scope: "all" },
            compare: f_Compare({
                scope: "all",
                summary: f_Summary({ ...DIRS_ONLY, createFiles: 1 }),
                destCanHaveEmptyDirs: false,
            }),
            script: { lines: fixtureLines("copy-real") },
        });
        const o = await f_Auto(h);
        expect(o.status).toBe("success");
        expect(h.procs[0]!.args).toContain("--create-empty-src-dirs");
    });

    it("자동: 빈 폴더를 못 만드는 대상이어도 폴더 삭제 판정은 그대로(allowDeletes 꺼짐 → 차단)", async () => {
        const h = f_Harness({
            job: { ...f_AutoJob({ mode: "sync" }), scope: "all" },
            compare: f_Compare({
                mode: "sync",
                scope: "all",
                summary: f_Summary({ ...DIRS_ONLY, destFiles: 100, deleteDirs: 1 }),
                destCanHaveEmptyDirs: false,
            }),
        });
        const o = await f_Auto(h);
        expect(o.status).toBe("blocked");
        expect(o.error?.code).toBe("SAFETY_BLOCKED");
        expect(h.procs).toEqual([]);
    });
});

async function f_WaitProcs(h: ReturnType<typeof f_Harness>, n: number): Promise<void> {
    for (let i = 0; i < 50 && h.procs.length < n; i += 1) {
        await new Promise((r) => setTimeout(r, 0));
    }
    expect(h.procs).toHaveLength(n);
}

describe("clsRunService OS 예약 (INT-003 T-01)", () => {
    const SKIPPED = { code: "SCHEDULE_SKIPPED" as const, message: "예약 실행 조건에 맞지 않음" };

    it("startAuto(id, os-scheduler): 이력·스냅샷·로그에 trigger os-scheduler", async () => {
        const h = f_Harness({ job: f_AutoJob(), script: { lines: fixtureLines("copy-real") } });
        const { done } = await h.svc.startAuto(JOB_ID, "os-scheduler");
        const started = h.events[0]!;
        if (started.type !== "started") throw new Error("started 아님");
        expect(started.snapshot.trigger).toBe("os-scheduler");
        const o = await done;
        expect(o.status).toBe("success");
        expect(h.begun[0]).toMatchObject({ trigger: "os-scheduler", dryRun: false });
        expect(h.logs.some((l) => l.includes("trigger=os-scheduler"))).toBe(true);
    });

    it("recordAutoBlocked: 락·진행 중 실행과 무관하게 blocked 이력 1건 + lastRun, 프로세스 없음", async () => {
        const h = f_Harness({ script: null });
        const { runId: busyRun } = await h.svc.start({ jobId: JOB_ID, dryRun: true });
        await f_WaitProcs(h, 1);
        expect(h.activity.current()).not.toBeNull();
        const o = await h.svc.recordAutoBlocked(JOB_ID, "os-scheduler", SKIPPED);
        expect(o).toMatchObject({
            jobId: JOB_ID,
            status: "blocked",
            error: SKIPPED,
            recorded: true,
            transferStarted: false,
        });
        expect(o.runId).not.toBe(busyRun);
        const rec = h.begun.find((r) => r.id === o.runId)!;
        expect(rec).toMatchObject({
            trigger: "os-scheduler",
            status: "blocked",
            dryRun: false,
            logFile: null,
        });
        expect(h.bookkeeping).toContainEqual(
            expect.objectContaining({
                lastRun: expect.objectContaining({ runId: o.runId, status: "blocked" }),
            }),
        );
        expect(h.events.some((e) => e.type === "finished" && e.runId === o.runId)).toBe(true);
        // 진행 중 실행과 락은 그대로
        expect(h.svc.getActive()?.runId).toBe(busyRun);
        expect(h.activity.current()).toMatchObject({ kind: "run", runId: busyRun });
        expect(h.procs).toHaveLength(1);
        h.procs[0]!.finish([]);
        expect(await h.svc.whenIdle(2000)).toBe(true);
    });

    it("recordAutoBlocked: 없는 작업은 NOT_FOUND, 이력 없음", async () => {
        const h = f_Harness();
        const e = await f_Err(
            h.svc.recordAutoBlocked(
                "00000000-0000-4000-8000-000000000999",
                "os-scheduler",
                SKIPPED,
            ),
        );
        expect(e.code).toBe("NOT_FOUND");
        expect(h.begun).toEqual([]);
    });

    it("시간 제한 취소(전송 중): canceled + 시간 제한 문구, 코드 CANCELED", async () => {
        const h = f_Harness({ job: f_AutoJob(), script: null });
        const { runId, done } = await h.svc.startAuto(JOB_ID, "os-scheduler");
        await f_WaitProcs(h, 1);
        h.svc.cancel(runId, "timeLimit");
        const o = await done;
        expect(o.status).toBe("canceled");
        expect(o.error).toEqual({ code: "CANCELED", message: TIME_LIMIT_CANCELED_TEXT });
        expect(h.patches.at(-1)?.error).toEqual({
            code: "CANCELED",
            message: TIME_LIMIT_CANCELED_TEXT,
        });
        expect(h.logs.some((l) => l.includes("reason=timeLimit"))).toBe(true);
        const log = readFileSync(
            join(
                h.logsDir,
                readdirSync(h.logsDir).find((n) => n.endsWith(".log"))!,
            ),
            "utf8",
        );
        expect(log).toContain("# 취소 요청(시간 제한)");
    });

    it("시간 제한 취소(비교 중)도 시간 제한 문구, 사용자 취소가 먼저면 사용자 문구 그대로", async () => {
        const h = f_Harness({ job: f_AutoJob(), autoCompare: "hang" });
        const { runId, done } = await h.svc.startAuto(JOB_ID, "os-scheduler");
        for (let i = 0; i < 20 && h.autoCompareCalls.length === 0; i += 1) {
            await new Promise((r) => setTimeout(r, 0));
        }
        h.svc.cancel(runId, "timeLimit");
        const o = await done;
        expect(o.error?.message).toBe(TIME_LIMIT_CANCELED_TEXT);
        expect(h.begun[0]).toMatchObject({ status: "canceled" });

        const u = f_Harness({ job: f_AutoJob(), autoCompare: "hang" });
        const s2 = await u.svc.startAuto(JOB_ID, "os-scheduler");
        for (let i = 0; i < 20 && u.autoCompareCalls.length === 0; i += 1) {
            await new Promise((r) => setTimeout(r, 0));
        }
        u.svc.cancel(s2.runId);
        u.svc.cancel(s2.runId, "timeLimit");
        expect((await s2.done).error?.message).toContain("비교 중에 중지");
    });
});

/** --backup-dir 값. 없으면 null */
function f_BackupArg(args: readonly string[]): string | null {
    const i = args.indexOf("--backup-dir");
    return i === -1 ? null : args[i + 1]!;
}

describe("clsRunService 백업 폴더 (INT-003 T-03)", () => {
    const BK = "C:\\fake\\bk";
    const SUB_RE = /^C:\\fake\\bk\\\d{4}-\d{2}-\d{2}_\d{6}_00000000$/;
    const SYNC_INPUT = { jobId: JOB_ID, dryRun: false, planToken: TOKEN, confirmedDeletes: 2 };

    function f_BackupJob(over: Partial<typJob> = {}): typJob {
        return f_Job({
            mode: "sync",
            backupDir: BK,
            options: { ...f_Job().options, ignoreErrors: true },
            ...over,
        });
    }

    it("사전 확인·실제 실행이 같은 --backup-dir(기준\\YYYY-MM-DD_HHmmss_<id8>)를 쓰고 이력·로그 파일에 남긴다", async () => {
        const h = f_Harness({
            job: f_BackupJob(),
            compare: f_SyncCompare(ONE_DIR),
            scripts: [
                { lines: fixtureLines("backup-both-dryrun") },
                { lines: fixtureLines("backup-both-real") },
            ],
        });
        await h.svc.start({ ...SYNC_INPUT, confirmedDeleteDirs: 1 });
        const rec = await f_Done(h);
        expect(rec.status).toBe("success");
        expect(h.procs).toHaveLength(2);
        const pre = f_BackupArg(h.procs[0]!.args);
        expect(pre).toMatch(SUB_RE);
        expect(f_BackupArg(h.procs[1]!.args)).toBe(pre);
        expect(h.procs[1]!.args).toContain("--ignore-errors");
        const md = h.procs[1]!.args.indexOf("--max-delete");
        expect(h.procs[1]!.args[md + 1]).toBe("2");
        expect(h.begun[0]!.backupDir).toBe(pre);
        expect(rec.backupDir).toBe(pre);
        expect(h.featureCalls).toEqual([]); // 로컬 대상은 조회하지 않는다
        const text = readFileSync(join(h.logsDir, rec.logFile!), "utf8");
        expect(text).toContain(`# 백업 위치: ${pre}`);
        expect(text).toContain("--backup-dir <백업 폴더>");
        expect(h.logs.join("\n")).not.toContain("bk");
    });

    it("AC-19: 같은 시각에 두 번 실행해도 하위 폴더가 다르다(두 번째는 1초 뒤). 미리보기는 이력에 남기지 않는다", async () => {
        const h = f_Harness({ job: f_BackupJob(), compare: f_SyncCompare() });
        await h.svc.start({ jobId: JOB_ID, dryRun: true });
        expect(await h.svc.whenIdle(2000)).toBe(true);
        await h.svc.start({ jobId: JOB_ID, dryRun: true });
        expect(await h.svc.whenIdle(2000)).toBe(true);
        const [a, b] = h.procs.map((p) => f_BackupArg(p.args));
        expect(a).toMatch(SUB_RE);
        expect(b).toMatch(SUB_RE);
        expect(b).not.toBe(a);
        expect(h.procs[0]!.args).toContain("--dry-run");
        expect(h.begun.map((r) => r.backupDir)).toEqual([undefined, undefined]);
    });

    it("copy는 백업 폴더 값이 있어도 --backup-dir·Move 확인 없음", async () => {
        const job = f_Job({ mode: "copy", destination: "gd:dst", backupDir: "gd:bk" });
        const h = f_Harness({ job, script: { lines: fixtureLines("copy-real") } });
        await h.svc.start({ jobId: JOB_ID, dryRun: false, planToken: TOKEN, confirmedDeletes: 0 });
        await f_Done(h);
        expect(f_BackupArg(h.procs[0]!.args)).toBeNull();
        expect(h.featureCalls).toEqual([]);
    });

    for (const f of [
        { name: "Move 미지원", features: { canMove: false, canHaveEmptyDirs: true } },
        { name: "조회 실패", features: { canMove: null, canHaveEmptyDirs: null } },
    ]) {
        it(`AC-18 수동: remote 대상 ${f.name} → SAFETY_BLOCKED, 이력·프로세스 없음`, async () => {
            const job = f_BackupJob({ destination: "gd:dst", backupDir: "gd:bk" });
            const h = f_Harness({ job, compare: f_SyncCompare(), features: f.features });
            const e = await f_Err(h.svc.start(SYNC_INPUT));
            expect(e.code).toBe("SAFETY_BLOCKED");
            expect(e.message).not.toContain("gd");
            expect(h.featureCalls).toEqual(["gd:"]);
            expect(h.begun).toEqual([]);
            expect(h.procs).toEqual([]);
            expect(h.activity.current()).toBeNull();
        });

        it(`AC-18 자동: remote 대상 ${f.name} → blocked 이력, 비교·프로세스 없음`, async () => {
            const job = {
                ...f_AutoJob({ mode: "sync", allowDeletes: true }),
                destination: "gd:dst",
                backupDir: "gd:bk",
            };
            const h = f_Harness({ job, compare: f_SyncCompare(), features: f.features });
            const o = await f_Auto(h);
            expect(o).toMatchObject({ status: "blocked", recorded: true });
            expect(o.error?.code).toBe("SAFETY_BLOCKED");
            expect(h.autoCompareCalls).toEqual([]);
            expect(h.procs).toEqual([]);
        });
    }

    it("remote 대상 미리보기는 Move를 확인하지 않고 --backup-dir를 준다", async () => {
        const job = f_BackupJob({ destination: "gd:dst", backupDir: "gd:bk" });
        const h = f_Harness({ job, features: { canMove: false, canHaveEmptyDirs: true } });
        await h.svc.start({ jobId: JOB_ID, dryRun: true });
        await f_Done(h);
        expect(h.featureCalls).toEqual([]);
        expect(f_BackupArg(h.procs[0]!.args)).toMatch(/^gd:bk\/\d{4}-\d{2}-\d{2}_\d{6}_00000000$/);
    });

    it("자동: Move 지원 remote + 백업 폴더 + 오류 무시 → 사전 확인 후 실행", async () => {
        const job = {
            ...f_AutoJob({ mode: "sync", allowDeletes: true }),
            destination: "gd:dst",
            backupDir: "gd:bk",
            options: { ...f_AutoJob().options, ignoreErrors: true },
        };
        const h = f_Harness({
            job,
            compare: f_SyncCompare(ONE_DIR),
            scripts: [
                { lines: fixtureLines("backup-both-dryrun") },
                { lines: fixtureLines("backup-both-real") },
            ],
        });
        const o = await f_Auto(h);
        expect(o.status).toBe("success");
        expect(h.featureCalls).toEqual(["gd:"]);
        expect(f_BackupArg(h.procs[1]!.args)).toBe(f_BackupArg(h.procs[0]!.args));
        expect(h.begun[0]!.backupDir).toBe(f_BackupArg(h.procs[1]!.args));
    });
});

describe("clsRunService 남은 시간(INT-004)", () => {
    const RUN_INPUT = { jobId: JOB_ID, dryRun: false, planToken: TOKEN, confirmedDeletes: 2 };

    it("미리보기 stats에 rclone eta 대신 앱 계산값을 넣는다(FR-11)", async () => {
        const h = f_Harness({
            script: {
                lines: [
                    f_StatsLine({
                        bytes: 100,
                        totalBytes: 1000,
                        transfers: 20,
                        totalTransfers: 100,
                        elapsedTime: 11,
                        eta: 5000,
                    }),
                ],
            },
        });
        await h.svc.start({ jobId: JOB_ID, dryRun: true });
        const rec = await f_Done(h);
        expect(rec.stats).toMatchObject({ etaPending: false });
        // 파일 기준 44초, 바이트 기준 99초 중 긴 쪽
        expect(rec.stats?.etaSeconds).toBeCloseTo(99, 5);
    });

    it("사전 확인에서 숫자가 나와도 실제 실행은 새 계산 상태로 시작한다(FR-9)", async () => {
        const preflightStats = f_StatsLine({
            bytes: 500,
            totalBytes: 1000,
            transfers: 4,
            totalTransfers: 100,
            deletes: 2,
            deletedDirs: 1,
            elapsedTime: 100,
        });
        const realStats = f_StatsLine({
            bytes: 10,
            totalBytes: 1000,
            transfers: 1,
            totalTransfers: 100,
            deletes: 2,
            elapsedTime: 11,
        });
        const h = f_Harness({
            job: f_SyncJob(),
            compare: f_SyncCompare(ONE_DIR),
            scripts: [
                { lines: [...fixtureLines("sync-dryrun"), preflightStats] },
                { lines: [realStats] },
            ],
        });
        const { runId } = await h.svc.start({ ...RUN_INPUT, confirmedDeleteDirs: 1 });
        const rec = await f_Done(h);
        expect(rec.preflight?.etaPending).toBe(false);
        expect(rec.preflight?.etaSeconds).toBeGreaterThan(0);
        expect(rec.stats).toMatchObject({ etaPending: true, etaSeconds: null });
        expect(rec.stats?.elapsedMs).toBe(11_000);
        expect(runId).toBe(rec.id);
    });
});
