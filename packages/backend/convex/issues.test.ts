import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { RECENT_DONE_MS } from "./issues";
import { DELETE_BUDGET, deleteIssues, MIN_GAP } from "./lib/issues";
import { setupTest, type TestConvex } from "./test.setup";

const owner = { subject: "user-owner", name: "Kris", email: "kris@example.com" };
const partner = { subject: "user-partner", name: "Partner", email: "partner@example.com" };

async function setUp() {
  const t = setupTest();
  const created = await t
    .withIdentity(owner)
    .mutation(api.setup.createWorkspace, { workspaceName: "Home" });
  const partnerId = await t.run((ctx) =>
    ctx.db.insert("members", {
      workspaceId: created.workspaceId,
      userId: partner.subject,
      displayName: "Partner",
      role: "member",
    }),
  );
  const as = t.withIdentity(owner);
  const current = await as.query(api.workspace.current, {});
  const status = Object.fromEntries(current.statuses.map((s) => [s.category, s._id])) as Record<
    "backlog" | "unstarted" | "started" | "review" | "done" | "canceled",
    Id<"statuses">
  >;
  const create = (
    title: string,
    extra: Partial<Parameters<typeof as.mutation<typeof api.issues.create>>[1]> = {},
  ) => as.mutation(api.issues.create, { spaceId: created.spaceId, title, ...extra });
  return { t, as, ...created, partnerId, status, create };
}

const activityOf = (t: TestConvex, issueId: Id<"issues">) =>
  t.run((ctx) =>
    ctx.db
      .query("activity")
      .withIndex("by_issue", (q) => q.eq("issueId", issueId))
      .collect(),
  );

const getIssue = (t: TestConvex, issueId: Id<"issues">) =>
  t.run((ctx) => ctx.db.get("issues", issueId));

afterEach(() => vi.useRealTimers());

describe("issues.create", () => {
  it("numbers issues without gaps or duplicates under repeated creates", async () => {
    const { t, as, create, spaceId } = await setUp();
    const keys: string[] = [];
    for (let i = 0; i < 12; i++) keys.push((await create(`Issue ${i}`)).key);
    // Concurrent creates are serialised by Convex's transactions; none share a number.
    const parallel = await Promise.all(
      Array.from({ length: 8 }, (_, i) => create(`Parallel ${i}`)),
    );
    keys.push(...parallel.map((result) => result.key));
    expect(new Set(keys).size).toBe(20);
    expect(keys.map((key) => Number(key.split("-")[1])).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    const space = await t.run((ctx) => ctx.db.get("spaces", spaceId));
    expect(space?.nextIssueNumber).toBe(21);
    const fetched = await as.query(api.issues.get, { key: "pan-3" });
    expect(fetched?.issue.title).toBe("Issue 2");
  });

  it("defaults to Todo, no priority, the top of its column and one created row", async () => {
    const { t, create, status, memberId } = await setUp();
    const first = await create("First");
    const second = await create("Second");
    const [a, b] = [await getIssue(t, first.issueId), await getIssue(t, second.issueId)];
    expect(a).toMatchObject({
      statusId: status.unstarted,
      statusCategory: "unstarted",
      priority: 0,
      labelIds: [],
      description: "",
    });
    expect(a?.creatorId).toBe(memberId);
    expect(b!.sortOrder).toBe(a!.sortOrder - 1);
    expect((await activityOf(t, first.issueId)).map((row) => [row.type, row.to, row.via])).toEqual([
      ["created", "Todo", "app"],
    ]);
  });

  it("sets completedAt when created in a done or canceled status", async () => {
    const { t, create, status } = await setUp();
    const { issueId } = await create("Already done", { statusId: status.done });
    expect((await getIssue(t, issueId))?.completedAt).toBeTypeOf("number");
  });

  it("validates title, due date, assignee and labels", async () => {
    const { t, create, partnerId } = await setUp();
    await expect(create("   ")).rejects.toThrow(/title/);
    await expect(create("x".repeat(201))).rejects.toThrow(/200/);
    await expect(create("Bad day", { dueDate: "2026-02-30" })).rejects.toThrow(/calendar days/);
    const { issueId } = await create("Good", {
      dueDate: "2026-10-28",
      assigneeId: partnerId,
      priority: 2,
    });
    expect(await getIssue(t, issueId)).toMatchObject({
      dueDate: "2026-10-28",
      assigneeId: partnerId,
      priority: 2,
    });
  });

  it("rejects archived spaces", async () => {
    const { as, create, spaceId } = await setUp();
    await as.mutation(api.spaces.archive, { spaceId });
    await expect(create("Nope")).rejects.toThrow(/archived/);
  });
});

describe("sub-issues", () => {
  it("inherit the parent's space and reject a different one", async () => {
    const { t, as, create } = await setUp();
    const parent = await create("Parent");
    const web = await as.mutation(api.spaces.create, { name: "Web", key: "WEB" });
    await expect(
      create("Wrong space", { parentId: parent.issueId, spaceId: web.spaceId }),
    ).rejects.toThrow(/parent's space/);
    // Through the shared helper, any spaceId matching the parent works and the key follows it.
    const child = await create("Child", { parentId: parent.issueId });
    expect(child.key).toBe("PAN-2");
    expect((await getIssue(t, child.issueId))?.parentId).toBe(parent.issueId);
  });

  it("are one level deep", async () => {
    const { create } = await setUp();
    const parent = await create("Parent");
    const child = await create("Child", { parentId: parent.issueId });
    await expect(create("Grandchild", { parentId: child.issueId })).rejects.toThrow(
      /already a sub-issue/,
    );
  });

  it("can't loop or nest through update", async () => {
    const { as, create } = await setUp();
    const a = await create("A");
    const b = await create("B");
    const c = await create("C");
    await expect(
      as.mutation(api.issues.update, { issueId: a.issueId, parentId: a.issueId }),
    ).rejects.toThrow(/own parent/);
    await as.mutation(api.issues.update, { issueId: b.issueId, parentId: a.issueId });
    // A has a sub-issue now, so it can't become one.
    await expect(
      as.mutation(api.issues.update, { issueId: a.issueId, parentId: c.issueId }),
    ).rejects.toThrow(/has sub-issues/);
    // B is a sub-issue, so nothing can go under it.
    await expect(
      as.mutation(api.issues.update, { issueId: c.issueId, parentId: b.issueId }),
    ).rejects.toThrow(/already a sub-issue/);
    // Unparenting works, and then A can go under C.
    await as.mutation(api.issues.update, { issueId: b.issueId, parentId: null });
    await as.mutation(api.issues.update, { issueId: a.issueId, parentId: c.issueId });
  });

  it("can't take a parent from another space through update", async () => {
    const { as, create } = await setUp();
    const web = await as.mutation(api.spaces.create, { name: "Web", key: "WEB" });
    const parent = await as.mutation(api.issues.create, {
      spaceId: web.spaceId,
      title: "Web parent",
    });
    const issue = await create("PAN issue");
    await expect(
      as.mutation(api.issues.update, { issueId: issue.issueId, parentId: parent.issueId }),
    ).rejects.toThrow(/same space/);
  });
});

describe("issues.update", () => {
  it("writes one activity row per changed field and none for unchanged ones", async () => {
    const { t, as, create, partnerId } = await setUp();
    const parent = await create("Parent");
    const { issueId } = await create("Title");
    const bug = await as.mutation(api.labels.create, { name: "Bug", color: "red" });
    const ui = await as.mutation(api.labels.create, { name: "UI", color: "blue" });
    const before = await getIssue(t, issueId);

    vi.useFakeTimers({ now: Date.now() + 1000 });
    await as.mutation(api.issues.update, {
      issueId,
      title: "New title",
      description: "Some **markdown**",
      priority: 1,
      assigneeId: partnerId,
      labelIds: [bug, ui],
      dueDate: "2026-11-02",
      parentId: parent.issueId,
    });
    const rows = (await activityOf(t, issueId)).slice(1);
    expect(rows.map((row) => [row.type, row.from, row.to])).toEqual([
      ["title_changed", "Title", "New title"],
      ["description_changed", undefined, undefined],
      ["priority_changed", "0", "1"],
      ["assigned", undefined, "Partner"],
      ["labels_changed", "", "Bug, UI"],
      ["due_date_changed", undefined, "2026-11-02"],
      ["parent_changed", undefined, "PAN-1"],
    ]);
    const after = await getIssue(t, issueId);
    expect(after!.updatedAt).toBeGreaterThan(before!.updatedAt);

    // Same values again (labels in another order): nothing changes, no rows, no updatedAt bump.
    await as.mutation(api.issues.update, {
      issueId,
      title: " New   title ",
      priority: 1,
      assigneeId: partnerId,
      labelIds: [ui, bug],
      dueDate: "2026-11-02",
      parentId: parent.issueId,
    });
    expect(await activityOf(t, issueId)).toHaveLength(8);
    expect((await getIssue(t, issueId))!.updatedAt).toBe(after!.updatedAt);

    // Clearing fields: one row each.
    await as.mutation(api.issues.update, {
      issueId,
      assigneeId: null,
      dueDate: null,
      parentId: null,
      labelIds: [ui],
    });
    const cleared = (await activityOf(t, issueId)).slice(8);
    expect(cleared.map((row) => [row.type, row.from, row.to])).toEqual([
      ["assigned", "Partner", undefined],
      ["labels_changed", "Bug, UI", "UI"],
      ["due_date_changed", "2026-11-02", undefined],
      ["parent_changed", "PAN-1", undefined],
    ]);
    const final = await getIssue(t, issueId);
    expect(final).toMatchObject({ labelIds: [ui] });
    expect(final?.assigneeId).toBeUndefined();
    expect(final?.dueDate).toBeUndefined();
    expect(final?.parentId).toBeUndefined();
  });

  it("never changes status", async () => {
    const { t, as, create, status } = await setUp();
    const { issueId } = await create("Stays");
    // The validator doesn't accept statusId at all.
    await expect(
      as.mutation(api.issues.update, { issueId, statusId: status.done } as never),
    ).rejects.toThrow();
    expect((await getIssue(t, issueId))?.statusId).toBe(status.unstarted);
  });
});

describe("issues.move", () => {
  it("sets and clears completedAt by category, with one status_changed row per change", async () => {
    const { t, as, create, status } = await setUp();
    const { issueId } = await create("Lifecycle");
    const move = (statusId: Id<"statuses">) => as.mutation(api.issues.move, { issueId, statusId });

    await move(status.started);
    const started = await getIssue(t, issueId);
    expect(started?.statusCategory).toBe("started");
    expect(started?.completedAt).toBeUndefined();
    await move(status.done);
    const done = await getIssue(t, issueId);
    expect(done?.statusCategory).toBe("done");
    expect(done?.completedAt).toBeTypeOf("number");
    // Done → Canceled keeps the original completion time.
    await move(status.canceled);
    expect((await getIssue(t, issueId))?.completedAt).toBe(done?.completedAt);
    await move(status.review);
    expect((await getIssue(t, issueId))?.completedAt).toBeUndefined();

    const rows = (await activityOf(t, issueId)).filter((row) => row.type === "status_changed");
    expect(rows.map((row) => [row.from, row.to])).toEqual([
      ["Todo", "In Progress"],
      ["In Progress", "Done"],
      ["Done", "Canceled"],
      ["Canceled", "In Review"],
    ]);
  });

  it("puts a moved issue at the top of the new column, or between the given neighbours", async () => {
    const { t, as, create, status } = await setUp();
    const ids: Id<"issues">[] = [];
    for (const title of ["A", "B", "C"])
      ids.push((await create(title, { statusId: status.started })).issueId);
    // Created at the top each time: column order is C, B, A.
    const order = async () =>
      (await as.query(api.issues.listBySpace, { spaceId: (await getIssue(t, ids[0]!))!.spaceId! }))
        .filter((issue) => issue.statusId === status.started)
        .map((issue) => issue.title);
    expect(await order()).toEqual(["C", "B", "A"]);

    const { issueId: d } = await create("D");
    await as.mutation(api.issues.move, { issueId: d, statusId: status.started });
    expect(await order()).toEqual(["D", "C", "B", "A"]);
    await as.mutation(api.issues.move, { issueId: d, statusId: status.started, afterId: ids[1] }); // after B
    expect(await order()).toEqual(["C", "B", "D", "A"]);
    await as.mutation(api.issues.move, { issueId: d, statusId: status.started, beforeId: ids[2] }); // before C
    expect(await order()).toEqual(["D", "C", "B", "A"]);
    await as.mutation(api.issues.move, { issueId: d, statusId: status.started, afterId: ids[0] }); // after A (last)
    expect(await order()).toEqual(["C", "B", "A", "D"]);
    // Reordering inside a column writes no activity row.
    expect((await activityOf(t, d)).map((row) => row.type)).toEqual(["created", "status_changed"]);
  });

  it("renumbers the column when the gap between neighbours drops below 1e-9", async () => {
    const { t, as, create, status } = await setUp();
    const a = await create("A", { statusId: status.review });
    const b = await create("B", { statusId: status.review });
    const c = await create("C", { statusId: status.review });
    // Squeeze A and B together: B at 5, A at 5 + MIN_GAP / 2.
    await t.run(async (ctx) => {
      await ctx.db.patch("issues", c.issueId, { sortOrder: 1 });
      await ctx.db.patch("issues", b.issueId, { sortOrder: 5 });
      await ctx.db.patch("issues", a.issueId, { sortOrder: 5 + MIN_GAP / 2 });
    });
    const { issueId: d } = await create("D");
    await as.mutation(api.issues.move, {
      issueId: d,
      statusId: status.review,
      afterId: b.issueId,
      beforeId: a.issueId,
    });
    const rows = await t.run((ctx) =>
      Promise.all([c, b, { issueId: d }, a].map((row) => ctx.db.get("issues", row.issueId))),
    );
    expect(rows.map((row) => row!.sortOrder)).toEqual([1, 2, 3, 4]);
  });

  it("places by neighbours exactly like the whole-column rule, ties and foreign anchors included", async () => {
    // The rule as it was written over the whole column (before placeInColumn read only neighbours).
    type Row = { _id: Id<"issues">; sortOrder: number };
    const reference = (
      others: Row[],
      placement: { afterId?: Id<"issues">; beforeId?: Id<"issues"> },
    ) => {
      let index = -1;
      if (placement.afterId) {
        const at = others.findIndex((row) => row._id === placement.afterId);
        if (at >= 0) index = at + 1;
      }
      if (index < 0 && placement.beforeId)
        index = others.findIndex((row) => row._id === placement.beforeId);
      if (index < 0) index = 0;
      const above = others[index - 1];
      const below = others[index];
      if (!above && !below) return 1;
      if (!above) return below!.sortOrder - 1;
      if (!below) return above.sortOrder + 1;
      const mid = (above.sortOrder + below.sortOrder) / 2;
      if (
        below.sortOrder - above.sortOrder >= MIN_GAP &&
        mid > above.sortOrder &&
        mid < below.sortOrder
      )
        return mid;
      return { renumberAt: index + 1 };
    };

    // Column: A=1, B=4, C=4 (a tie), D=7, E=9. Anchors: none, each of them, the moving issue itself,
    // and an issue in another column. Every pair, each on fresh data (some placements renumber), with
    // the moving issue coming from another column or reordered inside this one (between C and D).
    const anchors = ["A", "B", "C", "D", "E", "self", "elsewhere"] as const;
    for (const from of ["backlog", "inside"] as const) {
      for (const after of [undefined, ...anchors]) {
        for (const before of [undefined, ...anchors]) {
          const { t, as, create, status } = await setUp();
          const ids = new Map<string, Id<"issues">>();
          for (const title of ["A", "B", "C", "D", "E"])
            ids.set(title, (await create(title, { statusId: status.started })).issueId);
          ids.set(
            "self",
            (
              await create("Moving", {
                statusId: from === "inside" ? status.started : status.backlog,
              })
            ).issueId,
          );
          ids.set("elsewhere", (await create("Elsewhere", { statusId: status.review })).issueId);
          const others = await t.run(async (ctx) => {
            for (const [title, sortOrder] of [
              ["A", 1],
              ["B", 4],
              ["C", 4],
              ["D", 7],
              ["E", 9],
              ["self", 5.5],
            ] as const) {
              await ctx.db.patch("issues", ids.get(title)!, { sortOrder });
            }
            const spaceId = (await ctx.db.get("issues", ids.get("A")!))!.spaceId!;
            const column = await ctx.db
              .query("issues")
              .withIndex("by_space_and_status", (q) =>
                q.eq("spaceId", spaceId).eq("statusId", status.started),
              )
              .collect();
            return column.filter((row) => row._id !== ids.get("self"));
          });
          const placement = {
            ...(after ? { afterId: ids.get(after)! } : {}),
            ...(before ? { beforeId: ids.get(before)! } : {}),
          };
          const expected = reference(others, placement);
          await as.mutation(api.issues.move, {
            issueId: ids.get("self")!,
            statusId: status.started,
            ...placement,
          });
          const moved = (await getIssue(t, ids.get("self")!))!;
          expect([from, after, before, moved.sortOrder]).toEqual([
            from,
            after,
            before,
            typeof expected === "number" ? expected : expected.renumberAt,
          ]);
        }
      }
    }
  }, 30_000); // many randomised moves; ~1.5 s locally, ~6 s on a shared CI runner

  it("keeps working after many midpoint moves (repeated halving)", async () => {
    const { t, as, create, status } = await setUp();
    const top = await create("Top", { statusId: status.backlog });
    const bottom = await create("Bottom", { statusId: status.backlog });
    // Column: Bottom (top), Top. Keep inserting right after Bottom to halve the same gap.
    const inserted: Id<"issues">[] = [];
    for (let i = 0; i < 45; i++) {
      const { issueId } = await create(`Mid ${i}`);
      await as.mutation(api.issues.move, {
        issueId,
        statusId: status.backlog,
        afterId: bottom.issueId,
      });
      inserted.push(issueId);
    }
    const column = (
      await as.query(api.issues.listBySpace, {
        spaceId: (await getIssue(t, top.issueId))!.spaceId!,
      })
    ).filter((issue) => issue.statusId === status.backlog);
    const orders = column.map((issue) => issue.sortOrder);
    expect([...orders].sort((x, y) => x - y)).toEqual(orders);
    expect(new Set(orders).size).toBe(orders.length);
    expect(column[0]!._id).toBe(bottom.issueId);
    expect(column[1]!._id).toBe(inserted[inserted.length - 1]);
    expect(column[column.length - 1]!._id).toBe(top.issueId);
  });

  it("rejects statuses from another workspace", async () => {
    const { t, as, create } = await setUp();
    const { issueId } = await create("Mine");
    const foreign = await t.run(async (ctx) => {
      const workspaceId = await ctx.db.insert("workspaces", {
        name: "Other",
        slug: "other",
        createdBy: "x",
      });
      return ctx.db.insert("statuses", {
        workspaceId,
        name: "Done",
        category: "done",
        order: 0,
        color: "red",
      });
    });
    await expect(as.mutation(api.issues.move, { issueId, statusId: foreign })).rejects.toThrow(
      /not found/,
    );
  });
});

describe("issues.listBySpace / listMine / get / remove", () => {
  it("orders by status then sortOrder and hides old done issues unless asked", async () => {
    const { t, as, create, status, spaceId } = await setUp();
    const old = await create("Old done", { statusId: status.done });
    await t.run((ctx) =>
      ctx.db.patch("issues", old.issueId, { completedAt: Date.now() - RECENT_DONE_MS - 1000 }),
    );
    await create("Recent done", { statusId: status.done });
    await create("Backlog item", { statusId: status.backlog });
    await create("Todo item");
    const titles = (await as.query(api.issues.listBySpace, { spaceId })).map(
      (issue) => issue.title,
    );
    expect(titles).toEqual(["Backlog item", "Todo item", "Recent done"]);
    const all = (await as.query(api.issues.listBySpace, { spaceId, includeDone: true })).map(
      (issue) => issue.title,
    );
    expect(all).toEqual(["Backlog item", "Todo item", "Recent done", "Old done"]);
  });

  it("keeps column order among recent done issues, and falls back to updatedAt without completedAt", async () => {
    const { t, as, create, status, spaceId } = await setUp();
    const first = await create("Done first", { statusId: status.done });
    const second = await create("Done second", { statusId: status.done });
    const undatedRecent = await create("Undated recent", { statusId: status.canceled });
    const undatedOld = await create("Undated old", { statusId: status.canceled });
    const long = Date.now() - RECENT_DONE_MS - 1000;
    await t.run(async (ctx) => {
      // completedAt order is the reverse of the column order: the list must follow sortOrder.
      await ctx.db.patch("issues", first.issueId, { sortOrder: 1, completedAt: Date.now() - 1000 });
      await ctx.db.patch("issues", second.issueId, {
        sortOrder: 2,
        completedAt: Date.now() - 5000,
      });
      await ctx.db.patch("issues", undatedRecent.issueId, { completedAt: undefined });
      await ctx.db.patch("issues", undatedOld.issueId, { completedAt: undefined, updatedAt: long });
    });
    const titles = (await as.query(api.issues.listBySpace, { spaceId })).map(
      (issue) => issue.title,
    );
    expect(titles).toEqual(["Done first", "Done second", "Undated recent"]);
  });

  it("leaves what only the issue page shows out of list rows", async () => {
    const { as, create, spaceId, memberId } = await setUp();
    const { key } = await create("Described", {
      description: "A long description",
      assigneeId: memberId,
    });
    const [row] = await as.query(api.issues.listBySpace, { spaceId });
    expect(row).toMatchObject({ key, title: "Described" });
    // Every field is sent again for every issue in the list when one of them changes: add one only if lists show it.
    expect(Object.keys(row!).sort()).toEqual([
      "_id",
      "assigneeId",
      "key",
      "labelIds",
      "priority",
      "sortOrder",
      "spaceId",
      "statusCategory",
      "statusId",
      "title",
      "updatedAt",
    ]);
    const [mine] = await as.query(api.issues.listMine, {});
    expect(mine).toEqual(row);
    const page = await as.query(api.issues.get, { key });
    expect(page!.issue).toMatchObject({ description: "A long description", creatorId: memberId });
  });

  it("lists my open issues", async () => {
    const { t, as, create, status, memberId, partnerId } = await setUp();
    await create("Mine todo", { assigneeId: memberId });
    await create("Mine done", { assigneeId: memberId, statusId: status.done });
    await create("Mine backlog", { assigneeId: memberId, statusId: status.backlog });
    await create("Theirs", { assigneeId: partnerId });
    await create("Mine review", { assigneeId: memberId, statusId: status.review });
    const mine = (await as.query(api.issues.listMine, {})).map((issue) => issue.title).sort();
    expect(mine).toEqual(["Mine review", "Mine todo"]);
    const theirs = await t.withIdentity(partner).query(api.issues.listMine, {});
    expect(theirs.map((issue) => issue.title)).toEqual(["Theirs"]);
  });

  it("gets an issue with sub-issues, comments and activity", async () => {
    const { as, create } = await setUp();
    const parent = await create("Parent");
    await create("Child", { parentId: parent.issueId });
    await as.mutation(api.comments.add, { issueId: parent.issueId, body: "First!" });
    const result = await as.query(api.issues.get, { key: parent.key });
    expect(result?.subIssues.map((issue) => issue.title)).toEqual(["Child"]);
    expect(result?.comments.map((comment) => [comment.body, comment.via])).toEqual([
      ["First!", "app"],
    ]);
    expect(result?.activity.map((row) => row.type)).toEqual(["created", "commented"]);
    const child = await as.query(api.issues.get, { key: "PAN-2" });
    expect(child?.parent?.key).toBe("PAN-1");
    expect(await as.query(api.issues.get, { key: "PAN-99" })).toBeNull();
  });

  it("removes an issue with its comments, activity and sub-issues", async () => {
    const { t, as, create } = await setUp();
    const parent = await create("Parent");
    const child = await create("Child", { parentId: parent.issueId });
    const other = await create("Other");
    await as.mutation(api.comments.add, { issueId: child.issueId, body: "On the child" });
    await as.mutation(api.issues.remove, { issueId: parent.issueId });
    const left = await t.run(async (ctx) => ({
      issues: (await ctx.db.query("issues").collect()).map((issue) => issue._id),
      comments: await ctx.db.query("comments").collect(),
      activity: (await ctx.db.query("activity").collect()).map((row) => row.issueId),
    }));
    expect(left.issues).toEqual([other.issueId]);
    expect(left.comments).toEqual([]);
    expect(left.activity).toEqual([other.issueId]);
  });

  it("removes several in one call, and only what the caller's workspace has", async () => {
    const { t, as, create } = await setUp();
    const parent = await create("Parent");
    const child = await create("Child", { parentId: parent.issueId });
    const other = await create("Other");
    const stays = await create("Stays");
    const foreign = await t.run(async (ctx) => {
      const { _id, _creationTime, ...issue } = (await ctx.db.get("issues", stays.issueId))!;
      const elsewhere = await ctx.db.insert("workspaces", {
        name: "Other",
        slug: "other",
        createdBy: "stranger",
      });
      return await ctx.db.insert("issues", { ...issue, workspaceId: elsewhere });
    });
    // The child goes with its parent. Named as well, it's gone already.
    const issueIds = [parent.issueId, child.issueId, foreign, other.issueId];
    expect(await as.mutation(api.issues.removeMany, { issueIds })).toEqual({
      deleted: [parent.issueId, other.issueId],
      left: [],
    });
    await t.run(async (ctx) => {
      const left = (await ctx.db.query("issues").collect()).map((issue) => issue._id);
      expect(left).toEqual([stays.issueId, foreign]);
    });
    await expect(t.mutation(api.issues.removeMany, { issueIds })).rejects.toThrow();
  });

  it("stops before one call gets too big, and always gets on", async () => {
    const { t, as, create, workspaceId } = await setUp();
    const made = [];
    for (let n = 0; n < 4; n++) {
      const { issueId } = await create(`Long ${n}`);
      for (let i = 0; i < 3; i++)
        await as.mutation(api.comments.add, { issueId, body: "x".repeat(1000) });
      made.push(issueId);
    }
    const remove = (issueIds: Id<"issues">[], budget: object) =>
      t.run((ctx) => deleteIssues(ctx, workspaceId, issueIds, { ...DELETE_BUDGET, ...budget }));
    // Two of them are over 5,000 characters.
    const first = await remove(made, { characters: 5000 });
    expect(first).toEqual({ deleted: made.slice(0, 2), left: made.slice(2) });
    expect(await remove(first.left, { rows: 1 })).toEqual({ deleted: [made[2]], left: [made[3]] });
    expect(await remove(made, { issues: 1 })).toEqual({ deleted: [], left: made.slice(1) });
    expect(await remove(made, {})).toEqual({ deleted: [made[3]], left: [] });
  });

  it("searches titles, with an exact key match first", async () => {
    const { as, create, spaceId } = await setUp();
    await create("Fix login redirect");
    await create("Login page copy");
    await create("Unrelated");
    for (let i = 4; i <= 11; i++) await create(`Filler ${i}`);
    const twelve = await create("Mentions login too");

    const byTitle = (await as.query(api.issues.search, { text: "login" }))
      .map((issue) => issue.title)
      .sort();
    expect(byTitle).toEqual(["Fix login redirect", "Login page copy", "Mentions login too"]);

    // An exact key comes first, even when its title doesn't match the text.
    const byKey = await as.query(api.issues.search, { text: "pan-3" });
    expect(byKey[0]).toMatchObject({ key: "PAN-3", title: "Unrelated" });
    expect(byKey[0]).not.toHaveProperty("description");

    // A bare number is a key in every space.
    const byNumber = await as.query(api.issues.search, { text: "12" });
    expect(byNumber[0]?.key).toBe(twelve.key);

    expect(await as.query(api.issues.search, { text: "   " })).toEqual([]);
    expect(await as.query(api.issues.search, { text: "PAN-99" })).toEqual([]);
    const scoped = await as.query(api.issues.search, { text: "login", spaceId });
    expect(scoped).toHaveLength(3);
  });

  it("keeps every function inside the caller's workspace", async () => {
    const { t, create } = await setUp();
    const { issueId } = await create("Private");
    const stranger = { subject: "stranger" };
    await t.run(async (ctx) => {
      const workspaceId = await ctx.db.insert("workspaces", {
        name: "Other",
        slug: "other",
        createdBy: "stranger",
      });
      await ctx.db.insert("members", {
        workspaceId,
        userId: "stranger",
        displayName: "S",
        role: "owner",
      });
    });
    const them = t.withIdentity(stranger);
    await expect(them.mutation(api.issues.update, { issueId, title: "Mine" })).rejects.toThrow(
      /not found/,
    );
    await expect(them.mutation(api.issues.remove, { issueId })).rejects.toThrow(/not found/);
    await expect(them.mutation(api.comments.add, { issueId, body: "hi" })).rejects.toThrow(
      /not found/,
    );
    expect(await them.query(api.issues.get, { key: "PAN-1" })).toBeNull();
    expect(await them.query(api.issues.search, { text: "PAN-1" })).toEqual([]);
    expect(await them.query(api.issues.search, { text: "Private" })).toEqual([]);
  });
});

describe("comments", () => {
  it("adds with an activity row and updatedAt; only the author edits or removes", async () => {
    const { t, as, create } = await setUp();
    const { issueId } = await create("Talk");
    const before = (await getIssue(t, issueId))!.updatedAt;
    vi.useFakeTimers({ now: Date.now() + 1000 });
    const commentId = await as.mutation(api.comments.add, { issueId, body: "Hello" });
    expect((await getIssue(t, issueId))!.updatedAt).toBeGreaterThan(before);
    await expect(as.mutation(api.comments.add, { issueId, body: "   " })).rejects.toThrow(
      /Write something/,
    );

    const them = t.withIdentity(partner);
    await expect(them.mutation(api.comments.edit, { commentId, body: "Hijack" })).rejects.toThrow(
      /Only the author/,
    );
    await expect(them.mutation(api.comments.remove, { commentId })).rejects.toThrow(
      /Only the author/,
    );

    await as.mutation(api.comments.edit, { commentId, body: "Hello again" });
    const edited = await t.run((ctx) => ctx.db.get("comments", commentId));
    expect(edited).toMatchObject({ body: "Hello again" });
    expect(edited?.editedAt).toBeTypeOf("number");
    await as.mutation(api.comments.remove, { commentId });
    expect(await t.run((ctx) => ctx.db.get("comments", commentId))).toBeNull();
  });
});
