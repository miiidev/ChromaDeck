import { useEffect, type RefObject } from "react";

/**
 * Dynamically sets `data-fade="none" | "top" | "bottom" | "both"` on a vertical
 * scroll container so CSS `.scroll-fade-y` softens whichever edge currently has
 * hidden overflow — eliminating hard rectangular cuts when resizing or scrolling
 * without triggering React re-renders on scroll frames.
 */
export function useScrollFade(
  ref: RefObject<HTMLElement | null>,
  deps: readonly unknown[] = [],
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const canTop = el.scrollTop > 2;
      const canBottom = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
      const mode =
        canTop && canBottom
          ? "both"
          : canTop
            ? "top"
            : canBottom
              ? "bottom"
              : "none";
      if (el.dataset.fade !== mode) {
        el.dataset.fade = mode;
      }
    };

    update();
    el.addEventListener("scroll", update, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(update);
      ro.observe(el);
    }

    let mo: MutationObserver | null = null;
    if (typeof MutationObserver !== "undefined") {
      mo = new MutationObserver(update);
      mo.observe(el, { childList: true, subtree: true });
    }

    return () => {
      el.removeEventListener("scroll", update);
      ro?.disconnect();
      mo?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, ...deps]);
}
