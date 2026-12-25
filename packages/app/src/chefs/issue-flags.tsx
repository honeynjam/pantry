import type { ListIssue } from "../issues/lookups";
import { Badge } from "@pantry/ui/components/badge";

/** What an issue is waiting on, for rows and cards. Nothing for the issues nobody is waiting on. */
export function issueFlag(
  issue: Pick<ListIssue, "openDecisions" | "run" | "review">,
): { label: string; tone: "warning" | "destructive" | "success" | "default" } | null {
  if (issue.openDecisions) return { label: "Needs an answer", tone: "warning" };
  if (issue.run?.state === "givenBack") return { label: "Given back", tone: "destructive" };
  if (issue.run?.kind === "review") return { label: "In agent review", tone: "default" };
  switch (issue.review?.state) {
    case "changes":
      return { label: "Changes asked for", tone: "warning" };
    case "approved":
      return { label: "Agent approved", tone: "success" };
    case "accepted":
      return { label: "Approved", tone: "success" };
    default:
      return null;
  }
}

export function IssueFlag({
  issue,
  className,
}: {
  issue: Pick<ListIssue, "openDecisions" | "run" | "review">;
  className?: string;
}) {
  const flag = issueFlag(issue);
  return flag ? (
    <Badge variant={flag.tone} className={className}>
      {flag.label}
    </Badge>
  ) : null;
}
