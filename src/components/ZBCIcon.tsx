/**
 * 내장 선 아이콘. 외부 아이콘 라이브러리 없이 16px SVG 한 벌만 쓴다.
 *
 * @author dev-Joy 2026-12-28
 * @description
 *      - 공용 아이콘 (ZBCIcon)
 *      - 색은 글자색(currentColor)을 따른다. 뜻은 옆의 글자나 버튼의 aria-label이 전한다(aria-hidden)
 */

// ========== Props & Types ==========
export type typZBCIconName =
    | "add"
    | "change"
    | "delete"
    | "same"
    | "error"
    | "warning"
    | "success"
    | "info"
    | "folder"
    | "chevronDown"
    | "chevronRight"
    | "sortAsc"
    | "sortDesc"
    | "arrowUp"
    | "arrowDown"
    | "more"
    | "close";

export interface itfZBCIconProps {
    name: typZBCIconName;
}

/** 16×16 좌표의 선 경로 */
const ICON_PATH: Record<typZBCIconName, string> = {
    add: "M8 3v10M3 8h10",
    change: "M3 13l1-3 7-7 2 2-7 7zM9.5 4.5l2 2",
    delete: "M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.5 8.5h6l.5-8.5",
    same: "M4 6h8M4 10h8",
    error: "M8 2a6 6 0 100 12A6 6 0 008 2zM8 5v3.5M8 11v.01",
    warning: "M8 2.5l6 11H2zM8 6.5V10M8 11.8v.01",
    success: "M8 2a6 6 0 100 12A6 6 0 008 2zM5.5 8.2l1.8 1.8 3.2-3.8",
    info: "M8 2a6 6 0 100 12A6 6 0 008 2zM8 7.5V11M8 5v.01",
    folder: "M2 4h4l1.5 1.5H14V13H2z",
    chevronDown: "M5 6.5l3 3 3-3",
    chevronRight: "M6.5 5l3 3-3 3",
    sortAsc: "M5 9.5l3-3 3 3",
    sortDesc: "M5 6.5l3 3 3-3",
    arrowUp: "M8 13V3M4 7l4-4 4 4",
    arrowDown: "M8 3v10M4 9l4 4 4-4",
    more: "M3.5 8h.01M8 8h.01M12.5 8h.01",
    close: "M4 4l8 8M12 4l-8 8",
};

export default function ZBCIcon(props: itfZBCIconProps) {
    const { name } = props;

    return (
        <svg
            className="zbc zbcIcon"
            data-icon={name}
            viewBox="0 0 16 16"
            width="16"
            height="16"
            aria-hidden="true"
        >
            <path d={ICON_PATH[name]} />
        </svg>
    );
}
