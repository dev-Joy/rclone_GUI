/**
 * 원본·대상 파일 내용 비교 모달 (INT-009 FR-1·FR-2·FR-8~FR-12·FR-14, INT-010, INT-20261228-124122).
 * 파일 행 더블클릭·파일 줄 메뉴에서 열리고, renderer는 `{ jobId, path }`만 main에 보낸다.
 * 받은 두 쪽 내용을 줄 단위로 비교해 너비가 같은 좌우 패널로 보여 주고, 다른 글자만 빨간 글자로 강조한다.
 * 패널 머리글에는 쪽별 전체 경로와 비교 시점의 수정 시각을, 맨 아래 상태 표시줄에는 차이 수·선택 줄·
 * 줄 수·인코딩을 보인다. 전체 경로는 화면에만 쓰고 로그에 남기지 않는다.
 * 스크롤 요소는 하나이고 좌우가 함께 움직인다. 가로로는 판을 고정(sticky)한 채 글자만 옮겨 줄 번호가 남는다.
 * 한쪽만 있거나 바이너리·크기 초과·읽기 실패면 그 쪽 이유만 보여 주고, 줄바꿈·BOM만 다르거나
 * 차이가 상한을 넘으면 diff 대신 안내 문구를 보인다.
 * diff일 때는 툴바(이전·다음 차이)·위치 막대·줄 선택·하단 위아래 비교를 더하고, 줄을 누르거나
 * ↑/↓·Alt+↑/↓로 차이 사이를 옮겨 다닌다. 읽기 전용이며 닫기만 있다.
 * 닫힌 뒤 도착한 응답은 요청 번호로 버린다. 행은 가상 목록(useVirtualRows)으로 그린다.
 * 표시 분기 판정은 `@/lib/file-diff-view`의 순수 함수가 맡는다.
 *
 * @author dev-Joy 2026-11-18
 */

// ========== External imports ==========
import {
    memo,
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type MouseEvent,
} from "react";

// ========== Internal imports ==========
import ZBCButton from "@/components/ZBCButton";
import ZBCIcon from "@/components/ZBCIcon";
import ZBCModal from "@/components/ZBCModal";
import { clsApiError, errorText, getApi, unwrap } from "@/lib/api";
import {
    collectWideChars,
    createCharDiffCache,
    findNextHunk,
    findPrevHunk,
    hunkIndexOf,
    listHunks,
    maxTextWidth,
    resolveDiffView,
    toMarkerRatios,
    type itfCharDiff,
    type itfDiffCell,
    type itfDiffHeader,
    type itfDiffHeaderSide,
    type itfDiffHunk,
    type itfDiffRow,
    type itfDiffView,
} from "@/lib/file-diff-view";
import { useVirtualRows } from "@/lib/use-virtual-rows";
import type { itfRowWindow } from "@/lib/virtual-rows";
import type { itfCharSpan } from "@/shared/text-diff";
import type { itfFileDiffTarget } from "@/shared/types/file-diff";
import styles from "./FileDiffModal.module.css";

// ========== Props & Types ==========
export interface itfFileDiffModalProps {
    jobId: string;
    /** null이면 닫힌 상태다 */
    target: itfFileDiffTarget | null;
    /** 여는 시점에 만든 패널 머리글. 비교 항목을 찾지 못했으면 null */
    header: itfDiffHeader | null;
    onClose: () => void;
}

type typRequestState =
    | { kind: "loading" }
    /** 받은 데이터를 화면 모델로 바꿔 둔다(같은 diff를 두 번 계산하지 않는다) */
    | { kind: "ready"; view: itfDiffView }
    | { kind: "error"; message: string };

// ========== 내부 상수 ==========
/** CSS `.row` 높이와 맞춘다 */
const ROW_HEIGHT = 22;
const OVERSCAN = 10;
/** 두 패널 사이 간격(px). CSS와 맞춘다 */
const SIDE_GAP = 8;
/** 줄 번호 칸 너비(px). CSS와 맞춘다 */
const LINE_NO_WIDTH = 48;
/** 글자 칸 좌우 여백 합(px). CSS와 맞춘다 */
const CELL_PAD = 16;
/** 가로로 넘치는 폭 상한(px). Chromium 배치 한계보다 작게 자른다 */
const MAX_EXTRA_WIDTH = 30_000_000;
/** 좁은 글자 폭은 소수점 오차를 줄이려고 여러 글자를 재어 나눈다 */
const NARROW_SAMPLE_COUNT = 100;

const LOADING_TEXT = "불러오는 중…";
const STALE_TEXT = "비교 결과가 바뀌었음 — 다시 비교한 뒤 열어 주세요.";
const EMPTY_ROWS: readonly itfDiffRow[] = [];
const EMPTY_HUNKS: readonly itfDiffHunk[] = [];
const SELECT_HINT = "줄을 선택하면 원본·대상을 위아래로 비교합니다";
const NO_LINE_TEXT = "(줄 없음)";
const NO_FILE_TEXT = "파일 없음";
/** 문자 diff가 없는 쪽(선택 없음·한쪽 빈 줄·두 줄이 같음)에는 강조 없이 원문을 쓴다 */
const NO_SPANS: readonly itfCharSpan[] | null = null;
/** diff가 아닌 분기(한쪽 미리보기·상한 초과)의 행은 고를 수 없다 */
const NOOP_ROW_CLICK = (): void => {};

/** hunk 목록에서 그 행이 속한 묶음의 1부터 세는 번호. 묶음 사이면 null */
function f_HunkNumber(hunks: readonly itfDiffHunk[], row: number | null): number | null {
    const index = hunkIndexOf(hunks, row);
    return index === null ? null : index + 1;
}

/** 선택 행을 보이게 스크롤한다. 행을 화면 위 1/3 지점에 둔다 */
function f_RowScrollTop(el: HTMLDivElement, row: number): number {
    const max = Math.max(0, el.scrollHeight - el.clientHeight);
    const top = row * ROW_HEIGHT - el.clientHeight / 3;
    return Math.min(Math.max(top, 0), max);
}

/** 패널 너비를 넘는 글자 폭(px). 모든 줄이 들어가거나 아직 재지 못했으면 0 */
function f_ExtraWidth(textWidth: number, viewportWidth: number): number {
    if (viewportWidth <= 0) return 0;
    const over = textWidth + LINE_NO_WIDTH + CELL_PAD - (viewportWidth - SIDE_GAP) / 2;
    return over > 0 ? Math.min(Math.ceil(over) + 1, MAX_EXTRA_WIDTH) : 0;
}

/** 줄 영역의 실제 글꼴로 글자 폭을 재어 가장 긴 줄의 표시 폭을 구한다. 재는 요소는 바로 지운다 */
function f_MeasureTextWidth(host: HTMLElement, rows: readonly itfDiffRow[]): number {
    const box = document.createElement("div");
    box.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
    const f_Add = (text: string): HTMLSpanElement => {
        const span = document.createElement("span");
        span.style.display = "inline-block";
        span.textContent = text;
        box.append(span);
        return span;
    };
    const narrowSpan = f_Add("0".repeat(NARROW_SAMPLE_COUNT));
    const wideSpans = collectWideChars(rows).map((char) => ({ char, span: f_Add(char) }));
    host.append(box);
    const narrow = narrowSpan.getBoundingClientRect().width / NARROW_SAMPLE_COUNT;
    const widths = new Map<string, number>();
    for (const { char, span } of wideSpans) widths.set(char, span.getBoundingClientRect().width);
    box.remove();
    return maxTextWidth(rows, { narrow, widthOf: (char) => widths.get(char) ?? narrow });
}

/** 본문 한 줄. 다른 글자 구간만 표시하고, 공백뿐인 구간은 밑줄용 표시를 더한다(mark는 하단 비교만 쓴다) */
function f_BodyText(text: string, spans: readonly itfCharSpan[] | null) {
    if (spans === null) return text;
    return spans.map((span, i) =>
        span.same ? (
            <span key={i}>{span.text}</span>
        ) : (
            <span key={i} data-diff="true" data-ws={/^\s+$/.test(span.text) ? "true" : undefined}>
                {span.text}
            </span>
        ),
    );
}

/** 한 행의 한쪽 패널 칸(줄 번호 + 글자) */
function f_SideCell(
    side: "left" | "right",
    cell: itfDiffCell | null,
    spans: readonly itfCharSpan[] | null,
) {
    return (
        <div className={styles.side}>
            <span className={styles.lineNo}>{cell?.lineNo ?? ""}</span>
            <span className={styles.cell} data-side={side} data-tone={cell?.tone ?? "empty"}>
                <span className={styles.cellText}>{f_BodyText(cell?.text ?? "", spans)}</span>
            </span>
        </div>
    );
}

/** 좌우 한 행. 가로 스크롤 값은 상위 요소의 CSS 변수로만 받아, 스크롤해도 다시 그리지 않는다 */
const DiffRow = memo(function DiffRow(iProps: {
    row: itfDiffRow;
    index: number;
    selected: boolean;
    charDiffOf: (row: number) => itfCharDiff | null;
    onRowClick: (row: number) => void;
}) {
    const { row, index, selected, charDiffOf, onRowClick } = iProps;
    const charDiff = charDiffOf(index);

    return (
        // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- 줄 선택은 문서 수준 ↑/↓로도 할 수 있다
        <div
            className={styles.row}
            data-selected={selected ? "true" : undefined}
            onClick={() => onRowClick(index)}
        >
            {f_SideCell("left", row.left, charDiff?.left ?? NO_SPANS)}
            {f_SideCell("right", row.right, charDiff?.right ?? NO_SPANS)}
        </div>
    );
});

/**
 * 좌우 패널 가상 목록(표시 전용). 스크롤 위치·보이는 범위는 상위 FileDiffBody가 가진다.
 * 선택 행은 테두리로 구분하고 누르면 그 행을 고른다.
 */
function DiffRows(iProps: {
    rows: readonly itfDiffRow[];
    win: itfRowWindow;
    /** 가상 목록 훅이 요소를 상태로 잡도록 붙이는 callback ref */
    attachRef: (node: HTMLDivElement | null) => void;
    /** 패널을 넘는 글자 폭(px). 이만큼 가로로 스크롤된다 */
    extra: number;
    scrollLeft: number;
    selectedRow: number | null;
    charDiffOf: (row: number) => itfCharDiff | null;
    onRowClick: (row: number) => void;
}) {
    const { rows, win, attachRef, extra, scrollLeft, selectedRow, charDiffOf, onRowClick } = iProps;
    const visible = rows.slice(win.start, win.end);
    const canvasStyle = {
        "--extra": `${extra}px`,
        "--scroll-x": `${scrollLeft}px`,
    } as CSSProperties;

    return (
        <div
            ref={attachRef}
            className={styles.rows}
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- 스크롤 가능한 영역은 포커스할 수 있어야 한다
            tabIndex={0}
            aria-label="줄 비교"
        >
            <div className={styles.canvas} style={canvasStyle}>
                <div className={styles.sheet}>
                    {win.padTop > 0 && <div style={{ height: win.padTop }} aria-hidden="true" />}
                    {visible.map((row, k) => {
                        const index = win.start + k;
                        return (
                            <DiffRow
                                key={index}
                                row={row}
                                index={index}
                                selected={selectedRow === index}
                                charDiffOf={charDiffOf}
                                onRowClick={onRowClick}
                            />
                        );
                    })}
                    {win.padBottom > 0 && (
                        <div style={{ height: win.padBottom }} aria-hidden="true" />
                    )}
                </div>
            </div>
        </div>
    );
}

/** 패널 머리글 한쪽. 파일이 없는 쪽은 경로·시각 대신 "파일 없음"을 보인다 */
function f_HeaderCell(side: "left" | "right", label: string, value: itfDiffHeaderSide | null) {
    return (
        <div className={styles.header} data-header={side}>
            <span className={styles.columnTitle}>{label}</span>
            {value === null ? (
                <span className={styles.headerTime}>{NO_FILE_TEXT}</span>
            ) : (
                <>
                    <span className={styles.headerPath} title={value.path}>
                        {value.path}
                    </span>
                    <span className={styles.headerTime}>{value.modTimeText}</span>
                </>
            )}
        </div>
    );
}

/** 좌우 패널 머리글. 줄이 있으면 세로 스크롤바를 뺀 너비(width)에 맞춰 패널과 나란히 둔다 */
function DiffHeaders(iProps: { header: itfDiffHeader; width: number | undefined }) {
    const { header, width } = iProps;
    return (
        <div className={styles.headers} style={{ width }}>
            {f_HeaderCell("left", "원본", header.left)}
            {f_HeaderCell("right", "대상", header.right)}
        </div>
    );
}

/** 하단 한 줄. 다른 글자 구간만 mark로 감싼다. spans가 null이면 강조 없이 원문이다 */
function f_LineText(text: string, spans: readonly itfCharSpan[] | null) {
    if (spans === null) return text;
    return spans.map((span, i) =>
        span.same ? (
            <span key={i}>{span.text}</span>
        ) : (
            <mark className={styles.charDiff} key={i}>
                {span.text}
            </mark>
        ),
    );
}

/**
 * 모달이 열릴 때마다 새로 마운트되어 요청·표시 상태를 처음부터 가진다.
 * 요청 번호로 늦게 도착한 이전 응답과 닫힌 뒤 응답을 버린다(FR-14).
 */
function FileDiffBody(iProps: {
    jobId: string;
    target: itfFileDiffTarget;
    header: itfDiffHeader | null;
}) {
    const { jobId, target, header } = iProps;

    // ========== hook & state 변수 선언 ==========
    const [state, setState] = useState<typRequestState>({ kind: "loading" });
    const [selectedRow, setSelectedRow] = useState<number | null>(null);
    /** 가장 긴 줄의 표시 폭(px). 내용을 받은 뒤 한 번 잰다 */
    const [textWidth, setTextWidth] = useState(0);
    const reqSeq = useRef(0);
    /** 첫 묶음 선택을 화면이 그려진 뒤 스크롤할 행. 모달을 열 때 한 번만 쓴다 */
    const pendingScroll = useRef<number | null>(null);

    // ========== Effect (부수 효과) ==========
    useEffect(() => {
        const seq = reqSeq.current + 1;
        reqSeq.current = seq;
        void (async () => {
            try {
                const data = await unwrap(getApi().compare.fileDiff(jobId, target.path));
                if (reqSeq.current !== seq) return;
                // 첫 차이 묶음을 미리 골라 두고, 화면이 그려진 뒤 그 행으로 스크롤한다(FR-6)
                const nextView = resolveDiffView(data);
                const firstHunk =
                    nextView.mode === "diff" ? listHunks(nextView.rows)[0] : undefined;
                pendingScroll.current = firstHunk === undefined ? null : firstHunk.start;
                setSelectedRow(pendingScroll.current);
                setState({ kind: "ready", view: nextView });
            } catch (error) {
                if (reqSeq.current !== seq) return;
                const message =
                    error instanceof clsApiError && error.payload.code === "PLAN_STALE"
                        ? STALE_TEXT
                        : errorText(error);
                setState({ kind: "error", message });
            }
        })();
        return () => {
            // 닫히거나 다른 파일로 바뀌면 이후 도착하는 응답을 버린다
            if (reqSeq.current === seq) reqSeq.current = seq + 1;
        };
    }, [jobId, target]);

    // ========== 내부 변수 (_V) ==========
    const view = state.kind === "ready" ? state.view : null;
    const isDiff = view !== null && view.mode === "diff";
    const rows = view === null ? EMPTY_ROWS : view.rows;
    const hunks = useMemo(() => (isDiff ? listHunks(rows) : EMPTY_HUNKS), [isDiff, rows]);
    const markers = useMemo(() => toMarkerRatios(hunks, rows.length), [hunks, rows.length]);
    // 스크롤마다 다시 그려지므로 표시 요소는 한 번만 만든다
    const markerHunks = useMemo(
        () =>
            markers.map((marker, i) => (
                <span
                    className={styles.markerHunk}
                    key={`hunk-${i}`}
                    data-marker="hunk"
                    style={{
                        top: `${marker.top * 100}%`,
                        height: `${Math.max(marker.height * 100, 0.5)}%`,
                    }}
                />
            )),
        [markers],
    );
    const {
        ref: scrollRef,
        attachRef,
        win,
        scrollTop,
        viewportHeight,
        scrollLeft,
        viewportWidth,
    } = useVirtualRows<HTMLDivElement>(rows.length, ROW_HEIGHT, OVERSCAN, target.path);
    const currentHunk = isDiff ? f_HunkNumber(hunks, selectedRow) : null;
    const prevHunk = isDiff ? findPrevHunk(hunks, selectedRow) : null;
    const nextHunk = isDiff ? findNextHunk(hunks, selectedRow) : null;
    const selected = selectedRow === null ? undefined : rows[selectedRow];
    const charDiffOf = useMemo(() => createCharDiffCache(rows), [rows]);
    const charDiff = selectedRow === null ? null : charDiffOf(selectedRow);
    const extra = f_ExtraWidth(textWidth, viewportWidth);
    const headerWidth = rows.length > 0 && viewportWidth > 0 ? viewportWidth : undefined;
    const totalHeight = rows.length * ROW_HEIGHT;
    const viewTop = totalHeight > 0 ? Math.min(scrollTop / totalHeight, 1) : 0;
    const viewHeight = totalHeight > 0 ? Math.min(viewportHeight / totalHeight, 1 - viewTop) : 0;
    const hunkStatus =
        hunks.length === 0 ? "차이 0곳" : `차이 ${hunks.length}곳 중 ${currentHunk ?? "-"}`;
    const selectedStatus = `선택 줄: 원본 ${selected?.left?.lineNo ?? "-"} · 대상 ${selected?.right?.lineNo ?? "-"}`;

    // ========== 이벤트 핸들러 및 내부 함수 ==========
    const f_ScrollToRow = useCallback(
        (row: number) => {
            const el = scrollRef.current;
            if (!el) return;
            el.scrollTop = f_RowScrollTop(el, row);
        },
        [scrollRef],
    );

    const f_SelectRow = useCallback(
        (row: number, scroll: boolean) => {
            setSelectedRow(row);
            if (scroll) f_ScrollToRow(row);
        },
        [f_ScrollToRow],
    );

    /** 차이 이동. 다음은 선택 뒤 첫 묶음, 이전은 앞 마지막 묶음이며 끝에서는 움직이지 않는다 */
    const f_GoHunk = useCallback(
        (direction: 1 | -1) => {
            const index =
                direction > 0 ? findNextHunk(hunks, selectedRow) : findPrevHunk(hunks, selectedRow);
            if (index === null) return;
            f_SelectRow(hunks[index]!.start, true);
        },
        [hunks, selectedRow, f_SelectRow],
    );

    /** 위치 막대를 누른 비율 위치의 행을 고른다 */
    const h_MarkerClick = (event: MouseEvent<HTMLButtonElement>) => {
        const rect = event.currentTarget.getBoundingClientRect();
        if (rect.height <= 0 || rows.length === 0) return;
        const ratio = (event.clientY - rect.top) / rect.height;
        const row = Math.min(Math.max(Math.floor(ratio * rows.length), 0), rows.length - 1);
        f_SelectRow(row, true);
    };

    const h_RowClick = useCallback((row: number) => f_SelectRow(row, false), [f_SelectRow]);

    // 가로 스크롤 범위는 보이는 행이 아니라 전체 행으로 정한다. 응답마다 한 번만 잰다
    useLayoutEffect(() => {
        const el = scrollRef.current;
        if (el === null || rows.length === 0) return;
        setTextWidth(f_MeasureTextWidth(el, rows));
    }, [rows, scrollRef]);

    // 선택이 잡힌 뒤(모달을 열 때) 그 행이 보이도록 스크롤한다
    useEffect(() => {
        if (state.kind !== "ready") return;
        const row = pendingScroll.current;
        if (row === null) return;
        pendingScroll.current = null;
        f_ScrollToRow(row);
    }, [state, f_ScrollToRow]);

    // 키보드: Alt+↑/↓는 차이 이동, ↑/↓는 한 줄 이동. 입력 요소·조합 중에는 건드리지 않는다
    useEffect(() => {
        if (!isDiff) return;
        const f_OnKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || event.isComposing) return;
            const el = event.target as HTMLElement | null;
            const tag = el?.tagName ?? "";
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
            if (el?.isContentEditable === true) return;
            if (rows.length === 0) return;
            const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
            if (step === 0) return;
            event.preventDefault();
            if (event.altKey) {
                f_GoHunk(step);
                return;
            }
            const base = selectedRow ?? (step > 0 ? -1 : rows.length);
            f_SelectRow(Math.min(Math.max(base + step, 0), rows.length - 1), true);
        };
        document.addEventListener("keydown", f_OnKeyDown);
        return () => document.removeEventListener("keydown", f_OnKeyDown);
    }, [isDiff, rows.length, selectedRow, f_GoHunk, f_SelectRow]);

    return (
        <div className={styles.FileDiffModal} data-mode={view?.mode}>
            {state.kind === "loading" && <p className={styles.loading}>{LOADING_TEXT}</p>}
            {state.kind === "error" && (
                <p className={styles.error} role="alert">
                    {state.message}
                </p>
            )}
            {view !== null && isDiff && (
                <>
                    <div className={styles.toolbar}>
                        <ZBCButton
                            small
                            aria-label="이전 차이"
                            title="이전 차이 (Alt+↑)"
                            disabled={prevHunk === null}
                            onClick={() => f_GoHunk(-1)}
                        >
                            <ZBCIcon name="arrowUp" />
                        </ZBCButton>
                        <ZBCButton
                            small
                            aria-label="다음 차이"
                            title="다음 차이 (Alt+↓)"
                            disabled={nextHunk === null}
                            onClick={() => f_GoHunk(1)}
                        >
                            <ZBCIcon name="arrowDown" />
                        </ZBCButton>
                    </div>
                    {header !== null && <DiffHeaders header={header} width={headerWidth} />}
                    <div className={styles.body}>
                        <button
                            type="button"
                            className={styles.marker}
                            aria-label="차이 위치 막대"
                            onClick={h_MarkerClick}
                        >
                            {markerHunks}
                            <span
                                className={styles.markerView}
                                style={{
                                    top: `${viewTop * 100}%`,
                                    height: `${Math.max(viewHeight * 100, 0.5)}%`,
                                }}
                            />
                        </button>
                        <DiffRows
                            rows={rows}
                            win={win}
                            attachRef={attachRef}
                            extra={extra}
                            scrollLeft={scrollLeft}
                            selectedRow={selectedRow}
                            charDiffOf={charDiffOf}
                            onRowClick={h_RowClick}
                        />
                    </div>
                    <section className={styles.footer} aria-label="선택한 줄 비교">
                        {selected === undefined ? (
                            <p className={styles.footerEmpty}>{SELECT_HINT}</p>
                        ) : (
                            <>
                                <div className={styles.footerLine}>
                                    <span className={styles.footerLineNo}>
                                        {selected.left?.lineNo ?? ""}
                                    </span>
                                    <span className={styles.footerText}>
                                        {selected.left === null
                                            ? NO_LINE_TEXT
                                            : f_LineText(
                                                  selected.left.text,
                                                  charDiff === null ? NO_SPANS : charDiff.left,
                                              )}
                                    </span>
                                </div>
                                <div className={styles.footerLine}>
                                    <span className={styles.footerLineNo}>
                                        {selected.right?.lineNo ?? ""}
                                    </span>
                                    <span className={styles.footerText}>
                                        {selected.right === null
                                            ? NO_LINE_TEXT
                                            : f_LineText(
                                                  selected.right.text,
                                                  charDiff === null ? NO_SPANS : charDiff.right,
                                              )}
                                    </span>
                                </div>
                            </>
                        )}
                    </section>
                    <div className={styles.status}>
                        <span>{hunkStatus}</span>
                        <span>{selectedStatus}</span>
                        <span>{view.counts}</span>
                        <span>{view.encodingText}</span>
                    </div>
                </>
            )}
            {view !== null && !isDiff && (
                <>
                    {view.headline !== "" && <p className={styles.headline}>{view.headline}</p>}
                    {header !== null && <DiffHeaders header={header} width={headerWidth} />}
                    <div className={styles.panels}>
                        {(view.leftNotice !== "" || view.rightNotice !== "") && (
                            <div className={styles.notices} style={{ width: headerWidth }}>
                                <p className={styles.notice}>{view.leftNotice}</p>
                                <p className={styles.notice}>{view.rightNotice}</p>
                            </div>
                        )}
                        {view.rows.length > 0 && (
                            <DiffRows
                                rows={view.rows}
                                win={win}
                                attachRef={attachRef}
                                extra={extra}
                                scrollLeft={scrollLeft}
                                selectedRow={null}
                                charDiffOf={charDiffOf}
                                onRowClick={NOOP_ROW_CLICK}
                            />
                        )}
                    </div>
                    {view.encodingText !== "" && (
                        <div className={styles.status}>
                            <span>{view.encodingText}</span>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

export default function FileDiffModal(props: itfFileDiffModalProps) {
    const { jobId, target, header, onClose } = props;
    const title = target ? `원본·대상 내용 비교: ${target.path}` : "원본·대상 내용 비교";

    return (
        <ZBCModal open={target !== null} title={title} onClose={onClose} size="full">
            {target !== null && (
                <FileDiffBody
                    key={`${jobId}:${target.path}`}
                    jobId={jobId}
                    target={target}
                    header={header}
                />
            )}
        </ZBCModal>
    );
}
