import { describe, expect, it } from "vitest";
import { arrivedAt, cameBackTo, goingTo } from "./came-back";

const list = "/spaces/PAN?priority=high,low";
const go = (address: string, back = false) => {
  goingTo(address, back);
  arrivedAt(address);
};

describe("coming back to a page", () => {
  it("isn't when a link opens it", () => {
    goingTo("/spaces/PAN?priority=high%2Clow");
    // The list asks before the shell has seen the new address, and a slow one after.
    expect(cameBackTo(list)).toBe(false);
    arrivedAt(list);
    expect(cameBackTo(list)).toBe(false);
  });

  it("is with Esc", () => {
    go(list);
    go("/issues/PAN-1");
    goingTo(list, true);
    expect(cameBackTo(list)).toBe(true);
  });

  it("is with the browser's buttons, which only change the address", () => {
    go(list);
    go("/issues/PAN-1");
    expect(cameBackTo(list)).toBe(true);
    arrivedAt(list);
    // Back once more, and forward again.
    arrivedAt("/home");
    expect(cameBackTo(list)).toBe(true);
  });

  it("isn't another list", () => {
    go("/spaces/PAN/board");
    expect(cameBackTo("/spaces/PAN/board")).toBe(false);
    go("/spaces/PAN?label=bug");
    expect(cameBackTo("/spaces/PAN?label=bug")).toBe(false);
  });
});
