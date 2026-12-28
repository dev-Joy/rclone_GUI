/**
 * 앱에서 remote 추가·수정·삭제 E2E (INT-006 T-06, AC-14)와 이름 변경 E2E (INT-20261228-131814 AC-14·17·21).
 * 임시 userData·임시 rclone.conf만 쓰고 실제 remote 설정은 건드리지 않는다.
 * 설정·remote 편집 창은 모두 모달이므로 각 대화상자를 이름으로 좁혀 고른다.
 * rclone이 없으면 이유와 함께 건너뛴다.
 *
 * @author dev-Joy 2026-11-03
 */

// ========== External imports ==========
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// ========== Internal imports ==========
import {
    closeSettings,
    createJob,
    dismissToasts,
    expectNoConsoleErrors,
    HAS_RCLONE,
    launchApp,
    openJob,
    openSettings,
    preparePaths,
    waitForApp,
} from "./app-harness";

test("설정에서 remote를 추가하고 수정한 뒤 삭제한다", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 remote 설정 E2E를 건너뜁니다.");
    const paths = preparePaths();
    mkdirSync(join(paths.root, "data"), { recursive: true });
    const harness = await launchApp({ root: paths.root });
    try {
        const { page } = harness;
        await waitForApp(page);
        const settings = await openSettings(page);
        await expect(settings.getByText("로그 보관 일수")).toBeVisible();

        // 추가: alias 종류 고르기 → 이름·remote 값
        await expect(page.locator("#remote-config-add")).toBeEnabled({ timeout: 30_000 });
        await page.locator("#remote-config-add").click();
        let dialog = page.getByRole("dialog", { name: "리모트 추가" });
        await dialog.locator("#remote-config-search").fill("alias");
        await dialog
            .getByRole("button", { name: /^alias/ })
            .first()
            .click();
        await dialog.locator("#remote-config-name").fill("it-e2e-alias");
        await dialog.locator("#remote-option-remote").fill(join(paths.root, "data"));
        await dialog.locator("#remote-config-save").click();
        await expect(page.getByText("remote ‘it-e2e-alias’을 추가했습니다.")).toBeVisible();
        const panel = page.locator('section[aria-labelledby="remote-config-title"]');
        await expect(panel.getByText("it-e2e-alias:", { exact: true })).toBeVisible();
        // 설정 모달이 열려 있는 동안에는 알림을 닫을 수 없다(문서가 inert) — 모달 안 조작은 알림의 영향을 받지 않는다

        // 수정: 이름은 읽기 전용, remote 값은 채워져 있다
        await page.getByRole("button", { name: "it-e2e-alias 수정" }).click();
        dialog = page.getByRole("dialog", { name: "리모트 수정" });
        await expect(dialog.locator("#remote-option-remote")).toHaveValue(join(paths.root, "data"));
        await dialog.locator("#remote-option-remote").fill(join(paths.root, "data", "sub"));
        await dialog.locator("#remote-config-save").click();
        await expect(page.getByText("리모트 설정을 저장했습니다.")).toBeVisible();

        // 삭제: 참조 수를 보여 주고 확인하면 목록에서 사라진다
        await page.getByRole("button", { name: "it-e2e-alias 삭제" }).click();
        dialog = page.getByRole("dialog", { name: "리모트 삭제" });
        await expect(dialog.getByText("작업 0개")).toBeVisible();
        await dialog.getByRole("button", { name: "리모트 삭제" }).click();
        await expect(page.getByText("remote ‘it-e2e-alias’을 삭제했습니다.")).toBeVisible();
        await expect(panel.getByText("it-e2e-alias:", { exact: true })).toHaveCount(0);

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});

test("설정에서 remote 이름을 바꾸면 작업·북마크도 새 이름으로 바뀐다", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 remote 이름 변경 E2E를 건너뜁니다.");
    const paths = preparePaths();
    const data = join(paths.root, "data");
    mkdirSync(join(data, "base"), { recursive: true });
    // 테스트 준비용 설정 파일. 앱 코드는 이 파일을 읽지 않고 경로만 --config로 넘긴다
    writeFileSync(
        paths.conf,
        `[old-a]\ntype = alias\nremote = ${data}\n\n[taken]\ntype = alias\nremote = old-a:base\n`,
    );
    const harness = await launchApp({ root: paths.root });
    try {
        const { page } = harness;
        await waitForApp(page);
        await createJob(page, {
            name: "따라 바뀔 작업",
            source: "old-a:base",
            destination: join(paths.root, "dst1"),
        });
        // new-a는 아직 없는 remote라 끊긴 작업이다
        await createJob(page, {
            name: "끊긴 작업",
            source: "new-a:base",
            destination: join(paths.root, "dst2"),
        });
        await dismissToasts(page);

        const settings = await openSettings(page);
        await expect(page.locator("#remote-bookmark-add")).toBeEnabled({ timeout: 30_000 });
        await page.locator("#remote-bookmark-add").click();
        const bookmark = page.getByRole("dialog", { name: "리모트 북마크 추가" });
        await bookmark.locator("#remote-bookmark-alias").fill("따라 바뀔 북마크");
        await bookmark.locator("#remote-bookmark-remote").selectOption("old-a");
        await bookmark.locator("#remote-bookmark-base").fill("base");
        await bookmark.locator("#remote-bookmark-save").click();
        await expect(settings.getByText("old-a:base", { exact: true })).toBeVisible();

        // 옛 이름의 연결 테스트 결과는 이름을 바꾸면 사라진다
        const panel = page.locator('section[aria-labelledby="remote-config-title"]');
        await panel.getByRole("button", { name: "old-a 연결 테스트" }).click();
        await expect(panel.locator('[data-state="ok"]')).toHaveCount(1);

        await panel.getByRole("button", { name: "old-a 이름 변경" }).click();
        const dialog = page.getByRole("dialog", { name: "리모트 이름 변경" });
        const input = dialog.locator("#remote-rename-name");
        const confirm = dialog.locator("#remote-rename-confirm");
        const agree = dialog.locator("#remote-rename-agree");
        await expect(input).toBeFocused();
        const changed = dialog.getByRole("list", { name: "새 이름으로 고칠 항목" });
        await expect(changed.getByText("따라 바뀔 작업")).toBeVisible();
        await expect(changed.getByText("따라 바뀔 북마크")).toBeVisible();
        await expect(changed.getByText("끊긴 작업")).toHaveCount(0);
        await expect(
            dialog.getByText(/taken\(alias\).*새 이름을 이미.*예약을 포함해/),
        ).toBeVisible();
        await expect(confirm).toHaveText("이름 바꾸고 작업 1개·북마크 1개 고치기");
        await expect(confirm).toBeDisabled();

        // 이미 있는 이름·숫자 이름은 바로 막는다
        await input.fill("taken");
        await expect(dialog.getByRole("alert")).toContainText("이미 있습니다");
        await expect(confirm).toBeDisabled();
        await input.fill("123");
        await expect(dialog.getByRole("alert")).toContainText("숫자로만");
        await expect(confirm).toBeDisabled();

        // 새 이름을 이미 가리키는 끊긴 작업이 있으면 따로 동의해야 한다
        await input.fill("new-a");
        const linked = dialog.getByRole("list", { name: "이 리모트에 새로 연결될 항목" });
        await expect(linked.getByText("끊긴 작업")).toBeVisible();
        await expect(confirm).toBeDisabled();
        await agree.check();
        await expect(confirm).toBeEnabled();

        // 새 이름을 바꾸면 동의 칸이 사라지고, 되돌아와도 체크가 풀려 있다
        await input.fill("new-ab");
        await expect(agree).toHaveCount(0);
        await expect(confirm).toBeEnabled();
        await input.fill("new-a");
        await expect(agree).not.toBeChecked();
        await expect(confirm).toBeDisabled();

        await agree.check();
        await confirm.click();
        await expect(dialog).toBeHidden({ timeout: 60_000 });
        await expect(
            page.getByText("remote ‘old-a’의 이름을 ‘new-a’(으)로 바꿨습니다."),
        ).toBeVisible();
        await expect(panel.getByText("new-a:", { exact: true })).toBeVisible();
        await expect(panel.getByText("old-a:", { exact: true })).toHaveCount(0);
        await expect(panel.locator('[data-state="ok"]')).toHaveCount(0);
        await expect(settings.getByText("new-a:base", { exact: true })).toBeVisible();

        await closeSettings(page);
        await dismissToasts(page);
        for (const name of ["따라 바뀔 작업", "끊긴 작업"]) {
            await openJob(page, name);
            const editor = page.getByRole("dialog", { name: "작업 편집" });
            await expect(editor.locator("#job-source")).toHaveValue("new-a:base");
            await editor.getByRole("button", { name: "닫기", exact: true }).click();
            await expect(editor).toBeHidden();
        }

        // 미리 보기가 BUSY로 실패하면 창을 닫지 않고 다시 불러올 수 있다(첫 응답만 가짜로 바꾼다)
        await harness.app.evaluate(({ ipcMain }) => {
            const channel = "remoteConfig:renamePreview";
            let calls = 0;
            ipcMain.removeHandler(channel);
            ipcMain.handle(channel, () => {
                calls += 1;
                if (calls === 1) {
                    return { ok: false, error: { code: "BUSY", message: "다른 작업 중입니다." } };
                }
                return {
                    ok: true,
                    data: {
                        jobs: [],
                        bookmarks: [],
                        caseMismatchCount: 0,
                        otherConfigJobs: 0,
                        wrappingRemotes: [],
                        wrappingUnknown: false,
                        danglingRefs: [],
                    },
                };
            });
        });
        await openSettings(page);
        await panel.getByRole("button", { name: "new-a 이름 변경" }).click();
        await expect(dialog.getByRole("alert")).toHaveText("다른 작업 중입니다.");
        await input.fill("new-b");
        await expect(confirm).toBeDisabled();
        await dialog.getByRole("button", { name: "목록 다시 불러오기" }).click();
        await expect(confirm).toBeEnabled();
        await expect(input).toHaveValue("new-b");
        await expect(dialog.getByRole("alert")).toHaveCount(0);
        await expect(dialog.getByRole("button", { name: "목록 다시 불러오기" })).toHaveCount(0);

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});
