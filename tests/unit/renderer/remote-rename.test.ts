/**
 * remote 이름 변경 화면의 판정과 store 호출 (INT-20261228-131814 AC-12·14·21).
 *
 * @author dev-Joy 2026-12-28
 */

// ========== External imports ==========
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ========== Internal imports ==========
import {
    danglingRefFor,
    isFinalRenameError,
    renameCountText,
    renameNameIssue,
    toRenameInput,
} from "@/lib/remote-rename-view";
import type { typRemoteConfigRenameInput } from "@/shared/schemas/remote-config";
import type { itfRemoteRenamePreview } from "@/shared/types/remote-config";
import { useRemoteConfigStore } from "@/stores/remote-config-store";
import { createFakeApi, fakeUuid, type itfFakeApi } from "./fake-api";

const PREVIEW: itfRemoteRenamePreview = {
    jobs: [{ id: fakeUuid(1), name: "작업", autoSync: "app" }],
    bookmarks: [{ id: fakeUuid(2), alias: "북마크" }],
    caseMismatchCount: 0,
    otherConfigJobs: 0,
    wrappingRemotes: [],
    wrappingUnknown: false,
    danglingRefs: [
        {
            remoteName: "new-a",
            jobs: [{ id: fakeUuid(3), name: "끊긴 작업", autoSync: "os" }],
            bookmarks: [{ id: fakeUuid(4), alias: "끊긴 북마크" }],
        },
        { remoteName: "other", jobs: [], bookmarks: [] },
    ],
};

const INPUT: typRemoteConfigRenameInput = {
    name: "old-a",
    newName: "new-a",
    confirmedJobIds: [fakeUuid(1)],
    confirmedBookmarkIds: [fakeUuid(2)],
    confirmedDanglingJobIds: [fakeUuid(3)],
    confirmedDanglingBookmarkIds: [fakeUuid(4)],
};

describe("remote-rename-view", () => {
    it("입력 전에는 오류가 없고, 숫자뿐인 옛 이름은 바로 이유를 보인다", () => {
        expect(renameNameIssue("old-a", "", ["old-a"])).toBeNull();
        expect(renameNameIssue("12", "", ["12"])).toContain("숫자로만 된 이름");
        expect(renameNameIssue("old-a", "new-a", ["old-a"])).toBeNull();
        expect(renameNameIssue("old-a", "TAKEN", ["old-a", "taken"])).toContain("이미 있습니다");
    });

    it("끊긴 참조는 대소문자까지 같은 이름만 고른다", () => {
        expect(danglingRefFor(PREVIEW, "new-a")?.jobs).toHaveLength(1);
        expect(danglingRefFor(PREVIEW, "New-A")).toBeNull();
        expect(danglingRefFor(PREVIEW, "new-ab")).toBeNull();
        expect(danglingRefFor(PREVIEW, "other")).toBeNull();
    });

    it("보여 준 목록 그대로 확인 목록을 만들고, 끊긴 참조가 없으면 빈 배열이다", () => {
        expect(toRenameInput("old-a", "new-a", PREVIEW)).toEqual(INPUT);
        expect(toRenameInput("old-a", "free", PREVIEW)).toMatchObject({
            confirmedJobIds: [fakeUuid(1)],
            confirmedDanglingJobIds: [],
            confirmedDanglingBookmarkIds: [],
        });
    });

    it("수 문구와 다시 시도할 수 없는 오류", () => {
        expect(renameCountText(2, 1)).toBe("작업 2개·북마크 1개");
        expect(renameCountText(0, 3)).toBe("북마크 3개");
        expect(renameCountText(0, 0)).toBeNull();
        expect(isFinalRenameError("RCLONE_FAILED")).toBe(true);
        expect(isFinalRenameError("STORE_ERROR")).toBe(true);
        expect(isFinalRenameError("BUSY")).toBe(false);
        expect(isFinalRenameError("CONFIRM_REQUIRED")).toBe(false);
    });
});

describe("remote-config-store 이름 변경", () => {
    let fake: itfFakeApi;
    let calls: string[];

    beforeEach(() => {
        useRemoteConfigStore.setState(useRemoteConfigStore.getInitialState(), true);
        fake = createFakeApi();
        calls = [];
        const fail = (name: string) => () => {
            calls.push(name);
            return Promise.resolve({
                ok: false as const,
                error: { code: "INTERNAL" as const, message: "x" },
            });
        };
        // 다시 불러오기가 실패해도 이름 변경 결과는 그대로 돌려줘야 한다
        fake.api.rclone.detect = fail("detect");
        fake.api.remotes.list = fail("remotes");
        fake.api.jobs.list = fail("jobs");
        vi.stubGlobal("window", { rclonegui: fake.api });
    });
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("성공하면 입력을 그대로 보내고 remote 목록·북마크·작업을 다시 불러온다", async () => {
        const rename = vi.fn<typeof fake.api.remoteConfig.rename>(() => {
            expect(useRemoteConfigStore.getState().renaming).toBe(true);
            calls.push("rename");
            return Promise.resolve({
                ok: true as const,
                data: { name: "new-a", updatedJobs: 1, updatedBookmarks: 1 },
            });
        });
        fake.api.remoteConfig.rename = rename;
        const r = await useRemoteConfigStore.getState().rename(INPUT);
        expect(r).toMatchObject({ ok: true, data: { name: "new-a" } });
        expect(rename).toHaveBeenCalledWith(INPUT);
        expect(calls[0]).toBe("rename");
        expect(calls.slice(1).toSorted()).toEqual(["detect", "jobs", "remotes"]);
        expect(useRemoteConfigStore.getState().renaming).toBe(false);
    });

    it("실패해도 문구를 그대로 돌려주고 다시 불러온다. IPC 예외는 INTERNAL이다", async () => {
        fake.api.remoteConfig.rename = () =>
            Promise.resolve({
                ok: false,
                error: { code: "RCLONE_FAILED", message: "복구 안내" },
            });
        const r = await useRemoteConfigStore.getState().rename(INPUT);
        expect(r).toEqual({ ok: false, error: { code: "RCLONE_FAILED", message: "복구 안내" } });
        expect(calls.toSorted()).toEqual(["detect", "jobs", "remotes"]);

        fake.api.remoteConfig.rename = () => Promise.reject(new Error("끊김"));
        const broken = await useRemoteConfigStore.getState().rename(INPUT);
        expect(broken).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
        expect(useRemoteConfigStore.getState().renaming).toBe(false);
    });

    it("미리 보기는 이름만 넘기고 결과를 그대로 돌려준다", async () => {
        const preview = vi.fn<typeof fake.api.remoteConfig.renamePreview>(() =>
            Promise.resolve({ ok: true, data: PREVIEW }),
        );
        fake.api.remoteConfig.renamePreview = preview;
        const r = await useRemoteConfigStore.getState().renamePreview("old-a");
        expect(preview).toHaveBeenCalledWith({ name: "old-a" });
        expect(r).toEqual({ ok: true, data: PREVIEW });
    });
});
