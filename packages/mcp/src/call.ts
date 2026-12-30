import type { AuthInfo } from "@modelcontextprotocol/server";
import { shouldTouch, unstamp } from "@pantry/backend/tokens";
import { ConvexError } from "convex/values";
import { noteUse, type AfterAnswer, type CallExtra, type VerifyToken } from "./auth";
import { errorCode, type Backend, type ToolBackend } from "./backend";
import { tools, type Audience, type ToolName } from "./tools";

/** Room for the longest call the tools accept: 100,000 characters of Markdown, escaped. */
const MAX_BYTES = 1_000_000;

/**
 * The name of the tool a request calls, if that's all it does. Only looks at a body that says it's small, because
 * nobody knows yet who sent it.
 */
async function calledTool(req: Request): Promise<string | null> {
  const size = req.headers.get("content-length");
  if (req.method !== "POST" || size === null || !(Number(size) <= MAX_BYTES)) return null;
  if (!req.headers.get("content-type")?.includes("application/json")) return null;
  const body = (await req
    .clone()
    .json()
    .catch(() => null)) as { id?: unknown; method?: unknown; params?: { name?: unknown } } | null;
  if (body?.method !== "tools/call" || body.id === undefined) return null;
  return typeof body.params?.name === "string" ? body.params.name : null;
}

/** What Convex said about the token while a tool ran. */
type Verdict = {
  /** false once a function refused the token, true once one took it, undefined while none got that far. */
  accepted?: boolean;
  /** A function failed instead of answering. Convex undoes what it wrote, so it can run again. */
  failed?: boolean;
  /** Null when it was never used, undefined when nothing said so. */
  lastUsedAt?: number | null;
  /** A write took the token, and those note the use themselves. */
  noted?: boolean;
};

/** The way to Convex for one tool call: names the address the agent called, and notes what comes back. */
function watch(backend: Backend, resource: string, verdict: Verdict, now: () => number) {
  async function heed<T>(ask: () => Promise<T>): Promise<T> {
    try {
      const answer = await ask();
      verdict.accepted ??= true;
      return answer;
    } catch (err) {
      const code = errorCode(err);
      if (code === "INVALID_TOKEN") verdict.accepted = false;
      // Every function looks at the token first, so one that refuses anything else took it.
      else if (code !== null) verdict.accepted ??= true;
      // What Convex says when a function throws, unlike when it's out of reach or too busy.
      else if (/\[Request ID: [^\]]+\] Server Error/.test(String(err))) verdict.failed = true;
      throw err;
    }
  }
  const watched: ToolBackend = {
    query: (fn, args) =>
      heed(async () => {
        const { answer, times } = unstamp(await backend.query(fn, { ...args, resource }));
        // Convex can repeat a cached answer for some seconds after the token expired.
        if (times.expiresAt !== null && times.expiresAt <= now())
          throw new ConvexError({ code: "INVALID_TOKEN", message: "This token has expired." });
        verdict.lastUsedAt = times.lastUsedAt;
        return answer;
      }),
    mutation: (fn, args) =>
      heed(async () => {
        const answer = await backend.mutation(fn, { ...args, resource });
        verdict.noted = true;
        return answer;
      }),
  };
  return watched;
}

/**
 * Answers a request that calls one tool without asking about the token first, so an agent waits for one trip to
 * Convex and not for two: the tool's own function checks the token, and what it said about it is known before
 * anything goes back. Null for every other request (`initialize`, `tools/list`, a batch…): those ask first.
 *
 * No `auth` means the token is no good, whatever is in `response`. The tool then did nothing.
 */
export function createToolCaller({
  backend,
  serve,
  verifyToken,
  appUrl,
  afterAnswer,
  now = Date.now,
}: {
  backend: Backend;
  /** Runs the MCP server with the tools for `audience`. */
  serve: (req: Request, auth: AuthInfo, audience: Audience) => Promise<Response>;
  verifyToken: VerifyToken;
  appUrl: (req: Request) => string;
  afterAnswer: AfterAnswer;
  now?: () => number;
}) {
  return async (req: Request): Promise<{ response: Response; auth?: AuthInfo } | null> => {
    const [type, token] = req.headers.get("authorization")?.split(" ") ?? [];
    if (type?.toLowerCase() !== "bearer" || !token) return null;
    const name = await calledTool(req);
    if (name === null) return null;

    // Who's calling isn't known yet, so what a tool is for says which server has it. Convex refuses the rest.
    const audience = tools[name as ToolName]?.only ?? "people";
    const run = async (auth: AuthInfo) => {
      const res = await serve(req, auth, audience);
      // To its end: for older clients the server starts answering 200 before the tool has finished.
      return new Response(res.body && (await res.text()), res);
    };

    const verdict: Verdict = {};
    const base = appUrl(req).replace(/\/+$/, "");
    const extra: CallExtra = {
      appUrl: base,
      backend: watch(backend, `${base}/api/mcp`, verdict, now),
    };
    const auth: AuthInfo = { token, clientId: "", scopes: [], extra };
    const response = await run(auth);

    if (verdict.accepted === undefined) {
      // No function got to the token: a bad argument, a tool that doesn't exist, or Convex couldn't answer.
      let owner: AuthInfo | undefined;
      try {
        owner = await verifyToken(req, token);
      } catch (err) {
        // Out of reach. Not a 401: an agent would throw away a good sign-in. Nothing in here came from Convex.
        console.error("Couldn't check an API token:", err);
        return { response, auth };
      }
      if (!owner) return { response };
      // For a moment while an update goes out, these can be functions that don't know `resource` yet.
      return { response: verdict.failed ? await run(owner) : response, auth: owner };
    }
    if (!verdict.accepted) return { response };
    const { noted, lastUsedAt } = verdict;
    // Unknown when the tool refused for another reason (no such issue): `touchToken` looks for itself.
    const due = lastUsedAt === undefined || shouldTouch(lastUsedAt ?? undefined, now());
    if (!noted && due) afterAnswer(noteUse(backend, token));
    return { response, auth };
  };
}
