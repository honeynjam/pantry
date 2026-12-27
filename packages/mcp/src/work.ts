import { api } from "@pantry/backend/api";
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

/**
 * `POST /api/chef/work` with a chef's token: "work" or "nothing", so a shell loop can ask every minute and
 * starts the agent, which costs something, only when there's a reason. Not an API to build on: MCP is that.
 * It gives nothing away and changes nothing but the chef's signs of life. Errors never start with "work".
 */
export function createWorkHandler(backend: Backend, now: () => number = Date.now) {
  return async (req: Request): Promise<Response> => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
    if (!token) return answer(401, "Send the chef's token as a Bearer token.");
    try {
      const { from, reason, polledAt } = await backend.query(api.mcp.chefWork, { token });
      const due = reason !== null && from <= now();
      // Before the answer: it's what keeps a broken agent from being started every minute.
      if (due) await backend.mutation(api.mcp.markPoll, { token, reason });
      else if (shouldTouch(polledAt ?? undefined, now()))
        await backend.mutation(api.mcp.markPoll, { token });
      return answer(200, due ? "work" : "nothing");
    } catch (err) {
      const { code, message } = (err instanceof ConvexError ? err.data : {}) as {
        code?: string;
        message?: string;
      };
      if (code === "INVALID_TOKEN" || code === "NOT_A_CHEF")
        return answer(code === "NOT_A_CHEF" ? 403 : 401, message ?? "That token can't be used.");
      console.error("Couldn't look for a chef's work:", err);
      return answer(500, "Something went wrong. Try again.");
    }
  };
}
