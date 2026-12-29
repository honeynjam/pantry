"use client";

import { api } from "@pantry/backend/api";
import { useQuery, type ConvexReactClient } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect } from "react";
import { useLastVisit } from "./providers";

/**
 * Everything this device keeps to open with (last-visit.ts): what the shell and Home are made of. Each
 * one is another copy of the workspace's data on the device, so only add what's on screen at the start.
 */
const KEPT = {
  workspace: api.workspace.current,
  mine: api.issues.listMine,
  waiting: api.inbox.count,
  /** Only the Needs you page asks for this one. */
  waitingItems: api.inbox.waiting,
  myChefs: api.inbox.chefs,
  chefs: api.chefs.list,
};

type Kept = { [Name in keyof typeof KEPT]: FunctionReturnType<(typeof KEPT)[Name]> };

/** With this one kept, the app can open. */
export const OPENS_WITH: keyof Kept = "workspace";

/** useQuery for one of those: the result kept from the last visit, until the live one arrives. */
export function useKeptQuery<Name extends keyof Kept>(
  name: Name,
  {
    skip = false,
    keepIf,
    openIf,
  }: {
    skip?: boolean;
    /** Return false for a result the app shouldn't open with. Must be a stable function. */
    keepIf?: (result: Kept[Name]) => boolean;
    /** Return false for a kept result that is known to be out of date by now. */
    openIf?: (kept: Kept[Name]) => boolean;
  } = {},
): Kept[Name] | undefined {
  const visit = useLastVisit();
  const live = useQuery(KEPT[name], skip ? "skip" : {}) as Kept[Name] | undefined;
  useEffect(() => {
    if (live !== undefined && (keepIf?.(live) ?? true)) visit.keep(name, live);
  }, [visit, name, live, keepIf]);
  if (live !== undefined || skip) return live;
  const kept = visit.read(name) as Kept[Name] | undefined;
  return kept !== undefined && (openIf?.(kept) ?? true) ? kept : undefined;
}

/**
 * Asks for what the shell shows on every page as soon as there's a session, all at once. Otherwise each
 * query waits for the one before it: the member check, then the workspace, then the sidebar's lists.
 * Returns the function that stops asking. (Convex's own prewarmQuery can't be stopped: it would still be
 * subscribed after signing out.)
 */
export function prewarmShell(convex: ConvexReactClient): () => void {
  const stops = [KEPT.workspace, KEPT.mine, KEPT.waiting, KEPT.myChefs].map((query) =>
    convex.watchQuery(query, {}).onUpdate(() => {}),
  );
  return () => stops.forEach((stop) => stop());
}
