/**
 * 비교 결과 표·트리의 가상 목록(scrollTop·보이는 행 범위) 회귀 확인 E2E (INT-010 회귀).
 * 파일 60개짜리 임시 폴더로 비교해, 스크롤 영역이 생기고 그린 행이 화면 높이에 따라 늘어나며
 * (10행 고정이 아님), 아래로 스크롤하면 창이 따라 움직여 마지막 행이 보이는지 본다.
 * 공용 훅 useVirtualRows의 attachRef 변경이 평면 표·트리에서도 그대로 동작하는지 확인한다.
 * 임시 원본·대상 폴더와 임시 userData만 쓰고, 실제 rclone이 없으면 건너뛴다.
 * renderer 콘솔 오류 0.
 *
 * @author dev-Joy 2026-11-18
 */

// ========== External imports ==========
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test, type Locator } from "@playwright/test";

// ========== Internal imports ==========
import { createJob, expectNoConsoleErrors, HAS_RCLONE, launchApp, waitForApp } from "./app-harness";

const JOB_NAME = "E2E 가상 목록";
const OLD = new Date("2026-01-01T00:00:00Z");
/** 화면보다 긴 목록을 만들 파일 수. 빈 칸 이름은 정렬이 흔들리지 않게 0을 채운다 */
const FILE_COUNT = 60;
const FILE_NAMES = Array.from(
    { length: FILE_COUNT },
    (_, i) => `f${String(i + 1).padStart(2, "0")}.txt`,
);

function f_File(path: string, text: string): void {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    utimesSync(path, OLD, OLD);
}

/** 그 행이 스크롤 영역 안(위·아래 끝 포함)에 그려져 있는가 */
function f_IsInView(row: Locator, grid: Locator): Promise<boolean> {
    return Promise.all([row.boundingBox(), grid.boundingBox()]).then(([rowBox, gridBox]) => {
        if (rowBox === null || gridBox === null) return false;
        return (
            rowBox.y >= gridBox.y - 1 && rowBox.y + rowBox.height <= gridBox.y + gridBox.height + 1
        );
    });
}

let root = "";
let source = "";
let destination = "";

test.beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "rclonegui-e2e-virtual-"));
    source = join(root, "source");
    destination = join(root, "destination");
    for (const name of FILE_NAMES) f_File(join(source, "many", name), `${name}\n`);
    // 비교 결과가 비지 않도록 대상에도 한 파일을 둔다
    f_File(join(destination, "only-dest.txt"), "dest\n");
});

test.afterAll(() => {
    rmSync(root, { recursive: true, force: true });
});

test("표·트리 모두 60행에서 스크롤과 그리는 행 범위가 화면 높이를 따라 움직인다", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 가상 목록 E2E를 건너뜁니다.");

    const harness = await launchApp({ root });
    try {
        const { page } = harness;
        await waitForApp(page);
        await createJob(page, { name: JOB_NAME, source, destination });

        const workspace = page.locator("section[aria-labelledby='job-title']");
        await workspace.locator("#job-compare").click();
        const grid = page.getByRole("region", { name: "비교 결과 목록" });
        await expect(grid).toBeVisible();
        const painted = grid.locator("tbody tr[data-status]");

        // 평면: 추가 60 + 대상만 1 = 61행이라 스크롤이 생긴다
        const metrics = await grid.evaluate((el) => ({
            scrollHeight: el.scrollHeight,
            clientHeight: el.clientHeight,
            scrollTop: el.scrollTop,
        }));
        console.log(
            `[INT-010 virtual flat] scrollHeight=${metrics.scrollHeight} clientHeight=${metrics.clientHeight}`,
        );
        expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);

        // 훅의 effect가 붙은 뒤에는 화면 높이만큼(여유 행 포함) 그린다 — 10행 고정이면 실패한다
        await expect.poll(() => painted.count()).toBeGreaterThan(10);
        const paintedAtTop = await painted.count();
        expect(paintedAtTop).toBeLessThan(FILE_COUNT);
        await expect(painted.filter({ hasText: "f01.txt" })).toHaveCount(1);

        // 아래로 스크롤하면 창이 따라 움직여 마지막 행이 보이고 첫 행은 DOM에서 빠진다
        await grid.evaluate((el) => {
            el.scrollTop = el.scrollHeight;
        });
        // 정렬 순서에 기대지 않고, 맨 아래에 그려진 행이 화면 안에 들어오는지 본다
        await expect.poll(() => grid.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
        await expect.poll(() => f_IsInView(painted.last(), grid)).toBe(true);
        await expect.poll(() => painted.filter({ hasText: "f01.txt" }).count()).toBe(0);
        expect(await painted.count()).toBeLessThan(FILE_COUNT);
        const scrolled = await grid.evaluate((el) => ({
            top: el.scrollTop,
            max: el.scrollHeight - el.clientHeight,
        }));
        console.log(
            `[INT-010 virtual flat] painted=${paintedAtTop} top=${scrolled.top} max=${scrolled.max}`,
        );

        // 트리: 폴더 하나를 펼치면 60행이 되고 같은 성질이 유지된다
        await workspace
            .getByRole("group", { name: "보기 방식" })
            .getByRole("button", { name: "트리" })
            .click();
        await workspace.getByRole("button", { name: "모두 펼치기" }).click();
        await expect.poll(() => painted.count()).toBeGreaterThan(10);
        const treePainted = await painted.count();
        expect(treePainted).toBeLessThan(FILE_COUNT);
        const treeMetrics = await grid.evaluate((el) => ({
            scrollHeight: el.scrollHeight,
            clientHeight: el.clientHeight,
        }));
        console.log(
            `[INT-010 virtual tree] painted=${treePainted} scrollHeight=${treeMetrics.scrollHeight} clientHeight=${treeMetrics.clientHeight}`,
        );
        expect(treeMetrics.scrollHeight).toBeGreaterThan(treeMetrics.clientHeight);

        await grid.evaluate((el) => {
            el.scrollTop = el.scrollHeight;
        });
        await expect.poll(() => grid.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
        await expect.poll(() => f_IsInView(painted.last(), grid)).toBe(true);
        expect(await painted.count()).toBeLessThan(FILE_COUNT);

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});
