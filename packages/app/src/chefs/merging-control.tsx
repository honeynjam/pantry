"use client";

import type { MergeRule } from "@pantry/backend/rules";
import { Checkbox } from "@pantry/ui/components/checkbox";
import { SegmentedControl } from "@pantry/ui/components/segmented-control";

const WHAT_HAPPENS: Record<MergeRule, string> = {
  person: "You look at it and merge it yourself.",
  approved: "You click “Approve and merge”, and it merges the next time it wakes.",
  chef: "It merges by itself when it's sure, and pushes to a branch when it isn't. A reviewer still checks first.",
};

/**
 * What a chef does with finished work: push it to a branch, or merge it to main. Merging starts out waiting
 * for an approval, so letting a chef merge alone always takes a second, separate choice.
 */
export function MergingControl({
  value,
  onChange,
  disabled = false,
}: {
  value: MergeRule;
  onChange: (rule: MergeRule) => void;
  disabled?: boolean;
}) {
  const merges = value !== "person";
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <SegmentedControl
        size="sm"
        aria-label="When it's done"
        value={merges ? "merge" : "branch"}
        onValueChange={(next) => {
          if (!disabled && (next === "merge") !== merges)
            onChange(next === "merge" ? "approved" : "person");
        }}
        options={[
          { value: "branch", label: "Push to a branch" },
          { value: "merge", label: "Merge to main" },
        ]}
      />
      {merges && (
        <label className="text-foreground flex min-h-6 items-center gap-2 text-sm">
          <Checkbox
            checked={value === "approved"}
            disabled={disabled}
            onCheckedChange={(checked) => onChange(checked ? "approved" : "chef")}
          />
          Wait for approval first
        </label>
      )}
      <p className="text-muted-foreground text-xs text-pretty">
        {WHAT_HAPPENS[value]}
        {merges &&
          " If merging deploys your site, this does too. Pantry can't lock your repo: protect main on GitHub to be sure."}
      </p>
    </div>
  );
}
