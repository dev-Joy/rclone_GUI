/**
 * 토스트 알림 큐 (zustand).
 *
 * @author dev-Joy 2026-10-28
 */

// ========== External imports ==========
import { create } from "zustand";

export type typToastLevel = "info" | "success" | "warning" | "error";

export type typToastPauseReason = "hover" | "focus" | "manual";

export interface itfToast {
    id: number;
    level: typToastLevel;
    message: string;
}

export interface itfToastTimerControllerOptions {
    onExpire: (id: number) => void;
    now?: () => number;
}

export interface itfToastTimerController {
    sync: (toasts: readonly itfToast[]) => void;
    pause: (id: number, reason?: typToastPauseReason) => void;
    resume: (id: number, reason?: typToastPauseReason) => void;
    dispose: () => void;
}

interface itfToastState {
    toasts: itfToast[];
    push: (level: typToastLevel, message: string) => void;
    dismiss: (id: number) => void;
}

interface itfTimerEntry {
    remainingMs: number;
    startedAt: number | null;
    timerId: ReturnType<typeof setTimeout> | null;
    pauseReasons: Set<typToastPauseReason>;
}

export const MAX_TOASTS = 5;

export const TOAST_AUTO_DISMISS_MS: Readonly<Record<typToastLevel, number | null>> = {
    info: 4_000,
    success: 4_000,
    warning: 8_000,
    error: null,
};

let nextId = 1;

/** 심각도별 자동 닫힘 지연 시간(ms). null이면 자동 닫힘을 적용하지 않는다 */
export function getToastAutoDismissMs(level: typToastLevel): number | null {
    return TOAST_AUTO_DISMISS_MS[level];
}

/** DOM에 의존하지 않는 토스트 자동 닫힘 타이머 컨트롤러를 만든다 */
export function createToastTimerController(
    options: itfToastTimerControllerOptions,
): itfToastTimerController {
    const entries = new Map<number, itfTimerEntry>();

    function f_Now(): number {
        return options.now ? options.now() : Date.now();
    }

    function f_ClearTimer(entry: itfTimerEntry): void {
        if (entry.timerId !== null) {
            clearTimeout(entry.timerId);
            entry.timerId = null;
        }
    }

    function f_Schedule(id: number, entry: itfTimerEntry): void {
        f_ClearTimer(entry);
        const delay = Math.max(0, entry.remainingMs);
        entry.startedAt = f_Now();
        entry.timerId = setTimeout(() => {
            entry.timerId = null;
            entry.startedAt = null;
            entry.remainingMs = 0;
            entries.delete(id);
            options.onExpire(id);
        }, delay);
    }

    return {
        sync(toasts) {
            const activeIds = new Set<number>();
            for (const toast of toasts) {
                activeIds.add(toast.id);
            }
            for (const [id, entry] of entries) {
                if (!activeIds.has(id)) {
                    f_ClearTimer(entry);
                    entries.delete(id);
                }
            }
            for (const toast of toasts) {
                if (entries.has(toast.id)) continue;
                const durationMs = getToastAutoDismissMs(toast.level);
                if (durationMs === null) continue;
                const entry: itfTimerEntry = {
                    remainingMs: durationMs,
                    startedAt: null,
                    timerId: null,
                    pauseReasons: new Set(),
                };
                entries.set(toast.id, entry);
                f_Schedule(toast.id, entry);
            }
        },
        pause(id, reason = "manual") {
            const entry = entries.get(id);
            if (!entry) return;
            const wasPaused = entry.pauseReasons.size > 0;
            entry.pauseReasons.add(reason);
            if (wasPaused) return;
            const elapsed = entry.startedAt !== null ? Math.max(0, f_Now() - entry.startedAt) : 0;
            entry.remainingMs = Math.max(0, entry.remainingMs - elapsed);
            entry.startedAt = null;
            f_ClearTimer(entry);
        },
        resume(id, reason = "manual") {
            const entry = entries.get(id);
            if (!entry) return;
            if (!entry.pauseReasons.delete(reason)) return;
            if (entry.pauseReasons.size > 0) return;
            f_Schedule(id, entry);
        },
        dispose() {
            for (const entry of entries.values()) {
                f_ClearTimer(entry);
            }
            entries.clear();
        },
    };
}

export const useToastStore = create<itfToastState>((set) => ({
    toasts: [],
    push: (level, message) =>
        set((s) => ({
            toasts: [...s.toasts, { id: nextId++, level, message }].slice(-MAX_TOASTS),
        })),
    dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
