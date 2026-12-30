import { stamp } from "@pantry/backend/tokens";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const HERE = "https://pantry.example.com/api/mcp";
const LIVE = "pan_live-token";
const CHEF = "pan_chef";
type Token = {
  isChef?: boolean;
  lastUsedAt?: number;
  expiresAt?: number;
  /** An app's token: the address it was made for. */
  resource?: string;
};

/** Convex as the route sees it: checks tokens like convex/mcp.ts does, and records every call. */
const { convex, afterwards } = vi.hoisted(() => ({
  convex: {
    tokens: new Map<string, Token>(),
    calls: [] as { fn: string; args: Record<string, unknown> }[],
    /** "+getIssue" when a call starts, "-getIssue" when it's answered. */
    order: [] as string[],
    written: [] as string[],
    /** "older": functions from before `resource`. "cached": repeats an answer, whatever the time is. */
    mode: "current" as "current" | "older" | "cached" | "down" | "crashing",
  },
  afterwards: [] as (() => Promise<void>)[],
}));

const refuse = (code: string, message: string) => {
  throw new ConvexError({ code, message });
};
const FOR_CHEFS = ["markCheckIn", "checkIn", "claimIssue"];
const FOR_PEOPLE = ["createSpace"];
const ANSWERS: Record<string, (args: Record<string, unknown>) => unknown> = {
  getIssue: ({ key }) =>
    key === "PAN-404" ? refuse("NOT_FOUND", "No issue PAN-404.") : { key, title: "Fix it" },
  checkIn: () => ({ next: "Nothing to do.", working: [], sentBack: [], ready: [], spaces: [] }),
  addComment: ({ key }) => ({ key, commentId: "c1" }),
  createSpace: ({ key }) => ({ key }),
  markCheckIn: () => null,
};

function answer(kind: "query" | "mutation", name: string, args: Record<string, unknown>): unknown {
  if (convex.mode === "down") throw new TypeError("fetch failed");
  const token = convex.tokens.get(args.token as string);
  const gone = convex.mode !== "cached" && (token?.expiresAt ?? Infinity) <= Date.now();
  if (name === "verifyToken")
    return token && !gone
      ? { isChef: false, lastUsedAt: null, expiresAt: null, resource: null, ...token }
      : null;
  if (name === "touchToken") return true;
  const failed = new Error(`[Request ID: abc] Server Error`);
  if (convex.mode === "crashing" || (convex.mode === "older" && "resource" in args)) throw failed;
  if (!token || gone || (token.resource && "resource" in args && token.resource !== args.resource))
    refuse("INVALID_TOKEN", "This API token isn't valid or was revoked.");
  if (!token!.isChef && FOR_CHEFS.includes(name)) refuse("NOT_A_CHEF", "Only chefs can do that.");
  if (token!.isChef && FOR_PEOPLE.includes(name)) refuse("CHEFS_CANT", "Chefs can't do that.");
  const result = ANSWERS[name]!(args);
  if (kind === "query") return stamp(result, token!, args.resource as string | undefined);
  convex.written.push(name);
  return result;
}

vi.mock("convex/browser", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    ConvexHttpClient: function ConvexHttpClient() {
      const ask = (kind: "query" | "mutation") => async (fn: never, args: never) => {
        const name = getFunctionName(fn).replace("mcp:", "");
        convex.calls.push({ fn: name, args });
        convex.order.push(`+${name}`);
        await new Promise((resolve) => setTimeout(resolve, 1));
        try {
          return answer(kind, name, args);
        } finally {
          convex.order.push(`-${name}`);
        }
      };
      return { query: ask("query"), mutation: ask("mutation") };
    },
  };
});
vi.mock("next/server", () => ({
  after: (work: () => Promise<void>) => afterwards.push(work),
}));

const asked = () => convex.calls.map((call) => call.fn);

/** Older clients get an event stream that starts before the tool is done, newer ones plain JSON. */
type Protocol = "2025-11-25" | "2026-07-28";
const PROTOCOLS: Protocol[] = ["2025-11-25", "2026-07-28"];

type Rpc = { method: string; params: Record<string, unknown> };
function rpc(body: Rpc, token?: string, protocol: Protocol = "2025-11-25") {
  const modern = protocol === "2026-07-28";
  const _meta = {
    "io.modelcontextprotocol/protocolVersion": protocol,
    "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
    "io.modelcontextprotocol/clientCapabilities": {},
  };
  const params = modern ? { ...body.params, _meta } : body.params;
  return post({ jsonrpc: "2.0", id: 1, ...body, params }, token, {
    "mcp-protocol-version": protocol,
    ...(modern ? { "mcp-method": body.method } : {}),
    ...(modern && body.params.name ? { "mcp-name": body.params.name as string } : {}),
  });
}

/** A request as a client sends it: a body comes with its length. */
function post(body: unknown, token?: string, headers: Record<string, string | null> = {}) {
  const text = JSON.stringify(body);
  const all = {
    "content-type": "application/json",
    "content-length": String(text.length),
    accept: "application/json, text/event-stream",
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...headers,
  };
  return new Request(HERE, {
    method: "POST",
    headers: Object.entries(all).filter((entry): entry is [string, string] => entry[1] !== null),
    body: text,
  });
}

const call = (name: string, args: Record<string, unknown> = {}): Rpc => ({
  method: "tools/call",
  params: { name, arguments: args },
});
const getIssue = call("get_issue", { key: "PAN-1" });
const addComment = call("add_comment", { key: "PAN-1", body: "Hi" });
const listTools: Rpc = { method: "tools/list", params: {} };

/** The JSON-RPC message in a JSON or single-event SSE response. */
async function message(res: Response) {
  const text = await res.text();
  const data = text.startsWith("{")
    ? text
    : text
        .split("\n")
        .find((line) => line.startsWith("data: {"))!
        .slice(6);
  return JSON.parse(data) as {
    result?: { content: { text: string }[]; isError?: boolean };
    error?: { message: string };
  };
}

const CHALLENGE =
  'Bearer error="invalid_token", error_description="No authorization provided", ' +
  'resource_metadata="https://pantry.example.com/.well-known/oauth-protected-resource/api/mcp"';

describe("POST /api/mcp", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://happy-cat-123.convex.cloud");
    convex.tokens.clear();
    convex.tokens.set(LIVE, { lastUsedAt: Date.now() });
    convex.tokens.set(CHEF, { lastUsedAt: Date.now(), isChef: true });
    for (const list of [convex.calls, convex.order, convex.written, afterwards]) list.length = 0;
    convex.mode = "current";
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe.each(PROTOCOLS)("a tool call (%s)", (protocol) => {
    it("asks Convex once, and runs as the token's owner", async () => {
      const res = await POST(rpc(getIssue, LIVE, protocol));
      expect(res.status).toBe(200);
      const { result } = await message(res);
      expect(JSON.parse(result!.content[0]!.text)).toEqual({
        key: "PAN-1",
        title: "Fix it",
        url: "https://pantry.example.com/issues/PAN-1",
      });
      expect(convex.calls).toEqual([
        { fn: "getIssue", args: { token: LIVE, key: "PAN-1", resource: HERE } },
      ]);
    });

    it("writes with one call too", async () => {
      const { result } = await message(await POST(rpc(addComment, LIVE, protocol)));
      expect(result!.isError).toBeUndefined();
      expect(asked()).toEqual(["addComment"]);
      expect(convex.written).toEqual(["addComment"]);
    });

    it("checks a chef in with two calls at the same time", async () => {
      const { result } = await message(await POST(rpc(call("check_in"), CHEF, protocol)));
      expect(result!.content[0]!.text).toContain("Nothing to do.");
      expect(convex.order).toEqual(["+markCheckIn", "+checkIn", "-markCheckIn", "-checkIn"]);
    });

    it.each([
      ["a read", getIssue],
      ["a write", addComment],
      ["check_in", call("check_in")],
      ["bad arguments", call("get_issue", { key: "nope" })],
      ["an unknown tool", call("make_coffee")],
    ])("answers 401 for a token that's no good: %s", async (_, body) => {
      convex.tokens.set("pan_elsewhere", { resource: "https://other.example.com/api/mcp" });
      convex.tokens.set("pan_expired", { resource: HERE, expiresAt: Date.now() - 1 });
      for (const token of [undefined, "pan_revoked", "pan_elsewhere", "pan_expired"]) {
        const res = await POST(rpc(body, token, protocol));
        expect(res.status, token).toBe(401);
        // OAuth clients (Claude, ChatGPT) find the authorization server from here.
        expect(res.headers.get("www-authenticate")).toBe(CHALLENGE);
        expect(await res.json()).toEqual({
          error: "invalid_token",
          error_description: "No authorization provided",
        });
      }
      expect(convex.written).toEqual([]);
      expect(afterwards).toEqual([]);
    });

    it("with bad arguments or an unknown name asks about the token, then says what's wrong", async () => {
      const bad = await message(await POST(rpc(call("get_issue", { key: "1" }), LIVE, protocol)));
      expect(bad.result).toMatchObject({ isError: true });
      expect(bad.result!.content[0]!.text).toContain("An issue key looks like PAN-42.");
      const unknown = await message(await POST(rpc(call("make_coffee"), LIVE, protocol)));
      expect(unknown.error!.message).toContain("make_coffee");
      expect(asked()).toEqual(["verifyToken", "verifyToken"]);
    });

    it("answers with an error, not a 401, when Convex can't be reached", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      convex.mode = "down";
      for (const body of [getIssue, addComment, call("check_in"), call("get_issue")]) {
        const res = await POST(rpc(body, LIVE, protocol));
        expect(res.status).toBe(200);
        expect((await message(res)).result!.isError).toBe(true);
      }
    });
  });

  it("answers 503, not a 401, when it has to ask about the token first and can't", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    convex.mode = "down";
    const unsized = { jsonrpc: "2.0", id: 1, ...getIssue };
    for (const req of [rpc(listTools, LIVE), post(unsized, LIVE, { "content-length": null })]) {
      const res = await POST(req);
      expect(res.status).toBe(503);
      expect(res.headers.has("www-authenticate")).toBe(false);
    }
    expect((await POST(rpc(listTools))).status).toBe(401);
  });

  it("shows why Convex refused something else, and doesn't take that for a bad token", async () => {
    const { result } = await message(await POST(rpc(call("get_issue", { key: "PAN-404" }), LIVE)));
    expect(result).toMatchObject({ isError: true, content: [{ text: "No issue PAN-404." }] });
    expect(asked()).toEqual(["getIssue"]);
  });

  it("looks at its own clock: Convex can repeat an answer after the token expired", async () => {
    convex.mode = "cached";
    convex.tokens.set("pan_oauth", { resource: HERE, expiresAt: Date.now() + 60_000 });
    expect((await POST(rpc(getIssue, "pan_oauth"))).status).toBe(200);
    convex.tokens.set("pan_oauth", { resource: HERE, expiresAt: Date.now() - 1 });
    const res = await POST(rpc(getIssue, "pan_oauth"));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe(CHALLENGE);
  });

  it("keeps the tools for chefs from people, and the other way round", async () => {
    const checkIn = await message(await POST(rpc(call("check_in"), LIVE)));
    expect(checkIn.result).toMatchObject({ isError: true });
    const space = call("create_space", { name: "New", key: "NEW" });
    expect((await message(await POST(rpc(space, CHEF)))).result).toMatchObject({ isError: true });
    expect(convex.written).toEqual([]);
    await POST(rpc(space, LIVE));
    expect(convex.written).toEqual(["createSpace"]);
  });

  describe("notes when a token was last used", () => {
    it("after a read, once the answer is out", async () => {
      convex.tokens.set(LIVE, { lastUsedAt: Date.now() - 11 * 60_000 });
      expect((await POST(rpc(getIssue, LIVE))).status).toBe(200);
      expect(asked()).toEqual(["getIssue"]);
      expect(afterwards).toHaveLength(1);
      await afterwards[0]!();
      expect(asked()).toEqual(["getIssue", "touchToken"]);
    });

    it("after a tool that refused for another reason", async () => {
      await POST(rpc(call("get_issue", { key: "PAN-404" }), LIVE));
      expect(afterwards).toHaveLength(1);
      await afterwards[0]!();
      expect(asked()).toEqual(["getIssue", "touchToken"]);
    });

    it("after tools/list too", async () => {
      convex.tokens.set(LIVE, {});
      expect((await POST(rpc(listTools, LIVE))).status).toBe(200);
      expect(asked()).toEqual(["verifyToken"]);
      expect(afterwards).toHaveLength(1);
    });

    it("not when it was noted less than 10 minutes ago, or by the write itself", async () => {
      await POST(rpc(getIssue, LIVE));
      convex.tokens.set(LIVE, {});
      convex.tokens.set(CHEF, { isChef: true });
      await POST(rpc(addComment, LIVE));
      await POST(rpc(call("check_in"), CHEF));
      expect(afterwards).toEqual([]);
    });
  });

  describe("asks about the token first", () => {
    const body = { jsonrpc: "2.0", id: 1, ...getIssue };
    it.each<[string, () => Request, string[]]>([
      ["tools/list", () => rpc(listTools, LIVE), []],
      ["a batch", () => post([body, { ...body, id: 2 }], LIVE), ["getIssue", "getIssue"]],
      ["a body of unknown size", () => post(body, LIVE, { "content-length": null }), ["getIssue"]],
      ["a big body", () => post(body, LIVE, { "content-length": "1000001" }), ["getIssue"]],
    ])("for %s", async (_, request, then) => {
      const res = await POST(request());
      expect(res.status).toBe(200);
      await res.text();
      expect(asked()).toEqual(["verifyToken", ...then]);
    });

    it("and never runs a tool when it's no good", async () => {
      const res = await POST(post([body], "pan_revoked"));
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toBe(CHALLENGE);
      expect(asked()).toEqual(["verifyToken"]);
    });
  });

  it("works with functions from before this version, which don't know the address", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    convex.mode = "older";
    const { result } = await message(await POST(rpc(addComment, LIVE)));
    expect(result!.isError).toBeUndefined();
    expect(asked()).toEqual(["addComment", "verifyToken", "addComment"]);
    expect(convex.written).toEqual(["addComment"]);
    // They don't check the address either, so the route still does.
    convex.tokens.set("pan_elsewhere", { resource: "https://other.example.com/api/mcp" });
    expect((await POST(rpc(addComment, "pan_elsewhere"))).status).toBe(401);
    expect(convex.written).toEqual(["addComment"]);
  });

  it("reports a function that fails as a server error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    convex.mode = "crashing";
    const { result } = await message(await POST(rpc(getIssue, LIVE)));
    expect(result).toMatchObject({ isError: true });
    expect(result!.content[0]!.text).toMatch(/because of a server error/);
  });

  it("offers the chef tools to a chef's token only", async () => {
    const names = async (token: string) => {
      const { result } = await message(await POST(rpc(listTools, token)));
      return (result as unknown as { tools: { name: string }[] }).tools.map((tool) => tool.name);
    };
    expect(await names(LIVE)).not.toContain("check_in");
    const chef = await names(CHEF);
    expect(chef).toContain("check_in");
    expect(chef).not.toContain("delete_issue");
  });

  it("answers 405 to GET, and 503 when built without a Convex URL", async () => {
    const headers = { authorization: `Bearer ${LIVE}`, accept: "text/event-stream" };
    expect((await GET(new Request(HERE, { headers }))).status).toBe(405);
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "");
    expect((await POST(rpc(getIssue, LIVE))).status).toBe(503);
  });
});
