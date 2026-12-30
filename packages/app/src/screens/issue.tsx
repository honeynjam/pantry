"use client";

import { api } from "@pantry/backend/api";
import type { Doc } from "@pantry/backend/dataModel";
import { normalizeTitle } from "@pantry/backend/rules";
import { PersonAvatar } from "@pantry/ui/components/avatar-stack";
import { Button } from "@pantry/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@pantry/ui/components/dropdown-menu";
import { IssueKey, keyColumn } from "@pantry/ui/components/issue-key";
import { Popover, PopoverContent, PopoverTrigger } from "@pantry/ui/components/popover";
import { useSidebar } from "@pantry/ui/components/sidebar";
import { StatusGlyph } from "@pantry/ui/components/status-glyph";
import { cn } from "@pantry/ui/lib/utils";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  ChevronRightIcon,
  CopyIcon,
  CornerLeftUpIcon,
  FolderIcon,
  LinkIcon,
  MessageCircleQuestionMarkIcon,
  MoreHorizontalIcon,
  PlusIcon,
  SearchXIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AskDecisionDialog } from "../chefs/decision-card";
import { IssueChefStatus } from "../chefs/issue-status";
import { moodOf } from "../chefs/status";
import { ConfirmDialog } from "../components/confirm-dialog";
import { MarkdownEditor, useMarkdownEditorReady } from "../components/markdown-editor";
import { SpaceIcon } from "../components/space-icon";
import { EmptyState } from "../components/empty-state";
import { useDeleteIssues, useIssueActions, type IssueActions } from "../issues/actions";
import { EditControls, Editing, useCanEdit } from "../issues/editing";
import { useListedIssue } from "../issues/listed-issue";
import { statusColor, useLookups, type ListIssue, type Lookups } from "../issues/lookups";
import {
  AssigneePicker,
  DueDatePicker,
  LabelsPicker,
  PriorityPicker,
  ProjectPicker,
  StatusPicker,
} from "../issues/pickers";
import { IssueContextMenu } from "../issues/issue-menu";
import { plural } from "../issues/quick-edit";
import { useIssueQuickEdit } from "../issues/selection";
import { SubIssueProgress } from "../issues/sub-issue-progress";
import { CommentComposer, Timeline } from "../issues/timeline";
import { fullDate, timeAgo } from "../lib/format";
import { personOf } from "../lib/people";
import { routes, useNavigation } from "../navigation";
import { useAppCommands } from "../shell/app-commands";
import type { WorkspaceData } from "../shell/app-shell";
import { backFromIssue, projectFromIssue } from "../shell/locations";
import { projectColor } from "../shell/space-color";
import { useAutoHeight } from "../lib/auto-height";
import { copyText } from "../lib/clipboard";
import { useShortcut, useShortcutScope } from "../use-shortcuts";
import { usePaletteActions } from "../palette/palette-actions";
import { describeError } from "./form-error";
import { useDocumentTitle } from "../lib/document-title";
import { useKeptIssue } from "../use-kept-query";
import type { Screen, ScreenProps } from "./screen";

type IssueData = NonNullable<FunctionReturnType<typeof api.issues.get>>;

/** Issue detail (spec §4): description, sub-issues, comments, activity, properties sidebar. */
export const screen: Screen<"issue"> = {
  Title: ({ data, at }) => <IssueTitle key={at.issueKey} data={data} at={at} />,
  Body: ({ data, at }) => <IssueScreen key={at.issueKey} data={data} issueKey={at.issueKey} />,
};

/**
 * What's known of an issue so far: the live answer, else what a live list has of it, else what this device kept: the
 * whole issue, or its row in a list.
 */
function useKnownIssue(data: WorkspaceData, issueKey: string) {
  const { data: result, live } = useKeptIssue(issueKey);
  const row = useListedIssue(data, issueKey, { skip: live });
  const listed = row?.live || !result ? row : null;
  return {
    /** Null: there's no such issue. */
    result,
    live,
    /** Its space's live list has it: its title and properties can be changed before the rest is there. */
    current: live || listed?.editable === true,
    issue: listed?.issue ?? result?.issue,
    parent: listed?.parent ?? result?.parent ?? null,
  };
}

function IssueTitle({ data, at: { issueKey } }: ScreenProps<"issue">) {
  const { Link } = useNavigation();
  const spaceKey = issueKey.split("-")[0]?.toUpperCase() ?? "";
  const space = data.spaces.find((row) => row.key === spaceKey);
  // The same subscription as the page's, so it costs nothing extra.
  const { issue } = useKnownIssue(data, issueKey);
  const project = data.projects.find((row) => row._id === issue?.projectId);
  useDocumentTitle(issueKey.toUpperCase() + (issue ? ` ${issue.title}` : ""));
  return (
    <>
      {space && (
        <>
          <Link
            href={routes.space(space.key)}
            className="text-text-secondary hover:text-foreground flex min-w-0 items-center gap-2 rounded-xs text-sm transition-colors duration-(--duration-instant)"
          >
            <SpaceIcon space={space} size="xs" />
            {/* On a phone the project needs the room: the space is its icon. */}
            <span className={cn("truncate", project && "max-sm:sr-only")}>{space.name}</span>
          </Link>
          <ChevronRightIcon className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
        </>
      )}
      {space && project && (
        <>
          <Link
            href={projectFromIssue(space.key, project)}
            className="text-text-secondary hover:text-foreground flex min-w-0 items-center gap-2 rounded-xs text-sm transition-colors duration-(--duration-instant)"
          >
            <span
              className="size-2 shrink-0 rounded-[2px]"
              style={{ background: projectColor(project) }}
              aria-hidden
            />
            <span className="truncate">{project.name}</span>
          </Link>
          <ChevronRightIcon className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
        </>
      )}
      <h1 className="flex shrink-0 text-sm tracking-normal">
        <IssueKey value={issueKey.toUpperCase()} className="text-foreground text-sm" />
        {/* The title itself is a field in the page: headings say it too. */}
        {issue && <span className="sr-only">: {issue.title}</span>}
      </h1>
    </>
  );
}

function IssueScreen({ data, issueKey }: { data: WorkspaceData; issueKey: string }) {
  const { result, live, current, issue, parent } = useKnownIssue(data, issueKey);
  // The editor loads alongside the issue (it usually wins: the query waits for auth and the socket).
  const editorReady = useMarkdownEditorReady();
  const lookups = useLookups(data);
  const { navigate } = useNavigation();
  // Registered before the issue loads, so Esc works at once.
  useShortcutScope("issue");
  useShortcut("escape", "issue", () =>
    navigate(
      backFromIssue(issueKey.split("-")[0]?.toUpperCase() ?? "", lookups.project(issue?.projectId)),
      { back: true },
    ),
  );
  if (result === null) {
    return (
      <EmptyState
        icon={<SearchXIcon />}
        title={`There's no issue ${issueKey.toUpperCase()}`}
        description="It may have been deleted, or the key is mistyped."
      />
    );
  }
  if (!issue) return null;
  return (
    <Editing allowed={current}>
      <IssueDetail
        key={issue._id}
        issue={issue}
        space={result?.space ?? data.spaces.find((row) => row._id === issue.spaceId) ?? null}
        parent={parent}
        result={editorReady ? result : undefined}
        live={live}
        lookups={lookups}
      />
    </Editing>
  );
}

/**
 * Until `result` is there it shows what a list knows of the issue: its title and properties, which can be edited
 * already. The rest comes in below and after them, so nothing on screen moves. While `result` is the copy this device
 * kept, everything that isn't from a list only reads.
 */
function IssueDetail({
  issue,
  space,
  parent,
  result,
  live,
  lookups,
}: {
  issue: ListIssue;
  space: Doc<"spaces"> | null;
  parent: Pick<ListIssue, "key" | "title" | "statusId"> | null;
  result: IssueData | undefined;
  live: boolean;
  lookups: Lookups;
}) {
  const actions = useIssueActions();
  const narrow = useSidebar().isSheet;
  const commands = useAppCommands();
  const canHaveSubIssues = issue.parentId === undefined && space?.archivedAt === undefined;
  const newSubIssue = () => {
    if (space && canHaveSubIssues) commands.newIssue({ space, parent: issue });
  };

  const quickEdit = useIssueQuickEdit(issue, lookups, actions);
  useShortcut("newSubIssue", "issue", () => {
    if (!canHaveSubIssues) {
      toast(issue.parentId ? "Sub-issues can't have sub-issues" : "This space is archived");
      return;
    }
    newSubIssue();
  });
  usePaletteActions(() => [
    ...(canHaveSubIssues
      ? [
          {
            id: "issue:new-sub-issue",
            label: "New sub-issue",
            group: "Actions" as const,
            description: issue.key,
            icon: <PlusIcon />,
            shortcut: "newSubIssue" as const,
            run: newSubIssue,
          },
        ]
      : []),
    {
      id: "issue:copy-key",
      label: "Copy issue key",
      group: "Actions",
      description: issue.key,
      icon: <CopyIcon />,
      run: () => void copyText(issue.key, issue.key),
    },
    {
      id: "issue:copy-link",
      label: "Copy issue link",
      group: "Actions",
      description: issue.key,
      keywords: ["url", "share"],
      icon: <LinkIcon />,
      run: () => void copyText(`${window.location.origin}${routes.issue(issue.key)}`, "link"),
    },
  ]);

  const properties = (
    <PropertiesPanel
      issue={issue}
      space={space}
      result={result}
      live={live}
      lookups={lookups}
      actions={actions}
      inline={narrow}
    />
  );

  return (
    <div className="flex min-h-0 flex-1">
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <article
          aria-busy={!result || !live}
          className="px-page mx-auto flex w-full max-w-216 flex-col gap-8 pt-4 pb-16"
        >
          <div className="flex flex-col gap-2">
            {parent && <ParentLink parent={parent} lookups={lookups} />}
            {/* The list doesn't have the parent: its line comes with the rest. */}
            {!parent && !result && issue.parentId && <div className="h-4" />}
            <TitleField issue={issue} actions={actions} />
            {result && (
              <Editing allowed={live}>
                <IssueChefStatus result={result} lookups={lookups} actions={actions} />
                <MarkdownEditor
                  value={result.issue.description}
                  locked={!live}
                  placeholder="Add a description…"
                  aria-label="Description"
                  className="hover:bg-accent -mx-3 rounded-md transition-colors duration-(--duration-instant) focus-within:bg-transparent"
                  contentClassName="min-h-12 px-3 py-2"
                  onSave={(description) => void actions.update(issue._id, { description })}
                />
              </Editing>
            )}
          </div>
          {/* Under the description here: any sooner and it would push them down, from under a finger. */}
          {narrow && result && properties}

          {result && (result.subIssues.length > 0 || canHaveSubIssues) && (
            <section aria-labelledby="sub-issues" className="flex flex-col gap-1.5">
              <div className="flex h-8 items-center gap-2">
                <h2 id="sub-issues" className="text-foreground text-sm tracking-normal">
                  Sub-issues
                </h2>
                {result.subIssues.length > 0 && <SubIssueProgress subIssues={result.subIssues} />}
                {canHaveSubIssues && (
                  <Button size="sm" variant="ghost" className="-mr-2 ml-auto" onClick={newSubIssue}>
                    <PlusIcon />
                    Add sub-issue
                  </Button>
                )}
              </div>
              {result.subIssues.length > 0 && (
                <Editing allowed={live}>
                  <SubIssueList subIssues={result.subIssues} lookups={lookups} actions={actions} />
                </Editing>
              )}
            </section>
          )}

          {result && (
            <section aria-labelledby="activity" className="flex flex-col gap-1">
              <h2 id="activity" className="text-foreground mb-1.5 text-sm tracking-normal">
                Activity
              </h2>
              <Editing allowed={live}>
                <Timeline
                  activity={result.activity}
                  comments={result.comments}
                  runs={result.runs}
                  lookups={lookups}
                />
                <CommentComposer issueId={issue._id} />
              </Editing>
            </section>
          )}
        </article>
      </div>
      {!narrow && properties}
      {quickEdit}
    </div>
  );
}

function ParentLink({
  parent,
  lookups,
}: {
  parent: Pick<ListIssue, "key" | "title" | "statusId">;
  lookups: Lookups;
}) {
  const { Link } = useNavigation();
  const status = lookups.status(parent.statusId);
  return (
    <Link
      href={routes.issue(parent.key)}
      className="text-muted-foreground hover:text-foreground flex w-fit max-w-full items-center gap-1.5 rounded-xs text-xs transition-colors duration-(--duration-instant)"
    >
      <CornerLeftUpIcon className="size-3" aria-hidden />
      <span className="shrink-0">Sub-issue of</span>
      {status && <StatusGlyph category={status.category} color={statusColor(status)} size={12} />}
      <IssueKey value={parent.key} />
      <span className="truncate">{parent.title}</span>
    </Link>
  );
}

/** The title edits in place: Enter or blur saves, Esc puts it back. No line breaks. */
function TitleField({ issue, actions }: { issue: ListIssue; actions: IssueActions }) {
  // Null until something is typed: till then it follows the issue, also with the cursor in it.
  const [draft, setDraft] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const shown = draft ?? issue.title;

  useAutoHeight(ref, shown, useSidebar().isSheet);

  function commit() {
    setDraft(null);
    const next = normalizeTitle(draft ?? "");
    if (next && next !== issue.title) void actions.update(issue._id, { title: next });
  }

  return (
    <textarea
      ref={ref}
      rows={1}
      value={shown}
      aria-label="Title"
      maxLength={200}
      // Not disabled: it can be selected and copied from, and keeps the cursor when it's turned on.
      readOnly={!useCanEdit()}
      onChange={(event) => setDraft(event.target.value.replace(/\n/g, " "))}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === "Escape") {
          event.preventDefault();
          setDraft(null);
          requestAnimationFrame(() => ref.current?.blur());
        }
      }}
      className="text-foreground hover:bg-accent -mx-3 resize-none overflow-hidden rounded-md bg-transparent px-3 py-1 text-3xl font-medium tracking-[-0.015em] transition-colors duration-(--duration-instant) outline-none focus:bg-transparent"
    />
  );
}

function SubIssueList({
  subIssues,
  lookups,
  actions,
}: {
  subIssues: ListIssue[];
  lookups: Lookups;
  actions: IssueActions;
}) {
  const { Link } = useNavigation();
  return (
    <IssueContextMenu issues={subIssues} lookups={lookups} actions={actions}>
      <ul
        style={keyColumn(subIssues.map((sub) => sub.key))}
        className="border-border divide-border-subtle flex flex-col divide-y overflow-hidden rounded-lg border"
      >
        {subIssues.map((sub) => (
          <li
            key={sub._id}
            data-issue-id={sub._id}
            className="h-row hover:bg-accent data-menu-open:bg-accent relative flex items-center gap-2 px-2.5 text-sm transition-colors duration-(--duration-instant)"
          >
            <EditControls>
              <StatusPicker
                statuses={lookups.data.statuses}
                value={sub.statusId}
                onChange={(statusId) => void actions.move(sub._id, statusId)}
              />
            </EditControls>
            <IssueKey value={sub.key} column />
            <Link
              href={routes.issue(sub.key)}
              className="text-foreground min-w-0 flex-1 truncate outline-none after:absolute after:inset-0 focus-visible:underline focus-visible:underline-offset-4"
            >
              {sub.title}
            </Link>
            <EditControls>
              <AssigneePicker
                members={lookups.data.members}
                options={lookups.assignees(sub.spaceId)}
                me={lookups.data.me}
                mood={moodOf(sub)}
                value={sub.assigneeId}
                onChange={(assigneeId) => void actions.update(sub._id, { assigneeId })}
              />
            </EditControls>
          </li>
        ))}
      </ul>
    </IssueContextMenu>
  );
}

function PropertyRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-h-control flex items-start gap-2">
      <span className="text-muted-foreground h-control flex w-20 shrink-0 items-center text-sm">
        {label}
      </span>
      <div className="flex min-w-0 flex-1 items-center">{children}</div>
    </div>
  );
}

function PropertiesPanel({
  issue,
  space,
  result,
  live,
  lookups,
  actions,
  inline,
}: {
  issue: ListIssue;
  space: Doc<"spaces"> | null;
  result: IssueData | undefined;
  live: boolean;
  lookups: Lookups;
  actions: IssueActions;
  /** In the page under the description (narrow screens) instead of beside it. */
  inline: boolean;
}) {
  const { data } = lookups;
  const creator = lookups.member(result?.issue.creatorId);
  return (
    <aside
      aria-label="Properties"
      className={cn(
        "border-border-subtle flex flex-col gap-3",
        inline ? "border-y py-3" : "w-80 shrink-0 overflow-y-auto border-l px-5 py-4",
      )}
    >
      <div className="min-h-control-sm flex items-center gap-1">
        <IssueKey value={issue.key} className="text-foreground" />
        {result && (
          <Editing allowed={live}>
            <IssueMenu issue={issue} subIssues={result.subIssues} lookups={lookups} />
          </Editing>
        )}
      </div>
      <div className="flex flex-col gap-0.5">
        <EditControls>
          <PropertyRow label="Status">
            <StatusPicker
              statuses={data.statuses}
              value={issue.statusId}
              onChange={(statusId) => void actions.move(issue._id, statusId)}
              variant="full"
            />
          </PropertyRow>
          <PropertyRow label="Priority">
            <PriorityPicker
              value={issue.priority}
              onChange={(priority) => void actions.update(issue._id, { priority })}
              variant="full"
            />
          </PropertyRow>
          <PropertyRow label="Assignee">
            <AssigneePicker
              members={data.members}
              options={lookups.assignees(issue.spaceId)}
              me={data.me}
              mood={moodOf(issue)}
              value={issue.assigneeId}
              onChange={(assigneeId) => void actions.update(issue._id, { assigneeId })}
              variant="full"
            />
          </PropertyRow>
          <PropertyRow label="Labels">
            <LabelsPicker
              labels={data.labels}
              value={issue.labelIds}
              onChange={(labelIds) => void actions.update(issue._id, { labelIds })}
            />
          </PropertyRow>
          <PropertyRow label="Due date">
            <DueDatePicker
              value={issue.dueDate}
              onChange={(dueDate) => void actions.update(issue._id, { dueDate })}
              variant="full"
            />
          </PropertyRow>
          <PropertyRow label="Project">
            <ProjectPicker
              projects={lookups.projectsOf(issue.spaceId)}
              value={issue.projectId}
              onChange={(projectId) => void actions.update(issue._id, { projectId })}
              lockedReason={issue.parentId ? "Sub-issues are in their parent's project" : undefined}
            />
          </PropertyRow>
        </EditControls>
        <PropertyRow label="Space">
          <span className="text-foreground h-control flex min-w-0 items-center gap-2 px-2.5 text-sm">
            <FolderIcon className="text-muted-foreground size-3.5" aria-hidden />
            <span className="truncate">{space?.name ?? "—"}</span>
          </span>
        </PropertyRow>
        {result && (
          <PropertyRow label="Parent">
            <Editing allowed={live}>
              <ParentPicker
                issue={issue}
                parent={result.parent}
                subIssueCount={result.subIssues.length}
                actions={actions}
              />
            </Editing>
          </PropertyRow>
        )}
      </div>
      {result && (
        <div className="border-border-subtle text-muted-foreground flex flex-col gap-1.5 border-t pt-4 text-xs">
          <span className="flex items-center gap-1.5">
            <PersonAvatar person={personOf(creator)} size="xs" />
            Created by {creator?.displayName ?? "someone"}{" "}
            <span title={fullDate(result.issue._creationTime)}>
              {timeAgo(result.issue._creationTime)}
            </span>
          </span>
          <span title={fullDate(issue.updatedAt)}>Updated {timeAgo(issue.updatedAt)}</span>
        </div>
      )}
    </aside>
  );
}

/**
 * Pick or clear the parent: open top-level issues of the same space. Hidden for issues that have
 * sub-issues (one level only; the server enforces it too).
 */
function ParentPicker({
  issue,
  parent,
  subIssueCount,
  actions,
}: {
  issue: ListIssue;
  parent: IssueData["parent"];
  subIssueCount: number;
  actions: IssueActions;
}) {
  const { Link } = useNavigation();
  const canEdit = useCanEdit();
  const [open, setOpen] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const candidates = useQuery(
    api.issues.listBySpace,
    // The list screen's own arguments: coming from there, it's here already.
    open && issue.spaceId ? { spaceId: issue.spaceId, includeDone: false } : "skip",
  );

  if (subIssueCount > 0) {
    return (
      <span className="text-muted-foreground h-control flex items-center px-2.5 text-sm">
        Has sub-issues
      </span>
    );
  }
  const options = (candidates ?? [])
    .filter((row) => row._id !== issue._id && row.parentId === undefined)
    .filter((row) => {
      const q = query.trim().toLowerCase();
      return !q || row.key.toLowerCase().includes(q) || row.title.toLowerCase().includes(q);
    })
    .slice(0, 50);

  return (
    <div className="flex min-w-0 flex-1 items-center gap-0.5">
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery("");
        }}
      >
        <PopoverTrigger
          disabled={!canEdit}
          className={cn(
            "hover:bg-accent aria-expanded:bg-accent h-control flex min-w-0 flex-1 cursor-default items-center gap-2 rounded-sm px-2.5 text-left text-sm transition-colors duration-(--duration-instant)",
          )}
          aria-label="Parent issue. Change parent"
        >
          <CornerLeftUpIcon className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
          {parent ? (
            <span className="flex min-w-0 items-center gap-1.5">
              <IssueKey value={parent.key} className="text-foreground" />
              <span className="text-foreground truncate">{parent.title}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">None</span>
          )}
        </PopoverTrigger>
        <PopoverContent align="start" initialFocus={search} className="w-80 gap-1 p-1">
          <input
            ref={search}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find a parent by key or title…"
            aria-label="Find a parent issue"
            className="text-foreground placeholder:text-muted-foreground h-9 bg-transparent px-3 text-sm outline-none"
          />
          <div
            style={keyColumn(options.map((row) => row.key))}
            className="border-border-subtle flex max-h-64 flex-col overflow-y-auto border-t pt-1"
          >
            {candidates === undefined ? (
              <span className="text-muted-foreground px-3 py-1.5 text-sm">Loading…</span>
            ) : options.length === 0 ? (
              <span className="text-muted-foreground px-3 py-1.5 text-sm">No matching issues.</span>
            ) : (
              options.map((row) => (
                <button
                  key={row._id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    if (row._id !== issue.parentId)
                      void actions.update(issue._id, { parentId: row._id });
                  }}
                  className="text-foreground hover:bg-accent focus-visible:bg-accent h-menu-item rounded-menu-item flex shrink-0 items-center gap-2 px-2.5 text-left text-sm outline-none"
                >
                  <IssueKey value={row.key} column />
                  <span className="truncate">{row.title}</span>
                </button>
              ))
            )}
          </div>
        </PopoverContent>
      </Popover>
      {parent && (
        <>
          <Link
            href={routes.issue(parent.key)}
            aria-label={`Open ${parent.key}`}
            className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-5 shrink-0 items-center justify-center rounded-xs"
          >
            <ChevronRightIcon className="size-3" />
          </Link>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Remove parent"
            disabled={!canEdit}
            onClick={() => void actions.update(issue._id, { parentId: null })}
          >
            <XIcon />
          </Button>
        </>
      )}
    </div>
  );
}

function IssueMenu({
  issue,
  subIssues,
  lookups,
}: {
  issue: ListIssue;
  subIssues: ListIssue[];
  lookups: Lookups;
}) {
  const canEdit = useCanEdit();
  const [asking, setAsking] = useState(false);
  const closed = issue.statusCategory === "done" || issue.statusCategory === "canceled";
  const remove = useDeleteIssues();
  const { navigate } = useNavigation();
  const [deleting, setDeleting] = useState(false);
  const spaceKey = issue.key.split("-")[0]!;
  const copy = copyText;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Issue actions" />
          }
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem onClick={() => void copy(issue.key, issue.key)}>
            <CopyIcon />
            Copy key
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => void copy(`${window.location.origin}${routes.issue(issue.key)}`, "link")}
          >
            <LinkIcon />
            Copy link
          </DropdownMenuItem>
          {!closed && (
            <DropdownMenuItem disabled={!canEdit} onClick={() => setAsking(true)}>
              <MessageCircleQuestionMarkIcon />
              Ask for a decision…
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!canEdit} onClick={() => setDeleting(true)}>
            <Trash2Icon />
            Delete issue…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AskDecisionDialog
        open={asking}
        onOpenChange={setAsking}
        issue={issue}
        members={lookups.data.members}
        me={lookups.data.me}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${issue.key}?`}
        description={
          subIssues.length > 0
            ? `Its ${plural(subIssues.length, "sub-issue")}, comments and activity are deleted too. There's no trash: this can't be undone.`
            : "Its comments and activity are deleted too. There's no trash: this can't be undone."
        }
        confirmLabel="Delete issue"
        destructive
        onConfirm={async () => {
          const { error } = await remove([issue], subIssues);
          if (error) {
            toast.error(describeError(error, "Couldn't delete the issue."));
            return;
          }
          toast(`Deleted ${issue.key}`);
          navigate(backFromIssue(spaceKey, lookups.project(issue.projectId)), { back: true });
        }}
      />
    </>
  );
}
