// @vitest-environment happy-dom
import { api } from "@pantry/backend/api";
import type { OptimisticUpdate } from "convex/browser";
import type { FunctionReference } from "convex/server";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answers, sentBack } from "../issues/actions";
import { fakeStore, id, issue, me, statuses } from "../issues/optimistic.fixtures";
import { NavigationProvider } from "../navigation";
import type { WorkspaceData } from "../shell/app-shell";
import { NeedsYou } from "./needs-you";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/**
 * Convex, as far as this needs it: what the server sent, with the updates it hasn't answered yet on top. An answer
 * takes its update away again, and a refusal leaves what the server sent before.
 */
const convex = vi.hoisted(() => ({
  seed: (_store: unknown) => {},
  pending: [] as { apply: (store: unknown) => void; refuse: (message: string) => void }[],
  results: null as null | { getQuery: (query: unknown, args: unknown) => unknown },
  listeners: new Set<() => void>(),
}));

function refresh() {
  const store = fakeStore();
  convex.seed(store);
  for (const { apply } of convex.pending) apply(store);
  convex.results = store as never;
  for (const listener of convex.listeners) listener();
}

vi.mock("convex/react", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    // Something is always on its way, so nothing here gets kept on the device.
    useConvex: () => ({
      connectionState: () => ({ inflightMutations: 1 }),
      subscribeToConnectionState: () => () => {},
    }),
    useQuery: (query: unknown, args: unknown) =>
      useSyncExternalStore(
        (listener) => {
          convex.listeners.add(listener);
          return () => convex.listeners.delete(listener);
        },
        () => convex.results!.getQuery(query, args),
      ),
    useMutation: (_mutation: FunctionReference<"mutation">) => ({
      withOptimisticUpdate: (update: OptimisticUpdate<never>) => (args: never) =>
        new Promise((_resolve, reject) => {
          const entry = {
            apply: (store: unknown) => update(store as never, args),
            refuse: (message: string) => {
              convex.pending.splice(convex.pending.indexOf(entry), 1);
              refresh();
              reject(Object.assign(new Error(), { data: { message } }));
            },
          };
          convex.pending.push(entry);
          refresh();
        }),
    }),
  };
});
const toasts = vi.hoisted(() => [] as { title: string; description?: string }[]);
vi.mock("sonner", () => {
  const toast = (title: string, options?: { description?: string }) =>
    toasts.push({ title, description: options?.description });
  return { toast: Object.assign(toast, { error: toast }) };
});
const data = {
  me,
  members: [me],
  statuses,
  spaces: [],
  labels: [],
  projects: [],
  chefSpaces: [],
  workspace: { chefs: true },
} as unknown as WorkspaceData;
vi.mock("../shell/app-commands", () => ({ useAppCommands: () => ({ data }) }));
const kept = vi.hoisted(() => ({}) as Record<string, unknown>);
vi.mock("../providers", () => ({
  useLastVisit: () => ({ read: (name: string) => kept[name], drop: () => {} }),
}));
const editor = vi.hoisted(() => ({ awaited: false }));
vi.mock("../components/markdown-editor", () => ({
  MarkdownEditor: ({ value }: { value: string }) => value,
  useAwaitMarkdownEditor: () => editor.awaited,
}));

const review = (n: number, chefMerges = false) => ({
  issue: issue(n, "review", n, { assigneeId: me._id }),
  chefMerges,
  workerId: null,
  previewUrl: null,
  branch: null,
  links: [],
  summary: null,
  notes: null,
});
const question = (n: number) => ({
  _id: id<"decisions">(`d-${n}`),
  _creationTime: n,
  issueId: id<"issues">(`i-${n}`),
  askedById: me._id,
  via: "mcp",
  forId: me._id,
  question: `Question ${n}?`,
  options: [{ label: "Yes" }, { label: "No" }],
  state: "open",
  issue: issue(n, "started", n),
});

describe("Needs you", () => {
  let root: Root;
  beforeEach(async () => {
    // Somewhere else, so no test starts with the second half of the last one's double click.
    document.body.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    convex.seed = (store) => {
      const { setQuery } = store as ReturnType<typeof fakeStore>;
      setQuery(api.workspace.current, {}, data);
      setQuery(
        api.inbox.waiting,
        {},
        {
          decisions: [question(11), question(12), question(13)],
          reviews: [review(1), review(2, true), review(3)],
        },
      );
      setQuery(api.inbox.count, {}, 6);
      setQuery(api.inbox.chefs, {}, { runs: [], chefs: [] });
    };
    convex.pending.length = 0;
    toasts.length = 0;
    sentBack.clear();
    answers.clear();
    refresh();
    await act(async () => {
      root = createRoot(document.body.appendChild(document.createElement("div")));
      root.render(
        createElement(NavigationProvider, {
          value: {
            pathname: "/needs-you",
            search: "",
            currentSearch: () => "",
            currentPathname: () => "/needs-you",
            navigate: () => {},
            Link: "a" as never,
          },
          children: createElement(NeedsYou, { data }),
        }),
      );
    });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = "";
  });

  it("only reads until it's live", async () => {
    const waiting = convex.results!.getQuery(api.inbox.waiting, {});
    const run = { state: "givenBack", _id: "r-1", chefId: me._id, issue: issue(21, "started", 1) };
    const chef = { chefId: me._id, name: "Chef", seenAt: 1, failingSince: undefined };
    Object.assign(kept, {
      waiting: 6,
      waitingItems: waiting,
      myChefs: { runs: [{ ...run, updatedAt: 1 }], chefs: [chef] },
    });
    convex.seed = (store) =>
      (store as ReturnType<typeof fakeStore>).setQuery(api.workspace.current, {}, data);
    await act(async () => refresh());
    const controls = [...document.querySelectorAll<HTMLElement>("button, input, textarea")];
    const names = controls.map((control) => control.textContent);
    expect(names).toEqual(
      expect.arrayContaining(["Send back", "Take over", "Let chefs try again", "Yes"]),
    );
    // What a disabled fieldset does to them is the browser's part (happy-dom leaves it out).
    const on = () => controls.filter((control) => !control.closest("fieldset:disabled"));
    expect(on().map((control) => control.textContent)).toEqual([]);
    for (const name of Object.keys(kept)) delete kept[name];
  });

  it("shows itself in one go, once the questions can be drawn", async () => {
    editor.awaited = true;
    await act(async () => refresh());
    expect(document.body.textContent).toBe("");
    editor.awaited = false;
    await act(async () => refresh());
    expect(document.querySelectorAll("section[aria-label]").length).toBeGreaterThan(1);
  });

  const rows = (section: string) => [
    ...document.querySelectorAll<HTMLElement>(`section[aria-label="${section}"] > ul > li`),
  ];
  const keys = (section: string) =>
    rows(section).map((row) => /PAN-\d+/.exec(row.textContent ?? "")?.[0]);
  const number = () => convex.results!.getQuery(api.inbox.count, {});
  const button = (inside: ParentNode, label: string) =>
    [...inside.querySelectorAll("button")].find((row) => row.textContent === label)!;
  const click = (element: HTMLElement) => act(async () => element.click());
  const refuse = (message: string) => act(async () => convex.pending[0]!.refuse(message));
  const type = (field: HTMLTextAreaElement, value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
        field,
        value,
      );
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });

  const reviews = ["PAN-1", "PAN-2", "PAN-3"];
  const questions = ["PAN-11", "PAN-12", "PAN-13"];

  it("“Move to done” takes it away at once, and a refusal puts it back in its place", async () => {
    expect(keys("To review")).toEqual(reviews);
    await click(button(rows("To review")[0]!, "Move to done"));
    expect(keys("To review")).toEqual(["PAN-2", "PAN-3"]);
    expect(number()).toBe(5);
    await refuse("You can't move this.");
    expect(keys("To review")).toEqual(reviews);
    expect(number()).toBe(6);
    expect(toasts).toEqual([{ title: "You can't move this." }]);
  });

  it("the same for approving it", async () => {
    await click(button(rows("To review")[1]!, "Approve and merge"));
    expect(keys("To review")).toEqual(["PAN-1", "PAN-3"]);
    await refuse("PAN-2 isn't in review.");
    expect(keys("To review")).toEqual(reviews);
    expect(toasts).toEqual([
      { title: "Couldn't approve PAN-2", description: "PAN-2 isn't in review." },
    ]);
  });

  it("sending it back closes the dialog, and a refusal keeps the comment", async () => {
    const openDialog = async () => {
      await click(button(rows("To review")[2]!, "Send back"));
      return document.querySelector<HTMLTextAreaElement>("[role=dialog] textarea")!;
    };
    await type(await openDialog(), "The empty state is missing");
    await click(button(document.querySelector("[role=dialog]")!, "Send back"));
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(keys("To review")).toEqual(["PAN-1", "PAN-2"]);
    await refuse("Too long.");
    expect(keys("To review")).toEqual(reviews);
    expect(toasts).toEqual([
      { title: "Couldn't send PAN-3 back", description: "Too long. Your comment is kept." },
    ]);
    expect((await openDialog()).value).toBe("The empty state is missing");
  });

  it("answering a question takes its card away, and a refusal brings it back with the answer", async () => {
    const card = () => rows("Questions")[1]!;
    await click(card().querySelectorAll<HTMLElement>("[role=radio]")[1]!);
    await type(card().querySelector("textarea")!, "Not this month");
    await click(button(card(), "Answer"));
    expect(keys("Questions")).toEqual(["PAN-11", "PAN-13"]);
    expect(number()).toBe(5);
    await refuse("Too long.");
    expect(keys("Questions")).toEqual(questions);
    expect(number()).toBe(6);
    expect(card().querySelector("textarea")!.value).toBe("Not this month");
    expect(card().querySelectorAll("[role=radio]")[1]!.getAttribute("aria-checked")).toBe("true");
    expect(button(card(), "Answer").disabled).toBe(false);
    expect(toasts).toEqual([{ title: "Couldn't save the answer", description: "Too long." }]);
  });

  it("two in a row, the first one refused: only that one comes back", async () => {
    await click(button(rows("To review")[0]!, "Move to done"));
    await click(button(rows("To review")[1]!, "Move to done"));
    expect(keys("To review")).toEqual(["PAN-2"]);
    await refuse("You can't move this.");
    expect(keys("To review")).toEqual(["PAN-1", "PAN-2"]);
    expect(number()).toBe(5);
  });

  it.each([
    ["Move to done", "To review", ["PAN-2", "PAN-3"]],
    ["Approve and merge", "To review", ["PAN-1", "PAN-3"]],
    ["Answer", "Questions", ["PAN-12", "PAN-13"]],
  ])("a double click on “%s” changes one of them", async (label, section, left) => {
    // Every card has something to send.
    for (const card of rows("Questions"))
      await click(card.querySelector<HTMLElement>("[role=radio]")!);
    const at = rows(section).findIndex((row) => button(row, label));
    // The last button of whichever row is in that place by then: the next one has moved up.
    for (let n = 0; n < 2; n++)
      await act(async () => {
        const init = { bubbles: true, cancelable: true, detail: 1, clientX: 900, clientY: 300 };
        const target = [...rows(section)[at]!.querySelectorAll("button")].at(-1)!;
        target.dispatchEvent(new MouseEvent("click", init));
      });
    expect(convex.pending).toHaveLength(1);
    expect(keys(section)).toEqual(left);
  });
});
