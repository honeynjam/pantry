import { getFunctionName, type FunctionArgs, type FunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { sha256Hex, unstamp } from "./lib/tokens";
import * as mcp from "./mcp";
import { issueRow, mcpIssue, owner, setUp, type Setup } from "./mcp.fixtures";

/**
 * Nobody asks about a token before a tool runs, so every tool's function has to refuse a bad one itself, before
 * it does anything else (spec §10b).
 */

const HERE = "https://pantry.example.com/api/mcp";
type Tool = FunctionReference<"query"> | FunctionReference<"mutation">;
const tool = <F extends Tool>(fn: F, args: Omit<FunctionArgs<F>, "token" | "resource">) =>
  [getFunctionName(fn).split(":")[1]!, fn, args] as const;

const KEY = "PAN-1";
const TOOLS = [
  tool(api.mcp.getIssue, { key: KEY }),
  tool(api.mcp.getSpaceContext, { space: "PAN" }),
  tool(api.mcp.listIssues, {}),
  tool(api.mcp.getWorkspace, {}),
  tool(api.mcp.searchIssues, { query: "one" }),
  tool(api.mcp.checkIn, {}),
  tool(api.mcp.createIssue, { space: "PAN", title: "x" }),
  tool(api.mcp.createSubIssue, { parent: KEY, title: "x" }),
  tool(api.mcp.addComment, { key: KEY, body: "x" }),
  tool(api.mcp.updateIssue, { key: KEY, priority: 1 }),
  tool(api.mcp.createSpace, { name: "x", key: "XX" }),
  tool(api.mcp.updateSpace, { space: "PAN", name: "x" }),
  tool(api.mcp.updateSpaceContext, { space: "PAN", body: "x" }),
  tool(api.mcp.createProject, { space: "PAN", name: "x" }),
  tool(api.mcp.updateProject, { space: "PAN", project: "Launch", name: "x" }),
  tool(api.mcp.archiveProject, { space: "PAN", project: "Launch" }),
  tool(api.mcp.unarchiveProject, { space: "PAN", project: "Launch" }),
  tool(api.mcp.createLabel, { name: "x" }),
  tool(api.mcp.deleteIssue, { key: KEY, confirm: KEY }),
  tool(api.mcp.updateStatus, { status: "Todo", name: "x" }),
  tool(api.mcp.reorderStatuses, { statuses: ["Todo"] }),
  tool(api.mcp.askDecision, { key: KEY, question: "x" }),
  tool(api.mcp.withdrawDecision, { id: "x" }),
  // From here on for chefs only, and so is checkIn.
  tool(api.mcp.markCheckIn, {}),
  tool(api.mcp.claimIssue, { key: KEY }),
  tool(api.mcp.updateRun, { key: KEY }),
  tool(api.mcp.handOver, { key: KEY, summary: "x" }),
  tool(api.mcp.releaseIssue, { key: KEY, reason: "x" }),
  tool(api.mcp.reviewIssue, { key: KEY, verdict: "approved", notes: "x" }),
];
/** The route's own questions, and those of the loop that starts a chef. */
const NOT_TOOLS = ["verifyToken", "touchToken", "chefWork", "markPoll"];

const isQuery = (name: string) => "isQuery" in (mcp as unknown as Record<string, object>)[name]!;

function run(s: Setup, name: string, fn: Tool, args: Record<string, unknown>): Promise<unknown> {
  return isQuery(name)
    ? s.t.query(fn as FunctionReference<"query">, args)
    : s.t.mutation(fn as FunctionReference<"mutation">, args);
}

/** The code a call was refused with, or null when it went through. */
const codeOf = (call: Promise<unknown>) =>
  call.then(
    () => null,
    (err: { data?: { code?: string } }) => err.data?.code ?? String(err),
  );

/** An app's token (Claude, ChatGPT…) with its connection. */
async function connect(s: Setup, name: string, change: { revokedAt?: number; expiresAt?: number }) {
  const token = `pan_${name}`;
  const tokenHash = await sha256Hex(token);
  await s.t.run(async (ctx) => {
    const who = { userId: owner.subject, workspaceId: s.workspaceId, memberId: s.memberId };
    const grantId = await ctx.db.insert("oauthGrants", {
      ...who,
      clientId: name,
      clientName: name,
      clientKind: "registered",
      redirectUri: "https://claude.ai/callback",
      resource: HERE,
      refreshHash: name,
      refreshExpiresAt: Date.now() + 60_000,
      ...(change.revokedAt ? { revokedAt: change.revokedAt } : {}),
    });
    await ctx.db.insert("apiTokens", {
      ...who,
      name,
      tokenPrefix: token.slice(0, 8),
      tokenHash,
      grantId,
      expiresAt: change.expiresAt ?? Date.now() + 60_000,
    });
  });
  return token;
}

/** Every row of the tables the tools write to. */
const everything = (s: Setup) =>
  s.t.run((ctx) =>
    Promise.all(
      (
        [
          ...(["issues", "comments", "activity", "decisions", "runs"] as const),
          ...(["spaces", "projects", "labels", "statuses", "docs", "apiTokens"] as const),
        ] as const
      ).map((table) => ctx.db.query(table).collect()),
    ),
  );

describe("the token of a tool call", () => {
  it("is checked by every tool there is", () => {
    const functions = Object.entries(mcp).flatMap(([name, fn]) =>
      typeof fn === "function" && "isPublic" in fn ? [name] : [],
    );
    expect([...TOOLS.map(([name]) => name), ...NOT_TOOLS].sort()).toEqual(functions.sort());
  });

  it("is refused by every tool when it's no good, and nothing is written", async () => {
    const s = await setUp();
    await mcpIssue(s, "One");
    const revoked = await s.as.action(api.tokens.create, { name: "Old" });
    await s.as.mutation(api.tokens.revoke, { tokenId: revoked.tokenId });
    const bad: Record<string, { token: string; resource: string }> = {
      unknown: { token: "pan_nobody", resource: HERE },
      revoked: { token: revoked.token, resource: HERE },
      expired: { token: await connect(s, "expired", { expiresAt: 1 }), resource: HERE },
      // The connection was revoked, but its token wasn't: a token never outlives it.
      disconnected: { token: await connect(s, "gone", { revokedAt: 1 }), resource: HERE },
      "for another address": {
        token: await connect(s, "elsewhere", {}),
        resource: "https://other.example.com/api/mcp",
      },
    };
    const before = await everything(s);
    for (const [why, caller] of Object.entries(bad))
      for (const [name, fn, args] of TOOLS)
        expect(await codeOf(run(s, name, fn, { ...args, ...caller })), `${name}, ${why}`).toBe(
          "INVALID_TOKEN",
        );
    expect(await everything(s)).toEqual(before);
  });

  it("works at the address it was made for, however that's written", async () => {
    const s = await setUp();
    await mcpIssue(s, "One");
    const token = await connect(s, "claude", {});
    for (const resource of [HERE, `${HERE}/`, "HTTPS://Pantry.example.com/api/mcp", undefined])
      expect(await codeOf(s.t.query(api.mcp.getWorkspace, { token, resource }))).toBeNull();
    for (const resource of ["https://pantry.example.com/api/other", "nonsense", ""])
      expect(await codeOf(s.t.query(api.mcp.getWorkspace, { token, resource }))).toBe(
        "INVALID_TOKEN",
      );
    // A personal API token isn't made for any address.
    const personal = { token: s.token, resource: "https://other.example.com/api/mcp" };
    expect(await codeOf(s.t.query(api.mcp.getWorkspace, personal))).toBeNull();
  });

  it("can't be a person's on a chef's tool", async () => {
    const s = await setUp();
    await mcpIssue(s, "One");
    const chefTools = TOOLS.slice(TOOLS.findIndex(([name]) => name === "markCheckIn"));
    for (const [name, fn, args] of [...chefTools, tool(api.mcp.checkIn, {})])
      expect(await codeOf(run(s, name, fn, { ...args, token: s.token })), name).toBe("NOT_A_CHEF");
  });
});

describe("what a tool returns besides its answer", () => {
  it("is when the token ends and was last used, on every read", async () => {
    const s = await setUp();
    await s.as.mutation(api.workspace.setChefs, { on: true });
    await mcpIssue(s, "One");
    const { chefId } = await s.as.mutation(api.chefs.create, {
      name: "Toast",
      job: "Dev chef",
      does: "work",
      avatar: { shape: "toast", color: "blue", expression: "dots" },
      spaceIds: [s.spaceId],
    });
    const chef = await s.as.action(api.chefs.createToken, { chefId });
    const expiresAt = Date.now() + 60_000;
    const claude = await connect(s, "claude", { expiresAt });
    for (const [name, fn, args] of TOOLS.filter(([name]) => isQuery(name))) {
      const token = name === "checkIn" ? chef.token : claude;
      // A web app from before sends no address, and doesn't know there's more.
      const plain = await run(s, name, fn, { ...args, token });
      const stamped = unstamp(await run(s, name, fn, { ...args, token, resource: HERE }));
      expect(stamped, name).toEqual({
        answer: plain,
        times: { expiresAt: name === "checkIn" ? null : expiresAt, lastUsedAt: null },
      });
    }
  });

  it("isn't on a write, which notes the use itself, at most once per 10 minutes", async () => {
    const s = await setUp();
    const { key } = await mcpIssue(s, "One");
    const row = () => s.t.run(async (ctx) => (await ctx.db.get("apiTokens", s.tokenId))!);
    const used = (at: number) =>
      s.t.run((ctx) => ctx.db.patch("apiTokens", s.tokenId, { lastUsedAt: at }));
    const comment = () =>
      s.t.mutation(api.mcp.addComment, { token: s.token, resource: HERE, key, body: "Hi" });

    await used(1);
    expect(await comment()).toMatchObject({ key });
    expect((await row()).lastUsedAt).toBeGreaterThan(1);
    const recent = Date.now() - 60_000;
    await used(recent);
    await comment();
    expect((await row()).lastUsedAt).toBe(recent);
    expect((await issueRow(s.t, key))!.updatedAt).toBeGreaterThan(recent);
  });
});
