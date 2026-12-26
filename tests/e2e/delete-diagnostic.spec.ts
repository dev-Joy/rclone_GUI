/**
 * sync 삭제 잔류 진단 안내·폴더 삭제 수 E2E (INT-20261213-214800 AC-4 / T-05).
 * 임시 원본·대상 폴더와 임시 userData만 쓰고, 실제 rclone이 없으면 건너뛴다.
 * 사전 확인을 끈 sync 작업에서 비교 뒤 대상에 파일을 추가해 --max-delete 한도 초과(exit 7)를 유도하고,
 * 실행 화면(#run-delete-diagnostic·삭제 폴더 통계)과 이력 상세 모달(폴더 삭제 계획·#history-delete-diagnostic)이
 * 콘솔 오류 없이 표시되는지 확인한다.
 * 제외 파일이 든 대상 전용 폴더는 지워지지 않으므로, 완료 상태를 유지한 채 남은 폴더 안내가
 * 토스트·실행 화면·이력에 보이는지 확인한다(INT-20261225-220518 AC-06).
 *
 * @author dev-Joy 2026-12-14
 */

// ========== External imports ==========
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";

// ========== Internal imports ==========
import {
    createJob,
    dismissToasts,
    expectNoConsoleErrors,
    HAS_RCLONE,
    jobEditor,
    launchApp,
    waitCompareIdle,
    waitForApp,
} from "./app-harness";

const JOB_NAME = "E2E 삭제 잔류 안내";
const OLD = new Date("2026-01-01T00:00:00Z");

function f_File(path: string, text: string): void {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    utimesSync(path, OLD, OLD);
}

let root = "";
let source = "";
let destination = "";

test.beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "rclonegui-e2e-deldiag-"));
    source = join(root, "source");
    destination = join(root, "destination");
    f_File(join(source, "keep.txt"), "keep");
    f_File(join(destination, "keep.txt"), "keep");
    f_File(join(destination, "extra.txt"), "delete me");
    mkdirSync(join(destination, "stale-dir"), { recursive: true });
});

test.afterAll(() => {
    rmSync(root, { recursive: true, force: true });
});

test("사전 확인 끈 sync에서 삭제 한도 초과 시 실행·이력 화면에 삭제 잔류 안내와 폴더 삭제 수가 표시된다", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 삭제 잔류 안내 E2E를 건너뜁니다.");

    const harness = await launchApp({ root });
    try {
        const { page } = harness;
        await waitForApp(page);
        await createJob(page, {
            name: JOB_NAME,
            source,
            destination,
            mode: "sync",
            scope: "all",
        });

        // 사전 확인을 꺼서 비교 뒤 추가된 파일이 --max-delete 1 한도에 걸리도록 한다
        await page.locator("#job-open-edit").click();
        const editor = jobEditor(page);
        await expect(editor).toBeVisible();
        await editor.getByText("고급 옵션", { exact: true }).click();
        await editor.locator("#job-preflight").uncheck();
        await editor.getByRole("button", { name: "저장", exact: true }).click();
        await expect(page.getByText("작업을 저장했습니다.").last()).toBeVisible();
        await expect(editor).toBeHidden();
        await dismissToasts(page);

        const workspace = page.locator("section[aria-labelledby='job-title']");
        const sync = workspace.locator("#job-sync");
        await workspace.locator("#job-compare").click();
        await waitCompareIdle(page);
        await expect(sync).toBeEnabled();

        // 비교 후 대상 폴더에 파일 1개를 추가해 --max-delete 1 초과(exit 7) 유도
        f_File(join(destination, "late.txt"), "exceed max delete");

        await sync.click();
        const confirm = page.getByRole("dialog", { name: "동기화 실행 (삭제 포함)" });
        await expect(confirm).toBeVisible();
        await confirm.locator("#delete-confirm-ack").check();
        // 대상 파일 2개 중 1개(50%)라 대량 삭제 확인도 필요하다
        await confirm.locator("#delete-confirm-large").check();
        await confirm.getByRole("button", { name: "1개 삭제 포함 실행", exact: true }).click();

        const runPanel = page.locator("#job-run-panel");
        const runDiag = runPanel.locator("#run-delete-diagnostic");
        await expect(runDiag).toBeVisible({ timeout: 60_000 });
        await expect(runDiag).toContainText("삭제 안전 한도");
        await expect(runDiag).toContainText("남았습니다");
        await expect(runPanel.getByText("삭제 폴더", { exact: true })).toBeVisible();
        expect(existsSync(join(destination, "stale-dir"))).toBe(true);

        // 이력 탭 → 상세 모달에서 계획 폴더 삭제 수와 삭제 잔류 안내 확인
        await dismissToasts(page);
        await workspace.locator("#job-open-history").click();
        const history = page.getByRole("table", { name: "실행 이력" });
        await expect(history).toBeVisible();
        await history
            .locator("tbody tr")
            .first()
            .getByRole("button", { name: "정보", exact: true })
            .click();

        const detail = page.getByRole("dialog", { name: "실행 기록" });
        await expect(detail).toBeVisible();
        await expect(detail).toContainText("폴더 삭제 1");
        const historyDiag = detail.locator("#history-delete-diagnostic");
        await expect(historyDiag).toBeVisible();
        await expect(historyDiag).toContainText("삭제 안전 한도");
        await expect(historyDiag).toContainText("남았습니다");
        await expect(detail.getByText("삭제 폴더", { exact: true })).toBeVisible();
        await detail.getByRole("button", { name: "닫기", exact: true }).last().click();
        await expect(detail).toBeHidden();

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});

test("제외 파일이 든 폴더가 남으면 동기화 완료와 함께 남은 폴더 안내가 실행·이력 화면에 표시된다", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 남은 폴더 안내 E2E를 건너뜁니다.");

    const caseRoot = join(root, "residual");
    const src = join(caseRoot, "source");
    const dst = join(caseRoot, "destination");
    f_File(join(src, "keep.txt"), "keep");
    f_File(join(dst, "keep.txt"), "keep");
    // node_modules/**는 새 작업의 기본 제외 패턴이다
    f_File(join(dst, "old", "node_modules", "x.js"), "x");

    const harness = await launchApp({ root: caseRoot });
    try {
        const { page } = harness;
        await waitForApp(page);
        // 범위 기본값(전체)을 그대로 쓴다
        await createJob(page, {
            name: "E2E 남은 폴더 안내",
            source: src,
            destination: dst,
            mode: "sync",
        });
        await dismissToasts(page);

        const workspace = page.locator("section[aria-labelledby='job-title']");
        const sync = workspace.locator("#job-sync");
        await workspace.locator("#job-compare").click();
        await waitCompareIdle(page);
        await expect(sync).toBeEnabled();
        await sync.click();
        const confirm = page.getByRole("dialog", { name: "동기화 실행 (삭제 포함)" });
        await expect(confirm).toBeVisible();
        await confirm.locator("#delete-confirm-ack").check();
        await confirm.getByRole("button", { name: /삭제 포함 실행$/ }).click();

        const runPanel = page.locator("#job-run-panel");
        await expect(runPanel.getByText("동기화 완료", { exact: true })).toBeVisible({
            timeout: 60_000,
        });
        const runDiag = runPanel.locator("#run-delete-diagnostic");
        await expect(runDiag).toContainText("비어 있지 않은 폴더 1개");
        await expect(runDiag).toContainText("제외 패턴에 맞는 파일");
        await expect(
            page.getByText(/^비어 있지 않은 폴더 1개가 지워지지 않고 대상에 남았습니다/),
        ).toBeVisible();
        expect(existsSync(join(dst, "old", "node_modules", "x.js"))).toBe(true);

        await dismissToasts(page);
        await workspace.locator("#job-open-history").click();
        const history = page.getByRole("table", { name: "실행 이력" });
        await expect(history).toBeVisible();
        await history
            .locator("tbody tr")
            .first()
            .getByRole("button", { name: "정보", exact: true })
            .click();
        const detail = page.getByRole("dialog", { name: "실행 기록" });
        await expect(detail).toContainText("동기화 완료");
        await expect(detail.locator("#history-delete-diagnostic")).toContainText(
            "비어 있지 않은 폴더 1개",
        );
        await detail.getByRole("button", { name: "닫기", exact: true }).last().click();

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});
