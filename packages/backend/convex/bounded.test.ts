import { beforeEach, describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { RECENT_DONE_MS } from "./issues";
import { isTerminal } from "./lib/rules";
import { sha256Hex } from "./lib/tokens";
import { setupTest } from "./test.setup";

/**
 * What people and agents do all day reads a handful of documents, however many issues a space has had. Every
 * column of PAN has more issues than one call may read here, so a call that goes through a whole column fails.
 * WEB is a space that's nearly finished: two issues open, everything else done long ago.
 */

const MAX_READ = 60;
const PER_COLUMN = 80;
const owner = { subject: "user-owner", name: "Kris", email: "kris@example.com" };
const token = "pan_bounded";

async function setUp() {
  const t = setupTest({ maxDocumentsRead: MAX_READ });
  const as = t.withIdentity(owner);
  const { workspaceId } = await as.mutation(api.setup.createWorkspace, { workspaceName: "Home" });
  await as.mutation(api.spaces.create, { name: "Website", key: "WEB" });
  const { statuses, me, spaces } = await as.query(api.workspace.current, {});
  const space = (key: string) => spaces.find((row) => row.key === key)!._id;
  const status = (name: string) => statuses.find((row) => row.name === name)!._id;
  const tokenHash = await sha256Hex(token);
  const longAgo = Date.now() - RECENT_DONE_MS - 60_000;
  /** The issue at the top of each of PAN's columns. */
  const top = await t.run(async (ctx) => {
    await ctx.db.insert("apiTokens", {
      userId: owner.subject,
      workspaceId,
      memberId: me._id,
      name: "Agent",
      tokenPrefix: "pan_boun",
      tokenHash,
    });
    const first: Record<string, Id<"issues">> = {};
    let number = 100;
    for (const key of ["PAN", "WEB"]) {
      for (const { _id: statusId, name, category: statusCategory } of statuses) {
        const count = key === "PAN" || isTerminal(statusCategory) ? PER_COLUMN : 0;
        for (let i = 0; i < (name === "Todo" && key === "WEB" ? 2 : count); i++) {
          number++;
          const id = await ctx.db.insert("issues", {
            workspaceId,
            spaceId: space(key),
            number,
            key: `${key}-${number}`,
            title: `${name} ${i}`,
            description: "",
            statusId,
            statusCategory,
            priority: 0,
            creatorId: me._id,
            labelIds: [],
            sortOrder: i,
            updatedAt: longAgo,
            ...(isTerminal(statusCategory) ? { completedAt: longAgo } : {}),
          });
          if (key === "PAN" && i === 0) first[name] = id;
        }
      }
      await ctx.db.patch("spaces", space(key), { nextIssueNumber: number + 1 });
    }
    return first;
  });
  return { t, as, space, status, top };
}

describe("reads don't grow with the number of issues", () => {
  let s: Awaited<ReturnType<typeof setUp>>;
  beforeEach(async () => {
    s = await setUp();
  });

  it("would fail a call that goes through the columns", async () => {
    const everything = { spaceId: s.space("PAN"), includeDone: true };
    await expect(s.as.query(api.issues.listBySpace, everything)).rejects.toThrow(/documents/i);
  });

  it("creates an issue at the top of a full column", async () => {
    await s.as.mutation(api.issues.create, { spaceId: s.space("PAN"), title: "New" });
  });

  it.each(["Todo", "In Review", "Done"])("moves issues to a full %s column", async (name) => {
    const [statusId, first] = [s.status(name), s.top.Backlog!];
    await s.as.mutation(api.issues.move, { issueId: first, statusId });
    const between = { afterId: first, beforeId: s.top[name]! };
    await s.as.mutation(api.issues.move, { issueId: s.top["In Progress"]!, statusId, ...between });
  });

  it("changes, creates and lists over MCP", async () => {
    const { key } = (await s.t.run((ctx) => ctx.db.get("issues", s.top.Todo!)))!;
    await s.t.mutation(api.mcp.updateIssue, { token, key, status: "Done", priority: 2 });
    await s.t.mutation(api.mcp.createIssue, { token, space: "PAN", title: "From an agent" });
    const some = { token, space: "PAN", limit: 5 };
    expect(await s.t.query(api.mcp.listIssues, some)).toHaveLength(5);
  });

  it("lists a space without going through what was done long ago", async () => {
    const rows = await s.as.query(api.issues.listBySpace, { spaceId: s.space("WEB") });
    expect(rows.map((row) => row.title)).toEqual(["Todo 0", "Todo 1"]);
  });
});
