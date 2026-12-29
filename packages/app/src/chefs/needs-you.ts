"use client";

import type { api } from "@pantry/backend/api";
import { chefHealth, isStaleRun } from "@pantry/backend/rules";
import type { FunctionReturnType } from "convex/server";
import { useKeptQuery } from "../use-kept-query";
import { useNow } from "./use-now";

export type Inbox = FunctionReturnType<typeof api.inbox.list>;

/** The parts of the inbox that need me now: a live run and a chef count only once they have gone quiet. */
export function needsYou(inbox: Inbox, now: number) {
  const stuck = inbox.runs.filter((run) => run.state === "givenBack" || isStaleRun(run, now));
  const stopped = inbox.chefs.flatMap((chef) => {
    const health = chefHealth(chef, now);
    return health === "stopped" || health === "failing" ? [{ ...chef, health }] : [];
  });
  return {
    decisions: inbox.decisions,
    reviews: inbox.reviews,
    stuck,
    stopped,
    count: inbox.decisions.length + inbox.reviews.length + stuck.length + stopped.length,
  };
}

/** One subscription, shared by the sidebar's count and the page. */
export function useNeedsYou() {
  const inbox = useKeptQuery("inbox");
  const now = useNow();
  return inbox === undefined ? undefined : needsYou(inbox, now);
}
