/**
 * 실제 rclone 실행 로그를 이력 레코드의 파일 이름으로 끝부분만 읽는다(history:readLog와 같은 경로).
 *
 * @author dev-Joy 2026-10-29
 */

// ========== External imports ==========
import { rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

// ========== Internal imports ==========
import { registerHistoryIpc, type itfHistoryIpcDeps } from "@/main/ipc/history";
import { readRunLogTail } from "@/main/services/log-retention";
import { IPC_CHANNELS } from "@/shared/ipc-contract";
import { HAS_RCLONE, makeEnv, makeRoot, writeFile } from "./run-harness";

type typIpcHandler = (event: unknown, raw: unknown) => Promise<unknown>;

/** electron 없이 ipcMain.handle 등록만 받아 둔다 */
const ipc = vi.hoisted(() => ({ handlers: new Map<string, unknown>() }));
vi.mock("electron", () => ({
    ipcMain: {
        handle: (channel: string, fn: unknown) => void ipc.handlers.set(channel, fn),
    },
}));

function f_Invoke(channel: string, raw: unknown): Promise<unknown> {
    return (ipc.handlers.get(channel) as typIpcHandler)({}, raw);
}

const { root, conf } = makeRoot("rclonegui-history-log-");

afterAll(() => {
    rmSync(root, { recursive: true, force: true });
});

describe.skipIf(!HAS_RCLONE)("실행 로그 끝부분 읽기 (실제 rclone)", () => {
    it("미리보기 로그: 머리말·rclone 줄을 읽고, 작게 읽으면 잘린 첫 줄을 버린다", async () => {
        const src = join(root, "src");
        const dst = join(root, "dst");
        for (let i = 0; i < 20; i += 1) writeFile(join(src, `f${i}.txt`), `file ${i}`);
        writeFile(join(dst, "keep.txt"), "keep");
        const env = await makeEnv({ root, conf, source: src, destination: dst, mode: "copy" });
        const { runId } = await env.runs.start({ jobId: env.job.id, dryRun: true });
        const { record } = await env.waitFinished(runId);
        expect(record.logFile).toMatch(/^run-\d{8}-\d{6}-[0-9a-f]{8}-[0-9a-f]{8}\.log$/);

        const full = await readRunLogTail(env.logsDir, record.logFile!, 256 * 1024);
        expect(full).toMatchObject({ exists: true, truncated: false });
        expect(full.lines[0]!.message).toBe("# rcloneGUI 실행 로그");
        expect(full.lines.some((l) => l.message.includes("<원본>"))).toBe(true);
        expect(full.lines.some((l) => l.object?.startsWith("f"))).toBe(true);
        // 실제 경로는 머리말에 없다
        expect(full.lines.some((l) => l.message.includes(src))).toBe(false);

        const tail = await readRunLogTail(env.logsDir, record.logFile!, 300);
        expect(tail.truncated).toBe(true);
        expect(tail.lines.length).toBeGreaterThan(0);
        expect(tail.lines.length).toBeLessThan(full.lines.length);
        expect(tail.lines.at(-1)).toEqual(full.lines.at(-1));
    });

    it("자동 실행 noop: history:list triggers로 찾고 history:readLog는 로그 없음을 돌려준다", async () => {
        const src = join(root, "noop-src");
        const dst = join(root, "noop-dst");
        for (const dir of [src, dst]) writeFile(join(dir, "same.txt"), "same");
        const env = await makeEnv({ root, conf, source: src, destination: dst, mode: "copy" });
        const manual = await env.runs.start({ jobId: env.job.id, dryRun: true });
        await env.waitFinished(manual.runId);
        const { runId, done } = await env.runs.startAuto(env.job.id);
        expect(await done).toMatchObject({ status: "noop", recorded: true });

        const logger = { info: () => undefined, warn: () => undefined, error: () => undefined };
        registerHistoryIpc({
            logger: logger as unknown as itfHistoryIpcDeps["logger"],
            isTrustedSender: () => true,
            history: env.history,
            runs: env.runs,
            paths: { logs: env.logsDir },
        });
        expect(
            await f_Invoke(IPC_CHANNELS.historyList, { triggers: ["scheduler", "os-scheduler"] }),
        ).toMatchObject({ ok: true, data: [{ id: runId, status: "noop", logFile: null }] });
        expect(await f_Invoke(IPC_CHANNELS.historyReadLog, { runId })).toEqual({
            ok: true,
            data: { fileName: null, exists: false, sizeBytes: 0, truncated: false, lines: [] },
        });
    });
});
