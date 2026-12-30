import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  askAgainIn,
  chefHealth,
  FAILING_MS,
  LIVE_RUN_MS,
  STALE_RUN_MS,
  THREAD_CHECK_MS,
  WAKE_RETRY_MS,
} from "./lib/rules";
import {
  activityOf,
  issueRow,
  mcpIssue,
  messageOf,
  OTHER_TOKEN,
  outsider,
  setUp as setUpWorkspace,
  type Setup,
} from "./mcp.fixtures";

/** Chefs, claims, runs, decisions, agent review and "Needs you" (spec "Chefs"). */

const avatar = { shape: "toast", color: "blue", expression: "dots" } as const;
const partner = { subject: "user-partner" };

/** The MCP fixtures, with chefs turned on (they're off in a new workspace). */
async function setUp() {
  const s = await setUpWorkspace();
  await s.as.mutation(api.workspace.setChefs, { on: true });
  return s;
}

async function hire(
  s: Setup,
  name: string,
  does: "work" | "review" = "work",
  // `idle`: created and connected, but its agent has never run.
  options: { spaceIds?: Id<"spaces">[]; labelIds?: Id<"labels">[]; idle?: boolean } = {},
) {
  const { chefId } = await s.as.mutation(api.chefs.create, {
    name,
    job: does === "work" ? "Dev chef" : "Reviewer",
    does,
    avatar,
    spaceIds: options.spaceIds ?? [s.spaceId],
    ...(options.labelIds ? { labelIds: options.labelIds } : {}),
  });
  const { token } = await s.as.action(api.chefs.createToken, { chefId });
  if (!options.idle) await s.t.mutation(api.mcp.markCheckIn, { token });
  return { chefId, token };
}

/** Backdates every live run, as if its session stopped saying anything. */
const quietFor = (s: Setup, ms: number) =>
  s.t.run(async (ctx) => {
    for (const run of await ctx.db.query("runs").collect())
      await ctx.db.patch("runs", run._id, { updatedAt: Date.now() - ms });
  });

const claim = (s: Setup, token: string, key: string) =>
  s.t.mutation(api.mcp.claimIssue, { token, key });
const handOver = (s: Setup, token: string, key: string, summary = "Done. Try it.") =>
  s.t.mutation(api.mcp.handOver, { token, key, summary });
const checkIn = (s: Setup, token: string) => s.t.query(api.mcp.checkIn, { token });
/** Needs you as the page puts it together. The sidebar's number has to agree with it, always. */
const inboxOf = async (as: Pick<Setup["as"], "query">) => {
  const waiting = await as.query(api.inbox.waiting, {});
  expect(await as.query(api.inbox.count, {})).toBe(
    waiting.decisions.length + waiting.reviews.length,
  );
  return { ...waiting, ...(await as.query(api.inbox.chefs, {})) };
};
const inbox = (s: Setup) => inboxOf(s.as);
const statusNamed = async (s: Setup, name: string) =>
  (await s.as.query(api.workspace.current, {})).statuses.find((row) => row.name === name)!._id;

describe("chefs are members with their own name", () => {
  it("acts, comments and shows in the history as the chef, not its owner", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    const { key } = await mcpIssue(s, "Fix it");
    await claim(s, toast.token, key);
    await s.t.mutation(api.mcp.addComment, { token: toast.token, key, body: "On it." });
    const issue = (await issueRow(s.t, key))!;
    expect(issue.assigneeId).toBe(toast.chefId);
    const rows = await activityOf(s.t, issue._id);
    expect(rows.filter((row) => row.actorId === toast.chefId).map((row) => row.type)).toEqual([
      "status_changed",
      "claimed",
      "commented",
    ]);
    const seen = await s.t.query(api.mcp.getIssue, { token: s.token, key });
    expect(seen).toMatchObject({
      assignee: "Toast",
      status: "In Progress",
      chef: { name: "Toast", doing: "work", state: "running" },
      comments: [{ author: "Toast" }],
      runs: [{ chef: "Toast", state: "running" }],
    });
  });

  it("can't sign in to the app, and isn't listed among people", async () => {
    const s = await setUp();
    await hire(s, "Toast");
    const workspace = await s.t.query(api.mcp.getWorkspace, { token: s.token });
    expect(workspace.members.map((member) => member.name)).toEqual(["Kris", "Partner"]);
    expect(workspace.chefs).toEqual([
      expect.objectContaining({ name: "Toast", owner: "Kris", paused: false, spaces: ["PAN"] }),
    ]);
    // A workspace without chefs doesn't mention them.
    const other = await s.t.query(api.mcp.getWorkspace, { token: OTHER_TOKEN });
    expect(other).not.toHaveProperty("chefs");
  });

  it("needs a name nobody else here has", async () => {
    const s = await setUp();
    await hire(s, "Toast");
    for (const name of ["toast", "Partner", "me", "None"])
      expect(await messageOf(hire(s, name))).toMatch(/already someone called|another name/);
  });

  it("is managed by its owner and the workspace owner only", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    const asPartner = s.t.withIdentity(partner);
    expect(
      await messageOf(asPartner.mutation(api.chefs.update, { chefId: toast.chefId, limit: 5 })),
    ).toMatch(/Only Toast's owner/);
    expect(
      await messageOf(asPartner.action(api.chefs.createToken, { chefId: toast.chefId })),
    ).toMatch(/Only Toast's owner/);
    // The partner's own chef: the workspace owner can still pause it.
    const { chefId } = await asPartner.mutation(api.chefs.create, {
      name: "Jam",
      job: "Dev chef",
      does: "work",
      avatar,
      spaceIds: [],
    });
    await s.as.mutation(api.chefs.update, { chefId, paused: true });
    expect((await s.as.query(api.chefs.get, { chefId }))!.chef.chef!.pausedAt).toBeDefined();
  });

  it("is invisible to another workspace", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    const asOutsider = s.t.withIdentity(outsider);
    expect(await asOutsider.query(api.chefs.get, { chefId: toast.chefId })).toBeNull();
    expect(await asOutsider.query(api.chefs.list, {})).toEqual([]);
    expect(
      await messageOf(asOutsider.mutation(api.chefs.update, { chefId: toast.chefId, limit: 2 })),
    ).toBe("Chef not found.");
    expect(await messageOf(claim(s, toast.token, "OTH-1"))).toBe(
      "No issue OTH-1 in this workspace.",
    );
  });
});

describe("a chef's token", () => {
  it("is one at a time, kept out of the owner's own tokens, and stops with the chef", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    expect((await s.as.query(api.tokens.list, {})).map((row) => row.name)).toEqual(["Claude Code"]);
    const { token: next } = await s.as.action(api.chefs.createToken, { chefId: toast.chefId });
    expect(await s.t.query(api.mcp.verifyToken, { token: toast.token })).toBeNull();
    expect(await s.t.query(api.mcp.verifyToken, { token: next })).toMatchObject({
      displayName: "Toast",
    });
    await s.as.mutation(api.chefs.retire, { chefId: toast.chefId });
    expect(await s.t.query(api.mcp.verifyToken, { token: next })).toBeNull();
  });

  it("can't do what's kept for people", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    const { key } = await mcpIssue(s, "Keep me");
    const calls = [
      s.t.mutation(api.mcp.deleteIssue, { token, key, confirm: key }),
      s.t.mutation(api.mcp.createSpace, { token, name: "X", key: "XX" }),
      s.t.mutation(api.mcp.updateSpace, { token, space: "PAN", name: "X" }),
      s.t.mutation(api.mcp.updateSpaceContext, { token, space: "PAN", body: "x" }),
      s.t.mutation(api.mcp.archiveProject, { token, space: "PAN", project: "Launch" }),
      s.t.mutation(api.mcp.unarchiveProject, { token, space: "PAN", project: "Launch" }),
      s.t.mutation(api.mcp.updateStatus, { token, status: "Todo", name: "x" }),
      s.t.mutation(api.mcp.reorderStatuses, { token, statuses: [] }),
    ];
    for (const call of calls) expect(await messageOf(call)).toMatch(/^Chefs can't /);
    expect(await issueRow(s.t, key)).not.toBeNull();
  });

  it("only changes issues in the spaces it works in, but reads all of them", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    const web = await s.t.mutation(api.mcp.createIssue, {
      token: s.token,
      space: "WEB",
      title: "W",
    });
    expect((await s.t.query(api.mcp.getIssue, { token, key: web.key })).title).toBe("W");
    const calls = [
      s.t.mutation(api.mcp.addComment, { token, key: web.key, body: "x" }),
      s.t.mutation(api.mcp.updateIssue, { token, key: web.key, priority: 1 }),
      s.t.mutation(api.mcp.createIssue, { token, space: "WEB", title: "x" }),
      s.t.mutation(api.mcp.createSubIssue, { token, parent: web.key, title: "x" }),
      s.t.mutation(api.mcp.askDecision, { token, key: web.key, question: "x" }),
      claim(s, token, web.key),
    ];
    for (const call of calls) expect(await messageOf(call)).toMatch(/don't work in WEB/);
  });

  it("can't go around claiming with update_issue", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    await hire(s, "Egg", "review");
    const { key } = await mcpIssue(s, "Sneaky");
    const update = (change: object) =>
      messageOf(s.t.mutation(api.mcp.updateIssue, { token, key, ...change }));
    expect(await update({ assignee: "me" })).toMatch(/claim_issue/);
    await hire(s, "Jam");
    expect(await update({ assignee: "Jam" })).toMatch(/Only a person can assign/);
    for (const status of ["In Progress", "In Review", "Done"])
      expect(await update({ status })).toMatch(/Chefs don't move issues/);
    await s.t.mutation(api.mcp.updateIssue, { token, key, status: "Backlog", priority: 2 });
    expect(await issueRow(s.t, key)).toMatchObject({ statusCategory: "backlog", priority: 2 });
  });

  it("can't mark work ready for itself", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast", "work", { labelIds: [s.bugId] });
    const { key } = await mcpIssue(s, "Not yet");
    const calls = [
      s.t.mutation(api.mcp.updateIssue, { token, key, addLabels: ["Bug"] }),
      s.t.mutation(api.mcp.createIssue, { token, space: "PAN", title: "x", labels: ["bug"] }),
    ];
    for (const call of calls) expect(await messageOf(call)).toMatch(/how a person marks work/);
    await s.t.mutation(api.mcp.updateIssue, { token, key, addLabels: ["Feature"] });
  });

  it("gives a person's token a clear way in", async () => {
    const s = await setUp();
    expect(await messageOf(checkIn(s, s.token))).toMatch(/belongs to a person.*Create a chef/);
  });
});

describe("claiming", () => {
  it("takes only what's in the station", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast", "work", { labelIds: [s.bugId] });
    const plain = await mcpIssue(s, "No label");
    const bug = await mcpIssue(s, "A bug", { labels: ["Bug"] });
    const later = await mcpIssue(s, "Later", { labels: ["Bug"], status: "Backlog" });
    expect(await messageOf(claim(s, toast.token, plain.key))).toMatch(/isn't in your station/);
    expect(await messageOf(claim(s, toast.token, later.key))).toMatch(/isn't in your station/);
    expect((await checkIn(s, toast.token)).ready.map((row) => row.key)).toEqual([bug.key]);
    await claim(s, toast.token, bug.key);
  });

  it.each(["work", "review"] as const)("returns all a chef needs to start (%s)", async (does) => {
    const s = await setUp();
    const { token } = await hire(s, "Toast", does);
    const issue = { description: "Steps…", ...(does === "review" ? { status: "In Review" } : {}) };
    const { key } = await mcpIssue(s, "Fix login", issue);
    await s.t.mutation(api.mcp.createSubIssue, { token: s.token, parent: key, title: "Test it" });
    const issueId = (await issueRow(s.t, key))!._id;
    const words = { issueId, authorId: s.memberId, via: "app" as const };
    await s.t.run(async (ctx) => {
      for (let i = 0; i < 60; i++) await ctx.db.insert("comments", { ...words, body: `c${i}` });
    });

    const claimed = await claim(s, token, key);
    expect(claimed.issue).toEqual(await s.t.query(api.mcp.getIssue, { token, key }));
    expect(claimed.spaceContext).toEqual(
      await s.t.query(api.mcp.getSpaceContext, { token, space: "PAN" }),
    );
    expect(claimed.issue).toMatchObject({ description: "Steps…", subIssues: [{}], runs: [{}] });
    // A long thread is cut to its last 50 comments, as in get_issue.
    expect(claimed.issue.comments.map((comment) => comment.body)).toEqual(
      Array.from({ length: 50 }, (_, i) => `c${i + 10}`),
    );
    expect(claimed.spaceContext.context).toMatch(/pnpm test/);
  });

  it("needs all of one set of labels and any of the other", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast", "work", { labelIds: [s.bugId] });
    const webId = await s.as.mutation(api.labels.create, { name: "web", color: "blue" });
    const backendId = await s.as.mutation(api.labels.create, { name: "backend", color: "blue" });
    await s.as.mutation(api.chefs.setStation, {
      chefId: toast.chefId,
      spaceId: s.spaceId,
      anyLabelIds: [webId, backendId],
    });
    await mcpIssue(s, "Only bug", { labels: ["Bug"] });
    await mcpIssue(s, "Only web", { labels: ["web"] });
    const both = await mcpIssue(s, "Both", { labels: ["Bug", "backend"] });
    expect((await checkIn(s, toast.token)).ready.map((row) => row.key)).toEqual([both.key]);
  });

  it("never lets two chefs have the same issue", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    const jam = await hire(s, "Jam");
    const { key } = await mcpIssue(s, "One of these");
    await claim(s, toast.token, key);
    expect(await messageOf(claim(s, jam.token, key))).toBe(`Toast already has ${key}.`);
    expect(await messageOf(claim(s, toast.token, key))).toBe(`You already have ${key}.`);
    expect(await messageOf(handOver(s, jam.token, key))).toMatch(/You don't have/);
  });

  it("holds a chef to its limit, and doesn't count work in review", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    const a = await mcpIssue(s, "A");
    const b = await mcpIssue(s, "B");
    await claim(s, token, a.key);
    expect(await messageOf(claim(s, token, b.key))).toMatch(/at your limit of 1/);
    await handOver(s, token, a.key);
    await claim(s, token, b.key);
    expect((await checkIn(s, token)).you).toMatchObject({ limit: 1, free: 0 });
  });

  it("leaves people's issues alone, but takes one a person hands it whatever the labels", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast", "work", { labelIds: [s.bugId] });
    const theirs = await mcpIssue(s, "Partner's", { labels: ["Bug"], assignee: "Partner" });
    expect(await messageOf(claim(s, toast.token, theirs.key))).toMatch(/assigned to Partner/);
    const low = await mcpIssue(s, "Urgent bug", { labels: ["Bug"], priority: 1 });
    const handed = await mcpIssue(s, "For Toast", { assignee: "Toast" });
    expect((await checkIn(s, toast.token)).ready.map((row) => row.key)).toEqual([
      handed.key,
      low.key,
    ]);
    await claim(s, toast.token, handed.key);
  });

  it("can't be assigned where it doesn't work, or once it's retired", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    expect(
      await messageOf(
        s.t.mutation(api.mcp.createIssue, {
          token: s.token,
          space: "WEB",
          title: "x",
          assignee: "Toast",
        }),
      ),
    ).toMatch(/Toast doesn't work in Website/);
    await s.as.mutation(api.chefs.retire, { chefId: toast.chefId });
    expect(await messageOf(mcpIssue(s, "x", { assignee: "Toast" }))).toMatch(/No member called/);
  });

  it("isn't given to a chef that only reviews", async () => {
    const s = await setUp();
    const egg = await hire(s, "Egg", "review");
    const { key } = await mcpIssue(s, "x");
    const issueId = (await issueRow(s.t, key))!._id;
    expect(
      await messageOf(s.as.mutation(api.issues.update, { issueId, assigneeId: egg.chefId })),
    ).toMatch(/only reviews/);
  });

  it("stops at a pause, but finishes what it has", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    const a = await mcpIssue(s, "A");
    const b = await mcpIssue(s, "B");
    await claim(s, toast.token, a.key);
    await s.as.mutation(api.chefs.update, { chefId: toast.chefId, paused: true, limit: 5 });
    expect(await messageOf(claim(s, toast.token, b.key))).toMatch(/paused/);
    await handOver(s, toast.token, a.key);
    expect((await checkIn(s, toast.token)).next).toMatch(/paused, so take nothing new/);
  });
});

describe("runs", () => {
  it("keeps thread, branch and preview for the next cycle, and refuses unsafe links", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    const { key } = await mcpIssue(s, "Work");
    await claim(s, token, key);
    await s.t.mutation(api.mcp.updateRun, {
      token,
      key,
      thread: "t-1",
      branch: "pan-1",
      previewUrl: "https://preview.example.com/",
      note: "Halfway",
    });
    expect((await checkIn(s, token)).working).toMatchObject([
      { key, thread: "t-1", branch: "pan-1", note: "Halfway", state: "running", stalled: false },
    ]);
    expect(
      await messageOf(
        s.t.mutation(api.mcp.updateRun, { token, key, previewUrl: "javascript:alert(1)" }),
      ),
    ).toMatch(/http/);
  });

  it("moves to In Review on hand over, with the summary kept", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    const { key } = await mcpIssue(s, "Work");
    await claim(s, token, key);
    await handOver(s, token, key, "Changed the button.");
    expect(await issueRow(s.t, key)).toMatchObject({ statusCategory: "review" });
    expect((await issueRow(s.t, key))!.run).toBeUndefined();
    const { runs } = await s.t.query(api.mcp.getIssue, { token: s.token, key });
    expect(runs).toMatchObject([{ state: "finished", summary: "Changed the button." }]);
  });

  it("goes back where it was when released, and isn't offered again until a person says so", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    const jam = await hire(s, "Jam");
    const { key } = await mcpIssue(s, "Hard one");
    await claim(s, toast.token, key);
    await s.t.mutation(api.mcp.releaseIssue, { token: toast.token, key, reason: "No access." });
    const row = (await issueRow(s.t, key))!;
    expect(row).toMatchObject({ statusCategory: "unstarted", run: { state: "givenBack" } });
    expect(row.assigneeId).toBeUndefined();
    expect((await checkIn(s, jam.token)).ready).toEqual([]);
    expect((await inbox(s)).runs).toMatchObject([{ state: "givenBack", reason: "No access." }]);
    await s.as.mutation(api.inbox.letChefsRetry, { issueId: row._id });
    expect((await checkIn(s, jam.token)).ready.map((issue) => issue.key)).toEqual([key]);
    expect((await inbox(s)).runs).toEqual([]);
  });

  it("ends when a person moves, reassigns, takes back or deletes the issue", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    const steps: ((issueId: Id<"issues">) => Promise<unknown>)[] = [
      async (issueId) =>
        s.as.mutation(api.issues.move, { issueId, statusId: await statusNamed(s, "Done") }),
      async (issueId) =>
        s.as.mutation(api.issues.move, { issueId, statusId: await statusNamed(s, "Backlog") }),
      (issueId) => s.as.mutation(api.issues.update, { issueId, assigneeId: s.partnerId }),
      (issueId) => s.as.mutation(api.inbox.takeFromChef, { issueId }),
    ];
    for (const step of steps) {
      const { key } = await mcpIssue(s, "Mine now");
      await claim(s, token, key);
      await step((await issueRow(s.t, key))!._id);
      expect((await issueRow(s.t, key))!.run).toBeUndefined();
      expect(await messageOf(handOver(s, token, key))).toMatch(/You don't have/);
      expect((await checkIn(s, token)).working).toEqual([]);
      // Out of the way of the next step.
      await s.as.mutation(api.issues.move, {
        issueId: (await issueRow(s.t, key))!._id,
        statusId: await statusNamed(s, "Canceled"),
      });
    }
    const { key } = await mcpIssue(s, "Gone");
    await claim(s, token, key);
    await s.t.mutation(api.mcp.askDecision, { token, key, question: "Really?" });
    await s.as.mutation(api.issues.remove, { issueId: (await issueRow(s.t, key))!._id });
    const left = await s.t.run(async (ctx) => ({
      runs: (await ctx.db.query("runs").collect()).filter((run) => run.state === "waiting"),
      decisions: await ctx.db.query("decisions").collect(),
    }));
    expect(left).toEqual({ runs: [], decisions: [] });
  });

  it("shows as stalled after two quiet hours, unless it's waiting for an answer", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    const { key } = await mcpIssue(s, "Quiet");
    await claim(s, token, key);
    const goQuiet = () =>
      s.t.run(async (ctx) => {
        for (const run of await ctx.db.query("runs").collect())
          await ctx.db.patch("runs", run._id, { updatedAt: Date.now() - STALE_RUN_MS - 1000 });
      });
    const stalled = async () => (await checkIn(s, token)).working[0]!.stalled;
    await goQuiet();
    expect(await stalled()).toBe(true);
    await s.t.mutation(api.mcp.updateRun, { token, key });
    expect(await stalled()).toBe(false);
    await s.t.mutation(api.mcp.askDecision, { token, key, question: "Which?" });
    await goQuiet();
    expect(await stalled()).toBe(false);
  });
});

describe("one chef, several sessions", () => {
  it("leaves an issue another session is on, and takes over one that was left", async () => {
    const s = await setUp();
    const { chefId, token } = await hire(s, "Toast");
    const { key } = await mcpIssue(s, "Big one");
    const second = await mcpIssue(s, "Small one");
    await claim(s, token, key);
    await s.t.mutation(api.mcp.updateRun, { token, key, branch: "big-one" });
    await quietFor(s, 10 * 60_000);
    expect((await checkIn(s, token)).next).toMatch(
      new RegExp(`^${key} was updated 10 min ago.*Leave it alone.*at your limit. Stop here`),
    );
    // With room for another, the second session takes the next one instead.
    await s.as.mutation(api.chefs.update, { chefId, limit: 2 });
    expect((await checkIn(s, token)).next).toMatch(
      /Leave it alone.*Claim the first issue in ready/,
    );
    await claim(s, token, second.key);
    expect((await checkIn(s, token)).next).toMatch(/at your limit/);

    await quietFor(s, LIVE_RUN_MS + 60_000);
    expect((await checkIn(s, token)).next).toMatch(/stopped.*carry on where it left off/);
  });

  it("looks after work that runs in a thread of its own, but not every minute", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    const { key } = await mcpIssue(s, "In a thread");
    await claim(s, token, key);
    await s.t.mutation(api.mcp.updateRun, { token, key, thread: "t-1" });
    expect((await checkIn(s, token)).next).toMatch(/its thread is on it. Leave it alone/);
    await quietFor(s, THREAD_CHECK_MS);
    expect((await checkIn(s, token)).next).toMatch(/check on the work in its thread/);
  });

  it("carries on with the same branch when work comes back", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    const { key } = await mcpIssue(s, "Twice");
    const issueId = (await issueRow(s.t, key))!._id;
    await claim(s, token, key);
    await s.t.mutation(api.mcp.handOver, { token, key, summary: "Done.", branch: "twice" });
    await s.as.mutation(api.inbox.sendBack, { issueId, comment: "Also the empty case." });
    expect((await checkIn(s, token)).sentBack).toMatchObject([
      { key, branch: "twice", comment: "Also the empty case." },
    ]);
    expect(await claim(s, token, key)).toMatchObject({ doing: "work", branch: "twice" });
  });

  it("gets its rules with every check-in, so they aren't in the text people copy", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    const egg = await hire(s, "Egg", "review");
    const work = (await checkIn(s, toast.token)).rules.join(" ");
    for (const word of ["claim_issue", "update_run", "ask_decision", "hand_over", "release_issue"])
      expect(work).toContain(word);
    expect(work).toMatch(/Unless `merging` says so, never merge, deploy or publish/);
    expect(work).toMatch(/Nobody reads your replies/);
    const review = (await checkIn(s, egg.token)).rules.join(" ");
    expect(review).toContain("review_issue");
    expect(review).not.toContain("hand_over");
  });
});

describe("starting a chef only when there's work", () => {
  const work = (s: Setup, token: string) => s.t.query(api.mcp.chefWork, { token });
  /** What the loop does: ask, and start the agent if it's time. */
  async function poll(s: Setup, token: string, at = Date.now()) {
    const { from, reason } = await work(s, token);
    const due = reason !== null && from <= at;
    await s.t.mutation(api.mcp.markPoll, { token, ...(due ? { reason } : {}) });
    return due;
  }

  it("is for what it can claim, and nothing else", async () => {
    const s = await setUp();
    const { chefId, token } = await hire(s, "Toast", "work", { labelIds: [s.bugId] });
    const { key } = await mcpIssue(s, "Not for it");
    expect(await work(s, token)).toMatchObject({ from: null, reason: null });
    const issueId = (await issueRow(s.t, key))!._id;
    await s.as.mutation(api.issues.update, { issueId, assigneeId: chefId });
    expect(await work(s, token)).toMatchObject({ from: 0, reason: `ready:${issueId}` });
    await s.as.mutation(api.chefs.update, { chefId, paused: true });
    expect(await work(s, token)).toMatchObject({ from: null });
    await s.as.mutation(api.chefs.update, { chefId, paused: false });

    // Busy: the next one waits until there's room. A question answered is work at once.
    const next = await mcpIssue(s, "Also", { assignee: "Toast" });
    await claim(s, token, key);
    const busy = await work(s, token);
    expect(busy.reason).toMatch(/^left:/);
    expect(busy.from).toBeGreaterThan(Date.now() + LIVE_RUN_MS - 60_000);
    await s.t.mutation(api.mcp.askDecision, { token, key, question: "Which?" });
    expect((await work(s, token)).reason).toBe(`ready:${(await issueRow(s.t, next.key))!._id}`);
    const [decision] = (await inbox(s)).decisions;
    await s.as.mutation(api.decisions.answer, { decisionId: decision!._id, answer: "This" });
    expect((await work(s, token)).reason).toMatch(/^answered:/);
  });

  it("agrees with what check_in then says", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    expect((await work(s, token)).from).toBeNull();
    expect((await checkIn(s, token)).next).toMatch(/Nothing to do/);
    const { key } = await mcpIssue(s, "One");
    expect((await work(s, token)).from).toBe(0);
    expect((await checkIn(s, token)).next).toMatch(/Claim the first/);
    await claim(s, token, key);
    expect((await work(s, token)).from).toBeGreaterThan(Date.now());
    expect((await checkIn(s, token)).next).toMatch(/Leave it alone/);
    await quietFor(s, LIVE_RUN_MS);
    expect((await work(s, token)).from).toBeLessThanOrEqual(Date.now());
    expect((await checkIn(s, token)).next).toMatch(/carry on where it left off/);
  });

  it("starts straight away for the next issue, and for one that comes back twice", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    const first = await mcpIssue(s, "One");
    const second = await mcpIssue(s, "Two");
    for (const { key } of [first, second]) {
      expect(await poll(s, token)).toBe(true);
      await claim(s, token, key);
      await handOver(s, token, key);
    }
    const issueId = (await issueRow(s.t, first.key))!._id;
    for (let round = 0; round < 2; round++) {
      expect(await poll(s, token)).toBe(false);
      await s.as.mutation(api.inbox.sendBack, { issueId, comment: "Again" });
      expect(await poll(s, token)).toBe(true);
      await claim(s, token, first.key);
      await handOver(s, token, first.key);
    }
  });

  it("doesn't keep starting an agent that does nothing, and says so", async () => {
    const s = await setUp();
    const { chefId, token } = await hire(s, "Toast");
    await mcpIssue(s, "Waits");
    const agent = async () => (await s.as.query(api.chefs.get, { chefId }))!.agent;
    expect(await poll(s, token)).toBe(true);
    const since = (await agent()).failingSince;
    expect(since).not.toBeNull();
    expect(await poll(s, token)).toBe(false);
    expect(await poll(s, token, Date.now() + WAKE_RETRY_MS)).toBe(true);
    // Failing since the first time, not the last.
    expect((await agent()).failingSince).toBe(since);
    expect(chefHealth(await agent(), since! + FAILING_MS + 1)).toBe("failing");
    expect((await inbox(s)).chefs).toMatchObject([{ chefId, failingSince: since }]);
    // Something new is worth another try, and a check-in ends it.
    await mcpIssue(s, "More urgent", { priority: 1 });
    expect(await poll(s, token)).toBe(true);
    await s.t.mutation(api.mcp.markCheckIn, { token });
    expect((await agent()).failingSince).toBeNull();
    expect(chefHealth(await agent(), Date.now())).toBe("running");
  });

  it("shows a chef with nothing to do as running, but one that never checked in as new", async () => {
    const s = await setUp();
    const { chefId, token } = await hire(s, "Toast", "work", { idle: true });
    await poll(s, token);
    const { agent } = (await s.as.query(api.chefs.get, { chefId }))!;
    expect(agent).toMatchObject({ checkedInAt: null, seenAt: expect.any(Number) });
    expect(chefHealth(agent, Date.now())).toBe("new");
    expect((await inbox(s)).chefs).toEqual([]);
  });

  it("knows when anything last happened where the chef works, and only there", async () => {
    const s = await setUp();
    const { chefId, token } = await hire(s, "Toast", "work", { labelIds: [s.bugId] });
    const at = async () => (await work(s, token)).activeAt;
    const old = Date.now() - 10 * 60 * 60_000;
    const { key } = await mcpIssue(s, "Somewhere in its space");
    await s.t.run(async (ctx) => {
      for (const row of await ctx.db.query("apiTokens").collect())
        if (row.memberId === chefId) await ctx.db.patch("apiTokens", row._id, { checkedInAt: old });
      for (const row of await ctx.db.query("issues").collect())
        await ctx.db.patch("issues", row._id, { updatedAt: old + 1 });
    });
    expect(await at()).toBe(old + 1);
    // Not something it may take, but somebody is there.
    const issueId = (await issueRow(s.t, key))!._id;
    await s.as.mutation(api.issues.update, { issueId, title: "Being written" });
    expect(await at()).toBeGreaterThan(Date.now() - 60_000);
  });

  it("asks less the longer it's quiet, but never sleeps past what it knows of", () => {
    const now = 1_800_000_000_000;
    const min = 60_000;
    const wait = (quiet: number, from: number | null = null) =>
      askAgainIn({ activeAt: now - quiet * min, from }, now) / min;
    expect([0, 5, 10, 30, 60, 100, 600].map((quiet) => wait(quiet))).toEqual([
      1, 1, 1, 3, 6, 10, 10,
    ]);
    // A run to take over in 4 minutes, or in a few seconds.
    expect(wait(600, now + 4 * min)).toBe(4);
    expect(wait(600, now + 5_000)).toBe(1);
    expect(wait(30, now + 60 * min)).toBe(3);
  });

  it("keeps when it looks next until its agent starts", async () => {
    const s = await setUp();
    const { chefId, token } = await hire(s, "Toast");
    const looksAt = async () => (await s.as.query(api.chefs.get, { chefId }))!.agent.looksAt;
    const next = Date.now() + 8 * 60_000;
    await s.t.mutation(api.mcp.markPoll, { token, looksAt: next });
    expect(await looksAt()).toBe(next);
    await s.t.mutation(api.mcp.markPoll, { token, reason: "ready:x" });
    expect(await looksAt()).toBeNull();
    await s.t.mutation(api.mcp.markPoll, { token, looksAt: next });
    await s.t.mutation(api.mcp.markCheckIn, { token });
    expect(await looksAt()).toBeNull();
  });

  it("says it's there without touching the token, which much more reads", async () => {
    const s = await setUp();
    const { chefId, token } = await hire(s, "Toast");
    const row = () =>
      s.t.run(async (ctx) =>
        (await ctx.db.query("apiTokens").collect()).find((it) => it.memberId === chefId),
      );
    const before = await row();
    const next = Date.now() + 8 * 60_000;
    await s.t.mutation(api.mcp.markPoll, { token, looksAt: next });
    await s.t.mutation(api.mcp.markPoll, { token, looksAt: next + 1 });
    expect(await row()).toEqual(before);
    expect((await inbox(s)).chefs).toMatchObject([{ chefId, looksAt: next + 1 }]);
    expect(await s.t.run((ctx) => ctx.db.query("chefPolls").collect())).toHaveLength(1);
  });

  it("goes on from what a version up to 0.1.43 kept on the token", async () => {
    const s = await setUp();
    const { chefId, token } = await hire(s, "Toast");
    await mcpIssue(s, "Waits");
    const { reason } = await work(s, token);
    const wokeAt = Date.now() - 60_000;
    const old = { polledAt: wokeAt, wokeAt, wokeFor: reason!, failingSince: wokeAt - 5 };
    await s.t.run(async (ctx) => {
      for (const row of await ctx.db.query("apiTokens").collect())
        if (row.memberId === chefId)
          await ctx.db.patch("apiTokens", row._id, { ...old, checkedInAt: wokeAt - 10 });
      for (const row of await ctx.db.query("issues").collect())
        await ctx.db.patch("issues", row._id, { updatedAt: wokeAt - 10 });
    });
    const agent = async () => (await s.as.query(api.chefs.get, { chefId }))!.agent;
    expect(await agent()).toMatchObject({ seenAt: wokeAt, failingSince: old.failingSince });
    // Woken for this a minute ago, so not again yet. Trying again doesn't restart how long it has failed.
    expect((await work(s, token)).from).toBe(wokeAt + WAKE_RETRY_MS);
    await s.t.mutation(api.mcp.markPoll, { token, reason: reason! });
    expect((await agent()).failingSince).toBe(old.failingSince);
    await s.t.mutation(api.mcp.markCheckIn, { token });
    expect((await agent()).failingSince).toBeNull();
  });

  it("is for a chef's own token", async () => {
    const s = await setUp();
    expect(await messageOf(work(s, s.token))).toMatch(/only chefs can do that/);
  });
});

describe("taking an issue from a chef", () => {
  it("makes it yours, so the chef doesn't take it straight up again", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    const { key } = await mcpIssue(s, "Mine");
    const issueId = (await issueRow(s.t, key))!._id;
    await claim(s, token, key);
    await s.as.mutation(api.inbox.takeFromChef, { issueId });
    const me = (await s.as.query(api.workspace.current, {})).me;
    expect(await issueRow(s.t, key)).toMatchObject({
      assigneeId: me._id,
      statusCategory: "started",
    });
    expect((await checkIn(s, token)).ready).toEqual([]);
  });

  it("puts one it went quiet on back in line, still its own when it was handed over by hand", async () => {
    const s = await setUp();
    const { chefId, token } = await hire(s, "Toast");
    const found = await mcpIssue(s, "Found");
    const handed = await mcpIssue(s, "Handed");
    for (const { key } of [found, handed]) {
      const issueId = (await issueRow(s.t, key))!._id;
      if (key === handed.key)
        await s.as.mutation(api.issues.update, { issueId, assigneeId: chefId });
      await claim(s, token, key);
      await s.as.mutation(api.inbox.letChefsRetry, { issueId });
      const row = (await issueRow(s.t, key))!;
      expect(row.statusCategory).toBe("unstarted");
      expect(row.assigneeId).toBe(key === handed.key ? chefId : undefined);
      expect(row.run).toBeUndefined();
    }
    expect((await checkIn(s, token)).ready.map((row) => row.key)).toEqual([handed.key, found.key]);
  });
});

describe("what the app says a chef takes next", () => {
  it("matches what the agent is told", async () => {
    const s = await setUp();
    const { chefId, token } = await hire(s, "Toast");
    const first = await mcpIssue(s, "One");
    const second = await mcpIssue(s, "Two", { priority: 1 });
    const { next } = (await s.as.query(api.chefs.get, { chefId }))!;
    const ready = (await checkIn(s, token)).ready.map((row) => row.key);
    expect(ready).toEqual([second.key, first.key]);
    expect(next.issues.map((issue) => issue.key)).toEqual(ready);
    await s.as.mutation(api.chefs.update, { chefId, paused: true });
    expect((await s.as.query(api.chefs.get, { chefId }))!.next.issues).toEqual([]);
  });

  it("says on the issue who takes it, or what's in the way", async () => {
    const s = await setUp();
    const { chefId, token } = await hire(s, "Toast", "work", { labelIds: [s.bugId], idle: true });
    const { key } = await mcpIssue(s, "A bug");
    const issueId = (await issueRow(s.t, key))!._id;
    const takers = async () => (await s.as.query(api.issues.get, { key }))!.takers;
    expect(await takers()).toEqual([]);
    await s.as.mutation(api.issues.update, { issueId, labelIds: [s.bugId] });
    expect(await takers()).toMatchObject([{ chefId, paused: false, signs: { checkedInAt: null } }]);
    await s.t.mutation(api.mcp.markCheckIn, { token });
    expect(await takers()).toMatchObject([
      { chefId, paused: false, signs: { checkedInAt: expect.any(Number) } },
    ]);
    // Labelled, but in a column it doesn't take from.
    await s.as.mutation(api.issues.move, { issueId, statusId: await statusNamed(s, "Backlog") });
    expect(await takers()).toMatchObject([{ chefId, moveTo: await statusNamed(s, "Todo") }]);
    // Handed over by hand: wherever it is.
    await s.as.mutation(api.issues.update, { issueId, assigneeId: chefId, labelIds: [] });
    expect(await takers()).toMatchObject([
      { chefId, paused: false, signs: { checkedInAt: expect.any(Number) } },
    ]);
    await claim(s, token, key);
    expect(await takers()).toEqual([]);
  });

  it("keeps the label a chef waits for", async () => {
    const s = await setUp();
    const { chefId } = await hire(s, "Toast", "work", { labelIds: [s.bugId] });
    const remove = () => s.as.mutation(api.labels.remove, { labelId: s.bugId });
    expect(await messageOf(remove())).toMatch(/Toast picks up issues with “.*”/);
    await s.as.mutation(api.chefs.setStation, { chefId, spaceId: s.spaceId, allLabelIds: [] });
    await remove();
  });
});

describe("decisions", () => {
  const ask = (s: Setup, token: string, key: string, extra: object = {}) =>
    s.t.mutation(api.mcp.askDecision, { token, key, question: "Which way?", ...extra });

  it("blocks the issue until a person answers, then the chef carries on", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    const a = await mcpIssue(s, "A");
    const b = await mcpIssue(s, "B");
    await claim(s, token, a.key);
    const { decision } = await ask(s, token, a.key, {
      options: [{ label: "Left" }, { label: "Right" }],
      recommended: "right",
    });
    expect(decision).toMatchObject({ recommended: "Right", for: "Kris", askedBy: "Toast" });
    expect(await issueRow(s.t, a.key)).toMatchObject({
      openDecisions: 1,
      run: { state: "waiting" },
    });
    expect(await messageOf(handOver(s, token, a.key))).toMatch(/question open/);
    // Waiting doesn't count toward the limit.
    await claim(s, token, b.key);
    await handOver(s, token, b.key);

    expect((await inbox(s)).decisions).toMatchObject([{ issue: { key: a.key } }]);
    await s.as.mutation(api.decisions.answer, {
      decisionId: decision.id,
      optionIndex: 0,
      answer: "But slowly",
    });
    expect((await inbox(s)).decisions).toEqual([]);
    const desk = await checkIn(s, token);
    expect(desk.next).toBe(`${a.key}: your question was answered. Carry on with it.`);
    expect(desk.working).toMatchObject([
      { key: a.key, state: "answered", decisions: [{ answer: "Left. But slowly" }] },
    ]);
    expect((await issueRow(s.t, a.key))!.openDecisions).toBeUndefined();
    await s.t.mutation(api.mcp.updateRun, { token, key: a.key });
    expect(await issueRow(s.t, a.key)).toMatchObject({ run: { state: "running" } });
  });

  it("works with a person's token and no chefs at all", async () => {
    const s = await setUp();
    const { key } = await mcpIssue(s, "Pricing", { assignee: "Partner" });
    const { decision } = await ask(s, s.token, key);
    expect(decision).toMatchObject({ askedBy: "Kris", for: "Partner" });
    const asPartner = s.t.withIdentity(partner);
    expect((await inboxOf(asPartner)).decisions).toHaveLength(1);
    expect((await inbox(s)).decisions).toHaveLength(0);
    // Anyone in the workspace may answer it.
    await s.as.mutation(api.decisions.answer, { decisionId: decision.id, answer: "9 euros" });
    const seen = await s.t.query(api.mcp.getIssue, { token: s.token, key });
    expect(seen.decisions).toMatchObject([{ answer: "9 euros", answeredBy: "Kris" }]);
  });

  it("is never for a chef, needs an answer, and closes once", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    const { key } = await mcpIssue(s, "x");
    expect(await messageOf(ask(s, token, key, { for: "Toast" }))).toMatch(/for a person/);
    const { decision } = await ask(s, token, key, { options: [{ label: "A" }] });
    const answer = (input: object) =>
      s.as.mutation(api.decisions.answer, { decisionId: decision.id, ...input });
    expect(await messageOf(answer({}))).toMatch(/Pick an option/);
    expect(await messageOf(answer({ optionIndex: 7 }))).toMatch(/Pick an option/);
    await answer({ optionIndex: 0 });
    expect(await messageOf(answer({ optionIndex: 0 }))).toMatch(/already closed/);
  });

  it("can be withdrawn by the agent that asked, not by another", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    const jam = await hire(s, "Jam");
    const { key } = await mcpIssue(s, "x");
    await claim(s, toast.token, key);
    const { decision } = await ask(s, toast.token, key);
    const withdraw = (token: string) =>
      s.t.mutation(api.mcp.withdrawDecision, { token, id: decision.id });
    expect(await messageOf(withdraw(jam.token))).toMatch(/only withdraw a question you asked/);
    expect(await messageOf(withdraw(OTHER_TOKEN))).toBe("Decision not found.");
    await withdraw(toast.token);
    expect(await issueRow(s.t, key)).toMatchObject({ run: { state: "running" } });
  });

  it("is dropped when the issue closes", async () => {
    const s = await setUp();
    const { key } = await mcpIssue(s, "x");
    await ask(s, s.token, key);
    const issue = (await issueRow(s.t, key))!;
    await s.as.mutation(api.issues.move, {
      issueId: issue._id,
      statusId: await statusNamed(s, "Done"),
    });
    expect((await inbox(s)).decisions).toEqual([]);
    expect((await issueRow(s.t, key))!.openDecisions).toBeUndefined();
    expect(await messageOf(ask(s, s.token, key))).toMatch(/already closed/);
  });
});

describe("agent review", () => {
  async function kitchen() {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    const egg = await hire(s, "Egg", "review");
    const { key } = await mcpIssue(s, "Build it");
    const deliver = async () => {
      await claim(s, toast.token, key);
      await handOver(s, toast.token, key);
    };
    const verdict = async (value: "approved" | "changes", notes = "Looked at it.") => {
      await claim(s, egg.token, key);
      return s.t.mutation(api.mcp.reviewIssue, { token: egg.token, key, verdict: value, notes });
    };
    return { s, toast, egg, key, deliver, verdict };
  }

  it("sends the issue to a person only once the reviewer approved it", async () => {
    const { s, toast, egg, key, deliver, verdict } = await kitchen();
    await deliver();
    expect((await inbox(s)).reviews).toEqual([]);
    expect((await checkIn(s, egg.token)).ready.map((row) => row.key)).toEqual([key]);
    expect(await verdict("approved", "Works.")).toMatchObject({ goesTo: "person", round: 1 });
    expect((await inbox(s)).reviews).toMatchObject([
      { issue: { key, review: { state: "approved", round: 1 } }, notes: "Works." },
    ]);
    // Still Toast's issue, and not up for another review.
    expect((await issueRow(s.t, key))!.assigneeId).toBe(toast.chefId);
    expect((await checkIn(s, egg.token)).ready).toEqual([]);
  });

  it("sends changes back to the same chef, and to a person when the rounds run out", async () => {
    const { s, toast, key, deliver, verdict } = await kitchen();
    await deliver();
    expect(await verdict("changes", "Fix the label.")).toMatchObject({ goesTo: "chef", round: 1 });
    const desk = await checkIn(s, toast.token);
    expect(desk.sentBack).toMatchObject([{ key, reviewNotes: "Fix the label." }]);
    expect(desk.next).toMatch(/came back/);
    await deliver();
    expect(await issueRow(s.t, key)).toMatchObject({ review: { state: "waiting", round: 2 } });
    expect(await verdict("changes")).toMatchObject({ goesTo: "person", round: 2 });
    expect(await issueRow(s.t, key)).toMatchObject({ statusCategory: "review" });
    expect((await inbox(s)).reviews).toHaveLength(1);
  });

  it("goes straight to a person when nobody reviews, or the reviewer is paused", async () => {
    const { s, egg, deliver } = await kitchen();
    await deliver();
    await s.as.mutation(api.chefs.update, { chefId: egg.chefId, paused: true });
    expect((await inbox(s)).reviews).toHaveLength(1);
  });

  it("goes straight to a person when the reviewer doesn't take that kind of issue", async () => {
    const { s, egg, deliver } = await kitchen();
    await s.as.mutation(api.chefs.setStation, {
      chefId: egg.chefId,
      spaceId: s.spaceId,
      allLabelIds: [s.bugId],
    });
    await deliver();
    expect((await checkIn(s, egg.token)).ready).toEqual([]);
    expect((await inbox(s)).reviews).toHaveLength(1);
  });

  it("doesn't wait for a reviewer whose agent has never run", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    const egg = await hire(s, "Egg", "review", { idle: true });
    const { key } = await mcpIssue(s, "Build it");
    await claim(s, toast.token, key);
    await handOver(s, toast.token, key);
    expect((await inbox(s)).reviews).toHaveLength(1);
    await s.t.mutation(api.mcp.markCheckIn, { token: egg.token });
    expect((await inbox(s)).reviews).toEqual([]);
    // Its token replaced: until the agent runs with the new one, people review.
    await s.as.action(api.chefs.createToken, { chefId: egg.chefId });
    expect((await inbox(s)).reviews).toHaveLength(1);
  });

  it("lets a person decide without waiting for the review to end", async () => {
    const { s, toast, egg, key, deliver } = await kitchen();
    const issueId = (await issueRow(s.t, key))!._id;
    await deliver();
    await claim(s, egg.token, key);
    await s.as.mutation(api.inbox.sendBack, { issueId, comment: "Not this way." });
    expect((await checkIn(s, egg.token)).working).toEqual([]);
    expect((await checkIn(s, toast.token)).sentBack).toHaveLength(1);
    await deliver();
    await claim(s, egg.token, key);
    await s.as.mutation(api.inbox.approve, { issueId });
    expect(await issueRow(s.t, key)).toMatchObject({ review: { state: "accepted" } });
    expect((await issueRow(s.t, key))!.run).toBeUndefined();
  });

  it("isn't up for a person while a chef is reviewing it", async () => {
    const { s, egg, key, deliver } = await kitchen();
    await deliver();
    await claim(s, egg.token, key);
    await s.as.mutation(api.chefs.update, { chefId: egg.chefId, paused: true });
    expect((await inbox(s)).reviews).toEqual([]);
  });

  it("keeps each chef to its own finish", async () => {
    const { s, toast, egg, key } = await kitchen();
    await claim(s, toast.token, key);
    expect(
      await messageOf(
        s.t.mutation(api.mcp.reviewIssue, {
          token: toast.token,
          key,
          verdict: "approved",
          notes: "Mine is great",
        }),
      ),
    ).toMatch(/finish with hand_over/);
    await handOver(s, toast.token, key);
    await claim(s, egg.token, key);
    expect(await messageOf(handOver(s, egg.token, key))).toMatch(/finish with review_issue/);
  });

  it("keeps an approved issue with its person until it's done, or sends it back with a comment", async () => {
    const { s, toast, key, deliver, verdict } = await kitchen();
    await deliver();
    await verdict("approved");
    const issueId = (await issueRow(s.t, key))!._id;
    await s.as.mutation(api.inbox.approve, { issueId });
    expect(await issueRow(s.t, key)).toMatchObject({
      statusCategory: "review",
      review: { state: "accepted" },
    });
    // Nobody but a person can finish it, so it can't drop off their list.
    expect((await inbox(s)).reviews).toMatchObject([{ issue: { key }, chefMerges: false }]);
    await s.as.mutation(api.inbox.sendBack, { issueId, comment: "One more thing." });
    expect((await checkIn(s, toast.token)).sentBack).toMatchObject([
      { key, comment: "One more thing." },
    ]);
    expect((await issueRow(s.t, key))!.review).toBeUndefined();
  });
});

describe("merging", () => {
  type Rule = "person" | "approved" | "chef";
  async function kitchen(merging?: Rule, { reviewer = false } = {}) {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    const egg = reviewer ? await hire(s, "Egg", "review") : null;
    const allow = (rule: Rule) =>
      s.as.mutation(api.chefs.setStation, {
        chefId: toast.chefId,
        spaceId: s.spaceId,
        merging: rule,
      });
    if (merging) await allow(merging);
    const { key } = await mcpIssue(s, "Build it");
    const issueId = (await issueRow(s.t, key))!._id;
    const finish = (merged?: boolean) =>
      s.t.mutation(api.mcp.handOver, {
        token: toast.token,
        key,
        summary: "Done. Try it.",
        branch: "pan-1-build-it",
        ...(merged !== undefined ? { merged } : {}),
      });
    const review = async (verdict: "approved" | "changes") => {
      await claim(s, egg!.token, key);
      return s.t.mutation(api.mcp.reviewIssue, { token: egg!.token, key, verdict, notes: "Read." });
    };
    const approve = (merge = true) => s.as.mutation(api.inbox.approve, { issueId, merge });
    return { s, toast, key, issueId, allow, finish, review, approve };
  }

  it("is a person's job unless they say otherwise", async () => {
    const { s, toast, key, finish, approve } = await kitchen();
    expect(await claim(s, toast.token, key)).toMatchObject({
      doing: "work",
      merging: expect.stringMatching(/^Don't merge this\./),
    });
    expect(await messageOf(finish(true))).toMatch(/isn't yours to do/);
    // Refused as a whole: it still has the issue and can hand it over properly.
    expect(await finish()).toMatchObject({ status: "In Review" });
    expect((await inbox(s)).reviews).toMatchObject([{ chefMerges: false }]);
    await approve();
    const desk = await checkIn(s, toast.token);
    expect(desk).not.toHaveProperty("toMerge");
    expect(desk.next).toMatch(/Nothing to do/);
    expect(await messageOf(claim(s, toast.token, key))).toMatch(/is in review/);
  });

  it("comes back to the chef once a person approved it, and ends in Done", async () => {
    const { s, toast, key, finish, approve } = await kitchen("approved");
    expect((await claim(s, toast.token, key)).merging).toMatch(/^Don't merge this yet/);
    expect(await messageOf(finish(true))).toMatch(/isn't yours to do/);
    await finish();
    // Not before the OK.
    expect(await messageOf(claim(s, toast.token, key))).toMatch(/is in review/);
    expect((await inbox(s)).reviews).toMatchObject([{ chefMerges: true }]);
    await approve();
    const desk = await checkIn(s, toast.token);
    expect(desk.toMerge).toMatchObject([{ key, branch: "pan-1-build-it" }]);
    expect(desk.next).toMatch(/toMerge/);
    expect(await claim(s, toast.token, key)).toMatchObject({
      doing: "merge",
      branch: "pan-1-build-it",
      merging: expect.stringMatching(
        /yours to merge: get the latest main branch.*push the main branch/,
      ),
    });
    // The next session sees the same steps without having claimed it itself.
    expect((await checkIn(s, toast.token)).working[0]!.merging).toMatch(/^This was approved/);
    expect(await finish(true)).toMatchObject({ status: "Done" });
    const issue = await s.t.query(api.mcp.getIssue, { token: s.token, key });
    expect(issue.runs!.at(-1)).toMatchObject({ chef: "Toast", state: "finished", merged: true });
  });

  it("asks for another look when the merge needed changes", async () => {
    const { s, toast, key, finish, approve } = await kitchen("approved");
    await claim(s, toast.token, key);
    await finish();
    await approve();
    await claim(s, toast.token, key);
    await finish(false);
    expect(await issueRow(s.t, key)).toMatchObject({ statusCategory: "review" });
    // The first OK was for something else, so it doesn't count any more.
    expect((await inbox(s)).reviews).toHaveLength(1);
    expect(await checkIn(s, toast.token)).not.toHaveProperty("toMerge");
  });

  it("goes back to review when the chef can't merge it", async () => {
    const { s, toast, key, finish, approve } = await kitchen("approved");
    await claim(s, toast.token, key);
    await finish();
    await approve();
    await claim(s, toast.token, key);
    await s.t.mutation(api.mcp.releaseIssue, { token: toast.token, key, reason: "Conflicts." });
    expect(await issueRow(s.t, key)).toMatchObject({
      statusCategory: "review",
      run: { state: "givenBack" },
    });
    expect((await inbox(s)).runs).toMatchObject([{ state: "givenBack", reason: "Conflicts." }]);
  });

  it("can be the chef's own call: merged, or left on a branch for a person", async () => {
    const sure = await kitchen("chef");
    expect((await claim(sure.s, sure.toast.token, sure.key)).merging).toMatch(/is your call/);
    expect(await sure.finish(true)).toMatchObject({ status: "Done" });
    expect((await inbox(sure.s)).reviews).toEqual([]);

    const unsure = await kitchen("chef");
    await claim(unsure.s, unsure.toast.token, unsure.key);
    expect(await unsure.finish()).toMatchObject({ status: "In Review" });
    expect((await inbox(unsure.s)).reviews).toMatchObject([{ chefMerges: true }]);
  });

  it("waits for the reviewer first, even when it's the chef's own call", async () => {
    const { s, toast, key, finish, review } = await kitchen("chef", { reviewer: true });
    expect((await claim(s, toast.token, key)).merging).toMatch(/a reviewer looks at it first/);
    expect(await messageOf(finish(true))).toMatch(/isn't yours to do/);
    await finish();
    expect(await review("approved")).toMatchObject({ goesTo: "chef" });
    // Nothing for a person to do: Toast merges it.
    expect((await inbox(s)).reviews).toEqual([]);
    expect((await checkIn(s, toast.token)).toMerge).toMatchObject([{ key }]);
    await claim(s, toast.token, key);
    expect(await finish(true)).toMatchObject({ status: "Done" });
  });

  it("is a person's call when the reviewer still isn't happy after the last round", async () => {
    const { s, toast, key, finish, review } = await kitchen("chef", { reviewer: true });
    for (let round = 1; round <= 2; round++) {
      await claim(s, toast.token, key);
      await finish();
      await review("changes");
    }
    expect((await inbox(s)).reviews).toHaveLength(1);
    expect(await checkIn(s, toast.token)).not.toHaveProperty("toMerge");
  });

  it("falls to a person when the setting is taken away, or the chef is paused", async () => {
    const { s, toast, key, issueId, allow, finish, review } = await kitchen("chef", {
      reviewer: true,
    });
    await claim(s, toast.token, key);
    await finish();
    await review("approved");
    expect((await inbox(s)).reviews).toEqual([]);
    await s.as.mutation(api.chefs.update, { chefId: toast.chefId, paused: true });
    expect((await inbox(s)).reviews).toMatchObject([{ chefMerges: false }]);
    expect((await s.as.query(api.issues.get, { key }))!.merging).toBe("person");
    expect(await messageOf(claim(s, toast.token, key))).toMatch(/paused/);
    await s.as.mutation(api.chefs.update, { chefId: toast.chefId, paused: false });
    await allow("person");
    expect((await inbox(s)).reviews).toMatchObject([{ issue: { _id: issueId } }]);
    expect(await messageOf(claim(s, toast.token, key))).toMatch(/is in review/);
  });

  it("never turns an older OK into a merge when the setting changes", async () => {
    const plain = await kitchen("person");
    await claim(plain.s, plain.toast.token, plain.key);
    await plain.finish();
    // Even asked to: the setting doesn't allow it at this point.
    await plain.approve(true);
    for (const rule of ["approved", "chef"] as const) {
      await plain.allow(rule);
      expect(await checkIn(plain.s, plain.toast.token)).not.toHaveProperty("toMerge");
      expect(await messageOf(claim(plain.s, plain.toast.token, plain.key))).toMatch(/is in review/);
    }

    const reviewed = await kitchen("person", { reviewer: true });
    await claim(reviewed.s, reviewed.toast.token, reviewed.key);
    await reviewed.finish();
    expect(await reviewed.review("approved")).toMatchObject({ goesTo: "person" });
    await reviewed.allow("chef");
    // Still waiting for a person, who can now let Toast merge it.
    expect((await inbox(reviewed.s)).reviews).toMatchObject([{ chefMerges: true }]);
    expect(await checkIn(reviewed.s, reviewed.toast.token)).not.toHaveProperty("toMerge");
    await reviewed.approve();
    expect((await checkIn(reviewed.s, reviewed.toast.token)).toMerge).toHaveLength(1);
  });

  it("takes an OK that didn't mention merging as just an OK", async () => {
    const { s, toast, key, finish, approve } = await kitchen("approved");
    await claim(s, toast.token, key);
    await finish();
    await approve(false);
    expect(await checkIn(s, toast.token)).not.toHaveProperty("toMerge");
  });

  it("only merges its own work", async () => {
    const { s, key, finish, approve, toast } = await kitchen("approved");
    const jam = await hire(s, "Jam");
    await s.as.mutation(api.chefs.setStation, {
      chefId: jam.chefId,
      spaceId: s.spaceId,
      merging: "chef",
    });
    await claim(s, toast.token, key);
    await finish();
    await approve();
    expect(await messageOf(claim(s, jam.token, key))).toMatch(/is in review/);
  });

  it("can be chosen when the chef is created, for every space it starts in", async () => {
    const s = await setUp();
    const make = (name: string, does: "work" | "review", merging?: Rule) =>
      s.as.mutation(api.chefs.create, {
        name,
        job: "Chef",
        does,
        avatar,
        spaceIds: [s.spaceId],
        ...(merging ? { merging } : {}),
      });
    const stationsOf = async (chefId: Id<"members">) =>
      (await s.as.query(api.chefs.get, { chefId }))!.stations;
    const { chefId } = await make("Toast", "work", "approved");
    expect(await stationsOf(chefId)).toMatchObject([{ merging: "approved" }]);
    const plain = await make("Jam", "work");
    expect((await stationsOf(plain.chefId))[0]).not.toHaveProperty("merging");
    expect(await messageOf(make("Egg", "review", "chef"))).toMatch(/only reviews/);
  });

  it("is set by people who manage the chef, and never for a reviewer", async () => {
    const { s, toast } = await kitchen();
    const set = (as: typeof s.as, chefId: Id<"members">) =>
      as.mutation(api.chefs.setStation, { chefId, spaceId: s.spaceId, merging: "chef" });
    expect(await messageOf(set(s.t.withIdentity(partner) as typeof s.as, toast.chefId))).toMatch(
      /Only Toast's owner/,
    );
    const egg = await hire(s, "Egg", "review");
    expect(await messageOf(set(s.as, egg.chefId))).toMatch(/only reviews/);
    // Changing something else on the station keeps it.
    await set(s.as, toast.chefId);
    await s.as.mutation(api.chefs.setStation, {
      chefId: toast.chefId,
      spaceId: s.spaceId,
      brief: "Small steps.",
    });
    expect((await s.as.query(api.chefs.get, { chefId: toast.chefId }))!.stations).toMatchObject([
      { merging: "chef", brief: "Small steps." },
    ]);
  });
});

describe("needs you", () => {
  it("is for members, and only counts for the one it waits on", async () => {
    const s = await setUp();
    await hire(s, "Toast");
    const { key } = await mcpIssue(s, "Check this", { status: "In Review" });
    expect(await s.as.query(api.inbox.count, {})).toBe(1);
    expect(await s.t.withIdentity(partner).query(api.inbox.count, {})).toBe(0);
    for (const query of [api.inbox.count, api.inbox.waiting, api.inbox.chefs, api.inbox.list])
      await expect(s.t.query(query, {})).rejects.toThrow(/Sign in first/);
    // Somebody in another workspace.
    expect(await inboxOf(s.t.withIdentity(outsider))).toEqual({
      decisions: [],
      reviews: [],
      runs: [],
      chefs: [],
    });
    // Finishing it takes it off the number, not only off the page.
    const issueId = (await issueRow(s.t, key))!._id;
    await s.as.mutation(api.issues.move, { issueId, statusId: await statusNamed(s, "Done") });
    expect(await s.as.query(api.inbox.count, {})).toBe(0);
  });

  it("answers a tab that's still open from 0.1.43", async () => {
    const s = await setUp();
    const { token } = await hire(s, "Toast");
    await s.t.mutation(api.mcp.markPoll, { token, looksAt: Date.now() + 60_000 });
    await mcpIssue(s, "Check this", { status: "In Review" });
    expect(await s.as.query(api.inbox.list, {})).toEqual(await inbox(s));
  });
});

describe("needs you, with chefs off", () => {
  it("gives each issue in review to one person", async () => {
    const s = await setUpWorkspace();
    await mcpIssue(s, "Mine", { status: "In Review" });
    await mcpIssue(s, "Theirs", { status: "In Review", assignee: "Partner" });
    const titles = (list: { reviews: { issue: { title: string } }[] }) =>
      list.reviews.map((row) => row.issue.title);
    expect(titles(await inbox(s))).toEqual(["Mine"]);
    expect(titles(await s.t.withIdentity(partner).query(api.inbox.list, {}))).toEqual(["Theirs"]);
  });

  it("writes nothing new on issues agents never reviewed", async () => {
    const s = await setUpWorkspace();
    const { key } = await mcpIssue(s, "Plain", { status: "In Review" });
    await s.t.mutation(api.mcp.updateIssue, { token: s.token, key, status: "Done" });
    const row = (await issueRow(s.t, key))!;
    expect(row).not.toHaveProperty("review");
    expect(row).not.toHaveProperty("run");
    expect(row).not.toHaveProperty("openDecisions");
  });
});

describe("retiring", () => {
  it("hands back what it had and keeps its name on the history", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    const finished = await mcpIssue(s, "Finished");
    await claim(s, toast.token, finished.key);
    await handOver(s, toast.token, finished.key);
    const { key } = await mcpIssue(s, "Left behind");
    await claim(s, toast.token, key);
    await s.as.mutation(api.chefs.retire, { chefId: toast.chefId });
    const row = (await issueRow(s.t, key))!;
    expect(row.run).toBeUndefined();
    // Nothing stays with a chef that's gone: what it was doing is back in line, the rest is its owner's.
    expect(row).toMatchObject({ statusCategory: "unstarted" });
    expect(row.assigneeId).toBeUndefined();
    const owner = (await s.as.query(api.workspace.current, {})).me._id;
    expect((await issueRow(s.t, finished.key))!).toMatchObject({
      statusCategory: "review",
      assigneeId: owner,
    });
    expect((await inbox(s)).reviews.map((item) => item.issue.key)).toEqual([finished.key]);
    expect(await s.as.query(api.chefs.list, {})).toEqual([]);
    const { members, chefSpaces } = await s.as.query(api.workspace.current, {});
    expect(members.find((member) => member._id === toast.chefId)?.displayName).toBe("Toast");
    expect(chefSpaces).toEqual([]);
    // The name is free again.
    await hire(s, "Toast");
  });
});

describe("chefs are optional", () => {
  it("are off until an owner turns them on", async () => {
    const s = await setUpWorkspace();
    expect(await messageOf(hire(s, "Toast"))).toMatch(/turned off here/);
    expect(
      await messageOf(s.t.withIdentity(partner).mutation(api.workspace.setChefs, { on: true })),
    ).toMatch(/Only the workspace owner/);
    await s.as.mutation(api.workspace.setChefs, { on: true });
    await hire(s, "Toast");
  });

  it("stop at once when turned off, and carry on when turned on again", async () => {
    const s = await setUp();
    const toast = await hire(s, "Toast");
    const egg = await hire(s, "Egg", "review");
    const { key } = await mcpIssue(s, "Half done");
    const other = await mcpIssue(s, "In review");
    await claim(s, toast.token, other.key);
    await handOver(s, toast.token, other.key);
    await claim(s, toast.token, key);
    await s.t.mutation(api.mcp.askDecision, { token: toast.token, key, question: "Which?" });

    await s.as.mutation(api.workspace.setChefs, { on: false });
    for (const token of [toast.token, egg.token])
      expect(await s.t.query(api.mcp.verifyToken, { token })).toBeNull();
    const row = (await issueRow(s.t, key))!;
    expect(row.run).toBeUndefined();
    expect(row.openDecisions).toBeUndefined();
    // Nobody reviews any more, so finished work comes straight to a person.
    const waiting = await inbox(s);
    expect(waiting.decisions).toEqual([]);
    expect(waiting.reviews.map((item) => item.issue.key)).toEqual([other.key]);
    // Not in pickers, not over MCP, and not assignable by id either.
    expect((await s.as.query(api.workspace.current, {})).chefSpaces).toEqual([]);
    expect(await s.t.query(api.mcp.getWorkspace, { token: s.token })).not.toHaveProperty("chefs");
    expect(await messageOf(mcpIssue(s, "x", { assignee: "Toast" }))).toMatch(/No member called/);
    const plain = (await issueRow(s.t, (await mcpIssue(s, "Plain")).key))!;
    expect(
      await messageOf(
        s.as.mutation(api.issues.update, { issueId: plain._id, assigneeId: toast.chefId }),
      ),
    ).toMatch(/turned off here/);

    await s.as.mutation(api.workspace.setChefs, { on: true });
    // The same token, and the issue it was on comes back to it.
    expect((await checkIn(s, toast.token)).sentBack.map((issue) => issue.key)).toEqual([key]);
  });
});
