import * as React from "react";
import { PersonAvatar } from "@pantry/ui/components/avatar-stack";
import { IssueKey } from "@pantry/ui/components/issue-key";
import { LabelChip } from "@pantry/ui/components/label-chip";
import { PriorityGlyph } from "@pantry/ui/components/priority-glyph";
import { ProjectChip } from "@pantry/ui/components/project-chip";
import { StatusGlyph } from "@pantry/ui/components/status-glyph";
import type { Priority, StatusCategory } from "@pantry/ui/lib/issue-meta";
import { cn } from "@pantry/ui/lib/utils";
import { issueKey } from "@/lib/content";

export const people = {
  ana: { name: "Ana Ruiz" },
  leo: { name: "Leo Park" },
};

type Tag = { name: string; color: string };
export type MockIssue = {
  n: number;
  title: string;
  status: StatusCategory;
  priority: Priority;
  assignee?: { name: string };
  label?: Tag;
  project?: Tag;
};

const feature = { name: "Feature", color: "blue" };
const bug = { name: "Bug", color: "red" };
const design = { name: "Design", color: "violet" };
const launch = { name: "Launch", color: "violet" };
const palette = { name: "Search", color: "teal" };

/** The issue the agent works on in every picture. */
export const AGENT_ISSUE = 42;

export const issues: MockIssue[] = [
  {
    n: AGENT_ISSUE,
    title: "Rank exact key matches first",
    status: "unstarted",
    priority: 2,
    assignee: people.ana,
    label: feature,
    project: palette,
  },
  {
    n: 44,
    title: "Board columns scroll on small screens",
    status: "unstarted",
    priority: 3,
    assignee: people.leo,
    label: bug,
  },
  { n: 45, title: "Show due dates in My issues", status: "unstarted", priority: 4, label: feature },
  {
    n: 40,
    title: "Invite links expire after seven days",
    status: "started",
    priority: 1,
    assignee: people.ana,
    label: bug,
    project: launch,
  },
  {
    n: 39,
    title: "Sidebar remembers when it’s folded",
    status: "started",
    priority: 3,
    assignee: people.leo,
    label: design,
  },
  {
    n: 36,
    title: "Show who moved an issue",
    status: "review",
    priority: 2,
    assignee: people.ana,
    label: feature,
    project: launch,
  },
  {
    n: 31,
    title: "Import issues from a CSV",
    status: "done",
    priority: 2,
    assignee: people.leo,
    label: feature,
    project: launch,
  },
  {
    n: 28,
    title: "Dark theme for the docs",
    status: "done",
    priority: 4,
    assignee: people.ana,
    label: design,
  },
];

export const STATUS_ORDER: StatusCategory[] = ["unstarted", "started", "review", "done"];
export const STATUS_NAME: Record<StatusCategory, string> = {
  backlog: "Backlog",
  unstarted: "Todo",
  started: "In Progress",
  review: "In Review",
  done: "Done",
  canceled: "Canceled",
};

export function Assignee({ person }: { person?: { name: string } }) {
  if (!person) {
    return (
      <span className="border-border-strong size-5 shrink-0 rounded-full border border-dashed" />
    );
  }
  return <PersonAvatar person={person} size="sm" />;
}

/** One list row, matching the app's. */
export function IssueRow({ issue, selected }: { issue: MockIssue; selected?: boolean }) {
  return (
    <div
      className={cn(
        "h-row flex items-center gap-2.5 rounded-[12px] px-3 text-sm transition-colors duration-(--duration-standard)",
        selected && "bg-selected",
      )}
    >
      <PriorityGlyph priority={issue.priority} />
      <IssueKey value={issueKey(issue.n)} className="w-12" />
      <StatusGlyph category={issue.status} />
      <span className="text-foreground min-w-0 flex-1 truncate">{issue.title}</span>
      {issue.project && <ProjectChip {...issue.project} className="max-md:hidden" />}
      {issue.label && <LabelChip {...issue.label} className="max-sm:hidden" />}
      <Assignee person={issue.assignee} />
    </div>
  );
}

export function GroupHeader({ status, count }: { status: StatusCategory; count: number }) {
  return (
    <div className="bg-surface-muted mb-1 flex h-9 items-center gap-2 rounded-[12px] px-3 text-sm">
      <StatusGlyph category={status} />
      <span className="text-foreground font-medium">{STATUS_NAME[status]}</span>
      <span className="text-muted-foreground tabular">{count}</span>
    </div>
  );
}

/** One board card, matching the app's. */
export function IssueCard({ issue }: { issue: MockIssue }) {
  return (
    <div className="border-border bg-tile rounded-[12px] border px-3.5 pt-2.5 pb-3 text-sm">
      <div className="flex h-6 items-center gap-1.5">
        <IssueKey value={issueKey(issue.n)} />
        {issue.project && (
          <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs before:content-['·']">
            <ProjectChip {...issue.project} className="text-muted-foreground" />
          </span>
        )}
        <span className="ml-auto flex">
          <Assignee person={issue.assignee} />
        </span>
      </div>
      <p className="text-foreground mt-1 leading-5 font-medium">{issue.title}</p>
      <div className="mt-2 flex items-center gap-2">
        <PriorityGlyph priority={issue.priority} />
        {issue.label && <LabelChip {...issue.label} />}
      </div>
    </div>
  );
}
