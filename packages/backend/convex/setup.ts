import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action, env, internalQuery, mutation, query } from "./_generated/server";
import { getAuthUserId, requireAuthUserId } from "./lib/auth";
import { DEFAULT_STATUSES, SAMPLE_CONTEXT_DOC, SAMPLE_SPACE, slugify } from "./lib/defaults";
import {
  cleanIconUrl,
  customDomain,
  httpsUrl,
  iconCandidates,
  nameFromDomain,
  siteName,
} from "./lib/siteInfo";

const MAX_NAME_LENGTH = 80;

/**
 * What the app needs before anyone can sign in: whether first-run setup is still open, whether the
 * deployment is missing BETTER_AUTH_SECRET (the setup screen then shows the fix), and whether the
 * caller (if signed in) is a member. Public and unauthenticated on purpose (documented exception to
 * requireMember): it returns three booleans and nothing about anyone else.
 */
export const status = query({
  args: {},
  handler: async (ctx) => {
    const anyMember = await ctx.db.query("members").first();
    const userId = await getAuthUserId(ctx);
    const member = userId
      ? await ctx.db
          .query("members")
          .withIndex("by_user", (q) => q.eq("userId", userId))
          .first()
      : null;
    return {
      needsSetup: anyMember === null,
      needsSecret: !env.BETTER_AUTH_SECRET,
      signedIn: userId !== null,
      isMember: member !== null,
    };
  },
});

/**
 * First-run bootstrap: the first signed-in user becomes the owner of the instance's only workspace,
 * with the six default statuses and a sample space (no projects) plus its context doc.
 *
 * Exception to "every public function calls requireMember": no member exists yet, so this checks for
 * a signed-in Better Auth user instead and refuses once any member exists.
 */
export const createWorkspace = mutation({
  args: {
    workspaceName: v.optional(v.string()),
    displayName: v.optional(v.string()),
    /** The icon suggestWorkspace found, if the owner kept it. Only https URLs on public hosts are kept. */
    iconUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);

    const anyMember = await ctx.db.query("members").first();
    if (anyMember) {
      throw new ConvexError({
        code: "ALREADY_SET_UP",
        message: "This instance already has a workspace. Ask its owner for an invite.",
      });
    }

    const identity = await ctx.auth.getUserIdentity();
    const displayName =
      cleanName(args.displayName) ??
      cleanName(identity?.name) ??
      emailName(identity?.email) ??
      "Owner";
    const workspaceName = cleanName(args.workspaceName) ?? `${displayName}'s workspace`;
    const iconUrl = cleanIconUrl(args.iconUrl);

    const workspaceId = await ctx.db.insert("workspaces", {
      name: workspaceName,
      slug: slugify(workspaceName),
      createdBy: userId,
      ...(iconUrl ? { iconUrl } : {}),
    });

    const ownerId = await ctx.db.insert("members", {
      workspaceId,
      userId,
      displayName,
      ...(identity?.pictureUrl ? { avatarUrl: identity.pictureUrl } : {}),
      role: "owner",
    });

    for (const [order, status] of DEFAULT_STATUSES.entries()) {
      await ctx.db.insert("statuses", { workspaceId, ...status, order });
    }

    const spaceId = await ctx.db.insert("spaces", {
      workspaceId,
      name: SAMPLE_SPACE.name,
      key: SAMPLE_SPACE.key,
      nextIssueNumber: 1,
    });

    await ctx.db.insert("docs", {
      workspaceId,
      spaceId,
      kind: "space_context",
      title: `${SAMPLE_SPACE.name} context`,
      body: SAMPLE_CONTEXT_DOC,
      updatedBy: ownerId,
      updatedAt: Date.now(),
    });

    return { workspaceId, memberId: ownerId, spaceId };
  },
});

/** Whether setup is still open; suggestWorkspace refuses once it isn't. */
export const setupOpen = internalQuery({
  args: {},
  handler: async (ctx) => (await ctx.db.query("members").first()) === null,
});

const FETCH_TIMEOUT_MS = 4000;
const MAX_PAGE_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;

/**
 * GET an https URL on a public host, following at most three redirects by hand so every hop is
 * checked the same way (https only, no IP addresses or private names). Reads at most
 * MAX_PAGE_BYTES. Null on any failure: a suggestion is never worth an error.
 */
async function fetchPublic(
  url: string,
  accept: string,
): Promise<{ url: string; type: string; body: Uint8Array } | null> {
  let current = url;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: { accept, "user-agent": "Mozilla/5.0 (compatible; PantrySetup/1.0)" },
      });
      if (response.status >= 300 && response.status < 400) {
        const next = httpsUrl(response.headers.get("location") ?? "", current);
        await response.body?.cancel();
        if (!next) return null;
        current = next;
        continue;
      }
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        return null;
      }
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (size < MAX_PAGE_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        size += value.byteLength;
      }
      await reader.cancel().catch(() => {});
      const body = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        body.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return { url: current, type: response.headers.get("content-type") ?? "", body };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The first candidate that answers with an image, so setup never offers a broken icon. */
async function firstWorkingIcon(candidates: string[]): Promise<string | null> {
  for (const candidate of candidates.slice(0, 3)) {
    const found = await fetchPublic(candidate, "image/*");
    if (found && found.body.byteLength > 0 && /^image\//i.test(found.type)) return found.url;
  }
  return null;
}

/**
 * Setup's suggestion for the workspace (PAN-24): for a work address (you@acme.com, not gmail.com),
 * the name and icon of https://acme.com, falling back to a name made from the domain.
 *
 * Exception to "every public function calls requireMember": it runs on the setup screen, before
 * the owner has an account. It's kept small on purpose: it only answers while setup is open (no
 * member exists, the same window as createWorkspace), it reads nothing from the database but
 * that, and it only fetches the email's own domain (and its www. name) over https, with every
 * redirect re-checked, a 4 second timeout and a 512 KB cap. Nothing is stored; createWorkspace
 * takes the icon only if the owner keeps it.
 */
export const suggestWorkspace = action({
  args: { email: v.string() },
  handler: async (
    ctx,
    { email },
  ): Promise<{ domain: string; name: string; iconUrl: string | null } | null> => {
    if (email.length > 320) return null;
    const domain = customDomain(email);
    if (!domain) return null;
    if (!(await ctx.runQuery(internal.setup.setupOpen, {}))) return null;

    const hosts = domain.startsWith("www.") ? [domain] : [domain, `www.${domain}`];
    for (const host of hosts) {
      const page = await fetchPublic(`https://${host}/`, "text/html");
      if (!page || !/html/i.test(page.type)) continue;
      const html = new TextDecoder().decode(page.body);
      return {
        domain,
        name: siteName(html) ?? nameFromDomain(domain),
        iconUrl: await firstWorkingIcon(iconCandidates(html, page.url)),
      };
    }
    return { domain, name: nameFromDomain(domain), iconUrl: null };
  },
});

function cleanName(value: string | undefined | null): string | undefined {
  const trimmed = value?.trim().replace(/\s+/g, " ");
  if (!trimmed) return undefined;
  return trimmed.slice(0, MAX_NAME_LENGTH);
}

function emailName(email: string | undefined | null): string | undefined {
  return cleanName(email?.split("@")[0]);
}
