import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { logActivity, type Actor } from "./activity";
import { withdrawDecisionsOf } from "./decisions";
import { fail, notFound } from "./errors";
import { isActiveChef, isChef, type Chef } from "./rules";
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
 * Takes everything a chef has off it (it's retired, or chefs were turned off). The issues stay where they
 * are, with nobody on them, and its open questions go.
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

/** Whether a chef works in the space. */
export async function worksIn(ctx: QueryCtx, chefId: Id<"members">, spaceId: Id<"spaces">) {
  const stations = await chefStations(ctx, chefId);
  return stations.some((station) => station.spaceId === spaceId);
}

/**
 * The stations of the chefs reviewing in a space right now (not paused, not retired). An issue none of
 * them takes (`matchesLabels`) goes straight to a person, so nothing waits for a review that never comes.
 */
export async function reviewStations(ctx: QueryCtx, spaceId: Id<"spaces">) {
  const space = await ctx.db.get("spaces", spaceId);
  if (!space || !(await chefsOn(ctx, space.workspaceId))) return [];
  const stations = await ctx.db
    .query("chefStations")
    .withIndex("by_space", (q) => q.eq("spaceId", spaceId))
    .collect();
  const chefs = await Promise.all(stations.map((row) => ctx.db.get("members", row.chefId)));
  return stations.filter((_, index) => {
    const chef = chefs[index];
    return (
      chef != null &&
      isActiveChef(chef) &&
      chef.chef.does === "review" &&
      chef.chef.pausedAt === undefined
    );
  });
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
