/**
 * 화면 안 알림(안내·성공·경고·오류). 아이콘과 글자로 알리고, 오류·삭제 경고만 연한 배경을 쓴다.
 *
 * @author dev-Joy 2026-12-28
 * @description
 *      - 공용 알림 (ZBCNotice)
 *      - role·aria-live는 자동으로 붙이지 않는다. 쓰는 곳이 필요한 값을 넘긴다
 *      - 원래 태그(p·output·section)를 as로 유지해 읽기 순서와 암묵적 role을 바꾸지 않는다
 */

// ========== External imports ==========
import type { HTMLAttributes, ReactNode } from "react";

// ========== Internal imports ==========
import ZBCIcon, { type typZBCIconName } from "./ZBCIcon";

// ========== Props & Types ==========
export type typZBCNoticeTone = "info" | "success" | "warning" | "danger";

export interface itfZBCNoticeProps extends Pick<
    HTMLAttributes<HTMLElement>,
    "id" | "role" | "aria-live" | "aria-label"
> {
    tone: typZBCNoticeTone;
    /** 바깥 태그 */
    as?: "p" | "div" | "output" | "section";
    /** 굵은 제목 한 줄 */
    title?: ReactNode;
    /** 오른쪽 버튼 */
    action?: ReactNode;
    children?: ReactNode;
    /** 상태·선택자용 data 속성은 바깥 태그에 그대로 붙인다 */
    [key: `data-${string}`]: string | undefined;
}

const propsDefault = {
    as: "div",
} satisfies Partial<itfZBCNoticeProps>;

const TONE_ICON: Record<typZBCNoticeTone, typZBCIconName> = {
    info: "info",
    success: "success",
    warning: "warning",
    danger: "error",
};

export default function ZBCNotice(props: itfZBCNoticeProps) {
    const { tone, as: Tag = propsDefault.as, title, action, children, ...rest } = props;

    // ========== 내부 변수 (_V) ==========
    /** p·output 안에는 div를 둘 수 없다 */
    const Inner = Tag === "div" || Tag === "section" ? "div" : "span";

    return (
        <Tag {...rest} className="zbc zbcNotice" data-tone={tone}>
            <span className="zbcNoticeIcon">
                <ZBCIcon name={TONE_ICON[tone]} />
            </span>
            <Inner className="zbcNoticeBody">
                {title !== undefined && <Inner className="zbcNoticeTitle">{title}</Inner>}
                {children}
            </Inner>
            {action !== undefined && <span className="zbcNoticeAction">{action}</span>}
        </Tag>
    );
}
