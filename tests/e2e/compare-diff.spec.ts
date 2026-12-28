/**
 * 비교 결과 파일 내용 비교(diff) 모달 E2E (INT-009 AC-1~AC-3, INT-010 AC-1~AC-3·AC-5·AC-6·AC-8).
 * 임시 원본·대상 폴더와 임시 userData만 쓰고, 실제 rclone이 없으면 건너뛴다.
 * 파일 행 더블클릭·파일 줄 메뉴로 모달을 열어 좌우 2열·요약·한쪽 미리보기를 보고,
 * 같음 행 메뉴에서는 항목이 비활성인지 확인한다.
 * 차이가 두 곳인 파일로 툴바·Alt+↑/↓·위치 막대·하단 비교를 확인하고 모달 크기를 잰다.
 * 40줄 파일로 아래쪽 차이로 이동했을 때 스크롤·보이는 행·하단 줄 번호를 확인하고(AC-5·AC-6·FR-6·FR-7),
 * 비-diff 분기(한쪽 미리보기)에는 빗금이 없는지 확인한다(FR-12).
 * 길이가 다른 줄이 섞인 파일로 좌우 패널 정렬·본문 글자 강조·머리글·가로 스크롤을 잰다(INT-20261228-124122).
 * 전체 경로는 임시 폴더라도 로그에 출력하지 않는다.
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

const JOB_NAME = "E2E 파일 내용 비교";
const NAV_JOB_NAME = "E2E 차이 이동";
const LONG_JOB_NAME = "E2E 긴 파일 차이 이동";
const OLD = new Date("2026-01-01T00:00:00Z");
const WIDE_JOB_NAME = "E2E 좌우 패널";
const SCROLL_JOB_NAME = "E2E 가로 스크롤";
const DIFF_TITLE = /원본·대상 내용 비교/;
const PLAN_TITLE = /원본·대상 내용 비교: plan\.txt/;
const LONG_TITLE = /원본·대상 내용 비교: long\.txt/;
const WIDE_TITLE = /원본·대상 내용 비교: wide\.txt/;
const MENU_ITEM = "원본·대상 내용 비교";
const COUNTS_TEXT = /\d+줄 추가, \d+줄 삭제, \d+줄 변경/;

/** 긴 파일 픽스처: 40줄이고 20·38번째 줄이 다르다(중간·끝쪽 차이) */
const LONG_LINES = Array.from({ length: 40 }, (_, i) => `row ${String(i + 1).padStart(2, "0")}`);
const LONG_CHANGED = new Set([20, 38]);
const LONG_SOURCE_TEXT = `${LONG_LINES.join("\n")}\n`;
const LONG_DEST_TEXT = `${LONG_LINES.map((line, i) =>
    LONG_CHANGED.has(i + 1) ? `${line} changed` : line,
).join("\n")}\n`;

/**
 * 좌우 패널 픽스처: 길이가 제각각인 줄(탭·한글, 공백 수만 다른 줄, 대상에만 있는 줄)을 앞에 두고,
 * 가장 긴 줄은 열었을 때 보이지 않는 맨 아래에 둔다. 양쪽 크기는 다르다
 */
const WIDE_FILLER = Array.from({ length: 80 }, (_, i) => `line ${i + 1}`);
const WIDE_LONGEST = `\t한글 ${"0123456789".repeat(40)} 끝`;
const WIDE_SOURCE_TEXT = `${[
    "short",
    "value = old;",
    "a b",
    "\t탭과 한글이 있는 조금 더 긴 줄",
    ...WIDE_FILLER,
    WIDE_LONGEST,
].join("\n")}\n`;
const WIDE_DEST_TEXT = `${[
    "short",
    "value = newer;",
    "a   b",
    "\t탭과 한글이 있는 조금 더 긴 줄",
    "only in destination",
    ...WIDE_FILLER,
    WIDE_LONGEST,
].join("\n")}\n`;

function f_File(path: string, text: string): void {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    utimesSync(path, OLD, OLD);
}

/** 그 행이 스크롤 영역 안(위·아래 끝 포함)에 그려져 있는가. 가상 목록은 스크롤 뒤 늦게 그리므로 poll로 확인한다 */
async function f_IsInGridView(row: Locator, grid: Locator): Promise<boolean> {
    const [rowBox, gridBox] = await Promise.all([row.boundingBox(), grid.boundingBox()]);
    if (rowBox === null || gridBox === null) return false;
    return rowBox.y >= gridBox.y - 1 && rowBox.y + rowBox.height <= gridBox.y + gridBox.height + 1;
}

/** 화면에 그려진 요소의 위치·크기. 없으면 실패시킨다 */
async function f_Box(target: Locator) {
    const box = await target.boundingBox();
    if (box === null) throw new Error("요소 위치를 재지 못했습니다");
    return box;
}

/** 계산된 글자색 */
function f_Color(target: Locator): Promise<string> {
    return target.evaluate((el) => {
        const win = globalThis as unknown as {
            getComputedStyle: (node: unknown) => { color: string };
        };
        return win.getComputedStyle(el).color;
    });
}

function f_Pad(n: number): string {
    return String(n).padStart(2, "0");
}

/** 머리글 수정 시각과 같은 로컬 "YYYY-MM-DD HH:mm:ss" */
function f_LocalText(date: Date): string {
    const day = [date.getFullYear(), f_Pad(date.getMonth() + 1), f_Pad(date.getDate())].join("-");
    const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(f_Pad).join(":");
    return `${day} ${time}`;
}

let root = "";
let source = "";
let destination = "";

test.beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "rclonegui-e2e-diff-"));
    source = join(root, "source");
    destination = join(root, "destination");
    f_File(join(source, "a.txt"), "one\ntwo\nthree\n");
    f_File(join(destination, "a.txt"), "one\nTWO\nthree\nfour\n");
    // 차이 묶음이 두 곳인 파일 — 차이 이동·위치 막대·하단 비교 확인용
    // (비교 엔진은 크기가 같으면 수정 시각으로 판정하므로 두 쪽 크기를 다르게 둔다)
    f_File(join(source, "plan.txt"), "a\nb\nc\nd\ne\n");
    f_File(join(destination, "plan.txt"), "a\nB\nc\nd\nEE\n");
    f_File(join(source, "only-src.txt"), "only in source\n");
    f_File(join(source, "same.txt"), "same\n");
    f_File(join(destination, "same.txt"), "same\n");
    // 40줄 파일 — 아래쪽 차이로 이동했을 때 스크롤·보이는 행·하단 줄 번호 확인용(양쪽 크기를 다르게 둔다)
    f_File(join(source, "long.txt"), LONG_SOURCE_TEXT);
    f_File(join(destination, "long.txt"), LONG_DEST_TEXT);
    f_File(join(source, "wide.txt"), WIDE_SOURCE_TEXT);
    f_File(join(destination, "wide.txt"), WIDE_DEST_TEXT);
});

test.afterAll(() => {
    rmSync(root, { recursive: true, force: true });
});

test("파일 행에서 내용 비교를 열고 한쪽 미리보기·비활성 항목을 확인한다", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 내용 비교 E2E를 건너뜁니다.");

    const harness = await launchApp({ root });
    try {
        const { page } = harness;
        await waitForApp(page);
        await createJob(page, { name: JOB_NAME, source, destination });

        const workspace = page.locator("section[aria-labelledby='job-title']");
        const rows = page.locator("tbody tr[data-status]");
        const aRow = rows.filter({ hasText: "a.txt" });
        const sameRow = rows.filter({ hasText: "same.txt" });
        const onlyRow = rows.filter({ hasText: "only-src.txt" });

        await workspace.locator("#job-compare").click();
        await expect(page.getByRole("region", { name: "비교 결과 목록" })).toBeVisible();
        await expect(aRow).toHaveCount(1);

        // AC-1: 더블클릭 → 좌우 2열·요약 줄·바뀐 줄 텍스트
        await aRow.dblclick();
        const dialog = page.getByRole("dialog", { name: DIFF_TITLE });
        await expect(dialog).toBeVisible();
        // 첫 차이 묶음이 자동 선택되어 하단 비교에도 같은 글자가 있으므로 좌우 줄 영역으로 좁힌다
        const grid = dialog.locator("[aria-label='줄 비교']");
        await expect(dialog.getByText("원본", { exact: true })).toBeVisible();
        await expect(dialog.getByText("대상", { exact: true })).toBeVisible();
        await expect(dialog.getByText(COUNTS_TEXT)).toBeVisible();
        await expect(grid.getByText("two", { exact: true })).toBeVisible();
        await expect(grid.getByText("TWO", { exact: true })).toBeVisible();
        await expect(grid.getByText("four", { exact: true })).toBeVisible();
        // AC-4: 한쪽에만 있는 줄(insert)의 빈 칸은 빗금 배경이다
        const emptyCell = grid.locator("[data-tone='empty']").first();
        await expect(emptyCell).toBeVisible();
        await expect(emptyCell).toHaveCSS("background-image", /repeating-linear-gradient/);
        await dialog.getByRole("button", { name: "닫기" }).click();
        await expect(dialog).toBeHidden();

        // AC-2: 줄 메뉴 → 같은 모달
        await aRow.click({ button: "right" });
        const menu = page.getByRole("menu", { name: "파일 메뉴" });
        await expect(menu).toBeVisible();
        const diffItem = menu.getByRole("menuitem", { name: MENU_ITEM });
        await expect(diffItem).toBeEnabled();
        await diffItem.click();
        await expect(dialog).toBeVisible();
        await dialog.getByRole("button", { name: "닫기" }).click();
        await expect(dialog).toBeHidden();

        // AC-2: 같음 행은 칩을 켜야 보이고, 메뉴 항목이 비활성이며 이유를 title로 보인다
        await workspace.getByRole("button", { name: /^같음\s*1/ }).click();
        await expect(sameRow).toHaveCount(1);
        await sameRow.click({ button: "right" });
        await expect(menu).toBeVisible();
        const disabledItem = menu.getByRole("menuitem", { name: MENU_ITEM });
        await expect(disabledItem).toBeDisabled();
        await expect(disabledItem).toHaveAttribute("title", "같은 파일이라 비교할 내용이 없음");
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();

        // AC-3: 원본에만 있는 파일 → 왼쪽만 내용, 오른쪽에 대상에 없음 문구
        await onlyRow.dblclick();
        await expect(dialog).toBeVisible();
        await expect(dialog.getByText("only in source", { exact: true })).toBeVisible();
        await expect(
            dialog.getByText("대상에 없음 — 복사하면 새로 복사됨", { exact: true }),
        ).toBeVisible();
        // FR-12: 빗금은 diff 전용이다 — 한쪽 미리보기의 빈 칸에는 빗금이 없다(INT-009 표시 그대로)
        const previewGrid = dialog.locator("[aria-label='줄 비교']");
        const previewEmpty = previewGrid.locator("[data-tone='empty']").first();
        await expect(previewEmpty).toBeVisible();
        await expect(previewEmpty).toHaveCSS("background-image", "none");
        // INT-20261228-124122 AC-8·AC-11: 없는 쪽 머리글은 "파일 없음"이고, 좌우 패널 너비가 같다
        await expect(dialog.locator("[data-header='right']")).toContainText("파일 없음");
        await expect(dialog.locator("[data-header='left']")).not.toContainText("파일 없음");
        const previewLeft = await f_Box(previewGrid.locator("[data-side='left']").first());
        const previewRight = await f_Box(previewGrid.locator("[data-side='right']").first());
        expect(Math.abs(previewLeft.width - previewRight.width)).toBeLessThanOrEqual(1);
        // AC-12: 비-diff 분기의 상태 표시줄은 텍스트로 읽은 쪽 인코딩만 보인다
        await expect(dialog.getByText("인코딩: 원본 UTF-8", { exact: true })).toBeVisible();
        await expect(dialog.getByText(/차이 \d+곳/)).toHaveCount(0);
        await dialog.getByRole("button", { name: "닫기" }).click();
        await expect(dialog).toBeHidden();

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        // 픽스처 폴더를 뒤 테스트와 함께 쓰므로 임시 폴더는 afterAll에서 지운다
        await harness.close({ keepFiles: true });
    }
});

test("차이가 두 곳인 파일에서 툴바·키보드 이동·위치 막대·하단 비교를 확인한다", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 내용 비교 E2E를 건너뜁니다.");

    // 앞 테스트의 작업·설정이 섞이지 않도록 이 테스트는 임시 userData를 따로 만든다(픽스처 폴더는 공유)
    const harness = await launchApp();
    try {
        const { page } = harness;
        await waitForApp(page);
        await createJob(page, { name: NAV_JOB_NAME, source, destination });

        const workspace = page.locator("section[aria-labelledby='job-title']");
        const rows = page.locator("tbody tr[data-status]");
        await workspace.locator("#job-compare").click();
        await expect(page.getByRole("region", { name: "비교 결과 목록" })).toBeVisible();

        const planRow = rows.filter({ hasText: "plan.txt" });
        await expect(planRow).toHaveCount(1);
        await planRow.dblclick();

        const dialog = page.getByRole("dialog", { name: PLAN_TITLE });
        await expect(dialog).toBeVisible();
        const grid = dialog.locator("[aria-label='줄 비교']");
        const selected = grid.locator("[data-selected='true']");
        const prev = dialog.getByRole("button", { name: "이전 차이" });
        const next = dialog.getByRole("button", { name: "다음 차이" });
        const marker = dialog.getByRole("button", { name: "차이 위치 막대" });

        // AC-8: 머리글·줄 수 문구는 그대로다
        await expect(dialog.getByText("원본", { exact: true })).toBeVisible();
        await expect(dialog.getByText("대상", { exact: true })).toBeVisible();
        await expect(dialog.getByText(COUNTS_TEXT)).toBeVisible();
        // NFR-1: 읽기 전용 — 닫기·이전·다음·위치 막대 네 단추뿐이다(편집·복사·저장 없음)
        await expect(dialog.getByRole("button")).toHaveCount(4);

        // AC-2: 열면 첫 차이 묶음을 자동 선택하고 "차이 2곳 중 1"을 보인다
        await expect(dialog.getByText("차이 2곳 중 1", { exact: true })).toBeVisible();
        await expect(selected).toHaveCount(1);
        await expect(selected).toContainText("b");
        await expect(prev).toBeDisabled();
        await expect(next).toBeEnabled();

        // AC-5: 선택한 변경 줄은 하단 두 줄로 보이고 다른 글자만 mark로 강조된다
        await expect(dialog.locator("mark")).toHaveCount(2);

        // AC-2: 다음 차이 → 2. 마지막 묶음에서는 다음 차이가 비활성이다
        await next.click();
        await expect(dialog.getByText("차이 2곳 중 2", { exact: true })).toBeVisible();
        await expect(selected).toContainText("e");
        await expect(next).toBeDisabled();
        await expect(prev).toBeEnabled();

        // AC-2: 이전 차이 → 1
        await prev.click();
        await expect(dialog.getByText("차이 2곳 중 1", { exact: true })).toBeVisible();

        // AC-3: Alt+↓/↑도 같은 이동을 한다
        await page.keyboard.press("Alt+ArrowDown");
        await expect(dialog.getByText("차이 2곳 중 2", { exact: true })).toBeVisible();
        await page.keyboard.press("Alt+ArrowUp");
        await expect(dialog.getByText("차이 2곳 중 1", { exact: true })).toBeVisible();

        // AC-3: ↓/↑는 한 줄 이동 — 묶음 사이 같음 줄에서는 번호가 없고 강조도 없다
        await page.keyboard.press("ArrowDown");
        await expect(selected).toContainText("c");
        await expect(dialog.getByText("차이 2곳 중 -", { exact: true })).toBeVisible();
        await expect(dialog.locator("mark")).toHaveCount(0);
        await page.keyboard.press("ArrowUp");
        await expect(selected).toContainText("b");
        await expect(dialog.getByText("차이 2곳 중 1", { exact: true })).toBeVisible();

        // AC-6: 위치 막대는 차이 묶음 수만큼 표시를 그린다
        await expect(marker.locator("[data-marker]")).toHaveCount(2);
        // AC-6: 막대 아래쪽을 누르면 아래쪽 묶음을 고른다
        const markerBox = await marker.boundingBox();
        if (markerBox === null) throw new Error("위치 막대 크기를 재지 못했습니다");
        await marker.click({ position: { x: 4, y: Math.max(markerBox.height - 3, 1) } });
        await expect(dialog.getByText("차이 2곳 중 2", { exact: true })).toBeVisible();

        // AC-1: 모달은 창 폭 - 32px·창 높이 - 48px을 채우고, 하단 비교·상태 표시줄이 잘리지 않는다
        const viewport = await page.evaluate(() => {
            const win = globalThis as unknown as { innerWidth: number; innerHeight: number };
            return { w: win.innerWidth, h: win.innerHeight };
        });
        const dialogBox = await dialog.boundingBox();
        const gridBox = await grid.boundingBox();
        const markBox = await dialog.locator("mark").first().boundingBox();
        const metaBox = await dialog.getByText(COUNTS_TEXT).boundingBox();
        if (dialogBox === null || gridBox === null || markBox === null || metaBox === null) {
            throw new Error("모달 레이아웃을 재지 못했습니다");
        }
        const metaBottom = metaBox.y + metaBox.height - dialogBox.y;
        console.log(
            `[INT-010 layout] viewport=${viewport.w}x${viewport.h}` +
                ` dialog=${dialogBox.width.toFixed(1)}x${dialogBox.height.toFixed(1)}` +
                ` grid=${gridBox.width.toFixed(1)}x${gridBox.height.toFixed(1)}` +
                ` marker=${markerBox.width.toFixed(1)}x${markerBox.height.toFixed(1)}` +
                ` markTop=${(markBox.y - dialogBox.y).toFixed(1)}` +
                ` metaBottom=${metaBottom.toFixed(1)}`,
        );
        expect(dialogBox.width).toBeGreaterThanOrEqual(viewport.w - 32 - 2);
        expect(dialogBox.height).toBeGreaterThanOrEqual(viewport.h - 48 - 4);
        expect(gridBox.height).toBeGreaterThan(120);
        expect(markerBox.height).toBeGreaterThanOrEqual(gridBox.height - 2);
        // 하단 비교는 좌우 영역 아래에, 상태 표시줄은 그 아래에 있으며 둘 다 모달 안에 들어온다
        expect(markBox.y).toBeGreaterThanOrEqual(gridBox.y + gridBox.height - 1);
        expect(metaBox.y).toBeGreaterThanOrEqual(markBox.y + markBox.height - 1);
        expect(metaBox.y + metaBox.height).toBeLessThanOrEqual(dialogBox.y + dialogBox.height + 1);
        // INT-20261228-124122 AC-12: 상태 표시줄에 선택 줄·쪽별 인코딩도 함께 보인다
        await expect(dialog.getByText("선택 줄: 원본 5 · 대상 5", { exact: true })).toBeVisible();
        await expect(
            dialog.getByText("인코딩: 원본 UTF-8 · 대상 UTF-8", { exact: true }),
        ).toBeVisible();

        await dialog.getByRole("button", { name: "닫기" }).click();
        await expect(dialog).toBeHidden();

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});

test("긴 파일에서 아래쪽 차이로 이동하면 그 행이 보이게 스크롤되고 하단 줄 번호가 맞는다", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 내용 비교 E2E를 건너뜁니다.");

    const harness = await launchApp();
    try {
        const { page } = harness;
        await waitForApp(page);
        await createJob(page, { name: LONG_JOB_NAME, source, destination });

        const workspace = page.locator("section[aria-labelledby='job-title']");
        const rows = page.locator("tbody tr[data-status]");
        await workspace.locator("#job-compare").click();
        await expect(page.getByRole("region", { name: "비교 결과 목록" })).toBeVisible();

        const longRow = rows.filter({ hasText: "long.txt" });
        await expect(longRow).toHaveCount(1);
        await longRow.dblclick();

        const dialog = page.getByRole("dialog", { name: LONG_TITLE });
        await expect(dialog).toBeVisible();
        const grid = dialog.locator("[aria-label='줄 비교']");
        const selected = grid.locator("[data-selected='true']");
        const footer = dialog.getByRole("region", { name: "선택한 줄 비교" });
        const footerLines = footer.locator("div");
        const marker = dialog.getByRole("button", { name: "차이 위치 막대" });

        // 열면 첫 차이(20번째 줄)를 고르고, 40줄이라 보이는 영역보다 길어 스크롤이 생긴다
        await expect(dialog.getByText("차이 2곳 중 1", { exact: true })).toBeVisible();
        await expect(selected).toContainText("row 20 changed");
        expect(await grid.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);

        // AC-5: 하단 비교의 줄 번호는 선택한 행의 좌우 줄 번호와 같다
        await expect(footerLines.nth(0).locator("span").first()).toHaveText("20");
        await expect(footerLines.nth(1).locator("span").first()).toHaveText("20");

        // FR-6·FR-7: Alt+↓로 아래쪽 차이(38번째 줄)로 가면 scrollTop이 내려가고 그 행이 보인다
        await page.keyboard.press("Alt+ArrowDown");
        await expect(dialog.getByText("차이 2곳 중 2", { exact: true })).toBeVisible();
        await expect(selected).toContainText("row 38 changed");
        await expect.poll(() => grid.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
        await expect.poll(() => f_IsInGridView(selected, grid)).toBe(true);
        await expect(footerLines.nth(0).locator("span").first()).toHaveText("38");
        await expect(footerLines.nth(1).locator("span").first()).toHaveText("38");

        // AC-6: 위치 막대 아래쪽을 누르면 마지막 줄을 고르고 역시 스크롤된 상태에서 보인다
        const markerBox = await marker.boundingBox();
        if (markerBox === null) throw new Error("위치 막대 크기를 재지 못했습니다");
        await marker.click({ position: { x: 4, y: Math.max(markerBox.height - 3, 1) } });
        await expect(footerLines.nth(0).locator("span").first()).toHaveText("40");
        await expect.poll(() => grid.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
        await expect.poll(() => f_IsInGridView(selected, grid)).toBe(true);

        const scrollInfo = await grid.evaluate((el) => ({
            top: el.scrollTop,
            max: el.scrollHeight - el.clientHeight,
        }));
        console.log(`[INT-010 scroll] top=${scrollInfo.top} max=${scrollInfo.max}`);

        await dialog.getByRole("button", { name: "닫기" }).click();
        await expect(dialog).toBeHidden();

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});

test("좌우 패널이 나란하고 본문의 다른 글자만 강조되며 머리글에 전체 경로·수정 시각이 보인다", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 내용 비교 E2E를 건너뜁니다.");

    const harness = await launchApp();
    try {
        const { page } = harness;
        await waitForApp(page);
        await createJob(page, { name: WIDE_JOB_NAME, source, destination });

        const workspace = page.locator("section[aria-labelledby='job-title']");
        const rows = page.locator("tbody tr[data-status]");
        await workspace.locator("#job-compare").click();
        await expect(page.getByRole("region", { name: "비교 결과 목록" })).toBeVisible();

        await rows.filter({ hasText: "wide.txt" }).dblclick();
        const dialog = page.getByRole("dialog", { name: WIDE_TITLE });
        await expect(dialog).toBeVisible();
        const grid = dialog.locator("[aria-label='줄 비교']");
        const leftCells = grid.locator("[data-side='left']");
        const rightCells = grid.locator("[data-side='right']");
        await expect(dialog.getByText("차이 2곳 중 1", { exact: true })).toBeVisible();

        // AC-4: 길이가 다른 줄에서도 오른쪽 칸의 시작 x가 같고, 좌우 패널 너비가 같다
        const firstLeft = await f_Box(leftCells.first());
        const firstRight = await f_Box(rightCells.first());
        for (let i = 0; i < 6; i++) {
            const leftBox = await f_Box(leftCells.nth(i));
            const rightBox = await f_Box(rightCells.nth(i));
            expect(Math.abs(leftBox.x - firstLeft.x)).toBeLessThanOrEqual(1);
            expect(Math.abs(rightBox.x - firstRight.x)).toBeLessThanOrEqual(1);
            expect(Math.abs(rightBox.width - leftBox.width)).toBeLessThanOrEqual(1);
            expect(leftBox.height).toBe(22);
        }

        // AC-1: 변경 줄은 다른 글자만, 한쪽에만 있는 줄은 전체가 빨간 글자다. 본문에는 mark가 없다
        const danger = await f_Color(dialog.locator("mark").first());
        const normal = await f_Color(dialog);
        expect(danger).not.toBe(normal);
        const changedCell = rightCells.nth(1);
        await expect(changedCell).toHaveText("value = newer;");
        const changedPart = changedCell.locator("[data-diff='true']").first();
        await expect(changedPart).toHaveCSS("color", danger);
        await expect(changedCell.getByText("value = ", { exact: true })).toHaveCSS("color", normal);
        const insertCell = rightCells.nth(4);
        await expect(insertCell).toHaveAttribute("data-tone", "insert");
        await expect(insertCell.getByText("only in destination")).toHaveCSS("color", danger);
        await expect(rightCells.first().getByText("short")).toHaveCSS("color", normal);
        await expect(grid.locator("mark")).toHaveCount(0);

        // AC-2: 공백 수만 다른 줄은 다른 공백에 밑줄이 있다
        const spacePart = rightCells.nth(2).locator("[data-ws='true']");
        await expect(spacePart).toHaveCount(1);
        await expect(spacePart).toHaveCSS("box-shadow", /inset/);
        await expect(changedCell.locator("[data-ws]")).toHaveCount(0);

        // AC-8: 머리글에 쪽별 전체 경로(title 포함)와 수정 시각이 보이고 패널과 나란하다
        for (const [side, folder] of [
            ["left", source],
            ["right", destination],
        ] as const) {
            const head = dialog.locator(`[data-header='${side}']`);
            const pathText = head.locator("[title]");
            const matches = await pathText.evaluate(
                (el, full) => el.textContent === full && el.getAttribute("title") === full,
                join(folder, "wide.txt"),
            );
            // 실패해도 경로가 로그에 남지 않도록 참·거짓만 단언한다
            expect(matches).toBe(true);
            await expect(head.getByText(f_LocalText(OLD), { exact: true })).toBeVisible();
            const headBox = await f_Box(head);
            const panel = grid.locator(`[data-side='${side}']`).first().locator("..");
            const panelBox = await f_Box(panel);
            expect(Math.abs(headBox.x - panelBox.x)).toBeLessThanOrEqual(1);
            expect(Math.abs(headBox.width - panelBox.width)).toBeLessThanOrEqual(1);
        }

        await dialog.getByRole("button", { name: "닫기" }).click();
        await expect(dialog).toBeHidden();

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});

test("가로로 스크롤하면 좌우 글자가 함께 움직이고 줄 번호와 범위는 그대로다", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 내용 비교 E2E를 건너뜁니다.");

    const harness = await launchApp();
    try {
        const { page } = harness;
        await waitForApp(page);
        await createJob(page, { name: SCROLL_JOB_NAME, source, destination });

        const workspace = page.locator("section[aria-labelledby='job-title']");
        const rows = page.locator("tbody tr[data-status]");
        await workspace.locator("#job-compare").click();
        await expect(page.getByRole("region", { name: "비교 결과 목록" })).toBeVisible();

        // AC-6: 짧은 줄만 있는 파일은 가로 스크롤이 없다
        await rows.filter({ hasText: "plan.txt" }).dblclick();
        const planDialog = page.getByRole("dialog", { name: PLAN_TITLE });
        const planGrid = planDialog.locator("[aria-label='줄 비교']");
        await expect(planGrid).toBeVisible();
        expect(await planGrid.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
        await planDialog.getByRole("button", { name: "닫기" }).click();
        await expect(planDialog).toBeHidden();

        await rows.filter({ hasText: "wide.txt" }).dblclick();
        const dialog = page.getByRole("dialog", { name: WIDE_TITLE });
        await expect(dialog).toBeVisible();
        const grid = dialog.locator("[aria-label='줄 비교']");
        const row = grid.locator("[data-selected='true']");
        await expect(row).toHaveCount(1);
        const leftText = row.locator("[data-side='left'] > span");
        const rightText = row.locator("[data-side='right'] > span");
        const leftNo = row.locator("[data-side='left']").locator("..").locator("> span").first();
        const rightNo = row.locator("[data-side='right']").locator("..").locator("> span").first();

        // AC-6: 가장 긴 줄이 화면 밖에 있어도 가로 범위가 잡혀 있다
        const widthAtTop = await grid.evaluate((el) => el.scrollWidth);
        expect(widthAtTop).toBeGreaterThan(await grid.evaluate((el) => el.clientWidth));

        // AC-5: 좌우 글자가 같은 거리만큼 움직이고 줄 번호는 제자리다(글자는 한 프레임 늦게 따라온다)
        const before = {
            left: (await f_Box(leftText)).x,
            right: (await f_Box(rightText)).x,
            leftNo: (await f_Box(leftNo)).x,
            rightNo: (await f_Box(rightNo)).x,
        };
        await grid.evaluate((el) => {
            el.scrollLeft = 120;
        });
        await expect
            .poll(async () => Math.abs(before.left - (await f_Box(leftText)).x - 120))
            .toBeLessThanOrEqual(1);
        await expect
            .poll(async () => Math.abs(before.right - (await f_Box(rightText)).x - 120))
            .toBeLessThanOrEqual(1);
        expect(Math.abs((await f_Box(leftNo)).x - before.leftNo)).toBeLessThanOrEqual(1);
        expect(Math.abs((await f_Box(rightNo)).x - before.rightNo)).toBeLessThanOrEqual(1);

        // AC-6: 세로로 맨 아래까지 가도 가로 범위가 같고, 가로 끝에서 가장 긴 줄의 끝이 칸 안에 보인다
        await grid.evaluate((el) => {
            el.scrollTop = el.scrollHeight;
            el.scrollLeft = el.scrollWidth;
        });
        const lastCell = grid.locator("[data-side='right']").last();
        await expect(lastCell).toContainText("0123456789 끝");
        expect(await grid.evaluate((el) => el.scrollWidth)).toBe(widthAtTop);
        const f_EndGap = async (): Promise<number> => {
            const [cellBox, textBox] = await Promise.all([
                f_Box(lastCell),
                f_Box(lastCell.locator("> span")),
            ]);
            return cellBox.x + cellBox.width - (textBox.x + textBox.width);
        };
        // 칸 오른쪽 여백(8px)만 남는다. 재는 폭이 모자라면 음수, 남으면 큰 값이 된다
        await expect.poll(f_EndGap).toBeGreaterThanOrEqual(7);
        await expect.poll(f_EndGap).toBeLessThanOrEqual(12);

        await dialog.getByRole("button", { name: "닫기" }).click();
        await expect(dialog).toBeHidden();

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});
