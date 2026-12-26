/**
 * 이력 IPC 입력 스키마 (history:list / get / readLog / clear). 알 수 없는 키는 거부한다.
 *
 * @author dev-Joy 2026-10-29
 */

// ========== External imports ==========
import { z } from "zod";

// ========== Internal imports ==========
import { zRunTrigger } from "@/shared/schemas/common";
import { LOG_TAIL_MAX_BYTES } from "@/shared/types/history";

export const zHistoryListInput = z
    .object({
        jobId: z.uuid().optional(),
        /** 지정하면 해당 trigger의 기록만 반환(미지정 시 전체) */
        triggers: z.array(zRunTrigger).min(1).max(3).optional(),
        limit: z.number().int().min(1).max(5000).optional(),
        /** 앞에서 건너뛸 개수(페이지). 없으면 0 */
        offset: z.number().int().min(0).max(1_000_000).optional(),
    })
    .strict();
export type typHistoryListInput = z.infer<typeof zHistoryListInput>;

export const zHistoryGetInput = z.object({ runId: z.uuid() }).strict();
export type typHistoryGetInput = z.infer<typeof zHistoryGetInput>;

export const zHistoryReadLogInput = z
    .object({
        runId: z.uuid(),
        tailBytes: z.number().int().min(1).max(LOG_TAIL_MAX_BYTES).optional(),
    })
    .strict();
export type typHistoryReadLogInput = z.infer<typeof zHistoryReadLogInput>;

export const zHistoryClearInput = z.object({ deleteLogs: z.boolean() }).strict();
export type typHistoryClearInput = z.infer<typeof zHistoryClearInput>;
