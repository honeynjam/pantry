"use client";

import { api } from "@pantry/backend/api";
import type { Doc } from "@pantry/backend/dataModel";
import {
  isStaleRun,
  needsPersonReview,
  readyToMerge,
  reviewRoundsOf,
  type MergeRule,
} from "@pantry/backend/rules";
import { PersonAvatar } from "@pantry/ui/components/avatar-stack";
import { Button } from "@pantry/ui/components/button";
import type { ChefMood } from "@pantry/ui/lib/pantry-avatars";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ExternalLinkIcon, GitBranchIcon } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import type { IssueActions } from "../issues/actions";
import type { Lookups } from "../issues/lookups";
import { timeAgo } from "../lib/format";
import { personOf } from "../lib/people";
import { describeError } from "../screens/form-error";
import { DecisionCard } from "./decision-card";
import { ReviewActions } from "./review-actions";
import { useNow } from "./use-now";

type IssueData = NonNullable<FunctionReturnType<typeof api.issues.get>>;

/** A quiet strip: whose move it is, and what you can do about it. */
function Strip({
  member,
  mood,
  title,
  detail,
  children,
}: {
  member: Doc<"members"> | undefined;
  mood?: ChefMood;
  title: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="border-border bg-surface flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-4 py-3">
      <PersonAvatar person={personOf(member)} size="lg" mood={mood} />
      <div className="flex min-w-0 flex-1 basis-56 flex-col">
        <span className="text-foreground text-sm">{title}</span>
        {detail && (
          <span className="text-text-secondary flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-pretty">
            {detail}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

/** Branch, preview and other links a chef recorded. */
export function RunLinks({ run }: { run: Pick<Doc<"runs">, "branch" | "previewUrl" | "links"> }) {
  return (
    <>
      {run.branch && (
        <span className="flex min-w-0 items-center gap-1 font-mono">
          <GitBranchIcon className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{run.branch}</span>
        </span>
      )}
      {[
        ...(run.previewUrl ? [{ label: "Preview", url: run.previewUrl }] : []),
        ...(run.links ?? []),
      ].map((link) => (
        <a
          key={`${link.label}-${link.url}`}
          href={link.url}
          target="_blank"
          rel="noreferrer"
          className="text-link flex items-center gap-1 hover:underline"
        >
          {link.label}
          <ExternalLinkIcon className="size-3" aria-hidden />
        </a>
      ))}
    </>
  );
}

/**
 * Whose move it is on an issue chefs or decisions touch: open questions, the chef working on it, a
 * given-back run, or a review waiting for you. Renders nothing for every other issue.
 */
export function IssueChefStatus({
  result,
  lookups,
  actions,
}: {
  result: IssueData;
  lookups: Lookups;
  actions: IssueActions;
}) {
  const { issue, space, decisions, runs, hasReviewer, merging } = result;
  const open = decisions.filter((decision) => decision.state === "open");
  const run = issue.run ? runs.find((row) => row._id === issue.run!.id) : undefined;
  const strip = run ? (
    <RunStrip issue={issue} run={run} lookups={lookups} />
  ) : issue.statusCategory === "review" && (issue.review || runs.length > 0) ? (
    reviewStrip({ issue, space, runs, hasReviewer, merging, lookups, actions })
  ) : null;
  if (open.length === 0 && !strip) return null;
  return (
    <section aria-label="Whose move it is" className="flex flex-col gap-2">
      {open.map((decision) => (
        <DecisionCard
          key={decision._id}
          decision={decision}
          members={lookups.data.members}
          me={lookups.data.me}
        />
      ))}
      {strip}
    </section>
  );
}

function RunStrip({
  issue,
  run,
  lookups,
}: {
  issue: Doc<"issues">;
  run: Doc<"runs">;
  lookups: Lookups;
}) {
  const takeFromChef = useMutation(api.inbox.takeFromChef);
  const letChefsRetry = useMutation(api.inbox.letChefsRetry);
  const now = useNow();
  const chef = lookups.member(run.chefId);
  const name = chef?.displayName ?? "A chef";
  const act = async (action: () => Promise<unknown>, failure: string) => {
    try {
      await action();
    } catch (err) {
      toast.error(describeError(err, failure));
    }
  };

  if (run.state === "givenBack") {
    return (
      <Strip
        member={chef}
        mood="stuck"
        title={`${name} gave this back`}
        detail={<span>{run.summary}</span>}
      >
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void act(() => letChefsRetry({ issueId: issue._id }), "Couldn't do that.")}
        >
          Let chefs try again
        </Button>
      </Strip>
    );
  }
  const quiet = isStaleRun(run, now);
  const doing =
    run.kind === "review" ? "reviewing this" : run.merging ? "merging this" : "working on this";
  return (
    <Strip
      member={chef}
      mood={quiet ? "stuck" : run.state === "waiting" ? "asking" : "working"}
      title={
        run.state === "waiting"
          ? `${name} is waiting for your answer`
          : run.state === "answered"
            ? `${name} has your answer and carries on at its next check-in`
            : quiet
              ? `${name} has gone quiet`
              : `${name} is ${doing}`
      }
      detail={
        <>
          <span>Checked in {timeAgo(run.updatedAt, now)}</span>
          {run.note && <span>{run.note}</span>}
          <RunLinks run={run} />
        </>
      }
    >
      <Button
        size="sm"
        variant="ghost"
        onClick={() => void act(() => takeFromChef({ issueId: issue._id }), "Couldn't take it.")}
      >
        Take it back
      </Button>
    </Strip>
  );
}

/** Returns the strip as an element, or null when it isn't a person's or a reviewer's move. */
function reviewStrip({
  issue,
  space,
  runs,
  hasReviewer,
  merging,
  lookups,
  actions,
}: {
  issue: Doc<"issues">;
  space: Doc<"spaces"> | null;
  runs: Doc<"runs">[];
  hasReviewer: boolean;
  merging: MergeRule;
  lookups: Lookups;
  actions: IssueActions;
}) {
  if (!space) return null;
  const finished = runs.filter((row) => row.state === "finished");
  const work = finished.filter((row) => row.kind === "work").at(-1);
  const worker = lookups.member(work?.chefId);
  const links = work ? <RunLinks run={work} /> : null;
  const by = lookups.member(issue.review?.byId);
  const byName = by?.displayName ?? "Someone";

  if (readyToMerge(issue, merging)) {
    const merger = lookups.member(issue.assigneeId)?.displayName ?? "Its chef";
    return (
      <Strip
        member={by}
        mood="done"
        title={`${byName} approved this`}
        detail={
          <>
            <span>{merger} merges it the next time it wakes.</span>
            {links}
          </>
        }
      >
        <ReviewActions issue={issue} chefName={merger} approved />
      </Strip>
    );
  }
  if (issue.review?.state === "accepted") {
    const done = lookups.data.statuses.find((status) => status.category === "done");
    return (
      <Strip
        member={by}
        title={`${byName} approved this`}
        detail={
          <>
            <span>Merge or publish it, then move it to {done?.name ?? "Done"}.</span>
            {links}
          </>
        }
      >
        {done && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void actions.move(issue._id, done._id)}
          >
            Move to {done.name}
          </Button>
        )}
      </Strip>
    );
  }
  const rounds = reviewRoundsOf(space);
  if (!needsPersonReview(issue, { hasReviewer, rounds, merging })) {
    return (
      <Strip
        member={worker}
        mood="done"
        title="Waiting for a chef to review it"
        detail={
          <>
            <span>
              Round {issue.review?.round ?? 1} of {rounds}
            </span>
            {links}
          </>
        }
      />
    );
  }
  const title =
    issue.review?.state === "approved"
      ? `${byName} approved this. It's your call now`
      : issue.review?.state === "changes"
        ? `${byName} still wants changes after ${issue.review.round} rounds. It's your call`
        : `${worker?.displayName ?? "A chef"} is done with this. Have a look`;
  return (
    <Strip
      member={issue.review ? by : worker}
      mood={issue.review?.state === "changes" ? "stuck" : "done"}
      title={title}
      detail={links}
    >
      <ReviewActions
        issue={issue}
        chefName={
          issue.assigneeId === work?.chefId ? lookups.member(work?.chefId)?.displayName : undefined
        }
        chefMerges={merging !== "person"}
      />
    </Strip>
  );
}
