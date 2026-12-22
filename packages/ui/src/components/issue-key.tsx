import * as React from "react";
import { cn } from "@pantry/ui/lib/utils";

/** An issue key like `PAN-42`: muted caption text with tabular digits, so lists align. */
function IssueKey({
  value,
  className,
  ...props
}: React.ComponentProps<"span"> & { value: string }) {
  return (
    <span
      data-slot="issue-key"
      className={cn("text-muted-foreground tabular shrink-0 text-xs", className)}
      {...props}
    >
      {value}
    </span>
  );
}

export { IssueKey };
