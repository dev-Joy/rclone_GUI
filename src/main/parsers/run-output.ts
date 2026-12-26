/**
 * 실행(copy·sync) 출력 해석. 순수 함수 (tests/fixtures의 실제 rclone 출력으로 테스트).
 *
 * - createDryRunCollector: dry-run 로그의 skipped 동작을 세고 샘플을 모은다.
 * - decideRunOutcome: 종료 결과 → 이력 상태·오류 (MVP_SPEC §8.6, 취소가 최우선).
 * - parseTasklistCsv: `tasklist /FO CSV /NH` 출력 → 이미지 이름·PID (고아 rclone 확인용).
 *
 * @author dev-Joy 2026-10-28
 */

// ========== Internal imports ==========
import { parseLogLine, type itfParsedLogLine } from "@/main/parsers/log-parser";
import { classifyAbnormalExit, formatExitCode, toInt32ExitCode } from "@/shared/exit-code";
import type { typAppErrorPayload, typRunMode, typRunStatus } from "@/shared/schemas/common";
import type {
    typDeleteDiagnostic,
    typDeleteSkipReason,
    typRunPlan,
    typRunStats,
} from "@/shared/schemas/run";
import { DRY_RUN_SAMPLE_LIMIT, type itfDryRunSummary } from "@/shared/types/run";

export interface itfDryRunCollector {
    push(line: itfParsedLogLine): void;
    /** 지금까지 센 결과(복사본) */
    summary(): itfDryRunSummary;
}

function f_Sample(list: string[], object: string | null, limit: number): void {
    if (object !== null && list.length < limit) list.push(object);
}

/**
 * dry-run 로그 수집기. 폴더 수정시간("set directory modification time")은 파서가 dirTime으로 나누므로
 * 세지 않는다(rclone-notes #26). touch는 size가 있는 줄만 센다(rclone-notes #6).
 * backupMove(--backup-dir의 덮어쓰기 이동)는 copy 줄이 따로 나오므로 세지 않는다(rclone-notes #28).
 */
export function createDryRunCollector(sampleLimit = DRY_RUN_SAMPLE_LIMIT): itfDryRunCollector {
    const s: itfDryRunSummary = {
        copyFiles: 0,
        copyBytes: 0,
        deleteFiles: 0,
        deleteBytes: 0,
        touchFiles: 0,
        removeDirs: 0,
        copySamples: [],
        deleteSamples: [],
        touchSamples: [],
    };
    return {
        push: (line) => {
            switch (line.skipped) {
                case "copy":
                    s.copyFiles += 1;
                    s.copyBytes += Math.max(0, line.size ?? 0);
                    f_Sample(s.copySamples, line.object, sampleLimit);
                    break;
                case "delete":
                    s.deleteFiles += 1;
                    s.deleteBytes += Math.max(0, line.size ?? 0);
                    f_Sample(s.deleteSamples, line.object, sampleLimit);
                    break;
                case "touch":
                    if (line.size === null) break;
                    s.touchFiles += 1;
                    f_Sample(s.touchSamples, line.object, sampleLimit);
                    break;
                case "removeDir":
                    s.removeDirs += 1;
                    break;
                default:
                    break;
            }
        },
        summary: () => ({
            ...s,
            copySamples: [...s.copySamples],
            deleteSamples: [...s.deleteSamples],
            touchSamples: [...s.touchSamples],
        }),
    };
}

export interface itfRunOutcomeInput {
    /** 사용자가 취소했거나 프로세스가 취소로 끝남 */
    canceled: boolean;
    /** 원값(부호 없는 DWORD) 또는 정규화 값 모두 허용(내부에서 정규화) */
    exitCode: number | null;
    /** 마지막 stats (없으면 null) */
    stats: typRunStats | null;
    /** 마지막 오류 줄 몇 개(비밀값 가림). 오류 detail로 쓴다 */
    errorLines: readonly string[];
    /** 자주 나는 오류 안내(hintForRcloneError) */
    hint: string | null;
    /** rclone stderr 끝부분(process.ts의 stderrTail). Go 충돌·신호 표지 확인용 */
    stderrTail: string;
    /** 작업 모드(실제 sync 진단용) */
    mode?: typRunMode;
    /** 미리보기 여부(true면 삭제 잔류 진단 미생성) */
    dryRun?: boolean;
    /** 비교 계획(삭제 예정 수 대비 실제 삭제 수 비교용) */
    plan?: typRunPlan | null;
    /** 로그에서 IO 오류로 파일 삭제 생략이 감지되었는지 */
    skippedDeleteFiles?: boolean;
    /** 로그에서 IO 오류로 폴더 삭제 생략이 감지되었는지 */
    skippedDeleteDirs?: boolean;
}

export interface itfRunOutcome {
    status: typRunStatus;
    error: typAppErrorPayload | null;
    deleteDiagnostic?: typDeleteDiagnostic;
}

function f_Error(
    code: typAppErrorPayload["code"],
    message: string,
    lines: readonly string[],
): typAppErrorPayload {
    return lines.length > 0 ? { code, message, detail: lines.join("\n") } : { code, message };
}

function f_WithHint(message: string, hint: string | null): string {
    return hint ? `${message} ${hint}` : message;
}

/** stderr 끝부분의 JSON이 아닌 줄이 Go 충돌 표지(`panic: `·`fatal error: `·`Exception 0x`)로 시작하는지 (FR-5) */
function f_HasGoCrashMarker(stderrTail: string): boolean {
    for (const line of stderrTail.split(/\r?\n/)) {
        const p = parseLogLine(line);
        if (!p.raw) continue;
        if (
            line.startsWith("panic: ") ||
            line.startsWith("fatal error: ") ||
            line.startsWith("Exception 0x")
        ) {
            return true;
        }
    }
    return false;
}

/** stderr 끝부분의 JSON 로그 msg가 `Signal received: `로 시작하는지 (FR-5a) */
function f_HasSignalMarker(stderrTail: string): boolean {
    for (const line of stderrTail.split(/\r?\n/)) {
        const p = parseLogLine(line);
        if (p.raw) continue;
        if (p.message.startsWith("Signal received: ")) return true;
    }
    return false;
}

/** 외부 종료(코드) 문구 (FR-8) */
function f_KilledMessage(code: string, hint: string | null): string {
    return f_WithHint(
        `rclone이 외부에서 종료된 것으로 보입니다(종료 코드 ${code}, 오류 기록 없음). 다시 비교한 뒤 실행하면 아직 반영되지 않은 것만 처리합니다. 계속 반복되면 백신이나 다른 프로그램이 rclone을 끝내는지 확인하세요.`,
        hint,
    );
}

/** 중단 신호 종료 문구 (FR-8) */
function f_SignalMessage(code: string, hint: string | null): string {
    return f_WithHint(
        `rclone이 중단 신호를 받고 종료했습니다(종료 코드 ${code}). 다시 비교한 뒤 실행하면 아직 반영되지 않은 것만 처리합니다. 계속 반복되면 다른 프로그램이 rclone에 중단 신호를 보내는지 확인하세요.`,
        hint,
    );
}

/** 충돌 문구 (FR-8) */
function f_CrashedMessage(code: string, hint: string | null): string {
    return f_WithHint(
        `rclone이 비정상 종료했습니다(종료 코드 ${code}). 충돌일 수 있습니다. 다시 실행해도 반복되면 rclone 버전을 바꿔 보세요.`,
        hint,
    );
}

/** 실제 sync의 삭제 생략·중단·미달 진단을 산출한다. copy·dryRun·정상 완료(오류/생략 없음)는 undefined */
function f_BuildDeleteDiagnostic(
    input: itfRunOutcomeInput,
    status: typRunStatus,
    exitCode: number | null,
): typDeleteDiagnostic | undefined {
    if (input.dryRun === true || input.mode !== "sync") return undefined;
    const skippedFiles = input.skippedDeleteFiles === true;
    const skippedDirs = input.skippedDeleteDirs === true;
    const reasons: typDeleteSkipReason[] = [];
    if (skippedFiles) reasons.push("io_errors_files");
    if (skippedDirs) reasons.push("io_errors_dirs");
    if (exitCode === 7) reasons.push("max_delete_exceeded");
    const plan = input.plan ?? null;
    const hasPlannedDeletes = plan !== null && (plan.deleteFiles > 0 || plan.deleteDirs > 0);
    if (status === "canceled" && hasPlannedDeletes) reasons.push("canceled");
    if (
        hasPlannedDeletes &&
        input.stats !== null &&
        (input.stats.deletes < plan.deleteFiles || input.stats.deletedDirs < plan.deleteDirs) &&
        (status !== "success" || skippedFiles || skippedDirs)
    ) {
        reasons.push("plan_mismatch");
    }
    if (reasons.length === 0) return undefined;
    return {
        reasons,
        skippedFilesByIoError: skippedFiles,
        skippedDirsByIoError: skippedDirs,
    };
}

function f_AttachDiagnostic(
    outcome: itfRunOutcome,
    input: itfRunOutcomeInput,
    exitCode: number | null,
): itfRunOutcome {
    const deleteDiagnostic = f_BuildDeleteDiagnostic(input, outcome.status, exitCode);
    return deleteDiagnostic ? { ...outcome, deleteDiagnostic } : outcome;
}

/**
 * 종료 결과 → 상태. 취소 > exit 3 > exit 7 > exit 0(오류 수로 success/partial) > Go 충돌 표지 >
 * exit 1 + 신호 표지 > 외부 종료 집합 > NTSTATUS 충돌 > 그 밖의 실패 (INT-005 FR-7, §6.4)
 */
export function decideRunOutcome(input: itfRunOutcomeInput): itfRunOutcome {
    const { stats, errorLines, hint } = input;
    const exitCode = toInt32ExitCode(input.exitCode);
    const f_Done = (outcome: itfRunOutcome): itfRunOutcome =>
        f_AttachDiagnostic(outcome, input, exitCode);
    if (input.canceled) {
        return f_Done({
            status: "canceled",
            error: {
                code: "CANCELED",
                message: "실행을 중지했습니다. 이미 복사된 파일은 대상에 남습니다.",
            },
        });
    }
    if (exitCode === 3) {
        return f_Done({
            status: "failed",
            error: f_Error(
                "PATH_NOT_FOUND",
                "원본 또는 대상 폴더를 찾지 못했습니다. 경로를 확인하세요.",
                errorLines,
            ),
        });
    }
    if (exitCode === 7) {
        return f_Done({
            status: "failed",
            error: f_Error(
                "MAX_DELETE_EXCEEDED",
                "삭제 안전 한도를 넘어 중단했습니다. 일부 파일은 이미 반영되었을 수 있습니다.",
                errorLines,
            ),
        });
    }
    if (exitCode === 0) {
        const errors = stats?.errors ?? 0;
        if (errors > 0) {
            return f_Done({
                status: "partial",
                error: f_Error(
                    "RCLONE_FAILED",
                    `오류 ${errors}건이 있었습니다. 로그를 확인하세요.`,
                    errorLines,
                ),
            });
        }
        return f_Done({ status: "success", error: null });
    }
    const shown = formatExitCode(exitCode);
    // Go 충돌 표지는 종료 코드와 상관없이 충돌로 본다(주로 exit 2)
    if (f_HasGoCrashMarker(input.stderrTail)) {
        return f_Done({
            status: "failed",
            error: f_Error("RCLONE_CRASHED", f_CrashedMessage(shown, hint), errorLines),
        });
    }
    // 중단 신호는 rclone이 직접 남긴 기록이므로 오류 줄과 상관없이 외부 종료로 본다(FR-3a)
    if (exitCode === 1 && f_HasSignalMarker(input.stderrTail)) {
        return f_Done({
            status: "failed",
            error: f_Error("RCLONE_KILLED", f_SignalMessage(shown, hint), errorLines),
        });
    }
    const abnormal = classifyAbnormalExit(exitCode);
    // 오류 줄이 있으면 원인을 단정하지 않고 일반 실패로 둔다(FR-6)
    if (abnormal === "killed" && errorLines.length === 0) {
        return f_Done({
            status: "failed",
            error: f_Error("RCLONE_KILLED", f_KilledMessage(shown, hint), errorLines),
        });
    }
    if (abnormal === "crash") {
        return f_Done({
            status: "failed",
            error: f_Error("RCLONE_CRASHED", f_CrashedMessage(shown, hint), errorLines),
        });
    }
    return f_Done({
        status: "failed",
        error: f_Error(
            "RCLONE_FAILED",
            `rclone이 오류로 끝났습니다(exit ${shown}).${hint ? ` ${hint}` : ""}`,
            errorLines,
        ),
    });
}

export interface itfResidualDirsInput {
    /** 지우려 했지만 대상에 남은 폴더 수 */
    residualDirs: number;
    hasExcludes: boolean;
    skipLinks: boolean;
}

/** 성공한 sync에 남은 폴더가 있으면 dir_not_empty 진단을 붙인다. 상태는 바꾸지 않는다 */
export function withResidualDirs(outcome: itfRunOutcome, i: itfResidualDirsInput): itfRunOutcome {
    if (outcome.status !== "success" || i.residualDirs <= 0) return outcome;
    const prev = outcome.deleteDiagnostic;
    return {
        ...outcome,
        deleteDiagnostic: {
            reasons: [...(prev?.reasons ?? []), "dir_not_empty"],
            skippedFilesByIoError: prev?.skippedFilesByIoError ?? false,
            skippedDirsByIoError: prev?.skippedDirsByIoError ?? false,
            hasExcludes: i.hasExcludes,
            skipLinks: i.skipLinks,
            residualDirs: i.residualDirs,
        },
    };
}

export interface itfTasklistRow {
    imageName: string;
    pid: number;
}

/** CSV 한 줄의 따옴표 필드들 */
function f_CsvFields(line: string): string[] {
    const fields: string[] = [];
    const re = /"((?:[^"]|"")*)"/g;
    for (const m of line.matchAll(re)) fields.push(m[1]!.replaceAll('""', '"'));
    return fields;
}

/**
 * `tasklist /FI "PID eq N" /FO CSV /NH` 출력 해석. 예: "rclone.exe","1234","Console","1","12,345 K"
 * 일치하는 프로세스가 없을 때의 안내("INFO: …", 한국어 "정보: …")와 형식이 다른 줄은 무시한다.
 */
export function parseTasklistCsv(stdout: string): itfTasklistRow[] {
    const rows: itfTasklistRow[] = [];
    for (const raw of stdout.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line.startsWith('"')) continue;
        const fields = f_CsvFields(line);
        const image = fields[0];
        const pidText = fields[1];
        if (!image || !pidText || !/^\d+$/.test(pidText)) continue;
        rows.push({ imageName: image, pid: Number(pidText) });
    }
    return rows;
}
