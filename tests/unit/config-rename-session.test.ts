/**
 * remote 이름 변경 전용 세션 (INT-20261228-131814 AC-3·4·5·22). 가짜 자식 프로세스만 쓴다.
 *
 * @author dev-Joy 2026-12-28
 */

// ========== External imports ==========
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough, Writable } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";

// ========== Internal imports ==========
import {
    renameRemoteViaConfig,
    type itfRenameSessionOptions,
    type typRenameSpawn,
} from "@/main/rclone/config-rename-session";
import { clsAppError } from "@/main/lib/app-error";

const killTree = vi.hoisted(() => vi.fn<(pid: number) => Promise<void>>(async () => undefined));
vi.mock(import("@/main/rclone/process"), async (original) => ({
    ...(await original()),
    killProcessTree: killTree,
}));

type typKill = NonNullable<itfRenameSessionOptions["kill"]>;

const BIN = "C:\\fake\\rclone.exe";
const CONF = "C:\\fake\\rclone.conf";

type typFormat = "1.65.0" | "1.75.1";
const FORMATS: typFormat[] = ["1.65.0", "1.75.1"];
/** 조각 크기(바이트). 0은 통째 */
const CHUNKS = [1, 7, 0];
const MATRIX = FORMATS.flatMap((format) => CHUNKS.map((chunk) => ({ format, chunk })));

/** 1.65.0은 개행 없는 프롬프트, 1.75.1은 프롬프트 없음 */
function f_Prompt(format: typFormat, text: string): string {
    return format === "1.65.0" ? `${text}> ` : "";
}

function f_Menu(format: typFormat, remotes: readonly string[]): string {
    return [
        "Current remotes:",
        "",
        "Name                 Type",
        "====                 ====",
        ...remotes.map((r) => `${r.padEnd(20)} drive`),
        "",
        "e) Edit existing remote",
        "n) New remote",
        "d) Delete remote",
        "r) Rename remote",
        "c) Copy remote",
        "s) Set configuration password",
        "q) Quit config",
        f_Prompt(format, "e/n/d/r/c/s/q"),
    ].join("\n");
}

function f_Select(format: typFormat, remotes: readonly string[]): string {
    return [
        "Select remote.",
        "Choose a number from below, or type in an existing value.",
        ...remotes.map((r, i) => ` ${i + 1} > ${r}`),
        f_Prompt(format, "remote"),
    ].join("\n");
}

function f_AskName(format: typFormat, from: string): string {
    return `Enter new name for "${from}" remote.\nEnter name for new remote.\n${f_Prompt(format, "name")}`;
}

interface itfFakeOptions {
    /** 시작 출력과, 입력 한 줄을 받을 때마다 낼 출력. null이면 아무것도 내지 않는다 */
    script: Array<string | null>;
    chunk?: number;
    /** 출력을 다 낸 뒤 이 입력 수에서 스스로 끝난다 */
    exitAfterInputs?: number;
    /** 입력이 닫히면 끝나는지 */
    exitOnEof?: boolean;
    /** 이 순서의 쓰기에서 EPIPE를 낸다(0부터) */
    epipeAt?: number;
    exitCode?: number;
    pid?: number;
}

class clsFakeChild extends EventEmitter {
    readonly pid: number | undefined;
    readonly stdout = new PassThrough();
    readonly stderr = new PassThrough();
    readonly stdin: Writable;
    readonly kill = vi.fn<() => boolean>();
    readonly written: string[] = [];
    inputEnded = false;
    private closed = false;
    private output = Promise.resolve();

    constructor(private readonly o: itfFakeOptions) {
        super();
        this.pid = o.pid;
        this.stdin = new Writable({
            write: (chunk: Buffer, _enc, cb) => {
                const index = this.written.length;
                if (o.epipeAt === index) {
                    cb(Object.assign(new Error("write EPIPE"), { code: "EPIPE" }));
                    return;
                }
                this.written.push(chunk.toString("utf8"));
                cb();
                this.f_Queue(index + 1);
            },
            final: (cb) => {
                this.inputEnded = true;
                cb();
                if (o.exitOnEof ?? true) this.finish();
            },
        });
        this.f_Queue(0);
    }

    finish(): void {
        if (this.closed) return;
        this.closed = true;
        setImmediate(() => this.emit("close", this.o.exitCode ?? 0, null));
    }

    /** 실제 프로세스처럼 앞 출력을 다 낸 뒤 다음 출력을 낸다 */
    private f_Queue(index: number): void {
        this.output = this.output.then(() => this.f_Say(index));
    }

    private async f_Say(index: number): Promise<void> {
        const bytes = Buffer.from(this.o.script[index] ?? "", "utf8");
        const size = this.o.chunk || bytes.length || 1;
        for (let i = 0; i < bytes.length; i += size) {
            await new Promise((resolve) => setImmediate(resolve));
            this.stdout.write(bytes.subarray(i, i + size));
        }
        if (this.o.exitAfterInputs === index) {
            await new Promise((resolve) => setImmediate(resolve));
            this.finish();
        }
    }
}

async function f_Run(fake: itfFakeOptions, over: Partial<itfRenameSessionOptions> = {}) {
    const child = new clsFakeChild(fake);
    const spawn = vi.fn<typRenameSpawn>(() => child as unknown as ChildProcessWithoutNullStreams);
    const kill = vi.fn<typKill>(async () => child.finish());
    const result = await renameRemoteViaConfig({
        binaryPath: BIN,
        configPath: CONF,
        from: "old-a",
        to: "new-a",
        timeoutMs: 5_000,
        abortWaitMs: 20,
        killWaitMs: 200,
        exitWaitMs: 50,
        spawn,
        kill,
        ...over,
    });
    return { child, spawn, kill, result };
}

/** 정상 대본: 메뉴 → 선택 → 새 이름 → 메뉴 */
function f_Script(
    format: typFormat,
    remotes: readonly string[],
    from: string,
    to: string,
): Array<string | null> {
    return [
        f_Menu(format, remotes),
        f_Select(format, remotes),
        f_AskName(format, from),
        f_Menu(format, [...remotes.filter((r) => r !== from), to]),
    ];
}

/** 이 시점(입력 수)까지 보낸 정확한 stdin 기록 */
function f_Sent(count: number, from = "old-a", to = "new-a"): string[] {
    return ["r\n", `${from}\n`, `${to}\n`, "q\n"].slice(0, count);
}

afterEach(() => {
    vi.unstubAllEnvs();
    killTree.mockClear();
});

describe("renameRemoteViaConfig 정상 진행", () => {
    it.each(MATRIX)("$format 형식, 조각 $chunk바이트 (AC-5)", async ({ format, chunk }) => {
        // 옛 이름과 비슷한 이름, 한글 이름이 앞뒤에 있다
        const remotes = ["old-abc", "내 드라이브", "old-a", "wrap"];
        const { child, kill, result } = await f_Run({
            script: f_Script(format, remotes, "old-a", "new-a"),
            chunk,
            exitAfterInputs: 4,
        });
        expect(result).toMatchObject({
            stage: "exit",
            outcome: "completed",
            newNameSent: true,
            closed: true,
        });
        expect(child.written).toEqual(f_Sent(4));
        expect(child.inputEnded).toBe(true);
        expect(kill).not.toHaveBeenCalled();
        expect(child.kill).not.toHaveBeenCalled();
    });

    it.each(MATRIX)("한글 옛 이름: $format, 조각 $chunk바이트", async ({ format, chunk }) => {
        const { child, result } = await f_Run(
            {
                script: f_Script(format, ["내 드라이브", "wrap"], "내 드라이브", "new-a"),
                chunk,
                exitAfterInputs: 4,
            },
            { from: "내 드라이브" },
        );
        expect(result.outcome).toBe("completed");
        expect(child.written).toEqual(f_Sent(4, "내 드라이브"));
    });

    it("전용 인자·shell:false·정리한 환경 변수로 띄운다", async () => {
        vi.stubEnv("RCLONE_DELETE_EXCLUDED", "true");
        vi.stubEnv("RCLONE_CONFIG_PASS", "fake-pass");
        const { spawn } = await f_Run({
            script: f_Script("1.75.1", ["old-a"], "old-a", "new-a"),
        });
        expect(spawn).toHaveBeenCalledTimes(1);
        const [file, args, options] = spawn.mock.calls[0] as unknown as [
            string,
            string[],
            { shell: boolean; detached: boolean; stdio: string[]; env: Record<string, string> },
        ];
        expect(file).toBe(BIN);
        expect(args).toEqual(["config", "--ask-password=false", "--config", CONF]);
        expect(options.shell).toBe(false);
        // Windows의 Node는 detached가 아닌 자식을 앱이 끝날 때 강제 종료한다(D-06)
        expect(options.detached).toBe(true);
        expect(options.stdio).toEqual(["pipe", "pipe", "pipe"]);
        expect(options.env).not.toHaveProperty("RCLONE_DELETE_EXCLUDED");
        expect(options.env.RCLONE_CONFIG_PASS).toBe("fake-pass");
    });
});

describe("새 이름을 보내기 전 중단", () => {
    it.each(MATRIX)(
        "다른 이름이 선택되면 새 이름을 보내지 않는다: $format, $chunk (AC-4)",
        async ({ format, chunk }) => {
            const script = f_Script(format, ["old-abc", "old-a"], "old-a", "new-a");
            script[2] = f_AskName(format, "old-abc");
            const { child, result } = await f_Run({ script, chunk });
            expect(result).toMatchObject({
                stage: "newName",
                outcome: "unexpectedPrompt",
                newNameSent: false,
                closed: true,
            });
            expect(child.written).toEqual(f_Sent(2));
            expect(child.inputEnded).toBe(true);
        },
    );

    it.each(
        MATRIX.flatMap((m) =>
            ["No choices with this number.", "This value must match an existing value."].map(
                (text) => ({ ...m, text }),
            ),
        ),
    )("$text: $format, $chunk", async ({ format, chunk, text }) => {
        const script = f_Script(format, ["old-a"], "old-a", "new-a");
        script[2] = `${text}\n${f_Prompt(format, "remote")}`;
        const { child, result } = await f_Run({ script, chunk });
        expect(result).toMatchObject({ stage: "newName", outcome: "unexpectedPrompt" });
        expect(child.written).toEqual(f_Sent(2));
    });

    it("목록에 비슷한 이름만 있으면 옛 이름을 보내지 않고 시간 초과로 끝낸다", async () => {
        const { child, kill, result } = await f_Run(
            { script: f_Script("1.65.0", ["old-abc", "OLD-A"], "old-a", "new-a") },
            { timeoutMs: 60 },
        );
        expect(result).toMatchObject({ stage: "select", outcome: "timedOut", closed: true });
        expect(child.written).toEqual(f_Sent(1));
        expect(kill).not.toHaveBeenCalled();
    });

    it("remote가 없는 메뉴(r 없음)는 아무것도 보내지 않는다", async () => {
        const menu = "No remotes found, make a new one?\nn) New remote\nq) Quit config\n";
        const { child, result } = await f_Run({ script: [menu] });
        expect(result).toMatchObject({ stage: "menu", outcome: "unexpectedPrompt" });
        expect(child.written).toEqual([]);
    });

    it("개행이 오지 않은 줄로는 판정하지 않고, 앞 단계 메뉴를 다시 쓰지 않는다", async () => {
        const cut = await f_Run(
            { script: ["r) Rename remote\nq) Quit config"] },
            { timeoutMs: 60 },
        );
        expect(cut.result).toMatchObject({ stage: "menu", outcome: "timedOut" });
        expect(cut.child.written).toEqual([]);

        const script = f_Script("1.75.1", ["old-a"], "old-a", "new-a");
        script[3] = null;
        const stale = await f_Run({ script }, { timeoutMs: 100 });
        expect(stale.result).toMatchObject({ stage: "menuBack", outcome: "timedOut" });
        expect(stale.child.written).toEqual(f_Sent(3));
    });

    it("시간 초과: 입력을 닫고 기다린 뒤에만 강제 종료한다 (AC-22)", async () => {
        const order: string[] = [];
        const child = new clsFakeChild({ script: [null], exitOnEof: false });
        child.stdin.on("finish", () => order.push("eof"));
        const kill = vi.fn<typKill>(async () => {
            order.push("kill");
            child.finish();
        });
        const result = await renameRemoteViaConfig({
            binaryPath: BIN,
            configPath: CONF,
            from: "old-a",
            to: "new-a",
            timeoutMs: 20,
            abortWaitMs: 20,
            killWaitMs: 500,
            spawn: () => child as unknown as ChildProcessWithoutNullStreams,
            kill,
        });
        expect(result).toMatchObject({ stage: "menu", outcome: "timedOut", closed: true });
        expect(order).toEqual(["eof", "kill"]);
        expect(child.written).toEqual([]);
    });

    it("강제 종료가 실패해도 던지지 않고 closed=false로 돌아온다", async () => {
        const { child, result } = await f_Run(
            { script: [null], exitOnEof: false },
            { timeoutMs: 10, killWaitMs: 20, kill: () => Promise.reject(new Error("x")) },
        );
        expect(result).toMatchObject({ outcome: "timedOut", newNameSent: false, closed: false });
        child.finish();
        await result.exited;
    });

    it("암호 없는 암호화 conf처럼 메뉴 전에 끝나면 exitedEarly", async () => {
        const { child, result } = await f_Run({ script: [null], exitAfterInputs: 0, exitCode: 1 });
        expect(result).toMatchObject({ stage: "menu", outcome: "exitedEarly", closed: true });
        expect(child.written).toEqual([]);
    });

    it("EPIPE: 더 쓰지 않고 끝낸다", async () => {
        const { child, result } = await f_Run({
            script: f_Script("1.75.1", ["old-a"], "old-a", "new-a"),
            epipeAt: 1,
            exitAfterInputs: 1,
        });
        expect(["inputFailed", "exitedEarly"]).toContain(result.outcome);
        expect(result).toMatchObject({ stage: "newName", newNameSent: false, closed: true });
        expect(child.written).toEqual(f_Sent(1));
    });

    it("출력이 상한을 넘으면 멈춘다", async () => {
        const { child, result } = await f_Run({ script: ["x".repeat(1024 * 1024 + 1)] });
        expect(result).toMatchObject({ stage: "menu", outcome: "outputLimit", closed: true });
        expect(child.written).toEqual([]);
    });
});

describe("새 이름을 보낸 뒤 (강제 종료 0회, AC-3·22)", () => {
    const REASKS = [
        'Remote "new-a" already exists.\n',
        'Can\'t use "new-a" as config name contains invalid characters.\n',
        "",
    ];

    it.each(MATRIX.flatMap((m) => REASKS.map((text) => ({ ...m, text }))))(
        "다시 물으면 아무것도 보내지 않고 입력만 닫는다: $format, $chunk, $text",
        async ({ format, chunk, text }) => {
            const script = f_Script(format, ["old-a", "new-a"], "old-a", "new-a");
            script[3] = `${text}Enter name for new remote.\n${f_Prompt(format, "name")}`;
            const { child, kill, result } = await f_Run({ script, chunk, exitCode: 1 });
            expect(result).toMatchObject({
                stage: "menuBack",
                outcome: "unexpectedPrompt",
                newNameSent: true,
                closed: true,
            });
            expect(child.written).toEqual(f_Sent(3));
            expect(child.inputEnded).toBe(true);
            expect(kill).not.toHaveBeenCalled();
            expect(child.kill).not.toHaveBeenCalled();
        },
    );

    it("시간 초과 뒤 끝나지 않으면 closed=false이고, 실제로 끝날 때 exited가 이행된다", async () => {
        const script = f_Script("1.65.0", ["old-a"], "old-a", "new-a");
        script[3] = null;
        const { child, kill, result } = await f_Run(
            { script, exitOnEof: false },
            { timeoutMs: 100 },
        );
        expect(result).toMatchObject({
            stage: "menuBack",
            outcome: "timedOut",
            newNameSent: true,
            closed: false,
        });
        expect(child.inputEnded).toBe(true);
        let exited = false;
        const f_Watch = async () => {
            await result.exited;
            exited = true;
        };
        void f_Watch();
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(exited).toBe(false);
        child.finish();
        await result.exited;
        expect(kill).not.toHaveBeenCalled();
        expect(child.kill).not.toHaveBeenCalled();
        expect(child.written).toEqual(f_Sent(3));
    });

    it("q를 보낸 뒤 끝나지 않아도 강제 종료하지 않는다", async () => {
        const { child, kill, result } = await f_Run({
            script: f_Script("1.75.1", ["old-a"], "old-a", "new-a"),
            exitOnEof: false,
        });
        expect(result).toMatchObject({ stage: "exit", outcome: "timedOut", closed: false });
        expect(child.written).toEqual(f_Sent(4));
        expect(kill).not.toHaveBeenCalled();
        child.finish();
        await result.exited;
    });

    it("출력이 상한을 넘어도 입력만 닫고 강제 종료하지 않는다", async () => {
        const script = f_Script("1.75.1", ["old-a"], "old-a", "new-a");
        script[3] = "x".repeat(1024 * 1024 + 1);
        const { child, kill, result } = await f_Run({ script });
        expect(result).toMatchObject({
            stage: "menuBack",
            outcome: "outputLimit",
            newNameSent: true,
            closed: true,
        });
        expect(child.written).toEqual(f_Sent(3));
        expect(child.inputEnded).toBe(true);
        expect(kill).not.toHaveBeenCalled();
        expect(child.kill).not.toHaveBeenCalled();
    });

    it("기본 종료 함수(killProcessTree)도 새 이름을 보낸 뒤에는 0회, 보내기 전에는 그 pid로 1회", async () => {
        const script = f_Script("1.75.1", ["old-a"], "old-a", "new-a");
        script[3] = null;
        const after = await f_Run(
            { script, exitOnEof: false, pid: 4242 },
            { timeoutMs: 100, kill: undefined },
        );
        expect(after.result).toMatchObject({ newNameSent: true, closed: false });
        expect(killTree).not.toHaveBeenCalled();
        expect(after.child.kill).not.toHaveBeenCalled();
        after.child.finish();

        await f_Run(
            { script: [null], exitOnEof: false, pid: 4343 },
            { timeoutMs: 10, killWaitMs: 20, kill: undefined },
        );
        expect(killTree.mock.calls).toEqual([[4343]]);
    });

    it("새 이름을 보낸 뒤 비정상 종료·EPIPE도 newNameSent로 알린다", async () => {
        const script = f_Script("1.75.1", ["old-a"], "old-a", "new-a");
        script[3] = null;
        const crashed = await f_Run({ script, exitAfterInputs: 3, exitCode: 1 });
        expect(crashed.result).toMatchObject({
            stage: "menuBack",
            outcome: "exitedEarly",
            newNameSent: true,
            closed: true,
        });
        const epipe = await f_Run({ script, epipeAt: 2, exitOnEof: false });
        expect(epipe.result).toMatchObject({
            stage: "menuBack",
            outcome: "inputFailed",
            newNameSent: true,
            closed: false,
        });
        expect(epipe.kill).not.toHaveBeenCalled();
    });
});

describe("시작 실패·입력 검사", () => {
    it("spawn error는 close 없이도 끝난다", async () => {
        const child = new clsFakeChild({ script: [null], exitOnEof: false });
        const kill = vi.fn<typKill>(async () => undefined);
        const run = renameRemoteViaConfig({
            binaryPath: BIN,
            configPath: CONF,
            from: "old-a",
            to: "new-a",
            spawn: () => child as unknown as ChildProcessWithoutNullStreams,
            kill,
        });
        child.emit("error", Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" }));
        const result = await run;
        expect(result).toMatchObject({ stage: "menu", outcome: "spawnFailed", closed: true });
        await result.exited;
        expect(child.written).toEqual([]);
        expect(kill).not.toHaveBeenCalled();
    });

    it("stdio 없이 시작하지 못한 자식도 예외 없이 spawnFailed로 알린다", async () => {
        const child = Object.assign(new EventEmitter(), {
            pid: undefined,
            stdin: undefined,
            stdout: undefined,
            stderr: undefined,
        });
        const { result } = await f_Run(
            { script: [null] },
            { spawn: () => child as unknown as ChildProcessWithoutNullStreams },
        );
        expect(result).toMatchObject({ outcome: "spawnFailed", newNameSent: false, closed: true });
        // 뒤늦게 오는 error도 처리되지 않은 예외가 되지 않는다
        expect(() => child.emit("error", new Error("EMFILE"))).not.toThrow();
        await result.exited;
    });

    it("spawn이 바로 던져도 결과로 알린다", async () => {
        const { result } = await f_Run(
            { script: [null] },
            {
                spawn: () => {
                    throw new Error("EINVAL");
                },
            },
        );
        expect(result).toMatchObject({ outcome: "spawnFailed", closed: true });
    });

    it.each([
        ["2", "new-a"],
        ["old-a", "123"],
        ["old-a", "-5"],
        ["old-a\nq", "new-a"],
        ["old-a", "new-a\r\nq"],
        ["old-a", "new\u0000a"],
        ["old-a", ""],
        [" old-a", "new-a"],
    ])("%j → %j는 프로세스를 띄우지 않고 거부한다", async (from, to) => {
        const spawn = vi.fn<typRenameSpawn>();
        const run = renameRemoteViaConfig({
            binaryPath: BIN,
            configPath: CONF,
            from,
            to,
            spawn,
        });
        await expect(run).rejects.toThrow(clsAppError);
        await expect(run).rejects.toMatchObject({ code: "REMOTE_NAME_INVALID" });
        expect(spawn).not.toHaveBeenCalled();
    });

    it("결과에 rclone 출력 원문이 없다 (AC-15)", async () => {
        const script = f_Script("1.75.1", ["old-a"], "old-a", "new-a");
        script[2] = "SECRET-MARK\nNo choices with this number.\n";
        const { result } = await f_Run({ script });
        expect(JSON.stringify(result)).not.toContain("SECRET-MARK");
        expect(Object.keys(result).toSorted()).toEqual([
            "closed",
            "exited",
            "newNameSent",
            "outcome",
            "stage",
        ]);
    });
});
