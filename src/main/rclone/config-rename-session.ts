/**
 * remote 이름 변경 전용 대화형 `rclone config` 세션 (INT-20261228-131814, 안전 규칙 1 예외).
 *
 * - stdin에 쓰는 값은 메뉴 `r`, 옛 이름, 새 이름, 종료 `q`뿐이고 각각 한 번만 보낸다.
 * - 직전 입력 뒤에 온, 개행으로 끝난 줄에서 기대 문구를 확인한 다음에만 한 줄을 보낸다.
 * - 새 이름을 보내기 전에 중단하면 입력을 닫고 잠깐 기다린 뒤 강제 종료한다.
 *   새 이름을 보낸 뒤에는 절대 강제 종료하지 않는다(저장 중 강제 종료는 rclone.conf를 잃을 수 있음, D-06).
 *   앱이 먼저 끝나도 죽지 않게 detached로 띄운다(Windows의 Node는 그 밖의 자식을 앱과 함께 강제 종료한다).
 *   앱이 끝나면 stdin이 닫혀 rclone은 EOF로 스스로 끝난다.
 * - 이름이 바뀌었는지는 판단하지 않는다. 호출자가 remote 목록을 다시 읽어 판정한다(FR-3).
 * - rclone 출력 원문은 결과·오류·로그에 담지 않는다.
 *
 * @author dev-Joy 2026-12-28
 */

// ========== External imports ==========
import {
    spawn as nodeSpawn,
    type ChildProcessWithoutNullStreams,
    type SpawnOptionsWithoutStdio,
} from "node:child_process";
import { StringDecoder } from "node:string_decoder";

// ========== Internal imports ==========
import { clsAppError } from "@/main/lib/app-error";
import {
    assertCommandLength,
    assertConfigRenameArgs,
    assertNoBlockedFlags,
    buildConfigRenameArgs,
} from "@/main/rclone/command-builder";
import { RCLONE_TIMEOUTS } from "@/main/rclone/config";
import { buildRcloneEnv, killProcessTree } from "@/main/rclone/process";
import { isNumericRemoteName } from "@/shared/remote-name";

/** 끝났거나 멈춘 단계. menu·select·newName은 새 이름을 보내기 전, menuBack·exit는 보낸 뒤다 */
export type typRenameStage = "menu" | "select" | "newName" | "menuBack" | "exit";

/**
 * 대화가 어떻게 끝났는지(이름이 바뀌었는지가 아님).
 * - completed: 끝 메뉴를 확인하고 q를 보낸 뒤 프로세스가 끝남
 * - unexpectedPrompt: 기대와 다른 문구 / outputLimit: 출력이 상한을 넘음
 * - timedOut: 시간 초과 / exitedEarly: 대화 중 프로세스가 끝남
 * - inputFailed: stdin 쓰기 실패 / spawnFailed: 프로세스를 시작하지 못함
 */
export type typRenameOutcome =
    | "completed"
    | "unexpectedPrompt"
    | "outputLimit"
    | "timedOut"
    | "exitedEarly"
    | "inputFailed"
    | "spawnFailed";

export interface itfRenameSessionResult {
    stage: typRenameStage;
    outcome: typRenameOutcome;
    /** 새 이름을 stdin에 썼는지. true면 이름이 바뀌었을 수 있다 */
    newNameSent: boolean;
    /** 프로세스가 끝난 것을 확인했는지. false면 rclone이 아직 conf를 쓸 수 있다 */
    closed: boolean;
    /** 프로세스가 실제로 끝나면 이행된다(거부되지 않음). closed=false면 이때까지 배타 잠금을 유지한다 */
    exited: Promise<void>;
}

export type typRenameSpawn = (
    file: string,
    args: readonly string[],
    options: SpawnOptionsWithoutStdio,
) => ChildProcessWithoutNullStreams;

export interface itfRenameSessionOptions {
    binaryPath: string;
    configPath: string;
    from: string;
    to: string;
    /** 대화 전체 시간 제한. 기본 RCLONE_TIMEOUTS.remoteConfig */
    timeoutMs?: number;
    /** 새 이름을 보내기 전 중단: 입력을 닫고 강제 종료 전까지 기다리는 시간 */
    abortWaitMs?: number;
    /** 강제 종료 뒤 끝나기를 기다리는 시간 */
    killWaitMs?: number;
    /** 새 이름을 보낸 뒤: 입력을 닫고 스스로 끝나기를 기다리는 시간 */
    exitWaitMs?: number;
    /** 테스트에서 갈아끼운다 */
    spawn?: typRenameSpawn;
    /** 테스트에서 갈아끼운다. 새 이름을 보내기 전 중단에서만 부른다 */
    kill?: (child: ChildProcessWithoutNullStreams) => Promise<void>;
}

const DEFAULT_ABORT_WAIT_MS = 2_000;
const DEFAULT_KILL_WAIT_MS = 5_000;
const DEFAULT_EXIT_WAIT_MS = 30_000;
/** 한 세션이 새 이름을 보낸 뒤 돌아오기까지 걸릴 수 있는 최대 시간(대화 + 종료 대기) */
export const RENAME_SESSION_MAX_MS = RCLONE_TIMEOUTS.remoteConfig + DEFAULT_EXIT_WAIT_MS;
/** 누적할 stdout 상한(글자 수) */
const MAX_OUTPUT_CHARS = 1024 * 1024;

/** 1.65.0·1.70.3은 개행 없는 입력 프롬프트 뒤에 다음 출력이 같은 줄로 이어진다 */
const PROMPT_PREFIX = /^(?:(?:e\/n\/d\/r\/c\/s\/q|remote|name)> )+/;
const MENU_RENAME = /^r\) Rename remote$/;
const MENU_QUIT = /^q\) Quit config$/;
const SELECT_HEAD = /^Select remote\.$/;
const SELECT_ITEM = /^ *\d+ > (.*)$/;
const NEW_NAME_FOR = /^Enter new name for "(.*)" remote\.$/;
const NEW_NAME_ASK = /^Enter name for new remote\.$/;
const SELECT_REJECTED =
    /^(?:No choices with this number\.|This value must match an existing value\.)$/;
const NEW_NAME_REJECTED =
    /^(?:Remote ".*" already exists\.|Can't use .*|Enter name for new remote\.)$/;

type typVerdict = "ok" | "mismatch" | "pending";

/** 메뉴의 r) 줄과 그 뒤 q) 줄. r) 없이 끝난 메뉴(remote가 하나도 없음)는 기대와 다르다 */
function f_CheckMenu(lines: readonly string[]): typVerdict {
    let rename = false;
    for (const line of lines) {
        if (MENU_RENAME.test(line)) rename = true;
        else if (MENU_QUIT.test(line)) return rename ? "ok" : "mismatch";
    }
    return "pending";
}

/** 번호 목록에 옛 이름과 정확히 같은 항목이 있는지 */
function f_CheckSelect(lines: readonly string[], from: string): typVerdict {
    let head = false;
    for (const line of lines) {
        if (SELECT_HEAD.test(line)) head = true;
        else if (head && SELECT_ITEM.exec(line)?.[1] === from) return "ok";
    }
    return "pending";
}

/** 옛 이름이 선택됐고 새 이름을 묻는지 */
function f_CheckNewName(lines: readonly string[], from: string): typVerdict {
    let selected = false;
    for (const line of lines) {
        if (SELECT_REJECTED.test(line)) return "mismatch";
        const picked = NEW_NAME_FOR.exec(line);
        if (picked) {
            if (picked[1] !== from) return "mismatch";
            selected = true;
        } else if (NEW_NAME_ASK.test(line)) {
            return selected ? "ok" : "mismatch";
        }
    }
    return "pending";
}

/** 새 이름이 받아들여져 메뉴로 돌아왔는지. 다시 물으면 기대와 다르다 */
function f_CheckMenuBack(lines: readonly string[]): typVerdict {
    return lines.some((line) => NEW_NAME_REJECTED.test(line)) ? "mismatch" : f_CheckMenu(lines);
}

/** stdin에 쓸 이름을 확인한다. rclone은 입력 앞뒤 공백을 떼므로 공백이 붙은 이름도 거부한다 */
function f_AssertName(name: string): void {
    if (
        name === "" ||
        name.trim() !== name ||
        // oxlint-disable-next-line no-control-regex -- 제어문자를 찾아 거부하기 위한 정규식
        /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(name) ||
        isNumericRemoteName(name)
    ) {
        throw new clsAppError(
            "REMOTE_NAME_INVALID",
            "이름이 비었거나 숫자로만 되어 있거나 쓸 수 없는 글자가 있어 바꿀 수 없습니다.",
        );
    }
}

async function f_KillTree(child: ChildProcessWithoutNullStreams): Promise<void> {
    if (child.pid !== undefined) await killProcessTree(child.pid);
}

/**
 * `rclone config`의 r(Rename remote)로 이름 변경을 시도한다. 새 이름이 비어 있는지(중복)는 호출자가 먼저 확인한다.
 * 시작 전 검사에 걸리면 던지고(프로세스 실행 0건), 시작한 뒤에는 던지지 않고 결과로 알린다.
 */
export async function renameRemoteViaConfig(
    opts: itfRenameSessionOptions,
): Promise<itfRenameSessionResult> {
    const { from, to } = opts;
    f_AssertName(from);
    f_AssertName(to);
    const args = buildConfigRenameArgs(opts.configPath);
    assertConfigRenameArgs(args);
    assertNoBlockedFlags(args);
    assertCommandLength(opts.binaryPath, args);

    let output = "";
    /** 직전 입력 때 아직 개행이 오지 않은 줄의 시작. 그 앞 줄은 다시 보지 않는다 */
    let mark = 0;
    let overflow = false;
    let finished = false;
    let spawned = false;
    let spawnFailed = false;
    let inputFailed = false;
    let closed = false;
    let newNameSent = false;
    let wake: (() => void) | null = null;
    let resolveExited: (() => void) | null = null;
    const exited = new Promise<void>((resolve) => {
        resolveExited = resolve;
    });
    const f_Result = (
        stage: typRenameStage,
        outcome: typRenameOutcome,
    ): itfRenameSessionResult => ({ stage, outcome, newNameSent, closed, exited });
    const f_Closed = () => {
        closed = true;
        resolveExited?.();
        wake?.();
    };

    let child: ChildProcessWithoutNullStreams;
    try {
        child = (opts.spawn ?? nodeSpawn)(opts.binaryPath, args, {
            shell: false,
            windowsHide: true,
            detached: true,
            stdio: ["pipe", "pipe", "pipe"],
            env: buildRcloneEnv(process.env).env,
        });
    } catch {
        f_Closed();
        return f_Result("menu", "spawnFailed");
    }

    const decoder = new StringDecoder("utf8");
    child.once("spawn", () => {
        spawned = true;
    });
    child.on("error", () => {
        // 시작한 뒤의 error는 종료를 뜻하지 않는다. close나 시간 제한을 기다린다
        if (spawned) return;
        spawnFailed = true;
        f_Closed();
    });
    child.once("close", f_Closed);
    // 파이프·핸들이 모자라 시작하지 못하면 stdio 없이 error만 온다(타입에는 없음)
    const pipes: Partial<Pick<typeof child, "stdin" | "stdout" | "stderr">> = child;
    if (!pipes.stdin || !pipes.stdout || !pipes.stderr) {
        f_Closed();
        return f_Result("menu", "spawnFailed");
    }
    child.stdin.on("error", () => {
        // 먼저 끝난 프로세스에 쓰면 EPIPE가 난다
        inputFailed = true;
        wake?.();
    });
    child.stdout.on("data", (chunk: Buffer) => {
        spawned = true;
        // 끝난 뒤에도 파이프가 막히지 않게 읽어서 버린다
        if (finished || overflow) return;
        output += decoder.write(chunk);
        if (output.length > MAX_OUTPUT_CHARS) {
            overflow = true;
            output = "";
        }
        wake?.();
    });
    child.stdout.on("error", () => undefined);
    child.stderr.on("data", () => undefined);
    child.stderr.on("error", () => undefined);

    /** 상태가 바뀌거나 ms가 지날 때까지 기다린다 */
    const f_Wait = (ms: number) =>
        new Promise<void>((resolve) => {
            const timer = setTimeout(f_Done, ms);
            function f_Done() {
                clearTimeout(timer);
                wake = null;
                resolve();
            }
            wake = f_Done;
        });
    const f_WaitClosed = async (ms: number) => {
        let timer: NodeJS.Timeout | undefined;
        const limit = new Promise<void>((resolve) => {
            timer = setTimeout(resolve, ms);
        });
        await Promise.race([exited, limit]);
        clearTimeout(timer);
    };
    const f_EndInput = () => {
        try {
            child.stdin.end();
        } catch {
            // 이미 닫힌 입력
        }
    };
    const dialogDeadline = performance.now() + (opts.timeoutMs ?? RCLONE_TIMEOUTS.remoteConfig);

    /** 기대 문구가 확인될 때까지 기다린다. 확인되면 null, 아니면 중단 이유 */
    const f_Expect = async (
        check: (lines: readonly string[]) => typVerdict,
    ): Promise<typRenameOutcome | null> => {
        for (;;) {
            if (spawnFailed) return "spawnFailed";
            if (overflow) return "outputLimit";
            const complete = output.slice(mark).split("\n").slice(0, -1);
            const verdict = check(
                complete.map((line) => line.replace(/\r$/, "").replace(PROMPT_PREFIX, "")),
            );
            if (verdict === "mismatch") return "unexpectedPrompt";
            if (closed) return "exitedEarly";
            if (inputFailed) return "inputFailed";
            if (verdict === "ok") return null;
            const left = dialogDeadline - performance.now();
            if (left <= 0) return "timedOut";
            await f_Wait(left);
        }
    };

    /** 더 보내지 않고 끝낸다. 강제 종료는 새 이름을 보내기 전에만 한다 */
    const f_Stop = async (
        stage: typRenameStage,
        outcome: typRenameOutcome,
    ): Promise<itfRenameSessionResult> => {
        finished = true;
        output = "";
        if (!closed) {
            f_EndInput();
            if (newNameSent) {
                await f_WaitClosed(opts.exitWaitMs ?? DEFAULT_EXIT_WAIT_MS);
            } else {
                await f_WaitClosed(opts.abortWaitMs ?? DEFAULT_ABORT_WAIT_MS);
                if (!closed) {
                    void (opts.kill ?? f_KillTree)(child).catch(() => undefined);
                    await f_WaitClosed(opts.killWaitMs ?? DEFAULT_KILL_WAIT_MS);
                }
            }
        }
        return f_Result(stage, outcome);
    };

    const steps: ReadonlyArray<{
        stage: typRenameStage;
        check: (lines: readonly string[]) => typVerdict;
        input: string;
    }> = [
        { stage: "menu", check: f_CheckMenu, input: "r" },
        { stage: "select", check: (lines) => f_CheckSelect(lines, from), input: from },
        { stage: "newName", check: (lines) => f_CheckNewName(lines, from), input: to },
        { stage: "menuBack", check: f_CheckMenuBack, input: "q" },
    ];
    for (const { stage, check, input } of steps) {
        const failure = await f_Expect(check);
        if (failure !== null) return f_Stop(stage, failure);
        // 프롬프트가 조각나 앞부분만 먼저 온 경우에도 뗄 수 있게 줄의 시작으로 옮긴다
        mark = output.lastIndexOf("\n") + 1;
        // 쓰기에 실패해도 일부가 전달됐을 수 있으므로 쓰기 전에 표시한다
        if (stage === "newName") newNameSent = true;
        child.stdin.write(`${input}\n`);
    }

    const result = await f_Stop("exit", "completed");
    return result.closed ? result : { ...result, outcome: "timedOut" };
}
