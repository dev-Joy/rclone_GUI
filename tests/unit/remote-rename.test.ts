/**
 * remote 이름 변경의 참조 일괄 갱신·끊긴 참조 조회 (INT-20261228-131814 AC-7·13·21의 저장소 부분).
 *
 * @author dev-Joy 2026-12-28
 */

// ========== External imports ==========
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ========== Internal imports ==========
import { migrateSchema } from "@/main/store/db-schema";
import { clsJobStore } from "@/main/store/job-store";
import {
    findDanglingRemoteRefs,
    planRemoteRename,
    renameRemoteReferences,
} from "@/main/store/remote-rename";
import { clsRemoteStore } from "@/main/store/remote-store";
import { clsSqliteDb } from "@/main/store/sqlite-db";
import { createDefaultSettings, createJobDraft } from "@/shared/defaults";
import type { typJob, typJobDraft } from "@/shared/schemas/job";

const PATTERN_ID = "00000000-0000-4000-8000-0000000000a1";
const NEXT_RUN = "2030-01-01T00:00:00.000Z";

let dir = "";
const opened: clsSqliteDb[] = [];

beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "rclonegui-remote-rename-"));
});

afterEach(() => {
    for (const db of opened.splice(0)) db.close();
    rmSync(dir, { recursive: true, force: true });
});

async function f_Open() {
    const db = clsSqliteDb.open({ file: join(dir, "store.sqlite") });
    opened.push(db);
    migrateSchema(db, () => undefined);
    const onChange = vi.fn<(jobs: typJob[]) => void>();
    const jobs = new clsJobStore({ db, caseInsensitive: () => true, onChange });
    await jobs.load();
    const bookmarks = new clsRemoteStore({ db });
    bookmarks.load();
    const logger = { error: vi.fn<(message: string, extra?: unknown) => void>() };
    return { db, jobs, bookmarks, logger, onChange };
}

function f_Draft(over: Partial<typJobDraft> = {}): typJobDraft {
    return {
        ...createJobDraft(createDefaultSettings()),
        name: "작업",
        source: "C:\\tmp\\src",
        destination: "old-a:dst",
        ...over,
    };
}

describe("renameRemoteReferences", () => {
    it("원본·대상·백업 폴더(sync·copy)와 북마크를 바꾸고 재시작 뒤에도 같다", async () => {
        const s = await f_Open();
        const sync = await s.jobs.create(
            f_Draft({ mode: "sync", destination: "old-a:/abs/dst", backupDir: "old-a:/bak" }),
        );
        const copy = await s.jobs.create(
            f_Draft({ mode: "copy", source: "old-a:rel/src", destination: "C:\\tmp\\dst" }),
        );
        const copyBackup = await s.jobs.create(
            f_Draft({ mode: "copy", destination: "wrap:dst", backupDir: "old-a:bak" }),
        );
        const mark = s.bookmarks.create({ alias: "b", remoteName: "old-a", basePath: "/abs" });
        s.onChange.mockClear();

        const saved = renameRemoteReferences(s, "old-a", "new-a");

        expect(saved.jobs.map((j) => j.id)).toEqual([sync.id, copy.id, copyBackup.id]);
        expect(s.jobs.get(sync.id)).toMatchObject({
            destination: "new-a:/abs/dst",
            backupDir: "new-a:/bak",
            rev: sync.rev + 1,
        });
        expect(s.jobs.get(copy.id)).toMatchObject({
            source: "new-a:rel/src",
            destination: "C:\\tmp\\dst",
        });
        expect(s.jobs.get(copyBackup.id)).toMatchObject({
            destination: "wrap:dst",
            backupDir: "new-a:bak",
        });
        expect(s.bookmarks.get(mark.id)).toMatchObject({
            alias: "b",
            remoteName: "new-a",
            basePath: "/abs",
            path: "new-a:/abs",
            createdAt: mark.createdAt,
        });
        expect(s.onChange).toHaveBeenCalledTimes(1);
        expect(s.onChange).toHaveBeenCalledWith(s.jobs.list());

        const again = await f_Open();
        expect(again.jobs.list()).toEqual(s.jobs.list());
        expect(again.bookmarks.list()).toEqual(s.bookmarks.list());
    });

    it("대소문자만 다른 참조·비슷한 이름·다른 conf를 쓰는 작업은 그대로 둔다", async () => {
        const s = await f_Open();
        await s.jobs.create(f_Draft({ destination: "OLD-A:dst" }));
        await s.jobs.create(f_Draft({ destination: "old-abc:dst" }));
        await s.jobs.create(f_Draft({ configPathOverride: "C:\\tmp\\other.conf" }));
        s.bookmarks.create({ alias: "b", remoteName: "OLD-A", basePath: "" });
        const before = [s.jobs.list(), s.bookmarks.list()];
        s.onChange.mockClear();

        expect(renameRemoteReferences(s, "old-a", "new-a")).toEqual({ jobs: [], bookmarks: [] });
        expect([s.jobs.list(), s.bookmarks.list()]).toEqual(before);
        expect(s.onChange).not.toHaveBeenCalled();
    });

    it("예약 필드·제외 패턴 연결·그룹·마지막 실행은 그대로다 (AC-13)", async () => {
        const s = await f_Open();
        s.db.run(
            "INSERT INTO exclude_patterns (id, pattern, created_at, updated_at) VALUES ($id, '*.tmp', 'x', 'x')",
            { id: PATTERN_ID },
        );
        const draft = f_Draft({ excludePatternIds: [PATTERN_ID] });
        const job = await s.jobs.create({
            ...draft,
            autoSync: { ...draft.autoSync, enabled: true, kind: "daily", backend: "os" },
        });
        await s.jobs.setBookkeeping(job.id, {
            nextRunAt: NEXT_RUN,
            lastAutoRunAt: NEXT_RUN,
            lastRun: { runId: null, at: NEXT_RUN, status: "success" },
        });
        const before = s.jobs.get(job.id);

        renameRemoteReferences(s, "old-a", "new-a");

        const again = (await f_Open()).jobs.get(job.id);
        expect(again).toEqual({
            ...before,
            destination: "new-a:dst",
            rev: before.rev + 1,
            updatedAt: again.updatedAt,
        });
        expect(again.excludePatternIds).toEqual([PATTERN_ID]);
        expect(again.autoSync.nextRunAt).toBe(NEXT_RUN);
    });

    it.each(["작업", "북마크"])(
        "%s 쓰기가 중간에 실패하면 전부 되돌리고 캐시·onChange도 그대로다 (AC-7)",
        async (kind) => {
            const s = await f_Open();
            await s.jobs.create(f_Draft({ name: "a" }));
            const last = await s.jobs.create(f_Draft({ name: "b" }));
            s.bookmarks.create({ alias: "a", remoteName: "old-a", basePath: "" });
            const mark = s.bookmarks.create({ alias: "b", remoteName: "old-a", basePath: "" });
            // 캐시에는 있지만 DB에는 없는 행 → UPDATE changes 0
            if (kind === "작업") s.db.run("DELETE FROM jobs WHERE id = $id", { id: last.id });
            else s.db.run("DELETE FROM remotes WHERE id = $id", { id: mark.id });
            const rows = () => [
                s.db.all("SELECT * FROM jobs ORDER BY seq"),
                s.db.all("SELECT * FROM remotes ORDER BY alias"),
            ];
            const before = { rows: rows(), jobs: s.jobs.list(), marks: s.bookmarks.list() };
            s.onChange.mockClear();

            expect(() => renameRemoteReferences(s, "old-a", "new-a")).toThrow(
                expect.objectContaining({ code: "NOT_FOUND" }),
            );
            expect(rows()).toEqual(before.rows);
            expect(s.jobs.list()).toBe(before.jobs);
            expect(s.bookmarks.list()).toBe(before.marks);
            expect(s.onChange).not.toHaveBeenCalled();
        },
    );

    it("커밋 뒤 onChange 예외는 기록만 하고 저장은 유지한다", async () => {
        const s = await f_Open();
        const job = await s.jobs.create(f_Draft());
        const mark = s.bookmarks.create({ alias: "b", remoteName: "old-a", basePath: "" });
        s.onChange.mockClear();
        s.onChange.mockImplementation(() => {
            // 알림을 받을 때는 두 캐시가 모두 바뀌어 있어야 한다
            expect(s.bookmarks.get(mark.id).remoteName).toBe("new-a");
            throw new Error("알림 실패");
        });

        expect(() => renameRemoteReferences(s, "old-a", "new-a")).not.toThrow();
        expect(s.onChange).toHaveBeenCalledTimes(1);
        expect(s.logger.error).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({ message: "알림 실패" }),
        );
        expect((await f_Open()).jobs.get(job.id).destination).toBe("new-a:dst");
    });
});

describe("planRemoteRename", () => {
    it("쓰지 않고 새 값만 만든다", async () => {
        const s = await f_Open();
        const job = await s.jobs.create(f_Draft());
        s.onChange.mockClear();
        const plan = planRemoteRename(s, "old-a", "new-a");
        expect(plan.jobs[0]).toMatchObject({ id: job.id, destination: "new-a:dst" });
        expect(s.jobs.get(job.id)).toEqual(job);
        expect((await f_Open()).jobs.get(job.id)).toEqual(job);
        expect(s.onChange).not.toHaveBeenCalled();
    });

    it("경로가 한도를 넘으면 작업 이름·별칭이 든 VALIDATION", async () => {
        const s = await f_Open();
        const long = "d".repeat(4096 - "old-a:".length);
        const job = await s.jobs.create(f_Draft({ name: "긴 작업", destination: `old-a:${long}` }));
        const f_Plan = () => planRemoteRename(s, "old-a", "new-long-name");
        expect(f_Plan).toThrow(
            expect.objectContaining({
                code: "VALIDATION",
                message: expect.stringContaining("긴 작업"),
            }),
        );
        await s.jobs.remove(job.id);
        s.bookmarks.create({ alias: "긴 별칭", remoteName: "old-a", basePath: long });
        expect(f_Plan).toThrow(
            expect.objectContaining({
                code: "VALIDATION",
                message: expect.stringContaining("긴 별칭"),
            }),
        );
    });

    it("새 이름 때문에 안전 규칙에 걸리면 작업 이름과 원래 코드로 알린다", async () => {
        const s = await f_Open();
        // new-a는 지금 없는 remote(끊긴 참조)
        await s.jobs.create(f_Draft({ name: "겹침", source: "new-a:a", destination: "old-a:a" }));
        expect(() => planRemoteRename(s, "old-a", "new-a")).toThrow(
            expect.objectContaining({
                code: "SAFETY_BLOCKED",
                message: expect.stringContaining("겹침"),
            }),
        );
    });
});

describe("findDanglingRemoteRefs (D-05)", () => {
    const CONF = "C:\\tmp\\conf\\rclone.conf";

    it("따로 지정한 conf가 기본 conf와 같은 경로인 작업만 넣는다(구분자·..·대소문자 무시)", async () => {
        const s = await f_Open();
        const same: typJob[] = [];
        for (const configPathOverride of [
            CONF,
            "c:/TMP/conf/RCLONE.conf",
            "C:\\tmp\\x\\..\\conf\\rclone.conf",
        ]) {
            same.push(await s.jobs.create(f_Draft({ destination: "new-a:d", configPathOverride })));
        }
        await s.jobs.create(
            f_Draft({ destination: "new-a:d", configPathOverride: "D:\\tmp\\conf\\rclone.conf" }),
        );
        expect(findDanglingRemoteRefs(s, ["old-a"], CONF)).toEqual([
            { remoteName: "new-a", jobs: same, bookmarks: [] },
        ]);
    });

    it("목록에 없는 이름을 대소문자까지 구분해 이름별로 묶는다", async () => {
        const s = await f_Open();
        await s.jobs.create(f_Draft({ name: "정상" }));
        const both = await s.jobs.create(
            f_Draft({ name: "양쪽", source: "new-a:s", destination: "new-a:d" }),
        );
        const backup = await s.jobs.create(
            f_Draft({ name: "백업", mode: "copy", backupDir: "new-a:bak" }),
        );
        const upper = await s.jobs.create(f_Draft({ name: "대문자", destination: "NEW-A:d" }));
        await s.jobs.create(
            f_Draft({ destination: "new-a:d", configPathOverride: "C:\\tmp\\other.conf" }),
        );
        const mark = s.bookmarks.create({ alias: "b", remoteName: "new-a", basePath: "" });
        s.bookmarks.create({ alias: "ok", remoteName: "old-a", basePath: "" });

        expect(findDanglingRemoteRefs(s, ["old-a"], CONF)).toEqual([
            { remoteName: "NEW-A", jobs: [upper], bookmarks: [] },
            { remoteName: "new-a", jobs: [both, backup], bookmarks: [mark] },
        ]);
        expect(findDanglingRemoteRefs(s, ["old-a", "new-a", "NEW-A"], CONF)).toEqual([]);
    });
});
