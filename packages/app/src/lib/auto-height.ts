import { useLayoutEffect, type RefObject } from "react";

/** Keeps a textarea as tall as its text: a title field that wraps instead of scrolling sideways. */
export function useAutoHeight(ref: RefObject<HTMLTextAreaElement | null>, value: string) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "0px";
    element.style.height = `${element.scrollHeight}px`;
  }, [ref, value]);
}
