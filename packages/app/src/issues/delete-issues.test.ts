// @vitest-environment happy-dom
import type { Id } from "@pantry/backend/dataModel";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vitest";
import { useDeleteIssues } from "./actions";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

type Answer = { deleted: string[]; left: string[] };
const server = vi.hoisted(() => ({
  calls: [] as string[][],
  answer: (_ids: string[]): Answer => ({ deleted: [], left: [] }),
}));
vi.mock("convex/react", () => ({
  useMutation:
    () =>
    async ({ issueIds }: { issueIds: string[] }) => {
      server.calls.push(issueIds);
      return server.answer(issueIds);
    },
}));
vi.mock("../providers", () => ({
  useLastVisit: () => ({ read: () => undefined, keep: () => {}, drop: () => {} }),
}));

const issue = (name: string) => ({
  _id: name as Id<"issues">,
  key: `WEB-${name}`,
  spaceId: "web" as Id<"spaces">,
  parentId: undefined,
});

/** Deletes these through the hook. */
async function deleteAll(...names: string[]) {
  let result: ReturnType<ReturnType<typeof useDeleteIssues>>;
  function Page() {
    const run = useDeleteIssues();
    return createElement("button", { onClick: () => (result = run(names.map(issue), [])) });
  }
  const box = document.createElement("div");
  document.body.replaceChildren(box);
  const root = createRoot(box);
  act(() => root.render(createElement(Page)));
  await act(async () => box.querySelector("button")!.click());
  act(() => root.unmount());
  return result!;
}

beforeEach(() => {
  server.calls.length = 0;
});

it("goes on with what's left over", async () => {
  server.answer = ([first, ...left]) => ({ deleted: [first!], left });
  expect(await deleteAll("1", "2", "3")).toEqual({ deleted: 3 });
  expect(server.calls).toEqual([["1", "2", "3"], ["2", "3"], ["3"]]);
});

it("deletes the others when one of them can't be", async () => {
  const refusal = new Error("Too big");
  server.answer = (ids) => {
    if (ids.includes("2")) throw refusal;
    return { deleted: ids, left: [] };
  };
  expect(await deleteAll("1", "2", "3")).toEqual({ deleted: 2, error: refusal });
  expect(server.calls).toEqual([["1", "2", "3"], ["1"], ["2"], ["3"]]);
});
