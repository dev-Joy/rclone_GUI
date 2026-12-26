// ========== External imports ==========
import { describe, expect, it } from "vitest";

// ========== Internal imports ==========
import {
    activityStop,
    appendTail,
    canStartRun,
    deleteConfirmInfo,
    deleteDirSamples,
    deleteSamples,
    dryRunHeadline,
    etaText,
    progressPercent,
    realRunConfirmText,
    runStatusText,
    type itfCanStartRunInput,
} from "@/lib/run-view";
import { normalizeStats } from "@/main/parsers/log-parser";
import { createDefaultSettings } from "@/shared/defaults";
import type { typJob } from "@/shared/schemas/job";
import type { itfCompareResult, itfCompareSummary, itfDiffEntry } from "@/shared/types/compare";
import type { itfRunLogLine } from "@/shared/types/run";

const JOB_ID = "00000000-0000-4000-8000-000000000001";
const T0 = Date.parse("2026-10-28T00:00:00.000Z");

function f_Job(over: Partial<typJob> = {}): typJob {
    const { excludes, ...options } = createDefaultSettings().defaults;
    return {
        id: JOB_ID,
        name: "작업",
        notes: "",
        source: "C:\\tmp\\src",
        destination: "D:\\tmp\\dst",
        mode: "copy",
        scope: "files",
        excludes: [...excludes],
        excludePatternIds: [],
        options,
        configPathOverride: null,
        backupDir: null,
        autoSync: {
            enabled: false,
            intervalMinutes: 60,
            allowDeletes: false,
            kind: "interval",
            timeOfDay: "09:00",
            weekdays: 62,
            backend: "app",
            nextRunAt: null,
            lastAutoRunAt: null,
        },
        rev: 0,
        createdAt: "2026-10-28T00:00:00.000Z",
        updatedAt: "2026-10-28T00:00:00.000Z",
        groupId: null,
        lastRun: null,
        ...over,
    };
}

function f_Summary(over: Partial<itfCompareSummary> = {}): itfCompareSummary {
    return {
        sourceFiles: 3,
        destFiles: 2,
        createFiles: 1,
        updateFiles: 1,
        deleteFiles: 1,
        sameFiles: 1,
        conflictFiles: 0,
        conflictGroups: 0,
        createBytes: 3,
        updateBytes: 14,
        deleteBytes: 5,
        transferBytes: 17,
        caseOnlyFiles: 0,
        hashComparedFiles: 0,
        hashUnavailableFiles: 0,
        createDirs: 0,
        deleteDirs: 0,
        ...over,
    };
}

function f_Result(over: Partial<itfCompareResult> = {}): itfCompareResult {
    return {
        jobId: JOB_ID,
        jobRev: 0,
        createdAt: new Date(T0).toISOString(),
        durationMs: 1,
        mode: "copy",
        scope: "files",
        method: { checkHashes: false, modtimeToleranceMs: 2000, caseInsensitive: true },
        destMissing: false,
        destCanHaveEmptyDirs: true,
        summary: f_Summary(),
        entries: [],
        dirChanges: [],
        warnings: [],
        planToken: "a".repeat(32),
        excludeHash: "0".repeat(32),
        ...over,
    };
}

function f_SyncResult(over: Partial<itfCompareSummary> = {}): itfCompareResult {
    return f_Result({ mode: "sync", summary: f_Summary(over) });
}

/** 전체 범위 sync 결과: 빈 폴더 2개 생성만 있음 (INT-003 FR-33) */
function f_DirsOnly(destCanHaveEmptyDirs: boolean | null): itfCompareResult {
    return {
        ...f_SyncResult({ createFiles: 0, updateFiles: 0, deleteFiles: 0, createDirs: 2 }),
        scope: "all",
        destCanHaveEmptyDirs,
    };
}

function f_Side(path: string, size: number) {
    return { path, size, modTimeMs: 0 };
}

function f_Entry(path: string, status: "onlyDest" | "onlySource" | "equal"): itfDiffEntry {
    return {
        path,
        status,
        reasons: [],
        source: status === "onlyDest" ? null : f_Side(path, 1),
        dest: status === "onlySource" ? null : f_Side(path, 7),
        caseOnly: false,
        hashAlgo: null,
        hashUnavailable: false,
    };
}

function f_Input(over: Partial<itfCanStartRunInput> = {}): itfCanStartRunInput {
    return {
        job: f_Job(),
        dirty: false,
        caseInsensitive: true,
        comparing: null,
        runningJobId: null,
        dryRun: false,
        compare: f_Result(),
        maxAgeMinutes: 10,
        nowMs: T0 + 60_000,
        ...over,
    };
}

function f_LogLine(n: number): itfRunLogLine {
    return { at: "", level: "info", message: String(n) };
}

function f_Reason(input: itfCanStartRunInput): string | null {
    const r = canStartRun(input);
    return r.ok ? null : r.reason;
}

describe("canStartRun", () => {
    it("유효한 비교 결과가 있는 copy 작업은 실행 가능", () => {
        expect(canStartRun(f_Input())).toEqual({ ok: true });
    });

    it("공통 차단: 저장 안 됨 → 변경 중 → 경로 오류 → 비교 중 → 실행 중", () => {
        expect(f_Reason(f_Input({ job: null }))).toContain("저장");
        expect(f_Reason(f_Input({ dirty: true }))).toContain("저장하지 않은 변경");
        expect(
            f_Reason(f_Input({ job: f_Job({ destination: "C:\\tmp\\src\\sub" }) })),
        ).toBeTruthy();
        const comparing = {
            jobId: JOB_ID,
            phase: "list" as const,
            startedAt: "",
            sourceFiles: 0,
            destFiles: 0,
        };
        expect(f_Reason(f_Input({ comparing }))).toContain("비교가 끝난 뒤");
        expect(f_Reason(f_Input({ runningJobId: JOB_ID }))).toBe("실행 중입니다.");
        expect(f_Reason(f_Input({ runningJobId: "other" }))).toContain("다른 작업");
    });

    it("미리보기는 비교 결과 없이·sync에서도 가능", () => {
        expect(canStartRun(f_Input({ dryRun: true, compare: null })).ok).toBe(true);
        expect(canStartRun(f_Input({ dryRun: true, job: f_Job({ mode: "sync" }) })).ok).toBe(true);
    });

    it("실제 실행 차단: 비교 없음/다른 작업 → 낡음·rev 변경 → 충돌 → 바꿀 것 없음", () => {
        expect(f_Reason(f_Input({ compare: null }))).toBe("먼저 비교하세요.");
        expect(f_Reason(f_Input({ compare: f_Result({ jobId: "x" }) }))).toBe("먼저 비교하세요.");
        const expired = f_Reason(f_Input({ nowMs: T0 + 11 * 60_000 }));
        expect(expired).toContain("비교 완료 후 11분");
        expect(expired).toContain("유효 시간 10분");
        expect(f_Reason(f_Input({ job: f_Job({ rev: 1 }) }))).toContain("작업 설정이 바뀌었습니다");
        expect(
            f_Reason(f_Input({ compare: f_Result({ summary: f_Summary({ conflictFiles: 1 }) }) })),
        ).toContain("겹치는");
        expect(
            f_Reason(f_Input({ compare: f_Result({ summary: f_Summary({ caseOnlyFiles: 1 }) }) })),
        ).toContain("대소문자");
        expect(
            f_Reason(
                f_Input({
                    compare: f_Result({ summary: f_Summary({ createFiles: 0, updateFiles: 0 }) }),
                }),
            ),
        ).toContain("복사할 파일이 없습니다");
    });

    it("sync 실제 실행: 유효한 비교면 가능, 빈 원본·오류 무시는 main과 같은 문구로 차단, 바꿀 것 없으면 차단", () => {
        const sync = f_Job({ mode: "sync" });
        expect(canStartRun(f_Input({ job: sync, compare: f_SyncResult() }))).toEqual({ ok: true });
        // 삭제만 있어도 실행 가능
        expect(
            canStartRun(
                f_Input({ job: sync, compare: f_SyncResult({ createFiles: 0, updateFiles: 0 }) }),
            ).ok,
        ).toBe(true);
        expect(
            f_Reason(
                f_Input({
                    job: sync,
                    compare: f_SyncResult({ sourceFiles: 0, createFiles: 0, updateFiles: 0 }),
                }),
            ),
        ).toContain("원본에 파일이 없어");
        expect(
            f_Reason(
                f_Input({
                    job: f_Job({ mode: "sync", options: { ...sync.options, ignoreErrors: true } }),
                    compare: f_SyncResult(),
                }),
            ),
        ).toContain("오류가 나도 계속");
        expect(
            f_Reason(
                f_Input({
                    job: sync,
                    compare: f_SyncResult({ createFiles: 0, updateFiles: 0, deleteFiles: 0 }),
                }),
            ),
        ).toContain("바꿀 파일이 없습니다");
    });

    it("동기화 범위 (INT-002 T-05): 범위가 바뀌면 다시 비교, 폴더 변화만 있어도 실행 가능", () => {
        const sync = f_Job({ mode: "sync" });
        expect(
            f_Reason(f_Input({ job: { ...sync, scope: "all" }, compare: f_SyncResult() })),
        ).toContain("다시 비교");
        const all = { ...sync, scope: "all" as const };
        const none = { createFiles: 0, updateFiles: 0, deleteFiles: 0 };
        const f_All = (over: Partial<itfCompareSummary>) => ({
            ...f_SyncResult({ ...none, ...over }),
            scope: "all" as const,
        });
        expect(canStartRun(f_Input({ job: all, compare: f_All({ deleteDirs: 2 }) })).ok).toBe(true);
        expect(canStartRun(f_Input({ job: all, compare: f_All({ createDirs: 1 }) })).ok).toBe(true);
        expect(f_Reason(f_Input({ job: all, compare: f_All({}) }))).toContain(
            "바꿀 파일이 없습니다",
        );
    });

    it("빈 폴더를 못 만드는 대상 (INT-003 FR-33·D-5): 폴더 생성만 있으면 실행 불가, null은 실행 가능", () => {
        const all = { ...f_Job({ mode: "sync" }), scope: "all" as const };
        expect(f_Reason(f_Input({ job: all, compare: f_DirsOnly(false) }))).toBe(
            "바꿀 파일이 없습니다(이 저장소는 빈 폴더를 만들 수 없어 빈 폴더 2개는 생기지 않습니다).",
        );
        expect(canStartRun(f_Input({ job: all, compare: f_DirsOnly(null) })).ok).toBe(true);
        expect(canStartRun(f_Input({ job: all, compare: f_DirsOnly(true) })).ok).toBe(true);
    });
});

describe("삭제 확인 정보", () => {
    const SAFETY = { deleteConfirmFiles: 50, deleteConfirmPercent: 10 };

    it("deleteSamples: 대상에만 있는 항목만, 최대 limit개, 크기 포함", () => {
        const r = f_Result({
            entries: [
                f_Entry("a.txt", "onlyDest"),
                f_Entry("b.txt", "onlySource"),
                f_Entry("c.txt", "equal"),
                f_Entry("d.txt", "onlyDest"),
                f_Entry("e.txt", "onlyDest"),
            ],
        });
        expect(deleteSamples(r, 2)).toEqual([
            { path: "a.txt", size: 7 },
            { path: "d.txt", size: 7 },
        ]);
        expect(deleteSamples(r)).toHaveLength(3);
    });

    it("deleteConfirmInfo: 수·바이트·비율·대량 여부(copy는 삭제 0)", () => {
        const s = f_Summary({ destFiles: 8, deleteFiles: 1, deleteBytes: 5 });
        expect(deleteConfirmInfo(s, "sync", SAFETY)).toEqual({
            deleteFiles: 1,
            deleteDirs: 0,
            deleteBytes: 5,
            destFiles: 8,
            percentText: "12.5%",
            large: true,
        });
        expect(deleteConfirmInfo(f_Summary({ destFiles: 100 }), "sync", SAFETY).large).toBe(false);
        expect(deleteConfirmInfo(s, "copy", SAFETY)).toMatchObject({
            deleteFiles: 0,
            large: false,
        });
        expect(
            deleteConfirmInfo(f_Summary({ destFiles: 0, deleteFiles: 0 }), "sync", SAFETY)
                .percentText,
        ).toBeNull();
        // 폴더 삭제는 sync만 (INT-002 T-05)
        expect(deleteConfirmInfo(f_Summary({ deleteDirs: 3 }), "sync", SAFETY).deleteDirs).toBe(3);
        expect(deleteConfirmInfo(f_Summary({ deleteDirs: 3 }), "copy", SAFETY).deleteDirs).toBe(0);
    });

    it("deleteDirSamples: 지울 폴더만, 최대 limit개", () => {
        const r = f_Result({
            dirChanges: [
                { path: "a", action: "delete" },
                { path: "b", action: "create" },
                { path: "c", action: "delete" },
                { path: "d", action: "delete" },
            ],
        });
        expect(deleteDirSamples(r, 2)).toEqual(["a", "c"]);
        expect(deleteDirSamples(r)).toEqual(["a", "c", "d"]);
    });
});

describe("progressPercent", () => {
    it("바이트 기준, 없으면 파일 수 기준, 둘 다 없으면 null, 0~100으로 자른다", () => {
        expect(progressPercent(null)).toBeNull();
        expect(progressPercent(normalizeStats({ bytes: 1, totalBytes: 4 }))).toBe(25);
        expect(progressPercent(normalizeStats({ transfers: 1, totalTransfers: 3 }))).toBe(33);
        expect(progressPercent(normalizeStats({}))).toBeNull();
        expect(progressPercent(normalizeStats({ bytes: 9, totalBytes: 4 }))).toBe(100);
    });
});

describe("etaText (INT-004 FR-10)", () => {
    it("진행 중이고 계산 대기면 '계산 중', 값이 있으면 기간, 끝난 실행은 '-'", () => {
        const pending = normalizeStats({ elapsedTime: 3, eta: 10 })!;
        expect(pending.etaPending).toBe(false); // rclone 값은 parser가 그대로 둔다
        expect(etaText({ ...pending, etaPending: true }, true)).toBe("계산 중");
        expect(etaText({ ...pending, etaSeconds: 3723 }, true)).toBe("1시간 2분 3초");
        expect(etaText({ ...pending, etaSeconds: null }, true)).toBe("-");
        expect(etaText({ ...pending, etaSeconds: 3723 }, false)).toBe("-");
        expect(etaText(null, true)).toBe("-");
    });
});

describe("appendTail", () => {
    it("최근 max줄만 남기고 원본은 바꾸지 않는다", () => {
        const tail = [f_LogLine(1), f_LogLine(2)];
        const next = appendTail(tail, [f_LogLine(3), f_LogLine(4)], 3);
        expect(next.map((l) => l.message)).toEqual(["2", "3", "4"]);
        expect(tail).toHaveLength(2);
    });
});

describe("문구", () => {
    it("runStatusText: 미리보기·복사·동기화와 상태", () => {
        expect(runStatusText("success", true, "sync")).toBe("미리보기 완료");
        expect(runStatusText("success", false, "copy")).toBe("복사 완료");
        expect(runStatusText("canceled", false, "copy")).toBe("복사 중지됨");
        expect(runStatusText("partial", false, "sync")).toBe("동기화 일부 실패");
        expect(runStatusText("interrupted", true, "copy")).toContain("중단됨");
    });

    it("dryRunHeadline: 일어날 일만, 없으면 바뀌는 파일 없음", () => {
        const base = {
            copyFiles: 3,
            copyBytes: 24,
            deleteFiles: 2,
            deleteBytes: 8,
            touchFiles: 1,
            removeDirs: 1,
            copySamples: [],
            deleteSamples: [],
            touchSamples: [],
        };
        expect(dryRunHeadline(base)).toBe(
            "실행하면 대상에 3개 복사(24 B), 1개 수정시간만 맞춤, 2개 삭제",
        );
        expect(dryRunHeadline({ ...base, copyFiles: 0, deleteFiles: 0, touchFiles: 0 })).toContain(
            "바뀌는 파일이 없습니다",
        );
    });

    it("realRunConfirmText: copy는 삭제를 말하지 않는다", () => {
        expect(realRunConfirmText(f_Summary(), "copy")).toBe(
            "대상에 1개 복사, 1개 덮어씀 (총 17 B)",
        );
        expect(realRunConfirmText(f_Summary(), "sync")).toContain("1개 삭제");
        expect(realRunConfirmText(f_Summary({ createFiles: 0, updateFiles: 0 }), "copy")).toContain(
            "바뀌는 파일이 없습니다",
        );
    });

    it("realRunConfirmText: 빈 폴더 생성, sync면 폴더 삭제도 말한다", () => {
        const s = f_Summary({ createDirs: 2, deleteDirs: 3 });
        expect(realRunConfirmText(s, "sync")).toContain("빈 폴더 2개 생성, 폴더 3개 삭제");
        expect(realRunConfirmText(s, "copy")).toContain("빈 폴더 2개 생성");
        expect(realRunConfirmText(s, "copy")).not.toContain("폴더 3개 삭제");
    });

    it("realRunConfirmText: 빈 폴더를 못 만드는 대상이면 생성 대신 ‘만들 수 없음’ (INT-003 FR-31)", () => {
        const s = f_Summary({ createDirs: 2 });
        expect(realRunConfirmText(s, "copy", false)).toContain("빈 폴더 2개는 만들 수 없음");
        expect(realRunConfirmText(s, "copy", false)).not.toContain("빈 폴더 2개 생성");
        expect(realRunConfirmText(s, "copy", null)).toContain("빈 폴더 2개 생성");
    });

    it("realRunConfirmText: withTotal=false면 ‘(총 …)’ 꼬리를 붙이지 않는다", () => {
        expect(realRunConfirmText(f_Summary(), "copy", null, false)).toBe(
            "대상에 1개 복사, 1개 덮어씀",
        );
    });
});

function f_RunSnap(over: Record<string, unknown> = {}) {
    return {
        jobId: "a",
        dryRun: false,
        mode: "copy" as const,
        phase: "transferring" as const,
        cancelRequested: false,
        ...over,
    };
}

describe("activityStop (INT-002 T-08 공통 중지)", () => {
    it.each([
        ["비교 중", { compare: { jobId: "a" }, run: null }, "compare", "비교 중지"],
        ["미리보기", { compare: null, run: f_RunSnap({ dryRun: true }) }, "run", "미리보기 중지"],
        [
            "자동 실행 비교 단계",
            { compare: null, run: f_RunSnap({ phase: "comparing" }) },
            "run",
            "자동 실행 중지",
        ],
        ["복사", { compare: null, run: f_RunSnap() }, "run", "복사 중지"],
        ["동기화", { compare: null, run: f_RunSnap({ mode: "sync" }) }, "run", "동기화 중지"],
    ] as const)("%s → %s·%s", (_n, input, target, label) => {
        const s = activityStop({ jobId: "a", ...input });
        expect(s).toMatchObject({ target, label, disabled: false });
    });

    it("실제 실행은 되돌리지 않는다고 알리고, 중지 요청 뒤에는 비활성", () => {
        expect(activityStop({ jobId: "a", compare: null, run: f_RunSnap() })?.title).toBe(
            "이미 복사·삭제된 파일은 되돌리지 않습니다.",
        );
        expect(
            activityStop({ jobId: "a", compare: null, run: f_RunSnap({ cancelRequested: true }) }),
        ).toMatchObject({ label: "중지하는 중…", disabled: true });
    });

    it("다른 작업의 활동이거나 아무것도 없으면 null", () => {
        expect(activityStop({ jobId: "a", compare: null, run: null })).toBeNull();
        expect(
            activityStop({ jobId: "a", compare: { jobId: "b" }, run: f_RunSnap({ jobId: "b" }) }),
        ).toBeNull();
    });

    it("실행이 비교보다 우선한다", () => {
        expect(
            activityStop({ jobId: "a", compare: { jobId: "a" }, run: f_RunSnap() })?.target,
        ).toBe("run");
    });
});
