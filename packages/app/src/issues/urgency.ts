import type { Doc } from "@pantry/backend/dataModel";
import type { ListIssue } from "./lookups";

type Sortable = Pick<ListIssue, "dueDate" | "statusId" | "priority" | "updatedAt">;

/**
 * What to look at first: overdue and dated issues by date, then the undated ones, furthest along the
 * workflow first and by priority (1 is urgent, 0 is none).
 */
export function byUrgency(statuses: Pick<Doc<"statuses">, "_id">[]) {
  const position = new Map(statuses.map((status, index) => [status._id, index]));
  const priority = (issue: Sortable) => issue.priority || 5;
  return (a: Sortable, b: Sortable) => {
    if (a.dueDate !== b.dueDate) {
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate < b.dueDate ? -1 : 1;
    }
    return (
      (position.get(b.statusId) ?? 0) - (position.get(a.statusId) ?? 0) ||
      priority(a) - priority(b) ||
      b.updatedAt - a.updatedAt
    );
  };
}
