// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InlineInput } from "./inline-input";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

let root: Root;
let box: HTMLElement;
beforeEach(() => {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

const input = () => box.querySelector("input")!;
function type(text: string) {
  act(() => input().focus());
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), text);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Shows `value`. `finish` ends the longest running save. */
function show(value: string) {
  const running: (() => void)[] = [];
  const onSave = vi.fn(() => new Promise<void>((resolve) => running.push(resolve)));
  act(() => root.render(createElement(InlineInput, { value, onSave })));
  return { onSave, finish: () => act(async () => running.shift()!()) };
}

it("keeps the new name while it's saved", async () => {
  const { onSave, finish } = show("Bug");
  type("Defect ");
  act(() => input().blur());
  expect(onSave).toHaveBeenCalledWith("Defect");
  expect(input().value).toBe("Defect");
  // Looking at it again in the meantime saves nothing.
  act(() => input().focus());
  act(() => input().blur());
  expect(onSave).toHaveBeenCalledTimes(1);
  show("Defect");
  await finish();
  expect(input().value).toBe("Defect");
});

it("has the old name back when it couldn't be saved", async () => {
  const { finish } = show("Bug");
  type("Taken");
  act(() => input().blur());
  await finish();
  expect(input().value).toBe("Bug");
});

it("shows the last name of two in a row until that one is saved", async () => {
  const { onSave, finish } = show("One");
  type("Two");
  act(() => input().blur());
  type("Three");
  act(() => input().blur());
  expect(onSave.mock.calls).toEqual([["Two"], ["Three"]]);
  expect(input().value).toBe("Three");
  await finish();
  expect(input().value).toBe("Three");
  await finish();
  expect(input().value).toBe("One");
});

it("doesn't put an old name back that changed elsewhere while the field had the focus", () => {
  show("Bug");
  act(() => input().focus());
  const { onSave } = show("Defect");
  act(() => input().blur());
  expect(onSave).not.toHaveBeenCalled();
  expect(input().value).toBe("Defect");
});
