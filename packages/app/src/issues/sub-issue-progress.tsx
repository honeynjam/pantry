import { isTerminal } from "@pantry/backend/rules";
import type { ListIssue } from "./lookups";

/** "◔ 1/3": done or canceled sub-issues out of all, as a tiny ring and a count. */
export function SubIssueProgress({
  subIssues,
}: {
  subIssues: Pick<ListIssue, "statusCategory">[];
}) {
  const closed = subIssues.filter((issue) => isTerminal(issue.statusCategory)).length;
  const total = subIssues.length;
  const angle = total ? (closed / total) * 360 : 0;
  return (
    <span
      className="text-muted-foreground tabular flex shrink-0 items-center gap-1.5 text-xs"
      title={`${closed} of ${total} sub-issues done`}
    >
      <span
        aria-hidden
        className="border-border-strong size-3.5 rounded-full border"
        style={{ background: `conic-gradient(var(--success) ${angle}deg, transparent 0)` }}
      />
      {closed}/{total}
    </span>
  );
}
