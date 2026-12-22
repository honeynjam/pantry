"use client";

import * as React from "react";

/**
 * Makes the copy buttons in rendered Markdown work (lib/docs/markdown.ts writes them into the HTML).
 * One listener for the whole page; the icon swap is CSS on `data-copied`.
 */
export function CopyCode() {
  React.useEffect(() => {
    const timers = new Map<HTMLElement, number>();
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest<HTMLElement>("[data-copy-code]");
      const code = button?.closest("figure")?.querySelector("pre")?.innerText;
      if (!button || code === undefined) return;
      void navigator.clipboard.writeText(code.trimEnd()).then(() => {
        button.dataset.copied = "";
        button.ariaLabel = "Copied";
        window.clearTimeout(timers.get(button));
        timers.set(
          button,
          window.setTimeout(() => {
            delete button.dataset.copied;
            button.ariaLabel = "Copy code";
          }, 1600),
        );
      });
    };
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      for (const timer of timers.values()) window.clearTimeout(timer);
    };
  }, []);
  return null;
}
