import type { Doc, Id, TableNames } from "@pantry/backend/dataModel";
import type { OptimisticLocalStore } from "convex/browser";
import { getFunctionName, type FunctionReference } from "convex/server";

/** Deep-freeze, so any in-place change to a cached result throws in strict mode. */
function freeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

/** A fake OptimisticLocalStore over a map of frozen query results. */
export function fakeStore() {
  const results = new Map<string, { query: string; args: unknown; value: unknown }>();
  const key = (query: FunctionReference<"query">, args: unknown) =>
    `${getFunctionName(query)}:${JSON.stringify(args)}`;
  const store = {
    getQuery: (query: FunctionReference<"query">, args: unknown = {}) =>
      results.get(key(query, args))?.value,
    getAllQueries: (query: FunctionReference<"query">) =>
      [...results.values()]
        .filter((entry) => entry.query === getFunctionName(query))
        .map(({ args, value }) => ({ args, value })),
    setQuery: (query: FunctionReference<"query">, args: unknown, value: unknown) =>
      results.set(key(query, args), { query: getFunctionName(query), args, value: freeze(value) }),
  };
  return store as unknown as OptimisticLocalStore & {
    setQuery: (q: unknown, a: unknown, v: unknown) => void;
  };
}

export const id = <T extends TableNames>(value: string) => value as Id<T>;
export const statuses = (
  ["backlog", "unstarted", "started", "review", "done", "canceled"] as const
).map((category, order) => ({
  _id: id<"statuses">(`s-${category}`),
  _creationTime: 0,
  workspaceId: id<"workspaces">("w"),
  name: category,
  category,
  order,
  color: "gray",
}));
export const me = {
  _id: id<"members">("m-me"),
  _creationTime: 0,
  workspaceId: id<"workspaces">("w"),
  userId: "u",
  displayName: "Me",
  role: "owner" as const,
};
export const other = { ...me, _id: id<"members">("m-other"), displayName: "Other" };

export function issue(
  n: number,
  category: (typeof statuses)[number]["category"],
  sortOrder: number,
  extra: Partial<Doc<"issues">> = {},
): Doc<"issues"> {
  return {
    _id: id<"issues">(`i-${n}`),
    _creationTime: n,
    workspaceId: id<"workspaces">("w"),
    spaceId: id<"spaces">("sp"),
    number: n,
    key: `PAN-${n}`,
    title: `Issue ${n}`,
    description: "",
    statusId: id<"statuses">(`s-${category}`),
    statusCategory: category,
    priority: 0,
    creatorId: me._id,
    labelIds: [],
    sortOrder,
    updatedAt: 100,
    ...extra,
  };
}
