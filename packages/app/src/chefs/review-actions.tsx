"use client";

import { api } from "@pantry/backend/api";
import type { Doc } from "@pantry/backend/dataModel";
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
import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useIssueActions } from "../issues/actions";
import { useAppCommands } from "../shell/app-commands";
import { describeError, FormError } from "../screens/form-error";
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
  const approve = useMutation(api.inbox.approve);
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
            try {
              await approve({ issueId: issue._id, merge: true });
              toast(`Approved ${issue.key}`, {
                description: `${chefName ?? "Its chef"} merges it the next time it wakes.`,
              });
            } catch (err) {
              toast.error(describeError(err, "Couldn't approve it."));
            } finally {
              setPending(false);
            }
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
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  issue: Pick<Doc<"issues">, "_id" | "key">;
  chefName?: string;
}) {
  const sendBack = useMutation(api.inbox.sendBack);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  useShortcutScope("overlay", open);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await sendBack({ issueId: issue._id, comment });
      onOpenChange(false);
      setComment("");
    } catch (err) {
      setError(describeError(err, "Couldn't send it back."));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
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
            autoFocus
            required
          />
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !comment.trim()}>
              {pending ? "Sending…" : "Send back"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
