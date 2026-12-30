"use client";

import { api } from "@pantry/backend/api";
import type { Doc, Id } from "@pantry/backend/dataModel";
import { isOpen, listRow } from "@pantry/backend/rules";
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

/** Per copy that waits to be kept: how to call that off. */
const waiting = new WeakMap<LastVisit, Map<string, () => void>>();

/**
 * Runs `task`, which is about this copy, once nothing that was changed here still waits for the server's word. A newer
 * task for the same copy takes its place. It goes on without the page: people change something and leave.
 */
function whenConfirmed(
  convex: ConvexReactClient,
  visit: LastVisit,
  copy: string,
  task: () => void,
) {
  const others = waiting.get(visit) ?? new Map<string, () => void>();
  waiting.set(visit, others);
  others.get(copy)?.();
  others.delete(copy);
  if (convex.connectionState().inflightMutations === 0) return task();
  const stop = convex.subscribeToConnectionState(({ inflightMutations }) => {
    if (inflightMutations > 0) return;
    stop();
    others.delete(copy);
    task();
  });
  others.set(copy, stop);
}

type Rows = Kept["list"];

/** Changes this device's copies of the lists an issue can be in. `change` returns the same rows when there's nothing to do. */
function changeLists(
  visit: LastVisit,
  spaceId: Id<"spaces"> | undefined,
  change: (rows: Rows, name: string) => Rows,
) {
  for (const name of [...(spaceId ? [listCopy(spaceId)] : []), "mine"]) {
    const rows = visit.read(name) as Rows | undefined;
    const next = rows && change(rows, name);
    if (next !== rows) visit.keep(name, next);
  }
}

/**
 * A list that isn't live doesn't hear of a change made on the issue's own page (opened by its address, or long after
 * the list). Its copy gets the new row from here, or going back would show the old one for a moment.
 */
function tellLists(visit: LastVisit, { issue }: NonNullable<Kept["issue"]>) {
  const data = visit.read("workspace") as Kept["workspace"] | undefined;
  if (!data) return;
  const order = new Map(data.statuses.map((status, index) => [status._id, index]));
  const place = (row: Rows[number]) => order.get(row.statusId) ?? 0;
  changeLists(visit, issue.spaceId, (rows, name) => {
    const old = rows.find((row) => row._id === issue._id);
    if (!old || old.updatedAt >= issue.updatedAt) return rows;
    if (name === "mine") {
      const others = rows.filter((row) => row !== old);
      const stays = issue.assigneeId === data.me._id && isOpen(issue.statusCategory);
      return stays ? [listRow(issue), ...others] : others;
    }
    return rows
      .map((row) => (row === old ? listRow(issue) : row))
      .sort((a, b) => place(a) - place(b) || a.sortOrder - b.sortOrder);
  });
}

/** The live result of a kept query some screen has open, without asking for it. */
export function resultNow<N extends Name>(convex: ConvexReactClient, name: N, args: Args<N>) {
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
    // What's on screen may include a change the server can still refuse. Only what it has confirmed is kept.
    whenConfirmed(convex, visit, copy, () => {
      const confirmed = resultNow(convex, name, args);
      // Deleted. Or nothing has it any more since that change: what was kept before is out of date.
      if (confirmed === undefined || confirmed === null) return visit.drop(copy);
      if (!(keepIf?.(confirmed) ?? true)) return;
      visit.keep(copy, confirmed);
      if (name === "issue") tellLists(visit, confirmed as NonNullable<Kept["issue"]>);
    });
  }, [convex, visit, name, args, copy, answer, keepIf]);
  if (answer !== undefined) return { data: answer, live: true };
  const kept = skip || copy === null ? undefined : (visit.read(copy) as Kept[N] | undefined);
  const usable = kept !== undefined && (openIf?.(kept) ?? true);
  return { data: usable ? kept : undefined, live: false };
}

const NO_ARGS = {};

type Options<N extends Name> = Omit<Parameters<typeof useKept<N>>[2], "copy">;

/** One of those, for a page where something can be changed: it has to know whether it's live yet. */
export const useKeptResult = <N extends Single>(name: N, options: Options<N> = {}) =>
  useKept(name, NO_ARGS as Args<N>, { ...options, copy: name });

/** useQuery for one of those: the result kept from the last visit, until the live one arrives. */
export const useKeptQuery = <N extends Single>(name: N, options?: Options<N>) =>
  useKeptResult(name, options).data;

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

/** The copies a page may open from, besides the shell's: those go when the page breaks on them. */
export function copiesShownAt(at: ScreenAddress, spaces: Doc<"spaces">[]): string[] {
  const spaceKey =
    at.screen === "issue"
      ? at.issueKey.split("-")[0]!.toUpperCase()
      : at.screen === "list" || at.screen === "board"
        ? at.spaceKey
        : null;
  const space = spaces.find((row) => row.key === spaceKey);
  const list = space ? [listCopy(space._id)] : [];
  // An issue without a copy of its own opens from its row in a list.
  return at.screen === "issue" ? [issueCopy(at.issueKey), ...list, "mine"] : list;
}

type Relative = Pick<Doc<"issues">, "_id" | "key" | "parentId">;

/**
 * Nothing stays on this device of an issue that was deleted, nor of its sub-issues: not in the lists, and not on its
 * parent's page either. `known`: what the page it was deleted from knows of those.
 */
export function dropIssue(
  visit: LastVisit,
  issue: Relative & Pick<Doc<"issues">, "spaceId">,
  known: readonly Relative[],
) {
  const goes = (row: Relative) => row._id === issue._id || row.parentId === issue._id;
  const keys = new Set([issue.key]);
  const note = (rows: readonly Relative[]) => {
    for (const row of rows) if (goes(row) || row._id === issue.parentId) keys.add(row.key);
  };
  note(known);
  changeLists(visit, issue.spaceId, (rows) => {
    note(rows);
    return rows.some(goes) ? rows.filter((row) => !goes(row)) : rows;
  });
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
