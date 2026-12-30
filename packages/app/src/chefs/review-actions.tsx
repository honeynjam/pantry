"use client";

import type { Doc, Id } from "@pantry/backend/dataModel";
import { Button } from "@pantry/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@pantry/ui/components/dialog";
import { Textarea } from "@pantry/ui/components/textarea";
import { useState, type FormEvent } from "react";
import { sentBack, useIssueActions, useReviewActions } from "../issues/actions";
import { unsentValue } from "../lib/unsent";
import { useAppCommands } from "../shell/app-commands";
import { useShortcutScope } from "../use-shortcuts";

/**
 * What a person can do with an issue in review: on the issue and in Needs you. Where its chef merges, that's
 * approving it. Where a person does, there's nothing to approve: they merge it and it's done, in one click.
 */
export function ReviewActions({
  issue,
  chefName,
  chefMerges = false,
  approved = false,
}: {
  issue: Pick<Doc<"issues">, "_id" | "key">;
  /** The chef it's assigned to, which picks it up again when it's sent back. */
  chefName?: string;
  /** That chef merges it once it's approved, so the button says so. */
  chefMerges?: boolean;
  /** Approved, and its chef is about to merge it: all that's left is stopping it. */
  approved?: boolean;
}) {
  const { data } = useAppCommands();
  const actions = useIssueActions();
  const done = data.statuses.find((status) => status.category === "done");
  const { approve, sendBack } = useReviewActions();
  const [pending, setPending] = useState(false);
  const [returning, setReturning] = useState(false);
  // Needs you has one of these on every row, so the dialog waits until somebody goes for its button.
  const [near, setNear] = useState(false);
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <Button
        size="sm"
        variant="ghost"
        onPointerEnter={() => setNear(true)}
        onFocus={() => setNear(true)}
        onClick={() => setReturning(true)}
      >
        Send back
      </Button>
      {!chefMerges && !approved && done && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void actions.move(issue._id, done._id)}
        >
          Move to {done.name}
        </Button>
      )}
      {chefMerges && !approved && (
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={async () => {
            setPending(true);
            await approve(issue, chefName ?? "Its chef");
            setPending(false);
          }}
        >
          Approve and merge
        </Button>
      )}
      {(near || returning) && (
        <SendBackDialog
          open={returning}
          onOpenChange={setReturning}
          issue={issue}
          chefName={chefName}
          me={data.me._id}
          onSend={(comment) => sendBack(data.me._id, issue, comment)}
        />
      )}
    </div>
  );
}

function SendBackDialog({
  open,
  onOpenChange,
  issue,
  chefName,
  me,
  onSend,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  issue: Pick<Doc<"issues">, "_id" | "key">;
  chefName?: string;
  me: Id<"members">;
  onSend: (comment: string) => void;
}) {
  // One that didn't arrive: sending took this dialog off the page, so it starts from what was written then.
  const [comment, setComment] = useState(() => unsentValue(sentBack, me, issue._id) ?? "");
  useShortcutScope("overlay", open);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!open) return;
    onOpenChange(false);
    onSend(comment);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="flex min-w-0 flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Send {issue.key} back</DialogTitle>
            <DialogDescription>
              {chefName
                ? `It goes back to In Progress, and ${chefName} picks it up again with your comment.`
                : "It goes back to In Progress with your comment."}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            aria-label="What has to change"
            placeholder="What has to change?"
            className="max-h-[45vh]"
            autoFocus
            required
          />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!comment.trim()}>
              Send back
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
