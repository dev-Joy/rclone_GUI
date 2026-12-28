/**
 * "로그 폴더 열기" 공용 동작. 실패하면 오류 토스트를 띄운다.
 *
 * @author dev-Joy 2026-12-28
 */

// ========== Internal imports ==========
import { errorText, getApi, unwrap } from "@/lib/api";
import { useToastStore } from "@/stores/toast-store";

export function openLogsFolder(): void {
    unwrap(getApi().app.openLogsFolder()).catch((e: unknown) =>
        useToastStore.getState().push("error", errorText(e)),
    );
}
