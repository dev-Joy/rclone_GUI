/**
 * 상단 막대 자동 실행 기록 모아보기 E2E (INT-20261225-220517). 임시 userData만 쓰고 rclone이 없어도 돈다.
 * 예전 형식(v1 JSON) 작업·이력과 실행 로그 파일을 넣고 띄워(실제 예약 시각을 기다리지 않음) 다음을 확인한다.
 * `자동 기록` 단추 → 모달에 모든 작업의 자동 실행만 표시 → 변경 없음 숨기기·결과·작업 필터 → 상세·로그(전송 로그,
 * 바꿀 것 없음의 안내 문구) → Esc로 상세만 닫힘 → 작업 화면 기록 탭은 그대로, 콘솔 오류 0건.
 * 긴 작업 이름·오류 문구가 있어도 목록·상세 모달이 1280x800·960x640에서 가로로 넘치지 않는지도 본다.
 *
 * @author dev-Joy 2026-12-26
 */

// ========== External imports ==========
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Locator } from "@playwright/test";

// ========== Internal imports ==========
import {
    expectNoConsoleErrors,
    type itfE2EApp,
    launchApp,
    preparePaths,
    selectJob,
    waitForApp,
} from "./app-harness";

// 테스트는 저장소 루트에서 실행한다(app-harness도 process.cwd()를 앱 경로로 쓴다)
const JOBS_FIXTURE = join(process.cwd(), "tests", "fixtures", "store-v1", "jobs.json");
const JOB_A = { jobId: "aaaaaaaa-0000-4000-8000-000000000001", jobName: "이전 작업 가" };
const JOB_B = { jobId: "aaaaaaaa-0000-4000-8000-000000000002", jobName: "이전 작업 나" };
const JOB_GONE = { jobId: "aaaaaaaa-0000-4000-8000-000000000099", jobName: "지운 작업" };
const LOG_FILE = "run-20261226-090000-aaaaaaaa-cccccccc.log";
const LOG_TEXT = "E2E 자동 전송 로그 줄";

const LONG_NAME = "아주 긴 작업 이름 예시 — 분기별 보고서 원본 폴더를 외부 저장소로 보내는 작업";
const LONG_ERROR = `복사하지 못했습니다: sample/${"VeryLongFolderName".repeat(8)}.txt`;
const STATS = {
    bytes: 9876543210,
    totalBytes: 9876543210,
    transfers: 1290,
    totalTransfers: 1290,
    deletes: 7,
    deletedDirs: 1,
    checks: 20000,
    totalChecks: 20000,
    listed: 40000,
    errors: 3,
    speedBps: 1e7,
    etaSeconds: null,
    elapsedMs: 987000,
    fatalError: false,
    lastError: null,
};

let root = "";

/** 이력 1건. n이 클수록 나중 실행 */
function f_Record(n: number, over: Record<string, unknown>): Record<string, unknown> {
    const at = `2026-12-26T00:0${n}:00.000Z`;
    return {
        id: `cccccccc-0000-4000-8000-00000000000${n}`,
        ...JOB_A,
        mode: "copy",
        dryRun: false,
        trigger: "scheduler",
        status: "success",
        phase: "finalizing",
        startedAt: at,
        finishedAt: at,
        durationMs: 1000,
        plan: null,
        preflight: null,
        stats: null,
        exitCode: null,
        pid: null,
        error: null,
        logFile: null,
        ...over,
    };
}

/** 두 창 크기에서 가로 넘침이 없고, dialog 자신은 세로로도 스크롤되지 않는지(스크롤바 이중 방지) 본다 */
async function f_ExpectFits(harness: itfE2EApp, dialog: Locator): Promise<void> {
    for (const [width, height] of [
        [960, 640],
        [1280, 800],
    ] as const) {
        await harness.app.evaluate(
            ({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0]?.setSize(s.width, s.height),
            { width, height },
        );
        // 화면 배율에 따라 1px쯤 어긋날 수 있다
        const widthGap = () =>
            harness.page.evaluate(
                (w) => Math.abs((globalThis as unknown as { outerWidth: number }).outerWidth - w),
                width,
            );
        await expect.poll(widthGap, { message: "창 크기" }).toBeLessThanOrEqual(2);
        const overflow = () =>
            dialog.evaluate((el) => {
                const boxes = [
                    el,
                    el.querySelector(".zbcModalContent"),
                    el.querySelector("table")?.parentElement,
                ];
                return {
                    x: boxes.map((b) => (b ? Math.max(0, b.scrollWidth - b.clientWidth) : 0)),
                    dialogY: Math.max(0, el.scrollHeight - el.clientHeight),
                };
            });
        await expect
            .poll(overflow, { message: `${width}x${height} 넘침` })
            .toEqual({ x: [0, 0, 0], dialogY: 0 });
    }
}

test.beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "rclonegui-e2e-autohist-"));
    const { userData } = preparePaths(root);
    copyFileSync(JOBS_FIXTURE, join(userData, "jobs.json"));
    // 최신순으로 저장한다
    const records = [
        f_Record(5, { trigger: "manual" }),
        f_Record(4, { ...JOB_GONE, status: "noop" }),
        f_Record(3, { ...JOB_B, trigger: "os-scheduler", status: "noop" }),
        f_Record(2, {
            jobName: LONG_NAME,
            status: "failed",
            stats: STATS,
            durationMs: 3987000,
            exitCode: 1,
            error: { code: "INTERNAL", message: LONG_ERROR },
            logFile: LOG_FILE,
        }),
        f_Record(1, { status: "noop" }),
    ];
    writeFileSync(join(userData, "history.json"), JSON.stringify({ version: 1, records }));
    writeFileSync(join(userData, "logs", LOG_FILE), `${LOG_TEXT}\n`.repeat(40));
});

test.afterAll(() => {
    rmSync(root, { recursive: true, force: true });
});

test("자동 기록 모달: 모아보기·필터·상세 로그, 기록 탭은 그대로", async () => {
    const harness = await launchApp({ root });
    try {
        const { page } = harness;
        await waitForApp(page);

        // 작업 화면 기록 탭을 먼저 열어 바꿀 것 없음만 거르고, 나중에 그대로인지 본다
        await selectJob(page, JOB_A.jobName);
        await page.locator("#job-open-history").click();
        const tabRows = page.getByRole("table", { name: "실행 이력" }).locator("tbody tr");
        await expect(tabRows).toHaveCount(3);
        await page.locator("#history-status").selectOption("noop");
        await expect(tabRows).toHaveCount(1);

        // 예약이 하나도 없어도 단추를 쓸 수 있다
        await expect(page.getByText("예약된 자동 실행 없음")).toBeVisible();
        await page.getByRole("button", { name: "자동 기록", exact: true }).click();
        const modal = page.getByRole("dialog", { name: "자동 실행 기록" });
        await expect(modal).toBeVisible();
        const rows = modal.getByRole("table", { name: "자동 실행 기록" }).locator("tbody tr");
        await expect(rows).toHaveCount(4);
        await expect(rows.nth(0)).toContainText(JOB_GONE.jobName);
        await expect(rows.nth(1)).toContainText(JOB_B.jobName);
        await expect(rows.nth(1)).toContainText("Windows 예약");
        await expect(rows.nth(1)).toContainText("바꿀 것 없음");
        await expect(modal.getByText("4건 / 전체 4건")).toBeVisible();
        await expect(modal.locator("#auto-history-job")).toContainText("지운 작업 (삭제됨)");

        await expect(rows.nth(2).getByTitle(LONG_ERROR).last()).toBeVisible();
        await f_ExpectFits(harness, modal);

        // 변경 없음 숨기기 ↔ 결과 ‘바꿀 것 없음’은 서로 맞춘다
        const hideNoop = modal.locator("#auto-history-hide-noop");
        await expect(hideNoop).not.toBeChecked();
        await hideNoop.check();
        await expect(rows).toHaveCount(1);
        await expect(modal.getByText("변경 없음 3건 숨김", { exact: false })).toBeVisible();
        await modal.locator("#auto-history-status").selectOption("noop");
        await expect(hideNoop).not.toBeChecked();
        await expect(rows).toHaveCount(3);
        await modal.locator("#auto-history-job").selectOption(JOB_B.jobId);
        await expect(rows).toHaveCount(1);
        await modal.locator("#auto-history-job").selectOption("all");
        await modal.locator("#auto-history-status").selectOption("all");
        await expect(rows).toHaveCount(4);

        // 전송한 실행: 로그 내용 → Esc는 상세만 닫는다
        const detail = page.getByRole("dialog", { name: "실행 기록", exact: true });
        await rows.nth(2).getByRole("button", { name: "상세·로그" }).click();
        await expect(detail).toBeVisible();
        await expect(detail).toContainText(LOG_TEXT);
        await f_ExpectFits(harness, detail);
        await page.keyboard.press("Escape");
        await expect(detail).toBeHidden();
        await expect(modal).toBeVisible();

        // 바꿀 것 없음: 오류 없이 안내 문구
        await rows.nth(1).getByRole("button", { name: "상세·로그" }).click();
        await expect(detail).toContainText("rclone을 실행하지 않아 실행 로그가 없습니다.");
        await expect(detail.getByRole("alert")).toHaveCount(0);
        await detail.getByRole("button", { name: "닫기", exact: true }).last().click();
        await expect(detail).toBeHidden();
        await expect(modal).toBeVisible();

        await page.keyboard.press("Escape");
        await expect(modal).toBeHidden();
        await expect(page.locator("#history-status")).toHaveValue("noop");
        await expect(tabRows).toHaveCount(1);

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close({ keepFiles: true });
    }
});
