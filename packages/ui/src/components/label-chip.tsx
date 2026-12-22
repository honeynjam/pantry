import * as React from "react";
import { cn } from "@pantry/ui/lib/utils";
import { resolveLabelColor } from "@pantry/ui/lib/issue-meta";

/**
 * A label: Arc's neutral badge pill with the label's colour in a dot, so a row of labels doesn't turn into
 * confetti.
 */
function LabelChip({
  name,
  color,
  className,
  children,
  ...props
}: React.ComponentProps<"span"> & { name: string; color: string }) {
  return (
    <span
      data-slot="label-chip"
      className={cn(
        "bg-surface-muted text-text-secondary border-border inline-flex h-[1.375rem] max-w-40 shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-medium",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: resolveLabelColor(color) }}
      />
      <span className="truncate">{name}</span>
      {children}
    </span>
  );
}

export { LabelChip };
