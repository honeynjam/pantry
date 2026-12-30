// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Editing } from "../../issues/editing";
import { NavigationProvider } from "../../navigation";
import type { WorkspaceData } from "../../shell/app-shell";
import { screen } from "./settings-page";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const changes = vi.hoisted(() => [] as unknown[]);
vi.mock("convex/react", async (original) => ({
  ...(await original<object>()),
  useMutation: () => {
    const run = async (args: unknown) => void changes.push(args);
    return Object.assign(run, { withOptimisticUpdate: () => run });
  },
}));
vi.mock("../../shell/app-commands", () => ({ useAppCommands: () => ({ newChef: () => {} }) }));

const me = { _id: "ada", displayName: "Ada", role: "owner" };
const status = (name: string) => ({ _id: name, name, category: "unstarted", color: "gray" });
const data = {
  me,
  members: [me],
  workspace: { name: "Acme", mode: "product" },
  statuses: [status("Todo"), status("Doing")],
  labels: [{ _id: "bug", name: "Bug", color: "red" }],
  spaces: [],
  projects: [],
  chefSpaces: [],
} as unknown as WorkspaceData;

const box = document.createElement("div");
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  document.body.replaceChildren(box);
  root = createRoot(box);
  changes.length = 0;
});
afterEach(() => act(() => root.unmount()));

function show(section: "statuses" | "general" | "labels", allowed: boolean) {
  const navigation = {
    pathname: `/settings/${section}`,
    search: "",
    currentSearch: () => "",
    currentPathname: () => `/settings/${section}`,
    navigate: () => {},
    Link: () => null,
  };
  const page = createElement(screen.Body, { data, at: { screen: "settings", section } });
  act(() =>
    root.render(
      createElement(NavigationProvider, {
        value: navigation,
        children: createElement(Editing, { allowed, children: page }),
      }),
    ),
  );
}

const find = (selector: string) => box.querySelector<HTMLElement>(selector)!;

// The workspace may be the copy from the last visit: saving would overwrite what's newer. (happy-dom doesn't know that
// a fieldset turns off what's in it, so this looks at the fieldset.)
it.each([
  ["statuses", "[aria-label='Move Todo down']"],
  ["labels", "[aria-label='Name of Bug']"],
  ["general", "[aria-label='Use chefs']"],
] as const)("turns off what changes %s until the workspace is live", (section, control) => {
  const isOff = () => find(control).closest("fieldset")!.disabled;
  show(section, false);
  expect(isOff()).toBe(true);
  show(section, true);
  expect(isOff()).toBe(false);
});

// A fieldset does nothing for these: they're no form controls.
it("doesn't turn chefs on before that either", async () => {
  const on = () => box.querySelectorAll<HTMLElement>("[aria-label='Use chefs'] [role=radio]")[1]!;
  show("general", false);
  await act(async () => on().click());
  expect(changes).toEqual([]);
  show("general", true);
  await act(async () => on().click());
  expect(changes).toEqual([{ on: true }]);
});
