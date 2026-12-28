/**
 * 공용 아이콘(ZBCIcon) 렌더 테스트.
 *
 * @author dev-Joy 2026-12-28
 */

// ========== External imports ==========
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

// ========== Internal imports ==========
import ZBCIcon, { type typZBCIconName } from "@/components/ZBCIcon";

/** 이름이 늘거나 줄면 타입 검사가 실패한다 */
const ALL_NAMES: Record<typZBCIconName, true> = {
    add: true,
    change: true,
    delete: true,
    same: true,
    error: true,
    warning: true,
    success: true,
    info: true,
    folder: true,
    chevronDown: true,
    chevronRight: true,
    sortAsc: true,
    sortDesc: true,
    arrowUp: true,
    arrowDown: true,
    more: true,
    close: true,
};

describe("ZBCIcon", () => {
    it.each(Object.keys(ALL_NAMES) as typZBCIconName[])(
        "%s: 글자 없는 장식용 SVG를 그린다",
        (name) => {
            const html = renderToStaticMarkup(createElement(ZBCIcon, { name }));
            expect(html).toContain(`data-icon="${name}"`);
            expect(html).toContain('aria-hidden="true"');
            expect(html).toMatch(/<path d="M[^"]+"/);
            // 버튼 이름·textContent가 바뀌지 않아야 한다
            expect(html.replace(/<[^>]*>/g, "")).toBe("");
        },
    );
});
