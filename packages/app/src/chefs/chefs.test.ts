import type { Doc, Id } from "@pantry/backend/dataModel";
import { QUIET_CHEF_MS, STALE_RUN_MS, type Chef } from "@pantry/backend/rules";
import { describe, expect, it } from "vitest";
import { assignees, personOf } from "../lib/people";
import { issueFlag } from "./issue-flags";
import { needsYou, type Inbox } from "./needs-you";
import { chefCommands, chefPrompt, chefServerName, chefTokenVar, JOBS, readyLabel } from "./setup";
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
  const status = (
    runs: ReturnType<typeof run>[],
    chef = toast,
    checkedInAt: number | null = NOW - 60_000,
  ) => chefStatus(chef, { connected: true, checkedInAt, runs }, NOW);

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

  it("never says a chef works before its agent checked in, and says so when it stopped", () => {
    // A token alone, or an agent that connected but wasn't allowed to do anything, looks like this.
    expect(status([], toast, null).short).toBe("Not started");
    expect(status([], toast, NOW - 24 * 60 * 60_000).short).toBe("Off shift");
    expect(status([], toast, NOW - QUIET_CHEF_MS - 1)).toMatchObject({
      mood: "stuck",
      short: "Stopped",
    });
  });

  it("tells paused, unconnected and idle apart", () => {
    expect(status([]).short).toBe("Off shift");
    expect(status([], member("Toast", { pausedAt: 1 }) as Chef).short).toBe("Paused");
    expect(chefStatus(toast, { connected: false, checkedInAt: null, runs: [] }, NOW).short).toBe(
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
      chefs: [
        { chefId: "Toast", checkedInAt: NOW - 60_000 },
        { chefId: "Jam", checkedInAt: NOW - QUIET_CHEF_MS - 1 },
      ],
    } as unknown as Inbox;
    expect(needsYou(inbox, NOW)).toMatchObject({ count: 3, stopped: [{ chefId: "Jam" }] });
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

  it("starts an agent with one paragraph: where to check in, and what never to do", () => {
    const work = chefPrompt({ name: "Toast", does: "work" });
    expect(work).toMatch(/check_in on the pantry-toast MCP server.*rules/);
    expect(work).toMatch(/Never push to the main branch.*unless check_in says/);
    expect(work).not.toContain("\n");
    expect(chefPrompt({ name: "Egg", does: "review" })).toMatch(
      /Never push, merge, deploy or change/,
    );
    expect(JOBS.filter((job) => job.does === "review")).toHaveLength(1);
  });

  it("gives each kind of work its own label", () => {
    const job = (id: string) => JOBS.find((row) => row.id === id)!;
    expect(readyLabel(job("dev"))).toBe("Ready for chefs");
    expect(readyLabel(job("marketing"))).toBe("Ready for marketing");
    expect(readyLabel(job("custom"), " Support ")).toBe("Ready for support");
    expect(readyLabel(job("custom"), "")).toBe("Ready for chefs");
    // Label names have a limit.
    expect(readyLabel(job("custom"), "x".repeat(40)).length).toBeLessThanOrEqual(40);
  });

  describe("the command to paste", () => {
    const at = { url: "https://pantry.example.com/api/mcp", token: "pan_secret" };
    const toast = { name: "Toast", does: "work" as const };

    it("connects, lets the agent work with nobody there, and never overlaps with itself", () => {
      const { connect, run } = chefCommands("claude-code", toast, at);
      expect(connect).toBe(
        'claude mcp add --transport http pantry-toast https://pantry.example.com/api/mcp --header "Authorization: Bearer pan_secret"',
      );
      expect(run).toMatch(/^while true; do\n {2}claude -p '.*'\n {2}sleep 1800\ndone$/);
      expect(run).toContain("--permission-mode acceptEdits");
      expect(run).toContain("'mcp__pantry-toast,WebSearch,Bash(git *),");
      expect(run).not.toContain("pan_secret");
    });

    it("doesn't let a reviewer edit files", () => {
      const { run } = chefCommands("claude-code", { name: "Egg", does: "review" }, at);
      expect(run).not.toContain("acceptEdits");
      expect(run).toContain("mcp__pantry-egg,Bash(git *)");
    });

    it("sets up Codex and Cursor from the environment", () => {
      const codex = chefCommands("codex", toast, at);
      expect(codex.connect).toMatch(
        /^export PANTRY_TOAST_TOKEN=pan_secret\ncodex mcp add pantry-toast /,
      );
      expect(codex.run).toContain("--sandbox workspace-write");
      const cursor = chefCommands("cursor", toast, at);
      expect(cursor.file).toMatchObject({ path: ".cursor/mcp.json" });
      expect(cursor.file!.text).not.toContain("pan_secret");
      expect(cursor.run).toContain("cursor-agent -p");
    });

    it("survives any name in a shell", () => {
      const { run } = chefCommands("claude-code", { name: "Chef's $(rm) `x`", does: "work" }, at);
      // Single quotes: nothing inside runs, and the apostrophe closes, escapes and reopens them.
      expect(run).toContain("claude -p 'You are Chef'\\''s $(rm) `x`, a chef");
    });
  });
});
