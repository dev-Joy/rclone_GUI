// ========== External imports ==========
import { describe, expect, it } from "vitest";

// ========== Internal imports ==========
import {
    findNextHunk,
    findPrevHunk,
    hunkIndexOf,
    listHunks,
    resolveDiffView,
    toMarkerRatios,
    type itfDiffRow,
    type typDiffTone,
} from "@/lib/file-diff-view";
import type { typRunMode } from "@/shared/schemas/common";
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
        expect(view.encodingNote).toBe("");
    });

    it("텍스트가 같고 인코딩만 다르면 인코딩 안내다", () => {
        const view = resolveDiffView(
            f_Data(f_Text({ encoding: "utf-8" }), f_Text({ encoding: "euc-kr" })),
        );

        expect(view.headline).toBe(ENCODING_TEXT);
        expect(view.headline).not.toBe(SAME_TEXT);
        // EUC-KR 안내는 그대로 붙는다(문구와 따로 표시된다)
        expect(view.encodingNote).toBe("인코딩: EUC-KR로 읽음");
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
        expect(view.encodingNote).toBe("인코딩: EUC-KR로 읽음");
    });

    it("텍스트가 같고 BOM·인코딩도 같으면 수정 시각만 다르다고 보여 준다", () => {
        const view = resolveDiffView(f_Data(f_Text(), f_Text()));

        expect(view.headline).toBe(SAME_TEXT);
        expect(view.encodingNote).toBe("");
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
