// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ignoreSecondClick } from "./second-click";

describe("ignoreSecondClick", () => {
  const button = document.body.appendChild(document.createElement("button"));
  const seen = vi.fn((event: Event) => event.type);
  button.addEventListener("mousedown", seen);
  button.addEventListener("click", seen);
  let now = 0;

  /** One event at `at` ms, whether anything on the page saw it. A browser that counts says so in `detail`. */
  function press(at: number, init: MouseEventInit & { type?: string } = {}) {
    const { type = "click", ...rest } = init;
    const event = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      detail: 1,
      clientX: 100,
      clientY: 100,
      ...rest,
    });
    Object.defineProperty(event, "timeStamp", { value: now + at });
    seen.mockClear();
    button.dispatchEvent(event);
    return seen.mock.calls.length === 1 && !event.defaultPrevented;
  }

  beforeEach(() => {
    now += 60_000;
    press(0);
    ignoreSecondClick();
  });
  afterEach(() => {
    // Leaves nothing armed for the next one.
    now += 60_000;
    press(0);
  });

  it("stops the next click in the same place, with its mousedown, and the one after that", () => {
    expect(press(120, { type: "mousedown" })).toBe(false);
    expect(press(150, { clientX: 106 })).toBe(false);
    expect(press(300)).toBe(false);
  });

  it("goes by the browser's own count where there is one", () => {
    expect(press(700, { detail: 2 })).toBe(false);
  });

  it("lets a new click through: later, somewhere else, or from the keyboard", () => {
    expect(press(150, { detail: 0, clientX: 0, clientY: 0 })).toBe(true);
    expect(press(150, { clientY: 140 })).toBe(true);
    // And that one starts over.
    expect(press(200, { clientY: 140 })).toBe(true);
    now += 60_000;
    press(0);
    ignoreSecondClick();
    expect(press(501)).toBe(true);
  });

  it("leaves other double clicks alone", () => {
    now += 60_000;
    expect(press(0)).toBe(true);
    expect(press(100, { detail: 2 })).toBe(true);
  });
});
