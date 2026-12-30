import type { AuthInfo } from "@modelcontextprotocol/server";
import { api } from "@pantry/backend/api";
import { shouldTouch } from "@pantry/backend/tokens";
import type { Backend, ToolBackend } from "./backend";

/** What the route hands to every tool in `authInfo.extra`. */
export type CallExtra = {
  /** This instance's web origin, for issue links in tool results. */
  appUrl: string;
  /** This call's own way to Convex, when nobody asked about the token first (call.ts). */
  backend?: ToolBackend;
};

/** What it holds once somebody did. */
export type PantryAuthExtra = CallExtra & {
  tokenId: string;
  memberId: string;
  workspaceId: string;
  userId: string;
  displayName: string;
  /** Whether it's a chef's token rather than a person's: it gets other tools and instructions. */
  isChef: boolean;
};

/** Runs work once the answer is on its way, so nobody waits for it: Next's `after`. */
export type AfterAnswer = (work: () => Promise<void>) => void;

/** Writes down that a token was used. It may fail: the next call tries again. */
export const noteUse = (backend: Backend, token: string) => async () => {
  try {
    await backend.mutation(api.mcp.touchToken, { token });
  } catch (err) {
    console.error("Couldn't record API token use:", err);
  }
};

/** Resource URIs compare case-insensitively in scheme and host (RFC 3986 §6.2.2.1). */
function sameResource(a: string, b: string): boolean {
  try {
    const x = new URL(a);
    const y = new URL(b);
    return (
      x.origin === y.origin && x.pathname.replace(/\/+$/, "") === y.pathname.replace(/\/+$/, "")
    );
  } catch {
    return false;
  }
}

export type VerifyToken = (req: Request, bearerToken?: string) => Promise<AuthInfo | undefined>;

/**
 * `verifyToken` for `withMcpAuth`: asks Convex who the bearer token acts as (`mcp.verifyToken`
 * hashes and checks it). Unknown or revoked → undefined, which `withMcpAuth({ required: true })`
 * turns into a 401. Only for requests that don't run a tool: a tool's function checks the token itself
 * (call.ts). `lastUsedAt` is written after the answer, by a separate mutation, only when it's over
 * 10 minutes old (the mutation checks again, so races are harmless).
 */
export function createVerifyToken(
  backend: Backend,
  {
    appUrl,
    afterAnswer,
    now = Date.now,
  }: { appUrl: (req: Request) => string; afterAnswer: AfterAnswer; now?: () => number },
): VerifyToken {
  return async (req, bearerToken) => {
    const token = bearerToken?.trim();
    if (!token) return undefined;
    const owner = await backend.query(api.mcp.verifyToken, { token });
    if (!owner) return undefined;
    const base = appUrl(req).replace(/\/+$/, "");
    // An OAuth access token (Claude, ChatGPT…) expires and is only good for this server's /api/mcp
    // (RFC 8707). Checked here as well as in Convex: a cached query result can outlive the expiry.
    if (owner.expiresAt != null && owner.expiresAt <= now()) return undefined;
    if (owner.resource != null && !sameResource(owner.resource, `${base}/api/mcp`)) {
      return undefined;
    }
    if (shouldTouch(owner.lastUsedAt ?? undefined, now())) afterAnswer(noteUse(backend, token));
    const extra: PantryAuthExtra = {
      tokenId: owner.tokenId,
      memberId: owner.memberId,
      workspaceId: owner.workspaceId,
      userId: owner.userId,
      displayName: owner.displayName,
      isChef: owner.isChef,
      appUrl: base,
    };
    return {
      token,
      clientId: owner.tokenId,
      scopes: [],
      ...(owner.expiresAt != null ? { expiresAt: Math.floor(owner.expiresAt / 1000) } : {}),
      extra,
    };
  };
}
