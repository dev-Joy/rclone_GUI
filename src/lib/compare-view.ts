/**
 * 비교 화면의 순수 로직: 상태 라벨·색, 사유 문구, 칩 필터·검색·정렬(인덱스 배열), 칩 개수·색,
 * 결과가 낡았는지, 비교 버튼 가능 여부. DOM·window 의존 없음 (단위 테스트는 node 환경).
 *
 * @author dev-Joy 2026-10-28
 */

// ========== Internal imports ==========
import { checkRunPaths } from "@/shared/path-utils";
import type { typRunMode } from "@/shared/schemas/common";
import type { typJob } from "@/shared/schemas/job";
import type {
    itfCompareActive,
    itfCompareResult,
    itfCompareSummary,
    itfDiffEntry,
    typCompareStatus,
    typModifiedReason,
} from "@/shared/types/compare";

/** ZBCBadge의 tone과 같은 값 (컴포넌트 파일을 node 환경에 끌어오지 않으려고 따로 둔다) */
export type typCompareTone = "neutral" | "accent" | "success" | "warning" | "danger";

/** 상태 칩. 파일 목록 위 칩 5개의 키이자 itfDiffEntry.status 값과 같다 */
export type typCompareChip = "onlySource" | "modified" | "onlyDest" | "typeConflict" | "equal";

/** 칩 종류(data-tone). 칩 아이콘 색은 statusTone을 쓴다 */
export type typCompareChipTone = "add" | "change" | "delete" | "danger" | "same";

export type typCompareSortKey = "path" | "status" | "srcSize" | "srcTime" | "dstSize" | "dstTime";
export type typSortDir = "asc" | "desc";

/** 목록 모양. flat은 지금까지의 평면 표, tree는 폴더로 접고 펴는 표다 */
export type typCompareLayout = "tree" | "flat";

export interface itfCompareViewState {
    /** 상태 칩. 켠 상태의 행만 목록에 보인다(같음은 기본 꺼짐) */
    chips: Record<typCompareChip, boolean>;
    query: string;
    sortKey: typCompareSortKey;
    sortDir: typSortDir;
    /** 보기 모양. 기존 사용자에게 익숙한 평면이 기본이고 트리는 토글로 켠다 */
    layout: typCompareLayout;
}

export const DEFAULT_COMPARE_VIEW: itfCompareViewState = {
    chips: {
        onlySource: true,
        modified: true,
        onlyDest: true,
        typeConflict: true,
        equal: false,
    },
    query: "",
    sortKey: "path",
    sortDir: "asc",
    layout: "flat",
};

/** 상태 정렬 순서: 충돌 → 복사 → 덮어씀 → 대상만 → 동일 */
const STATUS_RANK: Record<typCompareStatus, number> = {
    typeConflict: 0,
    onlySource: 1,
    modified: 2,
    onlyDest: 3,
    equal: 4,
};

const REASON_TEXT: Record<typModifiedReason, string> = {
    size: "크기",
    mtime: "수정시간",
    hash: "해시",
    mtimeUnknown: "수정시간 모름",
    type: "파일↔폴더",
};

/** 상태 라벨. onlyDest: copy "대상만(유지)", sync "대상만(삭제 예정)" */
export function statusLabel(status: typCompareStatus, mode: typRunMode): string {
    switch (status) {
        case "onlySource":
            return "원본만(복사)";
        case "modified":
            return "변경(덮어씀)";
        case "onlyDest":
            return mode === "sync" ? "대상만(삭제 예정)" : "대상만(유지)";
        case "equal":
            return "동일";
        case "typeConflict":
            return "형식 충돌";
    }
}

export function statusTone(status: typCompareStatus, mode: typRunMode): typCompareTone {
    switch (status) {
        case "onlySource":
            return "success";
        case "modified":
            return "warning";
        case "onlyDest":
            return mode === "sync" ? "danger" : "neutral";
        case "equal":
            return "neutral";
        case "typeConflict":
            return "danger";
    }
}

/** 상태를 나타내는 아이콘 이름(ZBCIcon). copy의 onlyDest는 그대로 남으므로 삭제가 아니라 같음 모양이다 */
export function statusIcon(
    status: typCompareStatus,
    mode: typRunMode,
): "add" | "change" | "delete" | "same" | "error" {
    switch (status) {
        case "onlySource":
            return "add";
        case "modified":
            return "change";
        case "onlyDest":
            return mode === "sync" ? "delete" : "same";
        case "equal":
            return "same";
        case "typeConflict":
            return "error";
    }
}

/** 변경 사유 문구. 예: ["size", "mtime"] → "크기, 수정시간" */
export function reasonText(reasons: readonly typModifiedReason[]): string {
    return reasons.map((r) => REASON_TEXT[r]).join(", ");
}

function f_Key(text: string): string {
    return text.normalize("NFC").toLowerCase();
}

/** 정렬 값. null은 방향과 상관없이 뒤로 보낸다 */
function f_SortValue(e: itfDiffEntry, key: typCompareSortKey): number | null {
    switch (key) {
        case "path":
            return 0;
        case "status":
            return STATUS_RANK[e.status];
        case "srcSize":
            return e.source?.size ?? null;
        case "srcTime":
            return e.source?.modTimeMs ?? null;
        case "dstSize":
            return e.dest?.size ?? null;
        case "dstTime":
            return e.dest?.modTimeMs ?? null;
    }
}

/**
 * 칩 필터·검색(부분 일치, 대소문자 무시·NFC)·정렬 결과를 entries 인덱스 배열로 돌려준다(객체 복사 없음).
 * entries는 경로 키 오름차순이므로 보조 키(경로 오름차순)는 인덱스 순서로 대신한다.
 */
export function selectRowIndexes(
    entries: readonly itfDiffEntry[],
    v: Omit<itfCompareViewState, "layout">,
): number[] {
    const q = f_Key(v.query.trim());
    const rows: number[] = [];
    for (let i = 0; i < entries.length; i += 1) {
        const e = entries[i]!;
        if (!v.chips[e.status]) continue;
        if (
            q &&
            !f_Key(e.path).includes(q) &&
            !(e.dest && e.dest.path !== e.path && f_Key(e.dest.path).includes(q))
        )
            continue;
        rows.push(i);
    }
    const sign = v.sortDir === "asc" ? 1 : -1;
    if (v.sortKey === "path") return sign === 1 ? rows : rows.toReversed();
    const values = new Map<number, number | null>();
    for (const i of rows) values.set(i, f_SortValue(entries[i]!, v.sortKey));
    return rows.toSorted((a, b) => {
        const va = values.get(a) ?? null;
        const vb = values.get(b) ?? null;
        if (va === null || vb === null) {
            if (va === vb) return a - b;
            return va === null ? 1 : -1;
        }
        return va === vb ? a - b : (va - vb) * sign;
    });
}

export interface itfCompareChipCount {
    key: typCompareChip;
    label: string;
    count: number;
    tone: typCompareChipTone;
}

/**
 * 칩 5개와 개수. 라벨은 rcloud와 같다: 추가·변경·삭제(sync)·대상만(copy)·오류·같음.
 * tone은 칩 종류이고, 아이콘 색은 statusTone을 쓴다. 끈 칩의 아이콘은 화면에서 흐린 색으로 그린다.
 */
export function compareChips(s: itfCompareSummary, mode: typRunMode): itfCompareChipCount[] {
    return [
        { key: "onlySource", label: "추가", count: s.createFiles, tone: "add" },
        { key: "modified", label: "변경", count: s.updateFiles, tone: "change" },
        {
            key: "onlyDest",
            label: mode === "sync" ? "삭제" : "대상만",
            count: s.deleteFiles,
            tone: "delete",
        },
        { key: "typeConflict", label: "오류", count: s.conflictFiles, tone: "danger" },
        { key: "equal", label: "같음", count: s.sameFiles, tone: "same" },
    ];
}

/** 비교 완료 시각(createdAt)부터 nowMs까지 지난 밀리초. createdAt을 해석할 수 없으면 null */
function f_CompareAgeMs(result: Pick<itfCompareResult, "createdAt">, nowMs: number): number | null {
    const at = Date.parse(result.createdAt);
    return Number.isFinite(at) ? nowMs - at : null;
}

/**
 * 비교 결과가 작업 설정 변경이 아닌 '유효 시간(compareMaxAgeMinutes) 초과'만으로 만료됐는지 판별한다.
 * 작업 rev가 바뀌었거나 비교 결과·작업이 없으면 false.
 */
export function isCompareAgeExpired(
    result: Pick<itfCompareResult, "jobRev" | "createdAt"> | null,
    job: Pick<typJob, "rev"> | null,
    maxAgeMinutes: number,
    nowMs: number,
): boolean {
    if (!result || !job || job.rev !== result.jobRev) return false;
    const age = f_CompareAgeMs(result, nowMs);
    return age !== null && age > maxAgeMinutes * 60_000;
}

/**
 * 화면 배너용. 작업 rev가 바뀌었으면 "작업 설정이 바뀌었습니다. 다시 비교하세요.",
 * 비교 완료 후 유효 시간이 넘었으면 "비교 완료 후 N분이 지났습니다(유효 시간 M분). 실행 전 다시 비교하세요.",
 * 아니면 null.
 */
export function compareStaleReason(
    result: itfCompareResult,
    job: Pick<typJob, "rev">,
    maxAgeMinutes: number,
    nowMs: number,
): string | null {
    if (job.rev !== result.jobRev) return "작업 설정이 바뀌었습니다. 다시 비교하세요.";
    const age = f_CompareAgeMs(result, nowMs);
    if (age !== null && age > maxAgeMinutes * 60_000) {
        return `비교 완료 후 ${Math.floor(age / 60_000)}분이 지났습니다(유효 시간 ${maxAgeMinutes}분). 실행 전 다시 비교하세요.`;
    }
    return null;
}

/**
 * 전체 범위·sync의 폴더 변화 한 줄. 예: "빈 폴더 3개 생성, 폴더 2개 삭제",
 * copy: "빈 폴더 3개 생성, 대상에만 있는 폴더 2개(유지)". 둘 다 0이면 null.
 * 대상이 빈 폴더를 만들 수 없으면(false) 생성 문구는 빼고 emptyDirsUnsupportedText가 따로 보여 준다
 */
export function dirSummaryText(
    s: itfCompareSummary,
    mode: typRunMode,
    destCanHaveEmptyDirs: boolean | null = null,
): string | null {
    const parts: string[] = [];
    if (s.createDirs > 0 && destCanHaveEmptyDirs !== false) {
        parts.push(`빈 폴더 ${s.createDirs}개 생성`);
    }
    if (s.deleteDirs > 0) {
        parts.push(
            mode === "sync"
                ? `폴더 ${s.deleteDirs}개 삭제`
                : `대상에만 있는 폴더 ${s.deleteDirs}개(유지)`,
        );
    }
    return parts.length > 0 ? parts.join(", ") : null;
}

/** 빈 폴더를 만들 수 없는 대상의 폴더 생성 안내(INT-003 FR-31). false이고 createDirs > 0일 때만, 아니면 null */
export function emptyDirsUnsupportedText(
    s: Pick<itfCompareSummary, "createDirs">,
    destCanHaveEmptyDirs: boolean | null,
): string | null {
    if (destCanHaveEmptyDirs !== false || s.createDirs === 0) return null;
    return `이 저장소는 빈 폴더를 만들 수 없음(${s.createDirs}개) — 실행해도 원본의 빈 폴더는 대상에 생기지 않고, 비교할 때마다 다시 보입니다. 자동 실행은 이 차이만으로는 실행하지 않습니다.`;
}

export interface itfCanStartCompareInput {
    job: typJob | null;
    dirty: boolean;
    running: itfCompareActive | null;
    caseInsensitive: boolean;
}

/** 비교 버튼 가능 여부와 이유. 저장 안 됨 → 미저장 변경 → 경로 오류(드라이브 상대 포함) → 진행 중 */
export function canStartCompare(
    input: itfCanStartCompareInput,
): { ok: true } | { ok: false; reason: string } {
    const { job } = input;
    if (!job) return { ok: false, reason: "먼저 작업을 저장하세요." };
    if (input.dirty) {
        return {
            ok: false,
            reason: "저장하지 않은 변경이 있습니다. 저장한 뒤 비교할 수 있습니다.",
        };
    }
    const first = checkRunPaths(job.source, job.destination, input.caseInsensitive).errors[0];
    if (first) return { ok: false, reason: first.message };
    if (input.running) {
        return {
            ok: false,
            reason:
                input.running.jobId === job.id
                    ? "비교 중입니다."
                    : "다른 작업을 비교하는 중입니다.",
        };
    }
    return { ok: true };
}
