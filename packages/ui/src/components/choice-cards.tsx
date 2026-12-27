"use client";

import * as React from "react";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { focusRing } from "@pantry/ui/lib/styles";
import { cn } from "@pantry/ui/lib/utils";

export type ChoiceCard<T extends string> = {
  value: T;
  title: string;
  description: string;
  /** Beside the title: a badge. */
  badge?: React.ReactNode;
};

/** One of a few options that each need a line of explanation. For a word each, use SegmentedControl. */
function ChoiceCards<T extends string>({
  value,
  onValueChange,
  options,
  className,
  "aria-label": ariaLabel,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: ReadonlyArray<ChoiceCard<T>>;
  className?: string;
  "aria-label": string;
}) {
  return (
    <RadioGroup
      value={value}
      onValueChange={(next) => onValueChange(next as T)}
      aria-label={ariaLabel}
      data-slot="choice-cards"
      className={cn("grid gap-1.5 sm:grid-cols-2", className)}
    >
      {options.map((option) => (
        <Radio.Root
          key={option.value}
          value={option.value}
          className={cn(
            "border-border not-data-checked:hover:bg-accent data-checked:border-brand data-checked:bg-selected flex cursor-default flex-col gap-0.5 rounded-md border px-3 py-2.5 text-left transition-colors duration-(--duration-instant)",
            focusRing,
          )}
        >
          <span className="text-foreground flex items-center gap-2 text-sm font-medium">
            {option.title}
            {option.badge}
          </span>
          <span className="text-text-secondary text-xs text-pretty">{option.description}</span>
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}

export { ChoiceCards };
