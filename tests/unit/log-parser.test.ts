/**
 * 로그 파서(parseLogLine · detectDeleteSkip) 단위 테스트.
 * 실제 rclone stderr 픽스처(tests/fixtures/rclone/*.stderr.txt)로 IO 오류 삭제 생략 감지를 검증한다.
 *
 * @author dev-Joy 2026-12-13
 */

// ========== External imports ==========
import { describe, expect, it } from "vitest";

// ========== Internal imports ==========
import { detectDeleteSkip, parseLogLine } from "@/main/parsers/log-parser";
import { fixtureLines } from "./fixtures";

describe("detectDeleteSkip", () => {
    it("실제 rclone fixture(sync-maxdelete0)에서 디렉터리 삭제 생략을 감지한다", () => {
        const kinds = fixtureLines("sync-maxdelete0")
            .map((l) => detectDeleteSkip(parseLogLine(l)))
            .filter((k) => k !== null);
        expect(kinds).toContain("dirs");
    });

    it("실제 rclone fixture(scope-sync-all-maxdelete0)에서도 디렉터리 삭제 생략을 감지한다", () => {
        const kinds = fixtureLines("scope-sync-all-maxdelete0")
            .map((l) => detectDeleteSkip(parseLogLine(l)))
            .filter((k) => k !== null);
        expect(kinds).toContain("dirs");
    });

    it("JSON error 레벨의 not deleting files / directories 메시지를 구분한다", () => {
        const fLine = parseLogLine(
            '{"level":"error","msg":"not deleting files as there were IO errors","source":"sync/sync.go:991"}',
        );
        const dLine = parseLogLine(
            '{"level":"error","msg":"not deleting directories as there were IO errors","source":"sync/sync.go:1008"}',
        );
        expect(detectDeleteSkip(fLine)).toBe("files");
        expect(detectDeleteSkip(dLine)).toBe("dirs");
    });

    it("raw 줄이나 info·warning 레벨, 일반 오류 메시지는 null을 반환한다", () => {
        expect(
            detectDeleteSkip(parseLogLine("ERROR : not deleting files as there were IO errors")),
        ).toBeNull();
        expect(
            detectDeleteSkip(
                parseLogLine('{"level":"info","msg":"not deleting files as there were IO errors"}'),
            ),
        ).toBeNull();
        expect(
            detectDeleteSkip(
                parseLogLine(
                    '{"level":"warning","msg":"not deleting directories as there were IO errors"}',
                ),
            ),
        ).toBeNull();
        expect(
            detectDeleteSkip(
                parseLogLine('{"level":"error","msg":"Failed to copy: permission denied"}'),
            ),
        ).toBeNull();
    });
});
