import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { ActionCtx, MutationCtx, QueryCtx } from "../_generated/server";
import { brand } from "./brand";
import { isOurResource } from "./oauth";
import { isChef, isPerson, isRetired, type Chef, type Person } from "./rules";
import { MAX_TOKEN_LENGTH, sha256Hex, shouldTouch } from "./tokens";

type AnyCtx = QueryCtx | MutationCtx | ActionCtx;

/**
 * The signed-in Better Auth user id, or null. The one place that knows how a
 * Convex identity maps to a Better Auth user (the JWT subject is the user id),
 * so tests can use `t.withIdentity({ subject })` without the auth component.
 */
export async function getAuthUserId(ctx: AnyCtx): Promise<string | null> {
  const identity = await ctx.auth.getUserIdentity();
  return identity?.subject ?? null;
}

/** The signed-in Better Auth user id; throws when signed out. */
export async function requireAuthUserId(ctx: AnyCtx): Promise<string> {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    throw new ConvexError({ code: "UNAUTHENTICATED", message: "Sign in first." });
  }
  return userId;
}

/** The signed-in user's email (a claim in the Better Auth JWT), lower-cased; null when absent. */
export async function getAuthEmail(ctx: AnyCtx): Promise<string | null> {
  const identity = await ctx.auth.getUserIdentity();
  return identity?.email ? identity.email.trim().toLowerCase() : null;
}

/**
 * The caller's `members` row. Every public app function calls this first.
 * Throws when signed out or when the user isn't a member of this instance's workspace.
 */
export async function requireMember(ctx: QueryCtx | MutationCtx): Promise<Person> {
  const userId = await requireAuthUserId(ctx);
  const member = await ctx.db
    .query("members")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .first();
  // Chefs have no sign-in account, so this only ever finds people.
  if (!member || !isPerson(member)) {
    throw new ConvexError({
      code: "NOT_A_MEMBER",
      message: "You're not a member of this workspace.",
    });
  }
  return member;
}

/** The caller's `members` row, only if they own the workspace (invites are owner-only). */
export async function requireOwner(ctx: QueryCtx | MutationCtx): Promise<Person> {
  const me = await requireMember(ctx);
  if (me.role !== "owner") {
    throw new ConvexError({ code: "OWNER_ONLY", message: "Only the workspace owner can do that." });
  }
  return me;
}

export type TokenOwner = {
  apiToken: Doc<"apiTokens">;
  member: Doc<"members">;
  /** The connection behind an app's token (Claude, ChatGPT…). Personal API tokens have none. */
  grant: Doc<"oauthGrants"> | null;
};

/**
 * The API token behind an MCP call and the member it acts as. Every public MCP function calls this
 * first (spec §10b): the plain token is hashed and looked up; a revoked or unknown token, or one
 * whose member is gone, is rejected. Everything the caller touches is then resolved inside
 * `member.workspaceId`. The route asks nothing before a tool runs, so for a tool this is the only
 * check: pass on `resource`, the address the agent called.
 */
export async function requireToken(
  ctx: QueryCtx | MutationCtx,
  token: string,
  resource?: string,
): Promise<TokenOwner> {
  const owner = await findToken(ctx, token, resource);
  if (!owner) {
    throw new ConvexError({
      code: "INVALID_TOKEN",
      message: "This API token isn't valid or was revoked.",
    });
  }
  return owner;
}

/** `requireToken` for a tool that writes. It notes the use along the way, so no agent waits for that. */
export async function requireTokenToWrite(
  ctx: MutationCtx,
  token: string,
  resource?: string,
): Promise<TokenOwner> {
  const owner = await requireToken(ctx, token, resource);
  await noteTokenUse(ctx, owner.apiToken);
  return owner;
}

/** Records use of a token, at most once per 10 minutes (spec §10b). Returns whether it wrote. */
export async function noteTokenUse(ctx: MutationCtx, apiToken: Doc<"apiTokens">): Promise<boolean> {
  const now = Date.now();
  if (!shouldTouch(apiToken.lastUsedAt, now)) return false;
  await ctx.db.patch("apiTokens", apiToken._id, { lastUsedAt: now });
  return true;
}

/** `requireToken` without the throw: null for anything that isn't a live token. */
export async function findToken(
  ctx: QueryCtx | MutationCtx,
  token: string,
  resource?: string,
): Promise<TokenOwner | null> {
  const trimmed = token.trim();
  if (!trimmed.startsWith(brand.tokenPrefix) || trimmed.length > MAX_TOKEN_LENGTH) return null;
  const tokenHash = await sha256Hex(trimmed);
  const apiToken = await ctx.db
    .query("apiTokens")
    .withIndex("by_token_hash", (q) => q.eq("tokenHash", tokenHash))
    .first();
  if (!apiToken || apiToken.revokedAt !== undefined) return null;
  // OAuth access tokens expire (convex/oauth.ts); personal API tokens have no expiresAt. The MCP
  // route also checks `expiresAt` itself, since a cached query result can be stale.
  if (apiToken.expiresAt !== undefined && apiToken.expiresAt <= Date.now()) return null;
  // They also end with their connection, and are only good at the address they were made for (RFC 8707).
  const grant = apiToken.grantId ? await ctx.db.get("oauthGrants", apiToken.grantId) : null;
  if (apiToken.grantId && (!grant || grant.revokedAt !== undefined)) return null;
  if (grant && resource !== undefined && !isOurResource(resource, grant.resource)) return null;
  const member = await ctx.db.get("members", apiToken.memberId);
  if (!member || member.workspaceId !== apiToken.workspaceId) return null;
  if (isChef(member)) {
    // A chef works while the workspace uses chefs, it isn't retired and its owner is still here.
    const workspace = await ctx.db.get("workspaces", member.workspaceId);
    if (workspace?.chefs !== true || isRetired(member)) return null;
    if (!(await ctx.db.get("members", member.chef.ownerId))) return null;
  } else if (member.userId !== apiToken.userId) return null;
  return { apiToken, member, grant };
}

/** The chef behind an MCP call; a person's token gets an error that says how to get a chef's. */
export async function requireChefToken(
  ctx: QueryCtx | MutationCtx,
  token: string,
  resource?: string,
) {
  return onlyChef(await requireToken(ctx, token, resource));
}

/** `requireChefToken` for a tool that writes: see `requireTokenToWrite`. */
export async function requireChefToWrite(ctx: MutationCtx, token: string, resource?: string) {
  return onlyChef(await requireTokenToWrite(ctx, token, resource)).chef;
}

function onlyChef({ member, apiToken }: TokenOwner): { chef: Chef; apiToken: Doc<"apiTokens"> } {
  if (isChef(member)) return { chef: member, apiToken };
  throw new ConvexError({
    code: "NOT_A_CHEF",
    message:
      "This token belongs to a person, and only chefs can do that. Create a chef in the app (Settings → Chefs) and connect with its token.",
  });
}
