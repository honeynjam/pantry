// @vitest-environment happy-dom
import type { Id } from "@pantry/backend/dataModel";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAhead, watchForNext } from "./fetch-ahead";

describe("fetchAhead", () => {
  const spaces = [{ _id: "s1" as Id<"spaces">, key: "PAN" }];
  const asked = (href: string) => {
    const issues = vi.fn();
    const pages = vi.fn();
    fetchAhead({ nextIssues: shelf(issues), nextPages: shelf(pages) }, spaces, href);
    return { issues: issues.mock.calls, pages: pages.mock.calls };
  };
  const shelf = (fetch: () => void) => ({ fetch, show: () => () => {}, stop: () => {} });

  it("asks for what each page shows", () => {
    expect(asked("/issues/PAN-1")).toEqual({ issues: [["issue", { key: "PAN-1" }]], pages: [] });
    const list = [["list", { spaceId: "s1", includeDone: false }]];
    expect(asked("/spaces/PAN?status=todo").pages).toEqual(list);
    expect(asked("/spaces/PAN/board").pages).toEqual(list);
    expect(asked("/needs-you").pages).toEqual([["waiting", {}]]);
  });

  it("asks for nothing when the page has it already, doesn't exist or isn't ours", () => {
    for (const href of [
      "/",
      "/settings/members",
      "/spaces/NOPE",
      "https://example.com/issues/PAN-1",
    ])
      expect(asked(href)).toEqual({ issues: [], pages: [] });
  });
});

describe("watchForNext", () => {
  let next: string[];
  let stop: () => void;
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <div data-issue-id="1"><button>Status</button><a href="/one"><b>One</b></a></div>
      <div data-issue-id="2" tabindex="0"><a href="/two" tabindex="-1"></a></div>`;
    next = [];
    stop = watchForNext(document, (href) => next.push(href));
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
  });
  const send = (type: string, selector: string, init: PointerEventInit = {}) =>
    document
      .querySelector(selector)!
      .dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "mouse", ...init }));

  it("waits until the pointer rests on a link", () => {
    send("pointerover", "b");
    vi.advanceTimersByTime(50);
    send("pointerover", "a");
    vi.advanceTimersByTime(29);
    expect(next).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(next).toEqual(["/one"]);
  });

  it("skips what the pointer only crosses, drags over, or can't open", () => {
    send("pointerover", "b");
    vi.advanceTimersByTime(50);
    send("pointerover", "button");
    send("pointerover", "a", { buttons: 1 });
    vi.advanceTimersByTime(500);
    expect(next).toEqual([]);
  });

  it("doesn't wait for a press, and leaves the other buttons and passing fingers alone", () => {
    send("pointerover", "b", { pointerType: "touch" });
    send("pointerdown", "b", { button: 2 });
    expect(next).toEqual([]);
    send("pointerdown", "b", { pointerType: "touch" });
    vi.advanceTimersByTime(500);
    expect(next).toEqual(["/one"]);
  });

  it("follows the keyboard, also to a card whose link can't be focused", () => {
    document.querySelector<HTMLElement>("a")!.focus();
    vi.advanceTimersByTime(79);
    document.querySelector<HTMLElement>('[data-issue-id="2"]')!.focus();
    vi.advanceTimersByTime(80);
    expect(next).toEqual(["/two"]);
  });

  it("stops", () => {
    send("pointerover", "b");
    stop();
    send("pointerdown", "b");
    vi.advanceTimersByTime(500);
    expect(next).toEqual([]);
  });
});
