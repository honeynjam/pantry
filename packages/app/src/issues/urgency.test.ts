import type { Id } from "@pantry/backend/dataModel";
import { describe, expect, it } from "vitest";
import type { ListIssue } from "./lookups";
import { byUrgency } from "./urgency";

const [todo, started] = ["todo", "started"] as Id<"statuses">[];
const statuses = [{ _id: todo! }, { _id: started! }];

type Fields = Partial<Pick<ListIssue, "dueDate" | "statusId" | "priority">>;
const issue = (name: string, fields: Fields = {}) => ({
  name,
  statusId: todo!,
  priority: 0 as ListIssue["priority"],
  updatedAt: 1,
  ...fields,
});

const order = (...issues: ReturnType<typeof issue>[]) =>
  issues.sort(byUrgency(statuses)).map((item) => item.name);

describe("byUrgency", () => {
  it("puts dated issues first, soonest first", () => {
    expect(
      order(
        issue("undated and urgent", { priority: 1 }),
        issue("later", { dueDate: "2026-12-28" }),
        issue("overdue", { dueDate: "2026-12-01" }),
      ),
    ).toEqual(["overdue", "later", "undated and urgent"]);
  });

  it("then goes by how far along an issue is, then by priority, with no priority last", () => {
    expect(
      order(
        issue("none"),
        issue("low", { priority: 4 }),
        issue("urgent", { priority: 1 }),
        issue("started", { statusId: started! }),
      ),
    ).toEqual(["started", "urgent", "low", "none"]);
  });
});
