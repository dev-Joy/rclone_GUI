/**
 * 실행 뒤 남은 폴더 확인(countResidualDirs) 단위 테스트. rclone은 가짜 run으로 대신한다.
 *
 * @author dev-Joy 2026-12-26
 */

// ========== External imports ==========
import { describe, expect, it } from "vitest";

// ========== Internal imports ==========
import { clsProcessSpawnError, type itfProcessResult } from "@/main/rclone/process";
import { countResidualDirs } from "@/main/services/residual-dirs";

const OK: itfProcessResult = {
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
};

function f_Dir(path: string): string {
    return JSON.stringify({ Path: path, Name: path, Size: -1, IsDir: true });
}

function f_Count(lines: string[], over: Partial<itfProcessResult> = {}, error?: Error) {
    return countResidualDirs({
        run: async (_bin, _args, opts) => {
            if (error) throw error;
            for (const line of lines) opts.onStdoutLine?.(line);
            return { ...OK, ...over };
        },
        binaryPath: "rclone",
        args: ["lsjson"],
        attempted: new Set(["old", "old/sub", "empty"]),
        signal: new AbortController().signal,
        timeoutMs: 1000,
    });
}

describe("countResidualDirs", () => {
    it("지우려던 폴더 중 목록에 아직 있는 것만 센다", async () => {
        expect(await f_Count(["[", `${f_Dir("old")},`, f_Dir("keep"), "]"])).toBe(1);
    });

    it("모두 지워졌으면 0", async () => {
        expect(await f_Count(["[", f_Dir("keep"), "]"])).toBe(0);
        expect(await f_Count(["[]"])).toBe(0);
    });

    it("실패(exit 3)·취소·시간 초과·해석 오류·시작 실패는 던지지 않고 null", async () => {
        const list = ["[", f_Dir("old"), "]"];
        expect(await f_Count(["["], { exitCode: 3 })).toBeNull();
        expect(await f_Count(list, { canceled: true, exitCode: null })).toBeNull();
        expect(await f_Count(list, { timedOut: true })).toBeNull();
        expect(await f_Count(["[", "{깨진 줄", "]"])).toBeNull();
        expect(await f_Count(["[", f_Dir("old")])).toBeNull();
        expect(await f_Count([], {}, new clsProcessSpawnError("ENOENT", "x"))).toBeNull();
    });
});
