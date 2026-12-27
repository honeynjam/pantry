import { beforeEach, describe, expect, it } from "vitest";
import { backFromIssue, projectFromIssue, rememberList } from "./locations";

const launch = { name: "Launch" };
const social = { name: "Social media" };
const visit = (href: string) => {
  const [pathname, query] = href.split("?");
  rememberList(pathname!, query ? `?${query}` : "");
};

// Home isn't a list: it forgets the one before it.
beforeEach(() => visit("/"));

describe("going back from an issue", () => {
  it("returns to the list or board it was opened from, filters included", () => {
    for (const list of [
      "/spaces/PAN?project=launch",
      "/spaces/PAN/board?project=launch&priority=high",
      "/spaces/PAN",
      "/my-issues?label=bug",
    ]) {
      visit(list);
      visit("/issues/PAN-1");
      expect(backFromIssue("PAN", launch)).toBe(list);
      // On to a sub-issue: still the same list.
      visit("/issues/PAN-2");
      expect(backFromIssue("PAN", launch)).toBe(list);
    }
  });

  it("goes to the issue's project when it wasn't opened from a list", () => {
    visit("/issues/PAN-1");
    expect(backFromIssue("PAN", launch)).toBe("/spaces/PAN?project=launch");
    expect(backFromIssue("PAN", social)).toBe("/spaces/PAN?project=social-media");
  });

  it("goes to the space when the issue has no project", () => {
    visit("/issues/PAN-1");
    expect(backFromIssue("PAN")).toBe("/spaces/PAN");
  });

  it("forgets the list once you've been somewhere else", () => {
    for (const other of ["/", "/needs-you", "/chefs/abc", "/spaces/PAN/settings"]) {
      visit("/spaces/PAN");
      visit(other);
      visit("/issues/PAN-1");
      expect(backFromIssue("PAN", launch)).toBe("/spaces/PAN?project=launch");
    }
  });

  it("ignores another space's list (the issue came from search)", () => {
    visit("/spaces/WEB?project=docs");
    visit("/issues/PAN-1");
    expect(backFromIssue("PAN", launch)).toBe("/spaces/PAN?project=launch");
  });
});

describe("the project in an issue's header", () => {
  it("keeps the view and filters when that's where the issue was opened from", () => {
    visit("/spaces/PAN/board?project=launch&priority=high");
    visit("/issues/PAN-1");
    expect(projectFromIssue("PAN", launch)).toBe("/spaces/PAN/board?project=launch&priority=high");
  });

  it("is the project's list from anywhere else", () => {
    for (const from of [
      "/",
      "/my-issues",
      "/spaces/PAN",
      "/spaces/PAN?project=launch,social-media",
      "/spaces/PAN?project=social-media",
      "/spaces/WEB?project=launch",
    ]) {
      visit(from);
      visit("/issues/PAN-1");
      expect(projectFromIssue("PAN", launch)).toBe("/spaces/PAN?project=launch");
    }
  });
});
