/**
 * 실제 sync에서 삭제 대상이 지워지지 않고 남았을 때의 원인 진단 안내 문구.
 * 표시만 한다(안전 규칙·삭제 동작은 바꾸지 않음). Node·DOM 의존 없음.
 *
 * @author dev-Joy 2026-12-13
 */

// ========== Internal imports ==========
import type { typDeleteDiagnostic, typDeleteSkipReason, typRunRecord } from "@/shared/schemas/run";

// ========== Types 정의 ==========
export interface itfDeleteDiagnosticNotice {
    title: string;
    detail: string;
    action: string;
    shortNotice: string;
}

export type typDeleteDiagnosticInput = Pick<typRunRecord, "mode" | "dryRun" | "deleteDiagnostic">;

// ========== 내부 함수 ==========

const REASON_LABEL: Record<typDeleteSkipReason, string> = {
    max_delete_exceeded: "삭제 안전 한도(--max-delete) 초과",
    io_errors_files: "IO 오류로 인한 파일 삭제 생략",
    io_errors_dirs: "IO 오류로 인한 폴더 삭제 생략",
    canceled: "삭제 단계 완료 전 중지",
    plan_mismatch: "계획 대비 실제 삭제 수 미달",
    dir_not_empty: "비어 있지 않은 폴더가 남음",
};

function f_PickPrimary(reasons: readonly typDeleteSkipReason[]): typDeleteSkipReason {
    if (reasons.includes("max_delete_exceeded")) return "max_delete_exceeded";
    if (reasons.includes("io_errors_files")) return "io_errors_files";
    if (reasons.includes("io_errors_dirs")) return "io_errors_dirs";
    if (reasons.includes("canceled")) return "canceled";
    if (reasons.includes("dir_not_empty")) return "dir_not_empty";
    return "plan_mismatch";
}

/** 폴더 안에 남은 항목. 어떤 설정 때문인지 모르면 null */
function f_LeftoverText(diag: typDeleteDiagnostic): string | null {
    const parts: string[] = [];
    if (diag.hasExcludes) parts.push("제외 패턴에 맞는 파일");
    if (diag.skipLinks) parts.push("건너뛴 심볼릭 링크");
    return parts.length === 0 ? null : parts.join("이나 ");
}

function f_DescribePrimary(
    primary: typDeleteSkipReason,
    reasons: readonly typDeleteSkipReason[],
    diag: typDeleteDiagnostic,
): itfDeleteDiagnosticNotice {
    switch (primary) {
        case "max_delete_exceeded":
            return {
                title: "삭제 안전 한도를 넘어 일부 삭제 대상이 대상 폴더에 남았습니다.",
                detail: "rclone이 삭제 안전 한도(--max-delete)에 도달해 삭제를 중단했습니다.",
                action: "다시 비교해 남은 삭제 대상을 확인한 뒤 실행하세요.",
                shortNotice: "삭제 안전 한도를 넘어 대상 폴더에 삭제 대상이 남았을 수 있습니다.",
            };
        case "io_errors_files":
        case "io_errors_dirs": {
            const both = reasons.includes("io_errors_files") && reasons.includes("io_errors_dirs");
            const target = both ? "파일·폴더" : primary === "io_errors_files" ? "파일" : "폴더";
            return {
                title: `IO 오류 때문에 대상 ${target} 삭제를 건너뛰어 항목이 남았습니다.`,
                detail: `전송 중 IO 오류가 발생해 rclone 안전 동작으로 대상 ${target} 삭제가 생략되었습니다.`,
                action: "실행 로그에서 오류 파일·충돌을 해결한 뒤 다시 비교해 실행하세요.",
                shortNotice: `IO 오류로 대상 ${target} 삭제가 생략되어 항목이 남았습니다.`,
            };
        }
        case "canceled":
            return {
                title: "삭제 단계가 끝나기 전에 중지되어 대상 폴더에 삭제 대상이 남았을 수 있습니다.",
                detail: "rclone sync는 복사 뒤에 삭제를 진행하므로 중지 시 삭제가 실행되지 않았을 수 있습니다.",
                action: "다시 비교해 남은 삭제 대상을 확인한 뒤 실행하세요.",
                shortNotice: "삭제 단계 전에 중지되어 대상에 삭제 대상이 남았을 수 있습니다.",
            };
        case "dir_not_empty": {
            const count = diag.residualDirs ? ` ${diag.residualDirs}개` : "";
            const left = f_LeftoverText(diag);
            return {
                title: `비어 있지 않은 폴더${count}가 지워지지 않고 대상 폴더에 남았습니다.`,
                detail: left
                    ? `rclone은 비어 있지 않은 폴더를 지우지 않습니다. 폴더 안에 남은 것은 ${left}일 수 있습니다.`
                    : "rclone은 비어 있지 않은 폴더를 지우지 않습니다. 폴더 안에 동기화하지 않는 항목이 남아 있을 수 있습니다.",
                action: "대상 폴더에서 남은 항목을 직접 확인해 지우거나 제외 패턴을 조정한 뒤 다시 비교하세요.",
                shortNotice: left
                    ? `비어 있지 않은 폴더${count}가 지워지지 않고 대상에 남았습니다(${left}일 수 있음). 대상 폴더를 확인하세요.`
                    : `비어 있지 않은 폴더${count}가 지워지지 않고 대상에 남았습니다. 대상 폴더를 확인하세요.`,
            };
        }
        case "plan_mismatch":
            return {
                title: "계획한 삭제 수보다 적게 삭제되어 대상 폴더에 항목이 남았을 수 있습니다.",
                detail: "비교 계획에서 예정한 삭제 수만큼 실제 삭제가 완료되지 않았습니다.",
                action: "실행 로그와 제외 패턴·동기화 범위 설정을 확인한 뒤 다시 비교하세요.",
                shortNotice: "계획보다 적게 삭제되어 대상에 항목이 남았을 수 있습니다.",
            };
    }
}

// ========== export 함수 ==========

/**
 * 실제 sync 실행 기록의 삭제 잔류 진단을 한국어 안내 문구로 바꾼다.
 * copy·dry-run·진단 없음이면 null을 돌려준다(오탐 차단).
 */
export function describeDeleteDiagnostic(
    rec: typDeleteDiagnosticInput,
): itfDeleteDiagnosticNotice | null {
    if (rec.dryRun || rec.mode !== "sync") return null;
    const diag = rec.deleteDiagnostic;
    if (!diag || diag.reasons.length === 0) return null;
    const unique = Array.from(new Set(diag.reasons));
    const primary = f_PickPrimary(unique);
    const base = f_DescribePrimary(primary, unique, diag);
    const extraReasons = unique.filter((r) => {
        if (r === primary) return false;
        if (
            (primary === "io_errors_files" && r === "io_errors_dirs") ||
            (primary === "io_errors_dirs" && r === "io_errors_files")
        ) {
            return false;
        }
        return true;
    });
    if (extraReasons.length === 0) return base;
    const extraText = extraReasons.map((r) => REASON_LABEL[r]).join(", ");
    return {
        ...base,
        detail: `${base.detail} (함께 감지된 원인: ${extraText})`,
    };
}
