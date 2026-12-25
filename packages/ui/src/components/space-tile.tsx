import * as React from "react";
import { labelColorVar, type LabelColor } from "@pantry/ui/lib/issue-meta";
import { cn } from "@pantry/ui/lib/utils";

type SpaceTileSize = "xs" | "sm" | "default" | "lg";

const SIZES: Record<SpaceTileSize, string> = {
  xs: "size-4 rounded-[5px] text-[0.625rem]",
  sm: "size-5 rounded-[6px] text-[0.6875rem]",
  default: "size-6 rounded-[7px] text-xs",
  lg: "size-8 rounded-[10px] text-sm",
};

/**
 * A space: its first letter on a tint of its colour. xs 16 / sm 20 / default 24 / lg 32. Decorative: pair it
 * with the space's name.
 */
function SpaceTile({
  name,
  color,
  size = "default",
  className,
  ...props
}: Omit<React.ComponentProps<"span">, "color" | "children"> & {
  name: string;
  color: LabelColor;
  size?: SpaceTileSize;
}) {
  return (
    <span
      data-slot="space-tile"
      aria-hidden
      className={cn(
        "text-foreground flex shrink-0 items-center justify-center leading-none font-medium select-none",
        "bg-[color-mix(in_oklab,var(--tile-hue)_26%,var(--background))] dark:bg-[color-mix(in_oklab,var(--tile-hue)_50%,var(--background))]",
        SIZES[size],
        className,
      )}
      style={{ "--tile-hue": labelColorVar(color) } as React.CSSProperties}
      {...props}
    >
      {name.trim()[0]?.toUpperCase() ?? "?"}
    </span>
  );
}

export { SpaceTile };
