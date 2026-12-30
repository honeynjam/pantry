// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NavigationProvider, type Navigation } from "../navigation";
import { useIssueFilters } from "./filter-bar";
import { EMPTY_FILTERS, toggleValue } from "./filters";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** The address changes at once, but the page is only drawn again when a test calls `draw()`, like a real click. */
describe("useIssueFilters", () => {
  let root: Root;
  let address: string;
  let hook: ReturnType<typeof useIssueFilters>;

  function Page() {
    hook = useIssueFilters();
    return null;
  }

  async function draw() {
    const navigation: Navigation = {
      pathname: "/spaces/PAN",
      search: address,
      currentSearch: () => address,
      currentPathname: () => "/spaces/PAN",
      navigate: (to) => {
        address = to.replace("/spaces/PAN", "");
      },
      Link: () => null,
    };
    await act(async () =>
      root.render(
        createElement(NavigationProvider, { value: navigation, children: createElement(Page) }),
      ),
    );
  }

  beforeEach(async () => {
    address = "";
    root = createRoot(document.createElement("div"));
    await draw();
  });
  afterEach(() => act(async () => root.unmount()));

  it("counts a second click made before the first one is drawn", async () => {
    await act(async () => {
      hook.setFilters((now) => toggleValue(now, "status", "todo"));
      hook.setFilters((now) => toggleValue(now, "priority", 1));
    });
    expect(address).toBe("?status=todo&priority=urgent");
    await draw();
    expect(hook.filters).toMatchObject({ status: ["todo"], priority: [1] });
  });

  it("two clicks on the same value turn it on and off again", async () => {
    await act(async () => {
      hook.setFilters((now) => toggleValue(now, "label", "bug"));
      hook.setFilters((now) => toggleValue(now, "label", "bug"));
    });
    expect(address).toBe("");
  });

  it("keeps the grouping and the title text when a filter changes", async () => {
    address = "?group=project";
    await draw();
    await act(async () => hook.setTitle("login"));
    await act(async () => hook.setFilters((now) => toggleValue(now, "status", "todo")));
    expect(address).toBe("?group=project&status=todo&q=login");
    await draw();
    await act(async () => hook.setFilters(() => EMPTY_FILTERS));
    expect(address).toBe("?group=project");
    expect(hook.filters.q).toBe("");
  });
});
