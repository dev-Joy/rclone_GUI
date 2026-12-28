/**
 * 파일 내용 비교 모달의 표시 판정 순수 로직 (INT-009 FR-8·FR-10·FR-11·FR-12).
 * 응답 데이터를 분기 문구·안내·좌우 행으로 바꾼다. 텍스트가 같아도 BOM·인코딩이 다르면
 * "수정 시각만 다름"이 아니라 BOM·인코딩·줄바꿈 원인별 안내를 보여 주고, 읽기 실패는 서비스 문구를 그대로 쓴다.
 * 쪽별 머리글(전체 경로·수정 시각), 행별 글자 비교 캐시, 전체 행의 최대 표시 폭도 여기서 만든다(INT-20261228-124122).
 * DOM·window 의존 없음 (단위 테스트는 node 환경).
 *
 * @author dev-Joy 2026-11-18
 */

// ========== Internal imports ==========
import { MODE_VERB } from "@/lib/run-view";
import { formatBytes, formatModTime } from "@/shared/format";
import { joinRootRelative, parsePath } from "@/shared/path-utils";
import type { typRunMode } from "@/shared/schemas/common";
import {
    diffChars,
    diffLines,
    splitLines,
    toSideBySide,
    type itfCharSpan,
    type itfSideBySideRow,
} from "@/shared/text-diff";
import type { itfDiffEntry, itfDiffSide } from "@/shared/types/compare";
import type { itfFileDiffData, typFileSideState } from "@/shared/types/file-diff";

// ========== Props & Types ==========
export type typDiffTone = "equal" | "changed" | "delete" | "insert";

export interface itfDiffCell {
    lineNo: number;
    text: string;
    tone: typDiffTone;
}

/** 좌우 한 줄. 한쪽에 줄이 없으면 null(빈칸)이다 */
export interface itfDiffRow {
    left: itfDiffCell | null;
    right: itfDiffCell | null;
}

export interface itfDiffView {
    /** 화면 분기. diff면 툴바·위치 막대·하단 비교를 그리고 나머지는 INT-009 표시를 그대로 쓴다 */
    mode: typDiffViewMode;
    /** 분기 안내 문구(같은 내용·BOM/인코딩 차이·줄바꿈만 다름·상한 초과). 없으면 빈 문자열 */
    headline: string;
    /** "n줄 추가, m줄 삭제, k줄 변경". diff를 계산했을 때만 채운다 */
    counts: string;
    /** "인코딩: 원본 UTF-8 · 대상 EUC-KR". 텍스트로 읽은 쪽만 적고, 없으면 빈 문자열 */
    encodingText: string;
    leftNotice: string;
    rightNotice: string;
    rows: readonly itfDiffRow[];
}

/** 비교 화면 분기(INT-010 FR-12). diff만 차이 이동·위치 막대를 쓴다 */
export type typDiffViewMode = "diff" | "same" | "oneSide" | "tooMany";

/** 이어진 다른 줄 묶음(hunk). 행 인덱스이고 end를 포함한다 */
export interface itfDiffHunk {
    start: number;
    end: number;
}

/** 위치 막대에 그릴 표시 하나(0~1 비율) */
export interface itfMarkerRatio {
    top: number;
    height: number;
}

/** 패널 머리글 한쪽: 전체 경로와 비교 시점의 수정 시각 */
export interface itfDiffHeaderSide {
    path: string;
    modTimeText: string;
}

/** 패널 머리글. null이면 그 쪽에 파일이 없다 */
export interface itfDiffHeader {
    left: itfDiffHeaderSide | null;
    right: itfDiffHeaderSide | null;
}

/** 한 행의 글자 비교 결과(본문 강조와 하단 비교가 함께 쓴다) */
export interface itfCharDiff {
    left: readonly itfCharSpan[];
    right: readonly itfCharSpan[];
}

/** 화면 글꼴로 잰 글자 폭(px) */
export interface itfCharMetrics {
    /** 0x20~0x7E 한 글자 */
    narrow: number;
    /** 그 밖의 코드포인트(제어 문자 포함) */
    widthOf: (char: string) => number;
}

// ========== 내부 상수 ==========
const SAME_TEXT = "내용은 같습니다. 수정 시각만 다립니다.";
const LINE_ENDING_PART = "줄바꿈 방식(CRLF/LF)";
const BOM_PART = "BOM";
const ENCODING_PART = "인코딩";
const TOO_MANY_TEXT = "차이가 너무 많아 줄 단위 비교를 생략함 — 양쪽 내용을 그대로 보여 줌";
const BINARY_TEXT = "바이너리 파일이라 내용 비교를 보여 줄 수 없음";
const TAB_CODE = 0x09;
const TAB_COLUMNS = 8;
/** 앞 글자를 이모지 모양으로 바꾸는 문자. 폭은 이모지 한 글자로 센다 */
const EMOJI_SELECTOR = "\u{FE0F}";
const EMOJI_SAMPLE = "\u{1F600}";
/** 가로 폭 상한(px). Chromium 배치 한계보다 작게 자른다 */
const MAX_TEXT_WIDTH = 30_000_000;

// ========== 내부 함수 (_F) ==========
/** 줄 목록을 좌우 셀로 바꾼다. 짝짓지 않고 각자 1부터 줄 번호를 붙인다 */
function f_CellsFromLines(lines: readonly string[]): itfDiffCell[] {
    const cells: itfDiffCell[] = [];
    for (let i = 0; i < lines.length; i++) {
        cells.push({ lineNo: i + 1, text: lines[i] ?? "", tone: "equal" });
    }
    return cells;
}

/** 두 줄 목록을 같은 인덱스끼리 놓아 좌우 행으로 만든다(짝 없이 원문을 보여 줄 때) */
function f_PairRows(left: readonly itfDiffCell[], right: readonly itfDiffCell[]): itfDiffRow[] {
    const count = left.length > right.length ? left.length : right.length;
    const rows: itfDiffRow[] = [];
    for (let i = 0; i < count; i++) rows.push({ left: left[i] ?? null, right: right[i] ?? null });
    return rows;
}

/** 한쪽 상태가 내용을 보여 줄 수 없을 때 그 쪽 열에 둘 이유 문구 */
function f_SideNotice(side: typFileSideState, absentText: string): string {
    switch (side.kind) {
        case "text":
            return "";
        case "absent":
            return absentText;
        case "binary":
            return BINARY_TEXT;
        case "tooLarge":
            return side.truncated
                ? `상한(${formatBytes(side.limit)})을 넘어 잘려서 비교하지 않음`
                : `크기 ${formatBytes(side.size)}가 상한 ${formatBytes(side.limit)}를 넘음`;
        case "error":
            // 서비스가 "원본/대상 파일을 읽지 못함: …" 형태로 이미 만든 문구를 그대로 쓴다
            return side.message;
    }
}

/** "내용은 같고 …만 다릅니다." 문구를 원인 조각으로 조합한다(FR-11). 조각이 없으면 수정 시각만 다름 */
function f_DifferenceText(parts: readonly string[]): string {
    return parts.length === 0 ? SAME_TEXT : `내용은 같고 ${parts.join("·")}만 다릅니다.`;
}

/** BOM·인코딩 차이를 원인 조각으로 만든다(FR-11) */
function f_ArtifactParts(bomDiffers: boolean, encodingDiffers: boolean): string[] {
    const parts: string[] = [];
    if (bomDiffers) parts.push(BOM_PART);
    if (encodingDiffers) parts.push(ENCODING_PART);
    return parts;
}

/** 대상에 없는 원본 쪽 문구. copy는 대상을 지우지 않는다(FR-9) */
function f_AbsentLeftText(mode: typRunMode): string {
    return mode === "sync"
        ? "원본에 없음 — 동기화(sync)하면 대상에서 삭제됨"
        : "원본에 없음 — copy는 대상에서 지우지 않음";
}

/** 원본에만 있는 파일의 대상 쪽 문구 */
function f_AbsentRightText(mode: typRunMode): string {
    return `대상에 없음 — ${MODE_VERB[mode]}하면 새로 복사됨`;
}

/** 좌우 행에서 추가·삭제·변경 수를 센다(FR-8) */
function f_Counts(rows: readonly itfSideBySideRow[]): string {
    let insert = 0;
    let del = 0;
    let changed = 0;
    for (const row of rows) {
        if (row.kind === "insert") insert++;
        else if (row.kind === "delete") del++;
        else if (row.kind === "changed") changed++;
    }
    return `${insert}줄 추가, ${del}줄 삭제, ${changed}줄 변경`;
}

/** diff 연산 결과를 좌우 2열 행으로 바꾼다 */
function f_SideRows(
    side: readonly itfSideBySideRow[],
    a: readonly string[],
    b: readonly string[],
): itfDiffRow[] {
    const rows: itfDiffRow[] = [];
    for (const row of side) {
        rows.push({
            left:
                row.left === null
                    ? null
                    : {
                          lineNo: row.left + 1,
                          text: a[row.left] ?? "",
                          tone:
                              row.kind === "delete"
                                  ? "delete"
                                  : row.kind === "changed"
                                    ? "changed"
                                    : "equal",
                      },
            right:
                row.right === null
                    ? null
                    : {
                          lineNo: row.right + 1,
                          text: b[row.right] ?? "",
                          tone:
                              row.kind === "insert"
                                  ? "insert"
                                  : row.kind === "changed"
                                    ? "changed"
                                    : "equal",
                      },
        });
    }
    return rows;
}

/** 텍스트로 읽은 쪽의 인코딩 이름. BOM이 있으면 함께 적는다 */
function f_EncodingLabel(label: string, side: typFileSideState): string | null {
    if (side.kind !== "text") return null;
    const name = side.encoding === "euc-kr" ? "EUC-KR" : "UTF-8";
    return `${label} ${name}${side.bom ? "(BOM)" : ""}`;
}

/** 쪽별 인코딩 문구. 텍스트로 읽은 쪽이 없으면 빈 문자열 */
function f_EncodingText(source: typFileSideState, dest: typFileSideState): string {
    const parts = [f_EncodingLabel("원본", source), f_EncodingLabel("대상", dest)].filter(
        (part) => part !== null,
    );
    return parts.length === 0 ? "" : `인코딩: ${parts.join(" · ")}`;
}

/** 응답 데이터를 화면 표시 모델로 바꾼다(분기 문구·안내·행) */
export function resolveDiffView(data: itfFileDiffData): itfDiffView {
    const source = data.source;
    const dest = data.dest;
    const leftText = source.kind === "text" ? source.text : null;
    const rightText = dest.kind === "text" ? dest.text : null;
    const leftNotice = f_SideNotice(source, f_AbsentLeftText(data.mode));
    const rightNotice = f_SideNotice(dest, f_AbsentRightText(data.mode));
    const base = { encodingText: f_EncodingText(source, dest), leftNotice, rightNotice };

    if (source.kind === "text" && dest.kind === "text") {
        // ① BOM·인코딩 차이를 텍스트 동일 판정보다 먼저 본다(FR-11).
        //    텍스트가 같아도 이 둘이 다르면 "수정 시각만"이 아니다
        if (source.text === dest.text) {
            return {
                ...base,
                mode: "same",
                headline: f_DifferenceText(
                    f_ArtifactParts(source.bom !== dest.bom, source.encoding !== dest.encoding),
                ),
                counts: "",
                rows: [],
            };
        }
        // ② 텍스트가 다르면 줄 단위로 비교한다
        const a = splitLines(source.text);
        const b = splitLines(dest.text);
        const ops = diffLines(a, b);
        if (ops === null) {
            return {
                ...base,
                mode: "tooMany",
                headline: TOO_MANY_TEXT,
                counts: "",
                rows: f_PairRows(f_CellsFromLines(a), f_CellsFromLines(b)),
            };
        }
        let allEqual = true;
        for (const op of ops) {
            if (op.op !== "equal") {
                allEqual = false;
                break;
            }
        }
        // ③ 줄 목록이 같으면 줄바꿈 차이가 있고, BOM·인코딩 차이가 함께 있을 수 있다(FR-11)
        if (allEqual) {
            const parts = [
                LINE_ENDING_PART,
                ...f_ArtifactParts(source.bom !== dest.bom, source.encoding !== dest.encoding),
            ];
            return {
                ...base,
                mode: "same",
                headline: f_DifferenceText(parts),
                counts: "",
                rows: [],
            };
        }
        const side = toSideBySide(ops);
        return {
            ...base,
            mode: "diff",
            headline: "",
            counts: f_Counts(side),
            rows: f_SideRows(side, a, b),
        };
    }

    // 한쪽이 텍스트가 아니거나 없다: 있는 쪽 원문만 각자 줄 번호로 보여 주고 diff는 계산하지 않는다
    return {
        ...base,
        mode: "oneSide",
        headline: "",
        counts: "",
        rows: f_PairRows(
            leftText === null ? [] : f_CellsFromLines(splitLines(leftText)),
            rightText === null ? [] : f_CellsFromLines(splitLines(rightText)),
        ),
    };
}

// ========== 차이 묶음 · 위치 막대 (INT-010 FR-5·FR-6·FR-11) ==========

/** 그 행이 다른 줄인가. 한쪽이 빈칸(delete·insert)이어도 남은 쪽 tone으로 판정한다 */
function f_IsChangedRow(row: itfDiffRow): boolean {
    return (
        (row.left !== null && row.left.tone !== "equal") ||
        (row.right !== null && row.right.tone !== "equal")
    );
}

/** 이어진 다른 줄을 한 묶음(hunk)으로 센다. 같은 줄이 나오면 끊는다 */
export function listHunks(rows: readonly itfDiffRow[]): itfDiffHunk[] {
    const hunks: itfDiffHunk[] = [];
    let start: number | null = null;
    for (let i = 0; i < rows.length; i++) {
        if (f_IsChangedRow(rows[i]!)) {
            if (start === null) start = i;
            continue;
        }
        if (start !== null) {
            hunks.push({ start, end: i - 1 });
            start = null;
        }
    }
    if (start !== null) hunks.push({ start, end: rows.length - 1 });
    return hunks;
}

/** 그 행이 속한 hunk 번호. 선택이 없거나 hunk 사이(같은 줄)면 null */
export function hunkIndexOf(hunks: readonly itfDiffHunk[], row: number | null): number | null {
    if (row === null) return null;
    for (let i = 0; i < hunks.length; i++) {
        const hunk = hunks[i]!;
        if (row >= hunk.start && row <= hunk.end) return i;
    }
    return null;
}

/** 선택 행 뒤의 첫 hunk 번호. 선택이 없으면 첫 hunk, 뒤에 없으면 null(순환하지 않는다) */
export function findNextHunk(hunks: readonly itfDiffHunk[], fromRow: number | null): number | null {
    if (hunks.length === 0) return null;
    if (fromRow === null) return 0;
    for (let i = 0; i < hunks.length; i++) {
        if (hunks[i]!.start > fromRow) return i;
    }
    return null;
}

/** 선택 행 앞의 마지막 hunk 번호. 선택이 없거나 앞에 없으면 null(순환하지 않는다) */
export function findPrevHunk(hunks: readonly itfDiffHunk[], fromRow: number | null): number | null {
    if (fromRow === null) return null;
    for (let i = hunks.length - 1; i >= 0; i--) {
        if (hunks[i]!.end < fromRow) return i;
    }
    return null;
}

/** hunk 목록을 위치 막대 비율(0~1)로 바꾼다. 행 수가 0이면 빈 목록이다 */
export function toMarkerRatios(hunks: readonly itfDiffHunk[], totalRows: number): itfMarkerRatio[] {
    if (totalRows <= 0) return [];
    const ratios: itfMarkerRatio[] = [];
    for (const hunk of hunks) {
        const top = Math.min(Math.max(hunk.start / totalRows, 0), 1);
        const height = Math.min(Math.max((hunk.end - hunk.start + 1) / totalRows, 0), 1 - top);
        ratios.push({ top, height });
    }
    return ratios;
}

// ========== 패널 머리글 (INT-20261228-124122 FR-8·FR-9) ==========

/** 루트와 상대 경로를 합친 표시 경로. 루트를 모르거나 합칠 수 없으면 상대 경로 그대로다 */
function f_FullPath(root: string | null, rel: string): string {
    if (root === null) return rel;
    const parsed = parsePath(root);
    if (!parsed.ok) return rel;
    try {
        return joinRootRelative(parsed.path, rel);
    } catch {
        return rel;
    }
}

function f_HeaderSide(root: string | null, side: itfDiffSide | null): itfDiffHeaderSide | null {
    if (side === null) return null;
    return { path: f_FullPath(root, side.path), modTimeText: formatModTime(side.modTimeMs) };
}

/** 비교 항목을 패널 머리글 값으로 바꾼다. roots가 null이면 상대 경로로 표시한다 */
export function buildDiffHeader(
    roots: { source: string; destination: string } | null,
    entry: itfDiffEntry,
): itfDiffHeader {
    return {
        left: f_HeaderSide(roots === null ? null : roots.source, entry.source),
        right: f_HeaderSide(roots === null ? null : roots.destination, entry.dest),
    };
}

// ========== 글자 비교 캐시 (INT-20261228-124122 FR-3) ==========

/** 행 번호별 글자 비교. 물어본 행만 계산해 기억한다. changed가 아니거나 두 줄이 같으면 null */
export function createCharDiffCache(
    rows: readonly itfDiffRow[],
): (row: number) => itfCharDiff | null {
    const cache = new Map<number, itfCharDiff>();
    return (index) => {
        const cached = cache.get(index);
        if (cached !== undefined) return cached;
        const row = rows[index];
        if (row === undefined || row.left === null || row.right === null) return null;
        if (row.left.tone !== "changed" || row.left.text === row.right.text) return null;
        const diff = diffChars(row.left.text, row.right.text);
        cache.set(index, diff);
        return diff;
    };
}

// ========== 최대 표시 폭 (INT-20261228-124122 FR-6) ==========

/** 폭이 모두 같은 ASCII 글자(0x20~0x7E)인가 */
function f_IsNarrow(code: number): boolean {
    return code >= 0x20 && code <= 0x7e;
}

/** 폭을 재야 할 서로 다른 글자(0x20~0x7E·탭 제외). U+FE0F가 있으면 대표 이모지로 바꿔 넣는다 */
export function collectWideChars(rows: readonly itfDiffRow[]): string[] {
    const chars = new Set<string>();
    for (const row of rows) {
        for (const cell of [row.left, row.right]) {
            if (cell === null) continue;
            for (let i = 0; i < cell.text.length; i++) {
                const code = cell.text.codePointAt(i)!;
                if (f_IsNarrow(code) || code === TAB_CODE) continue;
                const char = String.fromCodePoint(code);
                chars.add(char === EMOJI_SELECTOR ? EMOJI_SAMPLE : char);
                // 서로게이트 쌍은 한 글자다
                if (char.length === 2) i++;
            }
        }
    }
    return [...chars];
}

/** 한 줄의 표시 폭. 탭은 다음 탭 위치까지이고, 남은 폭이 반 칸보다 좁으면 그다음 위치로 간다 */
function f_LineWidth(text: string, metrics: itfCharMetrics): number {
    const { narrow, widthOf } = metrics;
    const tab = narrow * TAB_COLUMNS;
    let x = 0;
    for (let i = 0; i < text.length; i++) {
        const code = text.codePointAt(i)!;
        if (f_IsNarrow(code)) {
            x += narrow;
            continue;
        }
        if (code === TAB_CODE) {
            let advance = tab - (x % tab);
            if (advance < narrow / 2) advance += tab;
            x += advance;
            continue;
        }
        const char = String.fromCodePoint(code);
        x += widthOf(char === EMOJI_SELECTOR ? EMOJI_SAMPLE : char);
        if (char.length === 2) i++;
    }
    return x;
}

/** 전체 행에서 가장 긴 줄의 표시 폭(px). 30,000,000px로 자른다 */
export function maxTextWidth(rows: readonly itfDiffRow[], metrics: itfCharMetrics): number {
    let max = 0;
    for (const row of rows) {
        if (row.left !== null) max = Math.max(max, f_LineWidth(row.left.text, metrics));
        if (row.right !== null) max = Math.max(max, f_LineWidth(row.right.text, metrics));
    }
    return Math.min(max, MAX_TEXT_WIDTH);
}
