"use client";

import { SquarePen } from "lucide-react";
import { CopyIcon, useCopied } from "../copy-button";

const ACTION =
  "text-text-secondary hover:bg-accent hover:text-foreground flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-xs px-2 text-left text-sm transition-colors duration-(--duration-instant) [--focus-outline-offset:-2px]";

/** What you can do with the page: copy its Markdown (to hand to an agent), or fix it on GitHub. */
export function PageActions({
  markdown,
  sourceUrl,
  sourceLabel,
}: {
  /** Unset for the pages generated from code. */
  markdown?: string;
  sourceUrl: string;
  sourceLabel: string;
}) {
  const [copied, copy] = useCopied();
  return (
    <div className="flex flex-col gap-px">
      {markdown !== undefined && (
        <button type="button" onClick={() => copy(markdown)} className={ACTION}>
          <CopyIcon copied={copied} className="size-4" />
          <span aria-live="polite">{copied ? "Copied" : "Copy page as Markdown"}</span>
        </button>
      )}
      <a href={sourceUrl} className={ACTION}>
        <SquarePen className="size-4" aria-hidden />
        {sourceLabel}
      </a>
    </div>
  );
}
