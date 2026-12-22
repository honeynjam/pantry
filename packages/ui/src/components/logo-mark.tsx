import * as React from "react";
import { cn } from "@pantry/ui/lib/utils";

/** Square mark with an initial (product or workspace), like Arc's workspace mark. Inverts with the theme. */
function LogoMark({
  name,
  size = "default",
  className,
}: {
  name: string;
  size?: "sm" | "default" | "lg";
  className?: string;
}) {
  return (
    <span
      aria-hidden
      data-slot="logo-mark"
      className={cn(
        "bg-foreground font-display text-background flex shrink-0 items-center justify-center rounded-[9px] font-medium select-none",
        size === "sm" && "size-5 rounded-xs text-[0.625rem]",
        size === "default" && "size-7 text-sm",
        size === "lg" && "size-10 rounded-[13px] text-lg",
        className,
      )}
    >
      {name.trim()[0]?.toUpperCase() ?? "?"}
    </span>
  );
}

export { LogoMark };
