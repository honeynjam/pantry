import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { logActivity, type Actor } from "./activity";
import { chefStations, reviewDesk } from "./chefs";
import { withdrawDecisionsOf } from "./decisions";
import { fail } from "./errors";
import { changeStatus, firstStatus } from "./issues";
import { issueSpaceId } from "./model";
import {
  matchesLabels,
  mergeRuleOf,
  readyToMerge,
  reviewRoundsOf,
  type Chef,
  type MergeRule,
} from "./rules";
import { stopRun } from "./runMarkers";
import { getSpace } from "./spaces";

/**
 * Claims and runs (spec "Chefs"): one claim of an issue is one run. Everything a chef does to an
 * issue it holds goes through here, so the station, the limit and "nobody else has it" are checked by
 * the server in the same transaction as the write, never by a prompt.
 */

const MAX_SUMMARY = 20_000;
const MAX_REASON = 1_000;
const MAX_NOTE = 300;
const MAX_FIELD = 300;
const MAX_LINKS = 10;
/** How much of a longer text an activity row keeps. */
const ACTIVITY_TEXT = 140;

export const shorten = (text: string, max = ACTIVITY_TEXT) => {
  const line = text.trim().replace(/\s+/g, " ");
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};

const asChef = (chef: Chef): Actor => ({ member: chef, via: "mcp" });

// ---------------------------------------------------------------------------------------------
// What a chef may take
// ---------------------------------------------------------------------------------------------

export type Desk = {
  chef: Chef;
  stations: Doc<"chefStations">[];
  /** Its live runs: running, waiting for an answer, or just answered. */
  runs: Doc<"runs">[];
  /** How many of them count toward its limit (waiting for an answer doesn't). */
  held: number;
};

export async function chefDesk(ctx: QueryCtx, chef: Chef): Promise<Desk> {
  const inState = (state: "running" | "waiting" | "answered") =>
    ctx.db
      .query("runs")
      .withIndex("by_chef_and_state", (q) => q.eq("chefId", chef._id).eq("state", state))
      .collect();
  const [stations, running, waiting, answered] = await Promise.all([
    chefStations(ctx, chef._id),
    inState("running"),
    inState("waiting"),
    inState("answered"),
  ]);
  return {
    chef,
    stations,
    runs: [...answered, ...running, ...waiting],
    held: running.length + answered.length,
  };
}

/** Why a chef can't take an issue. Plain data, so listing what's ready reads nothing extra. */
export type Blocker =
  | { why: "paused" | "notHere" | "givenBack" | "waiting" | "closed" | "notInStation" }
  | { why: "inReview" | "notInReview" | "reviewed" | "ownWork" | "full" }
  | { why: "held" | "assigned"; by: Id<"members"> };

/**
 * The one rule for what a chef may claim, used by `claim` and by the list of what's ready. An issue a
 * person assigned to the chef by hand skips the station's filter, never the limit.
 */
export function blockerFor(desk: Desk, issue: Doc<"issues">): Blocker | null {
  const { chef } = desk;
  if (chef.chef.pausedAt !== undefined) return { why: "paused" };
  const station = desk.stations.find((row) => row.spaceId === issue.spaceId);
  if (!station) return { why: "notHere" };
  if (issue.run) {
    if (issue.run.state === "givenBack") return { why: "givenBack" };
    return { why: "held", by: issue.run.chefId };
  }
  if (issue.openDecisions) return { why: "waiting" };
  if (issue.statusCategory === "done" || issue.statusCategory === "canceled")
    return { why: "closed" };

  const mine = issue.assigneeId === chef._id;
  if (chef.chef.does === "review") {
    if (issue.statusCategory !== "review") return { why: "notInReview" };
    if (mine) return { why: "ownWork" };
    if (issue.review && issue.review.state !== "waiting") return { why: "reviewed" };
    if (!matchesLabels(issue, station)) return { why: "notInStation" };
  } else {
    // Work in review is out of its hands, until it's approved and the chef's to merge.
    if (issue.statusCategory === "review" && !(mine && readyToMerge(issue, mergeRuleOf(station))))
      return { why: "inReview" };
    if (!mine) {
      if (issue.assigneeId) return { why: "assigned", by: issue.assigneeId };
      if (issue.statusId !== station.statusId || !matchesLabels(issue, station))
        return { why: "notInStation" };
    }
  }
  return desk.held >= chef.chef.limit ? { why: "full" } : null;
}

async function explain(
  ctx: QueryCtx,
  desk: Desk,
  issue: Doc<"issues">,
  blocker: Blocker,
): Promise<string> {
  const { chef } = desk;
  const name = async (id: Id<"members">) =>
    id === chef._id ? "you" : ((await ctx.db.get("members", id))?.displayName ?? "someone else");
  switch (blocker.why) {
    case "paused":
      return "You're paused, so you can't take anything new. Finish what you have, then stop.";
    case "notHere":
      return `You don't work in ${issue.key.split("-")[0]}. Ask your owner to add it in your settings.`;
    case "held": {
      const by = await name(blocker.by);
      return by === "you" ? `You already have ${issue.key}.` : `${by} already has ${issue.key}.`;
    }
    case "assigned":
      return `${issue.key} is assigned to ${await name(blocker.by)}.`;
    case "givenBack":
      return `${issue.key} was given back and waits for a person to look at it.`;
    case "waiting":
      return `${issue.key} waits for a person to answer a question.`;
    case "closed":
      return `${issue.key} is already closed.`;
    case "inReview":
      return `${issue.key} is in review.`;
    case "notInReview":
      return `${issue.key} isn't in review, and you only review.`;
    case "reviewed":
      return `${issue.key} has already been reviewed and waits for a person.`;
    case "ownWork":
      return `You can't review ${issue.key}: it's assigned to you.`;
    case "notInStation":
      return `${issue.key} isn't in your station. Call check_in to see what is.`;
    case "full":
      return `You're at your limit of ${chef.chef.limit}. Hand over or give back what you have first.`;
  }
}

/** A chef takes an issue, or is told why not. One transaction: two chefs can't both get it. */
export async function claim(ctx: MutationCtx, chef: Chef, issue: Doc<"issues">) {
  const desk = await chefDesk(ctx, chef);
  const blocker = blockerFor(desk, issue);
  if (blocker) return fail("CANT_CLAIM", await explain(ctx, desk, issue, blocker));
  const space = await getSpace(ctx, issue.workspaceId, issueSpaceId(issue));
  if (space.archivedAt !== undefined) fail("ARCHIVED", `${space.name} is archived.`);

  const actor = asChef(chef);
  const kind = chef.chef.does;
  const now = Date.now();
  // Claiming its own approved work is a run too, so a merge that goes wrong shows up like any other.
  const merging = kind === "work" && issue.statusCategory === "review";
  const built = merging ? await lastWork(ctx, issue._id) : undefined;
  const runId = await ctx.db.insert("runs", {
    workspaceId: issue.workspaceId,
    issueId: issue._id,
    chefId: chef._id,
    kind,
    state: "running",
    updatedAt: now,
    previousStatusId: issue.statusId,
    ...(issue.assigneeId ? { previousAssigneeId: issue.assigneeId } : {}),
    ...(merging ? { merging } : {}),
    ...(built?.branch ? { branch: built.branch } : {}),
    ...(built?.previewUrl ? { previewUrl: built.previewUrl } : {}),
  });
  if (kind === "work" && issue.statusCategory !== "started") {
    const started = await firstStatus(ctx, issue.workspaceId, "started");
    await changeStatus(ctx, actor, issue, started, {}, { byRun: true });
  }
  await ctx.db.patch("issues", issue._id, {
    // A reviewer holds the review, not the issue: the chef that did the work stays its assignee.
    ...(kind === "work" ? { assigneeId: chef._id } : {}),
    run: { id: runId, chefId: chef._id, kind, state: "running" },
    updatedAt: now,
  });
  await logActivity(ctx, actor, issue, "claimed", { to: merging ? "merge" : kind });
  return runId;
}

/** The latest finished work on an issue: where the branch and the preview are. */
export async function lastWork(ctx: QueryCtx, issueId: Id<"issues">) {
  const runs = await ctx.db
    .query("runs")
    .withIndex("by_issue", (q) => q.eq("issueId", issueId))
    .order("desc")
    .take(10);
  return runs.find((run) => run.kind === "work" && run.state === "finished");
}

/** How to merge, spelled out: an agent left to itself merges into a stale copy and never pushes it. */
const HOW_TO_MERGE =
  "get the latest main branch from the remote, merge the issue's branch into it (or merge its pull request, if that's how this project works), run the project's checks on the result, and push the main branch. Then call hand_over with merged: true. It only counts as merged once it's on the remote's main branch";

/**
 * What a chef may do with its work on an issue once it's done. `steps` is what the agent is told, in
 * check_in and claim_issue, so its own instructions never have to change with the setting. Pantry can't
 * see the repo: this decides what it's told and what Pantry records, not what git allows.
 */
export async function mergePlan(
  ctx: QueryCtx,
  chef: Chef,
  issue: Doc<"issues">,
  run?: Pick<Doc<"runs">, "merging">,
): Promise<{ rule: MergeRule; may: boolean; steps: string }> {
  const station = (await chefStations(ctx, chef._id)).find((row) => row.spaceId === issue.spaceId);
  const rule = mergeRuleOf(station);
  if (rule === "person")
    return {
      rule,
      may: false,
      steps:
        "Don't merge this. When it's done, push its branch (with a preview if there is one) and call hand_over. A person merges it.",
    };
  if (run?.merging)
    return {
      rule,
      may: true,
      steps: `This was approved and is yours to merge: ${HOW_TO_MERGE}. Merge only what was approved: if it doesn't merge cleanly, the checks fail or anything has to change, leave the main branch as it was, fix it on the issue's branch, push that and call hand_over without merged, so it's looked at again.`,
    };
  if (rule === "approved")
    return {
      rule,
      may: false,
      steps:
        "Don't merge this yet. When it's done, push its branch (with a preview if there is one) and call hand_over. Once a person approves it, check_in gives it back to you to merge.",
    };
  const checked = issue.spaceId ? (await reviewDesk(ctx, issue.spaceId)).hasReviewer(issue) : false;
  if (checked)
    return {
      rule,
      may: false,
      steps:
        "Don't merge this yet: a reviewer looks at it first. When it's done, push its branch (with a preview if there is one) and call hand_over. Once it's approved, check_in gives it back to you to merge.",
    };
  return {
    rule,
    may: true,
    steps: `Merging this is your call. If you're sure it's right: ${HOW_TO_MERGE}. If you have any doubt, it doesn't merge cleanly or the checks fail, leave the main branch as it was, push the issue's branch (with a preview if there is one) and call hand_over without merged, so a person looks first.`,
  };
}

// ---------------------------------------------------------------------------------------------
// While it has it
// ---------------------------------------------------------------------------------------------

/** The chef's own live run on an issue, or an error that says what to do. */
async function myRun(ctx: QueryCtx, chef: Chef, issue: Doc<"issues">): Promise<Doc<"runs">> {
  const marker = issue.run;
  const run =
    marker && marker.chefId === chef._id && marker.state !== "givenBack"
      ? await ctx.db.get("runs", marker.id)
      : null;
  if (run) return run;
  return fail(
    "NOT_HELD",
    `You don't have ${issue.key} (any more). Claim it with claim_issue first, or call check_in.`,
  );
}

function checkUrl(url: string, what: string): string {
  let parsed: URL | null = null;
  try {
    parsed = new URL(url.trim());
  } catch {
    // Handled below.
  }
  if (!parsed || !["http:", "https:"].includes(parsed.protocol) || url.length > 2_000)
    return fail("INVALID_URL", `${what} has to be an http(s) link.`);
  return parsed.toString();
}

function text(value: string, max: number, what: string): string {
  const clean = value.trim();
  if (clean.length > max)
    fail("TOO_LONG", `${what} can be at most ${max.toLocaleString("en")} characters.`);
  return clean;
}

export type RunDetails = {
  thread?: string;
  branch?: string;
  previewUrl?: string;
  links?: { label: string; url: string }[];
  note?: string;
};

function cleanDetails(details: RunDetails) {
  if ((details.links?.length ?? 0) > MAX_LINKS) fail("TOO_MANY", `At most ${MAX_LINKS} links.`);
  return {
    ...(details.thread !== undefined
      ? { thread: text(details.thread, MAX_FIELD, "The thread") }
      : {}),
    ...(details.branch !== undefined
      ? { branch: text(details.branch, MAX_FIELD, "The branch") }
      : {}),
    ...(details.previewUrl !== undefined
      ? { previewUrl: checkUrl(details.previewUrl, "The preview") }
      : {}),
    ...(details.links !== undefined
      ? {
          links: details.links.map((link) => ({
            label: text(link.label, 80, "A link's label") || "Link",
            url: checkUrl(link.url, "A link"),
          })),
        }
      : {}),
    ...(details.note !== undefined ? { note: text(details.note, MAX_NOTE, "The note") } : {}),
  };
}

/** Progress and proof of life. Doesn't touch the issue's `updatedAt`: nothing about the issue changed. */
export async function updateRun(
  ctx: MutationCtx,
  chef: Chef,
  issue: Doc<"issues">,
  details: RunDetails,
) {
  const run = await myRun(ctx, chef, issue);
  // Carrying on after an answer: it's running again.
  const state = run.state === "answered" ? "running" : run.state;
  await ctx.db.patch("runs", run._id, { ...cleanDetails(details), state, updatedAt: Date.now() });
  if (state !== run.state)
    await ctx.db.patch("issues", issue._id, { run: { ...issue.run!, state: "running" } });
  return run._id;
}

/**
 * Done: the run ends with a summary. The issue moves to In Review, or to Done when the chef merged it
 * itself, which only counts where a person let it (`mergePlan`).
 */
export async function handOver(
  ctx: MutationCtx,
  chef: Chef,
  issue: Doc<"issues">,
  summary: string,
  { merged = false, ...details }: RunDetails & { merged?: boolean },
) {
  const run = await myRun(ctx, chef, issue);
  if (run.kind === "review")
    fail("WRONG_TOOL", "You're reviewing this issue: finish with review_issue.");
  if (run.state === "waiting")
    fail(
      "WAITING",
      `${issue.key} still has a question open. Wait for the answer, or withdraw it with withdraw_decision.`,
    );
  const clean = text(summary, MAX_SUMMARY, "The summary");
  if (!clean) fail("EMPTY", "Say what you did and how to check it.");
  if (merged && !(await mergePlan(ctx, chef, issue, run)).may)
    fail(
      "CANT_MERGE",
      `Merging ${issue.key} isn't yours to do. Call hand_over without merged. If you already merged it, say so at the top of the summary.`,
    );
  const now = Date.now();
  await ctx.db.patch("runs", run._id, {
    ...cleanDetails(details),
    state: "finished",
    ...(merged ? { merged } : {}),
    summary: clean,
    updatedAt: now,
    endedAt: now,
  });
  await ctx.db.patch("issues", issue._id, { run: undefined });
  const next = await firstStatus(ctx, issue.workspaceId, merged ? "done" : "review");
  await changeStatus(ctx, asChef(chef), issue, next, {}, { byRun: true });
}

/**
 * The chef gives an issue back, with a reason. It returns to where it was before the claim and stays
 * marked until a person looks, so no chef picks it straight up again.
 */
export async function giveBack(ctx: MutationCtx, chef: Chef, issue: Doc<"issues">, reason: string) {
  const run = await myRun(ctx, chef, issue);
  const clean = text(reason, MAX_REASON, "The reason");
  if (!clean) fail("EMPTY", "Say why, so a person knows what to fix.");
  const actor = asChef(chef);
  await withdrawDecisionsOf(ctx, issue, chef._id);
  const now = Date.now();
  await ctx.db.patch("runs", run._id, {
    state: "givenBack",
    summary: clean,
    updatedAt: now,
    endedAt: now,
  });
  if (run.kind === "work") await restoreStatus(ctx, actor, issue, run);
  await ctx.db.patch("issues", issue._id, {
    ...(run.kind === "work" ? { assigneeId: run.previousAssigneeId } : {}),
    run: { ...issue.run!, state: "givenBack" },
    updatedAt: now,
  });
  await logActivity(ctx, actor, issue, "released", { to: shorten(clean) });
}

async function restoreStatus(
  ctx: MutationCtx,
  actor: Actor,
  issue: Doc<"issues">,
  run: Doc<"runs">,
) {
  if (issue.statusCategory !== "started" || !run.previousStatusId) return;
  const previous = await ctx.db.get("statuses", run.previousStatusId);
  if (previous && previous._id !== issue.statusId)
    await changeStatus(ctx, actor, issue, previous, {}, { byRun: true });
}

/** The reviewer's verdict. `changes` sends the issue back to the chef, until the rounds run out. */
export async function giveVerdict(
  ctx: MutationCtx,
  chef: Chef,
  issue: Doc<"issues">,
  verdict: "approved" | "changes",
  notes: string,
): Promise<{ round: number; rounds: number; goesTo: "person" | "chef" }> {
  const run = await myRun(ctx, chef, issue);
  if (run.kind !== "review")
    fail("WRONG_TOOL", "You're working on this issue: finish with hand_over.");
  const clean = text(notes, MAX_SUMMARY, "The notes");
  if (!clean) fail("EMPTY", "Say what you checked, and what has to change if something does.");
  const space = await getSpace(ctx, issue.workspaceId, issueSpaceId(issue));
  const rounds = reviewRoundsOf(space);
  const round = issue.review?.round ?? 1;
  const actor = asChef(chef);
  const now = Date.now();
  await ctx.db.patch("runs", run._id, {
    state: "finished",
    summary: clean,
    verdict,
    round,
    updatedAt: now,
    endedAt: now,
  });
  const again = verdict === "changes" && round < rounds;
  const merges =
    verdict === "approved" &&
    issue.spaceId !== undefined &&
    (await reviewDesk(ctx, issue.spaceId)).merging(issue) === "chef";
  const goesTo = again || merges ? "chef" : "person";
  if (again) {
    const started = await firstStatus(ctx, issue.workspaceId, "started");
    await changeStatus(ctx, actor, issue, started, {}, { byRun: true });
  }
  await ctx.db.patch("issues", issue._id, {
    run: undefined,
    review: { state: verdict, round, byId: chef._id, ...(merges ? { merge: true } : {}) },
    updatedAt: now,
  });
  await logActivity(ctx, actor, issue, "reviewed", { from: String(round), to: verdict });
  return { round, rounds, goesTo };
}

// ---------------------------------------------------------------------------------------------
// A person steps in
// ---------------------------------------------------------------------------------------------

/** A person takes an issue away from a chef: it goes back to where it was, unassigned. */
export async function takeBack(ctx: MutationCtx, person: Doc<"members">, issue: Doc<"issues">) {
  if (!issue.run || issue.run.state === "givenBack")
    return fail("NOT_HELD", `No chef has ${issue.key}.`);
  const run = await ctx.db.get("runs", issue.run.id);
  const chef = await ctx.db.get("members", issue.run.chefId);
  const actor: Actor = { member: person, via: "app" };
  await withdrawDecisionsOf(ctx, issue, issue.run.chefId);
  await stopRun(ctx, issue);
  if (run?.kind === "work") {
    await restoreStatus(ctx, actor, issue, run);
    if (issue.assigneeId === run.chefId)
      await ctx.db.patch("issues", issue._id, {
        assigneeId: run.previousAssigneeId === run.chefId ? undefined : run.previousAssigneeId,
      });
  }
  await ctx.db.patch("issues", issue._id, { updatedAt: Date.now() });
  await logActivity(ctx, actor, issue, "released", { from: chef?.displayName ?? "a chef" });
}

/** A person has seen why it was given back: chefs may take it again. */
export async function requeue(ctx: MutationCtx, person: Doc<"members">, issue: Doc<"issues">) {
  if (issue.run?.state !== "givenBack") return;
  await stopRun(ctx, issue);
  await ctx.db.patch("issues", issue._id, { updatedAt: Date.now() });
  await logActivity(ctx, { member: person, via: "app" }, issue, "requeued");
}
