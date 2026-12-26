/**
 * 실행 계획·통계·이력 레코드 스키마와 타입. history.json 저장 형식에 쓴다.
 *
 * @author dev-Joy 2026-10-28
 */

// ========== External imports ==========
import { z } from "zod";

// ========== Internal imports ==========
import {
    zAppErrorPayload,
    zIsoDate,
    zRunMode,
    zRunPhase,
    zRunStatus,
    zRunTrigger,
} from "@/shared/schemas/common";

const zCount = z.number().int().min(0);

export const zRunPlan = z.object({
    sourceFiles: zCount,
    destFiles: zCount,
    createFiles: zCount,
    updateFiles: zCount,
    deleteFiles: zCount,
    transferBytes: zCount,
    deleteBytes: zCount,
    conflictFiles: zCount,
    caseOnlyFiles: zCount,
    /** 전체 범위(INT-002 T-05): 만들 빈 폴더 수. 예전 기록에는 없어 0으로 읽는다 */
    createDirs: zCount.default(0),
    /** sync: 지울 폴더 수(범위 무관, copy는 0). 예전 기록에는 없어 0으로 읽는다 */
    deleteDirs: zCount.default(0),
});
export type typRunPlan = z.infer<typeof zRunPlan>;

export const zRunStats = z.object({
    bytes: zCount,
    totalBytes: zCount,
    transfers: zCount,
    totalTransfers: zCount,
    deletes: zCount,
    deletedDirs: zCount,
    checks: zCount,
    totalChecks: zCount,
    listed: zCount,
    errors: zCount,
    speedBps: z.number().min(0).nullable(),
    /** 앱이 계산한 남은 시간(초). 진행 중이 아니면 화면에 쓰지 않는다(INT-004) */
    etaSeconds: z.number().min(0).nullable(),
    /** 진행 중 파일들의 부분 진행률 합(0 이상, 파일 이름 없음). 예전 기록에는 없어 0으로 읽는다 */
    partialFiles: z.number().min(0).default(0),
    /** 남은 시간을 아직 계산할 수 없음("계산 중"). 예전 기록에는 없어 false로 읽는다 */
    etaPending: z.boolean().default(false),
    elapsedMs: z.number().min(0),
    fatalError: z.boolean(),
    lastError: z.string().nullable(),
});
export type typRunStats = z.infer<typeof zRunStats>;

export const zDeleteSkipReason = z.enum([
    "io_errors_files",
    "io_errors_dirs",
    "max_delete_exceeded",
    "canceled",
    "plan_mismatch",
    "dir_not_empty",
]);
export type typDeleteSkipReason = z.infer<typeof zDeleteSkipReason>;

export const zDeleteDiagnostic = z.object({
    reasons: z.array(zDeleteSkipReason).min(1),
    skippedFilesByIoError: z.boolean(),
    skippedDirsByIoError: z.boolean(),
    /** dir_not_empty 안내용(INT-20261225-220518). 예전 기록에는 없다 */
    hasExcludes: z.boolean().optional(),
    skipLinks: z.boolean().optional(),
    /** 지우려 했지만 대상에 남은 폴더 수 */
    residualDirs: zCount.optional(),
});
export type typDeleteDiagnostic = z.infer<typeof zDeleteDiagnostic>;

export const zRunRecord = z.object({
    id: z.uuid(),
    jobId: z.uuid(),
    jobName: z.string(),
    mode: zRunMode,
    dryRun: z.boolean(),
    trigger: zRunTrigger,
    status: zRunStatus,
    phase: zRunPhase,
    startedAt: zIsoDate,
    finishedAt: zIsoDate.nullable(),
    durationMs: z.number().min(0).nullable(),
    plan: zRunPlan.nullable(),
    preflight: zRunStats.nullable(),
    stats: zRunStats.nullable(),
    exitCode: z.number().int().nullable(),
    pid: z.number().int().nullable(),
    error: zAppErrorPayload.nullable(),
    logFile: z.string().nullable(),
    /**
     * 실제 전송(dry-run·사전 확인 아님) rclone을 시작했는지. 대상에 쓰기 시작했을 수 있다는 뜻이다.
     * 이 필드가 생기기 전의 기록에는 없다.
     */
    transferStarted: z.boolean().optional(),
    /**
     * 실제 실행에서 지우거나 덮어쓴 파일을 옮긴 위치(--backup-dir, 실행별 하위 폴더 포함, INT-003 T-03).
     * 백업 폴더가 없거나 dry-run이면 없다. 이 필드가 생기기 전의 기록에도 없다.
     */
    backupDir: z.string().nullable().optional(),
    /**
     * 실제 sync에서 삭제 생략·중단·미달이 감지된 원인 진단(INT-20261213-214800).
     * 정상 완료·copy·dry-run·이 필드가 생기기 전의 기록에는 없다.
     */
    deleteDiagnostic: zDeleteDiagnostic.optional(),
});
export type typRunRecord = z.infer<typeof zRunRecord>;

export const zHistoryFile = z.object({
    version: z.literal(1),
    records: z.array(zRunRecord),
});
export type typHistoryFile = z.infer<typeof zHistoryFile>;

/**
 * run:start 입력. 실제 실행(dryRun:false)은 비교의 planToken과 확인한 삭제 수가 필요하다
 * (main이 계획에서 삭제 수를 다시 계산해 맞춰 본다). sync의 폴더 삭제가 있으면
 * confirmedDeleteDirs도 맞아야 한다(없으면 0으로 본다). 대량 삭제(isLargeDelete)는 confirmLargeDeletes도
 * 필요하다. 알 수 없는 키는 거부한다.
 */
export const zStartRunInput = z
    .object({
        jobId: z.uuid(),
        dryRun: z.boolean(),
        planToken: z.string().min(1).max(200).optional(),
        confirmedDeletes: zCount.optional(),
        confirmedDeleteDirs: zCount.optional(),
        confirmLargeDeletes: z.boolean().optional(),
    })
    .strict();
export type typStartRunInput = z.infer<typeof zStartRunInput>;

export const zRunIdInput = z.object({ runId: z.uuid() }).strict();
export type typRunIdInput = z.infer<typeof zRunIdInput>;

/** run:command 입력. 명령 복사는 작업 하나를 고른다 */
export const zRunCommandInput = z.object({ jobId: z.uuid() }).strict();
export type typRunCommandInput = z.infer<typeof zRunCommandInput>;

/** userData/active-run.json: 실행 중 앱이 비정상 종료됐을 때 남은 rclone을 찾는 기록 */
export const zActiveRunFile = z.object({
    version: z.literal(1),
    runId: z.uuid(),
    jobId: z.uuid(),
    pid: z.number().int().positive(),
    startedAt: zIsoDate,
    /** 실행 파일 이름(예: rclone.exe). PID 재사용 확인용 */
    imageName: z.string().min(1).max(260),
});
export type typActiveRunFile = z.infer<typeof zActiveRunFile>;
