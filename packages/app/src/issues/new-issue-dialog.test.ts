// @vitest-environment happy-dom
import type { Doc, Id, TableNames } from "@pantry/backend/dataModel";
import { act, createElement, useImperativeHandle, useRef, useState, type Ref } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MarkdownEditorHandle } from "../components/markdown-editor";
import { NavigationProvider } from "../navigation";
import type { WorkspaceData } from "../shell/app-shell";
import { newIssues, stillPossible, type NewIssue, type NewIssueRequest } from "./new-issue";
import { NewIssueDialog } from "./new-issue-dialog";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** What was sent, each waiting for the test to answer it. */
const sent = vi.hoisted(
  () =>
    [] as {
      args: Record<string, unknown>;
      created: (key: string) => void;
      refused: (message: string) => void;
    }[],
);
vi.mock("convex/react", () => ({
  useMutation: () => (args: Record<string, unknown>) =>
    new Promise((resolve, reject) =>
      sent.push({
        args,
        created: (key) => resolve({ key }),
        refused: (message) => reject(Object.assign(new Error(), { data: { message } })),
      }),
    ),
}));
const toasts = vi.hoisted(() => [] as { title: string; undo?: () => void }[]);
vi.mock("sonner", () => {
  const toast = (title: string, options?: { action?: { label: string; onClick: () => void } }) =>
    toasts.push({ title, undo: options?.action?.onClick });
  return { toast: Object.assign(toast, { loading: toast, dismiss: () => {} }) };
});
// The editor is loaded on its own; a plain field stands in for it.
vi.mock("../components/markdown-editor", () => ({
  MarkdownEditor: function Field({
    value,
    ref,
  }: {
    value: string;
    ref: Ref<MarkdownEditorHandle>;
  }) {
    const field = useRef<HTMLInputElement>(null);
    useImperativeHandle(
      ref,
      () => ({ getMarkdown: () => field.current!.value }) as MarkdownEditorHandle,
    );
    return createElement("input", {
      ref: field,
      defaultValue: value,
      "aria-label": "Issue description",
    });
  },
}));

const id = <T extends TableNames>(value: string) => value as Id<T>;
const space = { _id: id<"spaces">("web"), name: "Website", key: "WEB" } as Doc<"spaces">;
const me = { _id: id<"members">("ada"), displayName: "Ada", userId: "u" } as Doc<"members">;
const data = {
  me,
  members: [me],
  spaces: [space],
  projects: [],
  chefSpaces: [],
  labels: [{ _id: id<"labels">("bug"), name: "bug", color: "red" }],
  statuses: [{ _id: id<"statuses">("todo"), name: "Todo", category: "unstarted", color: "gray" }],
} as unknown as WorkspaceData;

describe("the new-issue dialog", () => {
  let root: Root;
  let ask: (request: NewIssueRequest | null) => void;

  function Shell() {
    const [request, setRequest] = useState<NewIssueRequest | null>(null);
    ask = setRequest;
    return createElement(NewIssueDialog, { request, onRequestChange: setRequest, data, space });
  }
  const mount = () =>
    act(async () => {
      root = createRoot(document.body.appendChild(document.createElement("div")));
      root.render(
        createElement(NavigationProvider, {
          value: {
            pathname: "/",
            search: "",
            currentSearch: () => "",
            currentPathname: () => "/",
            navigate: () => {},
            Link: () => null,
          },
          children: createElement(Shell),
        }),
      );
    });

  beforeEach(async () => {
    sent.length = 0;
    toasts.length = 0;
    newIssues.clear();
    await mount();
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = "";
  });

  const field = (label: string) =>
    document.querySelector<HTMLInputElement>(`form [aria-label="${label}"]`);
  const alert = () => document.querySelector("form [role=alert]")?.textContent;
  const button = (label: string) =>
    [...document.querySelectorAll("button")].find((row) => row.textContent === label)!;
  const open = () => act(async () => ask({}));
  const click = (label: string) => act(async () => button(label).click());
  const type = (label: string, value: string) =>
    act(async () => {
      const element = field(label)!;
      const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!;
      set.call(element, value);
      element.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const more = () =>
    act(async () => document.querySelector<HTMLElement>("form input[type=checkbox]")!.click());
  async function create(title: string, description = "") {
    await type("Issue title", title);
    await type("Issue description", description);
    await click("Create issue");
  }

  it("closes on the click, before the server has answered", async () => {
    await open();
    await create("Fix login", "It **fails**");
    expect(field("Issue title")).toBeNull();
    expect(sent.map((row) => row.args)).toMatchObject([
      { title: "Fix login", description: "It **fails**", spaceId: "web", statusId: "todo" },
    ]);
    await act(async () => sent[0]!.created("WEB-1"));
    expect(toasts.map((row) => row.title)).toEqual(["Created WEB-1"]);
    expect(newIssues.read()).toEqual([]);
  });

  it("opens again with everything in it when the server refuses", async () => {
    await open();
    await create("Fix login", "It **fails**");
    await act(async () => sent[0]!.refused("Website is archived."));
    expect(field("Issue title")!.value).toBe("Fix login");
    expect(field("Issue description")!.value).toBe("It **fails**");
    expect(alert()).toBe("This issue wasn't created. Website is archived.");
    // Sent again and created: nothing left over.
    await click("Create issue");
    await act(async () => sent[1]!.created("WEB-1"));
    expect(field("Issue title")).toBeNull();
    expect(newIssues.read()).toEqual([]);
  });

  it("doesn't put the cursor in a title nobody asked for", async () => {
    const elsewhere = document.body.appendChild(document.createElement("input"));
    await open();
    await create("Fix login");
    elsewhere.focus();
    await act(async () => sent[0]!.refused("Website is archived."));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(field("Issue title")!.value).toBe("Fix login");
    expect(document.activeElement?.getAttribute("role")).toBe("dialog");
  });

  it("doesn't touch another issue that's being typed: the refused one comes after it", async () => {
    await open();
    await create("First");
    await open();
    await type("Issue title", "Second");
    await act(async () => sent[0]!.refused("Website is archived."));
    expect(field("Issue title")!.value).toBe("Second");
    expect(alert()).toContain("“First” wasn't created.");
    await click("Create issue");
    expect(sent[1]!.args).toMatchObject({ title: "Second" });
    expect(field("Issue title")!.value).toBe("First");
    expect(alert()).toBe("This issue wasn't created. Website is archived.");
  });

  it("nor one that only has something picked", async () => {
    const priority = () => document.querySelector<HTMLElement>("form [aria-label^=Priority]")!;
    await open();
    await create("First");
    await open();
    await act(async () => priority().click());
    await act(async () =>
      [...document.querySelectorAll<HTMLElement>("[role=menuitemradio]")]
        .find((row) => row.textContent?.includes("Urgent"))!
        .click(),
    );
    await act(async () => sent[0]!.refused("Website is archived."));
    expect(field("Issue title")!.value).toBe("");
    expect(priority().textContent).toContain("Urgent");
    expect(alert()).toContain("“First” wasn't created.");
  });

  it("takes the place of a dialog nothing was typed in yet", async () => {
    await open();
    await create("First");
    await open();
    await act(async () => sent[0]!.refused("Website is archived."));
    expect(field("Issue title")!.value).toBe("First");
    await click("Create issue");
    expect(field("Issue title")).toBeNull();
  });

  it("brings one back that was dropped by accident", async () => {
    await open();
    await create("First");
    await act(async () => sent[0]!.refused("Website is archived."));
    await click("Cancel");
    expect(field("Issue title")).toBeNull();
    expect(toasts.at(-1)!.title).toBe("Dropped “First”");
    await act(async () => toasts.at(-1)!.undo!());
    expect(field("Issue title")!.value).toBe("First");
  });

  it("“Create more” leaves an empty form with the title focused, however fast it goes", async () => {
    await open();
    await more();
    await create("One", "First description");
    expect(field("Issue title")!.value).toBe("");
    expect(field("Issue description")!.value).toBe("");
    expect(document.activeElement).toBe(field("Issue title"));
    await create("Two");
    await create("Three");
    expect(sent.map((row) => row.args.title)).toEqual(["One", "Two", "Three"]);

    // The middle one is refused while a fourth is being typed.
    await type("Issue title", "Four");
    await act(async () => {
      sent[0]!.created("WEB-1");
      sent[1]!.refused("Website is archived.");
      sent[2]!.created("WEB-2");
    });
    expect(field("Issue title")!.value).toBe("Four");
    await click("Create issue");
    expect(field("Issue title")!.value).toBe("Two");
    // Still creating more once that one is done.
    await click("Create issue");
    expect(sent.map((row) => row.args.title)).toEqual(["One", "Two", "Three", "Four", "Two"]);
    expect(field("Issue title")!.value).toBe("");
  });

  it("comes back in whichever page is open by then, and only to who typed it", async () => {
    await open();
    await create("First");
    await act(async () => root.unmount());
    await act(async () => sent[0]!.refused("Website is archived."));
    newIssues.put({ ...newIssues.read()[0]!, id: "bob's", by: "bob" });
    await mount();
    expect(field("Issue title")!.value).toBe("First");
    await click("Cancel");
    expect(field("Issue title")).toBeNull();
  });

  it("ignores the second click of a double click, and Cmd+Enter held down", async () => {
    const press = (element: Element) =>
      act(async () => {
        const init = { bubbles: true, cancelable: true, detail: 1, clientX: 900, clientY: 500 };
        element.dispatchEvent(new MouseEvent("click", init));
      });
    await open();
    await create("First");
    await open();
    await type("Issue title", "Second");
    await act(async () => sent[0]!.refused("Website is archived."));
    await press(button("Create issue"));
    // The first one is back in the same place, and nobody has seen why yet.
    expect(field("Issue title")!.value).toBe("First");
    await press(button("Create issue"));
    await act(async () =>
      field("Issue title")!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", metaKey: true, repeat: true, bubbles: true }),
      ),
    );
    expect(sent.map((row) => row.args.title)).toEqual(["First", "Second"]);
    expect(field("Issue title")!.value).toBe("First");
  });

  it("leaves nothing behind when the shell closes it, on a move to another page", async () => {
    await open();
    await create("First");
    await open();
    await more();
    await type("Issue title", "Never mind");
    await act(async () => ask(null));
    expect(field("Issue title")).toBeNull();
    await open();
    // Nothing was typed in this one, so the one that comes back takes its place.
    await act(async () => sent[0]!.refused("Website is archived."));
    expect(field("Issue title")!.value).toBe("First");
    // And it's one at a time again.
    await click("Create issue");
    expect(field("Issue title")).toBeNull();
  });

  it("needs a title", async () => {
    await open();
    await click("Create issue");
    expect(alert()).toBe("Give the issue a title.");
    expect(sent).toEqual([]);
  });
});

describe("stillPossible", () => {
  const issue: NewIssue = {
    spaceId: space._id,
    title: "Fix login",
    description: "Text",
    statusId: id("todo"),
    priority: 2,
    assigneeId: me._id,
    labelIds: [id("bug")],
    dueDate: "2027-01-31",
  };

  it("leaves an issue alone when nothing changed", () => {
    expect(stillPossible(issue, data, id("other"))).toEqual(issue);
  });

  it("takes out what's gone, and keeps the rest", () => {
    const old: NewIssue = {
      ...issue,
      spaceId: id("archived"),
      parent: { _id: id("i-1"), key: "OLD-1", title: "Parent" },
      statusId: id("gone"),
      assigneeId: id("gone"),
      labelIds: [id("gone"), id("bug")],
      projectId: id("gone"),
    };
    expect(stillPossible(old, data, space._id)).toEqual({
      ...issue,
      parent: undefined,
      assigneeId: undefined,
      projectId: undefined,
    });
  });
});
