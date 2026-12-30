// @vitest-environment happy-dom
import { DndContext, TouchSensor, useDraggable } from "@dnd-kit/core";
import { act, createElement, memo } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useDragSensors } from "./drag-sensors";
import { Editing } from "./editing";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const SENSORS = { mouse: {}, touch: {}, keyboard: {} };

it("dragging starts once issues may be changed, without drawing the rows again", async () => {
  const setup = vi.spyOn(TouchSensor, "setup");
  const [draws, started] = [vi.fn(), vi.fn()];
  const Row = memo(function Row() {
    draws();
    const { setNodeRef, listeners } = useDraggable({ id: "PAN-1" });
    return createElement("div", { ref: setNodeRef, ...listeners }, "PAN-1");
  });
  const rows = createElement(Row);
  const List = () =>
    createElement(DndContext, { sensors: useDragSensors(SENSORS), onDragStart: started }, rows);
  const list = createElement(List);
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const page = (allowed: boolean) =>
    act(async () => root.render(createElement(Editing, { allowed, children: list })));
  const press = () =>
    act(async () => {
      const row = [...box.querySelectorAll("div")].find((el) => el.textContent === "PAN-1")!;
      row.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    });

  await page(false);
  // Without this one a finger scrolls the board on an iPhone instead of dragging the card.
  expect(setup).toHaveBeenCalledTimes(1);
  await press();
  expect(started).not.toHaveBeenCalled();
  const before = draws.mock.calls.length;
  await page(true);
  expect(draws).toHaveBeenCalledTimes(before);
  await press();
  expect(started).toHaveBeenCalledTimes(1);
  await act(async () => root.unmount());
});
