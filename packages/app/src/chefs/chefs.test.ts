import type { Doc, Id } from "@pantry/backend/dataModel";
import { STALE_RUN_MS, type Chef } from "@pantry/backend/rules";
import { describe, expect, it } from "vitest";
import { assignees, personOf } from "../lib/people";
import { issueFlag } from "./issue-flags";
import { needsYou, type Inbox } from "./needs-you";
import { chefPrompt, chefServerName, chefTokenVar, JOBS } from "./setup";
import { chefStatus, moodOf } from "./status";

const NOW = 1_800_000_000_000;
const id = <T extends "members" | "spaces" | "runs">(value: string) => value as Id<T>;

function member(name: string, chef?: Partial<Chef["chef"]>): Doc<"members"> {
  return {
    _id: id<"members">(name),
    _creationTime: 0,
    workspaceId: "w" as Id<"workspaces">,
    displayName: name,
    role: "member",
    ...(chef
      ? {
          chef: {
            job: "Dev chef",
            does: "work",
            avatar: { shape: "toast", color: "blue", expression: "dots" },
            ownerId: id<"members">("Kris"),
            limit: 1,
            ...chef,
          },
        }
      : { userId: name }),
  };
}
const run = (state: string, key = "WEB-1", updatedAt = NOW) => ({
  state,
  updatedAt,
  issue: { key },
});

describe("chefStatus", () => {
  const toast = member("Toast", {}) as Chef;
  const status = (runs: ReturnType<typeof run>[], chef = toast) =>
    chefStatus(chef, { connected: true, lastUsedAt: null, runs }, NOW);

  it("puts what needs a person before what it's working on", () => {
    expect(status([run("running")])).toMatchObject({ mood: "working", short: "On WEB-1" });
    expect(status([run("running"), run("waiting", "WEB-2")]).mood).toBe("asking");
    expect(status([run("running"), run("waiting"), run("givenBack", "WEB-3")])).toMatchObject({
      mood: "stuck",
      short: "Gave back WEB-3",
    });
  });

  it("calls a quiet run stuck, but not one waiting for an answer", () => {
    const old = NOW - STALE_RUN_MS - 1;
    expect(status([run("running", "WEB-1", old)]).short).toBe("Gone quiet");
    expect(status([run("waiting", "WEB-1", old)]).mood).toBe("asking");
  });

  it("tells paused, unconnected and idle apart", () => {
    expect(status([]).short).toBe("Off shift");
    expect(status([], member("Toast", { pausedAt: 1 }) as Chef).short).toBe("Paused");
    expect(chefStatus(toast, { connected: false, lastUsedAt: null, runs: [] }, NOW).short).toBe(
      "Not connected",
    );
  });
});

describe("on lists", () => {
  it("shows one flag, and nothing on ordinary issues", () => {
    const marker = { id: id<"runs">("r"), chefId: id<"members">("Toast"), kind: "work" as const };
    expect(issueFlag({})).toBeNull();
    expect(issueFlag({ run: { ...marker, state: "running" } })).toBeNull();
    expect(issueFlag({ openDecisions: 1, run: { ...marker, state: "waiting" } })?.label).toBe(
      "Needs an answer",
    );
    expect(issueFlag({ run: { ...marker, state: "givenBack" } })?.label).toBe("Given back");
    expect(moodOf({ run: { ...marker, state: "waiting" } })).toBe("asking");
    expect(moodOf({})).toBeUndefined();
  });

  it("offers people, then the chefs that work in the space", () => {
    const members = [
      member("Toast", {}),
      member("Kris"),
      member("Egg", { does: "review" }),
      member("Old", { retiredAt: 1 }),
      member("Jam", {}),
    ];
    const chefSpaces = ["Toast", "Egg", "Old"].map((name) => ({
      chefId: id<"members">(name),
      spaceId: id<"spaces">("web"),
    }));
    const names = (spaceId?: string) =>
      assignees(members, chefSpaces, spaceId ? id<"spaces">(spaceId) : undefined).map(
        (row) => row.displayName,
      );
    expect(names("web")).toEqual(["Kris", "Toast"]);
    // Jam works nowhere, so there's nothing it could be given. With chefs off, that's all of them.
    expect(names()).toEqual(["Kris", "Toast"]);
    expect(assignees(members, []).map((row) => row.displayName)).toEqual(["Kris"]);
    expect(personOf(members[0])).toMatchObject({ name: "Toast", chef: { shape: "toast" } });
    expect(personOf(undefined)).toEqual({ name: "?" });
  });
});

describe("needsYou", () => {
  it("counts a live run only once it has gone quiet", () => {
    const inbox = {
      decisions: [],
      reviews: [],
      runs: [
        run("running"),
        run("running", "WEB-2", NOW - STALE_RUN_MS - 1),
        run("givenBack", "WEB-3"),
      ],
    } as unknown as Inbox;
    expect(needsYou(inbox, NOW)).toMatchObject({ count: 2 });
    expect(needsYou(inbox, NOW).stuck.map((row) => row.issue.key)).toEqual(["WEB-2", "WEB-3"]);
  });
});

describe("setting a chef up", () => {
  it("gives every chef its own MCP entry and variable", () => {
    expect(chefServerName("Toast")).toBe("pantry-toast");
    expect(chefServerName("Crème Brûlée #2")).toBe("pantry-creme-brulee-2");
    expect(chefServerName("🍞")).toBe("pantry-chef");
    expect(chefTokenVar("Toast 2")).toBe("PANTRY_TOAST_2_TOKEN");
  });

  it("tells workers and reviewers how to start, finish and what never to do", () => {
    const work = chefPrompt({ name: "Toast", job: "Dev chef", does: "work" });
    expect(work).toMatch(/`pantry-toast`.*check_in/);
    for (const word of ["claim_issue", "update_run", "ask_decision", "hand_over", "release_issue"])
      expect(work).toContain(word);
    expect(work).toMatch(/Nobody reads your replies/);
    expect(work).toMatch(/Unless `merging` says so, never merge, deploy or publish/);
    const review = chefPrompt({ name: "Egg", job: "Reviewer", does: "review" });
    expect(review).toContain("review_issue");
    expect(review).not.toContain("hand_over");
    expect(JOBS.filter((job) => job.does === "review")).toHaveLength(1);
  });
});
