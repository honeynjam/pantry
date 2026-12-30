"use client";

import { api } from "@pantry/backend/api";
import type { Id } from "@pantry/backend/dataModel";
import { useMutation } from "convex/react";
import { useCallback } from "react";
import { toast } from "sonner";
import { routes, useNavigation } from "../navigation";
import { describeError, WENT_WRONG } from "../screens/form-error";
import { newIssues, type NewIssue } from "./new-issue";

/** An answer from the server normally takes a fraction of a second. After this long, say that it isn't there yet. */
const SLOW_MS = 2_000;

/**
 * Creates an issue without holding the dialog open for the answer. `newIssues` keeps it until then, and the dialog
 * shows it again when the server refuses it. Nothing here depends on the page that's open: it may be another one by
 * the time the answer comes.
 *
 * Not in actions.ts: the shell has this on every page, and that would bring all the optimistic updates along.
 */
export function useCreateIssue() {
  const create = useMutation(api.issues.create);
  const { navigate } = useNavigation();
  return useCallback(
    async (
      by: Id<"members">,
      issue: NewIssue,
      /** Off while more are being added: leaving would lose what's typed by then. */
      { offerToOpen = true }: { offerToOpen?: boolean } = {},
    ) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const title = issue.title.trim();
      newIssues.sending({ id, by, value: issue });
      let slow: string | number | undefined;
      const timer = setTimeout(() => {
        // Signed out meanwhile: it was theirs, and it isn't on its way any more.
        if (!newIssues.read().some((entry) => entry.id === id)) return;
        slow = toast.loading(`Creating “${title}”`, {
          description:
            "The server hasn't answered yet. It's created once you're connected, so keep this page open.",
        });
      }, SLOW_MS);
      const answered = () => {
        clearTimeout(timer);
        if (slow !== undefined) toast.dismiss(slow);
      };
      const { parent, projectId, assigneeId, dueDate, ...rest } = issue;
      try {
        const { key } = await create({
          ...rest,
          ...(parent ? { parentId: parent._id } : projectId ? { projectId } : {}),
          ...(assigneeId ? { assigneeId } : {}),
          ...(dueDate ? { dueDate } : {}),
        });
        answered();
        newIssues.drop(id);
        toast(`Created ${key}`, {
          description: title,
          ...(offerToOpen
            ? { action: { label: "Open", onClick: () => navigate(routes.issue(key)) } }
            : {}),
        });
      } catch (err) {
        answered();
        const reason = describeError(err, WENT_WRONG);
        newIssues.refused(id, reason);
      }
    },
    [create, navigate],
  );
}
