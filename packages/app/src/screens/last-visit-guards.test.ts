// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LastVisit } from "../last-visit";
import { EditControls, Editing } from "../issues/editing";
import { KeptCopyBoundary } from "./last-visit-guards";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let box: HTMLElement;
beforeEach(() => {
  // React writes every caught error to the console.
  vi.spyOn(console, "error").mockImplementation(() => {});
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box, { onUncaughtError: () => {} });
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.restoreAllMocks();
});

describe("KeptCopyBoundary", () => {
  function device(kept: string[]) {
    const drop = vi.fn((name: string) => void kept.splice(kept.indexOf(name), 1));
    return { kept, drop, visit: { drop } as unknown as LastVisit };
  }
  const draw = (visit: LastVisit, copies: string[], Page: () => string) =>
    act(async () =>
      root.render(
        createElement(KeptCopyBoundary, { visit, copies, children: createElement(Page) }),
      ),
    );

  it("drops a copy the page breaks on, and loads the page without it", async () => {
    const { kept, drop, visit } = device(["issue:PAN-1", "issue:PAN-2", "mine"]);
    await draw(visit, ["issue:PAN-1", "mine"], () => {
      if (kept.includes("mine")) throw new Error("Damaged");
      return "Loading";
    });
    expect(box.textContent).toBe("Loading");
    expect(drop.mock.calls.map(([name]) => name)).toEqual(["issue:PAN-1", "mine"]);
    expect(kept).toEqual(["issue:PAN-2"]);
  });

  it("passes on an error that wasn't the copy's", async () => {
    const { drop, visit } = device(["issue:PAN-1"]);
    const broken = () => {
      throw new Error("Not the copy");
    };
    await expect(draw(visit, ["issue:PAN-1"], broken)).rejects.toThrow("Not the copy");
    expect(drop).toHaveBeenCalledTimes(1);
  });

  it("does nothing on a page without a copy", async () => {
    const { drop, visit } = device([]);
    const broken = () => {
      throw new Error("Not a copy");
    };
    await expect(draw(visit, [], broken)).rejects.toThrow("Not a copy");
    expect(drop).not.toHaveBeenCalled();
  });
});

describe("EditControls", () => {
  it("turns off and on without drawing what's in it again", async () => {
    const draws = vi.fn();
    const Row = () => {
      draws();
      return "Status";
    };
    const rows = createElement(EditControls, { children: createElement(Row) });
    const page = (allowed: boolean) =>
      act(async () => root.render(createElement(Editing, { allowed, children: rows })));
    // What a disabled fieldset does to the buttons in it is the browser's part (happy-dom leaves it out).
    const isOff = () => box.querySelector("fieldset")!.disabled;
    await page(false);
    expect(isOff()).toBe(true);
    await page(true);
    expect(isOff()).toBe(false);
    expect(draws).toHaveBeenCalledTimes(1);
  });
});
