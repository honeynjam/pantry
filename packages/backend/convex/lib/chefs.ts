import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { fail, notFound } from "./errors";
import { isActiveChef, isChef, type Chef } from "./rules";

/**
 * Chefs (spec "Chefs"): agents as a kind of member. Lookups and the fixed list of things a chef's
 * token may not do. The list is the same for every chef; there are no per-chef permissions.
 */

export const MAX_CHEFS = 20;
export const MAX_LIMIT = 10;
export const MAX_BRIEF = 20_000;
export const MAX_ALWAYS_ASK = 500;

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

/** Whether a space has a chef reviewing right now: not paused, not retired. */
export async function hasReviewer(ctx: QueryCtx, spaceId: Id<"spaces">): Promise<boolean> {
  const stations = await ctx.db
    .query("chefStations")
    .withIndex("by_space", (q) => q.eq("spaceId", spaceId))
    .collect();
  const chefs = await Promise.all(stations.map((row) => ctx.db.get("members", row.chefId)));
  return chefs.some(
    (chef) =>
      chef !== null &&
      isActiveChef(chef) &&
      chef.chef.does === "review" &&
      chef.chef.pausedAt === undefined,
  );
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
