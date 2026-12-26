/**
 * 실제 sync가 끝난 뒤 지우려던 폴더가 대상에 남았는지 확인한다 (INT-20261225-220518 FR-04).
 *
 * - rclone은 비어 있지 않아 못 지운 폴더도 "Removing directory"로 남기고 deletedDirs에 더하며 exit 0으로
 *   끝난다(rclone-notes #65). 그래서 대상 폴더 목록을 읽기 전용 lsjson으로 한 번 받아 시도한 경로와 맞춰 본다.
 * - 이 확인은 안내용이다. 실패·취소·시간 초과·해석 오류는 null이고 예외를 던지지 않는다.
 *
 * @author dev-Joy 2026-12-26
 */

// ========== Internal imports ==========
import { createLsjsonLineParser } from "@/main/parsers/lsjson-parser";
import type { typRunRclone } from "@/main/rclone/process";

export interface itfCountResidualInput {
    run: typRunRclone;
    binaryPath: string;
    /** buildLsjsonDirsArgs 결과 */
    args: readonly string[];
    /** 실제 전송에서 지우려던 폴더(대상 기준 상대 경로) */
    attempted: ReadonlySet<string>;
    signal: AbortSignal;
    timeoutMs: number;
}

/** 지우려던 폴더 중 대상에 아직 있는 수. 확인하지 못했으면 null */
export async function countResidualDirs(input: itfCountResidualInput): Promise<number | null> {
    const parser = createLsjsonLineParser();
    let lineError = false;
    try {
        const r = await input.run(input.binaryPath, input.args, {
            timeoutMs: input.timeoutMs,
            signal: input.signal,
            collectStdout: false,
            onStdoutLine: (line) => {
                if (lineError) return;
                try {
                    parser.push(line);
                } catch {
                    // 이벤트 처리기 밖으로 던지지 않는다
                    lineError = true;
                }
            },
        });
        if (lineError || r.canceled || r.timedOut || r.exitCode !== 0) return null;
        const present = new Set(parser.listing().dirs);
        let count = 0;
        for (const path of input.attempted) if (present.has(path)) count += 1;
        return count;
    } catch {
        return null;
    }
}
