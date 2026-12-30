"use client";

import { api } from "@pantry/backend/api";
import type { Doc, Id } from "@pantry/backend/dataModel";
import { useMutation } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { useCallback, useMemo } from "react";
import { toast } from "sonner";
import { ignoreSecondClick } from "../lib/second-click";
import { createUnsent } from "../lib/unsent";
import { useLastVisit } from "../providers";
import { describeError, WENT_WRONG } from "../screens/form-error";
import { dropIssue } from "../use-kept-query";
import {
  optimisticApprove,
  optimisticCloseDecision,
  optimisticMove,
  optimisticSendBack,
  optimisticUpdate,
} from "./optimistic";

export type IssueActions = ReturnType<typeof useIssueActions>;

export type IssuePatch = Omit<FunctionArgs<typeof api.issues.update>, "issueId">;

/**
 * Issue writes used by every view, with errors shown as toasts. Both are optimistic (see
 * optimistic.ts): list, board, My issues and the issue page change at once, and Convex rolls the
 * change back if the server refuses it.
 */
export function useIssueActions() {
  // withOptimisticUpdate returns a new function on every call: build them once per mutation, so the
  // actions object stays the same between renders and memoised rows don't re-render for it.
  const rawUpdate = useMutation(api.issues.update);
  const rawMove = useMutation(api.issues.move);
  const update = useMemo(
    () => rawUpdate.withOptimisticUpdate((store, args) => optimisticUpdate(store, args)),
    [rawUpdate],
  );
  const move = useMemo(
    () => rawMove.withOptimisticUpdate((store, args) => optimisticMove(store, args)),
    [rawMove],
  );
  return useMemo(
    () => ({
      update: async (issueId: Id<"issues">, patch: IssuePatch) => {
        try {
          await update({ issueId, ...patch });
        } catch (err) {
          toast.error(describeError(err, "Couldn't update the issue."));
        }
      },
      move: async (
        issueId: Id<"issues">,
        statusId: Id<"statuses">,
        placement: { beforeId?: Id<"issues">; afterId?: Id<"issues"> } = {},
      ) => {
        ignoreSecondClick();
        try {
          await move({ issueId, statusId, ...placement });
        } catch (err) {
          toast.error(describeError(err, "Couldn't move the issue."));
        }
      },
    }),
    [update, move],
  );
}

/**
 * Deletes issues, with their sub-issues, in as few calls as the server allows (it says what's left for a next one).
 * Returns how many it deleted, and what the server said if it refused one. Nothing stays on this device either
 * (`dropIssue`).
 */
export function useDeleteIssues() {
  const removeMany = useMutation(api.issues.removeMany);
  const visit = useLastVisit();
  return useCallback(
    async (
      issues: readonly Parameters<typeof dropIssue>[1][],
      known: Parameters<typeof dropIssue>[2],
    ): Promise<{ deleted: number; error?: unknown }> => {
      const byId = new Map(issues.map((issue) => [issue._id, issue]));
      let left = [...byId.keys()];
      let deleted = 0;
      let error: unknown;
      let atOnce = left.length;
      while (left.length > 0) {
        const rest = left.slice(atOnce);
        try {
          const done = await removeMany({ issueIds: left.slice(0, atOnce) });
          for (const id of done.deleted) dropIssue(visit, byId.get(id)!, known);
          deleted += done.deleted.length;
          left = [...done.left, ...rest];
        } catch (err) {
          // One that can't be deleted takes the whole call with it. One by one, the others still go.
          if (left.length > 1 && atOnce > 1) {
            atOnce = 1;
            continue;
          }
          error ??= err;
          left = rest;
        }
      }
      return { deleted, error };
    },
    [removeMany, visit],
  );
}

/** What was written to send an issue back with, by issue, and the answers to questions, by question. */
export const sentBack = createUnsent<string>("sent-back");
export const answers = createUnsent<{ picked: number | null; text: string }>("answers");

/** A person's word on an issue in review. It's off Needs you on the click, and back there if the server refuses. */
export function useReviewActions() {
  const rawApprove = useMutation(api.inbox.approve);
  const rawSendBack = useMutation(api.inbox.sendBack);
  const approve = useMemo(
    () => rawApprove.withOptimisticUpdate((store, args) => optimisticApprove(store, args)),
    [rawApprove],
  );
  const sendBack = useMemo(
    () => rawSendBack.withOptimisticUpdate((store, args) => optimisticSendBack(store, args)),
    [rawSendBack],
  );
  return useMemo(
    () => ({
      /** For its chef to merge, which is `merger`. */
      approve: async (issue: Pick<Doc<"issues">, "_id" | "key">, merger: string) => {
        ignoreSecondClick();
        try {
          await approve({ issueId: issue._id, merge: true });
          toast(`Approved ${issue.key}`, {
            description: `${merger} merges it the next time it wakes.`,
          });
        } catch (err) {
          toast.error(`Couldn't approve ${issue.key}`, {
            description: describeError(err, WENT_WRONG),
          });
        }
      },
      sendBack: async (
        by: Id<"members">,
        issue: Pick<Doc<"issues">, "_id" | "key">,
        comment: string,
      ) => {
        ignoreSecondClick();
        sentBack.sending({ id: issue._id, by, value: comment });
        try {
          await sendBack({ issueId: issue._id, comment });
          sentBack.drop(issue._id);
        } catch (err) {
          const reason = describeError(err, WENT_WRONG);
          sentBack.refused(issue._id, reason);
          toast.error(`Couldn't send ${issue.key} back`, {
            description: `${reason} Your comment is kept.`,
          });
        }
      },
    }),
    [approve, sendBack],
  );
}

/** Closing a question. It goes on the click, and comes back with what was answered if the server refuses. */
export function useDecisionActions() {
  const rawAnswer = useMutation(api.decisions.answer);
  const rawWithdraw = useMutation(api.decisions.withdraw);
  const answer = useMemo(
    () =>
      rawAnswer.withOptimisticUpdate((store, { decisionId, ...answered }) =>
        optimisticCloseDecision(store, decisionId, answered),
      ),
    [rawAnswer],
  );
  const withdraw = useMemo(
    () =>
      rawWithdraw.withOptimisticUpdate((store, { decisionId }) =>
        optimisticCloseDecision(store, decisionId),
      ),
    [rawWithdraw],
  );
  return useMemo(
    () => ({
      /** Whether it was saved. */
      answer: async (
        by: Id<"members">,
        decisionId: Id<"decisions">,
        { picked, text }: { picked: number | null; text: string },
      ): Promise<boolean> => {
        ignoreSecondClick();
        answers.sending({ id: decisionId, by, value: { picked, text } });
        try {
          await answer({
            decisionId,
            ...(picked !== null ? { optionIndex: picked } : {}),
            ...(text.trim() ? { answer: text } : {}),
          });
          answers.drop(decisionId);
          return true;
        } catch (err) {
          const reason = describeError(err, WENT_WRONG);
          answers.refused(decisionId, reason);
          toast.error("Couldn't save the answer", { description: reason });
          return false;
        }
      },
      withdraw: async (decisionId: Id<"decisions">) => {
        ignoreSecondClick();
        try {
          await withdraw({ decisionId });
        } catch (err) {
          toast.error(describeError(err, "Couldn't drop the question."));
        }
      },
    }),
    [answer, withdraw],
  );
}
