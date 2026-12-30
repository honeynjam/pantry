import { useEffect, useLayoutEffect, type RefObject } from "react";

function fit(element: HTMLTextAreaElement | null) {
  if (!element) return;
  element.style.height = "0px";
  element.style.height = `${element.scrollHeight}px`;
}

/**
 * Keeps a textarea as tall as its text: a title field that wraps instead of scrolling sideways. `layout`: what else
 * its width depends on. The shell only knows it's on a phone after its first draw.
 */
export function useAutoHeight(
  ref: RefObject<HTMLTextAreaElement | null>,
  value: string,
  layout?: unknown,
) {
  useLayoutEffect(() => fit(ref.current), [ref, value, layout]);
  useEffect(() => {
    const refit = () => fit(ref.current);
    window.addEventListener("resize", refit);
    return () => window.removeEventListener("resize", refit);
  }, [ref]);
}
