import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { logActivity, type Actor } from "./activity";
import { chefsOn, chefSigns, chefStations, liveToken, reviewDesk } from "./chefs";
import { withdrawDecisionsOf } from "./decisions";
import { fail } from "./errors";
import { changeStatus, firstStatus, updateIssue } from "./issues";
import { issueSpaceId } from "./model";
import {
  isActiveChef,
  LIVE_RUN_MS,
  matchesLabels,
  mergeRuleOf,
  readyToMerge,
  reviewRoundsOf,
  THREAD_CHECK_MS,
  type Chef,
  type ChefSigns,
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

/** Urgent first, no priority last; then the order of the column. */
const byPriority = (a: Doc<"issues">, b: Doc<"issues">) =>
  (a.priority || 5) - (b.priority || 5) || a.sortOrder - b.sortOrder;

/**
 * What a chef could claim now, best first: approved work that's its own to merge, its issues that came back,
 * and what's ready. For check_in and for "Up next" on its page, so the app never promises something else than
 * the agent is told. "Ready" means claimable if there were room: the limit is reported next to it.
 */
export async function chefQueue(ctx: QueryCtx, desk: Desk) {
  const { chef } = desk;
  const spaces = await Promise.all(desk.stations.map((row) => ctx.db.get("spaces", row.spaceId)));
  const stations = desk.stations.filter(
    (_, index) => spaces[index] && spaces[index].archivedAt === undefined,
  );
  const reviews = chef.chef.does === "review";
  const statusIds = reviews
    ? (
        await ctx.db
          .query("statuses")
          .withIndex("by_workspace_and_order", (q) => q.eq("workspaceId", chef.workspaceId))
          .collect()
      )
        .filter((status) => status.category === "review")
        .map((status) => status._id)
    : null;
  const inColumns = await Promise.all(
    stations.flatMap((station) =>
      (statusIds ?? [station.statusId]).map((statusId) =>
        ctx.db
          .query("issues")
          .withIndex("by_space_and_status", (q) =>
            q.eq("spaceId", station.spaceId).eq("statusId", statusId),
          )
          .collect(),
      ),
    ),
  );
  const assigned = reviews
    ? []
    : (
        await Promise.all(
          (["review", "started", "unstarted", "backlog"] as const).map((category) =>
            ctx.db
              .query("issues")
              .withIndex("by_assignee_and_category", (q) =>
                q.eq("assigneeId", chef._id).eq("statusCategory", category),
              )
              .collect(),
          ),
        )
      ).flat();
  const roomy: Desk = { ...desk, stations, held: 0 };
  const claimable = (issue: Doc<"issues">) => blockerFor(roomy, issue) === null;
  const mine = assigned.filter(claimable);
  const ids = new Set(assigned.map((issue) => issue._id));
  const open = inColumns.flat().filter((issue) => !ids.has(issue._id) && claimable(issue));
  const handed = mine.filter((issue) => !["started", "review"].includes(issue.statusCategory));
  return {
    toMerge: mine.filter((issue) => issue.statusCategory === "review").sort(byPriority),
    sentBack: mine.filter((issue) => issue.statusCategory === "started").sort(byPriority),
    /** What a person handed it comes before what it finds itself. */
    ready: [...handed.sort(byPriority), ...open.sort(byPriority)],
  };
}

export type Step = {
  why: "answered" | "thread" | "left" | "merge" | "sentBack" | "ready";
  /** What it's about: an issue, or the run it already has. */
  id: Id<"issues"> | Id<"runs">;
  run?: Doc<"runs">;
  /** When it's time for it. 0 is now; a run is only looked at again once it has been quiet for a while. */
  from: number;
};

/**
 * Everything a chef has to do, most pressing first. The one rule behind both `next` in check_in and whether
 * its agent is started at all (`mcp.chefWork`), so it's never started for nothing, and never left asleep. No
 * clock in here: a cached query has to stay true.
 */
export function chefSteps(desk: Desk, queue: Awaited<ReturnType<typeof chefQueue>>): Step[] {
  const { chef, runs, held } = desk;
  const about = (run: Doc<"runs">, why: Step["why"], from: number) => ({
    why,
    id: run._id,
    run,
    from,
  });
  const claims = (why: Step["why"], issues: Doc<"issues">[]) =>
    issues.map((issue) => ({ why, id: issue._id, from: 0 }));
  const room = chef.chef.pausedAt === undefined && held < chef.chef.limit;
  return [
    ...runs.filter((run) => run.state === "answered").map((run) => about(run, "answered", 0)),
    ...runs
      .filter((run) => run.state === "running")
      .map((run) =>
        // Work in a thread of its own is looked after; anything else running belongs to another session,
        // until that one has said nothing for so long that it must have stopped.
        run.thread
          ? about(run, "thread", run.updatedAt + THREAD_CHECK_MS)
          : about(run, "left", run.updatedAt + LIVE_RUN_MS),
      ),
    ...(room
      ? [
          ...claims("merge", queue.toMerge),
          ...claims("sentBack", queue.sentBack),
          ...claims("ready", queue.ready),
        ]
      : []),
  ];
}

/** Whether a chef has done anything to an issue since. */
export async function movedSince(ctx: QueryCtx, desk: Desk, since: number) {
  if (desk.runs.some((run) => run.updatedAt >= since)) return true;
  const latest = await ctx.db
    .query("runs")
    .withIndex("by_chef", (q) => q.eq("chefId", desk.chef._id))
    .order("desc")
    .take(5);
  return latest.some((run) => run.updatedAt >= since);
}

/**
 * Which chefs would take an issue nobody is on, for the line on the issue that says so. `moveTo`: it has the
 * chef's labels but sits in another status than the one the chef takes from.
 */
export async function takersOf(
  ctx: QueryCtx,
  issue: Doc<"issues">,
): Promise<
  { chefId: Id<"members">; signs: ChefSigns; paused: boolean; moveTo?: Id<"statuses"> }[]
> {
  const { spaceId, statusCategory } = issue;
  if (!spaceId || issue.run || issue.openDecisions) return [];
  if (!["backlog", "unstarted", "started"].includes(statusCategory)) return [];
  if (!(await chefsOn(ctx, issue.workspaceId))) return [];
  const stations = await ctx.db
    .query("chefStations")
    .withIndex("by_space", (q) => q.eq("spaceId", spaceId))
    .collect();
  const takers = await Promise.all(
    stations.map(async (station) => {
      const chef = await ctx.db.get("members", station.chefId);
      if (!chef || !isActiveChef(chef) || chef.chef.does !== "work") return null;
      const paused = chef.chef.pausedAt !== undefined;
      const awake: Chef = { ...chef, chef: { ...chef.chef, pausedAt: undefined } };
      const blocker = blockerFor({ chef: awake, stations: [station], runs: [], held: 0 }, issue);
      const elsewhere =
        blocker?.why === "notInStation" &&
        statusCategory !== "started" &&
        station.allLabelIds.length + station.anyLabelIds.length > 0 &&
        matchesLabels(issue, station);
      if (blocker && !elsewhere) return null;
      const [token, running] = await Promise.all([
        liveToken(ctx, chef._id),
        ctx.db
          .query("runs")
          .withIndex("by_chef_and_state", (q) => q.eq("chefId", chef._id).eq("state", "running"))
          .collect(),
      ]);
      return {
        chefId: chef._id,
        signs: await chefSigns(ctx, token, running),
        paused,
        ...(elsewhere ? { moveTo: station.statusId } : {}),
      };
    }),
  );
  return takers.filter((row) => row !== null);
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
  // Where the work is so far, so whoever takes it (again) carries on with the same branch.
  const built = await lastBranch(ctx, issue._id);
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

/** The latest work on an issue that recorded a branch or a preview, finished or not. */
export async function lastBranch(ctx: QueryCtx, issueId: Id<"issues">) {
  const runs = await ctx.db
    .query("runs")
    .withIndex("by_issue", (q) => q.eq("issueId", issueId))
    .order("desc")
    .take(10);
  return runs.find((run) => run.kind === "work" && (run.branch || run.previewUrl));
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

/**
 * A person takes an issue over from the chef that has it, or that gave it back. It becomes theirs and stays
 * where it is: put back in the column it came from, the same chef would take it straight up again.
 */
export async function takeOver(ctx: MutationCtx, person: Doc<"members">, issue: Doc<"issues">) {
  if (!issue.run) return fail("NOT_HELD", `No chef has ${issue.key}.`);
  const { chefId, kind } = issue.run;
  const chef = await ctx.db.get("members", chefId);
  await withdrawDecisionsOf(ctx, issue, chefId);
  await stopRun(ctx, issue);
  await ctx.db.patch("issues", issue._id, {
    // A review stays the work of whoever made it; only the reviewer is gone.
    ...(kind === "work" ? { assigneeId: person._id } : {}),
    updatedAt: Date.now(),
  });
  await logActivity(ctx, { member: person, via: "app" }, issue, "released", {
    from: chef?.displayName ?? "a chef",
  });
}

/**
 * Puts an issue back in line, once a person has seen that a chef gave it back or went quiet on it (or the chef
 * retires): it's as it was before the claim, with the same status and assignee, and chefs may take it again.
 */
export async function requeue(ctx: MutationCtx, person: Doc<"members">, issue: Doc<"issues">) {
  const run = issue.run ? await ctx.db.get("runs", issue.run.id) : null;
  if (!run) return;
  const actor: Actor = { member: person, via: "app" };
  await withdrawDecisionsOf(ctx, issue, run.chefId);
  await stopRun(ctx, issue);
  // Giving it back already did the rest.
  const undo = run.kind === "work" && run.state !== "givenBack";
  if (undo) await restoreStatus(ctx, actor, issue, run);
  await ctx.db.patch("issues", issue._id, {
    ...(undo ? { assigneeId: run.previousAssigneeId } : {}),
    updatedAt: Date.now(),
  });
  await logActivity(ctx, actor, issue, "requeued");
}

/**
 * Before a chef is retired: what it was doing goes back in line, and the other open issues that are its own go
 * to its owner, so nothing stays with a chef that isn't there any more.
 */
export async function handBackAll(ctx: MutationCtx, person: Doc<"members">, chef: Chef) {
  for (const state of ["running", "waiting", "answered", "givenBack"] as const) {
    const runs = await ctx.db
      .query("runs")
      .withIndex("by_chef_and_state", (q) => q.eq("chefId", chef._id).eq("state", state))
      .collect();
    for (const run of runs) {
      const issue = await ctx.db.get("issues", run.issueId);
      if (issue?.run?.id !== run._id) continue;
      await requeue(ctx, person, issue);
    }
  }
  for (const category of ["backlog", "unstarted", "started", "review"] as const) {
    const issues = await ctx.db
      .query("issues")
      .withIndex("by_assignee_and_category", (q) =>
        q.eq("assigneeId", chef._id).eq("statusCategory", category),
      )
      .collect();
    for (const issue of issues)
      await updateIssue(ctx, { member: person, via: "app" }, issue, {
        assigneeId: chef.chef.ownerId,
      });
  }
}
