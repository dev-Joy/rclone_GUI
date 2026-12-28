/**
 * remote 이름 변경 확인 창의 판정(순수 함수, INT-20261228-131814 FR-9·12·15).
 * 새 이름 검사, 새 이름을 이미 가리키는 끊긴 참조 고르기, 단추 문구, main에 보낼 확인 목록을 만든다.
 *
 * @author dev-Joy 2026-12-28
 */

// ========== Internal imports ==========
import type { typErrorCode } from "@/shared/errors";
import { isNumericRemoteName, validateRenameRemoteName } from "@/shared/remote-name";
import type { typRemoteConfigRenameInput } from "@/shared/schemas/remote-config";
import type { itfRemoteDanglingRef, itfRemoteRenamePreview } from "@/shared/types/remote-config";

/** 결과를 다시 확인해야 하는 실패. 같은 창에서 다시 시도하면 복구 안내가 다른 오류로 덮이므로 막는다 */
const FINAL_ERRORS: ReadonlySet<typErrorCode> = new Set<typErrorCode>([
    "RCLONE_FAILED",
    "STORE_ERROR",
    "REMOTE_NOT_FOUND",
    "INTERNAL",
]);

export function isFinalRenameError(code: typErrorCode): boolean {
    return FINAL_ERRORS.has(code);
}

/** 입력란에 보일 이유. 아직 입력하지 않았으면 null(옛 이름이 숫자뿐이면 바로 이유를 보인다) */
export function renameNameIssue(
    from: string,
    to: string,
    existing: readonly string[],
): string | null {
    if (to === "" && !isNumericRemoteName(from)) return null;
    return validateRenameRemoteName(from, to, existing);
}

/** 새 이름을 대소문자까지 똑같이 가리키는 끊긴 참조. 없으면 null */
export function danglingRefFor(
    preview: Pick<itfRemoteRenamePreview, "danglingRefs">,
    newName: string,
): itfRemoteDanglingRef | null {
    const ref = preview.danglingRefs.find((d) => d.remoteName === newName);
    return ref && ref.jobs.length + ref.bookmarks.length > 0 ? ref : null;
}

/** 작업·북마크 수 문구. 예: "작업 2개·북마크 1개". 둘 다 0이면 null */
export function renameCountText(jobs: number, bookmarks: number): string | null {
    const parts = [
        ...(jobs > 0 ? [`작업 ${jobs}개`] : []),
        ...(bookmarks > 0 ? [`북마크 ${bookmarks}개`] : []),
    ];
    return parts.length > 0 ? parts.join("·") : null;
}

/** 화면이 보여 준 목록 그대로 main에 보낼 입력을 만든다 */
export function toRenameInput(
    name: string,
    newName: string,
    preview: itfRemoteRenamePreview,
): typRemoteConfigRenameInput {
    const dangling = danglingRefFor(preview, newName);
    return {
        name,
        newName,
        confirmedJobIds: preview.jobs.map((j) => j.id),
        confirmedBookmarkIds: preview.bookmarks.map((b) => b.id),
        confirmedDanglingJobIds: dangling?.jobs.map((j) => j.id) ?? [],
        confirmedDanglingBookmarkIds: dangling?.bookmarks.map((b) => b.id) ?? [],
    };
}
