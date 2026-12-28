/**
 * 작업 헤더 메뉴와 실행 결과의 ‘다시 비교’ E2E (INT-20261228-212952 AC-6·7·8·9, INT-20261229-065653 AC-1·2).
 * 임시 원본·대상 폴더와 임시 userData만 쓴다. 차단 결과 테스트는 실제 rclone이 없으면 건너뛴다.
 * - 헤더에는 편집과 더 보기만 있고, 복제·삭제는 메뉴에 정해진 순서로 있다(구분선은 키보드 이동에서 빠짐).
 * - 메뉴 → ‘작업 삭제…’ → 확인 창의 취소에 초점 → Esc → 더 보기 단추로 초점이 돌아온다.
 * - 비교 뒤 대상이 바뀌어 막힌 결과에서 ‘다시 비교’로 비교가 시작되고, 성공 결과에는 그 단추가 없다.
 * - ‘다시 비교’를 키보드로 눌러도 초점이 탭 본문에 남고, 그 비교가 실패하면 옛 실행 결과 대신 비교 오류가 보인다.
 * - 그 비교를 키보드로 중지해도 초점이 탭 본문에 남고 이전 실행 결과로 돌아간다(비교 IPC만 가짜로 바꿔 붙잡아 둔다).
 *
 * @author dev-Joy 2026-12-29
 */

// ========== External imports ==========
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test, type ElectronApplication, type Page } from "@playwright/test";

// ========== Internal imports ==========
import {
    createJob,
    dismissToasts,
    expectNoConsoleErrors,
    HAS_RCLONE,
    jobSidebar,
    launchApp,
    settingsDialog,
    waitCompareIdle,
    waitForApp,
} from "./app-harness";

const OLD = new Date("2026-01-01T00:00:00Z");

function f_File(path: string, text: string): void {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    utimesSync(path, OLD, OLD);
}

/** 비교 결과대로 동기화를 실행한다(대상의 절반 이상을 지워 대량 삭제 확인도 필요하다) */
async function f_RunSync(page: Page, deletes: number): Promise<void> {
    await page.locator("#job-sync").click();
    const confirm = page.getByRole("dialog", { name: "동기화 실행 (삭제 포함)" });
    await expect(confirm).toBeVisible();
    await confirm.locator("#delete-confirm-ack").check();
    await confirm.locator("#delete-confirm-large").check();
    await confirm.getByRole("button", { name: `${deletes}개 삭제 포함 실행`, exact: true }).click();
}

/** 비교 → 대상 변경 → 동기화로 막힌 실행 결과를 만들고 알림 창을 닫는다 */
async function f_BlockRun(page: Page): Promise<void> {
    await page.locator("#job-compare").click();
    await waitCompareIdle(page);

    // 비교 뒤 대상에 파일이 늘면 사전 확인이 실행을 막는다
    f_File(join(destination, "late.txt"), "added after compare");
    await f_RunSync(page, 1);
    const drift = page.getByRole("dialog", { name: "비교 뒤 바뀐 파일이 있습니다" });
    await expect(drift).toBeVisible({ timeout: 60_000 });
    await drift.locator("footer").getByRole("button", { name: "닫기", exact: true }).click();
    await expect(drift).toBeHidden();
    await dismissToasts(page);
    await expect(page.locator('#job-run-panel [data-status="blocked"]')).toBeVisible();
}

/**
 * 다음 비교부터 중지를 누를 때까지 끝나지 않게 한다. 실제 비교는 작은 폴더에서 바로 끝나 중지할 틈이 없으므로
 * main의 비교 시작·중지 IPC만 바꾼다(rclone 종료는 통합 테스트가 본다).
 */
async function f_HoldCompare(app: ElectronApplication): Promise<void> {
    await app.evaluate(({ ipcMain }) => {
        let cancel: (() => void) | null = null;
        ipcMain.removeHandler("compare:run");
        ipcMain.handle(
            "compare:run",
            () =>
                new Promise((resolve) => {
                    cancel = () =>
                        resolve({ ok: false, error: { code: "CANCELED", message: "취소" } });
                }),
        );
        ipcMain.removeHandler("compare:cancel");
        ipcMain.handle("compare:cancel", () => {
            cancel?.();
            return { ok: true, data: null };
        });
    });
}

let root = "";
let source = "";
let destination = "";

test.beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "rclonegui-e2e-menu-"));
    source = join(root, "source");
    destination = join(root, "destination");
    f_File(join(source, "keep.txt"), "keep");
    f_File(join(destination, "keep.txt"), "keep");
    f_File(join(destination, "extra.txt"), "delete me");
});

test.afterEach(() => {
    rmSync(root, { recursive: true, force: true });
});

test("복제·삭제는 더 보기 메뉴에 있고, 삭제 확인을 닫으면 초점이 더 보기로 돌아온다", async () => {
    const harness = await launchApp({ root });
    try {
        const { page } = harness;
        await waitForApp(page);
        await createJob(page, { name: "E2E 메뉴", source, destination, mode: "sync" });
        await dismissToasts(page);

        const header = page.locator("section[aria-labelledby='job-title'] > header");
        const more = header.getByRole("button", { name: "작업 더 보기" });
        await expect(header.getByRole("button")).toHaveCount(2);
        await expect(header.getByRole("button", { name: "편집", exact: true })).toBeVisible();
        await expect(page.locator("#job-title")).toHaveCSS("font-size", "18px");

        await more.click();
        const menu = page.getByRole("menu", { name: "작업 더 보기" });
        await expect(menu.getByRole("menuitem")).toHaveText([
            "복제",
            "미리보기 실행",
            "비교 명령 복사",
            "동기화 명령 복사",
            "작업 삭제…",
        ]);
        await expect(menu.getByRole("separator")).toHaveCount(1);

        // 구분선을 건너 바로 앞뒤 항목으로 옮겨 간다
        const beforeLine = menu.getByRole("menuitem", { name: "동기화 명령 복사", exact: true });
        const remove = menu.getByRole("menuitem", { name: "작업 삭제…", exact: true });
        await beforeLine.focus();
        await page.keyboard.press("ArrowDown");
        await expect(remove).toBeFocused();
        await page.keyboard.press("ArrowUp");
        await expect(beforeLine).toBeFocused();

        await remove.click();
        const confirm = page.getByRole("dialog", { name: "작업 삭제" });
        await expect(confirm).toBeVisible();
        await expect(confirm.getByRole("button", { name: "취소", exact: true })).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(confirm).toBeHidden();
        await expect(more).toBeFocused();
        await expect(jobSidebar(page).getByRole("listitem")).toHaveCount(1);

        // 상단 rclone 상태 글자를 누르면 설정이 열린다
        await page.getByRole("button", { name: /^rclone / }).click();
        await expect(settingsDialog(page)).toBeVisible();

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});

test("막힌 실행 결과의 ‘다시 비교’로 비교가 시작되고, 성공 결과에는 단추가 없다", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 차단 결과 E2E를 건너뜁니다.");

    const harness = await launchApp({ root });
    try {
        const { page } = harness;
        await waitForApp(page);
        await createJob(page, { name: "E2E 다시 비교", source, destination, mode: "sync" });
        await dismissToasts(page);
        await f_BlockRun(page);

        const panel = page.locator("#job-run-panel");
        const recompare = page.locator("#run-recompare");
        await expect(recompare).toHaveCount(1);
        await expect(recompare).toBeEnabled();
        // 누른 단추는 사라지지만 초점은 탭 본문에 남는다
        const tabPanel = page.locator("#job-panel-files");
        await recompare.focus();
        await page.keyboard.press("Enter");
        await expect(tabPanel).toBeFocused();
        await waitCompareIdle(page);
        await expect(panel).toHaveCount(0);
        await expect(tabPanel).toBeFocused();
        await expect(page.getByRole("button", { name: /^삭제\s*2/ })).toBeVisible();
        expect(existsSync(join(destination, "extra.txt"))).toBe(true);

        // 새 비교 결과로 실행하면 성공하고, 성공 결과에는 ‘다시 비교’가 없다
        await f_RunSync(page, 2);
        await expect(panel.getByText("동기화 완료", { exact: true })).toBeVisible({
            timeout: 60_000,
        });
        await expect(recompare).toHaveCount(0);

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});

test("‘다시 비교’가 실패하면 옛 실행 결과 대신 비교 오류가 보인다", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 비교 실패 E2E를 건너뜁니다.");

    const harness = await launchApp({ root });
    try {
        const { page } = harness;
        await waitForApp(page);
        await createJob(page, { name: "E2E 비교 실패", source, destination, mode: "sync" });
        await dismissToasts(page);
        await f_BlockRun(page);

        // source는 이 테스트만 쓰는 임시 폴더(root) 안에 있다
        rmSync(source, { recursive: true, force: true });
        const tabPanel = page.locator("#job-panel-files");
        await page.locator("#run-recompare").focus();
        await page.keyboard.press("Enter");
        await expect(tabPanel.getByRole("alert")).toContainText("비교하지 못했습니다", {
            timeout: 60_000,
        });
        await expect(page.locator("#job-run-panel")).toHaveCount(0);
        await expect(tabPanel).toBeFocused();
        expect(existsSync(join(destination, "extra.txt"))).toBe(true);

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});

test("‘다시 비교’를 키보드로 중지하면 초점이 탭 본문에 남고 이전 실행 결과가 다시 보인다", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 비교 중지 E2E를 건너뜁니다.");

    const harness = await launchApp({ root });
    try {
        const { page } = harness;
        await waitForApp(page);
        await createJob(page, { name: "E2E 비교 중지", source, destination, mode: "sync" });
        await dismissToasts(page);
        await f_BlockRun(page);
        await f_HoldCompare(harness.app);

        const tabPanel = page.locator("#job-panel-files");
        const blocked = tabPanel.locator('[data-status="blocked"]');
        await page.locator("#run-recompare").focus();
        await page.keyboard.press("Enter");
        const stop = page.locator("#job-stop");
        await expect(stop).toHaveText("비교 중지");
        await expect(blocked).toHaveCount(0);

        await stop.focus();
        await page.keyboard.press("Enter");
        await expect(page.getByText("비교를 중지했습니다.")).toBeVisible();
        await expect(stop).toHaveCount(0);
        await expect(blocked).toBeVisible();
        await expect(page.locator("#run-recompare")).toBeEnabled();
        await expect(tabPanel).toBeFocused();

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});
