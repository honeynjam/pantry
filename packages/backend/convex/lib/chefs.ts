import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { logActivity, type Actor } from "./activity";
import { withdrawDecisionsOf } from "./decisions";
import { fail, notFound } from "./errors";
import {
  isActiveChef,
  isChef,
  matchesLabels,
  mergeRuleOf,
  type Chef,
  type ChefSigns,
} from "./rules";
import { stopRun } from "./runMarkers";

/**
 * Chefs (spec "Chefs"): agents as a kind of member. Lookups and the fixed list of things a chef's
 * token may not do. The list is the same for every chef; there are no per-chef permissions.
 */

export const MAX_CHEFS = 20;
export const MAX_LIMIT = 10;
export const MAX_BRIEF = 20_000;
export const MAX_ALWAYS_ASK = 500;

/**
 * Whether the workspace uses chefs (Settings → General). Off until an owner turns it on; while it's off
 * no chef's token works, none can be assigned and none reviews. The chefs themselves are kept.
 */
export async function chefsOn(ctx: QueryCtx, workspaceId: Id<"workspaces">): Promise<boolean> {
  return (await ctx.db.get("workspaces", workspaceId))?.chefs === true;
}

export async function requireChefsOn(ctx: QueryCtx, workspaceId: Id<"workspaces">) {
  if (!(await chefsOn(ctx, workspaceId)))
    fail(
      "CHEFS_OFF",
      "Chefs are turned off here. The owner can turn them on in Settings → General.",
    );
}

/**
 * Stops everything a chef is doing, because chefs were turned off. The issues stay where they are and stay
 * its own, so it carries on when chefs are turned on again. Its open questions go.
 */
export async function clearPlate(ctx: MutationCtx, person: Doc<"members">, chef: Chef) {
  const actor: Actor = { member: person, via: "app" };
  for (const state of ["running", "waiting", "answered", "givenBack"] as const) {
    const runs = await ctx.db
      .query("runs")
      .withIndex("by_chef_and_state", (q) => q.eq("chefId", chef._id).eq("state", state))
      .collect();
    for (const run of runs) {
      const issue = await ctx.db.get("issues", run.issueId);
      if (!issue || issue.run?.id !== run._id) continue;
      await withdrawDecisionsOf(ctx, issue, chef._id);
      await stopRun(ctx, issue);
      await ctx.db.patch("issues", issue._id, { updatedAt: Date.now() });
      await logActivity(ctx, actor, issue, "released", { from: chef.displayName });
    }
  }
}

/** A chef of the workspace, retired or not. */
export async function getChef(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  chefId: Id<"members">,
): Promise<Chef> {
  const member = await ctx.db.get("members", chefId);
  if (!member || member.workspaceId !== workspaceId || !isChef(member)) return notFound("Chef");
  return member;
}

/** Its owner and the workspace's owner manage a chef; everyone else can only see it. */
export function requireChefManager(me: Doc<"members">, chef: Chef) {
  if (chef.chef.ownerId !== me._id && me.role !== "owner") {
    fail("NOT_YOUR_CHEF", `Only ${chef.displayName}'s owner or the workspace owner can do that.`);
  }
}

export function chefStations(ctx: QueryCtx, chefId: Id<"members">) {
  return ctx.db
    .query("chefStations")
    .withIndex("by_chef", (q) => q.eq("chefId", chefId))
    .collect();
}

/** A chef's one working token, if it has any. `checkedInAt` says whether an agent really runs with it. */
export async function liveToken(ctx: QueryCtx, chefId: Id<"members">) {
  const tokens = await ctx.db
    .query("apiTokens")
    .withIndex("by_member", (q) => q.eq("memberId", chefId))
    .order("desc")
    .take(5);
  return tokens.find((row) => row.revokedAt === undefined);
}

type Poll = Partial<Omit<Doc<"chefPolls">, "_id" | "_creationTime" | "tokenId">>;

const pollFields = ({ polledAt, wokeAt, wokeFor, looksAt, failingSince }: Poll): Poll => ({
  polledAt,
  wokeAt,
  wokeFor,
  looksAt,
  failingSince,
});

const pollRow = (ctx: QueryCtx, tokenId: Id<"apiTokens">) =>
  ctx.db
    .query("chefPolls")
    .withIndex("by_token", (q) => q.eq("tokenId", tokenId))
    .first();

/** What a chef's loop said last. Up to 0.1.43 it was kept on the token, where it is until the loop's next word. */
export async function lastPoll(ctx: QueryCtx, token: Doc<"apiTokens">): Promise<Poll> {
  return pollFields((await pollRow(ctx, token._id)) ?? token);
}

/** The loop asked for work. Fields left out of `poll` stay as they are. */
export async function savePoll(
  ctx: MutationCtx,
  token: Doc<"apiTokens">,
  poll: Poll & { polledAt: number },
) {
  const row = await pollRow(ctx, token._id);
  if (row) await ctx.db.patch("chefPolls", row._id, poll);
  else await ctx.db.insert("chefPolls", { tokenId: token._id, ...pollFields(token), ...poll });
}

/** Its agent checked in: it's at work, and it can. */
export async function markAgentRuns(ctx: MutationCtx, token: Doc<"apiTokens">, now: number) {
  const idle = { looksAt: undefined, failingSince: undefined };
  await ctx.db.patch("apiTokens", token._id, { checkedInAt: now, lastUsedAt: now, ...idle });
  const row = await pollRow(ctx, token._id);
  if (row) await ctx.db.patch("chefPolls", row._id, idle);
}

/**
 * What the app shows of a chef's agent. Nulls without a token, or before the first sign of it. `runs`: what it
 * has now, since an agent busy with an issue for hours only shows there.
 */
export async function chefSigns(
  ctx: QueryCtx,
  token: Doc<"apiTokens"> | undefined,
  runs: Pick<Doc<"runs">, "state" | "updatedAt">[],
): Promise<ChefSigns> {
  const poll = token ? await lastPoll(ctx, token) : {};
  const seen = [
    token?.checkedInAt,
    poll.polledAt,
    ...(token?.checkedInAt === undefined ? [] : runs)
      .filter((run) => run.state === "running")
      .map((run) => run.updatedAt),
  ].filter((at) => at !== undefined);
  return {
    checkedInAt: token?.checkedInAt ?? null,
    seenAt: seen.length > 0 ? Math.max(...seen) : null,
    looksAt: poll.looksAt ?? null,
    failingSince: poll.failingSince ?? null,
  };
}

/** Whether a chef works in the space. */
export async function worksIn(ctx: QueryCtx, chefId: Id<"members">, spaceId: Id<"spaces">) {
  const stations = await chefStations(ctx, chefId);
  return stations.some((station) => station.spaceId === spaceId);
}

/**
 * What the chefs of a space do with an issue once it's in review, from one read of its stations. Only
 * chefs at work count (an agent has checked in, not paused, not retired), so nothing waits for a review or
 * a merge that never comes: it goes to a person instead.
 */
export async function reviewDesk(ctx: QueryCtx, spaceId: Id<"spaces">) {
  const space = await ctx.db.get("spaces", spaceId);
  const rows =
    space && (await chefsOn(ctx, space.workspaceId))
      ? await ctx.db
          .query("chefStations")
          .withIndex("by_space", (q) => q.eq("spaceId", spaceId))
          .collect()
      : [];
  const chefs = await Promise.all(
    rows.map(async (row) => {
      const chef = await ctx.db.get("members", row.chefId);
      if (!chef || !isActiveChef(chef) || chef.chef.pausedAt !== undefined) return null;
      return (await liveToken(ctx, chef._id))?.checkedInAt === undefined ? null : chef;
    }),
  );
  const at = (does: "work" | "review") =>
    rows.filter((_, index) => chefs[index]?.chef.does === does);
  const reviewers = at("review");
  const workers = at("work");
  return {
    /** Whether a chef checks this issue before a person does. */
    hasReviewer: (issue: Pick<Doc<"issues">, "labelIds">) =>
      reviewers.some((station) => matchesLabels(issue, station)),
    /** Who merges it once it's approved: the rule of the chef it's assigned to. */
    merging: (issue: Pick<Doc<"issues">, "assigneeId">) =>
      mergeRuleOf(workers.find((station) => station.chefId === issue.assigneeId)),
  };
}

/** Revoke every live token of a chef (it has at most one). The next call with it gets a 401. */
export async function revokeChefTokens(ctx: MutationCtx, chefId: Id<"members">, now: number) {
  const tokens = await ctx.db
    .query("apiTokens")
    .withIndex("by_member", (q) => q.eq("memberId", chefId))
    .collect();
  for (const token of tokens) {
    if (token.revokedAt === undefined)
      await ctx.db.patch("apiTokens", token._id, { revokedAt: now });
  }
}

/** Refuses a chef's token: `what` finishes "Chefs can't …". */
export function peopleOnly(me: Doc<"members">, what: string) {
  if (isChef(me)) fail("CHEFS_CANT", `Chefs can't ${what}. Ask a person to do it in the app.`);
}

/**
 * A chef can't add the label its own station waits for: that label is how a person says "go", and a chef
 * that could add it would be giving itself work.
 */
export async function checkOwnLabels(
  ctx: QueryCtx,
  me: Doc<"members">,
  added: readonly Doc<"labels">[],
) {
  if (!isChef(me) || added.length === 0) return;
  const wanted = new Set((await chefStations(ctx, me._id)).flatMap((row) => row.allLabelIds));
  const label = added.find((row) => wanted.has(row._id));
  if (label)
    fail("CHEFS_CANT", `“${label.name}” is how a person marks work for you, so you can't add it.`);
}

/** A chef changes issues only in the spaces it works in. People can change any. */
export async function requireOwnSpace(
  ctx: QueryCtx,
  me: Doc<"members">,
  space: Pick<Doc<"spaces">, "_id" | "key">,
) {
  if (isChef(me) && !(await worksIn(ctx, me._id, space._id))) {
    fail(
      "NOT_YOUR_SPACE",
      `You don't work in ${space.key}, so you can read its issues but not change them.`,
    );
  }
}
