"use client";

import type { Doc } from "@pantry/backend/dataModel";
import { Button } from "@pantry/ui/components/button";
import { Checkbox } from "@pantry/ui/components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@pantry/ui/components/dialog";
import { IssueKey } from "@pantry/ui/components/issue-key";
import { Keycap } from "@pantry/ui/components/keycap";
import { ChevronRightIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { toast } from "sonner";
import { MarkdownEditor, type MarkdownEditorHandle } from "../components/markdown-editor";
import { SpaceIcon } from "../components/space-icon";
import { assignees } from "../lib/people";
import { ignoreSecondClick } from "../lib/second-click";
import { useReturned } from "../lib/unsent";
import { useShortcutScope } from "../use-shortcuts";
import { useAutoHeight } from "../lib/auto-height";
import { FormError } from "../screens/form-error";
import type { WorkspaceData } from "../shell/app-shell";
import { useCreateIssue } from "./create-issue";
import {
  blankIssue,
  newIssues,
  stillPossible,
  whyReturned,
  type NewIssue,
  type NewIssueRequest,
} from "./new-issue";
import {
  AssigneePicker,
  DueDatePicker,
  LabelsPicker,
  PriorityPicker,
  ProjectPicker,
  StatusPicker,
} from "./pickers";

/**
 * Title, markdown description and properties; Cmd/Ctrl+Enter creates. Sub-issues pass `parent` and
 * land in the parent's space and project (the server enforces it too).
 *
 * It closes on the click and the answer comes later. An issue that wasn't created after all opens it again with
 * everything that was in it: at once, or when the one being typed by then is done.
 */
export function NewIssueDialog({
  request,
  onRequestChange,
  data,
  space,
}: {
  request: NewIssueRequest | null;
  onRequestChange: (request: NewIssueRequest | null) => void;
  data: WorkspaceData;
  /** Where a new issue goes, unless the request says so. */
  space: Doc<"spaces">;
}) {
  const create = useCreateIssue();
  const returned = useReturned(newIssues, data.me._id)[0];
  /** The request whose form something was typed or picked in. The next one starts untouched, however this one closed. */
  const [edited, setEdited] = useState<NewIssueRequest | null>(null);
  const [more, setMore] = useState(false);
  // How many "Create more" has left behind: each one gets a form of its own, so nothing stays from the last.
  const [round, setRound] = useState(0);
  // The shell closes it too, when someone goes to another page: "Create more" is over then as well.
  const asked = request !== null;
  const [wasAsked, setWasAsked] = useState(asked);
  if (wasAsked !== asked) {
    setWasAsked(asked);
    if (!asked) {
      setMore(false);
      setRound(0);
    }
  }
  const back = request && edited === request ? undefined : returned;
  const open = request !== null || back !== undefined;
  const form = back?.id ?? `new-${round}`;
  useShortcutScope("overlay", open);

  const title = useRef<HTMLTextAreaElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const isBack = back !== undefined;
  const shown = useRef<string | null>(null);
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = open ? form : null;
    if (!open || before === form) return;
    // Nobody asked for one that came back, and they may be typing something else: that must not end up in its title.
    const focus = () => (isBack ? popup : title).current?.focus();
    // Another form in the open dialog. Before the next key press, which may already be the next title.
    if (before) return focus();
    // Base UI focuses it when the dialog opens, but not when it opens again while it's still closing.
    const frame = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(frame);
  }, [open, form, isBack]);

  const start = back
    ? stillPossible(back.value, data, space._id)
    : blankIssue(data, space._id, request ?? {});
  const where = data.spaces.find((row) => row._id === start.spaceId) ?? space;

  function next(request: NewIssueRequest | null) {
    setRound(request ? round + 1 : 0);
    if (!request) setMore(false);
    onRequestChange(request);
  }

  function submit(issue: NewIssue) {
    ignoreSecondClick();
    if (back) newIssues.drop(back.id);
    void create(data.me._id, issue, { offerToOpen: !more });
    next(more ? { ...(request ?? { space: where, parent: issue.parent }) } : null);
  }

  function close() {
    if (back) {
      newIssues.drop(back.id);
      // It opened by itself, so a click or Esc meant for the page may have closed it.
      toast(`Dropped “${back.value.title.trim()}”`, {
        duration: 10_000,
        action: { label: "Undo", onClick: () => newIssues.put(back) },
      });
    }
    next(null);
  }

  return (
    <Dialog open={open} onOpenChange={(open) => !open && close()}>
      <DialogContent
        ref={popup}
        className="gap-0 p-0 sm:max-w-2xl"
        showCloseButton={false}
        // Not autoFocus: it runs before the dialog notes where focus was, so closing lost it.
        initialFocus={isBack ? popup : title}
      >
        {open && (
          <NewIssueForm
            key={form}
            titleRef={title}
            data={data}
            space={where}
            start={start}
            problem={
              back
                ? whyReturned(back)
                : returned &&
                  `“${returned.value.title.trim()}” wasn't created. It opens again when you're done here.`
            }
            more={more}
            onMoreChange={setMore}
            onEdit={() => !back && setEdited(request)}
            onSubmit={submit}
            onCancel={close}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function NewIssueForm({
  titleRef,
  data,
  space,
  start,
  problem,
  more,
  onMoreChange,
  onEdit,
  onSubmit,
  onCancel,
}: {
  titleRef: RefObject<HTMLTextAreaElement | null>;
  data: WorkspaceData;
  space: Doc<"spaces">;
  /** What's in it at first. */
  start: NewIssue;
  /** Why an issue came back: this one, or one that waits for this one. */
  problem: string | undefined;
  more: boolean;
  onMoreChange: (more: boolean) => void;
  /** Something in it was used, so it isn't swapped for an issue that came back. */
  onEdit: () => void;
  onSubmit: (issue: NewIssue) => void;
  onCancel: () => void;
}) {
  const description = useRef<MarkdownEditorHandle>(null);
  const [title, setTitle] = useState(start.title);
  useAutoHeight(titleRef, title);
  const [statusId, setStatusId] = useState(start.statusId);
  const [priority, setPriority] = useState(start.priority);
  const [assigneeId, setAssigneeId] = useState(start.assigneeId);
  const [labelIds, setLabelIds] = useState(start.labelIds);
  const [dueDate, setDueDate] = useState(start.dueDate);
  const [projectId, setProjectId] = useState(start.projectId);
  const { parent } = start;
  const projects = data.projects.filter((row) => row.spaceId === space._id);
  const [untitled, setUntitled] = useState(false);
  const error = untitled ? "Give the issue a title." : problem;

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!title.trim()) {
      titleRef.current?.focus();
      setUntitled(true);
      return;
    }
    onSubmit({
      spaceId: space._id,
      parent,
      title,
      description: description.current?.getMarkdown() ?? start.description,
      statusId,
      priority,
      assigneeId,
      labelIds,
      dueDate,
      projectId,
    });
  }

  return (
    <form
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          // Held down, it would send the next one that shows up as well.
          if (!event.repeat) submit();
        }
      }}
      onInput={onEdit}
      onPaste={onEdit}
      className="flex flex-col"
    >
      <div className="text-text-secondary flex items-center gap-1.5 px-5 pt-4.5 text-sm">
        <SpaceIcon space={space} size="sm" />
        <span className="text-foreground">{space.name}</span>
        <ChevronRightIcon className="text-muted-foreground size-3.5" aria-hidden />
        {parent ? (
          <span className="flex min-w-0 items-center gap-1.5">
            <span>Sub-issue of</span>
            <IssueKey value={parent.key} />
            <span className="truncate">{parent.title}</span>
          </span>
        ) : (
          <span>New issue</span>
        )}
      </div>
      <DialogTitle className="sr-only">{parent ? "New sub-issue" : "New issue"}</DialogTitle>
      <DialogDescription className="sr-only">
        Title, description and properties. Press Command or Control and Enter to create.
      </DialogDescription>
      <textarea
        ref={titleRef}
        rows={1}
        value={title}
        // One line that wraps: a long title stays readable while you type it.
        onChange={(event) => {
          setTitle(event.target.value.replace(/\n/g, " "));
          setUntitled(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) {
            event.preventDefault();
            description.current?.focus();
          }
        }}
        placeholder="Issue title"
        aria-label="Issue title"
        maxLength={200}
        className="text-foreground placeholder:text-faint-foreground mx-5 mt-3 resize-none overflow-hidden bg-transparent text-xl font-medium tracking-[-0.015em] outline-none"
      />
      <MarkdownEditor
        ref={description}
        value={start.description}
        placeholder="Add a description… (markdown)"
        aria-label="Issue description"
        className="max-h-[45vh] overflow-y-auto"
        contentClassName="min-h-28 px-5 py-2"
        // Same height while the editor loads (only if C comes before the shell has preloaded it).
        fallback={<div className="min-h-28" aria-busy="true" />}
      />
      {/* A click in a picker's menu gets here too. */}
      <div className="flex flex-wrap items-center gap-1.5 px-5 pt-1 pb-4" onClick={onEdit}>
        <StatusPicker
          statuses={data.statuses}
          value={statusId}
          onChange={setStatusId}
          variant="chip"
        />
        <PriorityPicker value={priority} onChange={setPriority} variant="chip" />
        <AssigneePicker
          members={data.members}
          options={assignees(data.members, data.chefSpaces, space._id)}
          me={data.me}
          value={assigneeId}
          onChange={(id) => setAssigneeId(id ?? undefined)}
          variant="chip"
        />
        <LabelsPicker labels={data.labels} value={labelIds} onChange={setLabelIds} variant="chip" />
        <DueDatePicker
          value={dueDate}
          onChange={(day) => setDueDate(day ?? undefined)}
          variant="chip"
        />
        {(projects.length > 0 || projectId) && (
          <ProjectPicker
            projects={projects}
            value={projectId}
            onChange={(id) => setProjectId(id ?? undefined)}
            variant="chip"
            lockedReason={parent ? "Sub-issues are in their parent's project" : undefined}
          />
        )}
      </div>
      {error && (
        <div className="px-5 pb-4">
          <FormError message={error} />
        </div>
      )}
      <div className="border-border-subtle flex items-center justify-end gap-2 border-t px-5 py-3.5">
        <span className="text-muted-foreground mr-auto flex items-center gap-1.5 text-xs max-sm:hidden pointer-coarse:invisible">
          <Keycap keys="mod+enter" /> to create
        </span>
        <label className="text-text-secondary mr-2 flex items-center gap-2 text-sm max-sm:mr-auto">
          <Checkbox checked={more} onCheckedChange={onMoreChange} />
          Create more
        </label>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">{parent ? "Create sub-issue" : "Create issue"}</Button>
      </div>
    </form>
  );
}
