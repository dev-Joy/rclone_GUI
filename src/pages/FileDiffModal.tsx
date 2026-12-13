/**
 * 원본·대상 파일 내용 비교 모달 (INT-009 FR-1·FR-2·FR-8~FR-12·FR-14, INT-010).
 * 파일 행 더블클릭·파일 줄 메뉴에서 열리고, renderer는 `{ jobId, path }`만 main에 보낸다.
 * 받은 두 쪽 내용을 줄 단위로 비교해 좌우 2열로 보여 주며, 추가·삭제·변경 색과 줄 번호를 붙인다.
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
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";

// ========== Internal imports ==========
import ZBCButton from "@/components/ZBCButton";
import ZBCModal from "@/components/ZBCModal";
import { clsApiError, errorText, getApi, unwrap } from "@/lib/api";
import {
    findNextHunk,
    findPrevHunk,
    hunkIndexOf,
    listHunks,
    resolveDiffView,
    toMarkerRatios,
    type itfDiffHunk,
    type itfDiffRow,
    type itfDiffView,
} from "@/lib/file-diff-view";
import { useVirtualRows } from "@/lib/use-virtual-rows";
import type { itfRowWindow } from "@/lib/virtual-rows";
import type { itfCharSpan } from "@/shared/text-diff";
import { diffChars } from "@/shared/text-diff";
import type { itfFileDiffTarget } from "@/shared/types/file-diff";
import styles from "./FileDiffModal.module.css";

// ========== Props & Types ==========
export interface itfFileDiffModalProps {
    jobId: string;
    /** null이면 닫힌 상태다 */
    target: itfFileDiffTarget | null;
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

const LOADING_TEXT = "불러오는 중…";
const STALE_TEXT = "비교 결과가 바뀌었음 — 다시 비교한 뒤 열어 주세요.";
const EMPTY_ROWS: readonly itfDiffRow[] = [];
const EMPTY_HUNKS: readonly itfDiffHunk[] = [];
const SELECT_HINT = "줄을 선택하면 원본·대상을 위아래로 비교합니다";
const NO_LINE_TEXT = "(줄 없음)";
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

/**
 * 좌우 2열 가상 목록(표시 전용). 스크롤 위치·보이는 범위는 상위 FileDiffBody가 가진다.
 * 선택 행은 테두리로 구분하고 누르면 그 행을 고른다.
 */
function DiffRows(iProps: {
    rows: readonly itfDiffRow[];
    win: itfRowWindow;
    /** 가상 목록 훅이 요소를 상태로 잡도록 붙이는 callback ref */
    attachRef: (node: HTMLDivElement | null) => void;
    selectedRow: number | null;
    onRowClick: (row: number) => void;
}) {
    const { rows, win, attachRef, selectedRow, onRowClick } = iProps;
    const visible = rows.slice(win.start, win.end);

    return (
        <div
            ref={attachRef}
            className={styles.rows}
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- 스크롤 가능한 영역은 포커스할 수 있어야 한다
            tabIndex={0}
            aria-label="줄 비교"
        >
            {win.padTop > 0 && <div style={{ height: win.padTop }} aria-hidden="true" />}
            {visible.map((row, k) => {
                const index = win.start + k;
                return (
                    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- 줄 선택은 문서 수준 ↑/↓로도 할 수 있다
                    <div
                        className={styles.row}
                        key={index}
                        data-selected={selectedRow === index ? "true" : undefined}
                        onClick={() => onRowClick(index)}
                    >
                        <span className={styles.lineNo}>{row.left?.lineNo ?? ""}</span>
                        <span className={styles.cell} data-tone={row.left?.tone ?? "empty"}>
                            {row.left?.text ?? ""}
                        </span>
                        <span className={styles.lineNo}>{row.right?.lineNo ?? ""}</span>
                        <span className={styles.cell} data-tone={row.right?.tone ?? "empty"}>
                            {row.right?.text ?? ""}
                        </span>
                    </div>
                );
            })}
            {win.padBottom > 0 && <div style={{ height: win.padBottom }} aria-hidden="true" />}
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
function FileDiffBody(iProps: { jobId: string; target: itfFileDiffTarget }) {
    const { jobId, target } = iProps;

    // ========== hook & state 변수 선언 ==========
    const [state, setState] = useState<typRequestState>({ kind: "loading" });
    const [selectedRow, setSelectedRow] = useState<number | null>(null);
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
    const hasSummary =
        view !== null && (view.headline !== "" || view.counts !== "" || view.encodingNote !== "");
    const isDiff = view !== null && view.mode === "diff";
    const rows = view === null ? EMPTY_ROWS : view.rows;
    const hunks = useMemo(() => (isDiff ? listHunks(rows) : EMPTY_HUNKS), [isDiff, rows]);
    const markers = useMemo(() => toMarkerRatios(hunks, rows.length), [hunks, rows.length]);
    const {
        ref: scrollRef,
        attachRef,
        win,
        scrollTop,
        viewportHeight,
    } = useVirtualRows<HTMLDivElement>(rows.length, ROW_HEIGHT, OVERSCAN, target.path);
    const currentHunk = isDiff ? f_HunkNumber(hunks, selectedRow) : null;
    const prevHunk = isDiff ? findPrevHunk(hunks, selectedRow) : null;
    const nextHunk = isDiff ? findNextHunk(hunks, selectedRow) : null;
    const selected = selectedRow === null ? undefined : rows[selectedRow];
    const charDiff = useMemo(() => {
        const row = selectedRow === null ? undefined : rows[selectedRow];
        if (row?.left == null || row.right == null) return null;
        if (row.left.text === row.right.text) return null;
        return diffChars(row.left.text, row.right.text);
    }, [rows, selectedRow]);
    const totalHeight = rows.length * ROW_HEIGHT;
    const viewTop = totalHeight > 0 ? Math.min(scrollTop / totalHeight, 1) : 0;
    const viewHeight = totalHeight > 0 ? Math.min(viewportHeight / totalHeight, 1 - viewTop) : 0;
    const hunkStatus =
        hunks.length === 0 ? "차이 0곳" : `차이 ${hunks.length}곳 중 ${currentHunk ?? "-"}`;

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
                            ↑
                        </ZBCButton>
                        <ZBCButton
                            small
                            aria-label="다음 차이"
                            title="다음 차이 (Alt+↓)"
                            disabled={nextHunk === null}
                            onClick={() => f_GoHunk(1)}
                        >
                            ↓
                        </ZBCButton>
                        <span className={styles.toolbarStatus}>{hunkStatus}</span>
                    </div>
                    <div className={styles.headers}>
                        <span className={styles.columnTitle}>원본</span>
                        <span className={styles.headerPath}>{target.path}</span>
                        <span className={styles.columnTitle}>대상</span>
                        <span className={styles.headerPath}>{target.path}</span>
                    </div>
                    <div className={styles.body}>
                        <button
                            type="button"
                            className={styles.marker}
                            aria-label="차이 위치 막대"
                            onClick={h_MarkerClick}
                        >
                            {markers.map((marker, i) => (
                                <span
                                    className={styles.markerHunk}
                                    key={`hunk-${i}`}
                                    data-marker="hunk"
                                    style={{
                                        top: `${marker.top * 100}%`,
                                        height: `${Math.max(marker.height * 100, 0.5)}%`,
                                    }}
                                />
                            ))}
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
                            selectedRow={selectedRow}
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
                    {(view.counts !== "" || view.encodingNote !== "") && (
                        <p className={styles.meta}>
                            {view.counts}
                            {view.counts !== "" && view.encodingNote !== "" && " · "}
                            {view.encodingNote}
                        </p>
                    )}
                </>
            )}
            {view !== null && !isDiff && (
                <>
                    {hasSummary && (
                        <div className={styles.summary}>
                            {view.headline !== "" && (
                                <p className={styles.headline}>{view.headline}</p>
                            )}
                            {(view.counts !== "" || view.encodingNote !== "") && (
                                <p className={styles.meta}>
                                    {view.counts}
                                    {view.counts !== "" && view.encodingNote !== "" && " · "}
                                    {view.encodingNote}
                                </p>
                            )}
                        </div>
                    )}
                    <div className={styles.headers}>
                        <span className={styles.gutter} aria-hidden="true" />
                        <span className={styles.columnTitle}>원본</span>
                        <span className={styles.gutter} aria-hidden="true" />
                        <span className={styles.columnTitle}>대상</span>
                    </div>
                    {(view.leftNotice !== "" || view.rightNotice !== "") && (
                        <div className={styles.notices}>
                            <span className={styles.gutter} aria-hidden="true" />
                            <p className={styles.notice}>{view.leftNotice}</p>
                            <span className={styles.gutter} aria-hidden="true" />
                            <p className={styles.notice}>{view.rightNotice}</p>
                        </div>
                    )}
                    {view.rows.length > 0 && (
                        <DiffRows
                            rows={view.rows}
                            win={win}
                            attachRef={attachRef}
                            selectedRow={null}
                            onRowClick={NOOP_ROW_CLICK}
                        />
                    )}
                </>
            )}
        </div>
    );
}

export default function FileDiffModal(props: itfFileDiffModalProps) {
    const { jobId, target, onClose } = props;
    const title = target ? `원본·대상 내용 비교: ${target.path}` : "원본·대상 내용 비교";

    return (
        <ZBCModal open={target !== null} title={title} onClose={onClose} size="full">
            {target !== null && (
                <FileDiffBody key={`${jobId}:${target.path}`} jobId={jobId} target={target} />
            )}
        </ZBCModal>
    );
}
