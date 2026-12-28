/**
 * 공용 알림(ZBCNotice) 렌더 테스트.
 *
 * @author dev-Joy 2026-12-28
 */

// ========== External imports ==========
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

// ========== Internal imports ==========
import ZBCNotice, { type itfZBCNoticeProps } from "@/components/ZBCNotice";

function f_Html(props: itfZBCNoticeProps): string {
    return renderToStaticMarkup(createElement(ZBCNotice, props));
}

describe("ZBCNotice", () => {
    it.each([
        ["info", "info"],
        ["success", "success"],
        ["warning", "warning"],
        ["danger", "error"],
    ] as const)("%s: 단계에 맞는 아이콘과 글자를 함께 보인다", (tone, icon) => {
        const html = f_Html({ tone, children: "내용" });
        expect(html).toContain(`data-tone="${tone}"`);
        expect(html).toContain(`data-icon="${icon}"`);
        expect(html).toContain("내용");
    });

    it("role·aria-live·id·data 속성을 바깥 태그에 그대로 붙인다", () => {
        const html = f_Html({
            tone: "warning",
            as: "p",
            id: "notice-id",
            role: "alert",
            "aria-live": "polite",
            "data-kind": "stale",
            children: "내용",
        });
        const root = /^<p [^>]*>/.exec(html)?.[0] ?? "";
        expect(root).toContain('id="notice-id"');
        expect(root).toContain('role="alert"');
        expect(root).toContain('aria-live="polite"');
        expect(root).toContain('data-kind="stale"');
    });

    it("role은 자동으로 붙이지 않는다", () => {
        expect(f_Html({ tone: "danger", children: "내용" })).not.toContain("role=");
    });

    it.each(["p", "output"] as const)("%s 안에는 div를 넣지 않는다", (as) => {
        const html = f_Html({ tone: "info", as, title: "제목", children: "내용", action: "버튼" });
        expect(html.startsWith(`<${as} `)).toBe(true);
        expect(html).not.toContain("<div");
    });

    it("제목과 버튼은 넘길 때만 그린다", () => {
        const plain = f_Html({ tone: "info", children: "내용" });
        expect(plain).not.toContain("zbcNoticeTitle");
        expect(plain).not.toContain("zbcNoticeAction");
        const full = f_Html({ tone: "info", title: "제목", action: "버튼" });
        expect(full).toContain('class="zbcNoticeTitle">제목<');
        expect(full).toContain('class="zbcNoticeAction">버튼<');
    });
});
