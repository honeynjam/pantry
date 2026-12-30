// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NewIssueRequest } from "../issues/new-issue";
import { NavigationProvider } from "../navigation";
import { AppCommandsProvider, useAppCommands, type AppCommands } from "./app-commands";
import type { WorkspaceData } from "./app-shell";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const shown = vi.hoisted(() => ({
  palette: false,
  request: null as NewIssueRequest | null,
}));
vi.mock("../palette/command-palette", () => ({
  CommandPalette: ({ open }: { open: boolean }) => {
    shown.palette = open;
    return null;
  },
}));
vi.mock("../issues/new-issue-dialog", () => ({
  NewIssueDialog: ({ request }: { request: NewIssueRequest | null }) => {
    shown.request = request;
    return null;
  },
}));
vi.mock("./shortcut-help", () => ({ ShortcutHelp: () => null }));
vi.mock("@pantry/ui/components/sidebar", () => ({ useSidebar: () => ({ toggleSidebar() {} }) }));

const data = {
  me: { _id: "ada" },
  members: [],
  workspace: {},
  spaces: [
    { _id: "pan", key: "PAN" },
    { _id: "web", key: "WEB" },
  ],
  projects: [{ _id: "beta", spaceId: "pan", name: "Beta" }],
} as unknown as WorkspaceData;

/** The address changes at once; the new page is only drawn when a test calls `draw()`, like a real move. */
describe("moving to another page", () => {
  let root: Root;
  let address: string;
  let commands: AppCommands;

  function Page() {
    commands = useAppCommands();
    return null;
  }
  function draw() {
    const [pathname = "", search] = address.split("?");
    const value = {
      pathname,
      search: search ? `?${search}` : "",
      currentPathname: () => address.split("?")[0]!,
      currentSearch: () => (address.includes("?") ? `?${address.split("?")[1]}` : ""),
      navigate: () => {},
      Link: () => null,
    };
    act(() =>
      root.render(
        createElement(NavigationProvider, {
          value,
          children: createElement(AppCommandsProvider, { data, children: createElement(Page) }),
        }),
      ),
    );
  }

  beforeEach(() => {
    address = "/spaces/PAN?project=beta";
    root = createRoot(document.createElement("div"));
    draw();
  });
  afterEach(() => act(() => root.unmount()));

  it("closes what was open over the last one", () => {
    act(() => commands.openPalette());
    expect(shown.palette).toBe(true);
    address = "/issues/PAN-1";
    draw();
    expect(shown.palette).toBe(false);
  });

  it("keeps what was opened while the new one was on its way", () => {
    address = "/spaces/WEB";
    act(() => commands.openPalette());
    draw();
    expect(shown.palette).toBe(true);
    // From then on it's over that page, and goes with it.
    address = "/";
    draw();
    expect(shown.palette).toBe(false);
  });

  it("starts a new issue with what fits the new one", () => {
    act(() => commands.newIssue());
    expect(shown.request).toEqual({ projectId: "beta" });
    address = "/my-issues";
    act(() => commands.newIssue());
    draw();
    expect(shown.request).toEqual({ assigneeId: "ada" });
  });
});
