import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { logActivity } from "./lib/activity";
import { requireMember } from "./lib/auth";
import { reviewDesk } from "./lib/chefs";
import { addComment } from "./lib/comments";
import { fail } from "./lib/errors";
import { changeStatus, firstStatus, getIssue } from "./lib/issues";
import { workspaceMembers } from "./lib/names";
import { isChef, needsPersonReview, personFor, reviewRoundsOf } from "./lib/rules";
import { requeue, takeBack } from "./lib/runs";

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

/**
 * Decisions for me, issues waiting for my review and my chefs' live and given-back runs. Which runs
 * have gone quiet depends on the time, so the app decides that (`isStaleRun`) without a new read.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireMember(ctx);
    const [members, spaces, statuses, decisionRows] = await Promise.all([
      workspaceMembers(ctx, me.workspaceId),
      ctx.db
        .query("spaces")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", me.workspaceId))
        .collect(),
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
    const active = spaces.filter((space) => space.archivedAt === undefined);
    const activeIds = new Set<Id<"spaces">>(active.map((space) => space._id));
    const isActive = (issue: Doc<"issues"> | null): issue is Doc<"issues"> =>
      issue !== null && issue.spaceId !== undefined && activeIds.has(issue.spaceId);

    const decisions = (
      await Promise.all(
        decisionRows.map(async (decision) => ({
          decision,
          issue: await ctx.db.get("issues", decision.issueId),
        })),
      )
    ).flatMap(({ decision, issue }) =>
      isActive(issue) ? [{ ...decision, issue: summaryRow(issue) }] : [],
    );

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
          previewUrl: work?.previewUrl ?? null,
          branch: work?.branch ?? null,
          summary: work?.summary ?? null,
          notes: check?.summary ?? null,
        };
      }),
    );

    const mine = members.filter((member) => isChef(member) && member.chef.ownerId === me._id);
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
      decisions: decisions.sort((a, b) => a._creationTime - b._creationTime),
      reviews: reviewItems.sort((a, b) => a.issue.updatedAt - b.issue.updatedAt),
      runs: chefRuns.sort((a, b) => a.updatedAt - b.updatedAt),
    };
  },
});

/**
 * My OK on an issue in review. It doesn't merge anything or change the status: a person does that, or the
 * issue's chef the next time it wakes, where it may (`chefStations.merging`).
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
    if (issue.run && issue.run.state !== "givenBack")
      fail("HELD", `${issue.key} is being reviewed right now. Take it back first.`);
    await requeue(ctx, me, issue);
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

/** Take an issue away from the chef that has it. */
export const takeFromChef = mutation({
  args: { issueId: v.id("issues") },
  handler: async (ctx, { issueId }) => {
    const me = await requireMember(ctx);
    await takeBack(ctx, me, await getIssue(ctx, me.workspaceId, issueId));
  },
});

/** Let chefs try an issue again after one gave it back. */
export const letChefsRetry = mutation({
  args: { issueId: v.id("issues") },
  handler: async (ctx, { issueId }) => {
    const me = await requireMember(ctx);
    await requeue(ctx, me, await getIssue(ctx, me.workspaceId, issueId));
  },
});
