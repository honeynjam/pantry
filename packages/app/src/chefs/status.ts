import type { api } from "@pantry/backend/api";
import type { Doc } from "@pantry/backend/dataModel";
import { chefHealth, isStaleRun, type Chef, type ChefSigns } from "@pantry/backend/rules";
import type { ChefMood } from "@pantry/ui/lib/pantry-avatars";
import type { FunctionReturnType } from "convex/server";
import { timeAgo } from "../lib/format";

/** What a chef is doing, in words and as a mood for its eyes. Plain functions, so tests need no React. */

export type ChefActivity = FunctionReturnType<typeof api.chefs.list>[number];
type LiveRun = { state: string; updatedAt: number; issue: { key: string } };

export type ChefStatus = {
  mood: ChefMood;
  /** Short, for a sidebar row: "On WEB-42". */
  short: string;
  /** A sentence for its page. */
  long: string;
};

export function chefStatus(
  chef: Chef,
  activity: ({ connected: boolean; runs: readonly LiveRun[] } & ChefSigns) | undefined,
  now: number,
): ChefStatus {
  const runs = activity?.runs ?? [];
  const key = (run: LiveRun | undefined) => run?.issue.key ?? "";
  if (chef.chef.retiredAt !== undefined)
    return { mood: "off", short: "Retired", long: `Retired ${timeAgo(chef.chef.retiredAt, now)}.` };

  const stuck =
    runs.find((run) => run.state === "givenBack") ?? runs.find((run) => isStaleRun(run, now));
  const waiting = runs.find((run) => run.state === "waiting");
  const working = runs.find((run) => run.state === "running" || run.state === "answered");
  if (stuck)
    return stuck.state === "givenBack"
      ? {
          mood: "stuck",
          short: `Gave back ${key(stuck)}`,
          long: `Gave back ${key(stuck)}. Have a look at why.`,
        }
      : {
          mood: "stuck",
          short: "Gone quiet",
          long: `No sign of life on ${key(stuck)} since ${timeAgo(stuck.updatedAt, now)}.`,
        };
  if (waiting)
    return {
      mood: "asking",
      short: "Needs an answer",
      long: `Waiting for an answer on ${key(waiting)}.`,
    };
  if (working)
    return {
      mood: "working",
      short: `On ${key(working)}`,
      long: `${chef.chef.does === "review" ? "Reviewing" : "Working on"} ${key(working)}.`,
    };
  if (chef.chef.pausedAt !== undefined)
    return {
      mood: "off",
      short: "Paused",
      long: "Paused. It takes nothing new until you resume it.",
    };
  if (!activity) return { mood: "off", short: "Off shift", long: "Off shift." };
  const seen = activity.seenAt === null ? "" : timeAgo(activity.seenAt, now);
  switch (chefHealth(activity, now)) {
    // A token alone says nothing: only a check-in shows that an agent really runs.
    case "new":
      return {
        mood: "off",
        short: activity.connected ? "Not started" : "Not connected",
        long: "Not started yet: no agent has checked in.",
      };
    case "stopped":
      return {
        mood: "stuck",
        short: "Stopped",
        long: `Last seen ${seen}, so it has probably stopped.`,
      };
    case "failing":
      return {
        mood: "stuck",
        short: "Can't work",
        long: "Its agent starts but doesn't check in. Its terminal says why.",
      };
    case "away":
    case "running":
      return { mood: "off", short: "Off shift", long: `Off shift. Last seen ${seen}.` };
  }
}

/** When a chef looks for work next, if that's long enough to wonder why nothing happens. */
export function looksAgain({ looksAt }: ChefSigns, now: number): string | null {
  return looksAt !== null && looksAt - now > 90_000
    ? `It looks for work again ${timeAgo(looksAt, now)}`
    : null;
}

/** The mood of an issue's chef, from the marker lists carry. A quiet run only shows on the issue itself. */
export function moodOf(issue: Pick<Doc<"issues">, "run" | "assigneeId">): ChefMood | undefined {
  if (!issue.run) return undefined;
  if (issue.run.state === "givenBack") return "stuck";
  if (issue.run.kind === "review") return undefined;
  return issue.run.state === "waiting" ? "asking" : "working";
}
