/**
 * 자동 실행 기록 모달 상태 (zustand). 모든 작업의 자동 실행(앱 스케줄러·Windows 예약) 기록과 필터·선택한 실행·로그 끝부분을 둔다.
 * 작업 화면 기록 탭(history-store)과 상태를 나누지 않는다: 모달에서 거르고 상세를 열어도 기록 탭은 그대로다.
 * 모달이 열려 있는 동안만 구독해 자동 실행이 끝나면 다시 받는다(수동 실행은 무시). 마지막 요청만 반영한다.
 *
 * @author dev-Joy 2026-12-26
 */

// ========== External imports ==========
import { create } from "zustand";

// ========== Internal imports ==========
import { getApi } from "@/lib/api";
import { DEFAULT_AUTO_HISTORY_FILTER, type itfAutoHistoryFilter } from "@/lib/history-view";
import { ERROR_MESSAGES } from "@/shared/errors";
import { createLatestGate } from "@/shared/latest-request";
import type { typApiResult, typRunTrigger } from "@/shared/schemas/common";
import type { typRunRecord } from "@/shared/schemas/run";
import type { itfRunLogView } from "@/shared/types/history";
import { HISTORY_FETCH_LIMIT } from "@/stores/history-store";

/** 자동 실행으로 치는 실행 방식 */
export const AUTO_HISTORY_TRIGGERS: typRunTrigger[] = ["scheduler", "os-scheduler"];

interface itfAutoHistoryState {
    records: typRunRecord[];
    loading: boolean;
    error: string | null;
    filter: itfAutoHistoryFilter;
    /** 상세를 연 실행 */
    selectedId: string | null;
    log: itfRunLogView | null;
    logLoading: boolean;
    logError: string | null;
    load: () => Promise<void>;
    /** "바꿀 것 없음" 선택과 "변경 없음 숨기기"가 겹쳐 빈 목록이 되지 않게 나중에 고른 쪽에 맞춘다 */
    setFilter: (patch: Partial<itfAutoHistoryFilter>) => void;
    /** 상세 열기(로그 끝부분을 읽는다)·닫기(null) */
    select: (runId: string | null) => Promise<void>;
    /** 상세를 닫고 진행 중인 로그 요청을 버린다 */
    resetSelection: () => void;
    /** run:event finished(자동 실행만) 구독. 해제 함수를 돌려준다 */
    subscribe: () => () => void;
}

const NO_SELECTION = { selectedId: null, log: null, logLoading: false, logError: null } as const;

const listGate = createLatestGate();
const logGate = createLatestGate();

/** IPC 자체가 실패(창 종료 등)해도 envelope로 돌려준다 */
function f_Call<T>(pending: Promise<typApiResult<T>>): Promise<typApiResult<T>> {
    return pending.catch((): typApiResult<T> => ({
        ok: false,
        error: { code: "INTERNAL", message: ERROR_MESSAGES.INTERNAL },
    }));
}

export const useAutoHistoryStore = create<itfAutoHistoryState>((set, get) => ({
    records: [],
    loading: false,
    error: null,
    filter: DEFAULT_AUTO_HISTORY_FILTER,
    ...NO_SELECTION,
    load: async () => {
        const isLatest = listGate.next();
        set({ loading: true, error: null });
        const r = await f_Call(
            getApi().history.list({ triggers: AUTO_HISTORY_TRIGGERS, limit: HISTORY_FETCH_LIMIT }),
        );
        if (!isLatest()) return;
        if (!r.ok) {
            set({ loading: false, error: r.error.message });
            return;
        }
        const { selectedId, filter } = get();
        // 이력을 비우거나 오래된 기록이 정리돼 고른 실행·작업이 사라졌으면 선택을 푼다
        if (selectedId !== null && !r.data.some((x) => x.id === selectedId)) get().resetSelection();
        const jobGone = filter.jobId !== "all" && !r.data.some((x) => x.jobId === filter.jobId);
        set({
            records: r.data,
            loading: false,
            ...(jobGone ? { filter: { ...filter, jobId: "all" } } : {}),
        });
    },
    setFilter: (patch) =>
        set((s) => {
            const next = { ...s.filter, ...patch };
            if (patch.status === "noop") next.hideNoop = false;
            else if (patch.hideNoop === true && next.status === "noop") next.status = "all";
            return { filter: next };
        }),
    select: async (runId) => {
        if (runId === null) {
            get().resetSelection();
            return;
        }
        const isLatest = logGate.next();
        set({ selectedId: runId, log: null, logLoading: true, logError: null });
        const r = await f_Call(getApi().history.readLog(runId));
        if (!isLatest()) return;
        if (r.ok) set({ log: r.data, logLoading: false });
        else set({ logLoading: false, logError: r.error.message });
    },
    resetSelection: () => {
        logGate.invalidate();
        set(NO_SELECTION);
    },
    subscribe: () =>
        getApi().events.onRunEvent((e) => {
            if (e.type === "finished" && e.record.trigger !== "manual") void get().load();
        }),
}));
