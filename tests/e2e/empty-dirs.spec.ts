/**
 * 빈 폴더를 만들 수 없는 대상 E2E (INT-003 T-05). 임시 원본 폴더·임시 userData와 임시 rclone.conf의
 * memory remote(CanHaveEmptyDirectories false)만 쓴다. 실제 rclone이 없으면 건너뛴다.
 * 편집기: '전체' 범위 + memory 대상이면 범위 아래에 경고가 보이고 저장은 된다. '파일만'으로 바꾸면 경고가 사라진다.
 * 비교: 빈 폴더 차이는 ‘이 저장소는 빈 폴더를 만들 수 없음(N개)’으로 따로 보이고,
 * 실행 단추는 이 차이만으로는 켜지지 않는다(이유는 단추 title로 알린다).
 * '파일만' 범위 sync: 대상에 빈 폴더만 남아도 실행 단추가 켜지고, 확인을 거쳐 그 폴더를 지운다.
 * 원본의 빈 폴더는 만들지 않는다(INT-20261225-220518 AC-02). 이 테스트는 임시 로컬 대상을 쓴다.
 *
 * @author dev-Joy 2026-11-02
 */

// ========== External imports ==========
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// ========== Internal imports ==========
import {
    createJob,
    expectNoConsoleErrors,
    HAS_RCLONE,
    jobEditor,
    launchApp,
    openJob,
    preparePaths,
    waitCompareIdle,
    waitForApp,
} from "./app-harness";

const JOB_NAME = "E2E 빈 폴더 불가 대상";
const MEM_REMOTE = "e2e-mem";

let root = "";

test.beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "rclonegui-e2e-emptydirs-"));
});

test.afterAll(() => {
    rmSync(root, { recursive: true, force: true });
});

test("빈 폴더를 만들 수 없는 대상: 편집기 경고, 비교 안내, 복사 단추 꺼짐", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 빈 폴더 불가 대상 E2E를 건너뜁니다.");

    const caseRoot = join(root, "mem");
    const paths = preparePaths(caseRoot);
    // 테스트 준비용 설정 파일(앱 코드는 읽지 않고 경로만 넘긴다)
    writeFileSync(paths.conf, `[${MEM_REMOTE}]\ntype = memory\n`);
    const source = join(caseRoot, "source");
    mkdirSync(join(source, "empty"), { recursive: true });

    const harness = await launchApp({ root: caseRoot });
    try {
        const { page } = harness;
        await waitForApp(page);
        await createJob(page, {
            name: JOB_NAME,
            source,
            destination: `${MEM_REMOTE}:dst`,
            scope: "all",
        });

        // 편집 모달을 다시 열어 범위 경고를 본다
        await openJob(page, JOB_NAME);
        const warning = page.locator("#job-scope-empty-dir-warning");
        await expect(warning).toBeVisible({ timeout: 15_000 });
        await expect(warning).toContainText("빈 폴더를 만들 수 없습니다");

        await page.locator('input[name="scope"][value="files"]').check();
        await expect(warning).toHaveCount(0);
        await page.locator('input[name="scope"][value="all"]').check();
        // 저장값('전체')으로 돌아왔으므로 다시 저장할 것은 없다
        await expect(warning).toBeVisible({ timeout: 15_000 });
        await jobEditor(page).getByRole("button", { name: "취소", exact: true }).click();
        await expect(jobEditor(page)).toBeHidden();

        const workspace = page.locator("section[aria-labelledby='job-title']");
        const compareButton = workspace.locator("#job-compare");
        await expect(compareButton).toBeEnabled();
        await compareButton.click();

        const notice = workspace.locator("#compare-empty-dirs-unsupported");
        await expect(notice).toBeVisible({ timeout: 60_000 });
        await expect(notice).toContainText("이 저장소는 빈 폴더를 만들 수 없음(1개)");
        // 폴더 줄에는 생성 문구가 없다(다른 폴더 변화도 없으므로 줄 자체가 없음)
        await expect(workspace.getByText("빈 폴더 1개 생성")).toHaveCount(0);

        // 이 차이만으로는 복사할 것이 없다 → 단추가 꺼지고 이유를 title로 알린다
        const sync = workspace.locator("#job-sync");
        await expect(sync).toBeDisabled();
        await expect(sync).toHaveText("복사: 바뀔 것 없음");
        await expect(sync).toHaveAttribute(
            "title",
            /이 저장소는 빈 폴더를 만들 수 없어 빈 폴더 1개는 생기지 않습니다/,
        );

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});

test("파일만 범위 sync: 대상에 빈 폴더만 남아도 확인을 거쳐 지우고 원본 빈 폴더는 만들지 않는다", async () => {
    test.skip(!HAS_RCLONE, "실제 rclone이 없어 빈 폴더 정리 E2E를 건너뜁니다.");

    const caseRoot = join(root, "files-sync");
    const source = join(caseRoot, "source");
    const destination = join(caseRoot, "destination");
    mkdirSync(join(source, "src-empty"), { recursive: true });
    mkdirSync(join(destination, "old"), { recursive: true });
    const time = new Date("2026-01-01T00:00:00Z");
    for (const dir of [source, destination]) {
        writeFileSync(join(dir, "keep.txt"), "keep");
        utimesSync(join(dir, "keep.txt"), time, time);
    }

    const harness = await launchApp({ root: caseRoot });
    try {
        const { page } = harness;
        await waitForApp(page);
        await createJob(page, {
            name: "E2E 파일만 폴더 정리",
            source,
            destination,
            mode: "sync",
            scope: "files",
        });

        const workspace = page.locator("section[aria-labelledby='job-title']");
        const sync = workspace.locator("#job-sync");
        await workspace.locator("#job-compare").click();
        await waitCompareIdle(page);
        await expect(sync).toBeEnabled();
        await expect(sync).toHaveText("동기화: 폴더 1개 삭제");

        await sync.click();
        const confirm = page.getByRole("dialog", { name: "동기화 실행 (삭제 포함)" });
        await expect(confirm).toBeVisible();
        await confirm.locator("#delete-confirm-ack").check();
        await confirm.getByRole("button", { name: "폴더 1개 삭제 포함 실행", exact: true }).click();

        const runPanel = page.locator("#job-run-panel");
        await expect(runPanel.getByText("동기화 완료", { exact: true })).toBeVisible({
            timeout: 60_000,
        });
        await expect(runPanel.locator("#run-delete-diagnostic")).toHaveCount(0);
        expect(existsSync(join(destination, "old"))).toBe(false);
        expect(existsSync(join(destination, "src-empty"))).toBe(false);
        expect(existsSync(join(destination, "keep.txt"))).toBe(true);

        expectNoConsoleErrors(harness.consoleErrors);
    } finally {
        await harness.close();
    }
});
