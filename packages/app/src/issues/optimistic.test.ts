import { api } from "@pantry/backend/api";
import type { Doc } from "@pantry/backend/dataModel";
import { describe, expect, it } from "vitest";
import {
  optimisticApprove,
  optimisticCloseDecision,
  optimisticComment,
  optimisticMove,
  optimisticSendBack,
  optimisticUpdate,
  placeInColumn,
} from "./optimistic";
import { fakeStore, id, issue, me, other, statuses } from "./optimistic.fixtures";

function setUp() {
  const store = fakeStore();
  const list = [
    issue(1, "unstarted", 1, { assigneeId: me._id }),
    issue(2, "unstarted", 2),
    issue(3, "started", 1, { assigneeId: me._id }),
  ];
  store.setQuery(
    api.workspace.current,
    {},
    { me, statuses, members: [me, other], labels: [], spaces: [], projects: [] },
  );
  store.setQuery(api.issues.listBySpace, { spaceId: id<"spaces">("sp") }, list);
  store.setQuery(api.issues.listMine, {}, [list[2], list[0]]);
  store.setQuery(
    api.issues.get,
    { key: "PAN-1" },
    {
      issue: list[0],
      space: null,
      project: null,
      parent: null,
      subIssues: [],
      comments: [],
      activity: [],
      decisions: [],
      runs: [],
    },
  );
  const before = {
    list: store.getQuery(api.issues.listBySpace, { spaceId: id<"spaces">("sp") }),
    mine: store.getQuery(api.issues.listMine, {}),
  };
  return { store, list, before };
}

const keys = (issues: ReadonlyArray<{ key: string }> | undefined) => issues?.map((row) => row.key);

describe("optimistic updates", () => {
  it("moves an issue: new status, category, completedAt, top of the column, re-sorted", () => {
    const { store, before } = setUp();
    optimisticMove(store, { issueId: id("i-1"), statusId: id("s-done") }, 500);
    const list = store.getQuery(api.issues.listBySpace, { spaceId: id<"spaces">("sp") })!;
    expect(keys(list)).toEqual(["PAN-2", "PAN-3", "PAN-1"]);
    expect(list[2]).toMatchObject({
      statusId: "s-done",
      statusCategory: "done",
      completedAt: 500,
      updatedAt: 500,
      sortOrder: 1,
    });
    // My issues drops it (done isn't open); the issue page shows the new status.
    expect(keys(store.getQuery(api.issues.listMine, {}))).toEqual(["PAN-3"]);
    expect(store.getQuery(api.issues.get, { key: "PAN-1" })?.issue.statusCategory).toBe("done");
    // The originals were never touched (they're frozen; a write would have thrown).
    expect(before.list?.[0]?.statusCategory).toBe("unstarted");
    expect(keys(before.mine)).toEqual(["PAN-3", "PAN-1"]);
  });

  it("places a drop between neighbours, and reorders without bumping updatedAt", () => {
    const { store } = setUp();
    optimisticMove(
      store,
      { issueId: id("i-2"), statusId: id("s-unstarted"), beforeId: id("i-1") },
      500,
    );
    const list = store.getQuery(api.issues.listBySpace, { spaceId: id<"spaces">("sp") })!;
    expect(keys(list)).toEqual(["PAN-2", "PAN-1", "PAN-3"]);
    expect(list[0]).toMatchObject({ sortOrder: 0, updatedAt: 100 });
    expect(placeInColumn(list, { afterId: id("i-2") }, id("i-3"))).toBe(0.5);
  });

  it("updates priority and assignee everywhere, and keeps My issues in step", () => {
    const { store, before } = setUp();
    optimisticUpdate(store, { issueId: id("i-2"), priority: 1, assigneeId: me._id }, 600);
    const list = store.getQuery(api.issues.listBySpace, { spaceId: id<"spaces">("sp") })!;
    expect(list[1]).toMatchObject({ priority: 1, assigneeId: "m-me", updatedAt: 600 });
    expect(keys(store.getQuery(api.issues.listMine, {}))).toEqual(["PAN-2", "PAN-3", "PAN-1"]);

    optimisticUpdate(store, { issueId: id("i-1"), assigneeId: null, dueDate: "2026-11-30" }, 700);
    const page = store.getQuery(api.issues.get, { key: "PAN-1" })!;
    expect(page.issue.assigneeId).toBeUndefined();
    expect(page.issue.dueDate).toBe("2026-11-30");
    expect(keys(store.getQuery(api.issues.listMine, {}))).toEqual(["PAN-2", "PAN-3"]);
    expect(before.list?.[1]?.priority).toBe(0);
  });

  it("moves an issue and its sub-issues to another project", () => {
    const store = fakeStore();
    const parent = issue(1, "unstarted", 1, { projectId: id<"projects">("p-a") });
    const child = issue(2, "unstarted", 2, {
      projectId: id<"projects">("p-a"),
      parentId: parent._id,
    });
    store.setQuery(
      api.workspace.current,
      {},
      { me, statuses, members: [me], labels: [], spaces: [], projects: [] },
    );
    store.setQuery(api.issues.listBySpace, { spaceId: id<"spaces">("sp") }, [parent, child]);
    store.setQuery(
      api.issues.listBySpace,
      { spaceId: id<"spaces">("sp"), projectId: id<"projects">("p-a") },
      [parent, child],
    );
    optimisticUpdate(store, { issueId: parent._id, projectId: id("p-b") }, 900);
    const all = store.getQuery(api.issues.listBySpace, { spaceId: id<"spaces">("sp") })!;
    expect(all.map((row) => row.projectId)).toEqual(["p-b", "p-b"]);
    // The list narrowed to the old project drops both.
    expect(
      store.getQuery(api.issues.listBySpace, {
        spaceId: id<"spaces">("sp"),
        projectId: id<"projects">("p-a"),
      }),
    ).toEqual([]);
    optimisticUpdate(store, { issueId: parent._id, projectId: null }, 901);
    expect(
      store
        .getQuery(api.issues.listBySpace, { spaceId: id<"spaces">("sp") })!
        .map((row) => row.projectId),
    ).toEqual([undefined, undefined]);
    // A sub-issue can't take its own project: left for the server to refuse.
    optimisticUpdate(store, { issueId: child._id, projectId: id("p-c") }, 902);
    expect(
      store.getQuery(api.issues.listBySpace, { spaceId: id<"spaces">("sp") })![1]!.projectId,
    ).toBeUndefined();
  });

  it("edits the description on the issue page's copy only: list rows don't carry one", () => {
    const store = fakeStore();
    const full = issue(1, "unstarted", 1, { description: "Old" });
    const { description: _description, ...row } = full;
    store.setQuery(
      api.workspace.current,
      {},
      { me, statuses, members: [me], labels: [], spaces: [], projects: [] },
    );
    store.setQuery(api.issues.listBySpace, { spaceId: id<"spaces">("sp") }, [row]);
    store.setQuery(
      api.issues.get,
      { key: "PAN-1" },
      {
        issue: full,
        space: null,
        project: null,
        parent: null,
        subIssues: [],
        comments: [],
        activity: [],
        decisions: [],
        runs: [],
      },
    );
    optimisticUpdate(store, { issueId: full._id, description: "New", title: "Renamed" }, 950);
    expect(store.getQuery(api.issues.get, { key: "PAN-1" })!.issue).toMatchObject({
      description: "New",
      title: "Renamed",
    });
    const listed = store.getQuery(api.issues.listBySpace, { spaceId: id<"spaces">("sp") })![0]!;
    expect(listed).toMatchObject({ title: "Renamed", updatedAt: 950 });
    expect(listed).not.toHaveProperty("description");
  });

  it("adds a comment from me at the end of the thread", () => {
    const { store } = setUp();
    optimisticComment(store, { issueId: id("i-1"), body: "On it" }, 800, "optimistic-1");
    const page = store.getQuery(api.issues.get, { key: "PAN-1" })!;
    expect(page.comments).toEqual([
      {
        _id: "optimistic-1",
        _creationTime: 800,
        issueId: "i-1",
        authorId: "m-me",
        body: "On it",
        via: "app",
      },
    ]);
    expect(page.issue.updatedAt).toBe(800);
  });

  it("does nothing for issues it can't see", () => {
    const { store, before } = setUp();
    optimisticMove(store, { issueId: id("i-99"), statusId: id("s-done") });
    optimisticUpdate(store, { issueId: id("i-99"), priority: 2 });
    expect(store.getQuery(api.issues.listBySpace, { spaceId: id<"spaces">("sp") })).toBe(
      before.list,
    );
  });
});

describe("Needs you", () => {
  const space = { spaceId: id<"spaces">("sp") };
  const run = (n: number, extra: Partial<Doc<"runs">> = {}): Doc<"runs"> => ({
    _id: id(`r-${n}`),
    _creationTime: 0,
    workspaceId: id("w"),
    issueId: id(`i-${n}`),
    chefId: id("m-chef"),
    kind: "work",
    state: "running",
    updatedAt: 100,
    ...extra,
  });
  const question = (n: number, name: string): Doc<"decisions"> => ({
    _id: id(`d-${name}`),
    _creationTime: 0,
    workspaceId: id("w"),
    issueId: id(`i-${n}`),
    askedById: id("m-chef"),
    via: "mcp",
    forId: me._id,
    question: "Free or Pro?",
    options: [{ label: "Free" }, { label: "Pro" }],
    state: "open",
  });

  /** Two reviews (a chef merges the second), three questions on two issues, and a run its chef gave back. */
  function inbox({ withList = true } = {}) {
    const store = fakeStore();
    const list = [
      issue(1, "review", 1),
      issue(2, "review", 2, {
        run: { id: id("r-2"), chefId: id("m-chef"), kind: "review", state: "running" },
      }),
      issue(3, "started", 1, {
        openDecisions: 2,
        run: { id: id("r-3"), chefId: id("m-chef"), kind: "work", state: "waiting" },
      }),
      issue(4, "started", 2, { openDecisions: 1 }),
      issue(5, "started", 3, {
        run: { id: id("r-5"), chefId: id("m-chef"), kind: "work", state: "givenBack" },
      }),
    ];
    const at = (n: number) => list[n - 1]!;
    const review = (n: number, chefMerges: boolean) => ({
      issue: at(n),
      chefMerges,
      workerId: null,
      previewUrl: null,
      branch: null,
      links: [],
      summary: null,
      notes: null,
    });
    const decisions = [question(3, "a"), question(4, "b"), question(3, "c")];
    store.setQuery(
      api.workspace.current,
      {},
      { me, statuses, members: [me], labels: [], spaces: [], projects: [] },
    );
    store.setQuery(api.issues.listBySpace, space, list);
    if (withList)
      store.setQuery(
        api.inbox.waiting,
        {},
        {
          decisions: decisions.map((row) => ({ ...row, issue: at(Number(row.issueId.slice(2))) })),
          reviews: [review(1, false), review(2, true)],
        },
      );
    store.setQuery(api.inbox.count, {}, 5);
    store.setQuery(
      api.inbox.chefs,
      {},
      { runs: [{ ...run(5, { state: "givenBack" }), reason: "Why", issue: at(5) }], chefs: [] },
    );
    for (const n of [1, 2, 3])
      store.setQuery(
        api.issues.get,
        { key: `PAN-${n}` },
        {
          issue: at(n),
          space: null,
          project: null,
          parent: null,
          subIssues: [],
          comments: [],
          activity: [],
          decisions: decisions.filter((row) => row.issueId === `i-${n}`),
          runs: at(n).run ? [run(n, { kind: at(n).run!.kind, state: at(n).run!.state })] : [],
          hasReviewer: false,
          merging: n === 2 ? "chef" : "person",
          takers: [],
        },
      );
    return {
      store,
      page: (n: number) => store.getQuery(api.issues.get, { key: `PAN-${n}` })!,
      row: (n: number) =>
        store.getQuery(api.issues.listBySpace, space)!.find((row) => row._id === `i-${n}`)!,
      /** What's on the page, and the number in the sidebar without the runs, which it adds itself. */
      left: () => {
        const waiting = store.getQuery(api.inbox.waiting, {});
        return {
          reviews: waiting?.reviews.map((row) => row.issue.key),
          decisions: waiting?.decisions.map((row) => row._id),
          runs: store.getQuery(api.inbox.chefs, {})!.runs.map((row) => row.issue.key),
          number: store.getQuery(api.inbox.count, {}),
        };
      },
    };
  }
  const all = {
    reviews: ["PAN-1", "PAN-2"],
    decisions: ["d-a", "d-b", "d-c"],
    runs: ["PAN-5"],
    number: 5,
  };

  it("loses a review when the issue is moved on, from anywhere", () => {
    const { store, left } = inbox();
    expect(left()).toEqual(all);
    optimisticMove(store, { issueId: id("i-1"), statusId: id("s-done") });
    expect(left()).toEqual({ ...all, reviews: ["PAN-2"], number: 4 });
    // Convex runs an update again on top of every result that comes in before the answer: it counts once.
    optimisticMove(store, { issueId: id("i-1"), statusId: id("s-done") });
    expect(left().number).toBe(4);
  });

  it("works when Needs you is all that has the issue", () => {
    const { store, left } = inbox();
    store.setQuery(api.issues.listBySpace, space, []);
    store.setQuery(api.issues.get, { key: "PAN-1" }, null);
    optimisticMove(store, { issueId: id("i-1"), statusId: id("s-started") });
    expect(left()).toEqual({ ...all, reviews: ["PAN-2"], number: 4 });
  });

  it("never gets anything: an issue moved into review waits for the server to say whose it is", () => {
    const { store, left } = inbox();
    optimisticMove(store, { issueId: id("i-4"), statusId: id("s-review") });
    expect(left()).toEqual(all);
  });

  it("stays as it is when an issue only changes place in its column", () => {
    const { store, left } = inbox();
    optimisticMove(store, { issueId: id("i-1"), statusId: id("s-review"), afterId: id("i-2") });
    optimisticMove(store, { issueId: id("i-5"), statusId: id("s-started"), beforeId: id("i-3") });
    expect(left()).toEqual(all);
  });

  it("leaves the number alone when the list isn't there to look in", () => {
    const { store, left } = inbox({ withList: false });
    optimisticMove(store, { issueId: id("i-1"), statusId: id("s-done") });
    optimisticCloseDecision(store, id("d-a"), { optionIndex: 0 });
    expect(left()).toMatchObject({ reviews: undefined, number: 5 });
  });

  it("closing an issue drops its questions and its run, everywhere", () => {
    const { store, left, page, row } = inbox();
    optimisticMove(store, { issueId: id("i-3"), statusId: id("s-canceled") });
    expect(left()).toEqual({ ...all, decisions: ["d-b"], number: 3 });
    expect(page(3).decisions).toEqual([]);
    expect(row(3).run).toBeUndefined();
    expect(row(3).openDecisions).toBeUndefined();
    optimisticMove(store, { issueId: id("i-5"), statusId: id("s-canceled") });
    expect(left()).toMatchObject({ runs: [], number: 3 });
  });

  it("loses an approved review only when its chef merges it", () => {
    const { store, left, page, row } = inbox();
    optimisticApprove(store, { issueId: id("i-2"), merge: true }, 700);
    expect(left()).toEqual({ ...all, reviews: ["PAN-1"], number: 4 });
    // The review a chef was busy with is over, and the issue's page says who approved it.
    expect(page(2).issue).toMatchObject({
      review: { state: "accepted", round: 1, byId: me._id, merge: true },
      updatedAt: 700,
    });
    expect(page(2).issue.run).toBeUndefined();
    expect(row(2).review?.state).toBe("accepted");
    // A person merges this one, so it's still theirs to finish.
    optimisticApprove(store, { issueId: id("i-1"), merge: true });
    optimisticApprove(store, { issueId: id("i-1") });
    expect(left().reviews).toEqual(["PAN-1"]);
  });

  it("sends an issue back with the comment", () => {
    const { store, left, page } = inbox();
    optimisticSendBack(store, { issueId: id("i-2"), comment: "Not yet" }, 700);
    expect(left()).toEqual({ ...all, reviews: ["PAN-1"], number: 4 });
    expect(page(2).issue).toMatchObject({ statusCategory: "started", updatedAt: 700 });
    expect(page(2).issue.run).toBeUndefined();
    expect(page(2).comments).toMatchObject([{ body: "Not yet", authorId: me._id }]);
  });

  it("loses a question once it's answered, and the chef carries on after the last one", () => {
    const { store, left, page, row } = inbox();
    optimisticCloseDecision(store, id("d-a"), { optionIndex: 1, answer: "For now" }, 700);
    expect(left()).toEqual({ ...all, decisions: ["d-b", "d-c"], number: 4 });
    expect(page(3).decisions[0]).toMatchObject({
      state: "answered",
      optionIndex: 1,
      answer: "For now",
      closedById: me._id,
      closedAt: 700,
    });
    expect(row(3)).toMatchObject({ openDecisions: 1, run: { state: "waiting" } });

    optimisticCloseDecision(store, id("d-c"), undefined, 800);
    expect(left()).toEqual({ ...all, decisions: ["d-b"], number: 3 });
    // Withdrawn ones aren't on the page any more.
    expect(page(3).decisions.map((row) => row._id)).toEqual(["d-a"]);
    expect(page(3).runs[0]).toMatchObject({ state: "answered", updatedAt: 800 });
    expect(row(3)).toMatchObject({ run: { state: "answered" } });
    expect(row(3).openDecisions).toBeUndefined();
  });
});
