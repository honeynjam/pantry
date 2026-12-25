"use client";

import { api } from "@pantry/backend/api";
import { isStaleRun } from "@pantry/backend/rules";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useNow } from "./use-now";

export type Inbox = FunctionReturnType<typeof api.inbox.list>;

/** The parts of the inbox that need me now: a live run counts only once it has gone quiet. */
export function needsYou(inbox: Inbox, now: number) {
  const stuck = inbox.runs.filter((run) => run.state === "givenBack" || isStaleRun(run, now));
  return {
    decisions: inbox.decisions,
    reviews: inbox.reviews,
    stuck,
    count: inbox.decisions.length + inbox.reviews.length + stuck.length,
  };
}

/** One subscription, shared by the sidebar's count and the page. */
export function useNeedsYou() {
  const inbox = useQuery(api.inbox.list);
  const now = useNow();
  return inbox === undefined ? undefined : needsYou(inbox, now);
}
