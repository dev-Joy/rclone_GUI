/**
 * remote 이름 변경에 따른 작업·북마크 참조 갱신과 끊긴 참조 조회 (INT-20261228-131814 FR-5·6·15).
 *
 * - 미리 보기·확인 목록은 planRemoteRename, 쓰기는 renameRemoteReferences 하나로만 한다(모두 동기).
 * - 작업과 북마크는 트랜잭션 하나로 쓴다. 커밋한 뒤에만 두 캐시를 바꾸고 작업 onChange를 한 번 부른다.
 * - 대소문자까지 같은 참조만 본다. rclone.conf를 따로 지정한 작업(configPathOverride)은 바꾸지 않는다.
 *   다만 따로 지정한 경로가 기본 conf와 같으면 끊긴 참조에는 넣는다(이름을 바꾸면 그 작업도 연결된다).
 *
 * @author dev-Joy 2026-12-28
 */

// ========== External imports ==========
import { win32 } from "node:path";

// ========== Internal imports ==========
import type { clsLogger } from "@/main/lib/logger";
import type { clsJobStore } from "@/main/store/job-store";
import type { clsRemoteStore } from "@/main/store/remote-store";
import type { clsSqliteDb } from "@/main/store/sqlite-db";
import { remoteNameOf } from "@/shared/path-utils";
import type { typJob } from "@/shared/schemas/job";
import type { itfRemoteBookmark } from "@/shared/types/remotes";

export interface itfRemoteRenameStores {
    jobs: clsJobStore;
    bookmarks: clsRemoteStore;
}

/** 새 이름으로 바꾼 값(아직 저장하지 않음) */
export interface itfRemoteRenamePlan {
    jobs: typJob[];
    bookmarks: itfRemoteBookmark[];
}

/** 지금 remote 목록에 없는 이름 하나와 그 이름을 가리키는 작업·북마크 */
export interface itfDanglingRemoteRef {
    remoteName: string;
    jobs: typJob[];
    bookmarks: itfRemoteBookmark[];
}

/** 바꿀 작업·북마크의 새 값을 만들고 저장 검사까지 한다(쓰기 없음). 하나라도 통과하지 못하면 던진다 */
export function planRemoteRename(
    stores: itfRemoteRenameStores,
    from: string,
    to: string,
): itfRemoteRenamePlan {
    return {
        jobs: stores.jobs.prepareRemoteRename(from, to),
        bookmarks: stores.bookmarks.prepareRemoteRename(from, to),
    };
}

/**
 * 지금 값으로 새 값을 다시 만들어 한 트랜잭션으로 저장하고, 저장한 값을 돌려준다.
 * 던지면 DB와 캐시는 모두 그대로다. 커밋 뒤 onChange에서 난 예외는 기록만 한다(던지지 않음).
 */
export function renameRemoteReferences(
    deps: itfRemoteRenameStores & { db: clsSqliteDb; logger: Pick<clsLogger, "error"> },
    from: string,
    to: string,
): itfRemoteRenamePlan {
    const plan = planRemoteRename(deps, from, to);
    if (plan.jobs.length === 0 && plan.bookmarks.length === 0) return plan;
    deps.db.transaction(() => {
        deps.jobs.writeRemoteRename(plan.jobs);
        deps.bookmarks.writeRemoteRename(plan.bookmarks);
    });
    deps.jobs.adoptRemoteRename(plan.jobs);
    deps.bookmarks.adoptRemoteRename(plan.bookmarks);
    if (plan.jobs.length > 0) {
        try {
            deps.jobs.notifyChange();
        } catch (e) {
            deps.logger.error("remote 이름 변경 뒤 작업 변경 알림 실패", e);
        }
    }
    return plan;
}

/** 원본·대상·백업 폴더가 가리키는 remote 이름(중복 제거, 대소문자 그대로) */
export function remoteNamesInJob(
    job: Pick<typJob, "source" | "destination" | "backupDir">,
): Set<string> {
    const names = new Set<string>();
    for (const raw of [job.source, job.destination, job.backupDir]) {
        const name = raw === null ? null : remoteNameOf(raw);
        if (name !== null) names.add(name);
    }
    return names;
}

/** 두 conf 경로가 같은지. Windows 규칙(구분자·`..`·대소문자)으로 문자열만 비교하고 파일은 열지 않는다 */
function f_SameConfPath(a: string, b: string): boolean {
    return win32.normalize(a).toLowerCase() === win32.normalize(b).toLowerCase();
}

/**
 * remotes(configPath의 지금 remote 목록)에 없는 이름을 가리키는 작업·북마크를 이름별로 묶는다(이름 순).
 * rclone.conf를 따로 지정한 작업은 그 경로가 configPath와 같을 때만 넣는다.
 */
export function findDanglingRemoteRefs(
    stores: itfRemoteRenameStores,
    remotes: readonly string[],
    configPath: string,
): itfDanglingRemoteRef[] {
    const known = new Set(remotes);
    const byName = new Map<string, itfDanglingRemoteRef>();
    const f_Ref = (remoteName: string): itfDanglingRemoteRef => {
        let ref = byName.get(remoteName);
        if (!ref) {
            ref = { remoteName, jobs: [], bookmarks: [] };
            byName.set(remoteName, ref);
        }
        return ref;
    };
    for (const job of stores.jobs.list()) {
        const override = job.configPathOverride;
        if (override !== null && !f_SameConfPath(override, configPath)) continue;
        for (const name of remoteNamesInJob(job)) {
            if (!known.has(name)) f_Ref(name).jobs.push(job);
        }
    }
    for (const b of stores.bookmarks.list()) {
        if (!known.has(b.remoteName)) f_Ref(b.remoteName).bookmarks.push(b);
    }
    return [...byName.values()].toSorted((a, b) =>
        a.remoteName < b.remoteName ? -1 : a.remoteName > b.remoteName ? 1 : 0,
    );
}
