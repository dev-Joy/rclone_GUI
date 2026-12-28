/**
 * 실제 rclone으로 remote 이름 변경을 확인한다 (INT-20261228-131814 AC-1·3·8·11·18·21).
 * 임시 폴더의 임시 rclone.conf와 가짜 값만 쓰고, 실제 사용자 conf·remote는 건드리지 않는다.
 * RCLONEGUI_TEST_RCLONE으로 1.65.0·1.70.3에서도 이 파일을 돌린다. rclone이 없으면 이유를 출력하고 건너뛴다.
 *
 * @author dev-Joy 2026-12-28
 */

// ========== External imports ==========
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, it, onTestFinished, vi } from "vitest";

// ========== Internal imports ==========
import { renameRemoteViaConfig } from "@/main/rclone/config-rename-session";
import { clsRcloneEnv } from "@/main/rclone/detect";
import { clsActivityLock } from "@/main/services/activity-lock";
import { clsRemoteRenameService } from "@/main/services/remote-rename-service";
import { openAppDb } from "@/main/store/app-db";
import { clsJobStore } from "@/main/store/job-store";
import { clsRemoteStore } from "@/main/store/remote-store";
import { createDefaultSettings, createJobDraft } from "@/shared/defaults";
import type { typJobDraft } from "@/shared/schemas/job";
import type { typRemoteConfigRenameInput } from "@/shared/schemas/remote-config";
import { HAS_RCLONE, makeEnv, makeRoot } from "./run-harness";

const { root } = makeRoot("rclonegui-remote-rename-");
const FAKE_SECRET = "fake-secret-mark";
const CONF_PASS = "fake-conf-pass";
const CONF_TEXT = [
    "[old-a]",
    "type = s3",
    "provider = Other",
    "access_key_id = fake-id",
    `secret_access_key = ${FAKE_SECRET}`,
    "endpoint = http://127.0.0.1:9",
    "",
    "[wrap]",
    "type = alias",
    "remote = old-a:dir",
    "",
].join("\n");

let no = 0;

afterEach(() => {
    vi.unstubAllEnvs();
});

afterAll(() => {
    rmSync(root, { recursive: true, force: true });
});

/** 섹션 순서·빈 줄과 무관하게 비교할 수 있는 conf 내용 */
function f_Sections(text: string): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    let cur: string[] = [];
    for (const line of text.split(/\r?\n/).map((l) => l.trim())) {
        const head = /^\[(.*)\]$/.exec(line);
        if (head) {
            cur = [];
            out[head[1]!] = cur;
        } else if (line !== "") cur.push(line);
    }
    for (const lines of Object.values(out)) lines.sort();
    return out;
}

function f_Draft(over: Partial<typJobDraft> = {}): typJobDraft {
    return {
        ...createJobDraft(createDefaultSettings()),
        name: "이름 변경 통합",
        source: join(root, "src"),
        destination: "old-a:dst",
        ...over,
    };
}

async function f_Make() {
    no += 1;
    const dir = join(root, `case-${no}`);
    mkdirSync(dir);
    const conf = join(dir, "rclone.conf");
    writeFileSync(conf, CONF_TEXT);
    const { db } = await openAppDb({ userDataDir: dir });
    onTestFinished(() => db.close());
    const jobs = new clsJobStore({ db, caseInsensitive: () => true });
    await jobs.load();
    const bookmarks = new clsRemoteStore({ db });
    bookmarks.load();
    const logs: string[] = [];
    const f_Log = (m: string, e?: unknown) => logs.push(`${m} ${String(e ?? "")}`);
    const logger = { info: f_Log, warn: f_Log, error: f_Log };
    const rcloneEnv = new clsRcloneEnv({
        getSettings: () => ({
            rclonePath: process.env.RCLONEGUI_TEST_RCLONE ?? null,
            configPath: conf,
        }),
        logger,
        env: { ...process.env, RCLONE_CONFIG: undefined },
    });
    const activity = new clsActivityLock();
    const session = vi.fn<typeof renameRemoteViaConfig>(renameRemoteViaConfig);
    const service = new clsRemoteRenameService({
        rcloneEnv,
        activity,
        db,
        jobs,
        bookmarks,
        features: { clearFeatures: () => undefined },
        compare: { invalidateAll: () => undefined },
        logger,
        renameSession: session,
    });
    const input = async (newName: string): Promise<typRemoteConfigRenameInput> => {
        const p = await service.preview("old-a");
        return {
            name: "old-a",
            newName,
            confirmedJobIds: p.jobs.map((j) => j.id),
            confirmedBookmarkIds: p.bookmarks.map((b) => b.id),
            confirmedDanglingJobIds: [],
            confirmedDanglingBookmarkIds: [],
        };
    };
    return { conf, jobs, bookmarks, logs, rcloneEnv, activity, session, service, input };
}

describe.skipIf(!HAS_RCLONE)("remote 이름 변경 (실제 rclone, 임시 설정)", () => {
    it("이름을 바꾸고 비밀 값·다른 remote는 그대로, 작업·북마크는 새 이름을 가리킨다 (AC-1)", async () => {
        const h = await f_Make();
        const sync = await h.jobs.create(
            f_Draft({ mode: "sync", destination: "old-a:/abs", backupDir: "old-a:/bak" }),
        );
        const copy = await h.jobs.create(
            f_Draft({ mode: "copy", destination: "wrap:x", backupDir: "old-a:rel" }),
        );
        h.bookmarks.create({ alias: "b", remoteName: "old-a", basePath: "x" });
        const preview = await h.service.preview("old-a");
        expect(preview.wrappingRemotes).toEqual([{ name: "wrap", type: "alias" }]);
        expect(preview.wrappingUnknown).toBe(false);

        await expect(h.service.rename(await h.input("new-a"))).resolves.toEqual({
            name: "new-a",
            updatedJobs: 2,
            updatedBookmarks: 1,
        });

        const before = f_Sections(CONF_TEXT);
        expect(f_Sections(readFileSync(h.conf, "utf8"))).toEqual({
            "new-a": before["old-a"],
            wrap: before.wrap,
        });
        expect(h.jobs.get(sync.id)).toMatchObject({
            destination: "new-a:/abs",
            backupDir: "new-a:/bak",
        });
        expect(h.jobs.get(copy.id)).toMatchObject({
            destination: "wrap:x",
            backupDir: "new-a:rel",
        });
        expect(h.bookmarks.list()[0]!.path).toBe("new-a:x");
        // 끝난 뒤의 감지 결과에 새 이름이 있고 잠금이 풀려 있다
        expect((await h.rcloneEnv.detect()).remotes).toEqual(["new-a", "wrap"]);
        h.activity.beginExclusive()();
        const result = await h.session.mock.results[0]!.value;
        expect(result).toMatchObject({ outcome: "completed", closed: true });
        expect(h.logs.join("\n")).not.toMatch(/fake-secret-mark|old-a|new-a|rclone\.conf/);
    });

    it("이미 있는 이름은 시작 전에 막고, 검사 뒤에 생겨 rclone이 다시 물으면 conf가 그대로다 (AC-3)", async () => {
        const h = await f_Make();
        await expect(h.service.rename(await h.input("wrap"))).rejects.toMatchObject({
            code: "REMOTE_NAME_INVALID",
        });
        expect(h.session).not.toHaveBeenCalled();

        const job = await h.jobs.create(f_Draft());
        const input = await h.input("new-a");
        const added = `${CONF_TEXT}\n[new-a]\ntype = memory\n`;
        h.session.mockImplementationOnce((opts) => {
            writeFileSync(h.conf, added);
            return renameRemoteViaConfig(opts);
        });
        await expect(h.service.rename(input)).rejects.toMatchObject({ code: "RCLONE_FAILED" });
        expect(await h.session.mock.results[0]!.value).toMatchObject({
            stage: "menuBack",
            outcome: "unexpectedPrompt",
            newNameSent: true,
            closed: true,
        });
        expect(readFileSync(h.conf, "utf8")).toBe(added);
        expect(h.jobs.get(job.id).destination).toBe("old-a:dst");
        h.activity.beginExclusive()();
    });

    it("암호화 conf: 암호가 없으면 시작하지 않고, 있으면 바뀌고 암호화가 유지된다 (AC-11)", async () => {
        const h = await f_Make();
        // config encryption 명령은 1.65.0에 없어 준비에는 PATH의 rclone을 쓴다
        const set = spawnSync("rclone", ["config", "encryption", "set", "--config", h.conf], {
            shell: false,
            windowsHide: true,
            encoding: "utf8",
            env: { ...process.env, RCLONE_CONFIG_PASS: CONF_PASS },
            input: `${CONF_PASS}\n${CONF_PASS}\n`,
        });
        const encrypted = readFileSync(h.conf, "utf8");
        expect({ status: set.status, ok: encrypted.includes("RCLONE_ENCRYPT_V0") }).toEqual({
            status: 0,
            ok: true,
        });
        const input: typRemoteConfigRenameInput = {
            name: "old-a",
            newName: "new-a",
            confirmedJobIds: [],
            confirmedBookmarkIds: [],
            confirmedDanglingJobIds: [],
            confirmedDanglingBookmarkIds: [],
        };
        vi.stubEnv("RCLONE_CONFIG_PASS", undefined);
        vi.stubEnv("RCLONE_PASSWORD_COMMAND", undefined);
        await expect(h.service.rename(input)).rejects.toMatchObject({ code: "RCLONE_FAILED" });
        expect(h.session).not.toHaveBeenCalled();
        expect(readFileSync(h.conf, "utf8")).toBe(encrypted);

        vi.stubEnv("RCLONE_CONFIG_PASS", CONF_PASS);
        await expect(h.service.rename(input)).resolves.toMatchObject({ name: "new-a" });
        expect(readFileSync(h.conf, "utf8")).toContain("RCLONE_ENCRYPT_V0");
        expect(await h.rcloneEnv.listRemotesAt(h.conf)).toEqual(["new-a", "wrap"]);

        // detached로 띄워도 암호 명령이 동작한다
        vi.stubEnv("RCLONE_CONFIG_PASS", undefined);
        vi.stubEnv("RCLONE_PASSWORD_COMMAND", `cmd.exe /c echo ${CONF_PASS}`);
        const back = { ...input, name: "new-a", newName: "new-b" };
        await expect(h.service.rename(back)).resolves.toMatchObject({ name: "new-b" });
        expect(readFileSync(h.conf, "utf8")).toContain("RCLONE_ENCRYPT_V0");
    });

    it("DB 갱신이 실패하면 실제 rclone으로 옛 이름을 되돌린다 (AC-8)", async () => {
        const h = await f_Make();
        const job = await h.jobs.create(f_Draft());
        h.bookmarks.create({ alias: "b", remoteName: "old-a", basePath: "" });
        const input = await h.input("new-a");
        vi.spyOn(h.bookmarks, "writeRemoteRename").mockImplementationOnce(() => {
            throw new Error("쓰기 실패");
        });
        await expect(h.service.rename(input)).rejects.toMatchObject({
            code: "STORE_ERROR",
            message: expect.stringContaining("되돌렸"),
        });
        expect(h.session).toHaveBeenCalledTimes(2);
        expect(f_Sections(readFileSync(h.conf, "utf8"))).toEqual(f_Sections(CONF_TEXT));
        expect(h.jobs.get(job.id)).toEqual(job);
        expect(h.bookmarks.list()[0]!.remoteName).toBe("old-a");
        h.activity.beginExclusive()();
    });

    it("새 이름을 가리키는 끊긴 작업이 있으면 동의해야 바뀌고, 그 작업은 그대로다 (AC-21)", async () => {
        const h = await f_Make();
        const dangling = await h.jobs.create(f_Draft({ destination: "new-a:x" }));
        const input = await h.input("new-a");
        await expect(h.service.rename(input)).rejects.toMatchObject({ code: "CONFIRM_REQUIRED" });
        expect(h.session).not.toHaveBeenCalled();
        expect(readFileSync(h.conf, "utf8")).toBe(CONF_TEXT);

        const refs = (await h.service.preview("old-a")).danglingRefs;
        expect(refs.map((d) => [d.remoteName, d.jobs.map((j) => j.id)])).toEqual([
            ["new-a", [dangling.id]],
        ]);
        await h.service.rename({ ...input, confirmedDanglingJobIds: [dangling.id] });
        expect((await h.rcloneEnv.detect()).remotes).toContain("new-a");
        expect(h.jobs.get(dangling.id)).toEqual(dangling);
    });

    it("동의한 끊긴 작업은 이름을 바꾸기 전의 비교 토큰으로 실행할 수 없다", async () => {
        const dir = join(root, "stale-plan");
        const conf = join(dir, "rclone.conf");
        for (const d of ["first/sub", "second/sub", "dst"]) {
            mkdirSync(join(dir, d), { recursive: true });
        }
        writeFileSync(join(dir, "first/sub", "a.txt"), "first");
        writeFileSync(join(dir, "second/sub", "a.txt"), "second");
        const f_Alias = (name: string, target: string) =>
            `[${name}]\ntype = alias\nremote = ${join(dir, target)}\n\n`;
        const oldA = f_Alias("old-a", "second");
        writeFileSync(conf, oldA + f_Alias("new-a", "first"));
        const env = await makeEnv({
            root: dir,
            conf,
            source: "new-a:sub",
            destination: join(dir, "dst"),
            mode: "copy",
        });
        const { planToken } = await env.compare.run(env.job.id);
        // 앱 밖에서 new-a가 지워져 작업이 끊긴 상태
        writeFileSync(conf, oldA);
        const service = new clsRemoteRenameService({
            rcloneEnv: env.rcloneEnv,
            activity: env.activity,
            db: env.db,
            jobs: env.jobs,
            bookmarks: new clsRemoteStore({ db: env.db }),
            features: { clearFeatures: () => undefined },
            compare: env.compare,
            logger: { info: () => undefined, warn: () => undefined, error: () => undefined },
        });
        await service.rename({
            name: "old-a",
            newName: "new-a",
            confirmedJobIds: [],
            confirmedBookmarkIds: [],
            confirmedDanglingJobIds: [env.job.id],
            confirmedDanglingBookmarkIds: [],
        });
        // 작업이 그대로라 rev로는 걸러지지 않는다
        expect(env.jobs.get(env.job.id).rev).toBe(env.job.rev);
        await expect(
            env.runs.start({ jobId: env.job.id, dryRun: false, planToken, confirmedDeletes: 0 }),
        ).rejects.toMatchObject({ code: "PLAN_REQUIRED" });
        expect(readdirSync(join(dir, "dst"))).toEqual([]);
    });
});
