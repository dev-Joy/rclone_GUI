/**
 * 토스트 알림 자동 닫힘 정책·타이머 컨트롤러·스토어 하위 호환 단위 테스트.
 *
 * @author dev-Joy 2026-12-26
 */

// ========== External imports ==========
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ========== Internal imports ==========
import {
    createToastTimerController,
    getToastAutoDismissMs,
    MAX_TOASTS,
    TOAST_AUTO_DISMISS_MS,
    useToastStore,
    type itfToast,
    type typToastLevel,
} from "@/stores/toast-store";

function f_Store() {
    return useToastStore.getState();
}

function f_Toast(id: number, level: typToastLevel, message = `메시지 ${id}`): itfToast {
    return { id, level, message };
}

beforeEach(() => {
    vi.useFakeTimers();
    useToastStore.setState(useToastStore.getInitialState(), true);
});

afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
});

describe("toast-store 자동 닫힘 정책", () => {
    it("심각도별 자동 닫힘 시간(info/success 4초, warning 8초, error 수동 유지)을 반환한다", () => {
        expect(TOAST_AUTO_DISMISS_MS).toEqual({
            info: 4_000,
            success: 4_000,
            warning: 8_000,
            error: null,
        });
        expect(getToastAutoDismissMs("info")).toBe(4_000);
        expect(getToastAutoDismissMs("success")).toBe(4_000);
        expect(getToastAutoDismissMs("warning")).toBe(8_000);
        expect(getToastAutoDismissMs("error")).toBeNull();
    });
});

describe("useToastStore 하위 호환", () => {
    it("push는 자체 타이머를 만들지 않고 60초가 지나도 상태를 유지한다", () => {
        f_Store().push("info", "안내");
        f_Store().push("success", "완료");
        expect(vi.getTimerCount()).toBe(0);
        vi.advanceTimersByTime(60_000);
        expect(f_Store().toasts).toHaveLength(2);
    });

    it("MAX_TOASTS(5)를 초과하면 가장 오래된 토스트를 퇴거한다", () => {
        for (let i = 1; i <= MAX_TOASTS + 2; i++) {
            f_Store().push("info", `메시지 ${i}`);
        }
        expect(f_Store().toasts).toHaveLength(MAX_TOASTS);
        expect(f_Store().toasts.map((t) => t.message)).toEqual([
            "메시지 3",
            "메시지 4",
            "메시지 5",
            "메시지 6",
            "메시지 7",
        ]);
    });

    it("dismiss는 대상 ID만 제거하고 미존재 ID 호출에도 멱등하게 동작한다", () => {
        f_Store().push("info", "첫째");
        f_Store().push("warning", "둘째");
        const firstId = f_Store().toasts[0]?.id ?? -1;
        f_Store().dismiss(firstId);
        expect(f_Store().toasts).toHaveLength(1);
        expect(f_Store().toasts[0]?.message).toBe("둘째");
        f_Store().dismiss(firstId);
        f_Store().dismiss(999_999);
        expect(f_Store().toasts).toHaveLength(1);
    });
});

describe("createToastTimerController 심각도별 만료 정확성", () => {
    it("info와 success는 3,999ms까지 유지되고 4,000ms에 만료된다", () => {
        const onExpire = vi.fn<(id: number) => void>();
        const controller = createToastTimerController({ onExpire });

        controller.sync([f_Toast(1, "info"), f_Toast(2, "success")]);
        expect(vi.getTimerCount()).toBe(2);

        vi.advanceTimersByTime(3_999);
        expect(onExpire).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1);
        expect(onExpire).toHaveBeenCalledTimes(2);
        expect(onExpire).toHaveBeenNthCalledWith(1, 1);
        expect(onExpire).toHaveBeenNthCalledWith(2, 2);
        expect(vi.getTimerCount()).toBe(0);
    });

    it("warning은 4,000ms와 7,999ms에 유지되고 8,000ms에 만료된다", () => {
        const onExpire = vi.fn<(id: number) => void>();
        const controller = createToastTimerController({ onExpire });

        controller.sync([f_Toast(1, "warning")]);
        vi.advanceTimersByTime(4_000);
        expect(onExpire).not.toHaveBeenCalled();

        vi.advanceTimersByTime(3_999);
        expect(onExpire).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1);
        expect(onExpire).toHaveBeenCalledTimes(1);
        expect(onExpire).toHaveBeenCalledWith(1);
    });

    it("error는 타이머를 등록하지 않고 60,000ms가 지나도 유지되며 pause/resume도 안전하다", () => {
        const onExpire = vi.fn<(id: number) => void>();
        const controller = createToastTimerController({ onExpire });

        controller.sync([f_Toast(1, "error")]);
        expect(vi.getTimerCount()).toBe(0);

        controller.pause(1, "hover");
        controller.resume(1, "hover");
        vi.advanceTimersByTime(60_000);
        expect(onExpire).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });
});

describe("createToastTimerController 신규 토스트 추가 시 기존 타이머 보존", () => {
    it("새 토스트가 추가되어도 기존 토스트의 원래 만료 시각을 유지한다", () => {
        const onExpire = vi.fn<(id: number) => void>();
        const controller = createToastTimerController({ onExpire });
        const t1 = f_Toast(1, "info");
        const t2 = f_Toast(2, "info");

        controller.sync([t1]);
        vi.advanceTimersByTime(2_000);
        controller.sync([t1, t2]);

        vi.advanceTimersByTime(2_000);
        expect(onExpire).toHaveBeenCalledTimes(1);
        expect(onExpire).toHaveBeenCalledWith(1);

        vi.advanceTimersByTime(1_999);
        expect(onExpire).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(1);
        expect(onExpire).toHaveBeenCalledTimes(2);
        expect(onExpire).toHaveBeenLastCalledWith(2);
    });

    it("일시정지 중인 기존 토스트가 있을 때 새 토스트를 동기화해도 일시정지를 보존한다", () => {
        const onExpire = vi.fn<(id: number) => void>();
        const controller = createToastTimerController({ onExpire });
        const t1 = f_Toast(1, "info");
        const t2 = f_Toast(2, "info");

        controller.sync([t1]);
        vi.advanceTimersByTime(1_000);
        controller.pause(1, "hover");

        controller.sync([t1, t2]);
        vi.advanceTimersByTime(4_000);
        expect(onExpire).toHaveBeenCalledTimes(1);
        expect(onExpire).toHaveBeenCalledWith(2);

        controller.resume(1, "hover");
        vi.advanceTimersByTime(2_999);
        expect(onExpire).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(1);
        expect(onExpire).toHaveBeenCalledTimes(2);
        expect(onExpire).toHaveBeenLastCalledWith(1);
    });
});

describe("createToastTimerController pause / resume", () => {
    it("일시정지 시 경과 시간을 차감하고 재개 후 남은 시간만큼 지나면 만료한다", () => {
        const onExpire = vi.fn<(id: number) => void>();
        const controller = createToastTimerController({ onExpire });

        controller.sync([f_Toast(1, "info")]);
        vi.advanceTimersByTime(1_500);
        controller.pause(1, "hover");

        vi.advanceTimersByTime(10_000);
        expect(onExpire).not.toHaveBeenCalled();

        controller.resume(1, "hover");
        vi.advanceTimersByTime(2_499);
        expect(onExpire).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1);
        expect(onExpire).toHaveBeenCalledTimes(1);
        expect(onExpire).toHaveBeenCalledWith(1);
    });

    it("중복 pause/resume, 미정지 상태 resume, 미존재 ID 호출을 안전하게 무시한다", () => {
        const onExpire = vi.fn<(id: number) => void>();
        const controller = createToastTimerController({ onExpire });

        controller.pause(999);
        controller.resume(999);

        controller.sync([f_Toast(1, "info")]);
        controller.resume(1, "hover");
        vi.advanceTimersByTime(1_000);

        controller.pause(1, "hover");
        vi.advanceTimersByTime(5_000);
        controller.pause(1, "hover");
        vi.advanceTimersByTime(5_000);

        controller.resume(1, "focus");
        expect(vi.getTimerCount()).toBe(0);

        controller.resume(1, "hover");
        controller.resume(1, "hover");
        vi.advanceTimersByTime(2_999);
        expect(onExpire).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1);
        expect(onExpire).toHaveBeenCalledTimes(1);
    });

    it("호버와 포커스가 중첩되면 두 사유가 모두 해제된 뒤에만 재개된다(양방향)", () => {
        const onExpire = vi.fn<(id: number) => void>();
        const controller = createToastTimerController({ onExpire });

        // hover -> focus 진입, hover 먼저 해제 -> 유지 -> focus 해제 후 만료
        controller.sync([f_Toast(1, "info")]);
        vi.advanceTimersByTime(1_000);
        controller.pause(1, "hover");
        controller.pause(1, "focus");
        controller.resume(1, "hover");
        vi.advanceTimersByTime(10_000);
        expect(onExpire).not.toHaveBeenCalled();

        controller.resume(1, "focus");
        vi.advanceTimersByTime(2_999);
        expect(onExpire).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(onExpire).toHaveBeenCalledTimes(1);
        expect(onExpire).toHaveBeenCalledWith(1);

        // focus -> hover 진입, focus 먼저 해제 -> 유지 -> hover 해제 후 만료
        controller.sync([f_Toast(2, "info")]);
        vi.advanceTimersByTime(1_000);
        controller.pause(2, "focus");
        controller.pause(2, "hover");
        controller.resume(2, "focus");
        vi.advanceTimersByTime(10_000);
        expect(onExpire).toHaveBeenCalledTimes(1);

        controller.resume(2, "hover");
        vi.advanceTimersByTime(2_999);
        expect(onExpire).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(1);
        expect(onExpire).toHaveBeenCalledTimes(2);
        expect(onExpire).toHaveBeenLastCalledWith(2);
    });

    it("남은 시간이 0ms 이하가 된 경계에서 resume 시 정확히 1회만 만료한다", () => {
        let currentNow = 1_000;
        const onExpire = vi.fn<(id: number) => void>();
        const controller = createToastTimerController({
            onExpire,
            now: () => currentNow,
        });

        controller.sync([f_Toast(1, "info")]);
        currentNow = 6_000;
        controller.pause(1, "hover");
        controller.resume(1, "hover");

        vi.advanceTimersByTime(0);
        expect(onExpire).toHaveBeenCalledTimes(1);
        expect(onExpire).toHaveBeenCalledWith(1);

        vi.advanceTimersByTime(10_000);
        expect(onExpire).toHaveBeenCalledTimes(1);
    });
});

describe("createToastTimerController 수동 닫기·퇴거·dispose 정리", () => {
    it("수동 닫기(sync([])) 시 활성 타이머를 즉시 해제한다", () => {
        const onExpire = vi.fn<(id: number) => void>();
        const controller = createToastTimerController({ onExpire });

        controller.sync([f_Toast(1, "info"), f_Toast(2, "warning")]);
        expect(vi.getTimerCount()).toBe(2);

        controller.sync([]);
        expect(vi.getTimerCount()).toBe(0);

        vi.advanceTimersByTime(60_000);
        expect(onExpire).not.toHaveBeenCalled();
    });

    it("MAX_TOASTS(5) 초과로 퇴거된 토스트의 타이머는 즉시 해제된다", () => {
        const onExpire = vi.fn<(id: number) => void>();
        const controller = createToastTimerController({ onExpire });

        f_Store().push("info", "알림 1");
        const evictedId = f_Store().toasts[0]?.id;
        expect(evictedId).toBeDefined();
        controller.sync(f_Store().toasts);
        expect(vi.getTimerCount()).toBe(1);

        for (let i = 2; i <= MAX_TOASTS + 1; i++) {
            f_Store().push("info", `알림 ${i}`);
            controller.sync(f_Store().toasts);
        }

        const remainingIds = f_Store().toasts.map((t) => t.id);
        expect(remainingIds).toHaveLength(MAX_TOASTS);
        expect(remainingIds).not.toContain(evictedId);
        expect(vi.getTimerCount()).toBe(MAX_TOASTS);

        vi.advanceTimersByTime(4_000);
        expect(onExpire).toHaveBeenCalledTimes(MAX_TOASTS);
        expect(onExpire.mock.calls.map(([id]) => id)).toEqual(remainingIds);
        expect(onExpire).not.toHaveBeenCalledWith(evictedId);
    });

    it("dispose는 모든 타이머를 정리하고, 이후 재sync(StrictMode)와 pause/resume도 안전하다", () => {
        const onExpire = vi.fn<(id: number) => void>();
        const controller = createToastTimerController({ onExpire });
        const list = [f_Toast(1, "info")];

        controller.sync(list);
        expect(vi.getTimerCount()).toBe(1);

        controller.dispose();
        expect(vi.getTimerCount()).toBe(0);

        // dispose 이후 pause/resume은 no-op
        controller.pause(1, "hover");
        controller.resume(1, "hover");
        expect(vi.getTimerCount()).toBe(0);

        vi.advanceTimersByTime(60_000);
        expect(onExpire).not.toHaveBeenCalled();

        // StrictMode 재마운트 시뮬레이션: dispose 후 재sync 시 정확히 1회만 만료
        controller.sync(list);
        expect(vi.getTimerCount()).toBe(1);
        vi.advanceTimersByTime(4_000);
        expect(onExpire).toHaveBeenCalledTimes(1);
        expect(onExpire).toHaveBeenCalledWith(1);
    });
});

describe("useToastStore + createToastTimerController 통합 시나리오", () => {
    it("info(4초)·warning(8초)·error(수동)를 동시에 띄우면 각 정책대로 사라진다", () => {
        const controller = createToastTimerController({
            onExpire: (id) => {
                f_Store().dismiss(id);
                controller.sync(f_Store().toasts);
            },
        });

        f_Store().push("info", "정보 알림");
        f_Store().push("warning", "주의 알림");
        f_Store().push("error", "오류 알림");
        controller.sync(f_Store().toasts);

        expect(f_Store().toasts).toHaveLength(3);
        expect(vi.getTimerCount()).toBe(2);

        vi.advanceTimersByTime(4_000);
        expect(f_Store().toasts.map((t) => t.level)).toEqual(["warning", "error"]);

        vi.advanceTimersByTime(4_000);
        expect(f_Store().toasts.map((t) => t.level)).toEqual(["error"]);

        vi.advanceTimersByTime(60_000);
        expect(f_Store().toasts.map((t) => t.level)).toEqual(["error"]);

        const errorId = f_Store().toasts[0]?.id ?? -1;
        f_Store().dismiss(errorId);
        controller.sync(f_Store().toasts);
        expect(f_Store().toasts).toHaveLength(0);
        expect(vi.getTimerCount()).toBe(0);
    });
});
