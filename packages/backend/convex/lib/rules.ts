import type { Doc, Id } from "../_generated/dataModel";

/**
 * Pure issue rules that the app's optimistic updates must apply exactly as the server does. No
 * Convex runtime imports, so packages/app can import them (`@pantry/backend/rules`).
 */

export type StatusCategory = Doc<"statuses">["category"];

/** Done and canceled: the categories that set `completedAt`. */
export const isTerminal = (category: StatusCategory) =>
  category === "done" || category === "canceled";

/** "Open" for My issues: Todo, In Progress, In Review (backlog and closed issues aren't). */
export const OPEN_CATEGORIES = [
  "unstarted",
  "started",
  "review",
] as const satisfies readonly StatusCategory[];
export const isOpen = (category: StatusCategory) =>
  (OPEN_CATEGORIES as readonly StatusCategory[]).includes(category);

/** A title as it's stored: trimmed, inner runs of whitespace collapsed to one space. */
export const normalizeTitle = (title: string) => title.trim().replace(/\s+/g, " ");

// ---------------------------------------------------------------------------------------------
// Chefs (spec "Chefs"): shared by the server and the app
// ---------------------------------------------------------------------------------------------

type Member = Doc<"members">;

/** A member that is an agent. */
export type Chef = Member & { chef: NonNullable<Member["chef"]> };
/** A member who signs in. */
export type Person = Member & { userId: string };

export const isChef = (member: Member): member is Chef => member.chef !== undefined;
export const isPerson = (member: Member): member is Person => member.chef === undefined;
export const isRetired = (chef: Chef) => chef.chef.retiredAt !== undefined;
/** A chef that hasn't been retired: it can be assigned and use its token. */
export const isActiveChef = (member: Member): member is Chef =>
  isChef(member) && member.chef.retiredAt === undefined;
/** Everyone who can be given an issue: people, and active chefs that do work rather than review it. */
export const isAssignable = (member: Member) =>
  isPerson(member) || (isActiveChef(member) && member.chef.does === "work");

/** A run with no sign of life for this long shows as stuck. Chefs are told to check in more often. */
export const STALE_RUN_MS = 2 * 60 * 60 * 1000;

/** Whether a run has gone quiet. One waiting for an answer isn't: the next move is the person's. */
export const isStaleRun = (run: { state: string; updatedAt: number }, now: number) =>
  (run.state === "running" || run.state === "answered") && now - run.updatedAt > STALE_RUN_MS;

/**
 * A run updated this recently is probably being worked on right now, by another session of the same chef:
 * a session that wakes in the meantime leaves it alone. Longer than that, it takes over.
 */
export const LIVE_RUN_MS = 45 * 60 * 1000;

/** A chef that was running and hasn't checked in for this long has probably stopped. Longer than a day, for daily ones. */
export const QUIET_CHEF_MS = 36 * 60 * 60 * 1000;

/** Whether a chef that has run before went quiet. One that never checked in isn't quiet: it isn't set up yet. */
export const isQuietChef = (checkedInAt: number | null | undefined, now: number) =>
  checkedInAt != null && now - checkedInAt > QUIET_CHEF_MS;

/** Agent review rounds before the issue goes to a person whatever the verdict. */
export const DEFAULT_REVIEW_ROUNDS = 2;
export const reviewRoundsOf = (space: { reviewRounds?: number }) =>
  space.reviewRounds ?? DEFAULT_REVIEW_ROUNDS;

/** Whether an issue has the labels a chef's station asks for: all of one set, any of the other. */
export const matchesLabels = (
  issue: Pick<Doc<"issues">, "labelIds">,
  station: Pick<Doc<"chefStations">, "allLabelIds" | "anyLabelIds">,
) =>
  station.allLabelIds.every((id) => issue.labelIds.includes(id)) &&
  (station.anyLabelIds.length === 0 ||
    station.anyLabelIds.some((id) => issue.labelIds.includes(id)));

/** Who merges a chef's finished work in a space (`chefStations.merging`). */
export type MergeRule = NonNullable<Doc<"chefStations">["merging"]>;
export const mergeRuleOf = (station: Pick<Doc<"chefStations">, "merging"> | undefined): MergeRule =>
  station?.merging ?? "person";

/**
 * Whether an issue in review is the working chef's to merge now: a person approved it, or a reviewing
 * chef did and the chef may merge on its own judgement. The OK has to have included merging
 * (`review.merge`), so changing the setting never makes old approvals merge.
 */
export const readyToMerge = (
  issue: Pick<Doc<"issues">, "statusCategory" | "review">,
  rule: MergeRule,
): boolean =>
  issue.statusCategory === "review" &&
  rule !== "person" &&
  issue.review?.merge === true &&
  (issue.review.state === "accepted" || (rule === "chef" && issue.review.state === "approved"));

/**
 * Whether an issue in In Review is waiting for a person rather than for a chef: no chef will review it,
 * one approved it (and its own chef won't merge it by itself), it ran out of rounds, or a person approved
 * it and it's theirs to finish.
 */
export function needsPersonReview(
  issue: Pick<Doc<"issues">, "statusCategory" | "review" | "run">,
  space: { hasReviewer: boolean; rounds: number; merging: MergeRule },
): boolean {
  if (issue.statusCategory !== "review") return false;
  if (readyToMerge(issue, space.merging)) return false;
  if (issue.run) return false; // being reviewed right now, or given back (listed as stuck instead)
  if (issue.review?.state === "accepted") return true;
  if (!space.hasReviewer) return true;
  if (!issue.review) return false;
  return (
    issue.review.state === "approved" ||
    (issue.review.state === "changes" && issue.review.round >= space.rounds)
  );
}

/**
 * The person an issue's reviews and trouble go to: its assignee, or the owner of the chef it's
 * assigned to; with no assignee, whoever created it (or their chef's owner).
 */
export function personFor(
  issue: Pick<Doc<"issues">, "assigneeId" | "creatorId">,
  member: (id: Id<"members">) => Member | null | undefined,
): Id<"members"> {
  const id = issue.assigneeId ?? issue.creatorId;
  return member(id)?.chef?.ownerId ?? id;
}
