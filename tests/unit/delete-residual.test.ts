/**
 * 삭제 잔류 진단 스키마 및 안내 헬퍼 단위 테스트.
 *
 * @author dev-Joy 2026-12-13
 */

// ========== External imports ==========
import { describe, expect, it } from "vitest";

// ========== Internal imports ==========
import { describeDeleteDiagnostic } from "@/shared/delete-residual";
import { zDeleteDiagnostic, zRunRecord, type typDeleteDiagnostic } from "@/shared/schemas/run";

const BASE_RECORD = {
    id: "11111111-1111-4111-8111-111111111111",
    jobId: "22222222-2222-4222-8222-222222222222",
    jobName: "테스트 작업",
    mode: "sync" as const,
    dryRun: false,
    trigger: "manual" as const,
    status: "partial" as const,
    phase: "finalizing" as const,
    startedAt: "2026-12-13T10:00:00.000Z",
    finishedAt: "2026-12-13T10:00:05.000Z",
    durationMs: 5000,
    plan: null,
    preflight: null,
    stats: null,
    exitCode: 0,
    pid: 1234,
    error: null,
    logFile: null,
};

function f_Diag(
    reasons: typDeleteDiagnostic["reasons"],
    opts?: { files?: boolean; dirs?: boolean },
): typDeleteDiagnostic {
    return {
        reasons,
        skippedFilesByIoError: opts?.files ?? reasons.includes("io_errors_files"),
        skippedDirsByIoError: opts?.dirs ?? reasons.includes("io_errors_dirs"),
    };
}

describe("zRunRecord deleteDiagnostic 하위 호환성", () => {
    it("deleteDiagnostic 필드가 없는 기존 레코드를 오류 없이 파싱한다", () => {
        const parsed = zRunRecord.parse(BASE_RECORD);
        expect(parsed.deleteDiagnostic).toBeUndefined();
    });

    it("deleteDiagnostic 필드가 있는 레코드를 정상 파싱한다", () => {
        const diag = f_Diag(["io_errors_dirs"]);
        const parsed = zRunRecord.parse({ ...BASE_RECORD, deleteDiagnostic: diag });
        expect(parsed.deleteDiagnostic).toEqual(diag);
    });

    it("reasons가 빈 배열이면 스키마 검증에 실패한다", () => {
        const parsed = zDeleteDiagnostic.safeParse({
            reasons: [],
            skippedFilesByIoError: false,
            skippedDirsByIoError: false,
        });
        expect(parsed.success).toBe(false);
    });
});

const f_Notice = (over: Partial<typDeleteDiagnostic>) =>
    describeDeleteDiagnostic({
        mode: "sync",
        dryRun: false,
        deleteDiagnostic: { ...f_Diag(["dir_not_empty"]), ...over },
    })!;

describe("describeDeleteDiagnostic dir_not_empty (INT-20261225-220518)", () => {
    it("남은 수와 켜진 설정에 맞는 원인·대응을 적는다", () => {
        const both = f_Notice({ hasExcludes: true, skipLinks: true, residualDirs: 3 });
        expect(both.title).toContain("폴더 3개");
        expect(both.detail).toContain("제외 패턴에 맞는 파일이나 건너뛴 심볼릭 링크");
        expect(both.action).toContain("제외 패턴을 조정");
        expect(both.shortNotice).toContain("폴더 3개");

        const excludes = f_Notice({ hasExcludes: true, skipLinks: false, residualDirs: 1 });
        expect(excludes.detail).toContain("제외 패턴");
        expect(excludes.detail).not.toContain("링크");
        const links = f_Notice({ hasExcludes: false, skipLinks: true, residualDirs: 1 });
        expect(links.detail).toContain("링크");
        expect(links.detail).not.toContain("제외 패턴");
    });

    it("설정 정보가 없으면 일반 안내를 쓴다", () => {
        const n = f_Notice({});
        expect(n.title).toContain("비어 있지 않은 폴더가");
        expect(n.detail).toContain("동기화하지 않는 항목");
    });

    it("다른 치명 원인이 있으면 그쪽이 주원인이고 함께 감지된 원인에 적는다", () => {
        const n = f_Notice({ reasons: ["dir_not_empty", "io_errors_dirs"] });
        expect(n.title).toContain("IO 오류");
        expect(n.detail).toContain("비어 있지 않은 폴더가 남음");
        expect(f_Notice({ reasons: ["plan_mismatch", "dir_not_empty"] }).title).toContain(
            "비어 있지 않은 폴더",
        );
    });

    it("선택 필드가 있는 진단도, 없는 예전 진단도 파싱한다", () => {
        const diag = { ...f_Diag(["dir_not_empty"]), hasExcludes: true, residualDirs: 1 };
        expect(zDeleteDiagnostic.parse(diag)).toEqual(diag);
        const old = f_Diag(["io_errors_dirs"]);
        expect(zDeleteDiagnostic.parse(old)).toEqual(old);
        expect(zDeleteDiagnostic.safeParse({ ...diag, residualDirs: -1 }).success).toBe(false);
    });
});

describe("describeDeleteDiagnostic", () => {
    it("copy·dryRun·진단 없음에서는 null을 반환해 오탐을 차단한다", () => {
        const diag = f_Diag(["io_errors_files"]);
        expect(
            describeDeleteDiagnostic({ mode: "copy", dryRun: false, deleteDiagnostic: diag }),
        ).toBeNull();
        expect(
            describeDeleteDiagnostic({ mode: "sync", dryRun: true, deleteDiagnostic: diag }),
        ).toBeNull();
        expect(describeDeleteDiagnostic({ mode: "sync", dryRun: false })).toBeNull();
        expect(
            describeDeleteDiagnostic({
                mode: "sync",
                dryRun: false,
                deleteDiagnostic: {
                    reasons: [],
                    skippedFilesByIoError: false,
                    skippedDirsByIoError: false,
                },
            }),
        ).toBeNull();
    });

    it("우선순위대로 주원인을 선택한다 (max_delete_exceeded > io_errors > canceled > plan_mismatch)", () => {
        const d1 = describeDeleteDiagnostic({
            mode: "sync",
            dryRun: false,
            deleteDiagnostic: f_Diag([
                "plan_mismatch",
                "canceled",
                "io_errors_dirs",
                "max_delete_exceeded",
            ]),
        });
        expect(d1?.title).toContain("삭제 안전 한도");
        expect(d1?.detail).toContain("함께 감지된 원인");

        const d2 = describeDeleteDiagnostic({
            mode: "sync",
            dryRun: false,
            deleteDiagnostic: f_Diag(["plan_mismatch", "canceled", "io_errors_files"]),
        });
        expect(d2?.title).toContain("IO 오류");
        expect(d2?.title).toContain("파일");
        expect(d2?.detail).toContain("함께 감지된 원인");

        const d3 = describeDeleteDiagnostic({
            mode: "sync",
            dryRun: false,
            deleteDiagnostic: f_Diag(["plan_mismatch", "canceled"]),
        });
        expect(d3?.title).toContain("중지");
        expect(d3?.detail).toContain("계획 대비 실제 삭제 수 미달");

        const d4 = describeDeleteDiagnostic({
            mode: "sync",
            dryRun: false,
            deleteDiagnostic: f_Diag(["plan_mismatch"]),
        });
        expect(d4?.title).toContain("적게 삭제");
        expect(d4?.detail).not.toContain("함께 감지된 원인");
    });

    it("io_errors_files와 io_errors_dirs가 함께 있으면 파일·폴더로 통합 표시한다", () => {
        const notice = describeDeleteDiagnostic({
            mode: "sync",
            dryRun: false,
            deleteDiagnostic: f_Diag(["io_errors_files", "io_errors_dirs"]),
        });
        expect(notice?.title).toContain("파일·폴더");
        expect(notice?.shortNotice).toContain("파일·폴더");
        expect(notice?.detail).not.toContain("함께 감지된 원인");
    });
});
