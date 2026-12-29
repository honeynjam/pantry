"use client";

import * as React from "react";
import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { CheckIcon, MinusIcon } from "lucide-react";
import { cn } from "@pantry/ui/lib/utils";
import { focusRing } from "@pantry/ui/lib/styles";

const box = cn(
  "peer border-border-strong bg-surface hover:border-muted-foreground relative flex size-4 shrink-0 cursor-default items-center justify-center rounded-[5px] border",
  "transition-[background-color,border-color] duration-(--duration-fast)",
  "data-checked:border-(--control-on) data-checked:bg-(--control-on) data-checked:text-(--control-glyph)",
  "data-disabled:opacity-50",
  // A bigger hit area than the box.
  "after:absolute after:-inset-1.5",
  focusRing,
);

/** Arc's checkbox at 16px: a hairline square that fills with the control colour when checked or mixed. */
function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        box,
        "data-indeterminate:border-(--control-on) data-indeterminate:bg-(--control-on) data-indeterminate:text-(--control-glyph)",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="flex items-center justify-center text-current [&>svg]:size-3"
        render={(indicatorProps, state) => (
          <span {...indicatorProps}>
            {state.indeterminate ? <MinusIcon strokeWidth={3} /> : <CheckIcon strokeWidth={3} />}
          </span>
        )}
      />
    </CheckboxPrimitive.Root>
  );
}

/**
 * The same box for the rows of a long list: one button, without what Base UI's needs for forms (a hidden input, a
 * field, a mixed state). Everywhere else, use `Checkbox`.
 */
function RowCheckbox({
  checked,
  onCheckedChange,
  className,
  ...props
}: Omit<React.ComponentProps<"button">, "onClick" | "children"> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      data-slot="checkbox"
      data-checked={checked || undefined}
      onClick={() => onCheckedChange(!checked)}
      className={cn(box, className)}
      {...props}
    >
      {checked && <CheckIcon strokeWidth={3} className="size-3" />}
    </button>
  );
}

export { Checkbox, RowCheckbox };
