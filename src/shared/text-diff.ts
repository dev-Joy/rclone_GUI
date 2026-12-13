/**
 * 줄 단위 텍스트 diff (INT-009 FR-7·FR-12). 외부 의존성 없이 Myers(LCS)로 같음·삭제·추가 연산을 만든다.
 * - 계산은 화면(renderer)에서 한다. 2MB·D ≤ 2000 입력이 1초 안에 끝나도록 공통 앞뒤 줄을 잘라내고,
 *   줄 문자열은 정수로 바꿔(인터닝) 비교한다.
 * - Myers 편집 거리 D가 상한(TEXT_DIFF_MAX_EDITS)을 넘으면 null을 돌려주고 화면은 원문만 보인다.
 * - 좌우 2열 표시용 행은 toSideBySide가 만든다. delete/insert 묶음은 순서대로 짝지어 changed로 접는다.
 * - 문자 단위 diff(diffChars)는 선택한 한 줄의 다른 글자 구간을 강조할 때 쓴다(INT-010).
 * Node·DOM 의존 없음.
 *
 * @author dev-Joy 2026-11-17
 */

/** 줄 단위 diff 상한(Myers 편집 거리). 넘으면 계산을 멈춘다(FR-12, D-05) */
export const TEXT_DIFF_MAX_EDITS = 2000;

export type typDiffOp = {
    op: "equal" | "delete" | "insert";
    /** a(원본) 줄 인덱스. insert면 null */
    aIndex: number | null;
    /** b(대상) 줄 인덱스. delete면 null */
    bIndex: number | null;
};

export interface itfSideBySideRow {
    kind: "equal" | "changed" | "delete" | "insert";
    /** 왼쪽(원본) 줄 인덱스. 없으면 null */
    left: number | null;
    /** 오른쪽(대상) 줄 인덱스. 없으면 null */
    right: number | null;
}

/** 문자 단위 diff 상한(양쪽 가운데 글자 수 합). 넘으면 가운데 전체를 다른 구간으로 처리한다(INT-010 FR-10) */
export const CHAR_DIFF_MAX_CHARS = 2000;

/** 문자 diff 한 구간. same이면 양쪽이 같은 글자, 아니면 다른 글자다 */
export interface itfCharSpan {
    text: string;
    same: boolean;
}

/**
 * 텍스트를 줄로 나눈다. `\r\n`·`\n`·`\r` 을 모두 줄바꿈으로 보고,
 * 끝에 붙은 빈 줄 하나는 버린다("a\n" → ["a"]). 빈 문자열은 줄 0개다.
 */
export function splitLines(text: string): string[] {
    if (text === "") return [];
    const lines = text.split(/\r\n|\n|\r/);
    if (lines.at(-1) === "") lines.pop();
    return lines;
}

/** Myers 역추적. snapshots[d]는 d번째 라운드 시작 시점(d-1 거리까지의 상태), 인덱스 기준 offset은 d */
function f_Backtrack(snapshots: Int32Array[], n: number, m: number): typDiffOp[] {
    const ops: typDiffOp[] = [];
    let x = n;
    let y = m;
    for (let d = snapshots.length - 1; d > 0; d--) {
        const v = snapshots[d]!;
        const k = x - y;
        let prevK: number;
        if (k === -d || (k !== d && v[d + k - 1]! < v[d + k + 1]!)) {
            prevK = k + 1;
        } else {
            prevK = k - 1;
        }
        const prevX = v[d + prevK]!;
        const prevY = prevX - prevK;
        while (x > prevX && y > prevY) {
            x--;
            y--;
            ops.push({ op: "equal", aIndex: x, bIndex: y });
        }
        if (x === prevX) {
            y--;
            ops.push({ op: "insert", aIndex: null, bIndex: y });
        } else {
            x--;
            ops.push({ op: "delete", aIndex: x, bIndex: null });
        }
        x = prevX;
        y = prevY;
    }
    // 남은 앞부분은 두 쪽이 같은 줄이다(d = 0 구간)
    while (x > 0 && y > 0) {
        x--;
        y--;
        ops.push({ op: "equal", aIndex: x, bIndex: y });
    }
    ops.reverse();
    return ops;
}

/**
 * 정수로 바꾼 두 줄 목록의 최단 편집 스크립트. D가 maxEdits를 넘으면 null.
 * O((N+M)·D) 시간, 추적 기록은 O(D²) 정수다(D ≤ 2000에서 16MB 이내).
 */
function f_Myers(a: Int32Array, b: Int32Array, maxEdits: number): typDiffOp[] | null {
    const n = a.length;
    const m = b.length;
    const limit = Math.min(maxEdits, n + m);
    const snapshots: Int32Array[] = [];
    let prev = new Int32Array(3);
    let offset = 1;
    for (let d = 0; d <= limit; d++) {
        snapshots.push(prev);
        const row = new Int32Array(2 * d + 3);
        const base = d + 1;
        for (let k = -d; k <= d; k += 2) {
            const right = prev[offset + k + 1]!;
            let x: number;
            if (k === -d || (k !== d && prev[offset + k - 1]! < right)) {
                x = right;
            } else {
                x = prev[offset + k - 1]! + 1;
            }
            let y = x - k;
            while (x < n && y < m && a[x] === b[y]) {
                x++;
                y++;
            }
            row[base + k] = x;
            if (x >= n && y >= m) return f_Backtrack(snapshots, n, m);
        }
        prev = row;
        offset = base;
    }
    return null;
}

/**
 * 두 줄 목록의 줄 단위 diff. 같음·삭제·추가 연산을 앞에서부터 순서대로 돌려준다.
 * 공통 앞뒤 줄은 먼저 잘라내고 가운데만 계산하며, 편집 거리 D가 maxEdits를 넘으면 null(FR-12).
 * 한쪽만 남는 경우(추가만·삭제만)도 D가 상한을 넘으면 null이다.
 */
export function diffLines(
    a: readonly string[],
    b: readonly string[],
    maxEdits: number = TEXT_DIFF_MAX_EDITS,
): typDiffOp[] | null {
    const n = a.length;
    const m = b.length;
    const ops: typDiffOp[] = [];

    let prefix = 0;
    while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
    let suffix = 0;
    while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) {
        suffix++;
    }
    for (let i = 0; i < prefix; i++) ops.push({ op: "equal", aIndex: i, bIndex: i });

    const an = n - prefix - suffix;
    const bn = m - prefix - suffix;
    if (an === 0) {
        if (bn > maxEdits) return null;
        for (let j = 0; j < bn; j++) ops.push({ op: "insert", aIndex: null, bIndex: prefix + j });
    } else if (bn === 0) {
        if (an > maxEdits) return null;
        for (let i = 0; i < an; i++) ops.push({ op: "delete", aIndex: prefix + i, bIndex: null });
    } else {
        // 같은 줄을 같은 정수로 바꿔 문자열 비교 비용을 없앤다(인터닝)
        const ids = new Map<string, number>();
        const ai = new Int32Array(an);
        for (let i = 0; i < an; i++) {
            const line = a[prefix + i]!;
            let id = ids.get(line);
            if (id === undefined) {
                id = ids.size;
                ids.set(line, id);
            }
            ai[i] = id;
        }
        const bi = new Int32Array(bn);
        for (let j = 0; j < bn; j++) {
            const line = b[prefix + j]!;
            let id = ids.get(line);
            if (id === undefined) {
                id = ids.size;
                ids.set(line, id);
            }
            bi[j] = id;
        }
        const middle = f_Myers(ai, bi, maxEdits);
        if (middle === null) return null;
        for (const op of middle) {
            ops.push({
                op: op.op,
                aIndex: op.aIndex === null ? null : prefix + op.aIndex,
                bIndex: op.bIndex === null ? null : prefix + op.bIndex,
            });
        }
    }

    for (let i = 0; i < suffix; i++) {
        ops.push({ op: "equal", aIndex: n - suffix + i, bIndex: m - suffix + i });
    }
    return ops;
}

/**
 * 연산 목록을 좌우 2열 행으로 접는다(FR-7).
 * 이어진 삭제·추가 묶음은 앞에서부터 하나씩 짝지어 changed로 만들고, 남는 줄은 delete(왼쪽만)·
 * insert(오른쪽만)로 둔다. equal은 그대로 둔다.
 */
export function toSideBySide(ops: readonly typDiffOp[]): itfSideBySideRow[] {
    const rows: itfSideBySideRow[] = [];
    let deleted: number[] = [];
    let inserted: number[] = [];

    function f_Flush(): void {
        const pairs = Math.min(deleted.length, inserted.length);
        for (let i = 0; i < pairs; i++) {
            rows.push({ kind: "changed", left: deleted[i]!, right: inserted[i]! });
        }
        for (let i = pairs; i < deleted.length; i++) {
            rows.push({ kind: "delete", left: deleted[i]!, right: null });
        }
        for (let i = pairs; i < inserted.length; i++) {
            rows.push({ kind: "insert", left: null, right: inserted[i]! });
        }
        deleted = [];
        inserted = [];
    }

    for (const op of ops) {
        if (op.op === "equal") {
            if (deleted.length > 0 || inserted.length > 0) f_Flush();
            rows.push({ kind: "equal", left: op.aIndex, right: op.bIndex });
            continue;
        }
        if (op.op === "delete") {
            if (op.aIndex !== null) deleted.push(op.aIndex);
            continue;
        }
        if (op.bIndex !== null) inserted.push(op.bIndex);
    }
    if (deleted.length > 0 || inserted.length > 0) f_Flush();
    return rows;
}

// ========== 문자 단위 diff (INT-010) ==========

/** 서로게이트 쌍의 앞 반쪽(high surrogate) */
function f_IsHigh(code: number): boolean {
    return code >= 0xd800 && code <= 0xdbff;
}

/** 서로게이트 쌍의 뒤 반쪽(low surrogate) */
function f_IsLow(code: number): boolean {
    return code >= 0xdc00 && code <= 0xdfff;
}

/** 구간 하나를 붙인다. 같은 same 값이 이어지면 마지막 구간에 합친다 */
function f_AppendSpan(spans: itfCharSpan[], text: string, same: boolean): void {
    if (text === "") return;
    const last = spans.at(-1);
    if (last !== undefined && last.same === same) last.text += text;
    else spans.push({ text, same });
}

/**
 * 서로게이트 쌍을 가르는 구간 경계를 고친다. 두 반쪽을 다른 구간에 넣으면 화면에 깨진 글자가
 * 나오므로, 쌍 전체가 다른(diff) 구간에 남도록 반쪽 하나를 옮긴다. 같은 문자가 다시 이어지면 합친다.
 */
function f_JoinPairs(spans: itfCharSpan[]): void {
    for (let i = 0; i < spans.length - 1; i++) {
        const cur = spans[i]!;
        const next = spans[i + 1]!;
        const curLast = cur.text.charCodeAt(cur.text.length - 1);
        const nextFirst = next.text.charCodeAt(0);
        if (!f_IsHigh(curLast) || !f_IsLow(nextFirst)) continue;
        if (cur.same && !next.same) {
            next.text = cur.text.slice(-1) + next.text;
            cur.text = cur.text.slice(0, -1);
        } else if (!cur.same && next.same) {
            cur.text += next.text.slice(0, 1);
            next.text = next.text.slice(1);
        }
        if (cur.text === "") {
            spans.splice(i, 1);
            i--;
            continue;
        }
        if (next.text === "") {
            spans.splice(i + 1, 1);
            i--;
            continue;
        }
        // 합쳐진 반쪽이 앞 구간과 같은 종류가 되었으면 다시 합친다
        const prev = spans[i - 1];
        if (prev !== undefined && prev.same === cur.same) {
            prev.text += cur.text;
            spans.splice(i, 1);
            i--;
        }
    }
}

/** 가운데 두 문자열의 문자 LCS. 같은 글자 구간과 다른 글자 구간을 양쪽에 나눠 담는다 */
function f_LcsSpans(a: string, b: string): { left: itfCharSpan[]; right: itfCharSpan[] } {
    const n = a.length;
    const m = b.length;
    const width = m + 1;
    const dp = new Int32Array((n + 1) * width);
    for (let i = 1; i <= n; i++) {
        const row = i * width;
        const prevRow = row - width;
        for (let j = 1; j <= m; j++) {
            dp[row + j] =
                a[i - 1] === b[j - 1]
                    ? dp[prevRow + j - 1]! + 1
                    : Math.max(dp[prevRow + j]!, dp[row + j - 1]!);
        }
    }

    const leftChars: Array<{ text: string; same: boolean }> = [];
    const rightChars: Array<{ text: string; same: boolean }> = [];
    let i = n;
    let j = m;
    while (i > 0 && j > 0) {
        if (a[i - 1] === b[j - 1]) {
            leftChars.push({ text: a[i - 1]!, same: true });
            rightChars.push({ text: b[j - 1]!, same: true });
            i--;
            j--;
        } else if (dp[(i - 1) * width + j]! >= dp[i * width + j - 1]!) {
            leftChars.push({ text: a[i - 1]!, same: false });
            i--;
        } else {
            rightChars.push({ text: b[j - 1]!, same: false });
            j--;
        }
    }
    while (i > 0) leftChars.push({ text: a[--i]!, same: false });
    while (j > 0) rightChars.push({ text: b[--j]!, same: false });
    leftChars.reverse();
    rightChars.reverse();

    const left: itfCharSpan[] = [];
    const right: itfCharSpan[] = [];
    for (const c of leftChars) f_AppendSpan(left, c.text, c.same);
    for (const c of rightChars) f_AppendSpan(right, c.text, c.same);
    return { left, right };
}

/**
 * 두 문자열의 문자 단위 diff(INT-010 FR-10). 공통 앞·뒤를 잘라낸 다음 가운데를 문자 LCS로 비교하고,
 * 결과를 같은 구간·다른 구간 목록으로 돌려준다. 두 목록을 이어 붙이면 각각 원래 문자열이 된다.
 * 가운데 길이 합이 maxChars를 넘으면 가운데 전체를 다른 구간 하나로 처리한다(상한 초과).
 * 서로게이트 쌍은 가르지 않는다.
 */
export function diffChars(
    a: string,
    b: string,
    maxChars: number = CHAR_DIFF_MAX_CHARS,
): { left: itfCharSpan[]; right: itfCharSpan[] } {
    const na = a.length;
    const nb = b.length;

    let prefix = 0;
    while (prefix < na && prefix < nb && a[prefix] === b[prefix]) prefix++;
    // 쌍의 앞 반쪽에서 끊겼으면 한 칸 물려 쌍을 가운데로 넘긴다
    if (prefix > 0 && prefix < na && prefix < nb && f_IsHigh(a.charCodeAt(prefix - 1))) prefix--;

    let suffix = 0;
    while (
        suffix < na - prefix &&
        suffix < nb - prefix &&
        a[na - 1 - suffix] === b[nb - 1 - suffix]
    ) {
        suffix++;
    }
    // 쌍의 뒤 반쪽에서 끊겼으면 한 칸 물린다
    if (suffix > 0 && f_IsLow(a.charCodeAt(na - suffix))) suffix--;
    else if (suffix > 0 && f_IsLow(b.charCodeAt(nb - suffix))) suffix--;

    const headA = a.slice(0, prefix);
    const headB = b.slice(0, prefix);
    const midA = a.slice(prefix, na - suffix);
    const midB = b.slice(prefix, nb - suffix);
    const tailA = suffix > 0 ? a.slice(na - suffix) : "";
    const tailB = suffix > 0 ? b.slice(nb - suffix) : "";

    const left: itfCharSpan[] = [];
    const right: itfCharSpan[] = [];
    f_AppendSpan(left, headA, true);
    f_AppendSpan(right, headB, true);

    if (midA.length + midB.length > maxChars) {
        f_AppendSpan(left, midA, false);
        f_AppendSpan(right, midB, false);
    } else if (midA !== "" || midB !== "") {
        const middle = f_LcsSpans(midA, midB);
        for (const span of middle.left) f_AppendSpan(left, span.text, span.same);
        for (const span of middle.right) f_AppendSpan(right, span.text, span.same);
    }

    f_AppendSpan(left, tailA, true);
    f_AppendSpan(right, tailB, true);
    f_JoinPairs(left);
    f_JoinPairs(right);
    return { left, right };
}
