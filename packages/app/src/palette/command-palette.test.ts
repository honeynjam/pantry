// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NavigationProvider } from "../navigation";
import { CommandPalette } from "./command-palette";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const data = vi.hoisted(() => {
  const me = { _id: "ada", displayName: "Ada", role: "owner" };
  return { me, members: [me], workspace: {}, statuses: [], labels: [], spaces: [], projects: [] };
});
vi.mock("../shell/app-commands", () => ({ useAppCommands: () => ({ data }) }));
vi.mock("../providers", () => ({ useSignOut: () => () => {} }));
vi.mock("@pantry/ui/lib/theme", () => ({ useTheme: () => ({ setTheme: () => {} }) }));
vi.mock("convex/react", async (original) => ({
  ...(await original<object>()),
  useConvex: () => ({}),
  useQuery: () => undefined,
}));

const box = document.createElement("div");
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  document.body.replaceChildren(box);
  root = createRoot(box);
});
afterEach(() => act(() => root.unmount()));

const navigation = {
  pathname: "/",
  search: "",
  currentSearch: () => "",
  currentPathname: () => "/",
  navigate: () => {},
  Link: () => null,
};
const show = (open: boolean) =>
  act(() =>
    root.render(
      createElement(NavigationProvider, {
        value: navigation,
        children: createElement(CommandPalette, { open, onOpenChange: () => {} }),
      }),
    ),
  );
const input = () => document.querySelector<HTMLInputElement>("[role=dialog] input")!;

/** The shell keeps the palette from one page to the next, and closes it by itself when a row is picked. */
it("starts empty after it was closed from outside", () => {
  show(true);
  const type = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    type.call(input(), "PAN-1");
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(input().value).toBe("PAN-1");
  show(false);
  show(true);
  expect(input().value).toBe("");
});
