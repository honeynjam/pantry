"use client";

import * as React from "react";
import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { CheckIcon, MinusIcon } from "lucide-react";
import { cn } from "@pantry/ui/lib/utils";
import { focusRing } from "@pantry/ui/lib/styles";

/** Arc's checkbox at 16px: a hairline square that fills with the control colour when checked or mixed. */
function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer border-border-strong bg-surface hover:border-muted-foreground relative flex size-4 shrink-0 cursor-default items-center justify-center rounded-[5px] border",
        "transition-[background-color,border-color] duration-(--duration-fast)",
        "data-checked:border-(--control-on) data-checked:bg-(--control-on) data-checked:text-(--control-glyph)",
        "data-indeterminate:border-(--control-on) data-indeterminate:bg-(--control-on) data-indeterminate:text-(--control-glyph)",
        "data-disabled:opacity-50",
        // A bigger hit area than the box.
        "after:absolute after:-inset-1.5",
        focusRing,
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

export { Checkbox };
