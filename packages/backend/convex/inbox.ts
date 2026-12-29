import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { logActivity } from "./lib/activity";
import { requireMember } from "./lib/auth";
import { chefsOn, chefSigns, liveToken, reviewDesk } from "./lib/chefs";
import { addComment } from "./lib/comments";
import { fail } from "./lib/errors";
import { changeStatus, firstStatus, getIssue } from "./lib/issues";
import { workspaceMembers } from "./lib/names";
import {
  isActiveChef,
  isChef,
  needsPersonReview,
  personFor,
  reviewRoundsOf,
  type Chef,
} from "./lib/rules";
import { stopRun } from "./lib/runMarkers";
import { requeue, takeOver } from "./lib/runs";

/**
 * "Needs you" (spec "Chefs", PAN-19): what waits on the caller across every active space, and what they
 * can do about it. Each item goes to exactly one person.
 */

const summaryRow = (issue: Doc<"issues">) => ({
  _id: issue._id,
  key: issue.key,
  title: issue.title,
  spaceId: issue.spaceId,
  statusId: issue.statusId,
  assigneeId: issue.assigneeId,
  priority: issue.priority,
  review: issue.review,
  updatedAt: issue.updatedAt,
});

async function activeSpaces(ctx: QueryCtx, workspaceId: Id<"workspaces">) {
  const spaces = await ctx.db
    .query("spaces")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .collect();
  return spaces.filter((space) => space.archivedAt === undefined);
}

const isIn = (spaces: Doc<"spaces">[]) => {
  const ids = new Set<Id<"spaces">>(spaces.map((space) => space._id));
  return (issue: Doc<"issues"> | null): issue is Doc<"issues"> =>
    issue !== null && issue.spaceId !== undefined && ids.has(issue.spaceId);
};

/** The decisions for me and the issues waiting for my review: one rule for the count and for the page. */
async function waitingFor(ctx: QueryCtx, me: Doc<"members">) {
  const [members, active, statuses, decisionRows] = await Promise.all([
    workspaceMembers(ctx, me.workspaceId),
    activeSpaces(ctx, me.workspaceId),
    ctx.db
      .query("statuses")
      .withIndex("by_workspace_and_order", (q) => q.eq("workspaceId", me.workspaceId))
      .collect(),
    ctx.db
      .query("decisions")
      .withIndex("by_person_and_state", (q) => q.eq("forId", me._id).eq("state", "open"))
      .collect(),
  ]);
  const memberById = new Map(members.map((row) => [row._id, row]));
  const isActive = isIn(active);

  const decisions = (
    await Promise.all(
      decisionRows.map(async (decision) => ({
        decision,
        issue: await ctx.db.get("issues", decision.issueId),
      })),
    )
  ).flatMap(({ decision, issue }) => (isActive(issue) ? [{ decision, issue }] : []));

  const reviewStatuses = statuses.filter((status) => status.category === "review");
  const reviews = (
    await Promise.all(
      active.map(async (space) => {
        const issues = (
          await Promise.all(
            reviewStatuses.map((status) =>
              ctx.db
                .query("issues")
                .withIndex("by_space_and_status", (q) =>
                  q.eq("spaceId", space._id).eq("statusId", status._id),
                )
                .collect(),
            ),
          )
        ).flat();
        if (issues.length === 0) return [];
        const desk = await reviewDesk(ctx, space._id);
        const rounds = reviewRoundsOf(space);
        return issues.flatMap((issue) => {
          const merging = desk.merging(issue);
          return needsPersonReview(issue, {
            hasReviewer: desk.hasReviewer(issue),
            rounds,
            merging,
          }) && personFor(issue, (id) => memberById.get(id)) === me._id
            ? [{ issue, merging }]
            : [];
        });
      }),
    )
  ).flat();
  return { decisions, reviews };
}

async function waitingItems(ctx: QueryCtx, me: Doc<"members">) {
  const { decisions, reviews } = await waitingFor(ctx, me);
  const reviewItems = await Promise.all(
    reviews.map(async ({ issue, merging }) => {
      const runs = await ctx.db
        .query("runs")
        .withIndex("by_issue", (q) => q.eq("issueId", issue._id))
        .order("desc")
        .take(10);
      const work = runs.find((run) => run.kind === "work" && run.state === "finished");
      const check = runs.find((run) => run.kind === "review" && run.state === "finished");
      return {
        issue: summaryRow(issue),
        /** Its chef merges it once I approve; otherwise that's up to me. */
        chefMerges: merging !== "person",
        /** Who did the work, also when the issue changed hands since. */
        workerId: work?.chefId ?? null,
        previewUrl: work?.previewUrl ?? null,
        branch: work?.branch ?? null,
        links: work?.links ?? [],
        summary: work?.summary ?? null,
        notes: check?.summary ?? null,
      };
    }),
  );
  return {
    decisions: decisions
      .map(({ decision, issue }) => ({ ...decision, issue: summaryRow(issue) }))
      .sort((a, b) => a._creationTime - b._creationTime),
    reviews: reviewItems.sort((a, b) => a.issue.updatedAt - b.issue.updatedAt),
  };
}

async function chefsOf(ctx: QueryCtx, me: Doc<"members">) {
  const [members, active] = await Promise.all([
    workspaceMembers(ctx, me.workspaceId),
    activeSpaces(ctx, me.workspaceId),
  ]);
  const isActive = isIn(active);
  const mine = members.filter(
    (member): member is Chef => isChef(member) && member.chef.ownerId === me._id,
  );
  const atWork = (await chefsOn(ctx, me.workspaceId))
    ? mine.filter((chef) => isActiveChef(chef) && chef.chef.pausedAt === undefined)
    : [];
  const runs = (
    await Promise.all(
      mine.flatMap((chef) =>
        (["running", "answered", "givenBack"] as const).map((state) =>
          ctx.db
            .query("runs")
            .withIndex("by_chef_and_state", (q) => q.eq("chefId", chef._id).eq("state", state))
            .collect(),
        ),
      ),
    )
  ).flat();
  const chefs = await Promise.all(
    atWork.map(async (chef) => ({
      chefId: chef._id,
      ...(await chefSigns(
        ctx,
        await liveToken(ctx, chef._id),
        runs.filter((run) => run.chefId === chef._id),
      )),
    })),
  );
  const chefRuns = (
    await Promise.all(
      runs.map(async (run) => ({ run, issue: await ctx.db.get("issues", run.issueId) })),
    )
  ).flatMap(({ run, issue }) =>
    isActive(issue) && issue.run?.id === run._id
      ? [
          {
            _id: run._id,
            chefId: run.chefId,
            kind: run.kind,
            state: run.state,
            updatedAt: run.updatedAt,
            reason: run.state === "givenBack" ? (run.summary ?? null) : null,
            issue: summaryRow(issue),
          },
        ]
      : [],
  );
  return {
    runs: chefRuns.sort((a, b) => a.updatedAt - b.updatedAt),
    /** How the agents of my chefs are doing. One that never ran is being set up: its page says so. */
    chefs: chefs.filter((chef) => chef.checkedInAt !== null),
  };
}

/**
 * How many of `waiting` there are, for the number in the sidebar. That's on every page, so it only gets the
 * number: the summaries of everything in review once went to every open tab, whatever page it showed.
 */
export const count = query({
  args: {},
  handler: async (ctx) => {
    const { decisions, reviews } = await waitingFor(ctx, await requireMember(ctx));
    return decisions.length + reviews.length;
  },
});

/** Decisions for me and issues waiting for my review, with what the Needs you page says about each. */
export const waiting = query({
  args: {},
  handler: async (ctx) => waitingItems(ctx, await requireMember(ctx)),
});

/**
 * My chefs' live and given-back runs, and when each of my chefs last checked in. Who and what has gone quiet
 * depends on the time, so the app decides that (`isStaleRun`, `chefHealth`) without a new read. On its own
 * because it runs again at every sign of life of a chef, and `waiting` reads a lot more.
 */
export const chefs = query({
  args: {},
  handler: async (ctx) => chefsOf(ctx, await requireMember(ctx)),
});

/** `waiting` and `chefs` in one, as an app from 0.1.43 asks for them: a tab that's open during an upgrade. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireMember(ctx);
    return { ...(await waitingItems(ctx, me)), ...(await chefsOf(ctx, me)) };
  },
});

/**
 * My OK on an issue in review, for its chef to merge the next time it wakes, where it may
 * (`chefStations.merging`). Where it may not, there's nothing to approve: a person merges the work and moves
 * the issue to Done. A person outranks a reviewing chef, so this ends a review that's going on.
 */
export const approve = mutation({
  args: {
    issueId: v.id("issues"),
    /** The button said its chef merges it. Without this an OK is only an OK. */
    merge: v.optional(v.boolean()),
  },
  handler: async (ctx, { issueId, merge = false }) => {
    const me = await requireMember(ctx);
    const issue = await getIssue(ctx, me.workspaceId, issueId);
    if (issue.statusCategory !== "review") fail("NOT_IN_REVIEW", `${issue.key} isn't in review.`);
    if (issue.run?.state === "givenBack") await requeue(ctx, me, issue);
    else await stopRun(ctx, issue);
    const round = issue.review?.round ?? 1;
    const chefMerges =
      merge &&
      issue.spaceId !== undefined &&
      (await reviewDesk(ctx, issue.spaceId)).merging(issue) !== "person";
    await ctx.db.patch("issues", issue._id, {
      review: {
        state: "accepted",
        round,
        byId: me._id,
        ...(chefMerges ? { merge: true } : {}),
      },
      updatedAt: Date.now(),
    });
    await logActivity(ctx, { member: me, via: "app" }, issue, "reviewed", {
      from: String(round),
      to: "accepted",
    });
  },
});

/** Back to In Progress with a comment. A chef it's assigned to picks it up again by itself. */
export const sendBack = mutation({
  args: { issueId: v.id("issues"), comment: v.string() },
  handler: async (ctx, { issueId, comment }) => {
    const me = await requireMember(ctx);
    const issue = await getIssue(ctx, me.workspaceId, issueId);
    if (issue.statusCategory !== "review") fail("NOT_IN_REVIEW", `${issue.key} isn't in review.`);
    const actor = { member: me, via: "app" } as const;
    await addComment(ctx, actor, issue, comment);
    await changeStatus(ctx, actor, issue, await firstStatus(ctx, me.workspaceId, "started"));
  },
});

/** Take an issue over from the chef that has it, or gave it back. It's mine from then on. */
export const takeFromChef = mutation({
  args: { issueId: v.id("issues") },
  handler: async (ctx, { issueId }) => {
    const me = await requireMember(ctx);
    await takeOver(ctx, me, await getIssue(ctx, me.workspaceId, issueId));
  },
});

/** Put an issue back in line for chefs, after one gave it back or went quiet on it. */
export const letChefsRetry = mutation({
  args: { issueId: v.id("issues") },
  handler: async (ctx, { issueId }) => {
    const me = await requireMember(ctx);
    await requeue(ctx, me, await getIssue(ctx, me.workspaceId, issueId));
  },
});
