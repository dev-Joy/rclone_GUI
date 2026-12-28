/**
 * remote 이름 변경 서비스 (INT-20261228-131814 FR-3·6~11·15·16).
 *
 * - 순서: 지원 여부 → 배타 잠금 → 재감지·이름 검사·확인 목록 대조 → 새 값 저장 검사 → 이름 변경 세션 →
 *   remote 목록 재조회 → 목록 재확인·DB 갱신(사이에 await 없음, 실패하면 이름 되돌리기) → 비교 결과 비우기 →
 *   기능 캐시 비우기·재감지 → 해제.
 * - rclone 실행 파일과 rclone.conf 경로는 시작할 때 정한 값을 끝까지 쓴다(도중에 설정이 바뀌어도 같은 파일로 판정).
 * - 바뀌었는지는 종료 코드가 아니라 remote 목록 재조회로만 정한다. 알 수 없으면 DB를 바꾸지도 되돌리지도 않는다.
 * - 새 이름을 보냈으면 결과와 관계없이 모든 작업의 비교 결과를 비운다(FR-6·15).
 * - rclone이 끝나지 않았으면(closed=false) 실제로 끝날 때까지 배타 잠금을 유지한다. 강제 종료하지 않는다(D-06).
 * - rclone.conf와 .old 파일은 열지도 복사하지도 않고 문구로만 안내한다.
 * - 로그에는 단계와 판정만 남긴다(remote 이름·설정 경로·rclone 출력 원문 없음).
 * - 화면에 보일 오류 문구에도 rclone 출력 원문은 넣지 않는다. 설정 파일의 폴더와 이름은 .old 복구 안내에만 넣는다.
 *
 * @author dev-Joy 2026-12-28
 */

// ========== External imports ==========
import { win32 } from "node:path";

// ========== Internal imports ==========
import { clsAppError } from "@/main/lib/app-error";
import type { clsLogger } from "@/main/lib/logger";
import { RCLONE_TIMEOUTS } from "@/main/rclone/config";
import {
    RENAME_SESSION_MAX_MS,
    renameRemoteViaConfig,
    type itfRenameSessionResult,
} from "@/main/rclone/config-rename-session";
import type { clsRcloneEnv } from "@/main/rclone/detect";
import type { clsActivityLock } from "@/main/services/activity-lock";
import type { clsCompareService } from "@/main/services/compare-service";
import { usageJobOf } from "@/main/services/remote-config-service";
import type { clsRemoteService } from "@/main/services/remote-service";
import type { clsJobStore } from "@/main/store/job-store";
import {
    findDanglingRemoteRefs,
    planRemoteRename,
    remoteNamesInJob,
    renameRemoteReferences,
    type itfRemoteRenamePlan,
} from "@/main/store/remote-rename";
import type { clsRemoteStore } from "@/main/store/remote-store";
import type { clsSqliteDb } from "@/main/store/sqlite-db";
import type { itfRcloneEnvironment } from "@/shared/ipc-contract";
import { isDriveLetterRemoteName, validateRenameRemoteName } from "@/shared/remote-name";
import type { typJob } from "@/shared/schemas/job";
import type { typRemoteConfigRenameInput } from "@/shared/schemas/remote-config";
import type {
    itfRemoteRenamePreview,
    itfRemoteRenameResult,
    itfRemoteUsageBookmark,
} from "@/shared/types/remote-config";
import type { itfRemoteBookmark } from "@/shared/types/remotes";

/**
 * 앱 종료가 진행 중인 이름 변경을 기다리는 최대 시간.
 * 가장 오래 걸리는 경우(변경 세션 + 재조회 + 되돌리기 세션 + 재조회)에 20초를 더했다. 보통은 몇 초 안에 끝난다.
 */
export const RENAME_QUIT_WAIT_MS =
    2 * (RENAME_SESSION_MAX_MS + RCLONE_TIMEOUTS.listRemotes) + 20_000;

/** 다른 remote를 감싸거나 가리키는 rclone 종류(FR-10) */
const WRAPPING_TYPES: ReadonlySet<string> = new Set([
    "alias",
    "crypt",
    "chunker",
    "compress",
    "hasher",
    "cache",
    "combine",
    "union",
]);

const APP_UNCHANGED = "앱의 작업·북마크는 바꾸지 않았습니다.";
const NOT_CLOSED_TEXT =
    "rclone이 아직 끝나지 않아 이름이 바뀌었는지 알 수 없습니다. rclone이 끝날 때까지 비교·실행·탐색을 할 수 없습니다. " +
    "저장 중일 수 있으니 rclone을 강제로 끝내지 말고, 잠시 뒤 ‘rclone 다시 찾기’를 눌러 리모트 이름을 확인하세요.";
const CONFIRM_TEXT = "바뀔 작업·북마크 목록이 확인한 내용과 다릅니다. 목록을 다시 확인하세요.";

/** 재조회로 본 상태. unreadable은 목록을 읽지 못함 */
type typNameState = "renamed" | "unchanged" | "both" | "none" | "unreadable";

interface itfFixedRclone {
    binaryPath: string;
    configPath: string;
}

/** 이름 변경 세션이 남긴 상태 */
interface itfSessionLeft {
    exited: Promise<void> | null;
    sent: boolean;
}

export interface itfRemoteRenameServiceDeps {
    rcloneEnv: Pick<clsRcloneEnv, "detect" | "redetect" | "listRemotesAt">;
    activity: Pick<clsActivityLock, "beginExclusive" | "beginShared">;
    db: clsSqliteDb;
    jobs: clsJobStore;
    bookmarks: clsRemoteStore;
    features: Pick<clsRemoteService, "clearFeatures">;
    compare: Pick<clsCompareService, "invalidateAll">;
    logger: Pick<clsLogger, "info" | "warn" | "error">;
    /** 테스트에서 갈아끼운다 */
    renameSession?: typeof renameRemoteViaConfig;
}

// rclone은 원래 파일의 이름만 .old<난수>로 바꾸므로 백업의 수정 시각은 예전 그대로다(rclone-notes #66)
/** 설정 파일이 없어지면 화면에서도 경로가 사라지므로 시작할 때 고정한 경로의 폴더와 파일 이름을 알린다(파일은 열지 않음) */
function f_OldFileGuide(configPath: string): string {
    const file = win32.basename(configPath);
    return (
        `rclone 설정 파일이 없어졌을 수 있습니다. 설정 파일의 원래 위치는 ‘${win32.dirname(configPath)}’ 폴더의 ‘${file}’입니다. ` +
        "복구를 확인하기 전에는 리모트를 새로 추가하지 말고, 이 폴더의 .old 파일과 임시 파일을 지우지 마세요. " +
        `(1) 이 폴더에서 이름이 ‘.old숫자’로 끝나고(예: ${file}.old123456) 비어 있지 않은 파일을 찾으세요. ` +
        "저장하기 직전의 전체 내용이며, 수정한 날짜는 예전일 수 있습니다. " +
        "(2) 여러 개면 파일 안의 리모트 이름으로 맞는 파일을 확인하세요. 암호화한 설정 파일이면 이름이 보이지 않으니, .old 파일은 그대로 두고 하나씩 (3)처럼 복사해 확인하세요. " +
        `(3) 원래 설정 파일이 없으면 그 파일을 원래 설정 파일 이름 ‘${file}’(으)로 복사한 뒤, 앱에서 ‘rclone 다시 찾기’를 눌러 리모트가 모두 보이는지 확인하세요. ` +
        "남은 .old 파일과 임시 파일에는 비밀 값이 있을 수 있으니 복구를 확인한 뒤에 지우세요."
    );
}

function f_SameSet(a: readonly { id: string }[], b: readonly string[]): boolean {
    const ids = new Set(b);
    return a.length === ids.size && a.every((x) => ids.has(x.id));
}

function f_Mark(b: itfRemoteBookmark): itfRemoteUsageBookmark {
    return { id: b.id, alias: b.alias };
}

function f_Code(e: unknown): string {
    return e instanceof clsAppError ? e.code : "INTERNAL";
}

/** rclone 출력 요약(detail)을 떼고 코드와 문구만 남긴다 */
function f_NoDetail(e: unknown): unknown {
    return e instanceof clsAppError ? new clsAppError(e.code, e.message) : e;
}

/** 감지 문제·지원하지 않는 환경이면 던진다 */
function f_AssertSupported(env: itfRcloneEnvironment): void {
    if (env.problem) throw new clsAppError(env.problem.code, env.problem.message);
    if (!env.remoteRename.supported) {
        throw new clsAppError("RCLONE_VERSION_UNSUPPORTED", env.remoteRename.reason ?? undefined);
    }
}

function f_FixedRclone(env: itfRcloneEnvironment): itfFixedRclone {
    f_AssertSupported(env);
    if (env.binaryPath === null) throw new clsAppError("RCLONE_NOT_FOUND");
    if (env.configPath === null) {
        throw new clsAppError(
            "CONFIG_REQUIRED",
            "리모트 이름을 바꾸려면 rclone 설정 파일이 필요합니다.",
        );
    }
    return { binaryPath: env.binaryPath, configPath: env.configPath };
}

function f_AssertExists(name: string, existing: readonly string[]): void {
    if (existing.includes(name)) return;
    throw new clsAppError(
        "REMOTE_NOT_FOUND",
        `rclone 설정에 ‘${name}’ 리모트가 없습니다. 목록을 새로 고친 뒤 다시 시도하세요.`,
    );
}

export class clsRemoteRenameService {
    private readonly deps: itfRemoteRenameServiceDeps & {
        renameSession: typeof renameRemoteViaConfig;
    };
    private readonly pending = new Set<Promise<unknown>>();
    private quitting = false;

    constructor(deps: itfRemoteRenameServiceDeps) {
        this.deps = { renameSession: renameRemoteViaConfig, ...deps };
    }

    /** 확인 창에 보일 내용(쓰기 없음) */
    async preview(name: string): Promise<itfRemoteRenamePreview> {
        const release = this.deps.activity.beginShared();
        try {
            const env = await this.deps.rcloneEnv.detect();
            const rt = f_FixedRclone(env);
            const existing = await this.list(rt);
            f_AssertExists(name, existing);
            const key = name.toLowerCase();
            const f_CaseOnly = (names: Iterable<string>) =>
                [...names].some((n) => n !== name && n.toLowerCase() === key);
            const jobs = this.deps.jobs.list();
            const refs = this.refs(name);
            const others = existing.filter((n) => n !== name);
            const f_TypeOf = (n: string) =>
                Object.hasOwn(env.remoteTypes, n) ? (env.remoteTypes[n] ?? "") : "";
            return {
                jobs: refs.jobs.map(usageJobOf),
                bookmarks: refs.bookmarks.map(f_Mark),
                caseMismatchCount:
                    jobs.filter(
                        (j) => j.configPathOverride === null && f_CaseOnly(remoteNamesInJob(j)),
                    ).length +
                    this.deps.bookmarks.list().filter((b) => f_CaseOnly([b.remoteName])).length,
                otherConfigJobs: jobs.filter(
                    (j) =>
                        j.configPathOverride !== null &&
                        [...remoteNamesInJob(j)].some((n) => n.toLowerCase() === key),
                ).length,
                wrappingRemotes: others
                    .map((n) => ({ name: n, type: f_TypeOf(n) }))
                    .filter((r) => WRAPPING_TYPES.has(r.type)),
                wrappingUnknown: others.some((n) => f_TypeOf(n) === ""),
                danglingRefs: findDanglingRemoteRefs(this.deps, existing, rt.configPath).map(
                    (d) => ({
                        remoteName: d.remoteName,
                        jobs: d.jobs.map(usageJobOf),
                        bookmarks: d.bookmarks.map(f_Mark),
                    }),
                ),
            };
        } finally {
            release();
        }
    }

    /** remote 이름과 작업·북마크 참조를 바꾼다 */
    async rename(input: typRemoteConfigRenameInput): Promise<itfRemoteRenameResult> {
        this.assertNotQuitting();
        const work = this.run(input);
        this.pending.add(work);
        try {
            return await work;
        } finally {
            this.pending.delete(work);
        }
    }

    /**
     * 앱 종료: 새 이름 변경을 막고, 진행 중이면 DB 갱신(또는 되돌리기)까지 최대 ms 기다린다. 다 끝났으면 true.
     * 넘겨도 rclone을 강제 종료하지 않는다. 이미 "판정 불가"로 끝난 뒤 남은 rclone은 기다리지 않는다.
     */
    async waitForQuit(ms = RENAME_QUIT_WAIT_MS): Promise<boolean> {
        this.quitting = true;
        if (this.pending.size === 0) return true;
        let timer: NodeJS.Timeout | undefined;
        const limit = new Promise<false>((resolve) => {
            timer = setTimeout(() => resolve(false), ms);
        });
        const all = Promise.allSettled(this.pending).then(() => true as const);
        try {
            return await Promise.race([all, limit]);
        } finally {
            clearTimeout(timer);
        }
    }

    private assertNotQuitting(): void {
        if (this.quitting) {
            throw new clsAppError("BUSY", "앱을 종료하는 중이라 리모트 이름을 바꾸지 않았습니다.");
        }
    }

    private async run(input: typRemoteConfigRenameInput): Promise<itfRemoteRenameResult> {
        f_AssertSupported(await this.deps.rcloneEnv.detect());
        const release = this.deps.activity.beginExclusive();
        /** 끝나지 않은 rclone. 있으면 실제로 끝날 때 잠금을 푼다. sent는 새 이름을 보냈는지 */
        const left: itfSessionLeft = { exited: null, sent: false };
        try {
            return await this.locked(input, left);
        } finally {
            // 실패·판정 불가여도 새 이름이 남을 수 있다. 잠금이 풀릴 때까지 새 비교 결과는 생기지 않는다
            if (left.sent) this.invalidateCompares();
            this.deps.features.clearFeatures();
            if (left.exited === null) await this.refreshAndRelease(release);
            else void left.exited.then(() => this.refreshAndRelease(release));
        }
    }

    /** 끝난 뒤의 remote 목록으로 감지 결과를 맞추고 잠금을 푼다(던지지 않음) */
    private async refreshAndRelease(release: () => void): Promise<void> {
        try {
            if (!this.quitting) await this.deps.rcloneEnv.redetect();
        } catch (e) {
            this.deps.logger.warn(`remote 이름 변경 뒤 재감지 실패: code=${f_Code(e)}`);
        } finally {
            release();
        }
    }

    private async locked(
        input: typRemoteConfigRenameInput,
        left: itfSessionLeft,
    ): Promise<itfRemoteRenameResult> {
        const { name: from, newName: to } = input;
        const rt = f_FixedRclone(await this.deps.rcloneEnv.redetect());
        const existing = await this.list(rt);
        f_AssertExists(from, existing);
        const issue = validateRenameRemoteName(from, to, existing);
        if (issue !== null) throw new clsAppError("REMOTE_NAME_INVALID", issue);
        this.assertConfirmed(input, existing, rt.configPath);
        planRemoteRename(this.deps, from, to);
        this.assertNotQuitting();

        const session = await this.session(rt, from, to, "변경");
        left.sent = session.newNameSent;
        if (session.outcome === "spawnFailed") {
            throw new clsAppError(
                "RCLONE_FAILED",
                `rclone을 시작하지 못해 이름을 바꾸지 못했습니다. rclone 설정과 작업·북마크는 그대로입니다.`,
            );
        }
        if (!session.closed) {
            left.exited = session.exited;
            throw new clsAppError(
                "RCLONE_FAILED",
                `${NOT_CLOSED_TEXT} ${APP_UNCHANGED} ${f_NewNameGuide(from, to)}`,
            );
        }
        const state = await this.judge(rt, from, to, "변경");
        if (state !== "renamed") throw f_NotRenamed(state, from, to, rt.configPath);

        let saved: itfRemoteRenamePlan;
        try {
            // 재확인과 DB 갱신 사이에 await를 두지 않는다(그 사이 작업·북마크가 바뀌지 않게)
            this.assertConfirmed(input, existing, rt.configPath);
            saved = renameRemoteReferences(this.deps, from, to);
        } catch (e) {
            this.deps.logger.warn(`remote 이름 변경 DB 갱신 실패, 이름 되돌림: code=${f_Code(e)}`);
            throw await this.rollback(rt, from, to, e, left);
        }
        this.deps.logger.info(
            `remote 이름 변경 완료: jobs=${saved.jobs.length} bookmarks=${saved.bookmarks.length}`,
        );
        return {
            name: to,
            updatedJobs: saved.jobs.length,
            updatedBookmarks: saved.bookmarks.length,
        };
    }

    /**
     * 이름을 바꾸기 전의 비교 결과를 모두 버린다(던지지 않음).
     * 끊긴 작업이나 alias 등을 거쳐 연결된 작업은 rev가 그대로여서 다른 저장소를 본 옛 비교 토큰이 통과할 수 있고,
     * 거쳐서 연결된 작업은 앱이 알 수 없다.
     */
    private invalidateCompares(): void {
        try {
            this.deps.compare.invalidateAll();
        } catch (e) {
            this.deps.logger.error("remote 이름 변경 뒤 비교 결과 비우기 실패", e);
        }
    }

    /** 새 이름을 옛 이름으로 되돌리고, 사용자에게 보일 오류를 돌려준다(던지지 않음) */
    private async rollback(
        rt: itfFixedRclone,
        from: string,
        to: string,
        cause: unknown,
        left: itfSessionLeft,
    ): Promise<clsAppError> {
        const changed = cause instanceof clsAppError && cause.code === "CONFIRM_REQUIRED";
        const why = changed
            ? "이름을 바꾸는 동안 작업·북마크가 바뀌었습니다."
            : "작업·북마크를 저장하지 못했습니다.";
        const manual = `${why} rclone에는 새 이름 ‘${to}’이(가), 앱의 작업·북마크에는 옛 이름 ‘${from}’이(가) 남았습니다. 작업·북마크의 리모트를 ‘${to}’(으)로 고치세요.`;
        // Windows의 rclone은 한 글자 새 이름을 거부하므로 시도하지 않는다
        if (isDriveLetterRemoteName(from)) {
            return new clsAppError(
                "STORE_ERROR",
                `${manual} 한 글자 이름으로는 되돌릴 수 없습니다.`,
            );
        }
        let session: itfRenameSessionResult;
        try {
            session = await this.session(rt, to, from, "되돌리기");
        } catch {
            return new clsAppError("STORE_ERROR", manual);
        }
        if (!session.closed) {
            left.exited = session.exited;
            return new clsAppError(
                "STORE_ERROR",
                `${why} 이름을 되돌리는 중 ${NOT_CLOSED_TEXT} ${APP_UNCHANGED} ${f_NewNameGuide(from, to)}`,
            );
        }
        switch (await this.judge(rt, to, from, "되돌리기")) {
            case "renamed":
                return changed
                    ? new clsAppError(
                          "CONFIRM_REQUIRED",
                          `${why} 리모트 이름을 ‘${from}’(으)로 되돌렸습니다. 목록을 다시 확인하세요.`,
                      )
                    : new clsAppError(
                          "STORE_ERROR",
                          `${why} 리모트 이름을 ‘${from}’(으)로 되돌렸고 작업·북마크는 그대로입니다.`,
                      );
            case "unchanged":
                return new clsAppError("STORE_ERROR", manual);
            case "both":
                return new clsAppError(
                    "STORE_ERROR",
                    `${why} ${f_BothText(from, to)} ${APP_UNCHANGED}`,
                );
            default:
                // 되돌리기 저장 중에 없어졌으면 .old는 첫 번째 변경 뒤의 내용(새 이름)이다
                return new clsAppError(
                    "STORE_ERROR",
                    `${why} 이름을 되돌린 뒤 리모트를 확인하지 못했습니다. ${APP_UNCHANGED} 먼저 앱에서 ‘rclone 다시 찾기’를 눌러 리모트가 보이는지 확인하세요. 보이지 않으면: ${f_OldFileGuide(rt.configPath)} ` +
                        `이때 .old 파일에는 새 이름 ‘${to}’이(가) 들어 있고 앱의 작업·북마크는 옛 이름 ‘${from}’을(를) 가리킵니다. 복구한 뒤 ${f_CanRenameBack(from, to) ? `리모트 이름을 ‘${to}’에서 ‘${from}’(으)로 다시 바꾸거나 ` : ""}작업·북마크의 리모트를 ‘${to}’(으)로 고치세요.`,
                );
        }
    }

    /** 이름 변경 세션 하나. 시작 전 검사에 걸리거나 예외가 나면 시작하지 못한 것으로 던진다 */
    private async session(
        rt: itfFixedRclone,
        from: string,
        to: string,
        label: string,
    ): Promise<itfRenameSessionResult> {
        try {
            const r = await this.deps.renameSession({ ...rt, from, to });
            this.deps.logger.info(
                `remote 이름 ${label} 세션: stage=${r.stage} outcome=${r.outcome} sent=${r.newNameSent} closed=${r.closed}`,
            );
            return r;
        } catch (e) {
            this.deps.logger.warn(`remote 이름 ${label} 세션 시작 실패: code=${f_Code(e)}`);
            if (e instanceof clsAppError) throw f_NoDetail(e);
            throw new clsAppError(
                "RCLONE_FAILED",
                "이름 변경을 시작하지 못했습니다. rclone 설정과 작업·북마크는 그대로입니다.",
            );
        }
    }

    /** remote 목록을 다시 읽어 from → to가 됐는지 본다. 이름은 대소문자까지 비교한다 */
    private async judge(
        rt: itfFixedRclone,
        from: string,
        to: string,
        label: string,
    ): Promise<typNameState> {
        let state: typNameState;
        try {
            const names = await this.list(rt);
            const hasFrom = names.includes(from);
            const hasTo = names.includes(to);
            if (hasFrom) state = hasTo ? "both" : "unchanged";
            else state = hasTo ? "renamed" : "none";
        } catch {
            state = "unreadable";
        }
        this.deps.logger.info(`remote 이름 ${label} 판정: ${state}`);
        return state;
    }

    private async list(rt: itfFixedRclone): Promise<string[]> {
        try {
            return await this.deps.rcloneEnv.listRemotesAt(rt.configPath, rt.binaryPath);
        } catch (e) {
            throw f_NoDetail(e);
        }
    }

    /** 기본 conf를 쓰고 이 이름을 대소문자까지 똑같이 가리키는 작업·북마크 */
    private refs(name: string): { jobs: typJob[]; bookmarks: itfRemoteBookmark[] } {
        return {
            jobs: this.deps.jobs
                .list()
                .filter((j) => j.configPathOverride === null && remoteNamesInJob(j).has(name)),
            bookmarks: this.deps.bookmarks.list().filter((b) => b.remoteName === name),
        };
    }

    /** 화면이 확인한 목록(바꿀 것·새 이름을 이미 가리키는 끊긴 것)이 지금과 같은지 */
    private assertConfirmed(
        input: typRemoteConfigRenameInput,
        existing: readonly string[],
        configPath: string,
    ): void {
        const refs = this.refs(input.name);
        const dangling = findDanglingRemoteRefs(this.deps, existing, configPath).find(
            (d) => d.remoteName === input.newName,
        );
        if (
            !f_SameSet(refs.jobs, input.confirmedJobIds) ||
            !f_SameSet(refs.bookmarks, input.confirmedBookmarkIds) ||
            !f_SameSet(dangling?.jobs ?? [], input.confirmedDanglingJobIds) ||
            !f_SameSet(dangling?.bookmarks ?? [], input.confirmedDanglingBookmarkIds)
        ) {
            throw new clsAppError("CONFIRM_REQUIRED", CONFIRM_TEXT);
        }
    }
}

/** 사용자가 앱의 이름 변경으로 옛 이름으로 되돌릴 수 있는지(공백·한글·한 글자 등은 새 이름 규칙에 걸린다) */
function f_CanRenameBack(from: string, to: string): boolean {
    return validateRenameRemoteName(to, from, []) === null;
}

/** 앱에는 옛 이름이 남았는데 rclone에는 새 이름이 있을 때 할 일. 앱에서 되돌릴 수 없는 이름이면 되돌리기는 빼고 안내한다 */
function f_NewNameGuide(from: string, to: string): string {
    const fix = `확인했을 때 새 이름 ‘${to}’이(가) 보이면 옛 이름 ‘${from}’을(를) 쓰는 작업·북마크의 리모트를 ‘${to}’(으)로 고치`;
    return f_CanRenameBack(from, to)
        ? `${fix}거나 리모트 이름을 ‘${from}’(으)로 되돌리세요.`
        : `${fix}세요.`;
}

function f_BothText(a: string, b: string): string {
    return `rclone 설정에 ‘${a}’와(과) ‘${b}’이(가) 모두 있어 이름이 바뀌었는지 알 수 없습니다. rclone 설정에서 두 리모트를 직접 확인하세요.`;
}

/** 바뀌지 않았거나 알 수 없는 상태 → 오류(FR-3 판정표) */
function f_NotRenamed(
    state: Exclude<typNameState, "renamed">,
    from: string,
    to: string,
    configPath: string,
): clsAppError {
    switch (state) {
        case "unchanged":
            return new clsAppError(
                "RCLONE_FAILED",
                "rclone이 이름을 바꾸지 못했습니다. 리모트 이름과 작업·북마크는 그대로입니다.",
            );
        case "both":
            return new clsAppError("RCLONE_FAILED", `${f_BothText(from, to)} ${APP_UNCHANGED}`);
        case "none":
            return new clsAppError(
                "RCLONE_FAILED",
                `rclone 설정에 ‘${from}’도 ‘${to}’도 없습니다. ${APP_UNCHANGED} ${f_OldFileGuide(configPath)}`,
            );
        default:
            return new clsAppError(
                "RCLONE_FAILED",
                `리모트 목록을 다시 읽지 못해 이름이 바뀌었는지 알 수 없습니다. 먼저 앱에서 ‘rclone 다시 찾기’를 눌러 리모트가 보이는지 확인하세요. ${APP_UNCHANGED} ${f_NewNameGuide(from, to)} 리모트가 보이지 않으면: ${f_OldFileGuide(configPath)}`,
            );
    }
}
