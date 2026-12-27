import { api } from "@pantry/backend/api";
import { askAgainIn } from "@pantry/backend/rules";
import { shouldTouch } from "@pantry/backend/tokens";
import { ConvexError } from "convex/values";
import type { Backend } from "./backend";

/** Where the loop that keeps a chef running asks whether to start its agent. */
export const WORK_PATH = "/api/chef/work";

const answer = (status: number, text: string) =>
  new Response(`${text}\n`, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });

/** A wait longer than this is written down each time, so the app can say when the chef looks next. */
const LONG_WAIT_MS = 3 * 60 * 1000;

/**
 * `POST /api/chef/work` with a chef's token: "work", or in how many seconds to ask again, so a shell loop can
 * sleep that long and starts the agent, which costs something, only when there's a reason. Not an API to build
 * on: MCP is that. It gives nothing away and changes nothing but the chef's signs of life. When the token can't
 * be used the answer is a sentence: the loop can't sleep on that, shows it, and waits a quarter of an hour.
 */
export function createWorkHandler(backend: Backend, now: () => number = Date.now) {
  return async (req: Request): Promise<Response> => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
    if (!token) return answer(401, "Send the chef's token as a Bearer token.");
    try {
      const { from, reason, activeAt, polledAt, looksAt } = await backend.query(api.mcp.chefWork, {
        token,
      });
      const at = now();
      if (reason !== null && from <= at) {
        // Before the answer: it's what keeps a broken agent from being started every minute.
        await backend.mutation(api.mcp.markPoll, { token, reason });
        return answer(200, "work");
      }
      const wait = askAgainIn({ activeAt, from }, at);
      if (looksAt === null || wait >= LONG_WAIT_MS || shouldTouch(polledAt ?? undefined, at))
        await backend.mutation(api.mcp.markPoll, { token, looksAt: at + wait });
      return answer(200, String(Math.ceil(wait / 1000)));
    } catch (err) {
      const { code, message } = (err instanceof ConvexError ? err.data : {}) as {
        code?: string;
        message?: string;
      };
      if (code === "INVALID_TOKEN" || code === "NOT_A_CHEF")
        return answer(code === "NOT_A_CHEF" ? 403 : 401, message ?? "That token can't be used.");
      console.error("Couldn't look for a chef's work:", err);
      return answer(500, "60");
    }
  };
}
