// ========== External imports ==========
import { describe, expect, it } from "vitest";

// ========== Internal imports ==========
import {
    buildDiffHeader,
    collectWideChars,
    createCharDiffCache,
    findNextHunk,
    findPrevHunk,
    hunkIndexOf,
    listHunks,
    maxTextWidth,
    resolveDiffView,
    toMarkerRatios,
    type itfDiffRow,
    type typDiffTone,
} from "@/lib/file-diff-view";
import type { typRunMode } from "@/shared/schemas/common";
import type { itfDiffEntry } from "@/shared/types/compare";
import type { itfFileDiffData, typFileSideState } from "@/shared/types/file-diff";

const SAME_TEXT = "내용은 같습니다. 수정 시각만 다립니다.";
const LINE_ENDING_TEXT = "내용은 같고 줄바꿈 방식(CRLF/LF)만 다릅니다.";
const LINE_ENDING_BOM_TEXT = "내용은 같고 줄바꿈 방식(CRLF/LF)·BOM만 다릅니다.";
const LINE_ENDING_ENCODING_TEXT = "내용은 같고 줄바꿈 방식(CRLF/LF)·인코딩만 다릅니다.";
const LINE_ENDING_BOM_ENCODING_TEXT = "내용은 같고 줄바꿈 방식(CRLF/LF)·BOM·인코딩만 다릅니다.";
const BOM_TEXT = "내용은 같고 BOM만 다릅니다.";
const ENCODING_TEXT = "내용은 같고 인코딩만 다릅니다.";
const BOM_ENCODING_TEXT = "내용은 같고 BOM·인코딩만 다릅니다.";
const ABSENT_DEST_TEXT = "대상에 없음 — 동기화하면 새로 복사됨";

/** 텍스트 상태 기본값. 테스트마다 필요한 값만 바꾼다 */
function f_Text(over: Partial<Extract<typFileSideState, { kind: "text" }>> = {}): typFileSideState {
    return { kind: "text", text: "a\nb", encoding: "utf-8", bom: false, size: 3, ...over };
}

function f_Data(
    source: typFileSideState,
    dest: typFileSideState,
    mode: typRunMode = "sync",
): itfFileDiffData {
    return { path: "a.txt", status: "modified", mode, source, dest };
}

describe("resolveDiffView — 같은 내용 판정 (FR-11)", () => {
    it("텍스트가 같고 BOM만 다르면 BOM 안내를 보여 준다 (AC-10)", () => {
        const view = resolveDiffView(f_Data(f_Text({ bom: true }), f_Text({ bom: false })));

        expect(view.headline).toBe(BOM_TEXT);
        expect(view.headline).not.toBe(LINE_ENDING_TEXT);
        expect(view.counts).toBe("");
        expect(view.rows).toEqual([]);
        expect(view.encodingText).toBe("인코딩: 원본 UTF-8(BOM) · 대상 UTF-8");
    });

    it("텍스트가 같고 인코딩만 다르면 인코딩 안내다", () => {
        const view = resolveDiffView(
            f_Data(f_Text({ encoding: "utf-8" }), f_Text({ encoding: "euc-kr" })),
        );

        expect(view.headline).toBe(ENCODING_TEXT);
        expect(view.headline).not.toBe(SAME_TEXT);
        // 쪽별 인코딩 문구는 안내 문구와 따로 표시된다
        expect(view.encodingText).toBe("인코딩: 원본 UTF-8 · 대상 EUC-KR");
    });

    it("텍스트가 같고 BOM·인코딩이 모두 다르면 둘 다 안내한다", () => {
        const view = resolveDiffView(
            f_Data(
                f_Text({ bom: true, encoding: "utf-8" }),
                f_Text({ bom: false, encoding: "euc-kr" }),
            ),
        );

        expect(view.headline).toBe(BOM_ENCODING_TEXT);
        expect(view.headline).not.toBe(BOM_TEXT);
        expect(view.headline).not.toBe(ENCODING_TEXT);
        expect(view.encodingText).toBe("인코딩: 원본 UTF-8(BOM) · 대상 EUC-KR");
    });

    it("텍스트가 같고 BOM·인코딩도 같으면 수정 시각만 다르다고 보여 준다", () => {
        const view = resolveDiffView(f_Data(f_Text(), f_Text()));

        expect(view.headline).toBe(SAME_TEXT);
        expect(view.encodingText).toBe("인코딩: 원본 UTF-8 · 대상 UTF-8");
    });

    it("줄바꿈 방식만 다르면 줄바꿈 안내를 보여 준다 (AC-10)", () => {
        const view = resolveDiffView(f_Data(f_Text({ text: "a\nb" }), f_Text({ text: "a\r\nb" })));

        expect(view.headline).toBe(LINE_ENDING_TEXT);
        expect(view.headline).not.toContain("BOM");
        expect(view.headline).not.toContain("인코딩");
        expect(view.counts).toBe("");
    });

    it("줄바꿈과 BOM이 함께 다르면 둘 다 안내한다", () => {
        const view = resolveDiffView(
            f_Data(f_Text({ text: "a\r\nb", bom: true }), f_Text({ text: "a\nb", bom: false })),
        );

        expect(view.headline).toBe(LINE_ENDING_BOM_TEXT);
        expect(view.headline).not.toBe(LINE_ENDING_TEXT);
        expect(view.headline).not.toContain("인코딩");
        expect(view.counts).toBe("");
        expect(view.rows).toEqual([]);
    });

    it("줄바꿈과 인코딩이 함께 다르면 둘 다 안내한다", () => {
        const view = resolveDiffView(
            f_Data(
                f_Text({ text: "a\r\nb", encoding: "utf-8" }),
                f_Text({ text: "a\nb", encoding: "euc-kr" }),
            ),
        );

        expect(view.headline).toBe(LINE_ENDING_ENCODING_TEXT);
        expect(view.headline).not.toBe(LINE_ENDING_TEXT);
        expect(view.headline).not.toContain("BOM");
        expect(view.counts).toBe("");
    });

    it("줄바꿈·BOM·인코딩이 모두 다르면 셋 다 안내한다", () => {
        const view = resolveDiffView(
            f_Data(
                f_Text({ text: "a\r\nb", bom: true, encoding: "utf-8" }),
                f_Text({ text: "a\nb", bom: false, encoding: "euc-kr" }),
            ),
        );

        expect(view.headline).toBe(LINE_ENDING_BOM_ENCODING_TEXT);
        expect(view.headline).not.toBe(LINE_ENDING_BOM_TEXT);
        expect(view.headline).not.toBe(LINE_ENDING_ENCODING_TEXT);
        expect(view.counts).toBe("");
    });

    it("BOM이 달라도 텍스트가 다르면 실제 줄 차이를 보여 준다", () => {
        const view = resolveDiffView(
            f_Data(f_Text({ text: "a\nb", bom: true }), f_Text({ text: "a\nc" })),
        );

        expect(view.headline).toBe("");
        expect(view.counts).toBe("0줄 추가, 0줄 삭제, 1줄 변경");
        expect(view.rows).toHaveLength(2);
    });
});

describe("resolveDiffView — 한쪽 이유 문구 (FR-10·FR-9)", () => {
    it("읽기 실패는 서비스 문구를 접두 없이 그대로 보여 준다", () => {
        const view = resolveDiffView(
            f_Data({ kind: "error", message: "대상 파일을 읽지 못함: 권한이 없습니다." }, f_Text()),
        );

        expect(view.leftNotice).toBe("대상 파일을 읽지 못함: 권한이 없습니다.");
        expect(view.leftNotice).not.toContain("파일을 읽지 못함: 대상 파일");
        expect(view.rightNotice).toBe("");
    });

    it("대상이 없으면 대상 absent 안내를 유지한다", () => {
        const view = resolveDiffView(f_Data(f_Text(), { kind: "absent" }));

        expect(view.rightNotice).toBe(ABSENT_DEST_TEXT);
        expect(view.leftNotice).toBe("");
        expect(resolveDiffView(f_Data(f_Text(), { kind: "absent" }, "copy")).rightNotice).toBe(
            "대상에 없음 — 복사하면 새로 복사됨",
        );
    });

    it("원본이 없으면 모드에 맞는 absent 안내를 유지한다", () => {
        const sync = resolveDiffView(f_Data({ kind: "absent" }, f_Text(), "sync"));
        const copy = resolveDiffView(f_Data({ kind: "absent" }, f_Text(), "copy"));

        expect(sync.leftNotice).toBe("원본에 없음 — 동기화(sync)하면 대상에서 삭제됨");
        expect(copy.leftNotice).toBe("원본에 없음 — copy는 대상에서 지우지 않음");
    });
});

describe("resolveDiffView — 쪽별 인코딩 문구 (INT-20261228-124122 FR-11, AC-12)", () => {
    it("텍스트로 읽은 쪽만 적는다", () => {
        expect(resolveDiffView(f_Data(f_Text(), { kind: "absent" })).encodingText).toBe(
            "인코딩: 원본 UTF-8",
        );
        expect(
            resolveDiffView(f_Data({ kind: "binary", size: 9 }, f_Text({ encoding: "euc-kr" })))
                .encodingText,
        ).toBe("인코딩: 대상 EUC-KR");
    });

    it("텍스트로 읽은 쪽이 없으면 비어 있다", () => {
        const view = resolveDiffView(f_Data({ kind: "binary", size: 9 }, { kind: "absent" }));

        expect(view.encodingText).toBe("");
    });

    it("줄 단위 diff에서도 채운다", () => {
        const view = resolveDiffView(
            f_Data(f_Text({ text: "a" }), f_Text({ text: "b", bom: true })),
        );

        expect(view.mode).toBe("diff");
        expect(view.encodingText).toBe("인코딩: 원본 UTF-8 · 대상 UTF-8(BOM)");
    });
});

describe("resolveDiffView — mode (INT-010 FR-12)", () => {
    it("텍스트가 같으면 same이다", () => {
        expect(resolveDiffView(f_Data(f_Text(), f_Text())).mode).toBe("same");
    });

    it("줄 목록이 같고 바이트만 다르면 same이다", () => {
        const view = resolveDiffView(f_Data(f_Text({ text: "a\nb" }), f_Text({ text: "a\r\nb" })));

        expect(view.mode).toBe("same");
    });

    it("편집 거리 상한을 넘으면 tooMany다", () => {
        const a = Array.from({ length: 2100 }, (_, i) => `a${i}`).join("\n");
        const b = Array.from({ length: 2100 }, (_, i) => `b${i}`).join("\n");

        expect(resolveDiffView(f_Data(f_Text({ text: a }), f_Text({ text: b }))).mode).toBe(
            "tooMany",
        );
    });

    it("줄 단위 diff가 계산되면 diff다", () => {
        const view = resolveDiffView(f_Data(f_Text({ text: "a\nb" }), f_Text({ text: "a\nc" })));

        expect(view.mode).toBe("diff");
    });

    it("한쪽이 텍스트가 아니면 oneSide다", () => {
        const view = resolveDiffView(f_Data(f_Text(), { kind: "absent" }));

        expect(view.mode).toBe("oneSide");
    });
});

/** tone 하나짜리 행. 한쪽에만 있는 줄은 반대쪽이 빈칸이다 */
function f_Row(tone: typDiffTone): itfDiffRow {
    return {
        left: tone === "insert" ? null : { lineNo: 1, text: "a", tone },
        right: tone === "delete" ? null : { lineNo: 1, text: "b", tone },
    };
}

function f_Rows(tones: readonly typDiffTone[]): itfDiffRow[] {
    return tones.map((tone) => f_Row(tone));
}

describe("listHunks · hunkIndexOf (INT-010 FR-5, AC-7)", () => {
    it("이어진 다른 줄을 한 묶음으로 센다(끝 포함)", () => {
        const rows = f_Rows(["equal", "changed", "delete", "equal", "insert"]);

        expect(listHunks(rows)).toEqual([
            { start: 1, end: 2 },
            { start: 4, end: 4 },
        ]);
    });

    it("같은 줄만 있으면 묶음이 없다", () => {
        expect(listHunks(f_Rows(["equal", "equal"]))).toEqual([]);
        expect(listHunks([])).toEqual([]);
    });

    it("맨 끝의 다른 줄도 묶음이다", () => {
        expect(listHunks(f_Rows(["equal", "insert"]))).toEqual([{ start: 1, end: 1 }]);
    });

    it("그 행이 속한 묶음 번호를 돌려주고, 묶음 사이·선택 없음은 null이다", () => {
        const hunks = [
            { start: 1, end: 2 },
            { start: 4, end: 4 },
        ];

        expect(hunkIndexOf(hunks, 1)).toBe(0);
        expect(hunkIndexOf(hunks, 2)).toBe(0);
        expect(hunkIndexOf(hunks, 3)).toBeNull();
        expect(hunkIndexOf(hunks, 4)).toBe(1);
        expect(hunkIndexOf(hunks, null)).toBeNull();
    });
});

describe("findNextHunk · findPrevHunk (INT-010 FR-6, AC-7)", () => {
    const hunks = [
        { start: 1, end: 2 },
        { start: 4, end: 4 },
    ];

    it("다음은 선택 뒤 첫 묶음이고, 선택이 없으면 첫 묶음이다", () => {
        expect(findNextHunk(hunks, null)).toBe(0);
        expect(findNextHunk(hunks, 0)).toBe(0);
        expect(findNextHunk(hunks, 2)).toBe(1);
        expect(findNextHunk(hunks, 4)).toBeNull();
        expect(findNextHunk([], null)).toBeNull();
    });

    it("이전은 선택 앞 마지막 묶음이고, 선택이 없으면 없다(순환하지 않는다)", () => {
        expect(findPrevHunk(hunks, null)).toBeNull();
        expect(findPrevHunk(hunks, 0)).toBeNull();
        expect(findPrevHunk(hunks, 1)).toBeNull();
        expect(findPrevHunk(hunks, 4)).toBe(0);
        expect(findPrevHunk(hunks, 5)).toBe(1);
        expect(findPrevHunk(hunks, 6)).toBe(1);
        expect(findPrevHunk([], 5)).toBeNull();
    });
});

describe("toMarkerRatios (INT-010 FR-11, AC-6)", () => {
    it("묶음 위치·높이를 0~1 비율로 돌려준다", () => {
        expect(toMarkerRatios([{ start: 1, end: 2 }], 4)).toEqual([{ top: 0.25, height: 0.5 }]);
    });

    it("비율은 항상 0~1 안이다", () => {
        for (const marker of toMarkerRatios([{ start: 0, end: 9 }], 10)) {
            expect(marker.top).toBeGreaterThanOrEqual(0);
            expect(marker.height).toBeGreaterThan(0);
            expect(marker.top + marker.height).toBeLessThanOrEqual(1);
        }
    });

    it("묶음이 없거나 행 수가 0이면 빈 목록이다", () => {
        expect(toMarkerRatios([], 10)).toEqual([]);
        expect(toMarkerRatios([{ start: 0, end: 0 }], 0)).toEqual([]);
    });
});

/** 머리글용 비교 항목. 쪽마다 경로·시각을 따로 준다 */
function f_Entry(over: Partial<itfDiffEntry> = {}): itfDiffEntry {
    return {
        path: "docs/a.txt",
        status: "modified",
        reasons: ["size"],
        source: { path: "docs/a.txt", size: 1, modTimeMs: new Date(2026, 0, 2, 3, 4, 5).getTime() },
        dest: { path: "docs/a.txt", size: 2, modTimeMs: null },
        caseOnly: false,
        hashAlgo: null,
        hashUnavailable: false,
        ...over,
    };
}

describe("buildDiffHeader (INT-20261228-124122 FR-8·FR-9, AC-9)", () => {
    it("로컬·UNC 루트와 상대 경로를 합치고 수정 시각을 보인다", () => {
        const header = buildDiffHeader(
            { source: "C:\\src", destination: "\\\\server\\share\\dst" },
            f_Entry(),
        );

        expect(header.left).toEqual({
            path: "C:\\src\\docs\\a.txt",
            modTimeText: "2026-01-02 03:04:05",
        });
        // 수정 시각을 모르면 "—"다
        expect(header.right).toEqual({
            path: "\\\\server\\share\\dst\\docs\\a.txt",
            modTimeText: "—",
        });
    });

    it("remote 루트는 / 로 잇는다", () => {
        const header = buildDiffHeader({ source: "remote:dir", destination: "remote:" }, f_Entry());

        expect(header.left?.path).toBe("remote:dir/docs/a.txt");
        expect(header.right?.path).toBe("remote:docs/a.txt");
    });

    it("루트가 null이거나 해석할 수 없으면 그 쪽 상대 경로다", () => {
        const none = buildDiffHeader(null, f_Entry());
        const broken = buildDiffHeader({ source: "", destination: "C:\\dst" }, f_Entry());

        expect(none.left?.path).toBe("docs/a.txt");
        expect(none.right?.path).toBe("docs/a.txt");
        expect(broken.left?.path).toBe("docs/a.txt");
        expect(broken.right?.path).toBe("C:\\dst\\docs\\a.txt");
    });

    it("합칠 수 없는 상대 경로는 던지지 않고 그대로 보인다", () => {
        const entry = f_Entry({ source: { path: "../a.txt", size: 1, modTimeMs: null } });
        const header = buildDiffHeader({ source: "C:\\src", destination: "C:\\dst" }, entry);

        expect(header.left?.path).toBe("../a.txt");
        expect(header.right?.path).toBe("C:\\dst\\docs\\a.txt");
    });

    it("쪽별 실제 이름을 쓰고, 없는 쪽은 null이다", () => {
        const roots = { source: "C:\\src", destination: "C:\\dst" };
        const renamed = buildDiffHeader(
            roots,
            f_Entry({ dest: { path: "Docs/A.txt", size: 2, modTimeMs: null } }),
        );

        expect(renamed.left?.path).toBe("C:\\src\\docs\\a.txt");
        expect(renamed.right?.path).toBe("C:\\dst\\Docs\\A.txt");
        expect(buildDiffHeader(roots, f_Entry({ dest: null })).right).toBeNull();
        expect(buildDiffHeader(roots, f_Entry({ source: null })).left).toBeNull();
    });
});

describe("createCharDiffCache (INT-20261228-124122 FR-3, AC-3)", () => {
    it("같은 행을 다시 물으면 같은 객체를 돌려준다", () => {
        const charDiffOf = createCharDiffCache(f_Rows(["changed"]));
        const first = charDiffOf(0);

        expect(first).toEqual({
            left: [{ text: "a", same: false }],
            right: [{ text: "b", same: false }],
        });
        expect(charDiffOf(0)).toBe(first);
    });

    it("changed가 아닌 행·두 줄이 같은 행·없는 행은 null이다", () => {
        const same: itfDiffRow = {
            left: { lineNo: 1, text: "a", tone: "changed" },
            right: { lineNo: 1, text: "a", tone: "changed" },
        };
        const charDiffOf = createCharDiffCache([...f_Rows(["equal", "delete", "insert"]), same]);

        for (const row of [0, 1, 2, 3, 99]) expect(charDiffOf(row)).toBeNull();
    });
});

/** 왼쪽에만 글자가 있는 행 */
function f_TextRows(...texts: string[]): itfDiffRow[] {
    return texts.map((text, i) => ({ left: { lineNo: i + 1, text, tone: "equal" }, right: null }));
}

describe("maxTextWidth · collectWideChars (INT-20261228-124122 FR-6, AC-7)", () => {
    /** 좁은 글자 10px, 한글 18px, 이모지 25px, 그 밖 20px */
    const metrics = {
        narrow: 10,
        widthOf: (char: string) => (char === "\u{1F600}" ? 25 : /[가-힣]/.test(char) ? 18 : 20),
    };

    it("좁은 글자와 글자별 폭을 더해 가장 긴 줄을 고른다", () => {
        expect(maxTextWidth([], metrics)).toBe(0);
        expect(maxTextWidth(f_TextRows("", "abc", "ab"), metrics)).toBe(30);
        expect(maxTextWidth(f_TextRows("a한글"), metrics)).toBe(46);
    });

    it("오른쪽 줄도 센다", () => {
        const rows: itfDiffRow[] = [
            {
                left: { lineNo: 1, text: "a", tone: "changed" },
                right: { lineNo: 1, text: "abcd", tone: "changed" },
            },
        ];

        expect(maxTextWidth(rows, metrics)).toBe(40);
    });

    it("탭은 다음 8칸 위치까지이고, 남은 폭이 반 칸보다 좁으면 그다음 위치로 간다", () => {
        expect(maxTextWidth(f_TextRows("\t"), metrics)).toBe(80);
        expect(maxTextWidth(f_TextRows("abc\tx"), metrics)).toBe(90);
        expect(maxTextWidth(f_TextRows("abcdefgh\t"), metrics)).toBe(160);
        // 18px × 4 + 5px = 77px라 80px까지 3px만 남는다
        const odd = {
            narrow: 10,
            widthOf: (char: string) => (char === "점" ? 5 : 18),
        };
        expect(maxTextWidth(f_TextRows("한한한한점\t"), odd)).toBe(160);
    });

    it("서로게이트 쌍은 한 글자이고 U+FE0F는 이모지 폭으로 센다", () => {
        expect(maxTextWidth(f_TextRows("\u{1F600}"), metrics)).toBe(25);
        expect(maxTextWidth(f_TextRows("\u2764\uFE0F"), metrics)).toBe(45);
    });

    it("상한 30,000,000px로 자른다", () => {
        expect(maxTextWidth(f_TextRows("ab"), { ...metrics, narrow: 20_000_000 })).toBe(30_000_000);
    });

    it("폭을 재야 할 글자만 중복 없이 모은다", () => {
        expect(collectWideChars([])).toEqual([]);
        expect(collectWideChars(f_TextRows("ab \t~"))).toEqual([]);
        expect(collectWideChars(f_TextRows("a한b한", "글\u{1F680}\u0001"))).toEqual([
            "한",
            "글",
            "\u{1F680}",
            "\u0001",
        ]);
        expect(collectWideChars(f_TextRows("\u2764\uFE0F"))).toEqual(["\u2764", "\u{1F600}"]);
    });
});
