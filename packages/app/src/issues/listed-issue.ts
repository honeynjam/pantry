import { api } from "@pantry/backend/api";
import { useConvex, useQuery, type ConvexReactClient } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { useMemo, useState } from "react";
import { useLastVisit } from "../providers";
import type { WorkspaceData } from "../shell/app-shell";
import { keptLists } from "../use-kept-query";
import type { ListIssue } from "./lookups";

type ListArgs = FunctionArgs<typeof api.issues.listBySpace>;

/** Which of a space's lists is here already, if any. It never asks for one. */
function liveList(convex: ConvexReactClient, spaceId: ListArgs["spaceId"]): ListArgs | null {
  for (const includeDone of [false, true]) {
    const args = { spaceId, includeDone };
    try {
      if (convex.watchQuery(api.issues.listBySpace, args).localQueryResult() !== undefined)
        return args;
    } catch {
      // That list failed; the issue itself may still load.
    }
  }
  return null;
}

/**
 * An issue as a list has it, to open its page with while the rest is on its way: the space's list it was opened from,
 * or My issues. Not `live`: it's from a list this device kept. `editable`: only while it's in its space's own list. A
 * row of My issues is gone the moment it's done or somebody else's, and the page would be back at an older copy.
 * `parent` is only there when that list has it too. Give the component that calls this the issue's key as its `key`: it looks once.
 */
export function useListedIssue(
  data: WorkspaceData,
  issueKey: string,
  { skip }: { skip: boolean },
): { issue: ListIssue; parent: ListIssue | null; live: boolean; editable: boolean } | null {
  const convex = useConvex();
  const visit = useLastVisit();
  const key = issueKey.toUpperCase();
  const spaceId = data.spaces.find((row) => row.key === key.split("-")[0])?._id;
  const [args] = useState(() => (spaceId ? liveList(convex, spaceId) : null));
  const list = useQuery(api.issues.listBySpace, skip || !args ? "skip" : args);
  const mine = useQuery(api.issues.listMine, skip ? "skip" : {});
  return useMemo(() => {
    if (skip) return null;
    const find = (rows: ListIssue[] | undefined, live: boolean, editable = false) => {
      const issue = rows?.find((row) => row.key === key);
      if (!issue) return null;
      const parent = rows?.find((row) => row._id === issue.parentId) ?? null;
      return { issue, parent, live, editable };
    };
    const kept = () =>
      keptLists(visit, spaceId).reduce<ReturnType<typeof find>>(
        (found, rows) => found ?? find(rows, false),
        null,
      );
    return find(list, true, true) ?? find(mine, true) ?? kept();
  }, [skip, list, mine, key, visit, spaceId]);
}
