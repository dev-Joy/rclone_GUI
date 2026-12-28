/**
 * 고정 높이 가상 목록 훅. 스크롤 컨테이너(ref)의 scroll·크기 변화를 requestAnimationFrame 1회로 묶어
 * 보이는 행 범위(computeRowWindow)를 돌려준다. resetKey가 바뀌면(필터·정렬 변경) 맨 위로 돌아간다.
 *
 * @author dev-Joy 2026-10-28
 */

// ========== External imports ==========
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

// ========== Internal imports ==========
import { computeRowWindow, type itfRowWindow } from "@/lib/virtual-rows";

export interface itfVirtualRows<T extends HTMLElement> {
    /** 요소를 읽을 때 쓴다(스크롤 위치 옮기기 등). 붙이는 것은 attachRef가 맡는다 */
    ref: RefObject<T | null>;
    /**
     * 스크롤 컨테이너에 붙이는 callback ref. 요소가 실제 DOM에 붙은 뒤에만
     * scroll 리스너·ResizeObserver를 걸기 위해 요소를 상태로 잡는다.
     */
    attachRef: (node: T | null) => void;
    win: itfRowWindow;
    /** 현재 스크롤 위치(px). 위치 막대가 보이는 영역을 그릴 때 쓴다 */
    scrollTop: number;
    /** 보이는 영역 높이(px) */
    viewportHeight: number;
    /** 현재 가로 스크롤 위치(px) */
    scrollLeft: number;
    /** 보이는 영역 너비(px). 세로 스크롤바는 빼고 잰다 */
    viewportWidth: number;
}

export function useVirtualRows<T extends HTMLElement>(
    count: number,
    rowHeight = 30,
    overscan = 10,
    resetKey: unknown = null,
): itfVirtualRows<T> {
    const ref = useRef<T>(null);
    /** ref.current는 렌더에 쓰지 않는다. 붙은 요소를 상태로 잡아야 effect가 다시 돈다 */
    const [el, setEl] = useState<T | null>(null);
    const [view, setView] = useState({ top: 0, height: 0, left: 0, width: 0 });

    const attachRef = useCallback((node: T | null) => {
        ref.current = node;
        setEl(node);
    }, []);

    // 로딩 상태로 먼저 마운트되는 화면(FileDiffBody)은 effect 시점에 ref.current가 비어 있다.
    // 요소가 붙은 뒤(el)에 리스너를 걸고, 떼어질 때(el=null) 정리한다.
    useLayoutEffect(() => {
        const target = el;
        if (!target) return;
        let frame = 0;
        const f_Update = () => {
            frame = 0;
            setView({
                top: target.scrollTop,
                height: target.clientHeight,
                left: target.scrollLeft,
                width: target.clientWidth,
            });
        };
        const f_Schedule = () => {
            if (frame === 0) frame = requestAnimationFrame(f_Update);
        };
        target.addEventListener("scroll", f_Schedule, { passive: true });
        const observer = new ResizeObserver(f_Schedule);
        observer.observe(target);
        f_Update();
        return () => {
            target.removeEventListener("scroll", f_Schedule);
            observer.disconnect();
            if (frame !== 0) cancelAnimationFrame(frame);
        };
    }, [el]);

    // 필터·정렬이 바뀌면(resetKey) 맨 위로
    const lastKey = useRef(resetKey);
    useLayoutEffect(() => {
        if (lastKey.current === resetKey) return;
        lastKey.current = resetKey;
        const element = ref.current;
        if (element && element.scrollTop !== 0) element.scrollTop = 0;
    }, [resetKey]);

    const win = useMemo(
        () => computeRowWindow(view.top, view.height, rowHeight, count, overscan),
        [view.top, view.height, rowHeight, count, overscan],
    );
    return {
        ref,
        attachRef,
        win,
        scrollTop: view.top,
        viewportHeight: view.height,
        scrollLeft: view.left,
        viewportWidth: view.width,
    };
}
