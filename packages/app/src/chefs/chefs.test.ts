import type { Doc, Id } from "@pantry/backend/dataModel";
import {
  chefHealth,
  FAILING_MS,
  QUIET_CHEF_MS,
  STALE_RUN_MS,
  type Chef,
  type ChefSigns,
} from "@pantry/backend/rules";
import { describe, expect, it } from "vitest";
import { assignees, personOf } from "../lib/people";
import { issueFlag } from "./issue-flags";
import { needsYou, type Inbox } from "./needs-you";
import {
  chefCommands,
  chefPrompt,
  chefServerName,
  chefTokenVar,
  JOBS,
  permissions,
  readyLabel,
  setupTips,
  tokenFile,
} from "./setup";
import { chefStatus, looksAgain, moodOf } from "./status";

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
  const signs = (seen: Partial<ChefSigns> = {}): ChefSigns => ({
    checkedInAt: NOW - 60_000,
    seenAt: NOW - 60_000,
    looksAt: null,
    failingSince: null,
    ...seen,
  });
  const status = (runs: ReturnType<typeof run>[], chef = toast, agent = signs()) =>
    chefStatus(chef, { connected: true, ...agent, runs }, NOW);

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
    const never = signs({ checkedInAt: null, seenAt: null });
    expect(status([], toast, never).short).toBe("Not started");
    // Even when the command that starts it runs.
    expect(status([], toast, { ...never, seenAt: NOW }).short).toBe("Not started");
    expect(status([], toast, signs({ seenAt: NOW - 24 * 60 * 60_000 })).short).toBe("Off shift");
    const old = NOW - QUIET_CHEF_MS - 1;
    expect(status([], toast, signs({ checkedInAt: old, seenAt: old }))).toMatchObject({
      mood: "stuck",
      short: "Stopped",
    });
    // Nothing to do for days, but its loop still asks.
    expect(status([], toast, signs({ checkedInAt: old })).short).toBe("Off shift");
  });

  it("misses a chef soon after it should have looked for work", () => {
    const min = 60_000;
    // Told to ask again 8 minutes from its last sign: missed a few minutes after that.
    const asleep = (ago: number) =>
      chefHealth(signs({ seenAt: NOW - ago, looksAt: NOW - ago + 8 * min }), NOW);
    expect(asleep(14 * min)).toBe("running");
    expect(asleep(16 * min)).toBe("away");
    // At work, or on a schedule of its own: nothing to go by for a while.
    expect(chefHealth(signs({ seenAt: NOW - 50 * min }), NOW)).toBe("running");
    expect(chefHealth(signs({ seenAt: NOW - 61 * min }), NOW)).toBe("away");
  });

  it("says when a chef looks again, if that's long enough to wonder", () => {
    expect(looksAgain(signs({ looksAt: NOW + 6 * 60_000 }), NOW)).toBe(
      "It looks for work again in 6 min.",
    );
    for (const looksAt of [null, NOW - 60_000, NOW + 60_000])
      expect(looksAgain(signs({ looksAt }), NOW)).toBeNull();
  });

  it("tells an agent that can't work from one that just started", () => {
    const failing = (ms: number) => status([], toast, signs({ failingSince: NOW - ms }));
    expect(failing(60_000).short).toBe("Off shift");
    expect(failing(FAILING_MS + 1)).toMatchObject({ mood: "stuck", short: "Can't work" });
  });

  it("tells paused, unconnected and idle apart", () => {
    expect(status([]).short).toBe("Off shift");
    expect(status([], member("Toast", { pausedAt: 1 }) as Chef).short).toBe("Paused");
    expect(
      chefStatus(
        toast,
        { connected: false, ...signs({ checkedInAt: null, seenAt: null }), runs: [] },
        NOW,
      ).short,
    ).toBe("Not connected");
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
        { chefId: "Toast", checkedInAt: NOW, seenAt: NOW, looksAt: null, failingSince: null },
        {
          chefId: "Jam",
          checkedInAt: 1,
          seenAt: NOW - QUIET_CHEF_MS - 1,
          looksAt: null,
          failingSince: null,
        },
        {
          chefId: "Egg",
          checkedInAt: 1,
          seenAt: NOW,
          looksAt: null,
          failingSince: NOW - FAILING_MS - 1,
        },
      ],
    } as unknown as Inbox;
    expect(needsYou(inbox, NOW)).toMatchObject({
      count: 4,
      stopped: [
        { chefId: "Jam", health: "stopped" },
        { chefId: "Egg", health: "failing" },
      ],
    });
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
    const at = { origin: "https://pantry.example.com", token: "pan_secret" };
    const toast = { name: "Toast", does: "work" as const };

    it("keeps the token, connects, and starts the agent again only when there's work", () => {
      const { connect, run, again } = chefCommands("claude-code", toast, at);
      expect(connect.split("\n")).toEqual([
        "PANTRY_TOAST_TOKEN=pan_secret",
        '(umask 077; mkdir -p ~/.pantry; echo "$PANTRY_TOAST_TOKEN" > ~/.pantry/pantry.example.com-pantry-toast)',
        'claude mcp add --transport http pantry-toast https://pantry.example.com/api/mcp --header "Authorization: Bearer $PANTRY_TOAST_TOKEN"',
      ]);
      const [open, agent, wait, close] = run.split("\n");
      expect([open, close]).toEqual(["while true; do", "done"]);
      expect(agent).toMatch(/^ {2}claude -p '.*' --permission-mode acceptEdits --allowedTools '/);
      expect(agent).toContain("'mcp__pantry-toast,WebSearch,Bash(git *),");
      expect(wait).toBe(
        `  until NEXT=$(curl -sm 30 -X POST -H "Authorization: Bearer $PANTRY_TOAST_TOKEN" https://pantry.example.com/api/chef/work); [ "$NEXT" = work ]; do sleep "\${NEXT:-60}" || sleep 900; done`,
      );
      // Starting it again needs no secret: it's where the first time left it.
      expect(again).toBe(
        `PANTRY_TOAST_TOKEN=$(cat ~/.pantry/pantry.example.com-pantry-toast)\n\n${run}`,
      );
      expect(again).not.toContain("pan_secret");
    });

    it("clears the entry with the old token first, since Claude Code refuses a second one", () => {
      const { connect } = chefCommands("claude-code", toast, { ...at, renewed: true });
      expect(connect).toMatch(/claude mcp remove pantry-toast\nclaude mcp add /);
    });

    it("keeps chefs of two instances on one computer apart", () => {
      const local = "http://localhost:3218";
      expect(tokenFile("Toast", local)).toBe("~/.pantry/localhost-3218-pantry-toast");
      expect(tokenFile("Toast", at.origin)).not.toBe(tokenFile("Toast", local));
    });

    it("doesn't let a reviewer edit files", () => {
      const { run } = chefCommands("claude-code", { name: "Egg", does: "review" }, at);
      expect(run).not.toContain("acceptEdits");
      expect(run).toContain("mcp__pantry-egg,Bash(git *)");
    });

    it("sets up Codex and Cursor from the environment", () => {
      const codex = chefCommands("codex", toast, at);
      expect(codex.connect).toMatch(/^export PANTRY_TOAST_TOKEN=pan_secret\n/);
      expect(codex.connect).toMatch(/\ncodex mcp add pantry-toast .*PANTRY_TOAST_TOKEN$/);
      expect(codex.again).toMatch(/^export PANTRY_TOAST_TOKEN=\$\(cat /);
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

  describe("the tips next to it", () => {
    const at = "https://pantry.example.com";
    const toast = { name: "Toast" };
    const commands = (...args: Parameters<typeof setupTips>) =>
      setupTips(...args).flatMap((tip) => tip.command ?? []);

    it("starts with what has to happen before the command is pasted", () => {
      expect(commands("terminal", "claude-code", toast, at)).toEqual([
        "tmux new -s pantry-toast",
        "claude setup-token",
        "caffeinate -i",
      ]);
      // The other clients sign in their own way.
      expect(commands("terminal", "codex", toast, at)).not.toContain("claude setup-token");
      // Two chefs on one computer each get their own session.
      expect(commands("terminal", "codex", { name: "Egg" }, at)[0]).toBe("tmux new -s pantry-egg");
    });

    it("names what a scheduler has to allow, and where the token is for clients that read it", () => {
      const text = (client: "claude-code" | "codex") =>
        setupTips("schedule", client, toast, at)
          .map((tip) => tip.text)
          .join(" ");
      expect(text("claude-code")).toContain("`pantry-toast` MCP server");
      expect(text("claude-code")).not.toContain("PANTRY_TOAST_TOKEN");
      expect(text("codex")).toContain("`PANTRY_TOAST_TOKEN`");
      expect(text("codex")).toContain(`\`${tokenFile("Toast", at)}\``);
    });

    it("closes every backtick, since what's between them is shown as code", () => {
      const texts = (["claude-code", "codex", "cursor"] as const).flatMap((client) => [
        ...(["terminal", "schedule"] as const).flatMap((place) =>
          setupTips(place, client, toast, at).map((tip) => tip.text),
        ),
        permissions(client, "work"),
        permissions(client, "review"),
      ]);
      for (const text of texts) expect(text.split("`").length % 2, text).toBe(1);
    });

    it("doesn't say a reviewer may edit files", () => {
      expect(permissions("claude-code", "work")).toContain("edit files");
      expect(permissions("claude-code", "review")).not.toContain("edit files");
    });
  });
});
