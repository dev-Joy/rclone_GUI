/**
 * 비교 결과 유효 시간(TTL) 기본값·하단 안내·만료 배너 [설정 열기] 포커스 E2E (INT-20261225-220516).
 * 임시 원본·대상 폴더와 임시 userData만 쓰고, 비교 시나리오는 실제 rclone이 없으면 건너뛴다.
 *
 * @author dev-Joy 2026-12-26
 */

// ========== External imports ==========
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";

// ========== Internal imports ==========
import {
    closeSettings,
    createJob,
    dismissToasts,
    expectNoConsoleErrors,
    HAS_RCLONE,
    jobEditor,
    launchApp,
    openSettings,
    settingsDialog,
    waitCompareIdle,
    waitForApp,
} from "./app-harness";

const JOB_NAME = "E2E 비교 유효 시간";

function f_File(path: string, text: string): void {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
}

let root = "";
let source = "";
let destination = "";

test.beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "rclonegui-e2e-ttl-"));
    source = join(root, "source");
    destination = join(root, "destination");
    f_File(join(source, "a.txt"), "hello");
    mkdirSync(destination, { recursive: true });
});

test.afterAll(() => {
    rmSync(root, { recursive: true, force: true });
});

test("신규 프로필 설정에서 비교 결과 유효 시간 기본값이 30분이고 완료 시점 기준 힌트가 보인다", async () => {
    const harness = await launchApp();
    try {
        const { page } = harness;
        await waitForApp(page);

        const dialog = await openSettings(page);
        const input = dialog.locator("#settings-safety-compareMaxAgeMinutes");
        await expect(input).toHaveValue("30");
        await expect(dialog.locator("#settings-safety-compareMaxAgeMinutes-desc")).toContainText(
            "비교 완료 후 이 시간이 지난 결과로는 실행할 수 없습니다(비교에 걸린 시간은 제외). 1~1440분",
        );

        await closeSettings(page);
        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});

test("비교 유효 시간 표시·만료 배너 [설정 열기] 포커스·유효 시간 상향 즉시 재유효화·rev 변경 배너 분리", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 비교 유효 시간 E2E를 건너뜁니다.");

    const harness = await launchApp({ root });
    try {
        const { page } = harness;
        await waitForApp(page);
        await page.clock.install();

        await createJob(page, { name: JOB_NAME, source, destination });
        await dismissToasts(page);

        const workspace = page.locator("section[aria-labelledby='job-title']");
        const footer = workspace.locator("footer");
        const staleBanner = workspace.locator('[data-kind="stale"]');
        const sync = workspace.locator("#job-sync");

        await workspace.locator("#job-compare").click();
        await waitCompareIdle(page);

        await expect(footer).toContainText("비교 완료 후 30분 유효");
        await expect(staleBanner).toHaveCount(0);
        await expect(sync).toBeEnabled();

        // 31분 경과: 시간 만료 배너와 [설정 열기] 버튼 노출, 동기화 단추 비활성
        await page.clock.fastForward(31 * 60_000);
        await expect(staleBanner).toBeVisible();
        await expect(staleBanner).toContainText(
            /비교 완료 후 \d+분이 지났습니다\(유효 시간 30분\)/,
        );
        const openSettingsBtn = staleBanner.getByRole("button", { name: "설정 열기", exact: true });
        await expect(openSettingsBtn).toBeVisible();
        await expect(sync).toBeDisabled();

        // 상단 막대 "설정"(exact: true) 셀렉터와 충돌하지 않아야 한다
        await expect(page.getByRole("button", { name: "설정", exact: true })).toHaveCount(1);

        // 배너 [설정 열기] 클릭 → 설정 모달이 열리고 유효 시간 입력에 포커스된다
        await openSettingsBtn.click();
        const dialog = settingsDialog(page);
        await expect(dialog).toBeVisible();
        const ttlInput = dialog.locator("#settings-safety-compareMaxAgeMinutes");
        await expect(ttlInput).toBeFocused();

        // 유효 시간을 60분으로 늘려 저장하면 재비교 없이 즉시 유효해진다
        await ttlInput.fill("60");
        await dialog.getByRole("button", { name: "설정 저장", exact: true }).click();
        await expect(dialog).toBeHidden();
        await expect(staleBanner).toHaveCount(0);
        await expect(footer).toContainText("비교 완료 후 60분 유효");
        await expect(sync).toBeEnabled();

        await dismissToasts(page);

        // 일반 설정 버튼으로 다시 열면 포커스가 남아 있지 않아야 한다
        const normalDialog = await openSettings(page);
        await expect(
            normalDialog.locator("#settings-safety-compareMaxAgeMinutes"),
        ).not.toBeFocused();
        await closeSettings(page);

        // 작업 설정(rev) 변경으로 낡은 배너에는 [설정 열기] 버튼이 나오지 않는다
        await workspace.locator("#job-open-edit").click();
        const editor = jobEditor(page);
        await expect(editor).toBeVisible();
        await editor.locator("#job-notes").fill("메모 변경으로 rev 증가");
        await editor.getByRole("button", { name: "저장", exact: true }).click();
        await expect(editor).toBeHidden();

        await expect(staleBanner).toBeVisible();
        await expect(staleBanner).toContainText("작업 설정이 바뀌었습니다. 다시 비교하세요.");
        await expect(
            staleBanner.getByRole("button", { name: "설정 열기", exact: true }),
        ).toHaveCount(0);

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});
