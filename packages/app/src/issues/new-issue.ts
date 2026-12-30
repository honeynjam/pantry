import type { Doc, Id } from "@pantry/backend/dataModel";
import type { Priority } from "@pantry/ui/lib/issue-meta";
import { assignees } from "../lib/people";
import { createUnsent, type Unsent } from "../lib/unsent";
import type { WorkspaceData } from "../shell/app-shell";

/** What the new-issue dialog holds: what was typed and picked, all it takes to show the dialog again. */
export type NewIssue = {
  spaceId: Id<"spaces">;
  /** Makes it a sub-issue. */
  parent?: Pick<Doc<"issues">, "_id" | "key" | "title" | "projectId">;
  title: string;
  description: string;
  statusId: Id<"statuses">;
  priority: Priority;
  assigneeId?: Id<"members">;
  labelIds: Id<"labels">[];
  dueDate?: string;
  projectId?: Id<"projects">;
};

export type NewIssueDefaults = Partial<
  Pick<NewIssue, "statusId" | "parent" | "assigneeId" | "projectId">
>;

/** What a button or shortcut asks the dialog for. Without a space it's the one on screen. */
export type NewIssueRequest = NewIssueDefaults & { space?: Doc<"spaces"> };

/** Issues that were sent off and aren't created yet. */
export const newIssues = createUnsent<NewIssue>("issues");

type Data = Pick<
  WorkspaceData,
  "statuses" | "labels" | "projects" | "members" | "chefSpaces" | "spaces"
>;

const defaultStatus = (data: Data) =>
  (data.statuses.find((status) => status.category === "unstarted") ?? data.statuses[0])!._id;

/** What the dialog starts with. A sub-issue always takes its parent's project. */
export function blankIssue(
  data: Data,
  spaceId: Id<"spaces">,
  { statusId, parent, assigneeId, projectId }: NewIssueDefaults,
): NewIssue {
  return {
    spaceId,
    parent,
    title: "",
    description: "",
    statusId: statusId ?? defaultStatus(data),
    priority: 0,
    assigneeId,
    labelIds: [],
    projectId: parent ? parent.projectId : projectId,
  };
}

/**
 * An issue that came back, without what can't be picked any more, like a label somebody deleted meanwhile. The dialog
 * doesn't show those, so nobody could take them out and the server would refuse the issue every time.
 */
export function stillPossible(issue: NewIssue, data: Data, fallback: Id<"spaces">): NewIssue {
  const has = <T extends string>(rows: readonly { _id: T }[], id: T | undefined) =>
    rows.some((row) => row._id === id);
  const spaceThere = has(data.spaces, issue.spaceId);
  const spaceId = spaceThere ? issue.spaceId : fallback;
  // A sub-issue can't leave its parent's space.
  const parent = spaceThere ? issue.parent : undefined;
  const projects = data.projects.filter((project) => project.spaceId === spaceId);
  const people = assignees(data.members, data.chefSpaces, spaceId);
  return {
    ...issue,
    spaceId,
    parent,
    statusId: has(data.statuses, issue.statusId) ? issue.statusId : defaultStatus(data),
    labelIds: issue.labelIds.filter((id) => has(data.labels, id)),
    assigneeId: has(people, issue.assigneeId) ? issue.assigneeId : undefined,
    projectId: parent || has(projects, issue.projectId) ? issue.projectId : undefined,
  };
}

/** Why an issue came back, for the person who has to do something about it. */
export const whyReturned = ({ state, reason }: Pick<Unsent<NewIssue>, "state" | "reason">) =>
  state === "refused"
    ? `This issue wasn't created. ${reason}`
    : "The page was reloaded before the server answered. Check that this issue isn't there already, then create it.";
