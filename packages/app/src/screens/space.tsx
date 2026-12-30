"use client";

import { motion } from "@pantry/ui/lib/motion";
import type { Doc, Id } from "@pantry/backend/dataModel";
import type { Project } from "@pantry/backend/model";
import { Button } from "@pantry/ui/components/button";
import { keyColumn } from "@pantry/ui/components/issue-key";
import { StatusGlyph } from "@pantry/ui/components/status-glyph";
import { cn } from "@pantry/ui/lib/utils";
import { SegmentedControl } from "@pantry/ui/components/segmented-control";
import { HistoryIcon, InboxIcon, LayersIcon, PlusIcon, SearchXIcon } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { useIssueActions } from "../issues/actions";
import { EditControls, Editing } from "../issues/editing";
import { useOlderDone } from "../issues/list-place";
import { FilterBar, TitleFilter, useIssueFilters } from "../issues/filter-bar";
import {
  applyFilters,
  EMPTY_FILTERS,
  hasFilters,
  parseGroup,
  serializeGroup,
  slug,
  type GroupBy,
} from "../issues/filters";
import { IssueRow } from "../issues/issue-row";
import { IssueContextMenu } from "../issues/issue-menu";
import {
  GroupDropIndicator,
  ListDragAndDrop,
  useGroupDrop,
  type DropGroup,
  type ListOrder,
} from "../issues/list-dnd";
import { RowPickers } from "../issues/pickers";
import { useIssueSelection } from "../issues/selection";
import { statusColor, useLookups, type Lookups, type ListIssue } from "../issues/lookups";
import type { NewIssueDefaults } from "../issues/new-issue";
import { EmptyState } from "../components/empty-state";
import { useStable } from "../lib/stable";
import { useNavigation } from "../navigation";
import { useHeldQueries } from "../providers";
import { useKeptList } from "../use-kept-query";
import { useAppCommands } from "../shell/app-commands";
import { projectColor } from "../shell/space-color";
import type { WorkspaceData } from "../shell/app-shell";
import type { Screen } from "./screen";
import { SpaceActions, SpaceNotFound, SpaceTitle } from "./space-chrome";

/** A space's issues as a list grouped by status or project (spec §4), live over Convex. */
export const screen: Screen<"list"> = {
  Title: SpaceTitle,
  Actions: SpaceActions,
  Body: ({ data, at: { spaceKey } }) => {
    const space = data.spaces.find((row) => row.key === spaceKey);
    if (!space) return <SpaceNotFound spaceKey={spaceKey} />;
    return <SpaceIssues key={space._id} data={data} space={space} view="list" />;
  },
};

export type SpaceIssuesView = "list" | "board";

/** Loads the space's issues and the toolbar (filters, grouping) for both views. */
export function SpaceIssues({
  data,
  space,
  view,
  renderBoard,
}: {
  data: WorkspaceData;
  space: Doc<"spaces">;
  view: SpaceIssuesView;
  renderBoard?: (props: BoardProps) => React.ReactNode;
}) {
  const [includeDone, setIncludeDone] = useOlderDone();
  const { data: result, live } = useKeptList(space._id, includeDone);
  const issues = useStable(result);
  // It stays live for a while after this screen goes: coming back from an issue, or from another space, is instant.
  const { lists } = useHeldQueries();
  useEffect(
    () => lists.show("list", { spaceId: space._id, includeDone }),
    [lists, space._id, includeDone],
  );
  const lookups = useLookups(data);
  const commands = useAppCommands();
  const { pathname, search, currentSearch, navigate } = useNavigation();
  const projects = lookups.projectsOf(space._id);
  const { filters, setFilters, setTitle } = useIssueFilters();
  const groupBy = parseGroup(search);
  const filtering = hasFilters(filters);
  const visible = useMemo(
    () =>
      issues === undefined
        ? undefined
        : applyFilters(issues, filters, {
            me: data.me._id,
            statuses: data.statuses,
            labels: data.labels,
            projects,
          }),
    [issues, filters, data.me._id, data.statuses, data.labels, projects],
  );
  // Filtered to exactly one project: new issues start in it.
  const onlyProject =
    filters.project.length === 1
      ? projects.find((project) => slug(project.name) === filters.project[0])
      : undefined;
  const newIssue = (defaults: NewIssueDefaults = {}) =>
    commands.newIssue({
      ...(onlyProject ? { projectId: onlyProject._id } : {}),
      ...defaults,
      space,
    });

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <IssueToolbar
        count={issueCount(issues, visible)}
        search={<TitleFilter value={filters.q} onChange={setTitle} />}
        end={
          <Button
            variant="ghost"
            aria-pressed={includeDone}
            onClick={() => setIncludeDone((value) => !value)}
            title="Done and canceled issues older than 14 days are hidden by default"
            className="aria-pressed:text-link"
          >
            <HistoryIcon />
            {/* While filtering, the facets need the room: the row stays on one line. */}
            <span className={filtering ? "max-[104rem]:sr-only" : "max-xl:sr-only"}>
              {includeDone ? "Hide older done" : "Show older done"}
            </span>
          </Button>
        }
      >
        <SegmentedControl
          aria-label="Group by"
          value={groupBy}
          onValueChange={(next) =>
            navigate(pathname + serializeGroup(next, currentSearch()), { replace: true })
          }
          options={[
            { value: "status", label: "By status" },
            { value: "project", label: "By project" },
          ]}
          className="shrink-0"
        />
        <FilterBar
          filters={filters}
          setFilters={setFilters}
          lookups={lookups}
          facets={
            projects.length > 0 ? ["status", "assignee", "label", "priority", "project"] : undefined
          }
          projects={projects}
        />
      </IssueToolbar>
      {issues === undefined || visible === undefined ? null : issues.length === 0 &&
        !includeDone ? (
        <EmptySpace space={space} onCreate={() => newIssue()} />
      ) : visible.length === 0 && filtering ? (
        <NoMatches onClear={() => setFilters(() => EMPTY_FILTERS)} />
      ) : (
        <Editing allowed={live}>
          {view === "board" && renderBoard ? (
            renderBoard({ issues: visible, all: issues, lookups, space, newIssue, groupBy })
          ) : (
            <IssueList
              issues={visible}
              all={issues}
              lookups={lookups}
              newIssue={newIssue}
              groupBy={groupBy}
              projects={projects}
            />
          )}
        </Editing>
      )}
    </div>
  );
}

/**
 * The row under the header: grouping and filters on the left; the count, extra controls and the title filter
 * on the right.
 */
export function IssueToolbar({
  count,
  search,
  end,
  children,
}: {
  count: string;
  search: React.ReactNode;
  end?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="px-page flex shrink-0 flex-wrap items-center gap-2 pt-1 pb-3">
      {children}
      <div className="flex min-w-0 items-center gap-2 max-md:w-full md:ml-auto">
        <span
          className="text-muted-foreground tabular mr-1 text-xs whitespace-nowrap max-md:order-last max-md:mr-0 max-md:ml-auto"
          aria-live="polite"
        >
          {count}
        </span>
        {end}
        {search}
      </div>
    </div>
  );
}

/** "12 issues", or "3 of 12 issues" while filtering. */
export function issueCount(
  all: ReadonlyArray<unknown> | undefined,
  shown: ReadonlyArray<unknown> | undefined,
): string {
  if (all === undefined || shown === undefined) return "Loading…";
  const noun = all.length === 1 ? "issue" : "issues";
  return shown.length === all.length
    ? `${all.length} ${noun}`
    : `${shown.length} of ${all.length} ${noun}`;
}

export function NoMatches({ onClear }: { onClear: () => void }) {
  return (
    <EmptyState icon={<SearchXIcon />} title="No issues match these filters">
      <Button variant="secondary" onClick={onClear}>
        Clear filters
      </Button>
    </EmptyState>
  );
}

export type BoardProps = {
  issues: ListIssue[];
  /** Every loaded issue, filtered out or not: sub-issue progress counts these. */
  all: ListIssue[];
  lookups: Lookups;
  space: Doc<"spaces">;
  newIssue: (defaults?: NewIssueDefaults) => void;
  groupBy: GroupBy;
};

/** One list section or board lane: a status, or a project ("No project" when `project` is null). */
type Group =
  | { kind: "status"; id: string; status: Doc<"statuses">; issues: ListIssue[] }
  | { kind: "project"; id: string; project: Project | null; issues: ListIssue[] };

/**
 * Issues in sections. By status: one per status that has issues. By project: one per project of
 * the space that has issues, in the space's order, then "No project"; rows keep status order.
 */
export function groupIssues(
  issues: ListIssue[],
  groupBy: GroupBy,
  statuses: Doc<"statuses">[],
  projects: Project[],
): Group[] {
  if (groupBy === "status") {
    return statuses
      .map((status) => ({
        kind: "status" as const,
        id: status._id,
        status,
        issues: issues.filter((issue) => issue.statusId === status._id),
      }))
      .filter((group) => group.issues.length > 0);
  }
  const order = new Map(statuses.map((status, index) => [status._id, index]));
  const byStatus = (rows: ListIssue[]) =>
    [...rows].sort(
      (a, b) =>
        (order.get(a.statusId) ?? 0) - (order.get(b.statusId) ?? 0) || a.sortOrder - b.sortOrder,
    );
  const known = new Set(projects.map((project) => project._id));
  return [
    ...projects.map((project) => ({
      kind: "project" as const,
      id: project._id,
      project,
      issues: byStatus(issues.filter((issue) => issue.projectId === project._id)),
    })),
    {
      kind: "project" as const,
      id: "none",
      project: null,
      issues: byStatus(issues.filter((issue) => !issue.projectId || !known.has(issue.projectId))),
    },
  ].filter((group) => group.issues.length > 0);
}

/**
 * Parent keys and sub-issue lists, from the issues already loaded (all of them, not just the ones the
 * filters show, or "1/3" would turn into "1/1"). The sub-issue lists keep their identity while their issues don't change, so memoised parent rows and cards can skip.
 */
export function useIssueFamily(issues: ListIssue[]) {
  const family = useMemo(() => {
    const byId = new Map(issues.map((issue) => [issue._id, issue]));
    const children: Record<string, ListIssue[]> = {};
    for (const issue of issues) {
      if (issue.parentId) (children[issue.parentId] ??= []).push(issue);
    }
    return { byId, children };
  }, [issues]);
  const children = useStable(family.children);
  return useMemo(
    () => ({ byId: family.byId, children: { get: (id: Id<"issues">) => children[id] } }),
    [family.byId, children],
  );
}

export function IssueList({
  issues,
  all,
  lookups,
  newIssue,
  groupBy = "status",
  projects = [],
  order = "manual",
}: {
  issues: ListIssue[];
  /** The space's issues before filtering. Without them (My issues) rows show no sub-issue progress. */
  all?: ListIssue[];
  lookups: Lookups;
  newIssue: (defaults?: NewIssueDefaults) => void;
  groupBy?: GroupBy;
  projects?: Project[];
  /** "updated" for My issues: dragging changes status only (see list-dnd.tsx). */
  order?: ListOrder;
}) {
  const actions = useIssueActions();
  const family = useIssueFamily(all ?? issues);
  const container = useRef<HTMLDivElement>(null);
  const groups = useMemo(
    () => groupIssues(issues, groupBy, lookups.data.statuses, projects),
    [issues, groupBy, lookups.data.statuses, projects],
  );
  const ordered = useMemo(() => groups.flatMap((group) => group.issues), [groups]);
  // In a space's list, only the chefs that work there can be picked; My issues spans spaces.
  const options = useMemo(() => {
    const spaceId = issues[0]?.spaceId;
    return lookups.assignees(
      issues.every((issue) => issue.spaceId === spaceId) ? spaceId : undefined,
    );
  }, [issues, lookups]);
  const keyWidth = useMemo(() => keyColumn(issues.map((issue) => issue.key)), [issues]);
  const selection = useIssueSelection({ ordered, lookups, actions, container });
  const { cursor, selected, setCursor, toggle } = selection.value;
  const dropGroups = useMemo<DropGroup[]>(
    () =>
      groups.map((group) =>
        group.kind === "status"
          ? { ...group, name: group.status.name }
          : {
              kind: "project",
              id: group.id,
              name: group.project?.name ?? "No project",
              projectId: group.project?._id ?? null,
              issues: group.issues,
            },
      ),
    [groups],
  );

  return (
    <RowPickers statuses={lookups.data.statuses} members={options} me={lookups.data.me}>
      <IssueContextMenu
        issues={ordered}
        selected={selected}
        onToggle={toggle}
        lookups={lookups}
        actions={actions}
      >
        <ListDragAndDrop
          groups={dropGroups}
          ordered={ordered}
          selected={selected}
          order={order}
          lookups={lookups}
          actions={actions}
          container={container}
        >
          {/* layoutScroll: the cursor highlight measures rows correctly while the list is scrolled. */}
          <motion.div
            ref={container}
            layoutScroll
            data-any-selected={selected.size > 0 || undefined}
            style={keyWidth}
            // The rows' own 12px padding puts their content on the page's gutter. What J and K go to never ends up
            // under a group's header or the selection bar (scroll-pt, scroll-pb).
            className="group/list min-h-0 flex-1 scroll-pt-10 overflow-y-auto px-[calc(var(--page-gutter)-0.75rem)] pb-10 data-any-selected:scroll-pb-20 data-any-selected:pb-20"
          >
            <EditControls>
              {groups.map((group) => (
                <section
                  key={group.id}
                  aria-label={
                    group.kind === "status"
                      ? group.status.name
                      : (group.project?.name ?? "No project")
                  }
                  data-drop-group={group.id}
                  className="relative pb-3"
                >
                  <GroupHeader group={group} newIssue={newIssue} />
                  {group.issues.map((issue) => (
                    <IssueRow
                      key={issue._id}
                      issue={issue}
                      lookups={lookups}
                      actions={actions}
                      parentKey={issue.parentId ? family.byId.get(issue.parentId)?.key : undefined}
                      subIssues={all && family.children.get(issue._id)}
                      isCursor={cursor === issue._id}
                      isSelected={selected.has(issue._id)}
                      onCursor={setCursor}
                      onToggle={toggle}
                    />
                  ))}
                  <GroupDropIndicator groupId={group.id} />
                </section>
              ))}
            </EditControls>
          </motion.div>
        </ListDragAndDrop>
      </IssueContextMenu>
      {selection.element}
    </RowPickers>
  );
}

/** A group's sticky header: what it is, how many, "+"; it lights up while a drag would drop here. */
function GroupHeader({
  group,
  newIssue,
}: {
  group: Group;
  newIssue: (defaults?: NewIssueDefaults) => void;
}) {
  const name = group.kind === "status" ? group.status.name : (group.project?.name ?? "No project");
  const drop = useGroupDrop(group.id);
  return (
    // The page colour behind the header hides rows as they scroll under its round corners.
    <div className="bg-page sticky top-0 z-20 pb-1">
      <div
        data-drop-header
        className={cn(
          "bg-surface-muted flex h-9 items-center gap-2 rounded-[12px] pr-1.5 pl-3 transition-colors duration-(--duration-instant)",
          drop.over && "bg-selected",
        )}
      >
        {group.kind === "status" ? (
          <StatusGlyph
            category={group.status.category}
            color={statusColor(group.status)}
            className="mx-px"
          />
        ) : group.project ? (
          <span
            className="mx-0.5 size-2.5 rounded-[3px]"
            style={{ background: projectColor(group.project) }}
            aria-hidden
          />
        ) : (
          <LayersIcon className="text-muted-foreground size-3.5" aria-hidden />
        )}
        <h2 className="text-foreground text-sm tracking-normal">{name}</h2>
        <span className="text-muted-foreground tabular text-sm">{group.issues.length}</span>
        {drop.hint && <span className="text-link text-xs">{drop.hint}</span>}
        <Button
          variant="ghost"
          size="icon-xs"
          className="ml-auto size-6 min-h-6"
          aria-label={`New issue in ${name}`}
          onClick={() =>
            newIssue(
              group.kind === "status"
                ? { statusId: group.status._id }
                : group.project
                  ? { projectId: group.project._id }
                  : {},
            )
          }
        >
          <PlusIcon className="size-4" />
        </Button>
      </div>
    </div>
  );
}

function EmptySpace({ space, onCreate }: { space: Doc<"spaces">; onCreate: () => void }) {
  return (
    <EmptyState
      icon={<InboxIcon />}
      title={`No issues in ${space.name} yet`}
      description="Issues you create here, or that your agents create over MCP, show up grouped by status."
    >
      <Button variant="secondary" onClick={onCreate}>
        <PlusIcon />
        New issue
      </Button>
    </EmptyState>
  );
}
