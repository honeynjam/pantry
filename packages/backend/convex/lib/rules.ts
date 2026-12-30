import type { Doc, Id } from "../_generated/dataModel";
import { TOKEN_TOUCH_INTERVAL_MS } from "./tokens";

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

/** How often a chef looks after work that runs in a thread of its own. */
export const THREAD_CHECK_MS = 10 * 60 * 1000;

/**
 * A chef that was woken for something and did nothing about it isn't woken for the same thing again before
 * this: its agent is signed out, out of quota or not allowed to do its work, and every try costs quota.
 */
export const WAKE_RETRY_MS = 30 * 60 * 1000;

const ASK_SOONEST_MS = 60 * 1000;
const ASK_LATEST_MS = 10 * 60 * 1000;

/**
 * How long a chef with nothing to do waits before it asks again. Work only comes from somebody doing something,
 * so it asks every minute while things are moving, and less the longer it has been quiet: a tenth of that, up
 * to 10 minutes. Next to asking every minute that's 70 to 87% fewer requests, and most work still waits less
 * than a minute (simulated, 27 Dec 2026). `from`: when something it knows of is due, which it never sleeps past.
 */
export function askAgainIn(
  { activeAt, from }: { activeAt: number; from: number | null },
  now: number,
): number {
  const quiet = Math.min(ASK_LATEST_MS, (now - activeAt) / 10);
  return Math.max(ASK_SOONEST_MS, from === null ? quiet : Math.min(quiet, from - now));
}

/** What the app knows about a chef's agent (`chefs.list`, `chefs.get`, `inbox.list`). */
export type ChefSigns = {
  /** When it last called check_in: null until it has run once. */
  checkedInAt: number | null;
  /** The last sign of it, from the agent or from the loop that starts it. */
  seenAt: number | null;
  /** When it looks for work next. Null while its agent is at work, or when it runs on a schedule of its own. */
  looksAt: number | null;
  /** Since when it's started for work and doesn't check in. */
  failingSince: number | null;
};

/** Seen this recently, it runs: an agent at work, or one on a schedule, shows no sign for a while. */
const RECENT_MS = 60 * 60 * 1000;
/** Once it said when it looks next, it's missed soon after: how often that's written down, and some slack. */
const LATE_MS = TOKEN_TOUCH_INTERVAL_MS + 5 * 60 * 1000;
/** Not seen for this long, it has stopped rather than sleeps with its laptop. Longer than a day, for daily ones. */
export const QUIET_CHEF_MS = 36 * 60 * 60 * 1000;
/** Failing for this long, it has been tried at least twice. */
export const FAILING_MS = 40 * 60 * 1000;

/**
 * How a chef's agent is doing. `new`: never ran. `away`: not seen for a while, which is often only a closed
 * laptop. `stopped` and `failing` need a person.
 */
export function chefHealth(
  { checkedInAt, seenAt, looksAt, failingSince }: ChefSigns,
  now: number,
): "new" | "running" | "away" | "stopped" | "failing" {
  if (checkedInAt === null || seenAt === null) return "new";
  if (now - seenAt > QUIET_CHEF_MS) return "stopped";
  if (failingSince !== null && now - failingSince > FAILING_MS) return "failing";
  const away =
    looksAt === null
      ? now - seenAt > RECENT_MS
      : now > Math.max(looksAt + 5 * 60 * 1000, seenAt + LATE_MS);
  return away ? "away" : "running";
}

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

/** Whether a status change by anyone but the run itself ends the run the issue carries. */
export const moveEndsRun = (
  run: Pick<Doc<"runs">, "kind" | "state">,
  to: StatusCategory,
): boolean => run.state === "givenBack" || to !== (run.kind === "review" ? "review" : "started");

/**
 * Agent review across a status change. Coming back into review after "changes" is the next round;
 * leaving review drops the verdict. Issues no agent ever reviewed carry nothing.
 */
export function reviewAfterMove(
  issue: Pick<Doc<"issues">, "review">,
  from: StatusCategory | undefined,
  to: StatusCategory,
): { review?: Doc<"issues">["review"] } {
  if (!issue.review) return {};
  if (to !== "review") return { review: undefined };
  if (from === "review") return {};
  const { byId, round } = issue.review;
  return { review: { state: "waiting", round: round + 1, byId } };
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

/**
 * An issue as lists and boards show it. A live list is sent again whole on every change to any of its
 * issues, so it leaves out what only the issue page shows (`issues.get`): the description, which is most
 * of an issue's size, and four fields that were a quarter of what remained.
 */
export function listRow(issue: Doc<"issues">) {
  const {
    description: _description,
    workspaceId: _workspaceId,
    creatorId: _creatorId,
    number: _number,
    _creationTime,
    ...row
  } = issue;
  return row;
}
