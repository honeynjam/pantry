import type { Id } from "@pantry/backend/dataModel";
import { describe, expect, it } from "vitest";
import { inPlaceOf, type Spot } from "./list-place";

/** "todo: 1 2 3 | doing: 4 5" */
const list = (text: string): Spot[] =>
  text.split("|").flatMap((section) => {
    const [status, rows] = section.trim().split(":");
    return (rows ?? "")
      .trim()
      .split(" ")
      .filter(Boolean)
      .map((id) => ({ _id: id as Id<"issues">, statusId: status as Id<"statuses"> }));
  });
const before = list("todo: 1 2 3 | doing: 4 5");
const back = (left: string, now: string) => inPlaceOf(left as Id<"issues">, before, list(now));

describe("the issue to go back to", () => {
  it("is the one that was left, also when others moved around it", () => {
    expect(back("2", "todo: 1 2 3 | doing: 4 5")).toBe("2");
    expect(back("2", "todo: 9 1 2 8 3 | doing: 4 5")).toBe("2");
    expect(back("2", "todo: 2 3 | doing: 1 4 5")).toBe("2");
    expect(back("5", "todo: 1 2 3 | doing: 4 5")).toBe("5");
  });

  it("is the one that took its place when it went somewhere else", () => {
    expect(back("2", "todo: 1 3 | doing: 4 5 2")).toBe("3");
    expect(back("2", "todo: 1 3 | doing: 4 5")).toBe("3");
    expect(back("2", "todo: 1 | doing: 4 5")).toBe("1");
    expect(back("1", "todo: 2 3 | doing: 4 1 5")).toBe("2");
  });

  it("is the last one of its section when it was the last", () => {
    expect(back("3", "todo: 1 2 | doing: 4 5 3")).toBe("2");
    expect(back("5", "todo: 1 2 3 5 | doing: 4")).toBe("4");
  });

  it("goes on to the next section when its own is empty", () => {
    expect(back("5", "todo: 1 2 3")).toBe("3");
    expect(inPlaceOf("1" as Id<"issues">, list("todo: 1 | doing: 4"), list("doing: 4"))).toBe("4");
    expect(back("2", "")).toBeNull();
  });
});
