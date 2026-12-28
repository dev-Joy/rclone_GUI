/**
 * 왼쪽 색 띠 금지 검사 (INT-20261228-212952 AC-1).
 * 알림·선택 표시를 왼쪽 테두리 색으로 강조하지 않는다. 알림은 ZBCNotice를 쓴다.
 *
 * @author dev-Joy 2026-12-28
 */

// ========== External imports ==========
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(import.meta.dirname, "..", "..", "src");

const STRIP =
    /border-(left|inline-start)(-color)?:.*(3px|--accent|--success|--warning|--danger)|inset 3px/;

describe("CSS 왼쪽 색 띠", () => {
    it("src의 CSS에 색 띠가 없다", () => {
        const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) =>
            f.endsWith(".css"),
        );
        expect(files.length).toBeGreaterThan(0);
        const bad = files.flatMap((f) =>
            readFileSync(join(SRC, f), "utf8")
                .split("\n")
                .flatMap((line, i) => (STRIP.test(line) ? [`${f}:${i + 1} ${line.trim()}`] : [])),
        );
        expect(bad).toEqual([]);
    });
});
