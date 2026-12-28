/**
 * remote 이름 변경 서비스 (INT-20261228-131814 AC-6~10·12·13·15·19·21·23·24).
 * 실제 저장소·잠금과 가짜 이름 변경 세션·remote 목록을 쓴다(실제 rclone·conf는 건드리지 않는다).
 *
 * @author dev-Joy 2026-12-28
 */

// ========== External imports ==========
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ========== Internal imports ==========
import { clsAppError } from "@/main/lib/app-error";
import type {
    itfRenameSessionOptions,
    itfRenameSessionResult,
    renameRemoteViaConfig,
} from "@/main/rclone/config-rename-session";
import { clsActivityLock } from "@/main/services/activity-lock";
import { clsRemoteRenameService, RENAME_QUIT_WAIT_MS } from "@/main/services/remote-rename-service";
import { migrateSchema } from "@/main/store/db-schema";
import { clsJobStore } from "@/main/store/job-store";
import { clsRemoteStore } from "@/main/store/remote-store";
import { clsSqliteDb } from "@/main/store/sqlite-db";
import { createDefaultSettings, createJobDraft } from "@/shared/defaults";
import type { itfRcloneEnvironment } from "@/shared/ipc-contract";
import type { typJob, typJobDraft } from "@/shared/schemas/job";
import {
    zRemoteConfigRenameInput,
    type typRemoteConfigRenameInput,
} from "@/shared/schemas/remote-config";

const BIN = "C:\\fake\\rclone.exe";
const CONF = "C:\\fake-conf-dir\\rclone.conf";
const NOW = "2026-12-28T00:00:00.000Z";
const SECRET = "SECRET-MARK";
const BUSY = expect.objectContaining({ code: "BUSY" });

let dir = "";
const opened: clsSqliteDb[] = [];

beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "rclonegui-rename-svc-"));
});

afterEach(() => {
    for (const db of opened.splice(0)) db.close();
    rmSync(dir, { recursive: true, force: true });
});

function f_Env(over: Partial<itfRcloneEnvironment> = {}): itfRcloneEnvironment {
    return {
        binaryPath: BIN,
        binarySource: "manual",
        version: "1.75.1",
        versionText: "v1.75.1",
        os: "windows",
        arch: "amd64",
        configPath: CONF,
        configExists: true,
        configSource: "manual",
        remotes: [],
        remoteTypes: {},
        problem: null,
        remoteRename: { supported: true, reason: null },
        warnings: [],
        detectedAt: NOW,
        ...over,
    };
}

function f_Draft(over: Partial<typJobDraft> = {}): typJobDraft {
    return {
        ...createJobDraft(createDefaultSettings()),
        name: "작업",
        source: "C:\\tmp\\src",
        destination: "old-a:dst",
        ...over,
    };
}

function f_SessionResult(over: Partial<itfRenameSessionResult> = {}): itfRenameSessionResult {
    return {
        stage: "exit",
        outcome: "completed",
        newNameSent: true,
        closed: true,
        exited: Promise.resolve(),
        ...over,
    };
}

type typSessionFn = (
    o: itfRenameSessionOptions,
    names: string[],
) => Promise<itfRenameSessionResult> | itfRenameSessionResult;

/** 이름을 실제로 바꾸는 정상 세션 */
const f_Rename: typSessionFn = (o, names) => {
    names.splice(names.indexOf(o.from), 1, o.to);
    return f_SessionResult();
};

async function f_Make(o: { names?: string[]; env?: Partial<itfRcloneEnvironment> } = {}) {
    const db = clsSqliteDb.open({ file: join(dir, "store.sqlite") });
    opened.push(db);
    migrateSchema(db, () => undefined);
    const onChange = vi.fn<(jobs: typJob[]) => void>();
    const jobs = new clsJobStore({ db, caseInsensitive: () => true, onChange });
    await jobs.load();
    const bookmarks = new clsRemoteStore({ db });
    bookmarks.load();
    const activity = new clsActivityLock();
    /** 가짜 rclone.conf의 remote 이름 */
    const names = o.names ?? ["old-a", "wrap"];
    const state = {
        env: f_Env(o.env),
        sessions: [] as typSessionFn[],
        listError: null as Error | null,
        /** listRemotesAt 호출 순서별로 끼워 넣을 일 */
        onList: null as ((call: number) => void) | null,
    };
    const lists: unknown[][] = [];
    const logs: string[] = [];
    const f_Log = (m: string, e?: unknown) => {
        logs.push(`${m} ${e instanceof Error ? e.message : ""}`);
    };
    const redetect = vi.fn<() => Promise<itfRcloneEnvironment>>(async () => state.env);
    const clearFeatures = vi.fn<() => void>();
    const invalidateAll = vi.fn<() => void>();
    const session = vi.fn<typeof renameRemoteViaConfig>(async (opts) => {
        expect(() => activity.beginShared()).toThrow(BUSY);
        return (state.sessions.shift() ?? f_Rename)(opts, names);
    });
    const service = new clsRemoteRenameService({
        rcloneEnv: {
            detect: async () => state.env,
            redetect,
            listRemotesAt: async (...args) => {
                lists.push(args);
                state.onList?.(lists.length);
                if (state.listError) throw state.listError;
                return [...names];
            },
        },
        activity,
        db,
        jobs,
        bookmarks,
        features: { clearFeatures },
        compare: { invalidateAll },
        logger: { info: f_Log, warn: f_Log, error: f_Log },
        renameSession: session,
    });
    /** 지금 미리 보기로 확인한 입력 */
    const input = async (
        newName = "new-a",
        name = "old-a",
    ): Promise<typRemoteConfigRenameInput> => {
        const p = await service.preview(name);
        const d = p.danglingRefs.find((x) => x.remoteName === newName);
        lists.length = 0;
        return {
            name,
            newName,
            confirmedJobIds: p.jobs.map((j) => j.id),
            confirmedBookmarkIds: p.bookmarks.map((b) => b.id),
            confirmedDanglingJobIds: d?.jobs.map((j) => j.id) ?? [],
            confirmedDanglingBookmarkIds: d?.bookmarks.map((b) => b.id) ?? [],
        };
    };
    const snapshot = () => JSON.stringify([jobs.list(), bookmarks.list()]);
    /** 잠금이 풀렸는지 */
    const assertFree = () => activity.beginExclusive()();
    return {
        db,
        jobs,
        bookmarks,
        activity,
        names,
        state,
        lists,
        logs,
        redetect,
        clearFeatures,
        invalidateAll,
        session,
        service,
        input,
        onChange,
        snapshot,
        assertFree,
    };
}

function f_Deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void } {
    let settle: ((v: T) => void) | null = null;
    const promise = new Promise<T>((r) => {
        settle = r;
    });
    return { promise, resolve: (v) => settle?.(v) };
}

async function f_Fail(p: Promise<unknown>): Promise<clsAppError> {
    try {
        await p;
    } catch (e) {
        if (e instanceof clsAppError) return e;
        throw e;
    }
    throw new Error("실패해야 합니다");
}

/** 복구 안내에는 시작할 때의 conf 폴더·파일 이름이 있고, 로그에는 없다 */
function f_ExpectOldGuide(message: string, logs: readonly string[]): void {
    for (const part of [
        "‘C:\\fake-conf-dir’ 폴더의 ‘rclone.conf’",
        "예: rclone.conf.old123456",
        "‘.old숫자’로 끝나고",
        "비어 있지 않은",
        "수정한 날짜는 예전일 수 있습니다",
        "여러 개면 파일 안의 리모트 이름",
        "암호화한 설정 파일이면 이름이 보이지 않으니, .old 파일은 그대로 두고 하나씩 (3)처럼 복사해",
        "원래 설정 파일 이름 ‘rclone.conf’(으)로 복사",
        "rclone 다시 찾기",
        "새로 추가하지 말고",
        ".old 파일과 임시 파일을 지우지 마세요",
        "복구를 확인한 뒤에 지우세요",
    ]) {
        expect(message).toContain(part);
    }
    // 진짜 백업의 수정 시각은 예전 그대로이므로 최근 파일을 고르라고 하면 안 된다
    expect(message).not.toMatch(/방금|최근/);
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.join("\n")).not.toMatch(/fake-conf-dir|rclone\.conf/);
}

describe("rename 성공", () => {
    it("작업·북마크를 바꾸고 재감지·캐시 비우기 뒤 잠금을 푼다, 고정한 경로로 재조회한다", async () => {
        const h = await f_Make();
        const job = await h.jobs.create(
            f_Draft({ mode: "sync", destination: "old-a:/d", backupDir: "old-a:/b" }),
        );
        h.bookmarks.create({ alias: "b", remoteName: "old-a", basePath: "x" });
        const input = await h.input();
        h.onChange.mockClear();
        // 세션 도중 설정의 conf 경로가 바뀌어도 처음 경로를 쓴다 (AC-24)
        h.state.sessions.push((o, names) => {
            h.state.env = f_Env({ configPath: "C:\\other\\x.conf", binaryPath: "C:\\o\\r.exe" });
            return f_Rename(o, names);
        });

        await expect(h.service.rename(input)).resolves.toEqual({
            name: "new-a",
            updatedJobs: 1,
            updatedBookmarks: 1,
        });

        expect(h.session).toHaveBeenCalledTimes(1);
        expect(h.session).toHaveBeenCalledWith({
            binaryPath: BIN,
            configPath: CONF,
            from: "old-a",
            to: "new-a",
        });
        expect(h.lists).toEqual([
            [CONF, BIN],
            [CONF, BIN],
        ]);
        expect(h.jobs.get(job.id)).toMatchObject({
            destination: "new-a:/d",
            backupDir: "new-a:/b",
            autoSync: job.autoSync,
        });
        expect(h.bookmarks.list()[0]).toMatchObject({ remoteName: "new-a", path: "new-a:x" });
        expect(h.onChange).toHaveBeenCalledTimes(1);
        expect(h.redetect).toHaveBeenCalledTimes(2);
        expect(h.clearFeatures).toHaveBeenCalledTimes(1);
        h.assertFree();
    });

    it.each(["timedOut", "exitedEarly", "unexpectedPrompt", "inputFailed"] as const)(
        "세션이 %s로 끝나도 재조회에서 바뀌었으면 DB를 갱신한다 (AC-6)",
        async (outcome) => {
            const h = await f_Make();
            const job = await h.jobs.create(f_Draft());
            h.state.sessions.push(async (o, names) => {
                await f_Rename(o, names);
                return f_SessionResult({ outcome, stage: "menuBack" });
            });
            await h.service.rename(await h.input());
            expect(h.jobs.get(job.id).destination).toBe("new-a:dst");
        },
    );

    it("onChange 예외는 되돌리기를 부르지 않는다 (AC-7)", async () => {
        const h = await f_Make();
        await h.jobs.create(f_Draft());
        const input = await h.input();
        h.onChange.mockImplementationOnce(() => {
            throw new Error("boom");
        });
        await expect(h.service.rename(input)).resolves.toMatchObject({ updatedJobs: 1 });
        expect(h.session).toHaveBeenCalledTimes(1);
        h.assertFree();
    });

    it("모든 작업의 비교 결과를 비우고, 예외가 나도 되돌리지 않는다", async () => {
        const h = await f_Make();
        await h.jobs.create(f_Draft());
        const input = await h.input();
        h.invalidateAll.mockImplementationOnce(() => {
            throw new Error("boom");
        });
        await expect(h.service.rename(input)).resolves.toMatchObject({ updatedJobs: 1 });
        expect(h.invalidateAll).toHaveBeenCalledTimes(1);
        expect(h.session).toHaveBeenCalledTimes(1);
        expect(h.names).toEqual(["new-a", "wrap"]);
        h.assertFree();
    });

    it("기본 conf를 따로 지정한 끊긴 작업도 동의가 필요하고, 작업 자체는 바꾸지 않는다 (D-03·05)", async () => {
        const h = await f_Make();
        const same = await h.jobs.create(
            f_Draft({ destination: "new-a:x", configPathOverride: CONF.toUpperCase() }),
        );
        await h.jobs.create(
            f_Draft({ destination: "new-a:y", configPathOverride: "C:\\tmp\\o.conf" }),
        );
        const input = await h.input();
        expect(input.confirmedDanglingJobIds).toEqual([same.id]);
        await expect(
            h.service.rename({ ...input, confirmedDanglingJobIds: [] }),
        ).rejects.toMatchObject({ code: "CONFIRM_REQUIRED" });
        expect(h.session).not.toHaveBeenCalled();
        await h.service.rename(input);
        expect(h.jobs.get(same.id)).toEqual(same);
    });

    it("끝의 재감지가 실패해도 성공이고 잠금이 풀린다", async () => {
        const h = await f_Make();
        const input = await h.input();
        h.redetect
            .mockImplementationOnce(async () => h.state.env)
            .mockRejectedValueOnce(new Error("x"));
        await expect(h.service.rename(input)).resolves.toMatchObject({ name: "new-a" });
        h.assertFree();
    });
});

const f_Rejected = async (
    h: Awaited<ReturnType<typeof f_Make>>,
    input: typRemoteConfigRenameInput,
    code: string,
) => {
    const before = h.snapshot();
    const e = await f_Fail(h.service.rename(input));
    expect(e.code).toBe(code);
    expect(h.session).not.toHaveBeenCalled();
    expect(h.snapshot()).toBe(before);
    h.assertFree();
    return e;
};

describe("시작 전 거부 (세션 0건, 잠금 해제)", () => {
    it("지원하지 않는 환경은 처음에도, 잠금 뒤 재감지에서도 거부한다 (AC-12)", async () => {
        const off = { remoteRename: { supported: false, reason: "이유" } };
        const h = await f_Make();
        const input = await h.input();
        h.redetect.mockResolvedValueOnce(f_Env(off));
        expect((await f_Rejected(h, input, "RCLONE_VERSION_UNSUPPORTED")).message).toBe("이유");
        h.redetect.mockClear();
        h.state.env = f_Env(off);
        await f_Rejected(h, input, "RCLONE_VERSION_UNSUPPORTED");
        expect(h.redetect).not.toHaveBeenCalled();
    });

    it("conf가 없으면 CONFIG_REQUIRED, 감지 문제는 그 코드로 (AC-24)", async () => {
        const h = await f_Make();
        const input = await h.input();
        h.state.env = f_Env({ configPath: null });
        await f_Rejected(h, input, "CONFIG_REQUIRED");
        h.state.env = f_Env({ problem: { code: "CONFIG_NOT_FOUND", message: "x", detail: CONF } });
        expect((await f_Rejected(h, input, "CONFIG_NOT_FOUND")).detail).toBeUndefined();
    });

    it("목록을 읽지 못하면(암호 없는 암호화 conf) 시작하지 않고 출력 요약을 빼고 알린다", async () => {
        const h = await f_Make();
        const input = await h.input();
        h.state.listError = new clsAppError("RCLONE_FAILED", "목록 실패", SECRET);
        const e = await f_Rejected(h, input, "RCLONE_FAILED");
        expect(e.detail).toBeUndefined();
        expect(e.message).toBe("목록 실패");
    });

    it.each([
        ["old-a", "123"],
        ["old-a", "한글이름"],
        ["old-a", "OLD-A"],
        ["old-a", "WRAP"],
        ["2", "new-a"],
    ])("%s → %s는 REMOTE_NAME_INVALID (AC-2)", async (name, newName) => {
        const h = await f_Make({ names: ["old-a", "wrap", "2"] });
        const e = await f_Rejected(h, await h.input(newName, name), "REMOTE_NAME_INVALID");
        expect(e.message).toBeTruthy();
    });

    it("없는 옛 이름은 REMOTE_NOT_FOUND", async () => {
        const h = await f_Make();
        const input = await h.input();
        h.names.splice(0, 1);
        const e = await f_Rejected(h, input, "REMOTE_NOT_FOUND");
        expect(e.message).toContain("old-a");
    });

    it("확인한 작업·북마크·끊긴 참조 목록이 다르면 CONFIRM_REQUIRED (AC-9·21)", async () => {
        const h = await f_Make();
        const a = await h.jobs.create(f_Draft());
        const b = h.bookmarks.create({ alias: "b", remoteName: "old-a", basePath: "" });
        const dj = await h.jobs.create(f_Draft({ destination: "new-a:x" }));
        const db = h.bookmarks.create({ alias: "d", remoteName: "new-a", basePath: "" });
        const input = await h.input();
        expect(input).toMatchObject({
            confirmedJobIds: [a.id],
            confirmedBookmarkIds: [b.id],
            confirmedDanglingJobIds: [dj.id],
            confirmedDanglingBookmarkIds: [db.id],
        });
        for (const key of [
            "confirmedJobIds",
            "confirmedBookmarkIds",
            "confirmedDanglingJobIds",
            "confirmedDanglingBookmarkIds",
        ] as const) {
            const e = await f_Rejected(h, { ...input, [key]: [] }, "CONFIRM_REQUIRED");
            expect(e.message).not.toContain("패턴");
            await f_Rejected(h, { ...input, [key]: [...input[key], dir] }, "CONFIRM_REQUIRED");
        }
        // 동의하면 바뀌고, 끊겨 있던 작업은 값·예약·rev가 그대로다
        await h.service.rename(input);
        expect(h.jobs.get(dj.id)).toEqual(dj);
    });

    it("새 값이 저장 검사를 통과하지 못하면 작업 이름을 알리고 중단한다 (AC-7)", async () => {
        const h = await f_Make();
        // 저장 한도(4096자)에 꼭 맞는 경로라 이름이 길어지면 저장할 수 없다
        const destination = `old-a:${"d".repeat(4096 - "old-a:".length)}`;
        await h.jobs.create(f_Draft({ name: "긴 작업", destination }));
        const input = await h.input("n".repeat(128));
        const before = h.snapshot();
        await expect(h.service.rename(input)).rejects.toThrow(/긴 작업/);
        expect(h.session).not.toHaveBeenCalled();
        expect(h.snapshot()).toBe(before);
        h.assertFree();
    });

    it("다른 활동·공유 보유가 있으면 기다리지 않고 BUSY이고 그 활동은 그대로다 (AC-10)", async () => {
        const h = await f_Make();
        const input = await h.input();
        const holders = [
            () => h.activity.beginBrowse(["other"]),
            () => h.activity.beginShared(),
            () => h.activity.acquire({ kind: "compare", jobId: "x", startedAt: NOW }, () => "바쁨"),
        ];
        for (const hold of holders) {
            const release = hold();
            await expect(h.service.rename(input)).rejects.toMatchObject({ code: "BUSY" });
            expect(() => h.activity.beginExclusive()).toThrow(BUSY);
            release();
            h.assertFree();
        }
        expect(h.session).not.toHaveBeenCalled();
    });

    it("동시에 두 번 부르면 하나만 진행한다", async () => {
        const h = await f_Make();
        const input = await h.input();
        const r = await Promise.allSettled([h.service.rename(input), h.service.rename(input)]);
        expect(r.map((x) => x.status)).toEqual(["fulfilled", "rejected"]);
        expect((r[1] as PromiseRejectedResult).reason).toMatchObject({ code: "BUSY" });
        expect(h.session).toHaveBeenCalledTimes(1);
        h.assertFree();
    });
});

const f_NoWrite = async (session: typSessionFn, prep?: (call: number) => string[] | "error") => {
    const h = await f_Make();
    await h.jobs.create(f_Draft());
    h.bookmarks.create({ alias: "b", remoteName: "old-a", basePath: "" });
    const input = await h.input();
    const before = h.snapshot();
    h.onChange.mockClear();
    h.state.sessions.push(session);
    h.state.onList = (call) => {
        const r = prep?.(call);
        if (r === undefined || call < 2) return;
        if (r === "error") h.state.listError = new clsAppError("RCLONE_FAILED", "x", SECRET);
        else h.names.splice(0, h.names.length, ...r);
    };
    const e = await f_Fail(h.service.rename(input));
    expect(h.session).toHaveBeenCalledTimes(1);
    expect(h.snapshot()).toBe(before);
    expect(h.onChange).not.toHaveBeenCalled();
    return { h, e };
};

describe("바뀌지 않았거나 알 수 없음 (DB 변경·되돌리기 0건, AC-6·23)", () => {
    it("이름 그대로", async () => {
        const { h, e } = await f_NoWrite(() => f_SessionResult({ outcome: "timedOut" }));
        expect(e.code).toBe("RCLONE_FAILED");
        expect(e.message).toContain("그대로");
        h.assertFree();
    });

    it("둘 다 있음", async () => {
        const { h, e } = await f_NoWrite(
            () => f_SessionResult(),
            () => ["old-a", "new-a"],
        );
        expect(e.message).toContain("모두 있어");
        expect(e.message).not.toContain(".old");
        h.assertFree();
    });

    it("둘 다 없음: .old 복구 안내", async () => {
        const { h, e } = await f_NoWrite(
            () => f_SessionResult(),
            () => [],
        );
        expect(e.code).toBe("RCLONE_FAILED");
        f_ExpectOldGuide(e.message, h.logs);
        expect(e.message).not.toContain("이때 .old 파일에는 새 이름");
        h.assertFree();
    });

    it("재조회 실패: .old 복구 안내, 출력 원문 없음 (AC-15)", async () => {
        const { h, e } = await f_NoWrite(
            () => f_SessionResult(),
            () => "error",
        );
        f_ExpectOldGuide(e.message, h.logs);
        expect(e.message).toContain(
            "‘new-a’(으)로 고치거나 리모트 이름을 ‘old-a’(으)로 되돌리세요",
        );
        expect(JSON.stringify([e.message, e.detail, h.logs])).not.toContain(SECRET);
        h.assertFree();
    });

    it("시작 실패(spawnFailed)·세션 예외는 시작 실패로 알리고 재조회하지 않는다", async () => {
        for (const session of [
            () => f_SessionResult({ outcome: "spawnFailed", newNameSent: false }),
            () => Promise.reject(new TypeError(SECRET)),
        ]) {
            const { h, e } = await f_NoWrite(session);
            expect(e.code).toBe("RCLONE_FAILED");
            expect(e.message).toContain("시작하지 못");
            expect(h.lists).toHaveLength(1);
            expect(JSON.stringify([e.message, h.logs])).not.toContain(SECRET);
            h.assertFree();
            opened.pop()!.close();
            rmSync(join(dir, "store.sqlite"), { force: true });
        }
    });

    it("closed=false: 재조회 없이 알리고, rclone이 끝날 때 재감지한 뒤 잠금을 푼다 (S-15)", async () => {
        const exit = f_Deferred<void>();
        const { h, e } = await f_NoWrite((o, names) => {
            void f_Rename(o, names);
            return f_SessionResult({ outcome: "timedOut", closed: false, exited: exit.promise });
        });
        expect(e.code).toBe("RCLONE_FAILED");
        expect(e.message).toContain("강제로 끝내지 말고");
        expect(e.message).toContain("‘rclone 다시 찾기’");
        expect(e.message).toContain(
            "‘new-a’(으)로 고치거나 리모트 이름을 ‘old-a’(으)로 되돌리세요",
        );
        expect(h.lists).toHaveLength(1);
        expect(h.redetect).toHaveBeenCalledTimes(1);
        await new Promise((r) => setTimeout(r, 20));
        expect(() => h.activity.beginShared()).toThrow(BUSY);
        expect(() => h.activity.beginBrowse([])).toThrow(BUSY);
        // 종료는 이미 돌려준 이름 변경을 기다리지 않는다
        await expect(h.service.waitForQuit(5_000)).resolves.toBe(true);
        exit.resolve();
        await vi.waitFor(() => h.assertFree());
    });

    it.each([
        ["보냄", true],
        ["보내지 않음", false],
    ])(
        "closed=false, 새 이름을 %s: 보냈을 때만 모든 작업의 비교 결과를 비운다 (FR-6)",
        async (_name, newNameSent) => {
            const h = await f_Make();
            await h.jobs.create(f_Draft());
            const exit = f_Deferred<void>();
            h.state.sessions.push(() =>
                f_SessionResult({
                    outcome: "timedOut",
                    closed: false,
                    newNameSent,
                    exited: exit.promise,
                }),
            );
            const input = await h.input();
            h.invalidateAll.mockImplementation(() => {
                throw new Error("boom");
            });
            const e = await f_Fail(h.service.rename(input));
            expect(e.message).toContain("강제로 끝내지 말고");
            expect(() => h.activity.beginShared()).toThrow(BUSY);
            // 저장은 나중에 끝날 수 있다. 잠금이 풀리기 전에 이미 비워져 있어야 한다
            expect(h.invalidateAll).toHaveBeenCalledTimes(newNameSent ? 1 : 0);
            exit.resolve();
            await vi.waitFor(() => h.assertFree());
        },
    );
});

/** DB 쓰기를 한 번 실패시킨다 */
const f_FailDb = (h: Awaited<ReturnType<typeof f_Make>>) =>
    vi.spyOn(h.bookmarks, "writeRemoteRename").mockImplementationOnce(() => {
        throw new Error(SECRET);
    });

const f_Setup = async () => {
    const h = await f_Make();
    await h.jobs.create(f_Draft());
    h.bookmarks.create({ alias: "b", remoteName: "old-a", basePath: "" });
    const input = await h.input();
    h.onChange.mockClear();
    return { h, input, before: h.snapshot() };
};

describe("되돌리기 (AC-8·9)", () => {
    it("DB 실패: 작업·북마크가 모두 그대로이고 이름을 되돌렸다고 알린다", async () => {
        const { h, input, before } = await f_Setup();
        f_FailDb(h);
        const e = await f_Fail(h.service.rename(input));
        expect(e.code).toBe("STORE_ERROR");
        expect(e.message).toContain("되돌렸");
        expect(h.names).toEqual(["old-a", "wrap"]);
        expect(h.session.mock.calls.map(([o]) => [o.from, o.to, o.configPath])).toEqual([
            ["old-a", "new-a", CONF],
            ["new-a", "old-a", CONF],
        ]);
        expect(h.snapshot()).toBe(before);
        expect(h.onChange).not.toHaveBeenCalled();
        expect(JSON.stringify([e.message, h.logs])).not.toContain(SECRET);
        h.assertFree();
    });

    it.each([
        ["그대로", () => f_SessionResult({ outcome: "timedOut" })],
        ["예외", () => Promise.reject(new Error("x"))],
        ["시작 실패", () => f_SessionResult({ outcome: "spawnFailed" })],
    ] as Array<[string, typSessionFn]>)(
        "되돌리기도 실패(%s): 남은 상태와 할 일을 알린다",
        async (_name, rollback) => {
            const { h, input, before } = await f_Setup();
            f_FailDb(h);
            h.state.sessions.push(f_Rename, rollback);
            const e = await f_Fail(h.service.rename(input));
            expect(e.code).toBe("STORE_ERROR");
            expect(e.message).toContain("rclone에는 새 이름 ‘new-a’");
            expect(e.message).toContain("고치세요");
            expect(h.snapshot()).toBe(before);
            h.assertFree();
        },
    );

    it("되돌리기에 실패해도 모든 작업의 비교 결과를 비운다 (FR-6)", async () => {
        const h = await f_Make();
        await h.jobs.create(f_Draft());
        const input = await h.input();
        f_FailDb(h);
        h.state.sessions.push(f_Rename, () => f_SessionResult({ outcome: "timedOut" }));
        const e = await f_Fail(h.service.rename(input));
        expect(e.message).toContain("rclone에는 새 이름 ‘new-a’");
        expect(h.names).toEqual(["new-a", "wrap"]);
        expect(h.invalidateAll).toHaveBeenCalledTimes(1);
        h.assertFree();
    });

    it("되돌린 뒤 둘 다 없으면 .old 안내, 끝나지 않으면 끝날 때까지 잠금 유지", async () => {
        const gone = await f_Setup();
        f_FailDb(gone.h);
        gone.h.state.sessions.push(f_Rename, (_o, names) => {
            names.length = 0;
            return f_SessionResult();
        });
        const lost = await f_Fail(gone.h.service.rename(gone.input));
        f_ExpectOldGuide(lost.message, gone.h.logs);
        // 되돌리기 저장 중에 없어졌으므로 .old에는 새 이름이 들어 있다
        expect(lost.message).toContain(".old 파일에는 새 이름 ‘new-a’");
        expect(lost.message).toContain("작업·북마크는 옛 이름 ‘old-a’");
        expect(lost.message).toContain("‘new-a’에서 ‘old-a’(으)로 다시 바꾸거나");
        expect(gone.h.invalidateAll).toHaveBeenCalledTimes(1);
        gone.h.assertFree();
        opened.pop()!.close();
        rmSync(join(dir, "store.sqlite"), { force: true });

        const exit = f_Deferred<void>();
        const stuck = await f_Setup();
        f_FailDb(stuck.h);
        stuck.h.state.sessions.push(f_Rename, () =>
            f_SessionResult({ closed: false, outcome: "timedOut", exited: exit.promise }),
        );
        const e = await f_Fail(stuck.h.service.rename(stuck.input));
        expect(e.code).toBe("STORE_ERROR");
        expect(() => stuck.h.activity.beginShared()).toThrow(BUSY);
        exit.resolve();
        await vi.waitFor(() => stuck.h.assertFree());
    });

    it("한 글자 옛 이름은 되돌리기를 시도하지 않고 안내한다", async () => {
        // 한 글자 이름은 작업·북마크로 저장할 수 없으므로 도중에 끊긴 참조가 생긴 경우로 본다
        const h = await f_Make({ names: ["x", "wrap"] });
        const input = await h.input("new-a", "x");
        h.state.sessions.push(async (o, names) => {
            await h.jobs.create(f_Draft({ destination: "new-a:x" }));
            return f_Rename(o, names);
        });
        const e = await f_Fail(h.service.rename(input));
        expect(h.session).toHaveBeenCalledTimes(1);
        expect(e.message).toContain("한 글자");
        expect(e.message).toContain("고치세요");
        h.assertFree();
    });

    it.each([
        ["일반", "old-a", true],
        ["공백", "my drive", false],
        ["한글", "드라이브", false],
    ])(
        "%s 옛 이름: 앱에서 되돌릴 수 있을 때만 되돌리기를 안내한다 (AC-23)",
        async (_name, from, canRenameBack) => {
            const h = await f_Make({ names: [from] });
            const f_Expect = (message: string) => {
                expect(message).toMatch(/작업·북마크의 리모트를 ‘new-a’\(으\)로 고치/);
                expect(/되돌리세요|다시 바꾸거나/.test(message)).toBe(canRenameBack);
            };

            const input = await h.input("new-a", from);

            // rclone이 끝나지 않음
            h.state.sessions.push(() => f_SessionResult({ outcome: "timedOut", closed: false }));
            f_Expect((await f_Fail(h.service.rename(input))).message);
            await vi.waitFor(() => h.assertFree());

            // 재조회 실패
            h.state.sessions.push(() => {
                h.state.listError = new Error("boom");
                return f_SessionResult();
            });
            f_Expect((await f_Fail(h.service.rename(input))).message);
            h.state.listError = null;

            // 도중에 끊긴 참조가 생겨 되돌리다가 없어짐(한글 이름은 작업·북마크로 저장할 수 없다)
            h.session.mockClear();
            h.state.sessions.push(
                async (o, names) => {
                    await h.jobs.create(f_Draft({ destination: "new-a:x" }));
                    return f_Rename(o, names);
                },
                (_o, names) => {
                    names.length = 0;
                    return f_SessionResult();
                },
            );
            const lost = await f_Fail(h.service.rename(input));
            expect(h.session).toHaveBeenCalledTimes(2);
            expect(lost.message).toContain("이때 .old 파일에는 새 이름");
            f_Expect(lost.message);
        },
    );

    it("도중에 바꿀 목록이나 끊긴 목록이 달라지면 되돌리고 CONFIRM_REQUIRED", async () => {
        const { h, input } = await f_Setup();
        for (const destination of ["old-a:more", "new-a:more"]) {
            h.state.sessions.push(async (o, names) => {
                await h.jobs.create(f_Draft({ destination }));
                return f_Rename(o, names);
            });
            const e = await f_Fail(h.service.rename({ ...(await h.input()), name: input.name }));
            expect(e.code).toBe("CONFIRM_REQUIRED");
            expect(e.message).toContain("되돌렸");
            expect(h.names).toEqual(["old-a", "wrap"]);
            expect(h.jobs.list().at(-1)!.destination).toBe(destination);
            h.assertFree();
        }
    });

    it("도중에 다른 값만 바뀐 작업은 최신 값으로 이름만 바꾼다", async () => {
        const { h, input } = await f_Setup();
        const id = h.jobs.list()[0]!.id;
        h.state.sessions.push(async (o, names) => {
            await h.jobs.update(id, { notes: "도중에 고침" });
            return f_Rename(o, names);
        });
        await h.service.rename(input);
        expect(h.jobs.get(id)).toMatchObject({ notes: "도중에 고침", destination: "new-a:dst" });
    });
});

describe("앱 종료 (AC-19)", () => {
    it("진행 중이면 DB 갱신까지 기다리고, 그 뒤 새 이름 변경은 거부한다", async () => {
        const h = await f_Make();
        const job = await h.jobs.create(f_Draft());
        const input = await h.input();
        const gate = f_Deferred<void>();
        h.state.sessions.push(async (o, names) => {
            await gate.promise;
            return f_Rename(o, names);
        });
        const work = h.service.rename(input);
        await vi.waitFor(() => expect(h.session).toHaveBeenCalled());
        const quit = h.service.waitForQuit();
        await expect(h.service.waitForQuit(10)).resolves.toBe(false);
        gate.resolve();
        await expect(quit).resolves.toBe(true);
        expect(h.jobs.get(job.id).destination).toBe("new-a:dst");
        await work;
        await expect(h.service.rename(input)).rejects.toMatchObject({ code: "BUSY" });
        expect(h.session).toHaveBeenCalledTimes(1);
    });

    it("세션을 띄우기 전에 종료가 시작되면 띄우지 않는다", async () => {
        const h = await f_Make();
        const input = await h.input();
        const gate = f_Deferred<itfRcloneEnvironment>();
        h.redetect.mockReturnValueOnce(gate.promise);
        const work = f_Fail(h.service.rename(input));
        await vi.waitFor(() => expect(h.redetect).toHaveBeenCalled());
        const quit = h.service.waitForQuit();
        gate.resolve(h.state.env);
        expect((await work).code).toBe("BUSY");
        await expect(quit).resolves.toBe(true);
        expect(h.session).not.toHaveBeenCalled();
        h.assertFree();
    });

    it("진행 중이 아니면 바로 끝나고, 상한은 변경·되돌리기 세션보다 길다", async () => {
        const h = await f_Make();
        await expect(h.service.waitForQuit()).resolves.toBe(true);
        expect(RENAME_QUIT_WAIT_MS).toBeGreaterThan(2 * (30_000 + 30_000));
    });
});

describe("preview", () => {
    it("바꿀 참조·대소문자만 다른 수·다른 conf 수·감싸는 remote·끊긴 참조 (AC-14·21)", async () => {
        const h = await f_Make({
            names: ["old-a", "cr", "drive", "nt"],
            env: { remoteTypes: { "old-a": "alias", cr: "crypt", drive: "drive" } },
        });
        const autoSync = { ...f_Draft().autoSync, enabled: true };
        const a = await h.jobs.create(f_Draft({ name: "a", autoSync }));
        // copy의 백업 폴더만 가리켜도 바꿀 대상이다
        const b = await h.jobs.create(
            f_Draft({ name: "b", mode: "copy", destination: "cr:x", backupDir: "old-a:bak" }),
        );
        await h.jobs.create(f_Draft({ name: "c", destination: "OLD-A:x" }));
        await h.jobs.create(f_Draft({ name: "d", configPathOverride: "C:\\tmp\\o.conf" }));
        const e = await h.jobs.create(f_Draft({ name: "e", destination: "gone:x" }));
        const mark = h.bookmarks.create({ alias: "m", remoteName: "old-a", basePath: "" });
        h.bookmarks.create({ alias: "n", remoteName: "Old-a", basePath: "" });

        const p = await h.service.preview("old-a");
        expect(p).toMatchObject({
            jobs: [
                { id: a.id, name: "a", autoSync: "app" },
                { id: b.id, name: "b", autoSync: "off" },
            ],
            bookmarks: [{ id: mark.id, alias: "m" }],
            caseMismatchCount: 2,
            otherConfigJobs: 1,
            wrappingRemotes: [{ name: "cr", type: "crypt" }],
            // nt의 종류를 읽지 못했다
            wrappingUnknown: true,
        });
        expect(p.danglingRefs.find((d) => d.remoteName === "gone")).toEqual({
            remoteName: "gone",
            jobs: [{ id: e.id, name: "e", autoSync: "off" }],
            bookmarks: [],
        });
        h.assertFree();

        h.names.pop();
        expect((await h.service.preview("old-a")).wrappingUnknown).toBe(false);
    });

    it("이름 변경 중이면 BUSY, 없는 remote는 REMOTE_NOT_FOUND이고 보유를 남기지 않는다", async () => {
        const h = await f_Make();
        const release = h.activity.beginExclusive();
        await expect(h.service.preview("old-a")).rejects.toMatchObject({ code: "BUSY" });
        release();
        await expect(h.service.preview("none")).rejects.toMatchObject({
            code: "REMOTE_NOT_FOUND",
        });
        h.assertFree();
    });
});

describe("로그·입력 스키마", () => {
    it("로그에 remote 이름과 conf 경로가 없다 (AC-15)", async () => {
        const h = await f_Make();
        await h.jobs.create(f_Draft());
        await h.service.rename(await h.input());
        const text = h.logs.join("\n");
        expect(text).toContain("판정: renamed");
        for (const word of ["old-a", "new-a", "fake-conf-dir", "rclone.exe"]) {
            expect(text).not.toContain(word);
        }
    });

    it("rename 입력은 모든 확인 목록이 필요하고 모르는 키를 거부한다", () => {
        const ok = {
            name: "old-a",
            newName: "new-a",
            confirmedJobIds: ["00000000-0000-4000-8000-000000000001"],
            confirmedBookmarkIds: [],
            confirmedDanglingJobIds: [],
            confirmedDanglingBookmarkIds: [],
        };
        expect(zRemoteConfigRenameInput.parse(ok)).toEqual(ok);
        const { confirmedDanglingJobIds: _omit, ...missing } = ok;
        expect(zRemoteConfigRenameInput.safeParse(missing).success).toBe(false);
        expect(zRemoteConfigRenameInput.safeParse({ ...ok, force: true }).success).toBe(false);
        expect(zRemoteConfigRenameInput.safeParse({ ...ok, confirmedJobIds: ["x"] }).success).toBe(
            false,
        );
    });
});
