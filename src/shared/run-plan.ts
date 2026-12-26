/**
 * 비교 요약 → 실행 계획, 계획과 dry-run 결과 맞춰 보기 (MVP_SPEC §8.4). 순수 함수.
 *
 * - copy는 대상에서 지우지 않으므로 삭제 예정 수가 항상 0이다.
 * - 내용이 같고 수정시간만 다른 파일은 diff에서 "변경"이지만 rclone은 복사하지 않고 시간만 맞춘다
 *   (rclone-notes #1). 그래서 "복사 + 시간만 맞춤 == 새 파일 + 변경"으로 맞춰 본다.
 * - 실제 sync 직전 사전 확인(checkPreflight)은 여기에 삭제 수(수집기·stats 둘 다)와 오류 0을 더 본다.
 *   바이트는 비교하지 않는다(시간만 맞춤 파일 때문에 계획 바이트와 달라질 수 있음, Phase 7 결정 D3).
 * - 전체 범위와 모든 sync(compareListsDirs)의 사전 확인은 폴더 삭제 수(수집기 remove directory·stats deletedDirs)도 본다
 *   (rclone-notes #23). 폴더 생성 수는 dry-run의 make directory와 정의가 달라 비교하지 않는다(#22).
 *
 * @author dev-Joy 2026-10-28
 */

// ========== Internal imports ==========
import type { typRunMode } from "@/shared/schemas/common";
import type { typJob } from "@/shared/schemas/job";
import type { typRunPlan, typRunStats } from "@/shared/schemas/run";
import type { itfCompareSummary } from "@/shared/types/compare";
import type { itfDryRunSummary } from "@/shared/types/run";

/**
 * 비교에서 폴더 목록도 읽는지. sync는 범위와 관계없이 대상에만 있는 빈 폴더를 지우므로(rclone-notes #23)
 * 파일만 범위여도 폴더를 본다.
 */
export function compareListsDirs(job: Pick<typJob, "mode" | "scope">): boolean {
    return job.scope === "all" || job.mode === "sync";
}

/** 비교 요약으로 실행 계획을 만든다. copy는 삭제 0 */
export function planFromCompare(summary: itfCompareSummary, mode: typRunMode): typRunPlan {
    const deletes = mode === "sync";
    return {
        sourceFiles: summary.sourceFiles,
        destFiles: summary.destFiles,
        createFiles: summary.createFiles,
        updateFiles: summary.updateFiles,
        deleteFiles: deletes ? summary.deleteFiles : 0,
        transferBytes: summary.transferBytes,
        deleteBytes: deletes ? summary.deleteBytes : 0,
        conflictFiles: summary.conflictFiles,
        caseOnlyFiles: summary.caseOnlyFiles,
        createDirs: summary.createDirs,
        deleteDirs: deletes ? summary.deleteDirs : 0,
    };
}

/** 실행하면 대상에서 지울 파일 수 (실제 실행 전 확인한 수와 맞춰 본다) */
export function expectedDeletes(summary: itfCompareSummary, mode: typRunMode): number {
    return planFromCompare(summary, mode).deleteFiles;
}

/** 실행하면 대상에서 지울 폴더 수 (sync만, 확인한 수와 맞춰 본다) */
export function expectedDeleteDirs(summary: itfCompareSummary, mode: typRunMode): number {
    return planFromCompare(summary, mode).deleteDirs;
}

/** 지울 파일 + 폴더 수(삭제가 있는지·자동 삭제 한도 판단용) */
export function plannedDeleteCount(plan: Pick<typRunPlan, "deleteFiles" | "deleteDirs">): number {
    return plan.deleteFiles + plan.deleteDirs;
}

/**
 * 실행하면 바뀌는 것이 있는지(자동 noop·수동 "바꿀 것 없음" 판정, INT-003 FR-33).
 * 대상이 빈 폴더를 만들 수 없으면(false) 폴더 생성은 세지 않는다(실행해도 생기지 않아 매번 남음).
 * true·null은 지금과 같다. 삭제 수는 그대로 센다(삭제 판정에는 영향 없음)
 */
export function hasPlannedChanges(
    plan: Pick<
        typRunPlan,
        "createFiles" | "updateFiles" | "createDirs" | "deleteFiles" | "deleteDirs"
    >,
    destCanHaveEmptyDirs: boolean | null,
): boolean {
    const createDirs = destCanHaveEmptyDirs === false ? 0 : plan.createDirs;
    return plan.createFiles + plan.updateFiles + createDirs + plannedDeleteCount(plan) > 0;
}

export interface itfPlanMatch {
    ok: boolean;
    /** 다른 항목 설명. 예: "복사: 계획 4개, 미리보기 3개 + 시간만 맞춤 0개" */
    mismatches: string[];
}

/** 계획(비교)과 dry-run 결과가 같은 일을 하는지 */
export function matchPlanWithDryRun(plan: typRunPlan, dry: itfDryRunSummary): itfPlanMatch {
    const mismatches: string[] = [];
    const planned = plan.createFiles + plan.updateFiles;
    const actual = dry.copyFiles + dry.touchFiles;
    if (planned !== actual) {
        mismatches.push(
            `복사: 계획 ${planned}개, 미리보기 ${dry.copyFiles}개 + 시간만 맞춤 ${dry.touchFiles}개`,
        );
    }
    if (plan.deleteFiles !== dry.deleteFiles) {
        mismatches.push(`삭제: 계획 ${plan.deleteFiles}개, 미리보기 ${dry.deleteFiles}개`);
    }
    return { ok: mismatches.length === 0, mismatches };
}

export interface itfPreflightOptions {
    /** 전체 범위·모든 sync: 폴더 삭제 수(수집기·stats)도 계획과 맞춰 본다 */
    compareDirs: boolean;
}

/**
 * 실제 sync 직전 사전 확인(dry-run)이 계획과 같은지 (MVP_SPEC §8.4, S14).
 * matchPlanWithDryRun + stats.deletes == 계획 삭제 수 + stats.errors == 0. stats가 없으면 불일치로 본다.
 * compareDirs면 remove directory 수와 stats.deletedDirs도 계획 폴더 삭제 수와 같아야 한다.
 */
export function checkPreflight(
    plan: typRunPlan,
    dry: itfDryRunSummary,
    stats: typRunStats | null,
    opts: itfPreflightOptions = { compareDirs: false },
): itfPlanMatch {
    const mismatches = [...matchPlanWithDryRun(plan, dry).mismatches];
    if (opts.compareDirs && dry.removeDirs !== plan.deleteDirs) {
        mismatches.push(`폴더 삭제: 계획 ${plan.deleteDirs}개, 사전 확인 ${dry.removeDirs}개`);
    }
    if (stats === null) {
        mismatches.push("사전 확인 통계를 받지 못했습니다.");
    } else {
        if (stats.deletes !== plan.deleteFiles) {
            mismatches.push(`삭제(통계): 계획 ${plan.deleteFiles}개, 사전 확인 ${stats.deletes}개`);
        }
        if (opts.compareDirs && stats.deletedDirs !== plan.deleteDirs) {
            mismatches.push(
                `폴더 삭제(통계): 계획 ${plan.deleteDirs}개, 사전 확인 ${stats.deletedDirs}개`,
            );
        }
        if (stats.errors > 0) mismatches.push(`사전 확인 중 오류 ${stats.errors}건`);
    }
    return { ok: mismatches.length === 0, mismatches };
}
