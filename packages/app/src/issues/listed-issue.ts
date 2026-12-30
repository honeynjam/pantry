import { api } from "@pantry/backend/api";
import { useConvex, useQuery, type ConvexReactClient } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { useMemo, useState } from "react";
import type { WorkspaceData } from "../shell/app-shell";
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
 * An issue as a list that's still live has it, to open its page with while the rest is on its way: the space's list
 * it was opened from, or My issues. `parent` is only there when that list has it too. Give the component that calls
 * this the issue's key as its `key`: it looks once.
 */
export function useListedIssue(
  data: WorkspaceData,
  issueKey: string,
  { skip }: { skip: boolean },
): { issue: ListIssue; parent: ListIssue | null } | null {
  const convex = useConvex();
  const key = issueKey.toUpperCase();
  const [args] = useState(() => {
    const space = data.spaces.find((row) => row.key === key.split("-")[0]);
    return space ? liveList(convex, space._id) : null;
  });
  const list = useQuery(api.issues.listBySpace, skip || !args ? "skip" : args);
  const mine = useQuery(api.issues.listMine, skip ? "skip" : {});
  return useMemo(() => {
    for (const rows of [list, mine]) {
      const issue = rows?.find((row) => row.key === key);
      if (issue) return { issue, parent: rows?.find((row) => row._id === issue.parentId) ?? null };
    }
    return null;
  }, [list, mine, key]);
}
