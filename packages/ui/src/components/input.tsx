import * as React from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "@pantry/ui/lib/utils";

/** Shared field chrome for inputs and textareas (Arc's input): focus answers with the border colour alone. */
export const fieldChrome = [
  "w-full min-w-0 rounded-[13px] border border-input bg-surface text-(length:--text-field) text-foreground",
  "transition-[border-color] duration-(--duration-fast) ease-(--ease-standard)",
  "placeholder:text-muted-foreground",
  "hover:border-[color-mix(in_oklab,var(--text-muted)_70%,var(--border-strong))]",
  "focus:border-brand focus-visible:border-brand focus-visible:outline-none",
  // iPhones fade a disabled field by themselves; `shown-off` (globals.css) says when it should.
  "disabled:opacity-100 shown-off:cursor-not-allowed shown-off:bg-muted shown-off:opacity-50",
  "aria-invalid:border-destructive aria-invalid:focus:border-destructive",
].join(" ");

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        fieldChrome,
        "h-control px-3",
        "file:text-foreground file:mr-2 file:inline-flex file:h-5 file:border-0 file:bg-transparent file:text-xs file:font-medium",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
