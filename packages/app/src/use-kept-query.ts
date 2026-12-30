"use client";

import { api } from "@pantry/backend/api";
import type { Doc, Id } from "@pantry/backend/dataModel";
import { useConvex, useQuery, type ConvexReactClient } from "convex/react";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";
import { useEffect, useMemo } from "react";
import type { LastVisit } from "./last-visit";
import { useLastVisit } from "./providers";
import type { ScreenAddress } from "./routes";

/**
 * Everything this device keeps to open with (last-visit.ts): what the shell and Home are made of, and the lists and
 * issues opened last. Each one is another copy of the workspace's data on the device, so only add what's on screen
 * at the start. When what one of these returns changes shape, raise KEPT_SHAPE: kept-shape.test.ts says so.
 */
const KEPT = {
  workspace: api.workspace.current,
  mine: api.issues.listMine,
  waiting: api.inbox.count,
  /** Only the Needs you page asks for this one. */
  waitingItems: api.inbox.waiting,
  myChefs: api.inbox.chefs,
  chefs: api.chefs.list,
  list: api.issues.listBySpace,
  issue: api.issues.get,
};

type Name = keyof typeof KEPT;
export type Kept = { [N in Name]: FunctionReturnType<(typeof KEPT)[N]> };
type Args<N extends Name> = FunctionArgs<(typeof KEPT)[N]>;
/** The ones there's one of. Of the others there's a copy per space or issue. */
type Single = Exclude<Name, "list" | "issue">;

/** With this one kept, the app can open. */
export const OPENS_WITH: Single = "workspace";

const listCopy = (spaceId: Id<"spaces">) => `list:${spaceId}`;
const issueCopy = (issueKey: string) => `issue:${issueKey.toUpperCase()}`;

/** Runs `task` once nothing that was changed here still waits for the server's word. Returns how to call it off. */
function whenConfirmed(convex: ConvexReactClient, task: () => void): () => void {
  if (convex.connectionState().inflightMutations === 0) {
    task();
    return () => {};
  }
  const stop = convex.subscribeToConnectionState(({ inflightMutations }) => {
    if (inflightMutations > 0) return;
    stop();
    task();
  });
  return stop;
}

function resultNow<N extends Name>(convex: ConvexReactClient, name: N, args: Args<N>) {
  const query: FunctionReference<"query"> = KEPT[name];
  try {
    return convex.watchQuery(query, args).localQueryResult() as Kept[N] | undefined;
  } catch {
    // It failed since: the page hears of that itself.
    return undefined;
  }
}

/**
 * useQuery that starts from the copy this device kept, until the live result arrives (`live`). While it isn't live,
 * nothing on the page may be changed: see issues/editing.tsx.
 */
function useKept<N extends Name>(
  name: N,
  args: Args<N>,
  {
    copy,
    skip = false,
    keepIf,
    openIf,
  }: {
    /** What it's called on the device. Null: not kept. */
    copy: string | null;
    skip?: boolean;
    /** Return false for a result the app shouldn't open with. Must be a stable function. */
    keepIf?: (result: Kept[N]) => boolean;
    /** Return false for a kept result that is known to be out of date by now. */
    openIf?: (kept: Kept[N]) => boolean;
  },
): { data: Kept[N] | undefined; live: boolean } {
  const convex = useConvex();
  const visit = useLastVisit();
  const query: FunctionReference<"query"> = KEPT[name];
  const answer = useQuery(query, skip ? "skip" : args) as Kept[N] | undefined;
  useEffect(() => {
    if (answer === undefined || copy === null) return;
    // Gone, so its copy goes too.
    if (answer === null) return visit.drop(copy);
    // What's on screen may include a change the server can still refuse. Only what it has confirmed is kept.
    return whenConfirmed(convex, () => {
      const confirmed = resultNow(convex, name, args);
      if (confirmed !== undefined && confirmed !== null && (keepIf?.(confirmed) ?? true))
        visit.keep(copy, confirmed);
    });
  }, [convex, visit, name, args, copy, answer, keepIf]);
  if (answer !== undefined) return { data: answer, live: true };
  const kept = skip || copy === null ? undefined : (visit.read(copy) as Kept[N] | undefined);
  const usable = kept !== undefined && (openIf?.(kept) ?? true);
  return { data: usable ? kept : undefined, live: false };
}

const NO_ARGS = {};

/** useQuery for one of those: the result kept from the last visit, until the live one arrives. */
export function useKeptQuery<N extends Single>(
  name: N,
  options: Omit<Parameters<typeof useKept<N>>[2], "copy"> = {},
): Kept[N] | undefined {
  return useKept(name, NO_ARGS as Args<N>, { ...options, copy: name }).data;
}

/** The same, for those that have to know whether it's live yet. */
export const useKeptMine = () => useKept("mine", NO_ARGS, { copy: "mine" });
export const useKeptWorkspace = (keepIf: (result: Kept["workspace"]) => boolean) =>
  useKept("workspace", NO_ARGS, { copy: "workspace", keepIf });

/** A space's issues. With the older done ones it isn't kept: that list only grows. */
export function useKeptList(spaceId: Id<"spaces">, includeDone: boolean) {
  const args = useMemo(() => ({ spaceId, includeDone }), [spaceId, includeDone]);
  return useKept("list", args, { copy: includeDone ? null : listCopy(spaceId) });
}

/** One issue in full. `data` is null when there's no such issue. */
export function useKeptIssue(issueKey: string) {
  const args = useMemo(() => ({ key: issueKey }), [issueKey]);
  return useKept("issue", args, { copy: issueCopy(issueKey) });
}

/** The lists this device kept that may have an issue of this space. */
export function keptLists(visit: LastVisit, spaceId: Id<"spaces"> | undefined) {
  const names = spaceId ? [listCopy(spaceId), "mine"] : ["mine"];
  return names.map((name) => visit.read(name) as Kept["list"] | undefined);
}

/** The copy a page opens from, if it's one of its own: that's what goes when the page breaks on it. */
export function copyShownAt(at: ScreenAddress, spaces: Doc<"spaces">[]): string | null {
  if (at.screen === "issue") return issueCopy(at.issueKey);
  if (at.screen !== "list" && at.screen !== "board") return null;
  const space = spaces.find((row) => row.key === at.spaceKey);
  return space ? listCopy(space._id) : null;
}

/** Issues that were deleted here. */
export function dropIssues(visit: LastVisit, keys: string[]) {
  for (const key of keys) visit.drop(issueCopy(key));
}

/** Nothing stays of a space that isn't there any more. `spaces`: the ones that are. */
export function dropGoneSpaces(visit: LastVisit, spaces: Doc<"spaces">[]) {
  const lists = new Set(spaces.map((space) => listCopy(space._id)));
  const issues = spaces.map((space) => issueCopy(`${space.key}-`));
  visit.dropUnless(
    (copy) =>
      !(copy.startsWith("list:") || copy.startsWith("issue:")) ||
      lists.has(copy) ||
      issues.some((prefix) => copy.startsWith(prefix)),
  );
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
