"use client";

import type { api } from "@pantry/backend/api";
import { chefHealth, isStaleRun } from "@pantry/backend/rules";
import type { FunctionReturnType } from "convex/server";
import { useStable } from "../lib/stable";
import { useKeptQuery, useKeptResult } from "../use-kept-query";
import { useNow } from "./use-now";

export type Waiting = FunctionReturnType<typeof api.inbox.waiting>;
export type MyChefs = FunctionReturnType<typeof api.inbox.chefs>;

/** The parts of my chefs that need me now: a live run and a chef count only once they have gone quiet. */
export function inTrouble({ runs, chefs }: MyChefs, now: number) {
  return {
    stuck: runs.filter((run) => run.state === "givenBack" || isStaleRun(run, now)),
    stopped: chefs.flatMap((chef) => {
      const health = chefHealth(chef, now);
      return health === "stopped" || health === "failing" ? [{ ...chef, health }] : [];
    }),
  };
}

/** The number in the sidebar. What it counts is only loaded by the page (`useNeedsYou`). */
export function useNeedsYouCount(): number | undefined {
  const waiting = useKeptQuery("waiting");
  const chefs = useKeptQuery("myChefs");
  const now = useNow();
  if (waiting === undefined || chefs === undefined) return undefined;
  const { stuck, stopped } = inTrouble(chefs, now);
  return waiting + stuck.length + stopped.length;
}

/**
 * Everything on the Needs you page. It opens with what it showed last time, but only this page keeps that up to date:
 * when the sidebar's number says something else is waiting by now, it waits for the live list. Until all of it is
 * `live` nothing on the page may be changed.
 */
export function useNeedsYou() {
  const number = useKeptQuery("waiting");
  const items = useKeptResult("waitingItems", {
    openIf: (kept) => kept.decisions.length + kept.reviews.length === number,
  });
  const mine = useKeptResult("myChefs");
  const waiting = useStable(items.data);
  const chefs = useStable(mine.data);
  const now = useNow();
  if (waiting === undefined || chefs === undefined) return undefined;
  const trouble = inTrouble(chefs, now);
  return {
    ...waiting,
    ...trouble,
    live: items.live && mine.live,
    count:
      waiting.decisions.length +
      waiting.reviews.length +
      trouble.stuck.length +
      trouble.stopped.length,
  };
}
