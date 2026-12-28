/**
 * Playwright E2E 공용 도구. 실제 사용자 데이터를 건드리지 않도록 임시 userData·임시 rclone.conf로
 * Electron 앱(out/main/index.js)을 띄우고, 새 작업 저장·재시작에 쓰는 도우미를 제공한다.
 * rclone이 없으면 비교·복사 테스트는 건너뛴다.
 *
 * @author dev-Joy 2026-10-29
 */

// ========== External imports ==========
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
    _electron as electron,
    expect,
    type ElectronApplication,
    type Locator,
    type Page,
} from "@playwright/test";

// ========== 내부 상수 ==========
const RCLONE = process.env.RCLONEGUI_TEST_RCLONE ?? "rclone";
const PROBE = spawnSync(RCLONE, ["version"], {
    shell: false,
    windowsHide: true,
    encoding: "utf8",
});
/** 실제 rclone이 없으면 비교·복사 E2E를 건너뛴다 */
export const HAS_RCLONE = PROBE.status === 0;
if (!HAS_RCLONE) {
    console.warn(
        `[test:e2e] rclone을 실행할 수 없어 비교·복사 테스트를 건너뜁니다 (${RCLONE}): ${
            PROBE.error?.message ?? PROBE.stderr
        }`,
    );
}

export interface itfE2EPaths {
    root: string;
    userData: string;
    conf: string;
}

export interface itfLaunchOptions {
    /** 재시작 확인처럼 같은 임시 폴더를 다시 쓸 때 */
    root?: string;
    /** 앱에 더할 환경 변수(기본값을 덮어쓴다) */
    env?: Record<string, string>;
}

export interface itfE2EApp {
    app: ElectronApplication;
    page: Page;
    paths: itfE2EPaths;
    /** renderer 콘솔 오류·페이지 예외 */
    consoleErrors: string[];
    /** 앱을 끝내고(keepFiles가 아니면) 임시 폴더를 지운다 */
    close: (opts?: { keepFiles?: boolean }) => Promise<void>;
}

export interface itfJobInput {
    name: string;
    source: string;
    destination: string;
    /** 없으면 기본값(복사) */
    mode?: "copy" | "sync";
    /** 없으면 기본값(전체) */
    scope?: "all" | "files";
}

/** 임시 userData·rclone.conf 경로. 이미 있는 root를 주면 그대로 쓴다(재시작) */
export function preparePaths(root?: string): itfE2EPaths {
    const base = root ?? mkdtempSync(join(tmpdir(), "rclonegui-e2e-"));
    const userData = join(base, "userdata");
    const conf = join(base, "rclone.conf");
    mkdirSync(join(userData, "logs"), { recursive: true });
    if (!existsSync(conf)) writeFileSync(conf, "");
    return { root: base, userData, conf };
}

/** process.env에서 값이 있는 항목만 복사한다(Playwright env는 string만 받는다) */
function f_Env(extra: Record<string, string>): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
        if (typeof value === "string") out[key] = value;
    }
    return { ...out, ...extra };
}

/**
 * Electron 앱을 띄운다. RCLONEGUI_E2E=1로 트레이를 만들지 않고, 창을 닫으면 앱이 끝난다.
 * 비교·복사 테스트는 RCLONE_CONFIG를 빈 임시 파일로 두어 실제 remote 설정을 읽지 않는다.
 */
export async function launchApp(opts: itfLaunchOptions = {}): Promise<itfE2EApp> {
    const paths = preparePaths(opts.root);
    const app = await electron.launch({
        args: [process.cwd()],
        cwd: process.cwd(),
        env: f_Env({
            RCLONEGUI_USER_DATA: paths.userData,
            RCLONEGUI_E2E: "1",
            RCLONE_CONFIG: paths.conf,
            RCLONEGUI_DEV_QUIT_CHOICE: "quit",
            ...opts.env,
        }),
    });
    const page = await app.firstWindow({ timeout: 90_000 });
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(error.message));

    const close = async (closeOpts: { keepFiles?: boolean } = {}): Promise<void> => {
        const proc = app.process();
        await Promise.race([
            app.close().catch(() => undefined),
            new Promise<void>((resolve) => {
                setTimeout(resolve, 15_000);
            }),
        ]);
        if (proc.exitCode === null && !proc.killed) proc.kill();
        if (!closeOpts.keepFiles) rmSync(paths.root, { recursive: true, force: true });
    };

    return { app, page, paths, consoleErrors, close };
}

/** 첫 화면(앱 셸)이 그려질 때까지 기다린다 */
export async function waitForApp(page: Page): Promise<void> {
    await page.waitForLoadState("domcontentloaded");
    await expect(page.getByRole("heading", { name: "rcloneGUI", level: 1 })).toBeVisible();
}

/** 왼쪽 작업 목록 */
export function jobSidebar(page: Page): Locator {
    return page.locator('nav[aria-labelledby="jobs-title"]');
}

/** 작업 편집 모달(상단 제목이 대화상자 이름이다) */
export function jobEditor(page: Page): Locator {
    return page.getByRole("dialog", { name: "작업 편집" });
}

/** 설정 모달(상단 제목이 대화상자 이름이다) */
export function settingsDialog(page: Page): Locator {
    return page.getByRole("dialog", { name: "설정" });
}

/** 상단 막대의 설정 단추로 설정 모달을 연다 */
export async function openSettings(page: Page): Promise<Locator> {
    await page.getByRole("button", { name: "설정", exact: true }).click();
    const dialog = settingsDialog(page);
    await expect(dialog).toBeVisible();
    return dialog;
}

/** 설정 모달을 닫는다(변경이 없을 때만. 변경이 있으면 확인 모달이 뜬다) */
export async function closeSettings(page: Page): Promise<void> {
    const dialog = settingsDialog(page);
    await dialog.getByRole("button", { name: "닫기", exact: true }).click();
    await expect(dialog).toBeHidden();
}

/**
 * 떠 있는 알림을 모두 닫는다(위쪽 알림이 아래쪽 단추를 가리지 않게).
 * 모달(<dialog>)이 열려 있으면 문서가 inert가 되어 닫기 단추를 누를 수 없으므로 건너뛴다.
 * 알림은 모달을 닫은 뒤에 정리한다.
 */
export async function dismissToasts(page: Page): Promise<void> {
    const dialog = page.locator("dialog[open]");
    if ((await dialog.count()) > 0) return;
    const close = page.getByRole("button", { name: "알림 닫기" });
    for (let i = 0; i < 20; i++) {
        if ((await dialog.count()) > 0) return;
        if ((await close.count()) === 0) return;
        try {
            await close.first().click({ timeout: 1_000 });
        } catch {
            // 클릭 직전 자동 닫힘으로 닫기 단추가 사라진 경우는 정상 종료로 본다
            if ((await close.count()) === 0) return;
        }
    }
}

/** 작업 목록(왼쪽)에서 새 작업을 열고 이름·원본·대상(주면 모드·범위도)을 채워 저장한다 */
export async function createJob(page: Page, job: itfJobInput): Promise<void> {
    await jobSidebar(page).getByRole("button", { name: "+ 새 작업", exact: true }).click();
    const dialog = jobEditor(page);
    await expect(dialog).toBeVisible();
    await dialog.locator("#job-name").fill(job.name);
    await dialog.locator("#job-source").fill(job.source);
    await dialog.locator("#job-destination").fill(job.destination);
    if (job.mode) await dialog.locator(`input[name="mode"][value="${job.mode}"]`).check();
    if (job.scope) await dialog.locator(`input[name="scope"][value="${job.scope}"]`).check();
    await dialog.getByRole("button", { name: "저장", exact: true }).click();
    await expect(page.getByText("작업을 저장했습니다.").last()).toBeVisible();
    // 저장하면 편집 모달이 스스로 닫히고 작업 화면에 남는다
    await expect(dialog).toBeHidden();
}

/** 작업 목록에서 이름으로 작업을 고른다(편집 모달은 열지 않는다) */
export async function selectJob(page: Page, name: string): Promise<void> {
    await jobSidebar(page)
        .getByRole("button", { name: new RegExp(name) })
        .click();
    await expect(page.locator("#job-title")).toHaveText(name);
}

/**
 * 작업 목록에서 이름으로 작업을 고르고 편집 모달을 연다.
 * 선택지는 이름으로만 고르고(정규식), 편집 모달은 작업 화면의 `편집` 단추로 연다.
 */
export async function openJob(page: Page, name: string): Promise<void> {
    await selectJob(page, name);
    await page.locator("#job-open-edit").click();
    const dialog = jobEditor(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("#job-name")).toHaveValue(name);
}

/** 비교 진행 단계 문구(CompareView가 active일 때만 그린다) */
const COMPARE_PHASE_TEXT = /경로 확인 중|목록 읽는 중|차이 계산 중/;

/** 비교가 끝난 직후가 아니라 진행 표시가 남아 있을 때 "지금 실행"을 누르면 뜨는 안내 토스트 */
const RUN_NOW_BUSY_TOAST = "비교가 끝난 뒤 실행할 수 있습니다.";

/** 비교 결과 패널(파일 목록 탭의 결과) */
function f_ComparePanel(page: Page): Locator {
    return page.locator('section[aria-label="파일 목록"]');
}

/**
 * 비교가 완전히 유휴가 될 때까지 기다린다: 진행 단계 문구가 없고, 경합 안내 토스트가 없고,
 * 비교 결과 패널이 보일 때. 결과가 먼저 도착해도 진행 표시 해제 이벤트가 늦게 오면 화면은
 * 아직 "비교 중"이므로, 결과 패널만 보고 누르면 안 된다.
 */
export async function waitCompareIdle(page: Page): Promise<void> {
    await expect(page.getByText(COMPARE_PHASE_TEXT)).toHaveCount(0);
    await expect(page.getByText(RUN_NOW_BUSY_TOAST)).toHaveCount(0);
    await expect(f_ComparePanel(page)).toBeVisible();
}

/**
 * 작업 목록의 "지금 실행"을 눌러 실행 확인 창을 연다.
 * "지금 실행"은 비교를 마친 뒤 확인 창을 여는데, 비교 결과가 먼저 도착하고 앱 전역 진행 표시(active)를
 * 해제하는 이벤트가 늦게 도착하는 미세 구간에 클릭이 들어가면 확인 창 대신 안내 토스트만 뜬다.
 * 그 경우 토스트를 닫고 비교가 유휴가 될 때까지 기다린 뒤 **1회만** 다시 누른다(단언은 그대로 둔다).
 */
export async function runNowFromList(page: Page, row: Locator, dialog: Locator): Promise<void> {
    const busy = page.getByText(RUN_NOW_BUSY_TOAST);
    for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt > 0) await waitCompareIdle(page);
        await row.getByRole("button", { name: "지금 실행" }).click();
        // 확인 창이 뜨거나 경합 안내 토스트가 뜨는 쪽을 먼저 기다린다(둘 중 하나는 반드시 온다)
        const outcome = await Promise.race([
            dialog.waitFor({ state: "visible", timeout: 60_000 }).then(
                () => "dialog" as const,
                () => "timeout" as const,
            ),
            busy
                .first()
                .waitFor({ state: "visible", timeout: 60_000 })
                .then(
                    () => "busy" as const,
                    () => "timeout" as const,
                ),
        ]);
        if (outcome === "dialog") return;
        if (outcome === "timeout") break;
        // 경합: 안내 토스트를 닫아야 다음 시도의 확인 창을 가리지 않는다
        await dismissToasts(page);
    }
    // 재시도까지 실패하면 여기서 실제 상태를 그대로 단언한다(통과로 덮지 않는다)
    await expect(dialog).toBeVisible({ timeout: 60_000 });
}

/**
 * 두 창 크기에서 가로 넘침이 없고, dialog 자신은 세로로도 스크롤되지 않는지(스크롤바 이중 방지) 본다.
 * contentScrolls를 주면 내용이 긴 창으로 보고 본문이 실제로 스크롤되는지도 확인한다.
 */
export async function expectDialogFits(
    harness: itfE2EApp,
    dialog: Locator,
    opts: { contentScrolls?: boolean } = {},
): Promise<void> {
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
        if (opts.contentScrolls) {
            const scrolled = await dialog.locator(".zbcModalContent").evaluate((el) => {
                el.scrollTop = el.scrollHeight;
                return el.scrollTop;
            });
            expect(scrolled, `${width}x${height} 본문 스크롤`).toBeGreaterThan(0);
        }
    }
}

/** renderer 콘솔 오류가 없어야 한다(MVP 수용 기준) */
export function expectNoConsoleErrors(consoleErrors: readonly string[]): void {
    expect(consoleErrors).toEqual([]);
}
